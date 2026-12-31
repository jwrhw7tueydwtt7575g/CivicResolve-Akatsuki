import asyncio
import hashlib
import hmac
import json
from unittest.mock import AsyncMock

import pytest
from sqlalchemy import select
from test_api import client as client
from test_api import create, drain, intent, login

from services.api.app import actions, sla
from services.api.app import notification as notify
from services.api.app.actions import _post  # noqa: F401  (patch target contract)
from services.api.app.db import (
    Action,
    Case,
    Event,
    NotificationDelivery,
    NotificationOutbox,
    now,
    sessions,
    utc,
)
from services.api.app.graph import run_graph
from services.api.app.retrieval import history_stats, retrieve, retrieve_detailed


async def test_precedent_evidence_shape(client):
    a = await create(client, "water", "Central", "Water supply interruption")
    async with sessions() as db:
        c = await db.get(Case, a["ref"])
        ids = await retrieve(db, c)
        rows = await retrieve_detailed(db, c)
        stats = await history_stats(db, c)
    assert ids and isinstance(ids[0], str)
    assert rows and isinstance(rows[0], dict)
    assert {"id", "text", "status", "resolved", "score"} <= set(rows[0])
    assert rows[0]["score"] >= 0.32
    # Sparse fixture pack: diagnostic context exists but reports zero sample.
    assert stats["sample"] == 0 and stats["usage"] == "DIAGNOSTIC_ONLY"


async def test_sla_node_reports_diagnostic_history(client):
    a = await create(client)
    r = await run_graph(a["ref"], 1)
    h = r["sla"]["value"]["historical"]
    assert h["sample"] == 0 and h["breach_rate"] is None


async def test_signed_webhook_dispatch(client, monkeypatch):
    import services.api.app.actions as actions

    sent = []

    async def fake_post(url, headers, body, timeout):
        sent.append((url, headers, body))

        class R:
            status_code = 200

        return R()

    monkeypatch.setenv("DEPT_WEBHOOK_URL", "http://hooks.invalid/n8n")
    monkeypatch.setenv("WEBHOOK_SECRET", "hook-secret")
    monkeypatch.setattr(actions, "_post", fake_post)
    a = await create(client, "receipt", "Central", "digital receipt")
    await drain(2)
    assert sent and sent[0][0] == "http://hooks.invalid/n8n"
    url, headers, body = sent[0]
    expected = (
        "sha256="
        + hmac.new(
            b"hook-secret", json.dumps(body, sort_keys=True).encode(), hashlib.sha256
        ).hexdigest()
    )
    assert headers["X-Civic-Signature"] == expected
    assert body["event"] == "work_order" and body["dept"] == "utilities"
    async with sessions() as db:
        rows = (
            await db.scalars(
                select(Action).where(Action.ref == a["ref"], Action.kind == "webhook")
            )
        ).all()
    assert len(rows) == 1 and rows[0].payload["ok"] is True


async def test_webhook_off_by_default(client, monkeypatch):
    # No DEPT_WEBHOOK_URL configured: no outbound attempt and no webhook action.
    monkeypatch.delenv("DEPT_WEBHOOK_URL", raising=False)
    a = await create(client, "receipt", "Central", "digital receipt")
    await drain(2)
    async with sessions() as db:
        rows = (
            await db.scalars(
                select(Action).where(Action.ref == a["ref"], Action.kind == "webhook")
            )
        ).all()
    assert rows == []


@pytest.fixture
def providers(monkeypatch):
    monkeypatch.setenv("SMS_ALERTS_ENABLED", "1")
    monkeypatch.setenv("CITIZEN_ALERT_PHONE", "citizen-destination")
    monkeypatch.setenv("OFFICER_ALERT_PHONE", "officer-destination")
    monkeypatch.setenv("NOTIFY_WEBHOOK_URL", "https://mock.invalid")
    monkeypatch.setenv("ALERT_FALLBACK_EMAIL", "backup@example.invalid")
    mocks = [AsyncMock(return_value=True) for _ in range(3)]
    for name, mock in zip(("send_sms", "_n8n", "send_email"), mocks):
        monkeypatch.setattr(notify, name, mock)
    return mocks


async def alerts(ref):
    async with sessions() as db:
        rows = await db.scalars(
            select(NotificationOutbox).where(NotificationOutbox.ref == ref)
        )
        return [r for r in rows if r.alert]


async def deliveries(key):
    async with sessions() as db:
        return [
            (r.provider, r.status)
            for r in await db.scalars(
                select(NotificationDelivery)
                .where(NotificationDelivery.outbox == key)
                .order_by(NotificationDelivery.created)
            )
        ]


async def test_case_alerts(client, providers):
    sms, hook, mail = providers
    ref = (await create(client))["ref"]
    states = ["IN_PROGRESS", "RESOLVED", "REOPENED", "HUMAN_REVIEW", "CLOSED"]
    async with sessions.begin() as db:
        c = await db.get(Case, ref)
        for state in states:
            await actions.status(db, c, state)
        for kind in sla.STEPS:
            await actions.record(
                db, c, kind, dict(recipient="officer", deadline=c.deadline.isoformat())
            )
        for kind in ("officer_eta", "delay_update"):
            await actions.record(
                db, c, kind, dict(target="2030-01-05T14:00:00+00:00", reason="weather")
            )
        await notify.enqueue_alert(db, c, "submitted")
    rows = await alerts(ref)
    both = {
        "submitted",
        "REOPENED",
        "HUMAN_REVIEW",
        *sla.STEPS,
        "delay_update",
        "officer_eta",
    }
    assert len(rows) == 2 * len(both) + 3
    for row in rows:
        await notify.deliver_notification(row.id)
        address, text = sms.await_args.args
        assert address == row.alert["role"] + "-destination"
        assert ref in text and "No water" not in text
        if row.event in ("officer_eta", "delay_update"):
            assert "ETA 05 Jan 2030" in text and "weather" not in text
        else:
            assert "Due" in text
        if row.event == "submitted" and address == "officer-destination":
            assert "Central" in text and "New case" in text
    assert sms.await_count == len(rows)
    hook.assert_not_awaited()
    mail.assert_not_awaited()


