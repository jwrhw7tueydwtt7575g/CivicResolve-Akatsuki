"""Masked two-way officer-citizen thread and consented callback vault tests."""

import json
import os
from datetime import datetime, timedelta
from pathlib import Path
from time import monotonic
from uuid import uuid4

import jwt
import pytest
from sqlalchemy import delete, select
from test_api import client as client  # noqa: F401
from test_api import create, login  # noqa: F401

from services.api.app.actions import scan
from services.api.app.db import (
    Action,
    Audit,
    Case,
    CaseCallback,
    CaseMessage,
    Event,
    Operation,
    User,
    now,
    sessions,
    uid,
    utc,
)
from services.api.app.importer import activate
from services.api.app.main import limits as http_limits
from services.api.app.nanded_demo import activate_demo
from services.api.app.privacy import unseal

DATASETS = Path("Datasets")


@pytest.fixture(autouse=True)
async def isolated_thread_state(client):  # noqa: F811
    yield
    # Keep DB-backed rate-limit windows isolated between tests (and from any
    # later test modules sharing this SQLite database).
    async with sessions.begin() as db:
        rows = list(await db.scalars(select(Audit)))
        for row in rows:
            if (row.decision or {}).get("reason") == "thread_rate_limited":
                await db.delete(row)
        await db.execute(delete(CaseMessage))
        await db.execute(delete(CaseCallback))


async def case_row(ref):
    async with sessions() as db:
        return await db.get(Case, ref)


async def insert_case_messages(ref, specs):
    """Insert synthetic historical CaseMessage rows for DB window tests."""
    async with sessions.begin() as db:
        for sender, kind, when, episode, body in specs:
            db.add(
                CaseMessage(
                    id=uid(),
                    ref=ref,
                    actor=sender,
                    sender=sender,
                    kind=kind,
                    body=body,
                    audit_id=None,
                    created=when,
                    episode=episode,
                )
            )


async def limited_audits(ref):
    async with sessions() as db:
        rows = list(await db.scalars(select(Audit).where(Audit.ref == ref)))
    return [
        x for x in rows if (x.decision or {}).get("reason") == "thread_rate_limited"
    ]


def assert_rate_limited(response, code):
    assert response.status_code == 429, response.text
    data = response.json()
    assert data == {
        "detail": "Message limit reached. Wait before sending another message.",
        "code": code,
        "retry_after": data["retry_after"],
    }
    assert isinstance(data["retry_after"], int) and data["retry_after"] >= 1
    assert int(response.headers["retry-after"]) == data["retry_after"]
    return data


async def assert_no_plaintext(ref, secrets):
    async with sessions() as db:
        case = await db.get(Case, ref)
        messages = list(
            await db.scalars(select(CaseMessage).where(CaseMessage.ref == ref))
        )
        audits = list(await db.scalars(select(Audit).where(Audit.ref == ref)))
        events = list(await db.scalars(select(Event).where(Event.trace == case.trace)))
        actions = list(await db.scalars(select(Action).where(Action.ref == ref)))
        operations = list(await db.scalars(select(Operation)))
        blob = json.dumps(
            dict(
                messages=[m.body for m in messages],
                audits=[a.decision for a in audits],
                events=[e.payload for e in events],
                actions=[a.payload for a in actions],
                operations=[o.receipt for o in operations],
            ),
            default=str,
            ensure_ascii=False,
        )
    for secret in secrets:
        assert secret not in blob, secret


