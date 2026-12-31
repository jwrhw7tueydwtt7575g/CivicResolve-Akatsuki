"""Durable, private command handlers. Never accept a tool name over HTTP."""

import hashlib
import hmac
import json
import logging
import os
import random
from datetime import timedelta
from typing import Literal

from sqlalchemy import String, cast, delete, select, update

from . import sla
from .db import (
    Action,
    Case,
    CaseCallback,
    Chat,
    Completion,
    Event,
    Incident,
    Operation,
    Outbox,
    RepairCheck,
    Support,
    User,
    Vault,
    now,
    sessions,
    uid,
    utc,
)
from .domain import (
    audit,
    current,
    emit,
    fingerprint,
    mapping,
    policy,
    previous,
    require,
    view,
)
from .graph import run_graph
from .notification import enqueue_alert, enqueue_notification

Tool = Literal["triage", "dispatch", "perform", "verify"]

log = logging.getLogger("civic.actions")


async def notify_followers(db, c, stage):
    if c.restricted:
        return
    for chat in await db.scalars(
        select(Chat)
        .join(Support, Support.chat == Chat.id)
        .where(Support.ref == c.id)
        .order_by(Chat.owner)
    ):
        await emit(db, chat, "following", dict(ref=c.id, state=stage))


async def status(db, c, state, actor="AI_SYSTEM"):
    c.version += 1
    c.state = state
    if state == "RESOLVED":
        c.details = dict(
            c.details,
            awaiting_confirmation=True,
            confirmation_due=(now() + timedelta(hours=24)).isoformat(),
            reminded=False,
            reminder_hours=0,
        )
    elif state == "CLOSED":
        c.details = dict(c.details, awaiting_confirmation=False)
    audit(db, c, actor, state)
    await notify_followers(db, c, state)
    await emit(db, await db.get(Chat, c.chat), "status", view(c), c.trace)
    if state not in {
        "IN_PROGRESS",
        "RESOLVED",
        "REOPENED",
        "CLOSED",
        "HUMAN_REVIEW",
    } or not await enqueue_alert(db, c, state):
        await enqueue_notification(db, c, "case_status")


async def record(db, c, kind, payload, actor="AI_SYSTEM", notify=True):
    key = f"{c.id}:{c.episode}:{kind}" + (
        f":{c.version}" if kind in ("delay_update", "admin_review") else ""
    )
    existing = await db.scalar(select(Action).where(Action.key == key))
    if existing:
        return existing
    a = Action(
        id=uid(),
        ref=c.id,
        kind=kind,
        key=key,
        payload=payload,
    )
    db.add(a)
    fields = dict(target=payload["target"]) if kind == "officer_eta" else {}
    if kind in sla.STEPS:
        fields.update(recipient=payload["recipient"], deadline=payload["deadline"])
    if kind == "delay_update":
        fields.update(
            target=payload["target"],
            rationale=f"Delay due to {payload['reason']}. Revised ETA {payload['target']}.",
        )
    if kind == "admin_review":
        fields.update(evidence_plan=payload["plan"])
    simulated = kind in {
        "work_order",
        "mock_ack",
        "digital_receipt",
        "demo_routing_entry",
        "verified_mock_completion",
        "closure_alert",
    }
    audit(
        db,
        c,
        actor,
        kind,
        receipt=a.id,
        simulated=simulated,
        evidence=[a.id],
        outcome=kind,
        **fields,
    )
    if notify:
        await emit(
            db,
            await db.get(Chat, c.chat),
            "receipt",
            dict(
                ref=c.id,
                kind=kind,
                id=a.id,
                **({"recipient": payload["recipient"]} if kind in sla.STEPS else {}),
            ),
            c.trace,
        )
    alerted = False
    if kind in sla.STEPS or kind in {"delay_update", "officer_eta"}:
        alerted = await enqueue_alert(db, c, kind, payload.get("target"))
    if not alerted and kind in {"breach", "pre_breach", "officer_eta", "closure_alert"}:
        await enqueue_notification(db, c, kind)
    if (
        kind in ("work_order", "officer_eta", "delay_update", "admin_review", "breach")
        or kind in sla.STEPS
    ):
        await notify_followers(db, c, kind)
    if kind == "work_order" and c.deadline:
        target = utc(c.deadline).isoformat()
        audit(db, c, "AI_SYSTEM", "eta", target=target)
        await emit(db, await db.get(Chat, c.chat), "eta", dict(ref=c.id, target=target))
        await notify_followers(db, c, "eta")
    return a


async def find(db, c, kind):
    return await db.scalar(
        select(Action).where(Action.key == f"{c.id}:{c.episode}:{kind}")
    )


async def _post(url, headers, body, timeout):
    import httpx

    async with httpx.AsyncClient(timeout=timeout, trust_env=False) as client:
        return await client.post(url, headers=headers, json=body)


