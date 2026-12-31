"""Masked two-way officer-citizen case thread and citizen-consented callback vault.

All message bodies pass through local PII masking before persistence or event replay.
Restricted and identity-hiding categories allow ONLY the anonymous masked thread with
a scoped reviewer — callback requests and contact sharing are strictly denied (403).
Mock receipts stay local. Opted-in external delivery runs through the outbox.

Citizen flood controls are enforced in the database inside the transaction (rolling
counts over `case_messages`), so restarts and multiple workers cannot bypass them.
Staff responses, callback revoke (`callback-revoke`) and officer contact views are
never rate-limited.
"""

import json
import math
import os
import re
from datetime import datetime, timedelta
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import Field
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError

from .api import AUTH, DB, authorized
from .db import (
    Action,
    Audit,
    Case,
    CaseCallback,
    CaseMessage,
    Chat,
    Operation,
    User,
    now,
    uid,
    utc,
)
from .domain import (
    Input,
    RateLimited,
    emit,
    fingerprint,
    mapping,
    owned,
    previous,
    require,
)
from .notification import enqueue_notification
from .privacy import mask, seal, unseal

router = APIRouter(prefix="/api/v1")

_POLICY_AUDIT_REASONS = {"RESTRICTED", "MANUAL", "MOCK_ONLY", "ASSIGN", "RESOLVE"}
_IGNORED_ACTIVITY_REASONS = {
    "impact score",
    "photo screening",
    "mock_notify",
    "community signal",
    "community_review",
    "thread_rate_limited",
    "confirmed",
    *_POLICY_AUDIT_REASONS,
}


class ThreadMessage(Input):
    text: str = Field(min_length=2, max_length=2000)
    operation: UUID


class CallbackRequest(Input):
    note: str = Field(default="", max_length=500)
    operation: UUID


class CallbackConsent(Input):
    contact: str = Field(min_length=7, max_length=120)
    consent: Literal[True]
    operation: UUID


class CallbackRevoke(Input):
    operation: UUID


class Escalate(Input):
    note: str = Field(default="", max_length=500)
    operation: UUID


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    try:
        return max(0, int(raw))
    except ValueError:
        return default


def _limits() -> dict:
    # Read per request so deployments (and tests) can tune limits without code.
    return dict(
        cooldown=_env_int("THREAD_MSG_COOLDOWN_SEC", 30),
        unanswered=_env_int("THREAD_UNANSWERED_MAX", 3),
        hourly=_env_int("THREAD_MSG_PER_HOUR", 5),
        episode=_env_int("THREAD_MSG_PER_EPISODE", 20),
        daily=_env_int("THREAD_MSG_PER_DAY", 15),
        callback_requests=_env_int("CALLBACK_REQUEST_PER_DAY", 1),
        callback_updates=_env_int("CALLBACK_CONSENT_PER_DAY", 2),
        escalate_wait_hours=_env_int("ESCALATE_WAIT_HOURS", 24),
        escalate_case_cap=_env_int("ESCALATE_PER_CASE", 1),
        escalate_case_hours=_env_int("ESCALATE_PER_CASE_HOURS", 48),
        escalate_week=_env_int("ESCALATE_PER_WEEK", 2),
        escalate_window_days=_env_int("ESCALATE_WINDOW_DAYS", 7),
    )


def _seconds_until(target: datetime) -> int:
    return max(1, int(math.ceil((utc(target) - now()).total_seconds())))


def _rolling_retry(
    times: list[datetime], cap: int, window: timedelta, nowdt: datetime
) -> tuple[datetime | None, bool]:
    """Return (next_allowed_at, blocked) for a rolling window cap."""
    if cap <= 0:
        return None, True
    cutoff = nowdt - window
    recent = sorted(t for t in times if utc(t) >= cutoff)
    if len(recent) < cap:
        return None, False
    # Need enough oldest entries to leave the window so count drops below cap.
    return utc(recent[len(recent) - cap]) + window, True


def _audit_window(code: str, limits: dict) -> int:
    return {
        "cooldown": max(1, limits["cooldown"]),
        "unanswered": 3600,
        "hourly": 3600,
        "episode": 3600,
        "daily": 86400,
        "callback_limit": 86400,
        "escalation_limit": 3600,
    }.get(code, 60)


