"""Shared incidents, private completion evidence and public tracking."""

import asyncio
import base64
import hashlib
import io
import json
import os
from datetime import datetime, timedelta
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException
from PIL import Image
from pydantic import Field
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from ml.pipeline import embeddings

from . import geo, sla
from . import matches as matches_module
from .actions import escalate_due, find, record, reopen, status
from .api import AUTH, DB, authorized
from .db import (
    Action,
    AdvisoryFeedback,
    AdvisoryNote,
    Audit,
    Case,
    CaseMessage,
    Category,
    Chat,
    CircleVote,
    Completion,
    Incident,
    Operation,
    RegionalAdvisory,
    Support,
    Upload,
    User,
    now,
    uid,
    utc,
)
from .domain import (
    Confirm,
    Input,
    audit,
    completion_distance_limit,
    current,
    emit,
    fingerprint,
    mapping,
    owned,
    pack_zones,
    policy,
    previous,
    require,
    scoped_chat,
    view,
)
from .privacy import seal, unseal
from .retrieval import similarity

router = APIRouter(prefix="/api/v1")


async def scores(db, description, candidates):
    descriptions = [c.details["description"] for c in candidates]
    lexical = [similarity(description, d) for d in descriptions]
    if (
        not candidates
        or db.bind.dialect.name != "postgresql"
        or not os.getenv("E5_PATH")
    ):
        return lexical
    # Only masked open-case descriptions in this category enter the local encoder.
    # Never mix historical reference cases into live incident matches.
    try:
        vectors = await asyncio.wait_for(
            asyncio.to_thread(embeddings, [description, *descriptions]), 5
        )
        async with db.begin_nested():
            distances = await db.scalars(
                text("""
                SELECT 1 - (cast(v as vector) <=> cast(:q as vector))
                FROM jsonb_array_elements_text(cast(:rows as jsonb)) WITH ORDINALITY AS t(v,n)
                ORDER BY n
            """),
                dict(
                    q=json.dumps(vectors[0].tolist()),
                    rows=json.dumps([v.tolist() for v in vectors[1:]]),
                ),
            )
            return [
                max(a, float(b)) if b and b >= 0.92 else a
                for a, b in zip(lexical, distances)
            ]
    except Exception:
        import logging

        logging.getLogger("civic.participation").warning(
            "semantic matching unavailable; lexical fallback"
        )
        return lexical


async def candidates(db, u, chat, ref=None):
    d = chat.draft
    if not d.get("category") or d.get("missing") or chat.pack != await current(db):
        return []
    cat, _ = await mapping(db, chat.pack, d)
    if policy(cat, d) in ("RESTRICTED", "MOCK_ONLY") or cat.code == "other":
        return []
    require(not await db.scalar(select(Case.id).where(Case.chat == chat.id)), 409)
    stmt = select(Case).where(
        Case.pack == chat.pack,
        Case.category == cat.id,
        ~Case.restricted,
        Case.created >= now() - timedelta(hours=48),
        Case.owner != u.id,
        Case.state.notin_(["RESOLVED", "CLOSED"]),
        ~Case.id.in_(select(Support.ref).where(Support.owner == u.id)),
        (Case.incident.is_(None) | Case.id.in_(select(Incident.anchor))),
    )
    if ref:
        stmt = stmt.where(Case.id == ref).with_for_update()
    rows = list(await db.scalars(stmt.order_by(Case.created.desc()).limit(30)))
    ranked = sorted(
        zip(await scores(db, d["description"], rows), rows),
        key=lambda p: p[0],
        reverse=True,
    )
    return [c for score, c in ranked if score >= 0.72]


@router.get("/intake/sessions/{id}/matches")
async def match(id: str, db=DB, u=AUTH):
    chat = await scoped_chat(db, u, id)
    rows = await candidates(db, u, chat)
    if not rows:
        return None
    c = rows[0]
    count = 1 + await db.scalar(
        select(func.count()).select_from(Support).where(Support.ref == c.id)
    )
    return dict(
        ref=c.id,
        count=count if count >= 3 else None,
        version=chat.version,
        created=utc(c.created),
    )