async def webhook(db, c, event, extra=None):
    """Signed outbound dispatch to the configured department endpoint (n8n/Zapier/mock).

    Only minimal, already-masked fields leave the system. Delivery is recorded
    as an audited action; a failure is logged and never blocks the workflow.
    """
    url = os.getenv("DEPT_WEBHOOK_URL")
    if not url or c.restricted:
        return
    cat, _ = await mapping(db, c.pack, c.details)
    if cat.hidden or cat.sensitive:
        return
    key = f"{c.id}:{c.episode}:webhook:{event}"
    if await db.scalar(select(Action.id).where(Action.key == key)):
        return
    body = dict(
        event=event,
        ref=c.id,
        episode=c.episode,
        state=c.state,
        category=c.details["category"],
        zone=c.details["zone"],
        deadline=utc(c.deadline).isoformat() if c.deadline else None,
        **(extra or {}),
    )
    secret = os.getenv("WEBHOOK_SECRET") or os.environ["JWT_KEY"]
    signature = (
        "sha256="
        + hmac.new(
            secret.encode(), json.dumps(body, sort_keys=True).encode(), hashlib.sha256
        ).hexdigest()
    )
    ok, detail = True, ""
    try:
        r = await _post(
            url,
            {"Content-Type": "application/json", "X-Civic-Signature": signature},
            body,
            5,
        )
        ok = r.status_code < 300
        detail = f"HTTP {r.status_code}"
    except Exception as exc:
        ok, detail = False, type(exc).__name__
    a = Action(
        id=uid(),
        ref=c.id,
        kind="webhook",
        key=key,
        payload=dict(ok=ok, detail=detail, **body),
    )
    db.add(a)
    audit(
        db,
        c,
        "AI_SYSTEM",
        "webhook",
        target="department webhook",
        evidence=[a.id],
        outcome="delivered" if ok else "failed",
        receipt=a.id,
    )
    try:
        from .telemetry import export_action

        await export_action(
            trace=c.trace,
            ref=c.id,
            name="department_webhook",
            event=event,
            outcome="delivered" if ok else "failed",
            provider="n8n/zapier/webhook",
            detail=detail,
        )
    except Exception:
        log.exception("action telemetry export failed ref=%s", c.id)
    log.info("webhook event=%s ref=%s ok=%s %s", event, c.id, ok, detail)


def enqueue(db, c, kind: Tool):
    db.add(
        Outbox(ref=c.id, key=f"{c.id}:{c.episode}:{kind}", version=c.version, kind=kind)
    )


async def triage(db, c, rule, result, cat, dept):
    if rule in ("MANUAL", "RESTRICTED") or rule != result["decision"]:
        if c.state != "HUMAN_REVIEW":
            await status(db, c, "HUMAN_REVIEW")
        await record(
            db,
            c,
            "review_required",
            dict(reason=rule if rule == result["decision"] else "incomplete checks"),
        )
        return
    await status(db, c, "TRIAGED")
    match = result["duplicate"]["value"]
    if match:
        await record(db, c, "possible_duplicate", match, notify=False)
        await status(db, c, "HUMAN_REVIEW")
        return
    if not c.incident:
        incident = Incident(id=uid(), service=cat.code, zone=dept.zone, anchor=c.id)
        db.add(incident)
        await db.flush()
        c.incident = incident.id
    await status(db, c, "ASSIGNED")
    await record(
        db,
        c,
        "work_order",
        dict(
            dept=dept.code,
            assignee=(cat.policy_data or {}).get("default_assignee", "demo"),
            trace=c.trace,
        ),
    )
    enqueue(db, c, "dispatch")


async def dispatch(db, c, rule, result, cat, dept):
    order = await find(db, c, "work_order")
    require(
        order and order.payload["dept"] == dept.code and rule in ("ASSIGN", "MOCK_ONLY")
    )
    await record(db, c, "mock_ack", dict(order=order.id))
    await webhook(db, c, "work_order", dict(dept=dept.code))
    if rule == "MOCK_ONLY":
        enqueue(db, c, "perform")


async def perform(db, c, rule, result, cat, dept):
    require(rule == "MOCK_ONLY")
    ack = await find(db, c, "mock_ack")
    require(ack and (await find(db, c, "work_order")).id == ack.payload["order"])
    # Materialize an actual local dispatch entry or digital receipt for this reference.
    kind = "demo_routing_entry" if cat.code == "C028" else "digital_receipt"
    await record(
        db,
        c,
        kind,
        dict(
            order=ack.payload["order"], reference=c.id, target=dept.code, trace=c.trace
        ),
    )
    enqueue(db, c, "verify")


