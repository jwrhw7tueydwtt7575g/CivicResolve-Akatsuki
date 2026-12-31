"""Opt-in notifications and masked, environment-routed operational alerts."""

import hashlib
import hmac
import json
import os
import secrets
import smtplib
import ssl
from asyncio import to_thread
from datetime import datetime, timedelta, timezone
from uuid import NAMESPACE_URL, uuid5

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from .api import AUTH, DB
from .case_email import build_message
from .db import (
    Case,
    Category,
    Chat,
    Department,
    Event,
    NotificationDelivery,
    NotificationOutbox,
    NotificationPreference,
    User,
    now,
    sessions,
    utc,
)
from .domain import emit, require
from .privacy import seal, unseal

router = APIRouter(prefix="/api/v1/notifications")


class PreferencesInput(BaseModel):
    email: str = Field(default="", max_length=254)
    phone: str = Field(default="", max_length=32)
    email_opt_in: bool = False
    sms_opt_in: bool = False


class VerifyInput(BaseModel):
    channel: str = Field(pattern="^(email|sms)$")


class ConfirmInput(BaseModel):
    channel: str = Field(pattern="^(email|sms)$")
    code: str = Field(min_length=6, max_length=12)


class ChannelOptOutInput(BaseModel):
    channel: str = Field(pattern="^(email|sms|all)$")


def _scope(owner, channel):
    return f"{owner}:notification:{channel}"


def _email_valid(value):
    return "@" in value and "." in value.rsplit("@", 1)[-1]


def _phone_valid(value):
    digits = "".join(c for c in value if c.isdigit())
    return value.startswith("+") and 8 <= len(digits) <= 15


async def _prefs(db, owner):
    # Serialize contact replacements with code issuance and confirmation.
    if db.bind.dialect.name == "sqlite":
        await db.execute(
            update(NotificationPreference)
            .where(NotificationPreference.owner == owner)
            .values(owner=owner)
        )
    pref = await db.get(NotificationPreference, owner, with_for_update=True)
    if not pref:
        pref = NotificationPreference(owner=owner)
        db.add(pref)
        await db.flush()
    return pref


@router.get("/preferences")
async def preferences(db=DB, u=AUTH):
    pref = await db.get(NotificationPreference, u.id)
    return {
        "email": bool(pref and pref.email_encrypted),
        "phone": bool(pref and pref.phone_encrypted),
        "email_opt_in": bool(pref and pref.email_opt_in),
        "sms_opt_in": bool(pref and pref.sms_opt_in),
        "email_verified": bool(pref and pref.email_verified),
        "sms_verified": bool(pref and pref.sms_verified),
    }


@router.put("/preferences")
async def update_preferences(body: PreferencesInput, db=DB, u=AUTH):
    pref = await _prefs(db, u.id)
    if (body.email and pref.verification_channel == "email") or (
        body.phone and pref.verification_channel == "sms"
    ):
        pref.verification_channel = pref.verification_code_hash = None
        pref.verification_expires = None
    if body.email:
        require(_email_valid(body.email), 422, "invalid email")
        pref.email_encrypted = seal(body.email.encode(), _scope(u.id, "email"))
        pref.email_verified = False
    elif body.email_opt_in:
        require(pref.email_encrypted, 422, "email is required")
    if body.phone:
        require(_phone_valid(body.phone), 422, "invalid phone")
        pref.phone_encrypted = seal(body.phone.encode(), _scope(u.id, "sms"))
        pref.sms_verified = False
    elif body.sms_opt_in:
        require(pref.phone_encrypted, 422, "phone is required")
    pref.email_opt_in = body.email_opt_in
    pref.sms_opt_in = body.sms_opt_in
    return await preferences(db, u)


@router.post("/preferences/opt-out")
async def opt_out(body: ChannelOptOutInput, db=DB, u=AUTH):
    pref = await db.get(NotificationPreference, u.id)
    if not pref:
        return {"email_opt_in": False, "sms_opt_in": False}
    if body.channel in ("email", "all"):
        pref.email_opt_in = False
    if body.channel in ("sms", "all"):
        pref.sms_opt_in = False
    return await preferences(db, u)


async def _send_verification(channel, recipient, code):
    if channel == "email":
        await send_email(
            recipient, "CivicResolve verification", f"Verification code: {code}"
        )
    else:
        await send_sms(recipient, f"CivicResolve verification code: {code}")