class Join(Confirm):
    ref: str = Field(pattern=r"^CR-[A-F0-9]{16}$")


@router.post("/intake/sessions/{id}/join")
async def join(id: str, body: Join, db=DB, u=AUTH):
    chat = await scoped_chat(db, u, id, finalize=True)
    require(chat.version == body.version, 409)
    prior = await db.scalar(select(Support).where(Support.chat == id))
    if prior:
        require(prior.ref == body.ref, 409)
        return dict(ref=prior.ref)
    rows = await candidates(db, u, chat, body.ref)
    require(rows, 409, "Match unavailable. Refresh your draft.")
    c = rows[0]
    if not c.incident:
        incident = Incident(
            id=uid(), anchor=c.id, zone=c.details["zone"], service=c.details["category"]
        )
        db.add(incident)
        await db.flush()
        c.incident = incident.id
    db.add(Support(ref=c.id, owner=u.id, chat=id))
    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(409, "Already joined") from None
    audit(db, c, u.id, "joined")
    await emit(db, chat, "following", dict(ref=c.id, state=c.state))
    return dict(ref=c.id)


@router.get("/following")
async def following(db=DB, u=AUTH):
    voted = set(
        await db.scalars(select(CircleVote.ref).where(CircleVote.owner == u.id))
    )
    eligible = set(
        await db.scalars(
            select(Case.id)
            .join(Support, Support.ref == Case.id)
            .join(Completion, Completion.ref == Case.id)
            .where(
                Support.owner == u.id,
                Case.state == "RESOLVED",
                Case.pack == await current(db),
                Completion.episode == Case.episode,
                Support.created < Completion.created,
            )
        )
    )
    return [
        dict(
            episode=c.episode,
            can_signal=c.id in eligible and c.id not in voted,
            ref=c.id,
            state=c.state,
            zone=c.details["zone"],
            category=c.details["category"],
        )
        for c in await db.scalars(
            select(Case)
            .join(Support)
            .where(Support.owner == u.id, ~Case.restricted)
            .order_by(Support.created.desc())
        )
    ]


class Estimate(Confirm):
    target: datetime


class DelayUpdate(Estimate):
    reason: sla.DelayReason
    step: Literal[
        "breach", "department_escalation", "district_escalation", "mandatory_review"
    ]


async def save_sla_action(db, u, c, body, kind, payload, fp):
    c.version += 1
    receipt = dict(ref=c.id, version=c.version)
    try:
        await record(db, c, kind, dict(**payload, version=c.version), u.id)
        db.add(
            Operation(
                owner=u.id, key=str(body.operation), fingerprint=fp, receipt=receipt
            )
        )
        await db.flush()
    except IntegrityError as exc:
        raise HTTPException(409, "Concurrent update. Refresh the case.") from exc
    return receipt


@router.post("/officer/{ref}/delay")
async def delay_update(ref: str, body: DelayUpdate, db=DB, u=AUTH):
    c, _ = await authorized(db, u, ref)
    fp = fingerprint(["delay", ref, body.model_dump()])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    require(
        c.state not in ("SUBMITTED", "TRIAGED", "RESOLVED", "CLOSED")
        and c.version == body.version,
        409,
    )
    require(
        body.target.tzinfo and now() < utc(body.target),
        422,
        "Select a future completion time",
    )
    await escalate_due(db, c, now())
    alert = await sla.current_alert(db, c)
    require(
        alert and alert["step"] == body.step and alert["needs_update"],
        409,
        "Refresh the escalation",
    )
    return await save_sla_action(
        db,
        u,
        c,
        body,
        "delay_update",
        dict(
            step=alert["step"], target=utc(body.target).isoformat(), reason=body.reason
        ),
        fp,
    )