def _raise_limit(u, c, code: str, retry_after: int, window: int):
    retry = max(1, int(math.ceil(retry_after)))
    decision = dict(
        rule=c.pack,
        state=c.state,
        version=c.version,
        reason="thread_rate_limited",
        model="human-thread",
        confidence=None,
        evidence=[],
        code=code,
        rule_code=code,
        retry_after=retry,
    )
    raise RateLimited(
        code,
        retry,
        actor=u.id,
        ref=c.id,
        trace=c.trace,
        decision=decision,
        window=window,
    )


async def _lock_account(db, u):
    # Serialize per-account rolling caps across cases on PostgreSQL. SQLite has
    # no row locks, so acquire its writer lock with a harmless no-op update.
    if db.bind.dialect.name == "sqlite":
        await db.execute(update(User).where(User.id == u.id).values(role=User.role))
        return
    await db.execute(select(User.id).where(User.id == u.id).with_for_update())


def _record_audit(db, c, actor_id, reason, **fields):
    row = Audit(
        id=uid(),
        actor=actor_id,
        ref=c.id,
        trace=c.trace,
        decision=dict(
            rule=c.pack,
            state=c.state,
            version=c.version,
            reason=reason,
            model="human-thread",
            confidence=None,
            evidence=[],
            **fields,
        ),
    )
    db.add(row)
    return row.id


async def _save_operation(db, u, operation, fp, receipt):
    # SQLite has no row locks: a concurrent duplicate operation UUID surfaces
    # as a unique-constraint race at flush. Translate it to a recoverable 409
    # (the transaction rolls back message/audit/mock_notify writes with it).
    db.add(Operation(owner=u.id, key=str(operation), fingerprint=fp, receipt=receipt))
    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(409, "conflict, retry") from None


def _mock_notify(db, c, target, message_id, kind):
    receipt = uid()
    db.add(
        Audit(
            actor="AI_SYSTEM",
            ref=c.id,
            trace=c.trace,
            decision=dict(
                rule=c.pack,
                reason="mock_notify",
                simulated=True,
                receipt=receipt,
                evidence=[receipt],
                outcome="Simulated notification recorded",
                rationale="Local notification only. No external dispatch.",
            ),
        )
    )
    db.add(
        Action(
            id=receipt,
            ref=c.id,
            kind="mock_notify",
            key=f"{c.id}:notify:{message_id}",
            payload=dict(
                channel="in_app_mock",
                target=target,
                event=kind,
                message=message_id,
                delivered=False,
                simulated=True,
            ),
        )
    )


def _msg_view(m, mine):
    return dict(
        id=m.id,
        sender=m.sender,
        kind=m.kind,
        body=m.body,
        at=utc(m.created).isoformat(),
        audit=m.audit_id,
        mine=mine,
    )


async def _callback_state(db, c, cat):
    if cat.hidden or c.restricted:
        return False, "unavailable", None
    cb = await db.scalar(select(CaseCallback).where(CaseCallback.ref == c.id))
    if cb:
        if utc(cb.expires) > now():
            return True, "shared", utc(cb.expires).isoformat()
        recent = await db.scalar(
            select(CaseMessage.kind)
            .where(
                CaseMessage.ref == c.id,
                CaseMessage.episode >= c.details.get("routing_episode", 1),
                CaseMessage.kind.in_(("callback_request", "callback_revoked")),
                CaseMessage.created > cb.expires,
            )
            .order_by(CaseMessage.created.desc(), CaseMessage.id.desc())
            .limit(1)
        )
        if recent == "callback_request":
            return True, "requested", None
        return True, "expired", None
    # No active row: the latest request/revoke message decides whether the
    # citizen should see a pending consent form again after revoking.
    latest = await db.scalar(
        select(CaseMessage.kind)
        .where(
            CaseMessage.ref == c.id,
            CaseMessage.episode >= c.details.get("routing_episode", 1),
            CaseMessage.kind.in_(("callback_request", "callback_revoked")),
        )
        .order_by(CaseMessage.created.desc(), CaseMessage.id.desc())
        .limit(1)
    )
    return True, ("requested" if latest == "callback_request" else "none"), None


