import hashlib
import json
import math
import os
from datetime import timedelta
from typing import Literal
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, update

from . import i18n, urgency
from .db import (
    Audit,
    Case,
    Category,
    Chat,
    Current,
    Department,
    Event,
    Operation,
    Outbox,
    Support,
    User,
    Vault,
    now,
    uid,
    utc,
)
from .geo import nearest_zone, protect_terms, valid_pin
from .intake_text import needs_issue
from .lexicon import suggest
from .privacy import mask, seal


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Assisted(Input):
    role: Literal["neighbor", "family", "anganwadi", "volunteer"]
    consent: Literal[True]
    alias: str = Field(default="", max_length=80)
    phone: str = Field(default="", pattern=r"^(?:\+?[0-9]{8,15})?$")


class Draft(Input):
    selected_services: list[Literal["water", "electric", "road", "drainage"]] | None = (
        Field(default=None, max_length=4)
    )
    answers: dict | None = None
    assisted: Assisted | None = None
    description: str = Field(min_length=2, max_length=2000)
    category: str = Field(max_length=64)
    zone: str = Field(max_length=64)
    urgency: Literal["low", "normal", "high", "unknown"]
    affected: int | None = Field(default=None, ge=1, le=1000000)
    version: int = Field(ge=0)
    consent: bool = False
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)
    locality: str | None = Field(default=None, max_length=120)
    location_precision: Literal["pin", "taluka", "gps"] | None = None


class Confirm(Input):
    version: int = Field(gt=0)
    operation: UUID
    confirm: Literal[True]


class RateLimited(Exception):
    """Structured 429 raised by database-enforced flood controls."""

    detail = "Message limit reached. Wait before sending another message."

    def __init__(
        self,
        code: str,
        retry_after: int,
        *,
        actor=None,
        ref=None,
        trace=None,
        decision=None,
        window: int = 60,
    ):
        super().__init__(code)
        self.code = code
        self.retry_after = max(1, int(retry_after))
        self.actor = actor
        self.ref = ref
        self.trace = trace
        self.decision = decision
        self.window = max(1, int(window))


def require(ok, code=403, reason="not allowed"):
    if not ok:
        raise HTTPException(code, reason)


async def current(db):
    return (
        await db.get(Current, 1, with_for_update={"read": True}, populate_existing=True)
    ).pack


async def mapping(db, pack, data):
    row = (
        await db.execute(
            select(Category, Department)
            .join(Department)
            .where(
                Department.pack == pack,
                Department.zone == data["zone"],
                Category.code == data["category"],
            )
        )
    ).first()
    require(row, 409, "unmapped category or location")
    return row


def policy_result(cat, d, verified=False):
    if cat.hidden or cat.sensitive or d.get("risk", True):
        return "RESTRICTED", "protected_review"
    checks = (
        ((cat.policy_data or {}).get("review"), "policy_requires_review"),
        (d.get("followup"), "missing_policy_answers"),
        (d["urgency"] in ("high", "unknown"), "urgency_review"),
        (not d.get("affected"), "missing_impact"),
        (cat.code == "other", "unclassified"),
        (d.get("ai_review_required"), "image_screening"),
        (d.get("photo_unresolved"), "unverified_photo"),
        (cat.policy_data and d.get("confidence", 0) < 0.9, "low_confidence"),
    )
    for required, reason in checks:
        if required:
            return "MANUAL", reason
    if (
        cat.eligible
        and cat.code in ("receipt", "C028")
        and d.get("confidence", 0) >= 0.9
    ):
        return (
            ("RESOLVE", "verified")
            if verified
            else ("MOCK_ONLY", "verification_required")
        )
    return "ASSIGN", "department_assignment"


def policy(cat, d, verified=False):
    return policy_result(cat, d, verified)[0]


async def scoped_chat(db, u, id, *, finalize=False):
    require(u.role == "citizen")
    if finalize:
        await db.get(User, u.id, with_for_update=True)
    # A join and a submission consume the same draft but write different tables.
    # SQLite ignores FOR UPDATE. Acquire its writer lock before checking either.
    if finalize and db.bind.dialect.name == "sqlite":
        await db.execute(
            update(Chat)
            .where(Chat.id == id, Chat.owner == u.id)
            .values(version=Chat.version)
        )
    c = await db.get(Chat, id, with_for_update=True)
    require(c and c.owner == u.id, 404)
    return c


async def owned(db, u, ref):
    c = await db.get(Case, ref, with_for_update=True)
    require(c and c.owner == u.id and u.role == "citizen", 404)
    return c


