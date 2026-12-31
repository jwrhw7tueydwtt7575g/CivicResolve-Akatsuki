import asyncio
import json
import math
import os
from datetime import timedelta
from typing import TypedDict

from langgraph.graph import END, START, StateGraph
from sqlalchemy import select

from .db import Action, Case, Chat, Incident, now, sessions, uid, utc
from .domain import audit, current, emit, mapping, policy_result, require
from .privacy import mask
from .retrieval import history_stats, retrieve, similarity


class Result(TypedDict):
    ok: bool
    value: dict
    start: str
    end: str


class State(TypedDict, total=False):
    ref: str
    trace: str
    run: str
    version: int
    pack: str
    restricted: bool
    retrieval: Result
    duplicate: Result
    jurisdiction: Result
    impact: Result
    sla: Result
    decision: str
    reason: str
    policy_version: str | None
    privacy: Result
    gate_start: str
    gate_end: str
    coordination: dict


NODES = ("retrieval", "duplicate", "jurisdiction", "impact", "sla")


def _zone_coordinates():
    raw = os.getenv("ZONE_COORDS_JSON", "")
    if not raw:
        return {}
    try:
        values = json.loads(raw)
        return {
            str(zone): (float(value[0]), float(value[1]))
            for zone, value in values.items()
            if isinstance(value, (list, tuple)) and len(value) == 2
        }
    except (TypeError, ValueError, json.JSONDecodeError):
        return {}