async def _message_counts(db, c, u):
    rows = list(
        await db.scalars(
            select(CaseMessage)
            .where(
                CaseMessage.ref == c.id,
                CaseMessage.kind.in_(("message", "append")),
            )
            .order_by(CaseMessage.created.asc(), CaseMessage.id.asc())
        )
    )
    account_times = list(
        await db.scalars(
            select(CaseMessage.created)
            .select_from(CaseMessage)
            .join(Case, Case.id == CaseMessage.ref)
            .where(
                Case.owner == u.id,
                CaseMessage.sender == "citizen",
                CaseMessage.kind.in_(("message", "append")),
            )
            .order_by(CaseMessage.created.asc())
        )
    )
    nowdt = now()
    hour_cutoff = nowdt - timedelta(hours=1)
    day_cutoff = nowdt - timedelta(days=1)
    citizen_rows = [m for m in rows if m.sender == "citizen"]
    hourly_times = sorted(
        utc(m.created) for m in citizen_rows if utc(m.created) >= hour_cutoff
    )
    daily_times = sorted(t for t in (utc(x) for x in account_times) if t >= day_cutoff)
    last_citizen = max((utc(m.created) for m in citizen_rows), default=None)
    unanswered = 0
    for m in reversed([m for m in rows if m.episode == c.episode]):
        if m.sender == "citizen":
            unanswered += 1
        else:
            break
    return dict(
        hourly_times=hourly_times,
        daily_times=daily_times,
        episode=sum(1 for m in citizen_rows if m.episode == c.episode),
        last_citizen=last_citizen,
        unanswered=unanswered,
    )


def _check_message_limits(u, c, counts, limits):
    if c.state == "CLOSED":
        raise HTTPException(
            409,
            "Case is closed. Open a new grievance or dispute the resolution if eligible.",
        )
    nowdt = now()
    cooldown = limits["cooldown"]
    if cooldown > 0 and counts["last_citizen"]:
        until = counts["last_citizen"] + timedelta(seconds=cooldown)
        if until > nowdt:
            _raise_limit(
                u,
                c,
                "cooldown",
                _seconds_until(until),
                _audit_window("cooldown", limits),
            )
    hourly_until, hourly_blocked = _rolling_retry(
        counts["hourly_times"], limits["hourly"], timedelta(hours=1), nowdt
    )
    if hourly_blocked:
        _raise_limit(
            u,
            c,
            "hourly",
            _seconds_until(hourly_until or nowdt + timedelta(hours=1)),
            _audit_window("hourly", limits),
        )
    if counts["episode"] >= limits["episode"]:
        _raise_limit(u, c, "episode", 3600, _audit_window("episode", limits))
    daily_until, daily_blocked = _rolling_retry(
        counts["daily_times"], limits["daily"], timedelta(days=1), nowdt
    )
    if daily_blocked:
        _raise_limit(
            u,
            c,
            "daily",
            _seconds_until(daily_until or nowdt + timedelta(hours=1)),
            _audit_window("daily", limits),
        )
    if counts["unanswered"] >= limits["unanswered"]:
        _raise_limit(
            u,
            c,
            "unanswered",
            max(1, cooldown or 30),
            _audit_window("unanswered", limits),
        )


async def _callback_counts(db, c):
    rows = list(
        await db.scalars(
            select(CaseMessage)
            .where(
                CaseMessage.ref == c.id,
                CaseMessage.kind.in_(
                    ("callback_request", "callback_shared", "callback_revoked")
                ),
            )
            .order_by(CaseMessage.created.asc(), CaseMessage.id.asc())
        )
    )
    nowdt = now()
    cutoff = nowdt - timedelta(hours=24)
    responses = [m for m in rows if m.kind in ("callback_shared", "callback_revoked")]
    pending_times = []
    for req in (m for m in rows if m.kind == "callback_request"):
        if utc(req.created) < cutoff:
            continue
        answered = any(
            utc(r.created) > utc(req.created)
            or (utc(r.created) == utc(req.created) and r.id > req.id)
            for r in responses
        )
        if not answered:
            pending_times.append(utc(req.created))
    shares = [
        m for m in rows if m.kind == "callback_shared" and utc(m.created) >= cutoff
    ]
    return dict(
        shares=len(shares),
        oldest_share=min((utc(m.created) for m in shares), default=None),
        pending_times=sorted(pending_times),
    )