@router.post("/preferences/verify/request")
async def request_verification(body: VerifyInput, db=DB, u=AUTH):
    pref = await _prefs(db, u.id)
    encrypted = (
        pref.email_encrypted if body.channel == "email" else pref.phone_encrypted
    )
    require(encrypted, 422, f"{body.channel} is required")
    recipient = unseal(encrypted, _scope(u.id, body.channel)).decode()
    code = f"{secrets.randbelow(900000) + 100000}"
    pref.verification_channel = body.channel
    pref.verification_code_hash = hashlib.sha256(code.encode()).hexdigest()
    pref.verification_expires = now() + timedelta(minutes=10)
    await db.flush()
    await _send_verification(body.channel, recipient, code)
    return {"sent": True, "expires_minutes": 10}


@router.post("/preferences/verify/confirm")
async def confirm_verification(body: ConfirmInput, db=DB, u=AUTH):
    pref = await _prefs(db, u.id)
    require(
        pref.verification_channel == body.channel
        and pref.verification_code_hash
        and pref.verification_expires
        and utc(pref.verification_expires) >= now(),
        409,
        "verification request expired",
    )
    require(
        hmac.compare_digest(
            pref.verification_code_hash, hashlib.sha256(body.code.encode()).hexdigest()
        ),
        401,
        "invalid verification code",
    )
    if body.channel == "email":
        pref.email_verified = True
    else:
        pref.sms_verified = True
    pref.verification_channel = pref.verification_code_hash = None
    pref.verification_expires = None
    return await preferences(db, u)


PROTECTED = "CivicResolve: Protected review update. Open the secure app."
MAX_ATTEMPTS = 5


def _protected(c, cat):
    return c.restricted or not cat or cat.hidden or cat.sensitive


def _time(value):
    if isinstance(value, str):
        value = datetime.fromisoformat(value)
    return utc(value).astimezone(timezone.utc).strftime("%d %b %Y %H:%M UTC")


async def enqueue_alert(db, c, event, target=None):
    """Reserve one immutable alert per role in the case transaction."""
    if os.getenv("SMS_ALERTS_ENABLED") != "1":
        return False
    cat = await db.get(Category, c.category) if c.category else None
    dept = await db.get(Department, cat.department) if cat else None
    protected = _protected(c, cat)
    insert = pg_insert if db.bind.dialect.name == "postgresql" else sqlite_insert
    roles = (
        ["citizen"]
        if c.details.get("ai_review_required")
        or event in {"IN_PROGRESS", "RESOLVED", "CLOSED"}
        else ["citizen", "officer"]
    )
    for role in roles:
        key = str(
            uuid5(NAMESPACE_URL, f"civicresolve:{c.id}:{c.episode}:{event}:{role}")
        )
        text = PROTECTED
        if not protected:
            label = event.replace("_", " ")
            if role == "officer" and event == "submitted":
                label = f"New case {dept.code} / {dept.zone}"
            text = f"CivicResolve: {c.id} {label}."
            if target:
                text += f" ETA {_time(target)}."
            elif c.deadline:
                text += f" Due {_time(c.deadline)}."
        stmt = (
            insert(NotificationOutbox)
            .values(
                id=key,
                owner=c.owner,
                ref=c.id,
                event=event,
                channels=["sms", "webhook", "email"],
                alert=dict(role=role, text=text),
            )
            .on_conflict_do_nothing(index_elements=["id"])
            .returning(NotificationOutbox.id)
        )
        if not await db.scalar(stmt):
            continue
        payload = (
            {"text": text} if protected else {"text": text, "ref": c.id, "kind": event}
        )
        if role == "citizen":
            await emit(db, await db.get(Chat, c.chat), "case.alert", payload, c.trace)
        elif dept:
            scoped = (User.dept == dept.code) & (User.zone == dept.zone)
            audience = (
                scoped & (User.role == "reviewer")
                if protected
                else ((scoped & (User.role == "officer")) | (User.role == "admin"))
            )
            for owner in await db.scalars(
                select(User.id).where(audience).order_by(User.id)
            ):
                db.add(
                    Event(
                        owner=owner,
                        chat=None,
                        kind="case.alert",
                        payload=payload,
                        trace=key,
                    )
                )
    return True


async def enqueue_notification(db, c, event):
    """Create a privacy-safe outbox row for opted-in public cases only."""
    if not c.category:
        return None
    cat = await db.get(Category, c.category)
    if c.restricted or not cat or cat.hidden or cat.sensitive:
        return None
    pref = await db.get(NotificationPreference, c.owner)
    if not pref:
        return None
    channels = []
    if pref.email_opt_in and pref.email_verified:
        channels.append("email")
    if pref.sms_opt_in and pref.sms_verified:
        channels.append("sms")
    if not channels:
        return None
    row = NotificationOutbox(
        owner=c.owner,
        ref=c.id,
        event=event,
        channels=channels,
        state="pending",
    )
    db.add(row)
    await db.flush()
    return row.id