async def test_masked_roundtrip_and_mock_notify(client, monkeypatch):
    monkeypatch.setenv("THREAD_MSG_COOLDOWN_SEC", "0")
    await login(client, "citizen")
    a = await create(
        client, "water", "Central", f"water outage thread roundtrip {uuid4().hex[:8]}"
    )
    ref = a["ref"]
    citizen_text = (
        "Please call 9876543210 or email a@example.org. "
        "Aadhaar 1234 5678 9012, PAN ABCDE1234F, माझे नाव राधा पाटील"
    )
    op = str(uuid4())
    msg = (
        await client.post(
            f"grievances/{ref}/messages",
            json=dict(text=citizen_text, operation=op),
        )
    ).json()
    assert msg["sender"] == "citizen" and msg["kind"] == "message"
    assert msg["mine"] is True and msg["audit"]
    for tag in ("[PHONE_1]", "[EMAIL_1]", "[ID_", "[PERSON_1]"):
        assert tag in msg["body"]
    for secret in (
        "9876543210",
        "a@example.org",
        "1234 5678 9012",
        "ABCDE1234F",
        "राधा",
    ):
        assert secret not in msg["body"]
    replay = (
        await client.post(
            f"grievances/{ref}/messages",
            json=dict(text=citizen_text, operation=op),
        )
    ).json()
    assert replay == msg
    assert (
        await client.post(
            f"grievances/{ref}/messages",
            json=dict(text="Different text for the same operation", operation=op),
        )
    ).status_code == 409
    second = (
        await client.post(
            f"grievances/{ref}/messages",
            json=dict(text="Second update from the citizen", operation=str(uuid4())),
        )
    ).json()
    # Ordering is (created, id): insertion order is preserved.
    citizen_thread = (await client.get(f"grievances/{ref}/messages")).json()
    assert [m["id"] for m in citizen_thread["messages"]] == [msg["id"], second["id"]]
    assert set(citizen_thread) == {
        "ref",
        "restricted",
        "callback_allowed",
        "callback_state",
        "callback_expires",
        "messages",
        "quota",
    }
    assert set(citizen_thread["quota"]) == {
        "cooldown_until",
        "unanswered_remaining",
        "hour_remaining",
        "day_remaining",
        "episode_remaining",
        "can_escalate",
        "escalate_reason",
        "escalate_available_at",
        "callback_updates_remaining",
    }
    assert citizen_thread["quota"]["unanswered_remaining"] == 1
    assert citizen_thread["quota"]["hour_remaining"] == 3
    assert citizen_thread["quota"]["day_remaining"] == 13
    assert citizen_thread["quota"]["episode_remaining"] == 18
    assert citizen_thread["quota"]["can_escalate"] is False
    assert citizen_thread["quota"]["escalate_reason"] == "overdue_or_24h_required"
    assert not {"owner", "actor", "contact", "encrypted"} & set(citizen_thread)
    assert set(citizen_thread["messages"][0]) == {
        "id",
        "sender",
        "kind",
        "body",
        "at",
        "audit",
        "mine",
    }

    await login(client, "officer")
    thread = (await client.get(f"officer/{ref}/messages")).json()
    assert thread["callback_allowed"] is True and thread["callback_state"] == "none"
    assert [m["id"] for m in thread["messages"]] == [msg["id"], second["id"]]
    assert thread["messages"][0]["mine"] is False
    officer_text = (
        "Inspection planned; call 9123456780 or officer@example.org. "
        "My name is Suresh Deshmukh"
    )
    op2 = str(uuid4())
    reply = (
        await client.post(
            f"officer/{ref}/messages",
            json=dict(text=officer_text, operation=op2),
        )
    ).json()
    assert reply["sender"] == "officer" and reply["mine"] is True
    for secret in ("9123456780", "officer@example.org", "Suresh", "Deshmukh"):
        assert secret not in reply["body"]
    assert (await client.get(f"officer/{ref}/messages")).text.count(reply["id"]) == 1
    replay_reply = (
        await client.post(
            f"officer/{ref}/messages",
            json=dict(text=officer_text, operation=op2),
        )
    ).json()
    assert replay_reply == reply
    assert (
        await client.post(
            f"officer/{ref}/messages",
            json=dict(text="Another officer reply", operation=op2),
        )
    ).status_code == 409

    await login(client, "citizen")
    seen = (await client.get(f"grievances/{ref}/messages")).json()
    assert [m["id"] for m in seen["messages"]] == [
        msg["id"],
        second["id"],
        reply["id"],
    ]
    assert seen["messages"][-1]["mine"] is False
    assert seen["messages"][-1]["sender"] == "officer"

    secrets = [
        "9876543210",
        "a@example.org",
        "1234 5678 9012",
        "ABCDE1234F",
        "राधा",
        "9123456780",
        "officer@example.org",
        "Suresh",
        "Deshmukh",
    ]
    await assert_no_plaintext(ref, secrets)
    async with sessions() as db:
        case = await db.get(Case, ref)
        messages = list(
            await db.scalars(select(CaseMessage).where(CaseMessage.ref == ref))
        )
        audits = list(await db.scalars(select(Audit).where(Audit.ref == ref)))
        events = list(await db.scalars(select(Event).where(Event.trace == case.trace)))
        actions = list(await db.scalars(select(Action).where(Action.ref == ref)))
    assert len(messages) == 3
    audit_ids = {x.id for x in audits}
    assert all(m.audit_id in audit_ids for m in messages)
    reasons = [x.decision["reason"] for x in audits]
    assert reasons.count("citizen reply sent") == 2
    assert reasons.count("officer message sent") == 1
    thread_audits = [
        x
        for x in audits
        if x.decision["reason"] in ("citizen reply sent", "officer message sent")
    ]
    assert {(x.decision["reason"], x.actor) for x in thread_audits} == {
        ("citizen reply sent", "citizen"),
        ("officer message sent", "officer"),
    }
    assert all(x.actor != "AI_SYSTEM" for x in thread_audits)
    case_events = [e for e in events if e.kind == "case.message"]
    assert len(case_events) == 3
    for event in case_events:
        assert "9876543210" not in json.dumps(event.payload)
        assert event.payload["sender"] in ("citizen", "officer")
        assert event.payload["ref"] == ref
    notes = [x for x in actions if x.kind == "mock_notify"]
    assert len(notes) == 3
    for action in notes:
        assert action.payload["simulated"] is True
        assert action.payload["delivered"] is False
        assert action.payload["channel"] == "in_app_mock"


async def test_cross_account_and_scope_denied(client):
    await login(client, "citizen")
    a = await create(
        client, "water", "Central", f"scope test central {uuid4().hex[:8]}"
    )
    ref = a["ref"]
    north = await create(
        client, "water", "North", f"scope test north {uuid4().hex[:8]}"
    )
    await login(client, "second")
    assert (await client.get(f"grievances/{ref}/messages")).status_code == 404
    assert (
        await client.post(
            f"grievances/{ref}/messages",
            json=dict(text="Cross account attempt", operation=str(uuid4())),
        )
    ).status_code == 404
    # A citizen cannot use the staff endpoints on their own case.
    await login(client, "citizen")
    assert (await client.get(f"officer/{ref}/messages")).status_code == 403
    assert (
        await client.post(
            f"officer/{ref}/messages",
            json=dict(text="Citizen pretending staff", operation=str(uuid4())),
        )
    ).status_code == 403
    # Wrong department (care reviewer on a utilities case).
    await login(client, "reviewer")
    assert (await client.get(f"officer/{ref}/messages")).status_code == 403
    assert (
        await client.post(
            f"officer/{ref}/messages",
            json=dict(text="Wrong department reply", operation=str(uuid4())),
        )
    ).status_code == 403
    assert (
        await client.post(f"officer/{ref}/callback-contact", json={})
    ).status_code == 403
    # Wrong zone (utilities/Central officer on a utilities/North case).
    await login(client, "officer")
    assert (await client.get(f"officer/{north['ref']}/messages")).status_code == 403
    assert (
        await client.post(
            f"officer/{north['ref']}/messages",
            json=dict(text="Wrong zone reply", operation=str(uuid4())),
        )
    ).status_code == 403


