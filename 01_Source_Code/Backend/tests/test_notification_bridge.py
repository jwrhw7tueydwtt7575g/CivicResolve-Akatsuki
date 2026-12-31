import hashlib
import hmac
import json
from unittest.mock import AsyncMock

import httpx
from redis.asyncio import Redis
from sqlalchemy import select
from test_api import client as client
from test_api import create

from services import notification_bridge as bridge
from services.api.app import notification
from services.api.app.db import NotificationOutbox, sessions


async def test_bridge_authentication(monkeypatch):
    monkeypatch.setenv("NOTIFY_WEBHOOK_SECRET", "test-key")
    body = {"probe": "civic-notify"}
    signature = hmac.new(
        b"test-key", json.dumps(body, sort_keys=True).encode(), hashlib.sha256
    ).hexdigest()
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=bridge.app), base_url="http://test"
    ) as http:
        assert (await http.post("/notify", json=body)).json() == {"code": 403}
        headers = {"X-Civic-Signature": "sha256=" + signature}
        assert (await http.post("/notify", json=body, headers=headers)).json() == {
            "code": 200,
            "probe": True,
        }
        assert (
            await http.post("/notify", json={"probe": "changed"}, headers=headers)
        ).json() == {"code": 403}


async def test_bridge_requires_active_claim_and_deduplicates(client, monkeypatch):
    monkeypatch.setenv("SMS_ALERTS_ENABLED", "1")
    monkeypatch.setenv("ALERT_FALLBACK_EMAIL", "synthetic@example.invalid")
    monkeypatch.setenv("NOTIFY_WEBHOOK_URL", "http://n8n:5678/webhook/civic-notify")
    monkeypatch.setenv("REDIS_URL", "redis://mock.invalid")
    cache = AsyncMock()
    cache.__aenter__.return_value = cache
    cache.set.side_effect = [True, True, True, False]
    cache.get.return_value = b"sent"
    monkeypatch.setattr(Redis, "from_url", lambda url, **kwargs: cache)
    mail = AsyncMock(side_effect=[TimeoutError, None])
    monkeypatch.setattr(notification, "send_email", mail)
    ref = (await create(client, "harassment", "Central", "Threat"))["ref"]
    async with sessions() as db:
        row = await db.scalar(
            select(NotificationOutbox).where(NotificationOutbox.ref == ref)
        )
    body = dict(
        idempotency_key=row.id, recipient=row.alert["role"], text=bridge.PROTECTED
    )
    assert await bridge.deliver(body) == 409
    async with sessions.begin() as db:
        current = await db.get(NotificationOutbox, row.id)
        current.state = "sending"
    assert await bridge.deliver(dict(body, text="altered")) == 403
    mail.assert_not_awaited()
    assert await bridge.deliver(body) == 502
    cache.delete.assert_awaited_once()
    assert await bridge.deliver(body) == 200
    assert await bridge.deliver(body) == 200
    assert mail.await_count == 2
    mail.assert_awaited_with(
        "synthetic@example.invalid",
        "CivicResolve case update",
        bridge.PROTECTED,
        ref=None,
    )
    async with sessions.begin() as db:
        current = await db.get(NotificationOutbox, row.id)
        current.state = "sent"
    assert await bridge.deliver(body) == 409
