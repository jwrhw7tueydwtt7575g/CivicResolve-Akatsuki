from copy import deepcopy
from datetime import timedelta
from uuid import uuid4

import pytest
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from sqlalchemy import select
from test_api import client as client
from test_api import create, draft, drain, intent, login
from test_participation import photo, signup

from scripts.audit_checkpoint import authenticate, signed
from services.api.app.actions import reserve, scan
from services.api.app.db import Audit, Case, Outbox, now, sessions
from services.api.app.ledger import verify
from services.api.app.retrieval import retrieve
from services.api.app.telemetry import otlp


async def test_signed_history_and_restart(client):
    row = await create(client, "receipt", "Central", "digital receipt")
    ref = row["ref"]
    assert await reserve()
    async with sessions.begin() as db:
        item = await db.scalar(select(Outbox).where(Outbox.ref == ref))
        assert item.state == "leased"
        item.due = now() - timedelta(seconds=1)
    await drain()
    status = (await client.get("grievances/" + ref)).json()
    assert status["state"] == "RESOLVED"
    await login(client, "second")
    second = await create(client, "receipt", "Central", "digital receipt")
    await drain()
    other = (await client.get("grievances/" + second["ref"])).json()
    assert other["state"] == "RESOLVED" and second["ref"] != ref
    assert {a["id"] for a in other["actions"]}.isdisjoint(
        a["id"] for a in status["actions"]
    )
    await login(client)
    records = "officer/" + ref + "/passport"
    assert (await client.get(records)).status_code == 403
    assert (
        await client.post(
            "grievances/" + ref + "/confirm-resolution", json=intent(status["version"])
        )
    ).json()["state"] == "CLOSED"
    await scan(now() + timedelta(days=1))
    await login(client, "supervisor")
    assert ref not in (await client.get("supervisor/sla")).text
    await login(client, "officer")
    passport = (await client.get(records)).json()
    assert (
        passport[0]["reason"] == "draft saved" and passport[-1]["outcome"] == "CLOSED"
    )
    assert all(
        {
            "trace",
            "at",
            "actor",
            "confidence",
            "evidence",
            "model",
            "override",
            "rationale",
            "outcome",
        }
        <= set(x)
        for x in passport
    )
    receipt = [x for x in passport if x["reason"] == "digital_receipt"]
    assert len(receipt) == 1 and receipt[0]["simulated"]
    assert receipt[0]["receipt"] in {a["id"] for a in status["actions"]}
    async with sessions() as db:
        rows = list(
            await db.scalars(select(Audit).where(Audit.ref == ref).order_by(Audit.seq))
        )
    key = Ed25519PrivateKey.generate()
    doc = signed(verify(rows), key)
    heads = authenticate(doc, key.public_key())
    altered = deepcopy(rows)
    altered[1].decision["reason"] = "changed"
    for tampered in [
        altered,
        rows[1:],
        rows[:-1],
        rows[:1] + rows[2:],
        rows[:2] + rows[1:],
        [rows[1], rows[0], *rows[2:]],
    ]:
        with pytest.raises(ValueError):
            verify(tampered, heads)
    assert verify(rows, heads, exact=True) == heads
    doc["data"]["heads"] = {}
    with pytest.raises(InvalidSignature):
        authenticate(doc, key.public_key())


async def test_circle(client):
    desc = "east reservoir overflow beside the tulip garden"
    ref = (await create(client, "water", "Central", desc))["ref"]
    path = "following/" + ref + "/signal"
    payload = dict(signal="active", episode=1)
    voters = []
    for _ in range(4):
        await signup(client)
        voters.append(client.headers["authorization"])
        p = await draft(client, "water", "Central", desc)
        assert (
            await client.post(p + "join", json=dict(**intent(), ref=ref))
        ).status_code == 200
    assert (await client.post(path, json=payload)).status_code == 409
    await drain()
    await login(client)
    ver = (await client.get("grievances/" + ref)).json()["version"]
    await login(client, "officer")
    staff = "officer/" + ref
    v = (await client.post(staff + "/review", json=intent(ver))).json()["version"]
    complete = (
        await client.post(
            staff + "/complete", json=dict(**intent(v), photo=photo("cyan"))
        )
    ).json()
    assert complete["state"] == "RESOLVED"
    await login(client, "second")
    assert (await client.post(path, json=payload)).status_code == 404
    for i, token in enumerate(voters):
        client.headers["authorization"] = token
        assert (await client.get("following")).json()[0]["can_signal"]
        assert (
            await client.post(path, json=dict(payload, episode=2))
        ).status_code == 409
        vote = await client.post(
            path, json=dict(payload, signal="active" if i == 0 else "fixed")
        )
        if i == 3:
            assert vote.status_code == 429
            break
        assert vote.status_code == 200
        assert (await client.post(path, json=payload)).status_code == 409
        assert not (await client.get("following")).json()[0]["can_signal"]
        await login(client, "officer")
        case = next(
            c for c in (await client.get("officer/queue")).json() if c["ref"] == ref
        )
        assert case["state"] == "RESOLVED" and case["community_review"] == 1
        assert case.get("circle") == (None if i < 2 else {"active": 1, "total": 3})
    timeline = (await client.get("public/timeline/" + ref)).text
    assert "community" not in timeline and "participant" not in timeline
    await login(client)
    assert (await client.post(path, json=payload)).status_code == 404
    reopened = (
        await client.post(
            "grievances/" + ref + "/dispute", json=intent(complete["version"])
        )
    ).json()
    assert reopened["ref"] == ref and reopened["state"] == "REOPENED"