async def test_restricted_hidden_reviewer_only_and_callbacks_forbidden(client):
    await login(client, "citizen")
    restricted = await create(
        client, "harassment", "Central", "Threat reported at the workshop"
    )
    hidden = await create(client, "anonymous", "North", "anonymous tip")
    assert (await case_row(restricted["ref"])).restricted is True
    assert (await case_row(hidden["ref"])).restricted is True

    # Same department/zone officer account: still denied because restricted.
    async with sessions.begin() as db:
        if not await db.get(User, "care_officer_test"):
            db.add(
                User(
                    id="care_officer_test",
                    password="x",
                    role="officer",
                    dept="care",
                    zone="Central",
                )
            )
    token = jwt.encode(
        dict(
            sub="care_officer_test",
            exp=now() + timedelta(hours=1),
            aud="civic",
        ),
        os.environ["JWT_KEY"],
        algorithm="HS256",
    )
    client.headers["authorization"] = "Bearer " + token
    assert (
        await client.get(f"officer/{restricted['ref']}/messages")
    ).status_code == 403
    assert (
        await client.post(
            f"officer/{restricted['ref']}/messages",
            json=dict(text="Officer attempts restricted reply", operation=str(uuid4())),
        )
    ).status_code == 403

    # Scoped reviewer can exchange masked messages anonymously.
    await login(client, "reviewer")
    empty = (await client.get(f"officer/{restricted['ref']}/messages")).json()
    assert empty["restricted"] is True
    assert empty["callback_allowed"] is False
    assert empty["callback_state"] == "unavailable"
    await login(client, "citizen")
    secret = "9811122233"
    citizen_msg = (
        await client.post(
            f"grievances/{restricted['ref']}/messages",
            json=dict(
                text=f"Please contact me on {secret}. माझे नाव सीता कुलकर्णी",
                operation=str(uuid4()),
            ),
        )
    ).json()
    assert secret not in citizen_msg["body"]
    assert "सीता" not in citizen_msg["body"]
    await login(client, "reviewer")
    reply = (
        await client.post(
            f"officer/{restricted['ref']}/messages",
            json=dict(
                text="Protected desk will review anonymously",
                operation=str(uuid4()),
            ),
        )
    ).json()
    assert reply["sender"] == "reviewer"
    thread = (await client.get(f"officer/{restricted['ref']}/messages")).json()
    assert [m["id"] for m in thread["messages"]] == [
        citizen_msg["id"],
        reply["id"],
    ]
    await login(client, "citizen")
    seen = (await client.get(f"grievances/{restricted['ref']}/messages")).json()
    assert seen["restricted"] is True and seen["callback_allowed"] is False
    assert [m["id"] for m in seen["messages"]] == [citizen_msg["id"], reply["id"]]
    assert seen["messages"][-1]["sender"] == "reviewer"

    # ALL callback endpoints return 403 on hidden/restricted cases.
    for contact in (restricted["ref"], hidden["ref"]):
        await login(client, "citizen")
        assert (
            await client.post(
                f"grievances/{contact}/callback-consent",
                json=dict(
                    contact="+91 98111 22233", consent=True, operation=str(uuid4())
                ),
            )
        ).status_code == 403
        assert (
            await client.post(
                f"grievances/{contact}/callback-revoke",
                json=dict(operation=str(uuid4())),
            )
        ).status_code == 403
    await login(client, "reviewer")
    for path in (
        f"officer/{restricted['ref']}/callback-request",
        f"officer/{hidden['ref']}/callback-request",
    ):
        assert (
            await client.post(path, json=dict(note="", operation=str(uuid4())))
        ).status_code == 403
    for path in (
        f"officer/{restricted['ref']}/callback-contact",
        f"officer/{hidden['ref']}/callback-contact",
    ):
        assert (await client.post(path, json={})).status_code == 403

    # Identity-hiding (anonymous) case: scoped north reviewer may message.
    await login(client, "citizen")
    anon_msg = (
        await client.post(
            f"grievances/{hidden['ref']}/messages",
            json=dict(
                text="Anonymous update 9844455566",
                operation=str(uuid4()),
            ),
        )
    ).json()
    assert "9844455566" not in anon_msg["body"]
    await login(client, "north")
    assert (
        await client.post(
            f"officer/{hidden['ref']}/callback-request",
            json=dict(note="", operation=str(uuid4())),
        )
    ).status_code == 403
    assert (
        await client.post(f"officer/{hidden['ref']}/callback-contact", json={})
    ).status_code == 403
    t = (await client.get(f"officer/{hidden['ref']}/messages")).json()
    assert t["restricted"] is True and t["callback_allowed"] is False
    assert t["messages"][-1]["id"] == anon_msg["id"]
    assert (
        await client.post(
            f"officer/{hidden['ref']}/messages",
            json=dict(text="North reviewer masked reply", operation=str(uuid4())),
        )
    ).status_code == 200
    await login(client, "citizen")
    assert (await client.get(f"grievances/{hidden['ref']}/messages")).status_code == 200
    await assert_no_plaintext(restricted["ref"], ["9811122233", "सीता", "कुलकर्णी"])
    await assert_no_plaintext(hidden["ref"], ["9844455566"])


async def test_c017_identity_hiding_reviewer_only(client):
    if DATASETS.is_dir():
        await activate(DATASETS, seed=True)
    else:
        await activate_demo()
    await login(client, "citizen")
    a = await create(client, "C017", "Nanded", "Confidential women safety thread case")
    ref = a["ref"]
    row = await case_row(ref)
    assert row.restricted is True
    # D002 officer in the same taluka is not allowed on a restricted case.
    await login(client, "water")
    assert (await client.get(f"officer/{ref}/messages")).status_code == 403
    assert (
        await client.post(
            f"officer/{ref}/messages",
            json=dict(text="Water officer reply", operation=str(uuid4())),
        )
    ).status_code == 403
    assert (
        await client.post(
            f"officer/{ref}/callback-request",
            json=dict(note="", operation=str(uuid4())),
        )
    ).status_code == 403
    # D017 scoped reviewer can exchange masked messages anonymously.
    await login(client, "safety")
    t = (await client.get(f"officer/{ref}/messages")).json()
    assert t["restricted"] is True and t["callback_allowed"] is False
    await login(client, "citizen")
    cmsg = (
        await client.post(
            f"grievances/{ref}/messages",
            json=dict(
                text="Call 9700011122; my name is Asha Pawar",
                operation=str(uuid4()),
            ),
        )
    ).json()
    assert "9700011122" not in cmsg["body"]
    assert "Asha" not in cmsg["body"]
    await login(client, "safety")
    rmsg = (
        await client.post(
            f"officer/{ref}/messages",
            json=dict(
                text="Protected reviewer acknowledgement", operation=str(uuid4())
            ),
        )
    ).json()
    assert rmsg["sender"] == "reviewer"
    assert "safety" not in json.dumps(rmsg)
    t = (await client.get(f"officer/{ref}/messages")).json()
    assert [m["id"] for m in t["messages"]] == [cmsg["id"], rmsg["id"]]
    assert "safety" not in json.dumps(t)
    assert (
        await client.post(f"officer/{ref}/callback-contact", json={})
    ).status_code == 403
    await login(client, "citizen")
    assert (
        await client.post(
            f"grievances/{ref}/callback-consent",
            json=dict(contact="+91 97000 11122", consent=True, operation=str(uuid4())),
        )
    ).status_code == 403
    await assert_no_plaintext(ref, ["9700011122", "Asha", "Pawar"])


async def test_officer_queue_exposes_hidden_flag(client):
    await login(client, "citizen")
    water = await create(
        client, "water", "Central", f"queue hidden flag water {uuid4().hex[:8]}"
    )
    hidden = await create(client, "anonymous", "North", "queue hidden flag anon")
    await login(client, "officer")
    rows = (await client.get("officer/queue")).json()
    entry = next(r for r in rows if r["ref"] == water["ref"])
    assert entry["hidden"] is False and entry["restricted"] is False
    await login(client, "north")
    rows = (await client.get("officer/queue")).json()
    entry = next(r for r in rows if r["ref"] == hidden["ref"])
    assert entry["hidden"] is True and entry["restricted"] is True