def _distance_km(a, b):
    lat1, lon1 = map(math.radians, a)
    lat2, lon2 = map(math.radians, b)
    dlat, dlon = lat2 - lat1, lon2 - lon1
    hav = (
        math.sin(dlat / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    )
    return 6371 * 2 * math.asin(math.sqrt(hav))


async def read(name, c):
    async with sessions() as db:
        if name == "retrieval":
            return {"evidence": await retrieve(db, c)}
        if name == "duplicate":
            # Receipt fulfillment is per reference, even for identical requests.
            if c.details["category"] == "receipt":
                return {}
            coordinates = _zone_coordinates()
            proximity_km = float(os.getenv("ZONE_PROXIMITY_KM", "15"))
            zone = c.details["zone"]
            current_coords = coordinates.get(zone)
            if current_coords:
                eligible_zones = [
                    z
                    for z, coords in coordinates.items()
                    if _distance_km(current_coords, coords) <= proximity_km
                ]
                if zone not in eligible_zones:
                    eligible_zones.append(zone)
            else:
                eligible_zones = [zone]
            rows = await db.scalars(
                select(Incident)
                .where(
                    Incident.service == c.details["category"],
                    Incident.zone.in_(eligible_zones),
                    Incident.created >= now() - timedelta(days=2),
                )
                .order_by(Incident.created.desc())
                .limit(100)
            )
            best = 0
            result = {}
            for incident in rows:
                anchor = await db.get(Case, incident.anchor)
                if (
                    not anchor
                    or anchor.id == c.id
                    or anchor.state in ("RESOLVED", "CLOSED")
                    or anchor.restricted
                    or anchor.pack != c.pack
                    or anchor.category != c.category
                ):
                    continue
                sim = similarity(
                    c.details["description"], anchor.details["description"]
                )
                age = (
                    abs((utc(c.created) - utc(anchor.created)).total_seconds()) / 172800
                )
                anchor_zone = anchor.details["zone"]
                anchor_coords = coordinates.get(anchor_zone)
                if zone == anchor_zone:
                    geo = 1.0
                elif current_coords and anchor_coords:
                    distance = _distance_km(current_coords, anchor_coords)
                    geo = max(0.0, 1.0 - distance / max(proximity_km, 1))
                else:
                    geo = 0.0
                # Zone equality is the fallback. With configured coordinates,
                # nearby zones also participate without exposing coordinates.
                score = 0.65 * sim + 0.2 * geo + 0.15 * (1 - age)
                if (
                    sim >= 0.72
                    and geo >= 0.5
                    and age <= 1
                    and score >= 0.8
                    and score > best
                ):
                    best = score
                    result = dict(
                        candidate=incident.id,
                        score=round(score, 3),
                        similarity=round(sim, 3),
                        anchor=anchor.id,
                        anchor_at=utc(anchor.created).isoformat(),
                        reported_at=utc(c.created).isoformat(),
                        zone=c.details["zone"],
                        service=c.details["category"],
                    )
            return result
        if name == "jurisdiction":
            _, dept = await mapping(db, c.pack, c.details)
            return dict(department=dept.code)
        if name == "impact":
            urgency = {"normal": 0.5, "low": 0.2, "high": 1}.get(c.details["urgency"])
            count = c.details["affected"]
            if not count or not urgency:
                return {"priority": None}
            cat, _ = await mapping(db, c.pack, c.details)
            severity = {"HIGH": 1, "MEDIUM": 0.5, "LOW": 0.2}.get(
                (cat.policy_data or {}).get("default_priority"), 0.5
            )
            return dict(
                priority=min(
                    1,
                    round(
                        0.5 * severity
                        + 0.3 * urgency
                        + 0.2 * min(count / 100, 1)
                        + 0.1 * int(c.restricted or c.details.get("risk", False)),
                        2,
                    ),
                ),
                sentiment="distress" if "!" in c.details["description"] else "unknown",
            )
        historical = await history_stats(db, c)
        probability = (
            historical["breach_rate"]
            if historical["sample"] >= 5 and historical["breach_rate"] is not None
            else None
        )
        return dict(
            overdue=utc(c.deadline) <= now(),
            probability=probability,
            probability_source=(
                "completed_history_breach_rate" if probability is not None else None
            ),
            historical=historical,
        )


async def synthesize(state, cat_code, restricted):
    # Optional redacted officer summary using CommandCode LLM orchestration.
    # Strictly skipped for restricted/sensitive cases and receives NO citizen text or PII.
    url = os.getenv("ORCH_LLM_URL")
    key = os.getenv("CMD_API_KEY")
    if restricted or not (url and key):
        return None
    import httpx

    model = os.getenv("ORCH_LLM_MODEL", "deepseek/deepseek-v4-flash")
    payload = dict(
        category=cat_code,
        department=state.get("jurisdiction", {}).get("value", {}).get("department"),
        evidence=state.get("retrieval", {}).get("value", {}).get("evidence", []),
        duplicate=bool(state.get("duplicate", {}).get("value")),
        priority=state.get("impact", {}).get("value", {}).get("priority"),
        overdue=state.get("sla", {}).get("value", {}).get("overdue"),
        decision=state.get("decision"),
        branch_ok={n: state[n]["ok"] for n in NODES if n in state},
    )
    start = now().isoformat()
    try:
        async with httpx.AsyncClient(timeout=8, trust_env=False) as client:
            r = await client.post(
                url,
                headers={
                    "Authorization": f"Bearer {key}",
                    "Content-Type": "application/json",
                    "CommandCode-Session-Id": state["trace"],
                },
                json={
                    "model": model,
                    "messages": [
                        {
                            "role": "system",
                            "content": (
                                "You are a municipal triage assistant. Summarize the redacted "
                                "triage facts strictly without inventing incidents, identities, "
                                "or legal findings. Respond with JSON only: "
                                '{"summary": "<1 concise sentence>", "next_step": "<action>"}.'
                            ),
                        },
                        {"role": "user", "content": json.dumps(payload)},
                    ],
                    "temperature": 0.0,
                    "max_tokens": 512,
                },
            )
            r.raise_for_status()
            raw = (r.json()["choices"][0]["message"]["content"] or "").strip()
            if raw.startswith("```"):
                raw = raw.strip("`").removeprefix("json").strip()
            parsed = json.loads(raw)
            from .guard import COMMAND

            if COMMAND.search(raw):
                return None
            summary = mask(str(parsed.get("summary", ""))[:400]).text
            next_step = mask(str(parsed.get("next_step", ""))[:240]).text
            if not summary:
                return None
            return dict(
                ok=True,
                model=model,
                summary=summary,
                next_step=next_step,
                start=start,
                end=now().isoformat(),
            )
    except Exception:
        return dict(
            ok=False,
            model=model,
            summary=f"Rule decision: {state.get('decision')}",
            next_step="Follow configured department queue policy.",
            start=start,
            end=now().isoformat(),
        )


def public_fixture(c):
    from .telemetry import public_demo

    return public_demo(c)


async def export(state, *, public=False):
    host = (os.getenv("LANGFUSE_BASE_URL") or os.getenv("LANGFUSE_HOST", "")).rstrip(
        "/"
    )
    pub = os.getenv("LANGFUSE_PUBLIC_KEY")
    sec = os.getenv("LANGFUSE_SECRET_KEY")
    if not (host and pub and sec):
        return
    import httpx

    ts = now().isoformat()
    events = [
        dict(
            id=uid(),
            timestamp=ts,
            type="trace-create",
            body=dict(
                id=state["trace"],
                name="civicresolve-triage",
                timestamp=state.get("privacy", {}).get("start", ts),
                tags=["civicresolve"] + (["synthetic-demo"] if public else []),
                **({"public": True} if public else {}),
                input=dict(
                    ref=state["ref"],
                    version=state["version"],
                    restricted=state["restricted"],
                ),
                output=dict(
                    decision=state["decision"],
                    reason=state.get("reason"),
                    policy_version=state.get("policy_version"),
                    branches={n: state[n]["ok"] for n in NODES if n in state},
                    synthesis=state.get("synthesis", {}).get("ok"),
                ),
                metadata=dict(
                    pack=state["pack"],
                    run=state["run"],
                    model="triage-graph-v1",
                    actor="AI_SYSTEM",
                    confidence="N/A (policy rule)",
                ),
            ),
        )
    ]
    if privacy := state.get("privacy"):
        events.append(
            dict(
                id=uid(),
                timestamp=privacy["end"],
                type="span-create",
                body=dict(
                    id=uid(),
                    traceId=state["trace"],
                    name="pii_check",
                    metadata=dict(actor="AI_SYSTEM", scope="description"),
                    startTime=privacy["start"],
                    endTime=privacy["end"],
                    output=privacy["value"],
                ),
            )
        )
    for name in NODES:
        if name not in state:
            continue
        r = state[name]
        events.append(
            dict(
                id=uid(),
                timestamp=r["end"],
                type="span-create",
                body=dict(
                    id=uid(),
                    traceId=state["trace"],
                    name=name,
                    startTime=r["start"],
                    endTime=r["end"],
                    level="DEFAULT" if r["ok"] else "ERROR",
                    output=dict(
                        ok=r["ok"],
                        evidence=r["value"].get("evidence", []),
                        department=r["value"].get("department"),
                        priority=r["value"].get("priority"),
                        overdue=r["value"].get("overdue"),
                    ),
                    metadata=dict(
                        policy=state["decision"],
                        evidence=r["value"].get("evidence", []),
                    ),
                ),
            )
        )
    if check := state.get("coordination"):
        events.append(
            dict(
                id=uid(),
                timestamp=check["end"],
                type="span-create",
                body=dict(
                    id=uid(),
                    traceId=state["trace"],
                    name="department_verification",
                    startTime=check["start"],
                    endTime=check["end"],
                    output=dict(
                        confirmed=check["confirmed"],
                        status=check["status"],
                        attempts=check["attempts"],
                    ),
                    metadata=dict(model=check["model"]),
                ),
            )
        )
    if syn := state.get("synthesis"):
        events.append(
            dict(
                id=uid(),
                timestamp=syn["end"],
                type="span-create",
                body=dict(
                    id=uid(),
                    traceId=state["trace"],
                    name="synthesis",
                    startTime=syn["start"],
                    endTime=syn["end"],
                    level="DEFAULT" if syn["ok"] else "WARNING",
                    output=dict(ok=syn["ok"]),
                    metadata=dict(model=syn["model"], policy=state["decision"]),
                ),
            )
        )
    gate = events[0]["body"]["output"]
    events.append(
        dict(
            id=uid(),
            timestamp=ts,
            type="span-create",
            body=dict(
                id=uid(),
                traceId=state["trace"],
                name="policy",
                startTime=state.get("gate_start", ts),
                endTime=state.get("gate_end", ts),
                output=gate,
                metadata=dict(run=state["run"], policy=state["decision"]),
            ),
        )
    )
    if host.endswith(".langfuse.com") or os.getenv("LANGFUSE_OTLP") == "1":
        from .telemetry import otlp, send_otlp

        return await send_otlp(
            host,
            pub,
            sec,
            otlp(events[0]["body"], [e["body"] for e in events[1:]], public=public),
        )
    async with httpx.AsyncClient(timeout=3, trust_env=False) as client:
        response = await client.post(
            host + "/api/public/ingestion",
            auth=(pub, sec),
            json={"batch": events},
        )
        response.raise_for_status()


async def run_graph(ref, version, parallel=True, reader=read, persist=True):
    key = f"graph:{ref}:{version}"
    async with sessions() as db:
        c = await db.get(Case, ref)
        saved = await db.scalar(select(Action).where(Action.key == key))
        if saved:
            return saved.payload
        require(c and c.version == version and c.pack == await current(db), 409)
        cat, _ = await mapping(db, c.pack, c.details)
        from .policy_pack import category_version

        started = now().isoformat()
        protected = mask(c.details["description"])
        rule, reason = policy_result(cat, c.details)
        restricted = bool(
            c.restricted
            or protected.risky
            or protected.entities
            or rule == "RESTRICTED"
        )
        privacy = Result(
            ok=not protected.entities,
            start=started,
            end=now().isoformat(),
            value=dict(
                masked_count=len(c.details.get("entities") or []),
                residual_detected=bool(protected.entities),
                restricted=restricted,
            ),
        )

    async def progress(name, outcome, extra=None):
        if not persist:
            return
        async with sessions.begin() as db:
            await emit(
                db,
                await db.get(Chat, c.chat),
                "node." + outcome,
                dict(node=name, **(extra or {})),
                c.trace,
            )

    def branch(name):
        async def execute(state: State):
            await progress(name, "started")
            start = now().isoformat()
            try:
                data = await asyncio.wait_for(
                    reader(name, c), timeout=15 if name == "retrieval" else 4
                )
                ok = True
            except Exception:
                data, ok = {}, False
            end = now().isoformat()
            await progress(
                name,
                "completed" if ok else "failed",
                {"evidence": data.get("evidence", [])},
            )
            return {name: Result(ok=ok, value=data, start=start, end=end)}

        return execute

    async def gate(state: State):
        start = now().isoformat()
        async with sessions() as db:
            fresh = c.pack == await current(db)
        fallback = (
            "protected_review"
            if restricted
            else "stale_policy"
            if not fresh
            else "incomplete_checks"
            if not all(state[n]["ok"] for n in NODES)
            else None
        )
        return dict(
            decision="MANUAL" if fallback else rule,
            reason=fallback or reason,
            gate_start=start,
            gate_end=now().isoformat(),
        )

    graph = StateGraph(State)
    graph.add_node("policy", gate)
    if restricted:
        graph.add_edge(START, "policy")
    else:
        for i, n in enumerate(NODES):
            graph.add_node(n, branch(n))
            graph.add_edge(START if parallel or i == 0 else NODES[i - 1], n)
        graph.add_edge(list(NODES) if parallel else NODES[-1], "policy")
    graph.add_edge("policy", END)
    # No checkpointer: each run compiles a fresh in-process graph, so persisted
    # checkpoints could never be resumed. Retry dedup relies on the durable
    # analysis Action keyed by reference and version.
    app = graph.compile()
    initial = State(
        ref=ref,
        version=version,
        pack=c.pack,
        run=uid(),
        trace=c.trace,
        restricted=restricted,
        privacy=privacy,
        policy_version=category_version(cat.policy_data),
    )
    result = await app.ainvoke(initial, {"max_concurrency": 3})
    if persist:
        from .coordination import configured, verify_work
        from .workflow import verify_tasks

        if (
            not restricted
            and configured()
            and c.details.get("linked_services")
            and not c.details.get("selected_services")
        ):
            result["coordination"] = await verify_work(c.details["linked_services"])
        syn = await synthesize(result, cat.code, restricted)
        if syn:
            result["synthesis"] = syn
        async with sessions.begin() as db:
            fresh = await db.get(Case, ref, with_for_update=True)
            require(fresh.version == version and fresh.pack == await current(db), 409)
            old = await db.scalar(select(Action).where(Action.key == key))
            if old:
                return old.payload
            if check := result.get("coordination"):
                await verify_tasks(db, fresh, check)
            db.add(Action(ref=ref, key=key, kind="analysis", payload=result))
            audit(
                db,
                fresh,
                "AI_SYSTEM",
                result["decision"],
                model="triage-graph-v1",
                outcome=result["decision"],
                evidence=result.get("retrieval", {})
                .get("value", {})
                .get("evidence", []),
                synthesis_model=syn["model"] if syn and syn["ok"] else None,
                rationale="Restricted case routed to reviewer"
                if restricted
                else "Incomplete checks require review"
                if not all(result[n]["ok"] for n in NODES)
                else "All five checks completed. Applied policy "
                + rule
                + " · "
                + result["reason"],
                run=result["run"],
                branches={n: result[n]["ok"] for n in NODES if n in result},
            )
        await progress("policy", "completed", {"decision": result["decision"]})
        try:
            await export(result, public=public_fixture(c))
        except Exception:
            await progress("telemetry", "failed")
    return result