def can_review(u, c, dept):
    # Admin is the cross-department/district operations role for public cases.
    # Restricted/sensitive cases stay strictly with a scoped reviewer.
    if c.restricted:
        return u.role == "reviewer" and u.dept == dept.code and u.zone == dept.zone
    if u.role == "admin":
        return True
    return (
        u.role in ("officer", "supervisor", "reviewer")
        and u.dept == dept.code
        and u.zone == dept.zone
    )


async def emit(db, chat, kind, payload, trace=None):
    # Serialize sequence allocation through commit to avoid replay gaps.
    if db.bind.dialect.name == "postgresql":
        from sqlalchemy import text

        await db.execute(
            text("select pg_advisory_xact_lock(7411, hashtext(:owner))"),
            {"owner": chat.owner},
        )
    db.add(
        Event(
            chat=chat.id,
            owner=chat.owner,
            kind=kind,
            payload=payload,
            trace=trace or chat.id,
        )
    )


async def broadcast(db, kind, payload, trace=None):
    # Ownerless event (owner/chat NULL) replayed to every authenticated cursor;
    # used for region-wide advisory updates that are not tied to one session.
    if db.bind.dialect.name == "postgresql":
        from sqlalchemy import text

        await db.execute(text("select pg_advisory_xact_lock(7411, 0)"))
    db.add(
        Event(chat=None, owner=None, kind=kind, payload=payload, trace=trace or uid())
    )


def audit(db, c, actor, reason, **fields):
    db.add(
        Audit(
            actor=actor,
            ref=c.id,
            trace=c.trace,
            decision=dict(
                episode=c.episode,
                rule=c.pack,
                state=c.state,
                version=c.version,
                reason=reason,
                model=fields.pop(
                    "model", "policy-v1" if actor == "AI_SYSTEM" else "human-v1"
                ),
                confidence=fields.pop("confidence", None),
                evidence=fields.pop("evidence", []),
                **fields,
            ),
        )
    )


def completion_distance_limit():
    try:
        value = float(os.getenv("COMPLETION_MAX_DISTANCE_M", "250"))
    except ValueError:
        return 250.0
    return value if math.isfinite(value) and value >= 0 else 250.0


def view(c):
    data = dict(
        ref=c.id,
        chat=c.chat,
        category=c.details["category"],
        urgency=c.details.get("urgency", "unknown"),
        zone=c.details["zone"],
        state=c.state,
        version=c.version,
        deadline=utc(c.deadline).isoformat() if c.deadline else None,
        episode=c.episode,
        trace=c.trace,
        restricted=c.restricted,
        masked_count=len(c.details.get("entities") or []),
    )
    for key in (
        "impact",
        "ai_review_required",
        "notified_depts",
        "notified_at",
        "external_alert_queued",
        "linked_services",
        "evidence_mode",
        "followup",
        "policy_version",
        "level",
        "needs_human_intervention",
        "verification",
        "awaiting_confirmation",
        "reminded",
    ):
        if key in c.details:
            data[key] = c.details[key]
    # Exact coordinates stay with the owner and scoped staff only; never in
    # public feeds and never for restricted cases.
    if not c.restricted and (c.lat is not None or c.locality):
        data["location"] = dict(
            lat=c.lat,
            lon=c.lon,
            locality=c.locality,
            precision=c.location_precision,
        )
    return data


def intake_context(draft, *, private=False):
    """Server-set provenance stays attached through ordinary draft edits."""
    return {
        key: draft[key]
        for key in (
            ("channel", "filed_by", "on_behalf_of", "ai_review_required")
            if private
            else ("channel", "filed_by")
        )
        if key in draft
    }


def visible_draft(draft):
    return {k: v for k, v in draft.items() if k not in ("on_behalf_of", "_impact_key")}


def snapshot(chat):
    return dict(
        chat=chat.id,
        version=chat.version,
        pack=chat.pack,
        draft=visible_draft(chat.draft),
    )


async def pack_zones(db, pack):
    return set(await db.scalars(select(Department.zone).where(Department.pack == pack)))


def apply_location(data: dict, zones):
    """Validate an optional pin and derive the authoritative zone server-side."""
    has_lat = data.get("lat") is not None
    has_lon = data.get("lon") is not None
    if has_lat != has_lon:
        require(False, 422, "Both latitude and longitude are required")
    if has_lat:
        require(valid_pin(data["lat"], data["lon"]), 422, "Location outside district")
        zone = nearest_zone(data["lat"], data["lon"], zones)
        require(zone, 409, "unmapped location")
        data["zone"] = zone
        data["location_precision"] = data.get("location_precision") or "pin"
    elif data.get("location_precision") == "pin":
        data["location_precision"] = "taluka"
    return data