async def verify(db, c, rule, result, cat, dept):
    require(
        rule == "MOCK_ONLY"
        and policy(cat, c.details, True) == "RESOLVE"
        and not c.restricted
        and c.state == "ASSIGNED"
    )
    alert = await sla.current_alert(db, c)
    if "breach" in sla.due(c, now()) or (alert and alert["step"] != "pre_breach"):
        await escalate_due(db, c, now())
        await status(db, c, "HUMAN_REVIEW")
        return
    proof = await find(
        db, c, "demo_routing_entry" if cat.code == "C028" else "digital_receipt"
    )
    order = await find(db, c, "work_order")
    require(
        proof
        and order
        and proof.payload
        == dict(order=order.id, reference=c.id, target=dept.code, trace=c.trace)
    )
    await record(
        db, c, "verified_mock_completion", dict(proof=proof.id, order=order.id)
    )
    await status(db, c, "RESOLVED")


REGISTRY = {
    "triage": triage,
    "dispatch": dispatch,
    "perform": perform,
    "verify": verify,
}


async def execute(id):
    async with sessions() as db:
        task = await db.get(Outbox, id)
        if not task or task.state in ("sent", "dead"):
            return
        c = await db.get(Case, task.ref)
        run = (
            task.kind == "triage"
            and c.version == task.version
            and c.pack == await current(db)
        )
    result = await run_graph(task.ref, task.version) if run else {}
    async with sessions.begin() as db:
        task = await db.get(Outbox, id, with_for_update=True)
        if task.state in ("sent", "dead"):
            return
        c = await db.get(Case, task.ref, with_for_update=True)
        if c.pack != await current(db):
            if c.state not in ("RESOLVED", "CLOSED", "HUMAN_REVIEW"):
                await status(db, c, "HUMAN_REVIEW")
            task.state = "dead"
            audit(db, c, "AI_SYSTEM", "policy changed")
            return
        if task.version != c.version:
            task.state = "sent"
            audit(db, c, "AI_SYSTEM", "obsolete task")
            return
        cat, dept = await mapping(db, c.pack, c.details)
        require(task.kind in REGISTRY and (not c.restricted or task.kind == "triage"))
        await REGISTRY[task.kind](db, c, policy(cat, c.details), result, cat, dept)
        task.state = "sent"


async def deliver(id):
    try:
        await execute(id)
    except Exception:
        log.exception("outbox delivery failed task=%s", id)
        async with sessions.begin() as db:
            row = await db.get(Outbox, id, with_for_update=True)
            if not row or row.state == "sent":
                return
            row.attempts += 1
            row.state = "dead" if row.attempts >= 5 else "pending"
            row.due = now() + timedelta(seconds=2**row.attempts + random.random())
            case = await db.get(Case, row.ref, with_for_update=True)
            audit(db, case, "AI_SYSTEM", "delivery " + row.state, task=row.kind)
            if row.state == "dead" and case.version == row.version:
                await status(db, case, "HUMAN_REVIEW")
            log.warning(
                "task=%s kind=%s state=%s attempts=%d",
                id,
                row.kind,
                row.state,
                row.attempts,
            )


async def reserve():
    async with sessions.begin() as db:
        rows = list(
            await db.scalars(
                select(Outbox)
                .where(Outbox.state.in_(["pending", "leased"]), Outbox.due <= now())
                .order_by(Outbox.due)
                .limit(24)
                .with_for_update(skip_locked=True)
            )
        )
        for row in rows:
            row.state = "leased"
            row.due = now() + timedelta(seconds=60)
        return [r.id for r in rows]


async def remind_if_due(db, c, at):
    if (
        c.details.get("confirmation_due")
        and c.details["confirmation_due"] <= utc(at).isoformat()
        and not c.details.get("reminded")
    ):
        c.details = dict(c.details, reminded=True)
        await enqueue_notification(db, c, "confirmation_reminder")
        audit(db, c, "AI_SYSTEM", "confirmation reminder")
        if c.details.get("urgency") == "high":
            from .workflow import signal

            _, dept = await mapping(db, c.pack, c.details)
            await signal(db, c, "supervisor", dept.code, "silent.urgent")