async def test_callback_validation_and_extra_forbid(client):
    await login(client, "citizen")
    a = await create(
        client, "water", "Central", f"callback validation {uuid4().hex[:8]}"
    )
    ref = a["ref"]
    # Consent before any callback request is a conflict.
    assert (
        await client.post(
            f"grievances/{ref}/callback-consent",
            json=dict(contact="+91 98765 43210", consent=True, operation=str(uuid4())),
        )
    ).status_code == 409
    await login(client, "officer")
    # Unknown fields are rejected on every Pydantic model (extra="forbid").
    assert (
        await client.post(
            f"officer/{ref}/messages",
            json=dict(text="Hello", operation=str(uuid4()), extra=True),
        )
    ).status_code == 422
    assert (
        await client.post(
            f"officer/{ref}/callback-request",
            json=dict(note="", operation=str(uuid4()), extra=True),
        )
    ).status_code == 422
    assert (
        await client.post(
            f"officer/{ref}/callback-request",
            json=dict(note="Call 9765432100", operation=str(uuid4())),
        )
    ).status_code == 200
    req_note = (await client.get(f"officer/{ref}/messages")).json()["messages"][-1]
    assert req_note["kind"] == "callback_request"
    assert "9765432100" not in req_note["body"]
    case = await case_row(ref)
    async with sessions() as db:
        requested_events = list(
            await db.scalars(
                select(Event).where(
                    Event.kind == "case.callback_request",
                    Event.trace == case.trace,
                )
            )
        )
    assert requested_events
    assert "9765432100" not in json.dumps([e.payload for e in requested_events])
    assert (
        await client.post(
            f"grievances/{ref}/callback-revoke",
            json=dict(operation=str(uuid4()), extra=True),
        )
    ).status_code == 422
    await login(client, "citizen")
    for bad in (
        dict(contact="abc", consent=True, operation=str(uuid4())),
        dict(contact="not-a-contact", consent=True, operation=str(uuid4())),
        dict(contact="abc@def", consent=True, operation=str(uuid4())),
        dict(contact="+91 98765 43210", consent=False, operation=str(uuid4())),
        dict(contact="+91 98765 43210", operation=str(uuid4())),
        dict(
            contact="+91 98765 43210",
            consent=True,
            operation=str(uuid4()),
            extra=True,
        ),
    ):
        assert (
            await client.post(f"grievances/{ref}/callback-consent", json=bad)
        ).status_code == 422
    # No callback was stored or shared by rejected requests.
    async with sessions() as db:
        assert (
            await db.scalar(select(CaseCallback).where(CaseCallback.ref == ref)) is None
        )


async def test_callback_lifecycle_encryption_audit_and_revoke(client):
    await login(client, "citizen")
    a = await create(
        client, "water", "Central", f"callback lifecycle {uuid4().hex[:8]}"
    )
    ref = a["ref"]
    await login(client, "officer")
    req = await client.post(
        f"officer/{ref}/callback-request",
        json=dict(
            note="Please share a callback contact; call 9765432100",
            operation=str(uuid4()),
        ),
    )
    assert req.status_code == 200
    assert "9765432100" not in req.json()["body"]
    # Requested, but not yet shared: contact access is 404.
    assert (
        await client.post(f"officer/{ref}/callback-contact", json={})
    ).status_code == 404
    thread = (await client.get(f"officer/{ref}/messages")).json()
    assert thread["callback_allowed"] is True
    assert thread["callback_state"] == "requested"

    await login(client, "citizen")
    contact = "+91 98765 43210"
    consent_op = str(uuid4())
    shared = (
        await client.post(
            f"grievances/{ref}/callback-consent",
            json=dict(contact=contact, consent=True, operation=consent_op),
        )
    ).json()
    assert shared["shared"] is True and shared["message"]
    expires = utc(datetime.fromisoformat(shared["expires"]))
    delta = expires - now()
    assert timedelta(days=6, hours=23) < delta < timedelta(days=7, minutes=1)
    replay = (
        await client.post(
            f"grievances/{ref}/callback-consent",
            json=dict(contact=contact, consent=True, operation=consent_op),
        )
    ).json()
    assert replay == shared
    async with sessions() as db:
        cb = await db.scalar(select(CaseCallback).where(CaseCallback.ref == ref))
        assert cb is not None
        assert cb.owner == "citizen"
        for fragment in (b"98765", b"43210", b"+91"):
            assert fragment not in cb.encrypted
        data = json.loads(unseal(cb.encrypted, ref + ":callback"))
        assert data["contact"] == contact and data["consented_at"]
        messages = list(
            await db.scalars(select(CaseMessage).where(CaseMessage.ref == ref))
        )
        notice = [m for m in messages if m.kind == "callback_shared"]
        assert len(notice) == 1
        assert notice[0].body.startswith("Citizen shared encrypted callback contact")
        assert contact not in notice[0].body
        events = list(
            await db.scalars(
                select(Event).where(
                    Event.kind == "case.callback_shared",
                    Event.trace == (await case_row(ref)).trace,
                )
            )
        )
        assert len(events) == 1 and "98765" not in json.dumps(events[0].payload)
        audits = [
            x.decision["reason"]
            for x in await db.scalars(select(Audit).where(Audit.ref == ref))
        ]
        assert "callback requested" in audits
        assert "callback contact shared" in audits
    await assert_no_plaintext(ref, [contact, "9876543210", "9765432100"])

    await login(client, "officer")
    thread = (await client.get(f"officer/{ref}/messages")).json()
    assert thread["callback_state"] == "shared"
    assert thread["callback_expires"] == shared["expires"]
    got = (await client.post(f"officer/{ref}/callback-contact", json={})).json()
    assert got["contact"] == contact
    assert got["verified_consent"] is True
    assert got["expires"] == shared["expires"]
    assert got["consented_at"]
    async with sessions() as db:
        audits = list(await db.scalars(select(Audit).where(Audit.ref == ref)))
    access = [x for x in audits if x.decision["reason"] == "callback contact accessed"]
    assert len(access) == 1 and access[0].actor == "officer"

    # Wrong-scope staff cannot read the consented contact.
    await login(client, "reviewer")
    assert (
        await client.post(f"officer/{ref}/callback-contact", json={})
    ).status_code == 403

    # Re-sharing updates the single callback row (upsert) with new expiry.
    await login(client, "officer")
    assert (
        await client.post(
            f"officer/{ref}/callback-request",
            json=dict(note="Second request", operation=str(uuid4())),
        )
    ).status_code == 200
    await login(client, "citizen")
    new_contact = "+91 90000 55555"
    shared2 = (
        await client.post(
            f"grievances/{ref}/callback-consent",
            json=dict(contact=new_contact, consent=True, operation=str(uuid4())),
        )
    ).json()
    assert shared2["shared"] is True
    async with sessions() as db:
        rows = list(
            await db.scalars(select(CaseCallback).where(CaseCallback.ref == ref))
        )
        assert len(rows) == 1
        assert (
            json.loads(unseal(rows[0].encrypted, ref + ":callback"))["contact"]
            == new_contact
        )
    assert shared2["expires"] != shared["expires"]
    await login(client, "officer")
    assert (await client.post(f"officer/{ref}/callback-contact", json={})).json()[
        "contact"
    ] == new_contact

    # Revoke deletes the encrypted row immediately and logs/audits the event.
    await login(client, "citizen")
    revoke_op = str(uuid4())
    revoked = (
        await client.post(
            f"grievances/{ref}/callback-revoke",
            json=dict(operation=revoke_op),
        )
    ).json()
    assert revoked["shared"] is False
    revoke_replay = (
        await client.post(
            f"grievances/{ref}/callback-revoke",
            json=dict(operation=revoke_op),
        )
    ).json()
    assert revoke_replay == revoked
    duplicate = await client.post(
        f"grievances/{ref}/callback-revoke", json=dict(operation=str(uuid4()))
    )
    assert duplicate.status_code == 200 and duplicate.json()["message"] is None
    stale = await client.post(
        f"grievances/{ref}/callback-consent",
        json=dict(contact=contact, consent=True, operation=str(uuid4())),
    )
    assert stale.status_code == 409
    async with sessions() as db:
        assert (
            await db.scalar(select(CaseCallback).where(CaseCallback.ref == ref)) is None
        )
        messages = list(
            await db.scalars(select(CaseMessage).where(CaseMessage.ref == ref))
        )
        assert len([m for m in messages if m.kind == "callback_revoked"]) == 1
        case = await db.get(Case, ref)
        revoked_events = list(
            await db.scalars(
                select(Event).where(
                    Event.kind == "case.callback_revoked",
                    Event.trace == case.trace,
                )
            )
        )
        assert len(revoked_events) == 1
        notification = await db.scalar(
            select(Action).where(Action.key == f"{ref}:notify:{revoked['message']}")
        )
        assert (
            notification.kind == "mock_notify"
            and notification.payload["delivered"] is False
        )
        audits = list(await db.scalars(select(Audit).where(Audit.ref == ref)))
        revoke_audits = [
            x for x in audits if x.decision["reason"] == "callback contact revoked"
        ]
        assert len(revoke_audits) == 1 and revoke_audits[0].actor == "citizen"
    await login(client, "officer")
    assert (
        await client.post(f"officer/{ref}/callback-contact", json={})
    ).status_code == 404
    thread = (await client.get(f"officer/{ref}/messages")).json()
    assert thread["callback_state"] == "none"