@router.post("/officer/{ref}/administrative-review")
async def administrative_review(ref: str, body: Confirm, db=DB, u=AUTH):
    require(u.role in ("district", "reviewer"))
    c = await db.get(Case, ref, with_for_update=True)
    require(c and c.pack == await current(db), 404)
    cat, dept = await mapping(db, c.pack, c.details)
    alert = await sla.current_alert(db, c)
    if c.restricted:
        await authorized(db, u, ref)
    else:
        require(
            not cat.sensitive
            and not cat.hidden
            and sla.oversight_allowed(u, c, dept, alert)
        )
    fp = fingerprint(["administrative-review", ref, body.model_dump()])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    require(
        alert
        and alert["needs_review"]
        and not alert["needs_update"]
        and c.version == body.version,
        409,
    )
    plan = await db.scalar(
        select(Action)
        .where(
            Action.ref == c.id,
            Action.kind == "delay_update",
            Action.key.like(f"{c.id}:{c.episode}:delay_update:%"),
        )
        .order_by(Action.created.desc())
    )
    require(plan, 409)
    return await save_sla_action(db, u, c, body, "admin_review", dict(plan=plan.id), fp)


async def save_receipt(db, u, c, body, fp):
    receipt = view(c)
    db.add(
        Operation(owner=u.id, key=str(body.operation), fingerprint=fp, receipt=receipt)
    )
    try:
        await db.flush()
    except IntegrityError as exc:
        raise HTTPException(409, "Concurrent operation") from exc
    return receipt


@router.post("/officer/{ref}/eta")
async def set_eta(ref: str, body: Estimate, db=DB, u=AUTH):
    c, _ = await authorized(db, u, ref)
    fp = fingerprint(["eta", ref, body.model_dump()])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    require(
        c.state == "IN_PROGRESS"
        and body.version == c.version
        and not await find(db, c, "officer_eta"),
        409,
    )
    require(
        body.target.tzinfo and utc(body.target) > now(),
        422,
        "Select a future completion time",
    )
    alert = await sla.current_alert(db, c)
    require(
        "breach" not in sla.due(c, now())
        and (not alert or alert["step"] == "pre_breach"),
        409,
        "Use the delay update",
    )
    c.version += 1
    await record(db, c, "officer_eta", dict(target=utc(body.target).isoformat()), u.id)
    return await save_receipt(db, u, c, body, fp)


class Finish(Confirm):
    note: str = Field(default="", max_length=1000)
    lat: float | None = None
    lon: float | None = None
    accuracy_m: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    location_source: Literal["gps", "pin", "exif"] | None = None
    captured_at: datetime | None = None
    photo: str = Field(default="", max_length=7000000)


def sanitize(data):
    try:
        raw = base64.b64decode(data, validate=True)
        if len(raw) > 5000000:
            raise ValueError
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG"]) as image:
            if image.width * image.height > 12000000:
                raise ValueError
            buf = io.BytesIO()
            image.convert("RGB").save(buf, "JPEG", quality=85)
            return buf.getvalue()
    except Exception:
        require(False, 422, "Invalid completion photo")


