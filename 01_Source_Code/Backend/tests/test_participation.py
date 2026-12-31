import base64
import hashlib
import io
from datetime import timedelta
from uuid import uuid4

from PIL import Image
from sqlalchemy import select
from test_api import client as client
from test_api import create, draft, drain, intent, login

from services.api.app.actions import scan
from services.api.app.db import Case, Completion, Event, now, sessions
from services.api.app.regions import radar


async def signup(cl):
    body = dict(account="resident" + uuid4().hex[:10], password="my sample password")
    r = await cl.post("signup", json=body)
    assert r.status_code == 201
    assert r.json()["role"] == "citizen"
    cl.headers["authorization"] = "Bearer " + r.json()["token"]
    return body


async def test_registration(client):
    body = await signup(client)
    assert (await client.post("signup", json=body)).status_code == 409
    assert (
        await client.post("signup", json=dict(**body, role="supervisor"))
    ).status_code == 422
    assert (
        await client.post("signup", json=body | dict(password="tiny"))
    ).status_code == 422
    assert (await client.post("auth", json=body)).status_code == 200
    assert (await client.get("officer/queue")).status_code == 403
    assert (await client.get("grievances")).json() == []


async def test_smart(client):
    await signup(client)
    for src, txt in [
        ("voice", "मध्य पाणी तातडी"),
        ("photo", "Water leak in Central 9876543210"),
    ]:
        h = (await client.post("intake/sessions")).json()["chat"]
        r = await client.post(
            "intake/sessions/" + h + "/messages",
            json=dict(text=txt, smart=src, version=0),
        )
        d = r.json()["draft"]
        assert d["category"] == "water" and d["zone"] == "Central"
        assert d["affected"] == 1 and "9876543210" not in d["description"]
        assert d["urgency"] == ("high" if src == "voice" else "normal")
    assert (await client.get("grievances")).json() == []


async def test_smart_followup_merges_draft(client):
    await signup(client)
    h = (await client.post("intake/sessions")).json()["chat"]
    path = "intake/sessions/" + h + "/messages"
    first = await client.post(
        path, json=dict(text="Water leak in Central near market", version=0)
    )
    assert first.status_code == 200, first.text
    v = first.json()["version"]
    assert first.json()["draft"]["category"] == "water"
    assert first.json()["draft"]["zone"] == "Central"
    second = await client.post(
        path,
        json=dict(
            text="50 people affected urgent near school",
            smart="voice",
            version=v,
        ),
    )
    assert second.status_code == 200, second.text
    d = second.json()["draft"]
    assert d["category"] == "water" and d["zone"] == "Central"
    assert "Water leak in Central near market" in d["description"]
    assert "50 people affected urgent near school" in d["description"]
    assert d["affected"] == 50 and d["urgency"] == "high"


async def test_completion_photo_reuse_is_global(client):
    refs = []
    for desc in ["Burst valve near north gate", "Leaking main by east school"]:
        refs.append((await create(client, "water", "Central", desc))["ref"])
    await drain()
    await login(client, "officer")
    versions = []
    for ref in refs:
        row = next(
            r for r in (await client.get("officer/queue")).json() if r["ref"] == ref
        )
        reviewed = await client.post(
            "officer/" + ref + "/review", json=intent(row["version"])
        )
        assert reviewed.status_code == 200, reviewed.text
        versions.append((ref, reviewed.json()["version"]))
    shared = photo("orange")
    first_ref, first_v = versions[0]
    second_ref, second_v = versions[1]
    assert (
        await client.post(
            "officer/" + first_ref + "/complete",
            json=dict(**intent(first_v), photo=shared),
        )
    ).status_code == 200
    reused = await client.post(
        "officer/" + second_ref + "/complete",
        json=dict(**intent(second_v), photo=shared),
    )
    assert reused.status_code == 422
    assert "already used" in reused.text


async def test_join_and_follow(client):
    desc = "cracked aqueduct opposite greenfield cinema"
    a = await create(client, "water", "Central", desc)
    ref = a["ref"]
    for n in (1, 2, 3):
        await signup(client)
        path = await draft(client, "water", "Central", desc)
        m = (await client.get(path + "matches")).json()
        assert m["ref"] == ref and m["count"] == (None if n < 3 else 3)
        op = dict(**intent(), ref=ref)
        for _ in range(2):
            assert (await client.post(path + "join", json=op)).status_code == 200
        assert (await client.post(path + "confirm", json=intent())).status_code == 409
        assert (await client.get("grievances/" + ref)).status_code == 404
        assert (await client.get("grievances/" + ref + "/proof")).status_code == 404
        assert (await client.get("following")).json()[0]["ref"] == ref
        assert (await client.get("grievances")).json() == []
    await drain()
    assert (await client.get("following")).json()[0]["state"] == "ASSIGNED"
    await login(client, "officer")
    row = next(r for r in (await client.get("officer/queue")).json() if r["ref"] == ref)
    assert row["supporters"] == 4 and row["priority"] >= 0.15 and row["incident"]