async def edit(db, u, chat, d, *, estimate=None):
    require(
        chat.version == d.version
        and not await db.scalar(select(Support.id).where(Support.chat == chat.id))
        and not await db.scalar(select(Case.id).where(Case.chat == chat.id)),
        409,
        "draft changed",
    )
    pack = await current(db)
    from .guard import guard
    from .policy_pack import category_version, missing
    from .updates import clean_answers

    d = d.model_copy(update={"description": guard(db, chat, d.description)})
    data = d.model_dump(exclude={"version", "consent", "assisted", "answers"})
    data.update(intake_context(chat.draft, private=True))
    zones = await pack_zones(db, pack)
    require(not needs_issue(d.description, zones), 422, "Describe the issue")
    apply_location(data, zones)
    cat, _ = await mapping(db, pack, data)
    meta = cat.policy_data or {}
    version = category_version(meta)
    if chat.draft.get("photo_unresolved") and cat.code == chat.draft.get("category"):
        data["photo_unresolved"] = True
    if version:
        saved = (
            chat.draft.get("answers", {})
            if chat.draft.get("category") == cat.code
            else {}
        )
        values = clean_answers(meta, d.answers or {}, saved)
        data.update(
            answers=values,
            followup=missing(meta, values),
            policy_version=version,
        )
    if d.assisted:
        import base64

        data.update(
            channel="assisted",
            filed_by=dict(helper=True, role=d.assisted.role, consent=True),
            on_behalf_of=base64.b64encode(
                seal(d.assisted.model_dump_json().encode(), "assisted:" + chat.id)
            ).decode(),
        )
    protect = protect_terms(zones)
    protected = mask(d.description, protect=protect)
    locality_risky = False
    if data.get("locality"):
        place = mask(data["locality"], protect=protect)
        data["locality"] = place.text[:120]
        locality_risky = place.risky
    exact = protected.text.lower().strip(" .।") in {
        "get digital receipt",
        "digital receipt",
        "पावती",
        "रसीद",
    }
    # A change of category must not remove an earlier restriction.
    hints = set(filter(None, [chat.draft.get("category"), suggest(protected.text)]))
    flagged = await db.scalar(
        select(Category.id)
        .join(Department)
        .where(
            Department.pack == pack,
            Category.code.in_(hints),
            Category.sensitive | Category.hidden,
        )
        .limit(1)
    )
    data.update(
        description=protected.text[:2000],
        risk=protected.risky
        or locality_risky
        or bool(chat.draft.get("risk"))
        or bool(flagged)
        or cat.hidden
        or cat.sensitive,
        entities=list(
            dict.fromkeys(
                tag
                for tag in [*(chat.draft.get("entities") or []), *protected.entities]
                if tag in protected.text[:2000]
            )
        ),
        confidence=1.0
        if (exact and cat.code == "receipt")
        or (
            cat.policy_data
            and suggest(protected.text) == cat.code
            and (
                cat.code != "C028"
                or protected.text.lower().strip(" .")
                in {"complaint routed to wrong department", "wrong department"}
            )
        )
        else 0.0,
    )
    if estimate is None and (
        d.urgency == "unknown"
        or (
            chat.draft.get("urgency_estimate")
            and chat.draft.get("urgency") == d.urgency
        )
    ):
        masked = d.model_copy(
            update={"description": data["description"], "zone": data["zone"]}
        )
        data["urgency"], estimate = await urgency.estimate(
            db, pack, masked, data["risk"]
        )
    if estimate:
        data["urgency_estimate"] = estimate
    from .coordination import plan

    same = all(
        chat.draft.get(k) == data.get(k) for k in ("category", "zone", "description")
    )
    selected = d.selected_services
    if (
        not same
        and chat.draft.get("category")
        and selected == chat.draft.get("selected_services")
    ):
        selected = None
    if same and "selected_services" not in d.model_fields_set:
        selected = chat.draft.get("selected_services")
    await plan(db, pack, data, selected)
    data["policy_gate"] = policy(cat, data)
    if d.consent and protected.entities and not cat.hidden:
        v = Vault(
            owner=u.id,
            encrypted=seal(json.dumps(protected.entities).encode(), chat.id),
            expires=now() + timedelta(days=7),
        )
        db.add(v)
        await db.flush()
        chat.vault = v.id
    else:
        chat.vault = None
    chat.version += 1
    chat.pack = pack
    data["lang"] = chat.draft.get("lang") or i18n.detect_lang(protected.text)
    chat.draft = data
    db.add(
        Audit(
            actor=u.id,
            trace=chat.id,
            decision=dict(
                reason="draft saved",
                **intake_context(chat.draft),
                rule=pack,
                version=chat.version,
                outcome="Ready for confirmation",
            ),
        )
    )
    await emit(db, chat, "draft", snapshot(chat))
    return snapshot(chat)