async def test_callback_ttl_purge(client):
    await login(client, "citizen")
    a = await create(
        client, "water", "Central", f"callback ttl purge {uuid4().hex[:8]}"
    )
    ref = a["ref"]
    await login(client, "officer")
    assert (
        await client.post(
            f"officer/{ref}/callback-request",
            json=dict(note="TTL test", operation=str(uuid4())),
        )
    ).status_code == 200
    await login(client, "citizen")
    assert (
        await client.post(
            f"grievances/{ref}/callback-consent",
            json=dict(contact="+91 90000 11111", consent=True, operation=str(uuid4())),
        )
    ).status_code == 200
    async with sessions() as db:
        assert await db.scalar(select(CaseCallback).where(CaseCallback.ref == ref))
    await scan(now() + timedelta(days=8))
    async with sessions() as db:
        assert (
            await db.scalar(select(CaseCallback).where(CaseCallback.ref == ref))
        ) is None
    await login(client, "officer")
    thread = (await client.get(f"officer/{ref}/messages")).json()
    assert thread["callback_allowed"] is True
    assert thread["callback_expires"] is None
    assert thread["callback_state"] in ("expired", "requested")
    assert (
        await client.post(f"officer/{ref}/callback-contact", json={})
    ).status_code == 404


async def test_concurrent_duplicate_operation_returns_409(client, monkeypatch):
    import services.api.app.thread as thread_module

    await login(client, "citizen")
    a = await create(
        client, "water", "Central", f"concurrent op thread {uuid4().hex[:8]}"
    )
    ref = a["ref"]
    op = str(uuid4())
    payload = dict(text="Concurrent thread message", operation=op)
    monkeypatch.setenv("THREAD_MSG_COOLDOWN_SEC", "0")
    first = (await client.post(f"grievances/{ref}/messages", json=payload)).json()

    async def no_previous(*args, **kwargs):
        return None

    monkeypatch.setattr(thread_module, "previous", no_previous)
    raced = await client.post(f"grievances/{ref}/messages", json=payload)
    assert raced.status_code == 409
    assert raced.json()["detail"] == "conflict, retry"
    monkeypatch.undo()
    async with sessions() as db:
        messages = list(
            await db.scalars(select(CaseMessage).where(CaseMessage.ref == ref))
        )
        audits = list(await db.scalars(select(Audit).where(Audit.ref == ref)))
        actions = list(await db.scalars(select(Action).where(Action.ref == ref)))
    assert [m.id for m in messages] == [first["id"]]
    assert len([x for x in audits if x.decision["reason"] == "citizen reply sent"]) == 1
    assert len(actions) == 1
    replay = await client.post(f"grievances/{ref}/messages", json=payload)
    assert replay.status_code == 200 and replay.json()["id"] == first["id"]