async def test_non_matches(client):
    a = await create(client, "harassment")
    assert (await client.get("public/timeline/" + a["ref"])).status_code == 404
    desc = "orchard hydrant ruptured last evening"
    b = await create(client, "water", "Central", desc)
    await signup(client)
    for code, zone in (("water", "North"), ("harassment", "Central")):
        path = await draft(client, code, zone, desc)
        assert (await client.get(path + "matches")).json() is None
        assert (
            await client.post(path + "join", json=dict(**intent(), ref=b["ref"]))
        ).status_code == 409
    async with sessions.begin() as db:
        c = await db.get(Case, b["ref"])
        c.created = now() - timedelta(hours=49)
    path = await draft(client, "water", "Central", desc)
    assert (await client.get(path + "matches")).json() is None


def photo(color):
    buf = io.BytesIO()
    Image.new("RGB", (32, 32), color).save(buf, "PNG")
    return base64.b64encode(buf.getvalue()).decode()


async def test_before_after_and_timeline(client):
    path = await draft(
        client, "water", "Central", "station pumping works outage 9876543210"
    )
    before = photo("red")
    raw = base64.b64decode(before)
    res = await client.put(
        path + "evidence",
        json=dict(
            mime="image/png",
            consent=True,
            digest=hashlib.sha256(raw).hexdigest(),
            offset=0,
            data=before,
            size=len(raw),
        ),
    )
    assert res.status_code == 200
    ref = (await client.post(path + "confirm", json=intent())).json()["ref"]
    case = "grievances/" + ref
    staff = "officer/" + ref
    await drain()
    version = (await client.get(case)).json()["version"]
    await login(client, "officer")
    for attempt in (1, 2):
        r = await client.post(staff + "/review", json=intent(version))
        assert r.status_code == 200
        v = r.json()["version"]
        target = (now() + timedelta(hours=2)).isoformat()
        eta = await client.post(staff + "/eta", json=dict(**intent(v), target=target))
        assert eta.status_code == 200
        v = eta.json()["version"]
        for invalid in (before, "!!"):
            assert (
                await client.post(
                    staff + "/complete", json=dict(**intent(v), photo=invalid)
                )
            ).status_code == 422
        r = await client.post(
            staff + "/complete",
            json=dict(**intent(v), photo=photo("green" if attempt == 1 else "blue")),
        )
        assert r.json()["state"] == "RESOLVED"
        version = r.json()["version"]
        await login(client, "second")
        assert (
            await client.post(case + "/confirm-resolution", json=intent(version))
        ).status_code == 404
        await login(client)
        proof = (await client.get(case + "/proof")).json()
        assert proof["before"] and proof["after"] and proof["before"] != proof["after"]
        async with sessions() as db:
            item = await db.scalar(
                select(Completion).where(
                    Completion.ref == ref, Completion.episode == attempt
                )
            )
            assert item.encrypted != base64.b64decode(proof["after"])
        result = (
            await client.post(
                case + ("/dispute" if attempt == 1 else "/confirm-resolution"),
                json=intent(version),
            )
        ).json()
        assert result["state"] == ("REOPENED" if attempt == 1 else "CLOSED")
        version = result["version"]
        await login(client, "officer")
    client.headers.pop("authorization")
    timeline = (await client.get("public/timeline/" + ref)).json()
    assert {
        "Evidence received for review",
        "Photo submitted for review",
        "Reporter disputed completion",
        "Submitted",
        "Assigned",
        "Work order",
        "SLA target",
        "Reopened",
        "Citizen confirmed",
    } <= {s["stage"] for s in timeline}
    assert "9876543210" not in str(timeline) and all(
        set(s) == {"role", "department", "stage", "audit", "target", "at"}
        for s in timeline
    )
    assert any(
        s["role"] == "officer" and s["stage"] == "Estimated completion" and s["target"]
        for s in timeline
    )


async def test_missing_proof_reopens_and_alerts(client):
    a = await create(client)
    async with sessions.begin() as db:
        c = await db.get(Case, a["ref"])
        c.state = "RESOLVED"
    await scan()
    async with sessions() as db:
        c = await db.get(Case, a["ref"])
        assert c.state == "REOPENED"
        assert await db.scalar(
            select(Event.seq).where(
                Event.owner == "supervisor",
                Event.kind == "closure_alert",
                Event.trace == c.trace,
            )
        )
    await login(client, "officer")
    path = "officer/" + a["ref"]
    review = (await client.post(path + "/review", json=intent(c.version))).json()
    body = dict(**intent(review["version"]), photo="")
    reopened = (await client.post(path + "/complete", json=body)).json()
    assert (
        reopened["state"] == "REOPENED" and reopened["deadline"] == review["deadline"]
    )
    assert (await client.post(path + "/complete", json=body)).json() == reopened