def fingerprint(payload):
    return hashlib.sha256(
        json.dumps(payload, sort_keys=True, default=str).encode()
    ).hexdigest()


async def previous(db, u, key, fp):
    op = await db.scalar(
        select(Operation).where(Operation.owner == u.id, Operation.key == str(key))
    )
    if op:
        require(op.fingerprint == fp, 409, "operation reused")
    return op.receipt if op else None


async def submit(db, u, chat, d, sync_fp=None):
    fp = sync_fp or fingerprint([chat.id, d.version])
    if receipt := await previous(db, u, d.operation, fp):
        return receipt
    require(
        d.confirm is True
        and chat.version == d.version
        and chat.pack == await current(db)
        and not chat.draft.get("missing")
        and not await db.scalar(select(Support.id).where(Support.chat == chat.id))
        and not await db.scalar(select(Case.id).where(Case.chat == chat.id)),
        409,
        "preview again",
    )
    require(
        not needs_issue(chat.draft.get("description"), await pack_zones(db, chat.pack)),
        422,
        "Describe the issue",
    )
    cat, _ = await mapping(db, chat.pack, chat.draft)
    from .policy_pack import category_version, missing

    meta = cat.policy_data or {}
    version = category_version(meta)
    if version:
        chat.draft = dict(
            chat.draft,
            policy_version=version,
            followup=missing(meta, chat.draft.get("answers", {})),
        )
    from . import impact
    from .db import Upload

    value = impact.cached(chat) or impact.rules_score(
        chat.draft, *await impact.context(db, chat.pack, cat, chat.draft)
    )
    data = dict(chat.draft, impact=value)
    data.pop("_impact_key", None)
    data.pop("dept_clarification", None)
    if any(
        (scan or {}).get("ai_generated")
        for scan in await db.scalars(
            select(Upload.ai_check).where(Upload.chat == chat.id, Upload.complete)
        )
    ):
        data["ai_review_required"] = True
    rule = policy(cat, data)
    data["policy_gate"] = rule
    c = Case(
        id="CR-" + uid().replace("-", "")[:16].upper(),
        chat=chat.id,
        owner=u.id,
        pack=chat.pack,
        category=cat.id,
        state="HUMAN_REVIEW" if rule in ("RESTRICTED", "MANUAL") else "SUBMITTED",
        restricted=rule == "RESTRICTED",
        details=dict(data, evidence_mode=meta.get("evidence", "original")),
        lat=chat.draft.get("lat"),
        lon=chat.draft.get("lon"),
        locality=chat.draft.get("locality"),
        location_precision=chat.draft.get("location_precision"),
        deadline=now() + timedelta(hours=cat.hours),
    )
    db.add(c)
    await db.flush()
    from .workflow import start_tasks

    await start_tasks(db, c)
    receipt = view(c)
    db.add(Operation(owner=u.id, key=str(d.operation), fingerprint=fp, receipt=receipt))
    db.add(Outbox(ref=c.id, key=c.id, kind="triage", version=1))
    intake = await db.scalar(
        select(Audit).where(Audit.trace == chat.id).order_by(Audit.seq.desc()).limit(1)
    )
    audit(
        db,
        c,
        u.id,
        "confirmed",
        intake=chat.id,
        **intake_context(chat.draft),
        intake_head=intake.checksum if intake else None,
    )
    audit(
        db,
        c,
        "AI_SYSTEM",
        "impact score",
        source=value["source"],
        score=value["score"],
        disclaimer=value["disclaimer"],
    )
    audit(db, c, "AI_SYSTEM", rule)
    await emit(db, chat, "confirmation", receipt, c.trace)
    from .notification import enqueue_alert

    await enqueue_alert(db, c, "submitted")
    lang = chat.draft.get("lang", "en")
    await emit(
        db,
        chat,
        "message.delta",
        dict(text=i18n.t("received", lang, ref=c.id), lang=lang, mode="confirmation"),
        c.trace,
    )
    try:
        from .telemetry import public_demo, public_trace_url

        if public_demo(c):
            receipt["trace_url"] = public_trace_url(c.trace)
    except Exception:
        pass
    return receipt