async def test_message_cooldown_quota_and_closed_case(client):
    await login(client, "citizen")
    a = await create(client, "water", "Central", f"cooldown quota {uuid4().hex[:8]}")
    ref = a["ref"]
    op = str(uuid4())
    first = await client.post(
        f"grievances/{ref}/messages",
        json=dict(text="First message before cooldown", operation=op),
    )
    assert first.status_code == 200
    replay = await client.post(
        f"grievances/{ref}/messages",
        json=dict(text="First message before cooldown", operation=op),
    )
    assert replay.status_code == 200 and replay.json() == first.json()
    blocked = await client.post(
        f"grievances/{ref}/messages",
        json=dict(text="Second message too soon", operation=str(uuid4())),
    )
    data = assert_rate_limited(blocked, "cooldown")
    assert 1 <= data["retry_after"] <= 30
    thread = (await client.get(f"grievances/{ref}/messages")).json()
    quota = thread["quota"]
    assert quota["cooldown_until"] is not None
    assert quota["unanswered_remaining"] == 2
    assert quota["hour_remaining"] == 4
    assert quota["day_remaining"] == 14
    assert quota["episode_remaining"] == 19
    assert quota["can_escalate"] is False
    assert quota["escalate_reason"] == "overdue_or_24h_required"
    assert quota["escalate_available_at"] is not None
    assert quota["callback_updates_remaining"] == 2
    async with sessions() as db:
        rows = list(await db.scalars(select(CaseMessage).where(CaseMessage.ref == ref)))
    assert len(rows) == 1
    b = await create(client, "water", "Central", f"closed thread {uuid4().hex[:8]}")
    async with sessions.begin() as db:
        case = await db.get(Case, b["ref"])
        case.state = "CLOSED"
    closed = await client.post(
        f"grievances/{b['ref']}/messages",
        json=dict(text="Message after closure", operation=str(uuid4())),
    )
    assert closed.status_code == 409
    assert "closed" in closed.json()["detail"].lower()
    assert "dispute" in closed.json()["detail"].lower()
    escalation = await client.post(
        f"grievances/{b['ref']}/escalate",
        json=dict(operation=str(uuid4())),
    )
    assert escalation.status_code == 409


async def test_closed_case_rejects_staff_activity_and_new_consent(client):
    await login(client, "citizen")
    ref = (
        await create(client, "water", "Central", f"closed callback {uuid4().hex[:8]}")
    )["ref"]
    await login(client, "officer")
    assert (
        await client.post(
            f"officer/{ref}/callback-request", json=dict(operation=str(uuid4()))
        )
    ).status_code == 200
    async with sessions.begin() as db:
        case = await db.get(Case, ref)
        case.state = "CLOSED"
    for path, payload in [
        ("messages", dict(text="late reply")),
        ("callback-request", {}),
    ]:
        response = await client.post(
            f"officer/{ref}/{path}", json=dict(operation=str(uuid4()), **payload)
        )
        assert response.status_code == 409
    await login(client, "citizen")
    response = await client.post(
        f"grievances/{ref}/callback-consent",
        json=dict(consent=True, contact="+91 90000 11111", operation=str(uuid4())),
    )
    assert response.status_code == 409
    assert (
        await client.post(
            f"grievances/{ref}/callback-revoke", json=dict(operation=str(uuid4()))
        )
    ).status_code == 200


async def test_unanswered_cap_with_backdated_timestamps(client):
    await login(client, "citizen")
    a = await create(client, "water", "Central", f"unanswered cap {uuid4().hex[:8]}")
    ref = a["ref"]
    ids = []
    for i in range(3):
        r = await client.post(
            f"grievances/{ref}/messages",
            json=dict(text=f"Unanswered citizen message {i}", operation=str(uuid4())),
        )
        assert r.status_code == 200
        ids.append(r.json()["id"])
        async with sessions.begin() as db:
            row = await db.get(CaseMessage, ids[-1])
            row.created = now() - timedelta(minutes=5) + timedelta(seconds=i)
    blocked = await client.post(
        f"grievances/{ref}/messages",
        json=dict(text="Fourth consecutive citizen message", operation=str(uuid4())),
    )
    assert_rate_limited(blocked, "unanswered")
    quota = (await client.get(f"grievances/{ref}/messages")).json()["quota"]
    assert quota["unanswered_remaining"] == 0
    assert quota["cooldown_until"] is None
    await login(client, "officer")
    reply = await client.post(
        f"officer/{ref}/messages",
        json=dict(
            text="Officer reply resets the unanswered window",
            operation=str(uuid4()),
        ),
    )
    assert reply.status_code == 200
    await login(client, "citizen")
    allowed = await client.post(
        f"grievances/{ref}/messages",
        json=dict(text="Citizen can message after staff reply", operation=str(uuid4())),
    )
    assert allowed.status_code == 200
    quota = (await client.get(f"grievances/{ref}/messages")).json()["quota"]
    assert quota["unanswered_remaining"] == 2


async def test_hourly_cap_enforced_from_db(client, monkeypatch):
    monkeypatch.setenv("THREAD_MSG_COOLDOWN_SEC", "0")
    await login(client, "citizen")
    a = await create(client, "water", "Central", f"hourly cap {uuid4().hex[:8]}")
    ref = a["ref"]
    base = now() - timedelta(minutes=20)
    specs = []
    for i in range(5):
        specs.append(
            ("citizen", "message", base + timedelta(minutes=i), 1, f"citizen {i}")
        )
        specs.append(
            (
                "officer",
                "message",
                base + timedelta(minutes=i, seconds=30),
                1,
                f"officer {i}",
            )
        )
    await insert_case_messages(ref, specs)
    quota = (await client.get(f"grievances/{ref}/messages")).json()["quota"]
    assert quota["hour_remaining"] == 0
    assert quota["unanswered_remaining"] == 3
    http_limits.clear()
    blocked = await client.post(
        f"grievances/{ref}/messages",
        json=dict(text="Sixth message in one hour", operation=str(uuid4())),
    )
    data = assert_rate_limited(blocked, "hourly")
    assert 1 <= data["retry_after"] <= 3600
    async with sessions() as db:
        rows = list(await db.scalars(select(CaseMessage).where(CaseMessage.ref == ref)))
    assert len([m for m in rows if m.sender == "citizen"]) == 5


async def test_episode_cap_enforced_from_db(client):
    await login(client, "citizen")
    a = await create(client, "water", "Central", f"episode cap {uuid4().hex[:8]}")
    ref = a["ref"]
    base = now() - timedelta(days=3)
    specs = []
    for i in range(20):
        specs.append(
            (
                "citizen",
                "message",
                base + timedelta(minutes=i * 5),
                1,
                f"old citizen {i}",
            )
        )
        specs.append(
            (
                "officer",
                "message",
                base + timedelta(minutes=i * 5, seconds=60),
                1,
                f"old officer {i}",
            )
        )
    await insert_case_messages(ref, specs)
    quota = (await client.get(f"grievances/{ref}/messages")).json()["quota"]
    assert quota["episode_remaining"] == 0
    assert quota["hour_remaining"] == 5
    assert quota["day_remaining"] == 15
    http_limits.clear()
    blocked = await client.post(
        f"grievances/{ref}/messages",
        json=dict(text="Twenty-first message in episode", operation=str(uuid4())),
    )
    data = assert_rate_limited(blocked, "episode")
    assert data["retry_after"] >= 1
    async with sessions() as db:
        rows = list(await db.scalars(select(CaseMessage).where(CaseMessage.ref == ref)))
    assert len([m for m in rows if m.sender == "citizen"]) == 20