async def test_duplicate_negative_and_expired_anchor(client):
    desc = "tap leaking beside west bypass junction"
    anchor = await create(client, "water", "Central", desc)
    await drain()
    negative = await create(
        client, "water", "Central", "woodwind quartet orchestral rehearsal"
    )
    await drain()
    other = await create(client, "water", "Central", desc)
    await drain()
    await login(client, "officer")
    rows = {x["ref"]: x for x in (await client.get("officer/queue")).json()}
    assert not rows[negative["ref"]].get("duplicate")
    candidate = rows[other["ref"]]
    assert candidate["duplicate"]["anchor"] == anchor["ref"]
    assert candidate["duplicate"]["similarity"] == 1
    async with sessions.begin() as db:
        assert not await retrieve(db, await db.get(Case, negative["ref"]))
        c = await db.get(Case, anchor["ref"])
        c.state = "CLOSED"
    assert (
        await client.post(
            "officer/" + other["ref"] + "/link", json=intent(candidate["version"])
        )
    ).status_code == 409


def test_publication_explicit():
    trace = dict(
        id=str(uuid4()),
        name="triage",
        metadata=dict(run=str(uuid4())),
        output=dict(decision="MANUAL"),
    )
    child = dict(
        id=str(uuid4()),
        name="policy",
        metadata={},
        startTime=now().isoformat(),
        endTime=now().isoformat(),
        output=trace["output"],
    )
    for public in (False, True):
        spans = otlp(trace, [child], public=public)["resourceSpans"][0]["scopeSpans"][
            0
        ]["spans"]
        assert spans[1]["parentSpanId"] == spans[0]["spanId"]
        assert ("langfuse.trace.public" in str(spans)) == public


async def test_public_telemetry_is_limited_to_demo(client, monkeypatch):
    from services.api.app.graph import public_fixture

    monkeypatch.setenv("MODE", "development")
    monkeypatch.setenv("LANGFUSE_PUBLIC_DEMO", "1")
    row = await create(client, "receipt", "Central", "digital receipt")
    async with sessions() as db:
        c = await db.get(Case, row["ref"])
        assert public_fixture(c)
        monkeypatch.setenv("MODE", "production")
        assert not public_fixture(c)
        monkeypatch.setenv("MODE", "development")
        c.owner = "unrelated"
        assert not public_fixture(c)
        c.owner = "citizen"
        c.details = {"description": "private complaint"}
        assert not public_fixture(c)


async def test_protected_sync_and_passport_privacy(client):
    pack = (await client.get("catalog")).json()["pack"]
    body = dict(
        **intent(),
        account="citizen",
        pack=pack,
        seq=1,
        created=now().isoformat(),
        kind="submit",
        local=str(uuid4()),
        draft=dict(
            version=1,
            category="harassment",
            description="Threat 9876543210",
            zone="Central",
            urgency="normal",
            affected=1,
        ),
    )
    case = (await client.post("sync/push", json=body)).json()
    assert case["state"] == "HUMAN_REVIEW" and case["restricted"]
    assert (
        await client.post("sync/push", json=dict(body, kind="close"))
    ).status_code == 422
    await drain()
    ref = case["ref"]
    view = (await client.get("grievances/" + ref)).json()
    assert view["state"] == "HUMAN_REVIEW"
    assert not any(a["kind"] == "work_order" for a in view["actions"])
    assert (
        await client.post(
            "grievances/" + ref + "/confirm-resolution", json=intent(view["version"])
        )
    ).status_code == 409
    assert (await client.get("public/timeline/" + ref)).status_code == 404
    await login(client, "officer")
    assert (await client.get("officer/" + ref + "/passport")).status_code == 403
    await login(client, "reviewer")
    response = await client.get("officer/" + ref + "/passport")
    assert response.status_code == 200
    assert "9876543210" not in response.text and "Threat" not in response.text
    assert any(
        r["actor"] == "AI_SYSTEM" and r["run"] and not r["branches"]
        for r in response.json()
    )


async def test_private_trace_exports_checks_and_distinct_deliveries(
    client, monkeypatch
):
    import httpx

    from services.api.app import telemetry
    from services.api.app.graph import export, run_graph

    row = await create(client, "water", "Central", "No water. Call 9876543210")
    state = await run_graph(row["ref"], 1)
    monkeypatch.setenv("LANGFUSE_BASE_URL", "http://127.0.0.1:3090")
    monkeypatch.setenv("LANGFUSE_PUBLIC_KEY", "test")
    monkeypatch.setenv("LANGFUSE_SECRET_KEY", "test")
    monkeypatch.setenv("LANGFUSE_OTLP", "0")
    batches = []

    async def capture(self, url, *, auth, json):
        batches.append(json["batch"])
        return httpx.Response(200, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx.AsyncClient, "post", capture)
    await export(state)
    for name in ["department_webhook", "notification"]:
        await telemetry.export_action(
            trace=row["trace"],
            ref=row["ref"],
            name=name,
            event="assigned",
            outcome="sent",
            provider="local",
        )
    assert "9876543210" not in str(batches)
    assert batches[1][0]["body"]["id"] != batches[2][0]["body"]["id"]
    assert batches[0][1]["body"]["output"]["masked_count"] == 1

    async def capture_otlp(host, pub, sec, body):
        spans = body["resourceSpans"][0]["scopeSpans"][0]["spans"]
        assert {"pii_check", "policy"} <= {s["name"] for s in spans}
        assert "9876543210" not in str(body)
        return True

    monkeypatch.setenv("LANGFUSE_OTLP", "1")
    monkeypatch.setattr(telemetry, "send_otlp", capture_otlp)
    assert await export(state)