async def send_email(recipient, subject, text, *, ref=None):
    host = os.getenv("SMTP_HOST")
    sender = os.getenv("SMTP_FROM") or os.getenv("EMAIL_FROM")
    require(host and sender, 503, "email provider unavailable")
    message = build_message(
        sender, recipient, subject, text, ref=None if text == PROTECTED else ref
    )

    def send():
        port = int(os.getenv("SMTP_PORT", "587"))
        cls = smtplib.SMTP_SSL if os.getenv("SMTP_SSL") == "1" else smtplib.SMTP
        with cls(host, port, timeout=10) as client:
            if os.getenv("SMTP_TLS", "1") == "1" and os.getenv("SMTP_SSL") != "1":
                client.starttls(context=ssl.create_default_context())
            user = os.getenv("SMTP_USER")
            password = os.getenv("SMTP_PASS") or os.getenv("SMTP_PASSWORD")
            if user:
                client.login(user, password or "")
            client.send_message(message)

    await to_thread(send)


async def send_sms(recipient, text):
    sid = os.getenv("TWILIO_ACCOUNT_SID")
    token = os.getenv("TWILIO_AUTH_TOKEN")
    sender = os.getenv("TWILIO_FROM")
    require(sid and token and sender, 503, "sms provider unavailable")
    import httpx

    async with httpx.AsyncClient(timeout=10, trust_env=False) as client:
        response = await client.post(
            f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
            auth=(sid, token),
            data={"From": sender, "To": recipient, "Body": text},
        )
    require(200 <= response.status_code < 300, 502, "sms provider rejected message")
    if response.content:
        require(
            response.json().get("status") not in {"failed", "undelivered", "canceled"},
            502,
            "sms provider rejected message",
        )


def local_alert_hook():
    return (
        os.getenv("NOTIFY_WEBHOOK_URL", "").rstrip("/")
        == "http://n8n:5678/webhook/civic-notify"
    )


async def send_alert_email(key, address, text, *, ref=None):
    """Serialize bridge and direct SMTP delivery even when n8n times out."""
    from redis.asyncio import Redis

    subject = "CivicResolve case update"
    if not local_alert_hook() or not os.getenv("REDIS_URL"):
        return await send_email(address, subject, text, ref=ref)
    async with Redis.from_url(os.environ["REDIS_URL"], socket_timeout=2) as cache:
        marker = "civic:n8n:" + key
        if not await cache.set(marker, "sending", nx=True, ex=90):
            if await cache.get(marker) == b"sent":
                return
            raise RuntimeError("Delivery in progress")
        try:
            await send_email(address, subject, text, ref=ref)
        except Exception:
            await cache.delete(marker)
            raise
        await cache.set(marker, "sent", ex=86400)


async def _n8n(c, event, channels, *, alert=None, key=None):
    url = os.getenv("NOTIFY_WEBHOOK_URL")
    if not url:
        return False
    body = {
        "event": event,
        "ref": c.id,
        "state": c.state,
        "channels": channels,
    }
    if alert:
        body = {"text": alert, "recipient": channels[0], "idempotency_key": key}
    secret = os.getenv("NOTIFY_WEBHOOK_SECRET") or os.environ["JWT_KEY"]
    signature = (
        "sha256="
        + hmac.new(
            secret.encode(), json.dumps(body, sort_keys=True).encode(), hashlib.sha256
        ).hexdigest()
    )
    import httpx

    async with httpx.AsyncClient(
        timeout=20 if alert and local_alert_hook() else 5, trust_env=False
    ) as client:
        response = await client.post(
            url,
            headers={
                "Content-Type": "application/json",
                "X-Civic-Signature": signature,
            },
            json=body,
        )
    require(200 <= response.status_code < 300, 502, "n8n rejected notification")
    if alert and local_alert_hook():
        require(response.json().get("delivered") is True, 502, "Delivery unconfirmed")
    return True


def _contact(pref, channel):
    if not pref or not (
        getattr(pref, channel + "_verified") and getattr(pref, channel + "_opt_in")
    ):
        return None
    encrypted = pref.email_encrypted if channel == "email" else pref.phone_encrypted
    if encrypted:
        return unseal(encrypted, _scope(pref.owner, channel)).decode()