async def _last_staff_activity(db, c):
    last = utc(c.created)
    last_msg = await db.scalar(
        select(CaseMessage.created)
        .where(CaseMessage.ref == c.id, CaseMessage.sender != "citizen")
        .order_by(CaseMessage.created.desc(), CaseMessage.id.desc())
        .limit(1)
    )
    if last_msg and utc(last_msg) > last:
        last = utc(last_msg)
    audits = await db.scalars(
        select(Audit)
        .where(Audit.ref == c.id, Audit.actor != c.owner)
        .order_by(Audit.created.desc())
        .limit(200)
    )
    for row in audits:
        reason = (row.decision or {}).get("reason")
        if reason in _IGNORED_ACTIVITY_REASONS:
            continue
        if utc(row.created) > last:
            last = utc(row.created)
        break
    return last


async def _escalation_state(db, c, u, limits):
    nowdt = now()
    open_case = c.state not in ("RESOLVED", "CLOSED")
    wait = timedelta(hours=limits["escalate_wait_hours"])
    last_activity = await _last_staff_activity(db, c)
    deadline = utc(c.deadline) if c.deadline else None
    overdue = bool(deadline and deadline <= nowdt)
    silence = bool(open_case and nowdt - last_activity >= wait)
    eligible = open_case and (overdue or silence)
    earliest = None
    if open_case and not eligible:
        candidates = [last_activity + wait]
        if deadline and deadline > nowdt:
            candidates.append(deadline)
        earliest = min(candidates)

    case_msgs = list(
        await db.scalars(
            select(CaseMessage.created)
            .where(CaseMessage.ref == c.id, CaseMessage.kind == "escalation")
            .order_by(CaseMessage.created.asc())
        )
    )
    account_msgs = list(
        await db.scalars(
            select(CaseMessage.created)
            .select_from(CaseMessage)
            .join(Case, Case.id == CaseMessage.ref)
            .where(Case.owner == u.id, CaseMessage.kind == "escalation")
            .order_by(CaseMessage.created.asc())
        )
    )
    case_until, case_blocked = _rolling_retry(
        [utc(x) for x in case_msgs],
        limits["escalate_case_cap"],
        timedelta(hours=limits["escalate_case_hours"]),
        nowdt,
    )
    account_until, account_blocked = _rolling_retry(
        [utc(x) for x in account_msgs],
        limits["escalate_week"],
        timedelta(days=limits["escalate_window_days"]),
        nowdt,
    )
    caps_blocked = case_blocked or account_blocked
    cap_times = [x for x in (case_until, account_until) if x is not None]
    cap_until = max(cap_times) if cap_times else None

    if eligible and not caps_blocked:
        reason, available_at, can_escalate = "ok", None, True
    elif not eligible:
        reason, can_escalate = "overdue_or_24h_required", False
        if open_case:
            times = [x for x in (earliest, cap_until) if x is not None]
            available_at = max(times) if times else None
        else:
            available_at = None
    else:
        reason, available_at, can_escalate = "cooldown", cap_until, False
    return dict(
        eligible=eligible,
        can_escalate=can_escalate,
        reason=reason,
        available_at=available_at,
    )


async def _quota(db, c, u, limits):
    counts = await _message_counts(db, c, u)
    nowdt = now()
    cooldown_until = None
    if limits["cooldown"] > 0 and counts["last_citizen"]:
        until = counts["last_citizen"] + timedelta(seconds=limits["cooldown"])
        if until > nowdt:
            cooldown_until = until
    esc = await _escalation_state(db, c, u, limits)
    cb = await _callback_counts(db, c)
    return dict(
        cooldown_until=cooldown_until.isoformat() if cooldown_until else None,
        unanswered_remaining=max(0, limits["unanswered"] - counts["unanswered"]),
        hour_remaining=max(0, limits["hourly"] - len(counts["hourly_times"])),
        day_remaining=max(0, limits["daily"] - len(counts["daily_times"])),
        episode_remaining=max(0, limits["episode"] - counts["episode"]),
        can_escalate=esc["can_escalate"],
        escalate_reason=esc["reason"],
        escalate_available_at=(
            esc["available_at"].isoformat() if esc["available_at"] else None
        ),
        callback_updates_remaining=max(0, limits["callback_updates"] - cb["shares"]),
    )


