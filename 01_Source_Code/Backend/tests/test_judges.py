import base64
import hashlib
import hmac
import json
from collections import deque
from uuid import uuid4

import httpx
import pytest
from starlette.requests import Request
from test_api import client as client
from test_api import create

from services import judge_hooks
from services.api.app import voice_call


async def test_signed_receipts(monkeypatch):
    monkeypatch.setenv("WEBHOOK_SECRET", "dept")
    monkeypatch.setenv("NOTIFY_WEBHOOK_SECRET", "notify")

    monkeypatch.setattr(judge_hooks, "receipts", deque())
    data = dict(
        ref="CR-1234567890ABCDEF",
        event="work_order",
        state="ASSIGNED",
        dept="water",
        contact="private",
    )
    signature = hmac.new(
        b"dept", json.dumps(data, sort_keys=True).encode(), hashlib.sha256
    ).hexdigest()
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=judge_hooks.app), base_url="http://test"
    ) as client:
        assert (await client.post("/department", json=data)).status_code == 403
        client.headers["x-civic-signature"] = "sha256=" + signature
        assert (await client.post("/notifications", json=data)).status_code == 403
        assert (await client.post("/department", json=data)).is_success
        result = await client.get("/events")
        assert result.json()[0]["ref"] == "ABCDEF"
        assert "private" not in result.text and data["ref"] not in result.text


async def test_voice_proxy_signature_and_recording_scope(monkeypatch):
    path = "/helpline/voice/recorded"
    monkeypatch.setenv("TWILIO_AUTH_TOKEN", "dummy")
    monkeypatch.setenv("TWILIO_ACCOUNT_SID", "AC" + "1" * 32)
    monkeypatch.setenv("TWILIO_TWIML_URL", "https://example.org/api/v1/helpline/voice")
    payload = f"https://example.org/api/v1{path}?lang=mrCallSid123"
    signature = base64.b64encode(hmac.digest(b"dummy", payload.encode(), "sha1"))
    request = Request(
        dict(
            type="http",
            path=path,
            query_string=b"lang=mr",
            headers=[(b"x-twilio-signature", signature)],
        )
    )
    assert voice_call._verify_twilio_signature(request, {"CallSid": "123"})
    assert not voice_call._verify_twilio_signature(request, {"CallSid": "456"})
    for url in [
        "https://invalid.example/audio.mp3",
        "https://api.twilio.com/2010-04-01/Accounts/AC"
        + "2" * 32
        + "/Recordings/RE"
        + "a" * 32,
    ]:
        with pytest.raises(ValueError):
            await voice_call._fetch_recording(url)


async def test_retry_and_consent(client, monkeypatch):
    from services.api.app import notification as notify
    from services.api.app.db import NotificationOutbox, NotificationPreference, sessions

    owner = "notify_" + uuid4().hex
    auth = await client.post("signup", json={"account": owner, "password": uuid4().hex})
    client.headers["authorization"] = (
        "Bearer " + auth.raise_for_status().json()["token"]
    )
    ref = (await create(client))["ref"]
    async with sessions.begin() as db:
        db.add(
            NotificationPreference(
                owner=owner,
                email_opt_in=True,
                sms_opt_in=True,
                email_verified=True,
                sms_verified=True,
                email_encrypted=notify.seal(
                    b"test@example.invalid", notify._scope(owner, "email")
                ),
                phone_encrypted=notify.seal(b"000000", notify._scope(owner, "sms")),
            )
        )
        row = NotificationOutbox(
            owner=owner, ref=ref, event="status", channels=["email", "sms"]
        )
        other = NotificationOutbox(
            owner=owner, ref=ref, event="eta", channels=["email"]
        )
        db.add_all([row, other])
        await db.flush()
        first, second = row.id, other.id
    calls = []

    async def send(case, event, channels):
        calls.extend(channels)
        if len(calls) == 2:
            raise TimeoutError

    monkeypatch.setenv("NOTIFY_WEBHOOK_URL", "http://mock.invalid")
    monkeypatch.setattr(notify, "_n8n", send)
    await notify.deliver_notification(first)
    await notify.deliver_notification(first)
    async with sessions.begin() as db:
        assert (await db.get(NotificationOutbox, first)).state == "sent"
        pref = await db.get(NotificationPreference, owner)
        pref.email_opt_in = False
    await notify.deliver_notification(second)
    assert calls == ["email", "sms", "sms"]
    async with sessions() as db:
        assert (await db.get(NotificationOutbox, second)).state == "dead"