@pytest.mark.parametrize("use_email", [False, True])
async def test_alert_fallback(client, providers, use_email):
    sms, hook, mail = providers
    sms.side_effect = TimeoutError
    if use_email:
        hook.side_effect = ConnectionError
    receipt = await create(client)
    row = next(r for r in await alerts(receipt["ref"]) if r.alert["role"] == "citizen")
    async with sessions() as db:
        event = await db.scalar(
            select(Event).where(
                Event.chat == receipt["chat"], Event.kind == "case.alert"
            )
        )
        assert event.payload["text"] == row.alert["text"]
    await asyncio.gather(
        notify.deliver_notification(row.id), notify.deliver_notification(row.id)
    )
    await notify.deliver_notification(row.id)
    sms.assert_awaited_once()
    hook.assert_awaited_once()
    assert hook.await_args.kwargs["key"] == row.id
    expected = [("twilio", "failed")]
    if use_email:
        expected.extend([("n8n", "failed"), ("smtp", "sent")])
        mail.assert_awaited_once_with(
            "backup@example.invalid",
            "CivicResolve case update",
            row.alert["text"],
            ref=receipt["ref"],
        )
    else:
        expected.append(("n8n", "sent"))
        mail.assert_not_awaited()
    assert await deliveries(row.id) == expected


async def test_alert_failed_and_bounded_retry(client, providers):
    for provider in providers:
        provider.side_effect = TimeoutError("private provider data")
    row = (await alerts((await create(client))["ref"]))[0]
    for attempt in range(1, 6):
        before = now()
        await notify.deliver_notification(row.id)
        await notify.deliver_notification(row.id)
        async with sessions.begin() as db:
            current = await db.get(NotificationOutbox, row.id)
            assert current.attempts == attempt
            if attempt < 5:
                assert current.state == "pending"
                assert (utc(current.due) - before).total_seconds() >= 2**attempt
                current.due = now()
            else:
                assert current.state == "dead"
    assert (
        await deliveries(row.id)
        == [(name, "failed") for name in ("twilio", "n8n", "smtp")] * 5
    )


async def test_alert_protected(client, providers, monkeypatch):
    sms, hook, mail = providers
    sms.side_effect = TimeoutError
    monkeypatch.setenv("NOTIFY_WEBHOOK_URL", "")
    ref = (await create(client, "harassment", "Central", "Threat"))["ref"]
    rows = await alerts(ref)
    assert len(rows) == 2
    for row in rows:
        await notify.deliver_notification(row.id)
        assert (
            sms.await_args.args[1]
            == mail.await_args.args[2]
            == "CivicResolve: Protected review update. Open the secure app."
        )
    hook.assert_not_awaited()


async def test_alert_disabled(client, providers, monkeypatch):
    monkeypatch.setenv("SMS_ALERTS_ENABLED", "0")
    ref = (await create(client))["ref"]
    assert not await alerts(ref)
    for provider in providers:
        provider.assert_not_awaited()


async def test_alert_officer_accepts_case(client, providers):
    ref = (await create(client, "water", "Central", "Burst main near school"))["ref"]
    await drain()
    await login(client, "officer")
    async with sessions() as db:
        version = (await db.get(Case, ref)).version
    response = await client.post(f"officer/{ref}/review", json=intent(version))
    assert response.is_success
    updates = [row for row in await alerts(ref) if row.event == "IN_PROGRESS"]
    assert len(updates) == 1 and updates[0].alert["role"] == "citizen"


async def test_alert_signed_fallback_rechecks_privacy(client, monkeypatch):
    import httpx

    monkeypatch.setenv("SMS_ALERTS_ENABLED", "1")
    monkeypatch.setenv("CITIZEN_ALERT_PHONE", "synthetic")
    monkeypatch.setenv("NOTIFY_WEBHOOK_URL", "https://notify.invalid")
    monkeypatch.setenv("NOTIFY_WEBHOOK_SECRET", "test-only")
    ref = (await create(client))["ref"]
    row = next(r for r in await alerts(ref) if r.alert["role"] == "citizen")
    async with sessions.begin() as db:
        case = await db.get(Case, ref)
        case.restricted = True
    send = AsyncMock(side_effect=TimeoutError)
    post = AsyncMock(return_value=httpx.Response(202))
    monkeypatch.setattr(notify, "send_sms", send)
    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    await notify.deliver_notification(row.id)
    send.assert_awaited_once_with("synthetic", notify.PROTECTED)
    body = post.await_args.kwargs["json"]
    assert body == dict(
        recipient="citizen", idempotency_key=row.id, text=notify.PROTECTED
    )
    assert (
        post.await_args.kwargs["headers"]["X-Civic-Signature"]
        == "sha256="
        + hmac.new(
            b"test-only", json.dumps(body, sort_keys=True).encode(), hashlib.sha256
        ).hexdigest()
    )