@router.post("/officer/{ref}/complete")
async def complete(ref: str, body: Finish, db=DB, u=AUTH):
    c, cat = await authorized(db, u, ref)
    payload = body.model_dump(mode="json")
    if body.captured_at is not None:
        payload["captured_at"] = utc(body.captured_at).isoformat()
    fp = fingerprint(["complete", ref, payload])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    require(c.state == "IN_PROGRESS" and body.version == c.version, 409)
    pinned = body.lat is not None or body.lon is not None
    if pinned:
        require(geo.valid_pin(body.lat, body.lon), 422, "Invalid completion pin")
    else:
        require(body.accuracy_m is None and body.location_source is None, 422)
    if body.captured_at:
        require(
            body.captured_at.tzinfo
            and utc(body.captured_at) <= now() + timedelta(minutes=5),
            422,
            "Invalid capture time",
        )
    distance = (
        geo.distance_m(body.lat, body.lon, c.lat, c.lon)
        if pinned and geo.valid_pin(c.lat, c.lon)
        else None
    )
    mismatch = distance is not None and distance > completion_distance_limit()
    # Recheck wall time under lock even if the periodic scan has not run yet.
    await escalate_due(db, c, now())
    alert = await sla.current_alert(db, c)
    require(
        not alert or not (alert["needs_update"] or alert["needs_review"]),
        409,
        "Delay update or administrative review required",
    )
    from .workflow import gate, signal

    await gate(db, c)
    mode = (cat.policy_data or {}).get("evidence")
    from .deepfake import decode, screen

    ai_check = await screen(decode(body.photo)) if body.photo else None
    if mode == "officer_note" and not (ai_check and ai_check["ai_generated"]):
        from .privacy import mask

        require(len(body.note.strip()) >= 10, 422, "Work note required")
        c.details = dict(c.details, work_note=mask(body.note).text)
        await record(db, c, "work_note", dict(episode=c.episode), u.id)
        await status(db, c, "RESOLVED", u.id)
        return await save_receipt(db, u, c, body, fp)
    if not body.photo:
        await reopen(db, c, cat, "missing proof", u.id, preserve_deadline=True)
        return await save_receipt(db, u, c, body, fp)
    require(len(body.photo) <= 6666668, 413)
    jpeg = await asyncio.to_thread(sanitize, body.photo)
    digest = hashlib.sha256(jpeg).hexdigest()
    before = list(
        await db.scalars(select(Upload).where(Upload.chat == c.chat, Upload.complete))
    )
    require(
        all(jpeg != unseal(row.encrypted, c.chat + row.digest) for row in before),
        422,
        "Use a new after photo",
    )
    require(
        not await db.scalar(select(Completion.id).where(Completion.digest == digest)),
        422,
        "Photo already used",
    )
    from .inspection import classify

    verdict = await classify(db, c, body, jpeg, before, mismatch, ai_check)
    pending = ai_check["ai_generated"] or (
        mode == "before_after" and verdict != "Matched"
    )
    db.add(
        Completion(
            lat=body.lat,
            lon=body.lon,
            accuracy_m=body.accuracy_m,
            location_source=body.location_source,
            captured_at=utc(body.captured_at) if body.captured_at else None,
            distance_to_case_m=distance,
            geotag_mismatch=mismatch,
            ref=ref,
            episode=c.episode,
            encrypted=seal(jpeg, f"{ref}:{c.episode}"),
            digest=digest,
        )
    )
    await record(
        db, c, "after_photo", dict(episode=c.episode, geotag_mismatch=mismatch), u.id
    )
    if pending:
        from .domain import mapping

        _, dept = await mapping(db, c.pack, c.details)
        c.details = dict(
            c.details, verification=dict(c.details["verification"], pending=True)
        )
        await signal(db, c, "reviewer", dept.code, "proof.review")
    await status(db, c, "HUMAN_REVIEW" if pending else "RESOLVED", u.id)
    return await save_receipt(db, u, c, body, fp)


@router.post("/officer/{ref}/reopen")
async def withdraw_completion(ref: str, body: Confirm, db=DB, u=AUTH):
    """Withdraw pending proof. A closed decision or a running SLA cannot be reset."""
    c, cat = await authorized(db, u, ref)
    fp = fingerprint(["withdraw_completion", ref, body.model_dump()])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    require(c.state == "RESOLVED" and c.version == body.version, 409)
    await reopen(db, c, cat, "completion withdrawn", u.id)
    return await save_receipt(db, u, c, body, fp)


