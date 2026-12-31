"""Internal n8n delivery endpoint. Only signed, in-flight alerts can send mail."""

import hashlib
import hmac
import json
import os

from fastapi import FastAPI, Request

from services.api.app.db import (
    Case,
    Category,
    NotificationOutbox,
    NotificationPreference,
    sessions,
)
from services.api.app.notification import (
    PROTECTED,
    _contact,
    _protected,
    send_alert_email,
)

app = FastAPI(openapi_url=None)


async def deliver(body):
    key = body.get("idempotency_key")
    if not isinstance(key, str) or not key or len(key) > 64:
        return 422
    async with sessions() as db:
        row = await db.get(NotificationOutbox, key)
        if not row or not row.alert or row.state != "sending":
            return 409
        role = row.alert["role"]
        case = await db.get(Case, row.ref)
        if not case or case.owner != row.owner or body.get("recipient") != role:
            return 403
        cat = await db.get(Category, case.category) if case.category else None
        text = PROTECTED if _protected(case, cat) else row.alert["text"]
        if body.get("text") != text:
            return 403
        pref = await db.get(NotificationPreference, row.owner)
        address = (
            (_contact(pref, "email") if role == "citizen" else None)
            or os.getenv("ALERT_FALLBACK_EMAIL")
            or os.getenv("SMTP_USER")
        )
        if not address:
            return 503
    # No DB transaction or lock crosses the SMTP call.
    try:
        await send_alert_email(
            key, address, text, ref=None if text == PROTECTED else case.id
        )
    except Exception:
        return 502
    return 200


@app.post("/notify")
async def notify(request: Request):
    # n8n uses the returned code for Respond to Webhook, including every failure.
    raw = await request.body()
    if len(raw) > 4096:
        return {"code": 413}
    try:
        body = json.loads(raw)
    except (ValueError, RecursionError):
        return {"code": 400}
    secret = os.getenv("NOTIFY_WEBHOOK_SECRET")
    if not isinstance(body, dict) or not secret:
        return {"code": 403}
    expected = (
        "sha256="
        + hmac.new(
            secret.encode(), json.dumps(body, sort_keys=True).encode(), hashlib.sha256
        ).hexdigest()
    )
    if not hmac.compare_digest(
        request.headers.get("x-civic-signature", "").encode(), expected.encode()
    ):
        return {"code": 403}
    if body == {"probe": "civic-notify"}:
        return {"code": 200, "probe": True}
    return {"code": await deliver(body)}