def test_radar():
    at = now()
    g = dict(department="utilities", count=2, arrivals=[at] * 2, deadlines=[at] * 2)
    groups = dict(water=g)
    assert (
        radar(groups, at) is None
        and radar(groups, at, "utilities")["level"] == "overdue"
    )
    g.update(count=3, arrivals=[at] * 3, deadlines=[at + timedelta(hours=2)] * 3)
    first = radar(groups, at)
    assert first["level"] == "high" and first["trend"] == "rising"
    g.update(arrivals=[at - timedelta(hours=25)] * 3)
    assert radar(groups, at)["score"] < first["score"]


async def test_join_and_submit_cannot_consume_same_draft(client):
    import asyncio

    desc = "underground leak by community auditorium"
    a = await create(client, "water", "Central", desc)
    await signup(client)
    path = await draft(client, "water", "Central", desc)
    results = await asyncio.gather(
        client.post(path + "join", json=dict(**intent(), ref=a["ref"])),
        client.post(path + "confirm", json=intent()),
    )
    assert sorted(r.status_code for r in results) == [200, 409]
    assert (
        len((await client.get("following")).json())
        + len((await client.get("grievances")).json())
        == 1
    )


async def test_smart_ambiguity_and_local_model(client, monkeypatch):
    from services.api.app import chat

    monkeypatch.setenv("MODEL_VERSION", "test")
    monkeypatch.setattr(
        chat,
        "predict",
        lambda *_: dict(version="test", confidence=0.96, category="water"),
    )
    h = (await client.post("intake/sessions")).json()["chat"]
    path = "intake/sessions/" + h + "/"
    r = await client.post(
        path + "messages",
        json=dict(
            version=0, smart="photo", text="Pressure loss across North and Central"
        ),
    )
    d = r.json()["draft"]
    assert d["category"] == "water" and d["missing"] == ["zone"]
    assert (await client.post(path + "confirm", json=intent())).status_code == 409


async def test_completion_geotag_privacy_and_retry(client):
    path = await draft(client, "water", "Central", "pipeline near station")
    ref = (await client.post(path + "confirm", json=intent())).json()["ref"]
    await drain()
    async with sessions.begin() as db:
        case = await db.get(Case, ref)
        case.lat, case.lon = 19.16, 77.31
        version = case.version
    await login(client, "officer")
    url = "officer/" + ref
    version = (await client.post(url + "/review", json=intent(version))).json()[
        "version"
    ]
    eta = dict(**intent(version), target=(now() + timedelta(hours=2)).isoformat())
    saved = await client.post(url + "/eta", json=eta)
    assert saved.status_code == 200
    assert (await client.post(url + "/eta", json=eta)).json() == saved.json()
    buf = io.BytesIO()
    exif = Image.Exif()
    exif[270] = "private GPS"
    Image.new("RGB", (32, 32), "red").save(buf, "JPEG", exif=exif)
    payload = dict(
        **intent(saved.json()["version"]),
        photo=base64.b64encode(buf.getvalue()).decode(),
        lat=19.17,
        lon=77.31,
        location_source="gps",
        accuracy_m=12,
        captured_at=now().isoformat(),
    )
    for bad in [
        dict(lat=None),
        dict(lon=10),
        dict(captured_at="2025-01-01T12:00:00"),
        dict(captured_at=(now() + timedelta(days=1)).isoformat()),
    ]:
        assert (
            await client.post(url + "/complete", json=payload | bad)
        ).status_code == 422
    done = await client.post(url + "/complete", json=payload)
    assert done.status_code == 200
    assert (await client.post(url + "/complete", json=payload)).json() == done.json()
    proof = "grievances/" + ref + "/proof"
    data = (await client.get(proof)).json()
    assert data["geotag"]["geotag_mismatch"]
    assert 1111 < data["geotag"]["distance_to_case_m"] < 1113
    assert not Image.open(io.BytesIO(base64.b64decode(data["after"]))).getexif()
    await login(client, "second")
    assert (await client.get(proof)).status_code == 404
    await login(client)
    assert (await client.get(proof)).json()["geotag"]["lat"] == 19.17
    assert "19.17" not in (await client.get("public/timeline/" + ref)).text

    await login(client, "officer")
    withdrawal = intent(done.json()["version"])
    reopened = await client.post(url + "/reopen", json=withdrawal)
    assert reopened.json()["state"] == "REOPENED"
    assert (
        await client.post(url + "/reopen", json=withdrawal)
    ).json() == reopened.json()
    assert (
        await client.post(url + "/reopen", json=intent(reopened.json()["version"]))
    ).status_code == 409