@router.get("/grievances/{ref}/proof")
async def proof(ref: str, db=DB, u=AUTH):
    c = (
        await owned(db, u, ref)
        if u.role == "citizen"
        else (await authorized(db, u, ref))[0]
    )
    after = await db.scalar(
        select(Completion).where(Completion.ref == ref, Completion.episode == c.episode)
    )
    before = await db.scalar(
        select(Upload)
        .where(Upload.chat == c.chat, Upload.complete)
        .order_by(Upload.created)
    )
    audit(db, c, u.id, "proof accessed")
    return dict(
        **(
            {
                "geotag": dict(
                    lat=after.lat,
                    lon=after.lon,
                    accuracy_m=after.accuracy_m,
                    location_source=after.location_source,
                    captured_at=utc(after.captured_at) if after.captured_at else None,
                    distance_to_case_m=after.distance_to_case_m,
                    geotag_mismatch=after.geotag_mismatch,
                )
            }
            if after
            and after.lat is not None
            and (not c.restricted or u.role == "reviewer")
            else {}
        ),
        before=base64.b64encode(
            unseal(before.encrypted, c.chat + before.digest)
        ).decode()
        if before
        else None,
        after=base64.b64encode(unseal(after.encrypted, f"{ref}:{c.episode}")).decode()
        if after
        else None,
    )


STAGES = {
    "department transfer": "Department transfer",
    "evidence submitted": "Evidence received for review",
    "confirmed": "Submitted",
    "after_photo": "Photo submitted for review",
    "dispute": "Reporter disputed completion",
    "missing proof": "Missing proof",
    "verified_mock_completion": "Simulated receipt verified",
    "link_approved": "Incident link approved",
    "pre_breach": "Due within four hours",
    "TRIAGED": "Triaged",
    "HUMAN_REVIEW": "Manual review",
    "ASSIGNED": "Assigned",
    "review accepted": "Work started",
    "work_order": "Work order",
    "eta": "SLA target",
    "officer_eta": "Estimated completion",
    "IN_PROGRESS": "Work started",
    "RESOLVED": "Awaiting citizen confirmation",
    "CLOSED": "Citizen confirmed",
    "REOPENED": "Reopened",
    "repair_confirmed": "Incomplete repair verified",
    "breach": "SLA overdue",
    "department_escalation": "Department head queue",
    "district_escalation": "District administration queue",
    "mandatory_review": "Administrative review required",
    "delay_update": "Revised completion estimate",
    "admin_review": "Administrative review recorded",
}


@router.get("/public/timeline/{ref}")
async def timeline(ref: str, db=DB):
    c = await db.get(Case, ref)
    require(c and not c.restricted, 404)
    cat, dept = await mapping(db, c.pack, c.details)
    require(not cat.hidden and not cat.sensitive, 404)
    rows = await db.execute(
        select(Audit, User.role)
        .outerjoin(User, User.id == Audit.actor)
        .where((Audit.ref == ref) | ((Audit.trace == c.chat) & Audit.ref.is_(None)))
        .order_by(Audit.created, Audit.seq)
    )
    # Each transfer starts a new episode. Attribute older milestones to the
    # department responsible at that time, including after multiple transfers.
    rows = list(rows)
    transfers = [
        (a.decision["episode"], a.decision["from_department"])
        for a, _ in rows
        if a.decision.get("reason") == "department transfer"
    ]

    def responsible(episode):
        return next(
            (previous for number, previous in transfers if episode < number), dept.code
        )

    return [
        dict(
            stage=STAGES[a.decision["reason"]],
            role=role or "system",
            department=responsible(a.decision.get("episode", 0)),
            at=utc(a.created),
            audit=a.id,
            target=a.decision.get("target"),
        )
        for a, role in rows
        if a.decision.get("reason") in STAGES
    ]


class CircleSignal(Input):
    signal: Literal["active", "fixed"]
    episode: int = Field(ge=1)