async def _list_thread(db, c, cat, viewer_is_staff=False, owner=None):
    rows = await db.scalars(
        select(CaseMessage)
        .where(CaseMessage.ref == c.id)
        .order_by(CaseMessage.created.asc(), CaseMessage.id.asc())
        .limit(200)
    )
    allowed, cb_state, cb_expires = await _callback_state(db, c, cat)
    result = dict(
        ref=c.id,
        restricted=c.restricted,
        callback_allowed=allowed,
        callback_state=cb_state,
        callback_expires=cb_expires,
        messages=[
            dict(
                id=m.id,
                sender=m.sender,
                kind=m.kind,
                body=m.body,
                at=utc(m.created).isoformat(),
                audit=m.audit_id,
                mine=(m.sender not in ("citizen", "supporter"))
                if viewer_is_staff
                else (m.actor == owner.id if owner is not None else False),
            )
            for m in rows
        ],
    )
    if not viewer_is_staff and owner is not None:
        result["quota"] = await _quota(db, c, owner, _limits())
    return result


@router.get("/officer/{ref}/messages")
async def staff_thread(ref: str, db=DB, u=AUTH):
    c, cat = await authorized(db, u, ref)
    return await _list_thread(db, c, cat, viewer_is_staff=True)


@router.get("/grievances/{ref}/messages")
async def citizen_thread(ref: str, db=DB, u=AUTH):
    c = await owned(db, u, ref)
    cat, _ = await mapping(db, c.pack, c.details)
    return await _list_thread(db, c, cat, viewer_is_staff=False, owner=u)


@router.post("/officer/{ref}/messages")
async def staff_send(ref: str, body: ThreadMessage, db=DB, u=AUTH):
    c, _ = await authorized(db, u, ref)
    fp = fingerprint(["staff_msg", ref, body.text])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    require(c.state != "CLOSED", 409, "Case is closed.")
    masked = mask(body.text)
    audit_id = _record_audit(
        db, c, u.id, "officer message sent", masked_entities=len(masked.entities)
    )
    msg = CaseMessage(
        id=uid(),
        ref=c.id,
        actor=u.id,
        sender=u.role,
        kind="message",
        body=masked.text,
        audit_id=audit_id,
        episode=c.episode,
    )
    db.add(msg)
    await db.flush()
    _mock_notify(db, c, "citizen", msg.id, "case_message")
    await emit(
        db,
        await db.get(Chat, c.chat),
        "case.message",
        dict(ref=c.id, id=msg.id, sender=u.role, text=masked.text, kind="message"),
        c.trace,
    )
    await enqueue_notification(db, c, "officer_message")
    receipt = _msg_view(msg, mine=True)
    await _save_operation(db, u, body.operation, fp, receipt)
    return receipt


@router.post("/grievances/{ref}/messages")
async def citizen_send(ref: str, body: ThreadMessage, db=DB, u=AUTH):
    await _lock_account(db, u)
    c = await owned(db, u, ref)
    fp = fingerprint(["citizen_msg", ref, body.text])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    _, dept = await mapping(db, c.pack, c.details)
    limits = _limits()
    counts = await _message_counts(db, c, u)
    _check_message_limits(u, c, counts, limits)
    masked = mask(body.text)
    audit_id = _record_audit(
        db, c, u.id, "citizen reply sent", masked_entities=len(masked.entities)
    )
    msg = CaseMessage(
        id=uid(),
        ref=c.id,
        actor=u.id,
        sender="citizen",
        kind="message",
        body=masked.text,
        audit_id=audit_id,
        episode=c.episode,
    )
    db.add(msg)
    await db.flush()
    _mock_notify(db, c, dept.code, msg.id, "case_message")
    await emit(
        db,
        await db.get(Chat, c.chat),
        "case.message",
        dict(ref=c.id, id=msg.id, sender="citizen", text=masked.text, kind="message"),
        c.trace,
    )
    receipt = _msg_view(msg, mine=True)
    await _save_operation(db, u, body.operation, fp, receipt)
    return receipt