async def _claim(id):
    """Atomically claim before I/O. Celery beat recovers expired worker leases."""
    async with sessions.begin() as db:
        row = await db.scalar(
            update(NotificationOutbox)
            .where(
                NotificationOutbox.id == id,
                NotificationOutbox.state.in_(("pending", "leased")),
                NotificationOutbox.attempts < MAX_ATTEMPTS,
                (NotificationOutbox.state == "leased")
                | (NotificationOutbox.due <= now())
                | NotificationOutbox.alert.is_(None),
            )
            .values(
                state="sending",
                attempts=NotificationOutbox.attempts + 1,
                due=now() + timedelta(seconds=90),
            )
            .returning(NotificationOutbox)
        )
        if not row:
            return
        c = await db.get(Case, row.ref) if row.ref else None
        if not c or c.owner != row.owner:
            row.state = "dead"
            return
        cat = await db.get(Category, c.category) if c.category else None
        protected = _protected(c, cat)
        pref = await db.get(NotificationPreference, row.owner)
        delivered = set(
            await db.scalars(
                select(NotificationDelivery.channel).where(
                    NotificationDelivery.outbox == id,
                    NotificationDelivery.status == "sent",
                )
            )
        )
        if row.alert:
            if delivered:
                row.state = "sent"
                return
            if os.getenv("SMS_ALERTS_ENABLED") != "1":
                row.state = "dead"
                return
            role = row.alert["role"]
            text = PROTECTED if protected else row.alert["text"]
            phone = os.getenv(role.upper() + "_ALERT_PHONE")
            email = (
                (_contact(pref, "email") if role == "citizen" else None)
                or os.getenv("ALERT_FALLBACK_EMAIL")
                or os.getenv("SMTP_USER")
            )
            plan = []
            if phone:
                plan.append(("sms", "twilio", phone))
            if os.getenv("NOTIFY_WEBHOOK_URL"):
                plan.append(("webhook", "n8n", role))
            if email:
                plan.append(("email", "smtp", email))
        else:
            if protected:
                row.state = "dead"
                return
            text = f"CivicResolve update for {c.id}. Open the secure app."
            plan = []
            for channel in row.channels:
                if channel in delivered or channel not in ("email", "sms"):
                    continue
                address = _contact(pref, channel)
                if address:
                    provider = (
                        "n8n"
                        if os.getenv("NOTIFY_WEBHOOK_URL") and not local_alert_hook()
                        else ("smtp" if channel == "email" else "twilio")
                    )
                    plan.append((channel, provider, address))
        if not plan:
            row.state = "sent" if delivered else "dead"
            return
        return row, c, text, plan


async def deliver_notification(id):
    job = await _claim(id)
    if not job:
        return
    row, c, text, plan = job
    success = True
    for channel, provider, address in plan:
        detail = None
        try:
            if provider == "twilio":
                result = await send_sms(address, text)
            elif provider == "smtp" and row.alert:
                result = await send_alert_email(
                    id, address, text, ref=None if text == PROTECTED else c.id
                )
            elif provider == "smtp":
                result = await send_email(
                    address, "CivicResolve case update", text, ref=c.id
                )
            elif row.alert:
                result = await _n8n(c, row.event, [address], alert=text, key=id)
            else:
                result = await _n8n(c, row.event, [channel])
            if result is False:
                raise RuntimeError("provider declined")
        except Exception as exc:
            # Never persist provider exception strings (URLs, credentials or PII).
            detail = type(exc).__name__
        status = "failed" if detail else "sent"
        async with sessions.begin() as db:
            db.add(
                NotificationDelivery(
                    outbox=id,
                    owner=row.owner,
                    channel=channel,
                    provider=provider,
                    status=status,
                    detail=detail,
                )
            )
        if row.alert:
            success = not detail
            if success:
                break
        elif detail:
            success = False
        if not row.alert:
            try:
                from .telemetry import export_action

                await export_action(
                    trace=c.trace,
                    ref=c.id,
                    name="notification",
                    event=row.event,
                    outcome=status,
                    provider=provider,
                    detail=detail,
                )
            except Exception:
                pass
    async with sessions.begin() as db:
        current = await db.get(NotificationOutbox, id, with_for_update=True)
        if (
            not current
            or current.state != "sending"
            or current.attempts != row.attempts
        ):
            return
        if success:
            current.state = "sent"
        elif current.attempts >= MAX_ATTEMPTS:
            current.state = "dead"
        else:
            # The Celery notification pump is the only retry scheduler.
            current.state = "pending"
            current.due = now() + timedelta(seconds=2**current.attempts)


async def reserve_notifications():
    async with sessions.begin() as db:
        rows = list(
            await db.scalars(
                select(NotificationOutbox)
                .where(
                    NotificationOutbox.state.in_(("pending", "leased", "sending")),
                    NotificationOutbox.due <= now(),
                )
                .order_by(NotificationOutbox.due)
                .limit(24)
                .with_for_update(skip_locked=True)
            )
        )
        for row in rows:
            if row.attempts >= MAX_ATTEMPTS:
                row.state = "dead"
                continue
            row.state = "leased"
            row.due = now() + timedelta(seconds=60)
        return [r.id for r in rows if r.state == "leased"]