@router.post("/following/{ref}/signal")
async def signal(ref: str, body: CircleSignal, db=DB, u=AUTH):
    """Only prior supporters can flag a completion. No changes to the case state."""
    require(u.role == "citizen")
    await db.get(User, u.id, with_for_update=True)
    c = await db.get(Case, ref, with_for_update=True)
    require(
        c and not c.restricted and c.owner != u.id and c.pack == await current(db), 404
    )
    member = await db.scalar(
        select(Support).where(Support.owner == u.id, Support.ref == ref)
    )
    require(member, 404)
    require(c.state == "RESOLVED" and c.episode == body.episode, 409)
    completion = await db.scalar(
        select(Completion).where(Completion.ref == ref, Completion.episode == c.episode)
    )
    require(completion and utc(member.created) < utc(completion.created), 409)
    require(
        not await db.scalar(
            select(CircleVote.id).where(CircleVote.owner == u.id, CircleVote.ref == ref)
        ),
        409,
        "Already reviewed",
    )
    daily = await db.scalar(
        select(func.count())
        .select_from(CircleVote)
        .where(
            CircleVote.owner == u.id, CircleVote.created >= now() - timedelta(days=1)
        )
    )
    burst = await db.scalar(
        select(func.count())
        .select_from(CircleVote)
        .where(
            CircleVote.ref == ref, CircleVote.created >= now() - timedelta(minutes=10)
        )
    )
    require(daily < 5 and burst < 3, 429, "Review limit reached")
    db.add(CircleVote(owner=u.id, ref=ref, signal=body.signal, episode=c.episode))
    try:
        await db.flush()
    except IntegrityError as exc:
        raise HTTPException(409, "Already reviewed") from exc
    audit(
        db,
        c,
        "participant",
        "community signal",
        outcome="Review requested" if body.signal == "active" else "Feedback recorded",
    )
    if body.signal == "active" and not await find(db, c, "community_review"):
        await record(db, c, "community_review", dict(episode=c.episode), notify=False)
    return dict(recorded=True)


@router.get("/officer/{ref}/passport")
async def passport(ref: str, db=DB, u=AUTH):
    from .ledger import verify

    c, _ = await authorized(db, u, ref)
    entries = list(
        await db.scalars(
            select(Audit)
            .where(Audit.trace.in_([c.chat, c.trace]))
            .order_by(Audit.trace, Audit.seq)
        )
    )
    intake = [r for r in entries if r.trace == c.chat]
    case = [r for r in entries if r.trace == c.trace]
    try:
        verify(entries)
    except ValueError as exc:
        raise HTTPException(409, "Audit integrity check failed") from exc
    if not case:
        raise HTTPException(409, "Missing case audit")
    for entry in case:
        if "intake_head" in entry.decision:
            expected = entry.decision["intake_head"]
            require(
                expected is None or any(r.checksum == expected for r in intake),
                409,
                "Missing intake",
            )
    roles = dict(
        (
            await db.execute(
                select(User.id, User.role).where(
                    User.id.in_({r.actor for r in entries})
                )
            )
        ).all()
    )
    result = []
    for row in intake + case:
        d = row.decision
        result.append(
            dict(
                id=row.id,
                at=utc(row.created),
                actor=roles.get(
                    row.actor,
                    row.actor if row.actor in ("AI_SYSTEM", "participant") else "staff",
                ),
                trace=row.trace,
                seq=row.seq,
                checksum=row.checksum,
                previous=row.previous,
                reason=d["reason"],
                rationale=d.get("rationale", d["reason"]),
                model=d.get("model", "legacy"),
                confidence=d.get("confidence"),
                policy=d.get("rule"),
                outcome=d.get("outcome", d.get("state", d["reason"])),
                evidence=d.get("evidence", []),
                receipt=d.get("receipt"),
                override=d.get("override", False),
                simulated=d.get("simulated", False),
                branches=d.get("branches", {}),
                run=d.get("run"),
                phraser=d.get("phraser"),
                synthesis_model=d.get("synthesis_model"),
            )
        )
    return result


class AppendOwn(Input):
    text: str = Field(min_length=2, max_length=1000)
    operation: UUID