async def test_daily_cross_case_cap_enforced_from_db(client, monkeypatch):
    monkeypatch.setenv("THREAD_MSG_COOLDOWN_SEC", "0")
    await login(client, "citizen")
    refs = []
    for i in range(3):
        a = await create(
            client, "water", "Central", f"daily source {i} {uuid4().hex[:8]}"
        )
        refs.append(a["ref"])
    base = now() - timedelta(hours=2)
    for idx, ref in enumerate(refs):
        specs = []
        for i in range(5):
            when = base + timedelta(minutes=idx * 10 + i)
            specs.append(("citizen", "message", when, 1, f"daily citizen {idx}-{i}"))
            specs.append(
                (
                    "officer",
                    "message",
                    when + timedelta(seconds=30),
                    1,
                    f"daily officer {idx}-{i}",
                )
            )
        await insert_case_messages(ref, specs)
    target = await create(client, "water", "Central", f"daily target {uuid4().hex[:8]}")
    quota = (await client.get(f"grievances/{target['ref']}/messages")).json()["quota"]
    assert quota["day_remaining"] == 0
    http_limits.clear()
    blocked = await client.post(
        f"grievances/{target['ref']}/messages",
        json=dict(text="Sixteenth message today", operation=str(uuid4())),
    )
    data = assert_rate_limited(blocked, "daily")
    assert 1 <= data["retry_after"] <= 86400


async def test_callback_limits_and_revoke_never_limited(client):
    await login(client, "citizen")
    a = await create(client, "water", "Central", f"callback limits {uuid4().hex[:8]}")
    ref = a["ref"]
    await login(client, "officer")
    op1 = str(uuid4())
    r1 = await client.post(
        f"officer/{ref}/callback-request",
        json=dict(note="First callback request", operation=op1),
    )
    assert r1.status_code == 200
    replay = await client.post(
        f"officer/{ref}/callback-request",
        json=dict(note="First callback request", operation=op1),
    )
    assert replay.status_code == 200 and replay.json()["id"] == r1.json()["id"]
    dup = await client.post(
        f"officer/{ref}/callback-request",
        json=dict(note="Duplicate callback request", operation=str(uuid4())),
    )
    assert_rate_limited(dup, "callback_limit")
    await login(client, "citizen")
    c1 = await client.post(
        f"grievances/{ref}/callback-consent",
        json=dict(contact="+91 98765 43210", consent=True, operation=str(uuid4())),
    )
    assert c1.status_code == 200
    # A consented request is answered, so a fresh request is allowed.
    await login(client, "officer")
    r2 = await client.post(
        f"officer/{ref}/callback-request",
        json=dict(note="Second request after consent", operation=str(uuid4())),
    )
    assert r2.status_code == 200
    await login(client, "citizen")
    c2 = await client.post(
        f"grievances/{ref}/callback-consent",
        json=dict(contact="+91 98765 43211", consent=True, operation=str(uuid4())),
    )
    assert c2.status_code == 200
    c3 = await client.post(
        f"grievances/{ref}/callback-consent",
        json=dict(contact="+91 98765 43212", consent=True, operation=str(uuid4())),
    )
    assert_rate_limited(c3, "callback_limit")
    quota = (await client.get(f"grievances/{ref}/messages")).json()["quota"]
    assert quota["callback_updates_remaining"] == 0
    # Saturate the HTTP guard as well as the database quota.
    queue = next(
        q for (_, login_request), q in http_limits.items() if not login_request and q
    )
    queue.extend([monotonic()] * 300)
    assert (await client.get(f"grievances/{ref}/messages")).status_code == 429
    # Privacy action: revoke is never rate-limited, even after the consent cap.
    rev = await client.post(
        f"grievances/{ref}/callback-revoke",
        json=dict(operation=str(uuid4())),
    )
    assert rev.status_code == 200 and rev.json()["shared"] is False
    rev2 = await client.post(
        f"grievances/{ref}/callback-revoke",
        json=dict(operation=str(uuid4())),
    )
    queue.clear()
    assert rev2.status_code == 200
    audits = await limited_audits(ref)
    assert {a.decision["code"] for a in audits} == {"callback_limit"}


async def test_audit_anti_flood_guard(client):
    await login(client, "citizen")
    a = await create(client, "water", "Central", f"audit anti flood {uuid4().hex[:8]}")
    ref = a["ref"]
    first = await client.post(
        f"grievances/{ref}/messages",
        json=dict(text="Initial accepted message", operation=str(uuid4())),
    )
    assert first.status_code == 200
    for _ in range(8):
        r = await client.post(
            f"grievances/{ref}/messages",
            json=dict(text="Blocked flood attempt", operation=str(uuid4())),
        )
        assert r.status_code == 429 and r.json()["code"] == "cooldown"
    rows = await limited_audits(ref)
    assert len(rows) == 1
    assert rows[0].actor == "citizen"
    assert rows[0].decision["code"] == "cooldown"
    blob = json.dumps(rows[0].decision)
    assert "Blocked flood attempt" not in blob
    assert "Initial accepted message" not in blob
    async with sessions() as db:
        messages = list(
            await db.scalars(select(CaseMessage).where(CaseMessage.ref == ref))
        )
    assert len(messages) == 1