@router.post("/grievances/{ref}/escalate")
async def escalate_case(ref: str, body: Escalate, db=DB, u=AUTH):
    await _lock_account(db, u)
    c = await owned(db, u, ref)
    cat, dept = await mapping(db, c.pack, c.details)
    fp = fingerprint(["escalate", ref, body.note])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    limits = _limits()
    state = await _escalation_state(db, c, u, limits)
    require(
        state["eligible"],
        409,
        "Escalation available after SLA breach or 24h without response",
    )
    if not state["can_escalate"]:
        target_time = state["available_at"] or (now() + timedelta(hours=1))
        _raise_limit(
            u,
            c,
            "escalation_limit",
            _seconds_until(target_time),
            _audit_window("escalation_limit", limits),
        )
    masked = mask(body.note)
    text = (
        masked.text
        if body.note.strip()
        else "Citizen requested escalation for this case."
    )
    audit_id = _record_audit(db, c, u.id, "department head escalation")
    msg = CaseMessage(
        id=uid(),
        ref=c.id,
        actor=u.id,
        sender="citizen",
        kind="escalation",
        body=text,
        audit_id=audit_id,
        episode=c.episode,
    )
    db.add(msg)
    await db.flush()
    # Restricted / identity-hiding cases route only to the scoped reviewer.
    target = (
        f"reviewer:{dept.code}"
        if (cat.hidden or c.restricted)
        else f"supervisor:{dept.code}"
    )
    _mock_notify(db, c, target, msg.id, "escalation")
    await emit(
        db,
        await db.get(Chat, c.chat),
        "case.escalated",
        dict(
            ref=c.id,
            id=msg.id,
            sender="citizen",
            kind="escalation",
            text=text,
        ),
        c.trace,
    )
    await enqueue_notification(db, c, "escalation")
    receipt = _msg_view(msg, mine=True)
    await _save_operation(db, u, body.operation, fp, receipt)
    return receipt


@router.post("/officer/{ref}/callback-request")
async def request_callback(ref: str, body: CallbackRequest, db=DB, u=AUTH):
    c, cat = await authorized(db, u, ref)
    require(
        not cat.hidden and not c.restricted,
        403,
        "callback unavailable for protected cases",
    )
    fp = fingerprint(["callback_req", ref, body.note])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    require(c.state != "CLOSED", 409, "Case is closed.")
    limits = _limits()
    cb = await _callback_counts(db, c)
    if len(cb["pending_times"]) >= limits["callback_requests"]:
        until = (
            cb["pending_times"][0]
            if cb["pending_times"]
            else now() + timedelta(hours=24)
        ) + timedelta(hours=24)
        _raise_limit(
            u,
            c,
            "callback_limit",
            _seconds_until(until),
            _audit_window("callback_limit", limits),
        )
    note_text = (
        mask(body.note).text
        if body.note.strip()
        else "Officer requested a consented callback number for this case."
    )
    audit_id = _record_audit(db, c, u.id, "callback requested")
    msg = CaseMessage(
        id=uid(),
        ref=c.id,
        actor=u.id,
        sender=u.role,
        kind="callback_request",
        body=note_text,
        audit_id=audit_id,
        episode=c.episode,
    )
    db.add(msg)
    await db.flush()
    _mock_notify(db, c, "citizen", msg.id, "callback_request")
    await emit(
        db,
        await db.get(Chat, c.chat),
        "case.callback_request",
        dict(ref=c.id, id=msg.id, sender=u.role, text=note_text),
        c.trace,
    )
    await enqueue_notification(db, c, "callback_request")
    receipt = _msg_view(msg, mine=True)
    await _save_operation(db, u, body.operation, fp, receipt)
    return receipt