class AppendPublic(Input):
    target_kind: Literal["case", "advisory"]
    target_id: str = Field(min_length=4, max_length=64)
    text: str = Field(min_length=2, max_length=1000)
    version: int = Field(ge=0)
    confirm: Literal[True]
    operation: UUID


@router.get("/intake/sessions/{id}/candidates")
async def match_candidates(id: str, db=DB, u=AUTH):
    chat = await scoped_chat(db, u, id)
    return await matches_module.candidates(db, u, chat)


async def _check_append_rate(db, u, ref: str):
    """Per-actor append cap so supporters cannot spam cases or lock out owners."""
    from .domain import RateLimited

    hour_ago = now() - timedelta(hours=1)
    day_ago = now() - timedelta(days=1)
    msg_hour = await db.scalar(
        select(func.count(CaseMessage.id)).where(
            CaseMessage.actor == u.id,
            CaseMessage.kind == "append",
            CaseMessage.created >= hour_ago,
        )
    )
    note_hour = await db.scalar(
        select(func.count(AdvisoryNote.id)).where(
            AdvisoryNote.owner == u.id,
            AdvisoryNote.created >= hour_ago,
        )
    )
    if (msg_hour or 0) + (note_hour or 0) >= 5:
        raise RateLimited("append_hourly", 3600, actor=u.id, ref=ref, window=3600)
    msg_day = await db.scalar(
        select(func.count(CaseMessage.id)).where(
            CaseMessage.actor == u.id,
            CaseMessage.kind == "append",
            CaseMessage.created >= day_ago,
        )
    )
    note_day = await db.scalar(
        select(func.count(AdvisoryNote.id)).where(
            AdvisoryNote.owner == u.id,
            AdvisoryNote.created >= day_ago,
        )
    )
    if (msg_day or 0) + (note_day or 0) >= 15:
        raise RateLimited("append_daily", 86400, actor=u.id, ref=ref, window=86400)


@router.post("/grievances/{ref}/append")
async def append_own(ref: str, body: AppendOwn, db=DB, u=AUTH):
    """Append a masked observation to the citizen's own open case."""
    from .thread import (
        _check_message_limits,
        _limits,
        _message_counts,
        _mock_notify,
        _record_audit,
    )

    await db.get(User, u.id, with_for_update=True)
    c = await owned(db, u, ref)
    require(c.state != "CLOSED", 409, "case closed")
    fp = fingerprint(["append_own", ref, body.model_dump(mode="json")])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    zones = await pack_zones(db, c.pack)
    clean = matches_module.mask_append(body.text, zones)
    _check_message_limits(u, c, await _message_counts(db, c, u), _limits())
    audit_id = _record_audit(db, c, u.id, "observation appended")
    msg = CaseMessage(
        id=uid(),
        ref=c.id,
        actor=u.id,
        sender="citizen",
        kind="append",
        body=clean,
        audit_id=audit_id,
        episode=c.episode,
    )
    db.add(msg)
    await db.flush()
    _, dept = await mapping(db, c.pack, c.details)
    _mock_notify(db, c, dept.code, msg.id, "case_append")
    target_chat = await db.get(Chat, c.chat)
    await emit(
        db,
        target_chat,
        "case.message",
        dict(ref=c.id, id=msg.id, sender="citizen", text=clean, kind="append"),
        c.trace,
    )
    receipt = dict(
        ref=c.id,
        id=msg.id,
        kind="append",
        body=clean,
        at=utc(msg.created or now()).isoformat(),
    )
    await matches_module.save_operation(db, u, body.operation, fp, receipt)
    return receipt