async def test_escalation_gate_routing_and_caps(client):
    await login(client, "citizen")
    a = await create(client, "water", "Central", f"escalation gate {uuid4().hex[:8]}")
    ref = a["ref"]
    quota = (await client.get(f"grievances/{ref}/messages")).json()["quota"]
    assert quota["can_escalate"] is False
    assert quota["escalate_reason"] == "overdue_or_24h_required"
    assert quota["escalate_available_at"] is not None
    early = await client.post(
        f"grievances/{ref}/escalate", json=dict(operation=str(uuid4()))
    )
    assert early.status_code in (409, 429)
    async with sessions.begin() as db:
        case = await db.get(Case, ref)
        case.created = now() - timedelta(hours=25)
    quota = (await client.get(f"grievances/{ref}/messages")).json()["quota"]
    assert quota["can_escalate"] is True and quota["escalate_reason"] == "ok"
    assert quota["escalate_available_at"] is None
    op = str(uuid4())
    note = "Please escalate; call 9812345678"
    ok = await client.post(
        f"grievances/{ref}/escalate", json=dict(note=note, operation=op)
    )
    assert ok.status_code == 200, ok.text
    receipt = ok.json()
    assert receipt["kind"] == "escalation" and receipt["sender"] == "citizen"
    assert "[PHONE_1]" in receipt["body"] and "9812345678" not in receipt["body"]
    replay = await client.post(
        f"grievances/{ref}/escalate", json=dict(note=note, operation=op)
    )
    assert replay.status_code == 200 and replay.json() == receipt
    assert (
        await client.post(
            f"grievances/{ref}/escalate",
            json=dict(note="different", operation=op),
        )
    ).status_code == 409
    async with sessions() as db:
        case = await db.get(Case, ref)
        messages = list(
            await db.scalars(select(CaseMessage).where(CaseMessage.ref == ref))
        )
        audits = list(await db.scalars(select(Audit).where(Audit.ref == ref)))
        actions = list(await db.scalars(select(Action).where(Action.ref == ref)))
        events = list(await db.scalars(select(Event).where(Event.trace == case.trace)))
    escalations = [m for m in messages if m.kind == "escalation"]
    assert len(escalations) == 1 and escalations[0].episode == case.episode
    assert "9812345678" not in escalations[0].body
    esc_audits = [
        x for x in audits if x.decision.get("reason") == "department head escalation"
    ]
    assert len(esc_audits) == 1 and esc_audits[0].actor == "citizen"
    esc_actions = [
        x
        for x in actions
        if x.kind == "mock_notify" and x.payload.get("event") == "escalation"
    ]
    assert len(esc_actions) == 1
    assert esc_actions[0].payload["simulated"] is True
    assert esc_actions[0].payload["delivered"] is False
    assert esc_actions[0].payload["target"] == "supervisor:utilities"
    esc_events = [e for e in events if e.kind == "case.escalated"]
    assert len(esc_events) == 1
    assert "9812345678" not in json.dumps(esc_events[0].payload)
    second = await client.post(
        f"grievances/{ref}/escalate", json=dict(operation=str(uuid4()))
    )
    assert_rate_limited(second, "escalation_limit")
    quota = (await client.get(f"grievances/{ref}/messages")).json()["quota"]
    assert quota["can_escalate"] is False and quota["escalate_reason"] == "cooldown"
    assert quota["escalate_available_at"] is not None
    assert len(await limited_audits(ref)) == 1
    b = await create(client, "water", "Central", f"escalation second {uuid4().hex[:8]}")
    c = await create(client, "water", "Central", f"escalation third {uuid4().hex[:8]}")
    async with sessions.begin() as db:
        for rid in (b["ref"], c["ref"]):
            case = await db.get(Case, rid)
            case.deadline = now() - timedelta(hours=1)
    ok2 = await client.post(
        f"grievances/{b['ref']}/escalate", json=dict(operation=str(uuid4()))
    )
    assert ok2.status_code == 200, ok2.text
    blocked = await client.post(
        f"grievances/{c['ref']}/escalate", json=dict(operation=str(uuid4()))
    )
    assert_rate_limited(blocked, "escalation_limit")
    quota = (await client.get(f"grievances/{c['ref']}/messages")).json()["quota"]
    assert quota["can_escalate"] is False and quota["escalate_reason"] == "cooldown"
    assert quota["escalate_available_at"] is not None


async def test_escalation_staff_activity_and_protected_routing(client):
    await login(client, "citizen")
    a = await create(
        client, "water", "Central", f"escalation silence {uuid4().hex[:8]}"
    )
    ref = a["ref"]
    async with sessions.begin() as db:
        case = await db.get(Case, ref)
        case.created = now() - timedelta(hours=25)
    assert (await client.get(f"grievances/{ref}/messages")).json()["quota"][
        "can_escalate"
    ] is True
    await login(client, "officer")
    reply = await client.post(
        f"officer/{ref}/messages",
        json=dict(
            text="Officer status reply restarts the 24h wait",
            operation=str(uuid4()),
        ),
    )
    assert reply.status_code == 200
    await login(client, "citizen")
    quota = (await client.get(f"grievances/{ref}/messages")).json()["quota"]
    assert quota["can_escalate"] is False
    assert quota["escalate_reason"] == "overdue_or_24h_required"
    denied = await client.post(
        f"grievances/{ref}/escalate", json=dict(operation=str(uuid4()))
    )
    assert denied.status_code == 409
    restricted = await create(
        client, "harassment", "Central", "Threat escalation routing check"
    )
    async with sessions.begin() as db:
        case = await db.get(Case, restricted["ref"])
        case.deadline = now() - timedelta(hours=1)
    quota = (await client.get(f"grievances/{restricted['ref']}/messages")).json()[
        "quota"
    ]
    assert quota["can_escalate"] is True
    esc = await client.post(
        f"grievances/{restricted['ref']}/escalate",
        json=dict(note="Call 9822334455", operation=str(uuid4())),
    )
    assert esc.status_code == 200, esc.text
    assert "9822334455" not in esc.json()["body"]
    async with sessions() as db:
        actions = list(
            await db.scalars(select(Action).where(Action.ref == restricted["ref"]))
        )
        messages = list(
            await db.scalars(
                select(CaseMessage).where(CaseMessage.ref == restricted["ref"])
            )
        )
    esc_actions = [
        x
        for x in actions
        if x.kind == "mock_notify" and x.payload.get("event") == "escalation"
    ]
    assert len(esc_actions) == 1
    assert esc_actions[0].payload["target"] == "reviewer:care"
    assert "supervisor" not in esc_actions[0].payload["target"]
    assert all("9822334455" not in m.body for m in messages)
    await login(client, "officer")
    assert (
        await client.get(f"officer/{restricted['ref']}/messages")
    ).status_code == 403
    await login(client, "supervisor")
    assert (
        await client.get(f"officer/{restricted['ref']}/messages")
    ).status_code == 403
    await login(client, "reviewer")
    thread = (await client.get(f"officer/{restricted['ref']}/messages")).json()
    assert any(m["kind"] == "escalation" for m in thread["messages"])
    assert "9822334455" not in json.dumps(thread)