@router.post("/grievances/{ref}/callback-consent")
async def share_callback(ref: str, body: CallbackConsent, db=DB, u=AUTH):
    c = await owned(db, u, ref)
    cat, dept = await mapping(db, c.pack, c.details)
    require(
        not cat.hidden and not c.restricted,
        403,
        "callback unavailable for protected cases",
    )
    fp = fingerprint(["callback_consent", ref, body.contact])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    require(c.state != "CLOSED", 409, "Case is closed.")
    _, state, _ = await _callback_state(db, c, cat)
    require(state in ("requested", "shared"), 409, "no callback requested")
    contact = re.sub(r"[\x00-\x1f\x7f]", "", body.contact).strip()
    digits = re.sub(r"\D", "", contact)
    require(
        len(digits) >= 7 or bool(re.fullmatch(r"[\w.+-]+@[\w.-]+\.\w+", contact)),
        422,
        "invalid phone or email",
    )
    limits = _limits()
    cb = await _callback_counts(db, c)
    if cb["shares"] >= limits["callback_updates"]:
        until = (cb["oldest_share"] or now()) + timedelta(hours=24)
        _raise_limit(
            u,
            c,
            "callback_limit",
            _seconds_until(until),
            _audit_window("callback_limit", limits),
        )
    expires = now() + timedelta(days=7)
    encrypted = seal(
        json.dumps(dict(contact=contact, consented_at=now().isoformat())).encode(),
        c.id + ":callback",
    )
    existing = await db.scalar(select(CaseCallback).where(CaseCallback.ref == c.id))
    if existing:
        existing.encrypted = encrypted
        existing.expires = expires
    else:
        db.add(CaseCallback(ref=c.id, owner=u.id, encrypted=encrypted, expires=expires))
    notice = "Citizen shared encrypted callback contact for this case (7-day expiry)."
    audit_id = _record_audit(db, c, u.id, "callback contact shared")
    msg = CaseMessage(
        id=uid(),
        ref=c.id,
        actor=u.id,
        sender="citizen",
        kind="callback_shared",
        body=notice,
        audit_id=audit_id,
        episode=c.episode,
    )
    db.add(msg)
    await db.flush()
    _mock_notify(db, c, dept.code, msg.id, "callback_shared")
    await emit(
        db,
        await db.get(Chat, c.chat),
        "case.callback_shared",
        dict(ref=c.id, id=msg.id, expires=expires.isoformat()),
        c.trace,
    )
    await enqueue_notification(db, c, "callback_shared")
    receipt = dict(shared=True, expires=expires.isoformat(), message=msg.id)
    await _save_operation(db, u, body.operation, fp, receipt)
    return receipt


@router.post("/grievances/{ref}/callback-revoke")
async def revoke_callback(ref: str, body: CallbackRevoke, db=DB, u=AUTH):
    c = await owned(db, u, ref)
    cat, dept = await mapping(db, c.pack, c.details)
    require(
        not cat.hidden and not c.restricted,
        403,
        "callback unavailable for protected cases",
    )
    fp = fingerprint(["callback_revoke", ref])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    # A fresh operation id must not manufacture additional thread activity.
    removed = await db.scalar(
        delete(CaseCallback).where(CaseCallback.ref == c.id).returning(CaseCallback.ref)
    )
    if removed is None:
        return dict(shared=False, message=None)
    audit_id = _record_audit(db, c, u.id, "callback contact revoked")
    msg = CaseMessage(
        id=uid(),
        ref=c.id,
        actor=u.id,
        sender="citizen",
        kind="callback_revoked",
        body="Citizen revoked shared callback contact.",
        audit_id=audit_id,
        episode=c.episode,
    )
    db.add(msg)
    await db.flush()
    _mock_notify(db, c, dept.code, msg.id, "callback_revoked")
    await emit(
        db,
        await db.get(Chat, c.chat),
        "case.callback_revoked",
        dict(ref=c.id, id=msg.id),
        c.trace,
    )
    await enqueue_notification(db, c, "callback_revoked")
    receipt = dict(shared=False, message=msg.id)
    await _save_operation(db, u, body.operation, fp, receipt)
    return receipt


@router.post("/officer/{ref}/callback-contact")
async def view_callback(ref: str, db=DB, u=AUTH):
    c, cat = await authorized(db, u, ref)
    require(
        not cat.hidden and not c.restricted,
        403,
        "callback unavailable for protected cases",
    )
    cb = await db.scalar(select(CaseCallback).where(CaseCallback.ref == c.id))
    require(cb and utc(cb.expires) > now(), 404, "no active consented contact")
    _record_audit(db, c, u.id, "callback contact accessed")
    data = json.loads(unseal(cb.encrypted, c.id + ":callback"))
    return dict(
        contact=data["contact"],
        consented_at=data["consented_at"],
        expires=utc(cb.expires).isoformat(),
        verified_consent=True,
    )