@router.post("/intake/sessions/{id}/append")
async def append_public(id: str, body: AppendPublic, db=DB, u=AUTH):
    """Follow a public case/advisory and append a masked observation."""
    from .thread import _mock_notify, _record_audit

    await db.get(User, u.id, with_for_update=True)
    chat = await scoped_chat(db, u, id, finalize=True)
    require(chat.version == body.version, 409)
    fp = fingerprint(["append_public", id, body.model_dump(mode="json")])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    zones = await pack_zones(db, chat.pack)
    clean = matches_module.mask_append(body.text, zones)
    if body.target_kind == "advisory":
        require(not chat.draft.get("risk"), 409, "Risky draft cannot follow advisory")
        require(
            not await db.scalar(select(Case.id).where(Case.chat == id)),
            409,
            "Draft already submitted",
        )
        a = await db.get(RegionalAdvisory, body.target_id, with_for_update=True)
        require(
            a
            and a.pack == chat.pack
            and a.published
            and a.verified_by
            and a.status not in ("RESOLVED", "CANCELLED"),
            409,
            "Advisory unavailable",
        )
        require(chat.draft.get("zone") == a.zone, 409, "Advisory outside your area")
        await _check_append_rate(db, u, a.id)
        note = AdvisoryNote(advisory=a.id, owner=u.id, body=clean)
        db.add(note)
        await db.flush()
        existing = await db.scalar(
            select(AdvisoryFeedback).where(
                AdvisoryFeedback.advisory_id == a.id,
                AdvisoryFeedback.owner == u.id,
            )
        )
        if not existing:
            db.add(AdvisoryFeedback(advisory_id=a.id, owner=u.id, vote="STILL_ACTIVE"))
            await db.flush()
            a.confirm_count = (a.confirm_count or 0) + 1
        await emit(
            db,
            chat,
            "append_saved",
            dict(advisory_id=a.id, id=note.id, kind="append", text=clean),
        )
        receipt = dict(
            advisory_id=a.id,
            id=note.id,
            kind="append",
            followed=True,
            body=clean,
            at=utc(note.created or now()).isoformat(),
        )
        await matches_module.save_operation(db, u, body.operation, fp, receipt)
        return receipt
    prior = await db.scalar(select(Support).where(Support.chat == id))
    if prior:
        require(prior.ref == body.target_id, 409, "Already joined another report")
        c = await db.get(Case, body.target_id, with_for_update=True)
        cat = await db.get(Category, c.category) if c and c.category else None
        require(
            c
            and c.pack == chat.pack
            and c.state not in ("RESOLVED", "CLOSED")
            and not c.restricted
            and (not cat or (not cat.hidden and not cat.sensitive)),
            409,
            "Match unavailable",
        )
    else:
        rows = await candidates(db, u, chat, body.target_id)
        require(rows, 409, "Match unavailable. Refresh your draft.")
        c = rows[0]
        if not c.incident:
            incident = Incident(
                id=uid(),
                anchor=c.id,
                zone=c.details["zone"],
                service=c.details["category"],
            )
            db.add(incident)
            await db.flush()
            c.incident = incident.id
        db.add(Support(ref=c.id, owner=u.id, chat=id))
        try:
            await db.flush()
        except IntegrityError:
            raise HTTPException(409, "Already joined") from None
        audit(db, c, u.id, "joined")
    await _check_append_rate(db, u, c.id)
    audit_id = _record_audit(db, c, u.id, "observation appended")
    msg = CaseMessage(
        id=uid(),
        ref=c.id,
        actor=u.id,
        sender="supporter",
        kind="append",
        body=clean,
        audit_id=audit_id,
        episode=c.episode,
    )
    db.add(msg)
    await db.flush()
    _, dept = await mapping(db, c.pack, c.details)
    _mock_notify(db, c, dept.code, msg.id, "case_append")
    await emit(
        db,
        await db.get(Chat, c.chat),
        "case.message",
        dict(ref=c.id, id=msg.id, sender="supporter", text=clean, kind="append"),
        c.trace,
    )
    await emit(db, chat, "following", dict(ref=c.id, state=c.state))
    receipt = dict(
        ref=c.id,
        id=msg.id,
        kind="append",
        joined=True,
        body=clean,
        at=utc(msg.created or now()).isoformat(),
    )
    await matches_module.save_operation(db, u, body.operation, fp, receipt)
    return receipt