async def scan(at=None):
    at = at or now()
    async with sessions.begin() as db:
        missing = await db.scalars(
            select(Case)
            .where(
                Case.state == "RESOLVED",
                Case.pack == await current(db),
                ~select(Completion.id)
                .where(Completion.ref == Case.id, Completion.episode == Case.episode)
                .exists(),
                ~select(Action.id)
                .where(
                    Action.ref == Case.id,
                    Action.key
                    == Case.id
                    + ":"
                    + cast(Case.episode, String)
                    + ":verified_mock_completion",
                )
                .exists(),
            )
            .with_for_update(skip_locked=True)
        )
        for c in missing:
            cat, _ = await mapping(db, c.pack, c.details)
            if not c.details.get("work_note"):
                await reopen(db, c, cat, "missing proof", "AI_SYSTEM")
        for c in await db.scalars(
            select(Case)
            .where(Case.pack == await current(db), Case.state == "RESOLVED")
            .with_for_update(skip_locked=True)
        ):
            await remind_if_due(db, c, at)
        expired = select(Vault.id).where(Vault.expires <= at)

        await db.execute(update(Chat).where(Chat.vault.in_(expired)).values(vault=None))
        await db.execute(delete(Vault).where(Vault.expires <= at))
        await db.execute(delete(CaseCallback).where(CaseCallback.expires <= at))
        rows = await db.scalars(
            select(Case)
            .where(
                Case.pack == await current(db),
                Case.state.notin_(["RESOLVED", "CLOSED"]),
                Case.deadline <= at + timedelta(hours=4),
            )
            .with_for_update(skip_locked=True)
        )
        for c in rows:
            await escalate_due(db, c, at)


async def escalate_due(db, c, at):
    # A case row lock and unique action keys protect overlapping scheduler runs.
    if c.details.get("policy_version") in ("V2", "V3", "V4"):
        from .workflow import advance

        return await advance(db, c, at)
    steps = sla.due(c, at)
    if not steps:
        return
    keys = {kind: f"{c.id}:{c.episode}:{kind}" for kind in steps}
    recorded = set(
        await db.scalars(select(Action.key).where(Action.key.in_(keys.values())))
    )
    for kind, key in keys.items():
        if key in recorded:
            continue
        role = sla.recipient(c, kind)
        await record(
            db,
            c,
            kind,
            dict(deadline=utc(c.deadline).isoformat(), risk=None, recipient=role),
        )
        _, dept = await mapping(db, c.pack, c.details)
        recipients = select(User.id).where(User.role == role)
        if role != "district":
            recipients = recipients.where(User.dept == dept.code)
        if role not in sla.OVERSIGHT:
            recipients = recipients.where(User.zone == dept.zone)
        for account in await db.scalars(recipients.order_by(User.id)):
            db.add(
                Event(
                    owner=account,
                    chat=None,
                    kind="sla.alert",
                    payload=dict(ref=c.id, step=kind),
                    trace=c.id,
                )
            )


async def reopen(db, c, cat, reason, actor, *, preserve_deadline=False):
    _, dept = await mapping(db, c.pack, c.details)

    await db.execute(
        update(RepairCheck)
        .where(
            RepairCheck.ref == c.id,
            RepairCheck.episode == c.episode,
            RepairCheck.result == "pending",
        )
        .values(result="superseded", decided=now())
    )
    c.episode += 1
    c.details = dict(c.details, awaiting_confirmation=False, work_note=None)
    if c.details.get("policy_version") in ("V2", "V3", "V4") and not preserve_deadline:
        from .workflow import advance

        await advance(db, c, now(), True)
    elif not preserve_deadline:
        c.deadline = now() + timedelta(hours=cat.hours)
    await status(db, c, "REOPENED", actor)
    role = (
        "reviewer"
        if c.restricted
        else ("department_head" if c.details.get("level", 0) >= 2 else "supervisor")
    )
    await record(db, c, "closure_alert", dict(reason=reason, role=role, simulated=True))
    await webhook(db, c, "escalation", dict(reason=reason, role=role, dept=dept.code))
    if c.details.get("level") and not preserve_deadline:
        return
    for account in await db.scalars(
        select(User.id).where(
            User.role == role, User.zone == dept.zone, User.dept == dept.code
        )
    ):
        db.add(
            Event(
                owner=account,
                chat=None,
                kind="closure_alert",
                payload=dict(ref=c.id, reason=reason),
                trace=c.trace,
            )
        )


async def resolution(db, c, u, body, dispute, sync_fp=None):
    fp = sync_fp or fingerprint([c.id, body.version, dispute])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    require(
        c.state == "RESOLVED"
        and c.version == body.version
        and c.pack == await current(db),
        409,
    )
    cat, _ = await mapping(db, c.pack, c.details)
    photo = await db.scalar(
        select(Completion.id).where(
            Completion.ref == c.id, Completion.episode == c.episode
        )
    )
    missing = (
        not photo
        and not c.details.get("work_note")
        and not await find(db, c, "verified_mock_completion")
    )
    await record(
        db,
        c,
        "missing proof" if missing else "dispute" if dispute else "accepted",
        dict(deadline=utc(c.deadline).isoformat()),
        u.id,
    )
    if dispute or missing:
        await reopen(db, c, cat, "missing proof" if missing else "still active", u.id)
    else:
        await status(db, c, "CLOSED", u.id)
    db.add(
        Operation(owner=u.id, key=str(body.operation), fingerprint=fp, receipt=view(c))
    )
    return view(c)
