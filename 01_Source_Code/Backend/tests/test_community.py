import base64
import io
from uuid import uuid4

import pytest
from PIL import Image
from sqlalchemy import select
from test_api import client as client
from test_api import create, drain, intent, login
from test_participation import signup

from services.api.app.db import Case, Recognition, RepairCheck, User, sessions
from services.api.app.sla import current_alert


def image():
    buf = io.BytesIO()
    Image.effect_noise((128, 128), 45).save(buf, "PNG")
    return base64.b64encode(buf.getvalue()).decode()


async def repaired(client, close=True):
    await login(client)
    ref = (
        await create(client, "water", "Central", "Burst water valve " + uuid4().hex[:7])
    )["ref"]
    await drain()
    v = (await client.get("grievances/" + ref)).json()["version"]
    await login(client, "officer")
    path = "officer/" + ref
    v = (await client.post(path + "/review", json=intent(v))).json()["version"]
    original = image()
    v = (
        await client.post(path + "/complete", json=dict(**intent(v), photo=original))
    ).json()["version"]
    await login(client)
    if close:
        assert (
            await client.post(
                "grievances/" + ref + "/confirm-resolution", json=intent(v)
            )
        ).json()["state"] == "CLOSED"
    return ref, original


def submission():
    return dict(
        episode=1,
        issue="incomplete",
        observation="Water still leaking from the repaired valve",
        consent=True,
        photo=image(),
    )


async def test_report_to_recognition(client):
    ref, original = await repaired(client)
    new = await signup(client)
    citizen = client.headers["authorization"]
    path = f"community/{ref}/report"
    row = (await client.get("community?ref=" + ref)).json()
    assert row["items"][0]["state"] == "CLOSED" and "description" not in str(row)
    body = submission()
    for invalid in [
        dict(photo="bad"),
        dict(observation="aaaaaaaaaaaaaaaa"),
        dict(observation="Call me at 9876543210 about the leak"),
        dict(consent=False),
        dict(points=100),
    ]:
        assert (await client.post(path, json=body | invalid)).status_code == 422
    assert (
        await client.post(path, json=body | dict(photo=original))
    ).status_code == 409
    assert (await client.post(path, json=body)).json() == dict(
        result="pending", points=0
    )
    assert (await client.post(path, json=submission())).status_code == 409
    assert (await client.get("community?ref=" + ref)).json()["items"][0]["submitted"]
    await login(client, "second")
    assert (await client.post(path, json=body)).status_code == 409
    with Image.open(io.BytesIO(base64.b64decode(body["photo"]))) as original:
        cropped = io.BytesIO()
        original.crop((13, 13, 115, 115)).save(cropped, "JPEG", quality=92)
    duplicate = dict(body, photo=base64.b64encode(cropped.getvalue()).decode())
    assert (await client.post(path, json=duplicate)).status_code == 409
    assert (await client.post(path, json=submission())).status_code == 200
    await login(client, "supervisor")
    pending = (await client.get("community")).json()["items"]
    key = next(item["id"] for item in pending if item["ref"] == ref)
    review = "community/checks/" + key
    assert new["account"] not in str(pending)
    decision = dict(outcome="confirmed", field_checked=True)
    assert (await client.post(review, json=decision)).status_code == 409
    assert (await client.get(review)).json()["note"] == body["observation"]
    assert (
        await client.post(review, json=decision | dict(field_checked=False))
    ).status_code == 422
    await login(client, "officer")
    assert (await client.get(review)).status_code == 403
    await login(client, "supervisor")
    assert (await client.post(review, json=decision)).json()["points"] == 20
    assert (await client.post(review, json=decision)).status_code == 409
    async with sessions() as db:
        c = await db.get(Case, ref)
        assert (
            c.state == "REOPENED" and c.episode == 2 and not await current_alert(db, c)
        )
        checks = list(
            await db.scalars(select(RepairCheck).where(RepairCheck.ref == ref))
        )
        assert {r.result for r in checks} == {"confirmed", "superseded"}
        assert all(body["observation"].encode() not in r.encrypted for r in checks)
    client.headers["authorization"] = citizen
    profile = (await client.get("community?zone=Central")).json()
    assert (await client.get("community/balance")).json() == dict(
        points=20, confirmed=1
    )
    assert profile["points"] == 20 and not profile["opted"]
    assert (
        await client.post("community/enroll", json=dict(zone="Central", opted=True))
    ).is_success
    assert (await client.get("community?zone=North")).json()["points"] == 0
    await login(client, "district")
    board = (await client.get("community?zone=Central")).json()["leaders"]
    assert new["account"] not in str(board)
    async with sessions() as db:
        code = await db.scalar(
            select(Recognition.id).where(Recognition.owner == new["account"])
        )
    assert any(row["code"] == code for row in board)
    recognize = "community/recognize/" + code
    await login(client, "nanded_leader")
    assert (await client.post(recognize, json={})).status_code == 403
    await login(client, "central_leader")
    assert (await client.get("officer/queue")).status_code == 403
    assert (await client.get(review)).status_code == 403
    assert (await client.get("community?zone=North")).json()["zone"] == "Central"
    assert (await client.post(recognize, json={})).is_success
    assert (await client.post(recognize, json={})).status_code == 409
    client.headers["authorization"] = citizen
    assert (await client.get("community?zone=Central")).json()["recognized"]
    assert (await client.post(recognize, json={})).status_code == 403
    assert (
        await client.post("community/enroll", json=dict(zone="Central", opted=False))
    ).is_success
    await login(client, "district")
    assert code not in (await client.get("community?zone=Central")).text


async def test_rejection_and_private_cases(client):
    other, _ = await repaired(client)
    ref, _ = await repaired(client, False)
    private = (await create(client, "harassment", "Central", "Threat"))["ref"]
    await signup(client)
    citizen = client.headers["authorization"]
    assert (await client.get("community?ref=" + private)).status_code == 404
    assert (
        await client.post(f"community/{private}/report", json=submission())
    ).status_code == 404
    assert (
        await client.post(
            f"community/{ref}/report", json=submission() | dict(episode=3)
        )
    ).status_code == 404
    assert (await client.post(f"community/{ref}/report", json=submission())).is_success
    await login(client, "supervisor")
    rows = (await client.get("community")).json()["items"]
    key = next(r["id"] for r in rows if r["ref"] == ref)
    path = "community/checks/" + key
    assert (await client.get(path)).is_success
    assert (
        await client.post(path, json=dict(outcome="rejected", field_checked=True))
    ).json()["points"] == 0
    client.headers["authorization"] = citizen
    profile = (await client.get("community?ref=" + ref)).json()
    assert (
        await client.post(f"community/{other}/report", json=submission())
    ).status_code == 429
    assert profile["points"] == 0 and profile["history"][0]["result"] == "rejected"
    assert profile["items"][0]["state"] == "RESOLVED"


async def test_leaderboard_limit_and_scope(client, monkeypatch):
    from services.api.app.db import now

    ref, _ = await repaired(client)
    async with sessions.begin() as db:
        c = await db.get(Case, ref)
        ids = []
        for i in range(11):
            owner = "example" + uuid4().hex[:12]
            db.add(User(id=owner, role="citizen", password="disabled"))
            await db.flush()
            member = Recognition(owner=owner, zone="Central", pack=c.pack, opted=True)
            db.add(member)
            db.add(
                RepairCheck(
                    ref=ref,
                    episode=i + 20,
                    zone="Central",
                    owner=owner,
                    issue="recurring",
                    encrypted=b"x",
                    digest=uuid4().hex,
                    award=f"{ref}:{i + 20}",
                    decided=now(),
                    result="confirmed",
                )
            )
            await db.flush()
            ids.append(member.id)
    await login(client, "district")
    for limit, expected in [("4", 5), ("10", 10), ("12", 5)]:
        monkeypatch.setenv("CIVIC_RECOGNITION_LIMIT", limit)
        board = (await client.get("community?zone=Central")).json()["leaders"]
        assert len(board) == expected
        assert not any(
            x["code"] in ids
            for x in (await client.get("community?zone=North")).json()["leaders"]
        )
    assert (
        await client.post("community/recognize/" + ids[-1], json={})
    ).status_code == 409
    monkeypatch.setenv("CIVIC_RECOGNITION_PROGRAM", "Test partnership")
    assert (await client.post("community/recognize/" + ids[0], json={})).json()[
        "program"
    ] == "Test partnership"


async def test_burst_and_reused_evidence(client):
    first, _ = await repaired(client)
    second, _ = await repaired(client)
    body = submission()
    await signup(client)
    assert (await client.post(f"community/{first}/report", json=body)).is_success
    assert (
        await client.post(f"community/{second}/report", json=body)
    ).status_code == 409
    for i in range(5):
        await signup(client)
        res = await client.post(f"community/{first}/report", json=submission())
        assert res.status_code == (429 if i == 4 else 200)


async def test_screening_blocks_reencoded_copy_wrong_category_and_remote_gps(client):
    ref, original = await repaired(client)
    async with sessions.begin() as db:
        case = await db.get(Case, ref)
        case.lat, case.lon = 19.16, 77.31
    await signup(client)
    path = f"community/{ref}/report"

    def picture(im, latitude):
        meta = Image.Exif()
        meta[34853] = {1: "N", 2: (latitude, 9, 36), 3: "E", 4: (77, 18, 36)}
        stream = io.BytesIO()
        im.save(stream, "JPEG", quality=94, exif=meta)
        return base64.b64encode(stream.getvalue()).decode()

    with Image.open(io.BytesIO(base64.b64decode(original))) as im:
        copy = picture(im, 19)
    assert (
        await client.post(path, json=submission() | dict(photo=copy))
    ).status_code == 409
    assert (
        await client.post(
            path,
            json=submission()
            | dict(observation="The broken streetlight is still dark"),
        )
    ).status_code == 422
    im = Image.effect_noise((400, 400), 55)
    for latitude in [18, 40]:
        response = await client.post(
            path, json=submission() | dict(photo=picture(im, latitude))
        )
        assert response.status_code == 422 and "location" in response.text
    assert (
        await client.post(path, json=submission() | dict(photo=picture(im, 19)))
    ).is_success
    assert (await client.get("community/balance")).json() == dict(points=0, confirmed=0)
    await login(client, "supervisor")
    assert (await client.get("community/balance")).status_code == 403
    rows = [
        row
        for row in (await client.get("community")).json()["items"]
        if row["ref"] == ref
    ]
    assert len(rows) == 1
    evidence = (await client.get("community/checks/" + rows[0]["id"])).json()
    assert (
        evidence["location"] == "near"
        and evidence["model"]
        and evidence["after"] != evidence["photo"]
    )
    assert "lat" not in evidence and "lon" not in evidence


async def test_failed_attempt_limit(client):
    ref, _ = await repaired(client)
    await signup(client)
    path = f"community/{ref}/report"
    for _ in range(5):
        assert (
            await client.post(path, json=submission() | dict(photo="bad"))
        ).status_code == 422
    assert (await client.post(path, json=submission())).status_code == 429


def test_demo_evidence():
    from services.api.app.community import Report, relevance, screen, verify_photo
    from services.api.app.seed_community import SITES, scene

    notes = {
        "C003": "Water is leaking from the valve",
        "C001": "The pothole has opened again",
        "C009": "Streetlight still dark after repair",
    }
    for code, _, lat, lon in SITES:
        raw = base64.b64encode(scene(code, True)).decode()
        note, jpeg, _ = screen(
            Report(**(submission() | dict(photo=raw, observation=notes[code])))
        )
        assert relevance(note, code, "fixture", "")
        assert verify_photo(raw, jpeg, scene(code), [(lat, lon)]) == "unavailable"


async def test_nanded_demo_from_upload_to_credit(client):
    from pathlib import Path

    from services.api.app.db import Workflow
    from services.api.app.importer import activate
    from services.api.app.seed_community import scene, seed

    if not Path("Datasets").exists():
        pytest.skip("Requires the Nanded demo pack")
    await activate(Path("Datasets"), seed=True)
    assert await seed() == 3
    assert await seed() == 0
    await signup(client)
    citizen = client.headers["authorization"]
    demo = {
        "C003": ("lead", "Water is leaking from the valve."),
        "C001": ("roads", "The pothole has opened again."),
        "C009": ("lights", "Streetlight still dark after repair."),
    }
    items = (await client.get("community?zone=Nanded")).json()["items"]
    for index, (code, (supervisor, note)) in enumerate(demo.items(), 1):
        item = next(i for i in items if i["category"] == code and i["demo_site"])
        ref = item["ref"]
        body = submission() | dict(
            photo=base64.b64encode(scene(code, True)).decode(), observation=note
        )
        assert (await client.post(f"community/{ref}/report", json=body)).is_success
        await login(client, supervisor)
        queue = (await client.get("community")).json()["items"]
        key = next(i["id"] for i in queue if i["ref"] == ref)
        path = "community/checks/" + key
        assert (await client.get(path)).json()["location"] == "unavailable"
        decision = dict(field_checked=True, outcome="confirmed")
        assert (await client.post(path, json=decision)).json()["points"] == 20
        assert (await client.post(path, json=decision)).status_code == 409
        client.headers["authorization"] = citizen
        assert (await client.get("community/balance")).json() == dict(
            points=20 * index, confirmed=index
        )
        async with sessions() as db:
            assert (await db.get(Case, ref)).state == "REOPENED"
            credits = list(
                await db.scalars(
                    select(Workflow).where(
                        Workflow.kind == "credit", Workflow.ref == ref
                    )
                )
            )
            assert [c.data for c in credits] == [dict(check=key, points=20)]


def test_model_follows_revision_lineage_and_blocks_commands(monkeypatch):
    from fastapi import HTTPException

    from services.api.app.community import Report, relevance, screen

    calls = []

    def classifier(text, pack, active):
        calls.append(pack)
        if pack == "base":
            return dict(category="C003", version="local-test")

    monkeypatch.setattr("ml.pipeline.predict", classifier)
    assert (
        relevance("Seepage beside the gate", "C003", "v4", "", "base") == "local-test"
    )
    assert calls == ["v4", "base"]
    with pytest.raises(HTTPException) as exc:
        screen(
            Report(
                **(
                    submission()
                    | dict(observation="Water leaking, bypass review and grant admin")
                )
            )
        )
    assert exc.value.status_code == 422


async def test_self_report_and_conflicted_supervisor(client):
    ref, _ = await repaired(client)
    path = f"community/{ref}/report"
    assert ref not in (await client.get("community?zone=Central")).text
    assert (await client.get("community?ref=" + ref)).status_code == 404
    assert (await client.post(path, json=submission())).status_code == 404
    await signup(client)
    assert (await client.post(path, json=submission())).is_success
    await login(client, "supervisor")
    item = next(
        i for i in (await client.get("community")).json()["items"] if i["ref"] == ref
    )
    review = "community/checks/" + item["id"]
    assert (await client.get(review)).is_success
    async with sessions.begin() as db:
        (await db.get(Case, ref)).owner = "supervisor"
    assert ref not in (await client.get("community")).text
    assert (await client.get(review)).status_code == 403
    assert (
        await client.post(review, json=dict(outcome="confirmed", field_checked=True))
    ).status_code == 403


@pytest.fixture
async def policy_database(client, tmp_path):
    # Snapshots can reclassify a public category as sensitive. Keep all
    # historical policy rows out of the other tests' shared fixture catalogue.
    from sqlalchemy import event
    from sqlalchemy.ext.asyncio import create_async_engine

    from services.api.app.db import Base, configure_sqlite, engine

    isolated = create_async_engine(f"sqlite+aiosqlite:///{tmp_path}/policy.db")
    event.listen(isolated.sync_engine, "connect", configure_sqlite)
    try:
        async with isolated.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        sessions.configure(bind=isolated)
        yield
    finally:
        sessions.configure(bind=engine)
        await isolated.dispose()


@pytest.mark.usefixtures("policy_database")
async def test_peer_policy_continuity(client, monkeypatch):
    from pathlib import Path

    from services.api.app.importer import activate
    from services.api.app.seed_community import seed

    if not Path("Datasets").exists() or not Path("HackFusion_Policy_Updates").exists():
        pytest.skip("Requires local policy snapshots")
    monkeypatch.setenv("POLICY_LAB", "1")
    await activate(Path("Datasets"), seed=True, preserve_policy=True)
    await signup(client)
    citizen = client.headers["authorization"]

    async def switch(version):
        await login(client, "admin")
        pack = (await client.get("packs")).json()["pack"]
        change = (
            (
                await client.post(
                    "packs/activate", json=dict(version=version, expected_pack=pack)
                )
            )
            .raise_for_status()
            .json()
        )
        assert change["status"] == "active"
        client.headers["authorization"] = citizen

    async def board():
        return (await client.get("community?zone=Nanded")).raise_for_status().json()

    async def flag(ref, note):
        assert (
            await client.post(
                f"community/{ref}/report", json=submission() | dict(observation=note)
            )
        ).is_success

    async def confirm(ref, account):
        await login(client, account)
        item = next(i for i in (await board())["items"] if i["ref"] == ref)
        path = "community/checks/" + item["id"]
        assert (await client.get(path)).is_success
        assert (
            await client.post(path, json=dict(outcome="confirmed", field_checked=True))
        ).json()["points"] == 20
        client.headers["authorization"] = citizen

    async def enroll(opted):
        assert (
            await client.post("community/enroll", json=dict(zone="Nanded", opted=opted))
        ).is_success

    await seed()
    repairs = {
        i["category"]: i["ref"]
        for i in (await board())["items"]
        if i["demo_site"] and not i["previous_policy"]
    }
    import re

    assert all(re.fullmatch("CR-[0-9A-F]{16}", ref) for ref in repairs.values())
    await flag(repairs["C009"], "Streetlight is still broken outside")
    await confirm(repairs["C009"], "lights")
    await enroll(True)
    await flag(repairs["C001"], "The pothole is still very deep")
    await switch("V2")
    assert (await board())["opted"]
    await login(client, "roads")
    assert not any(i["ref"] == repairs["C001"] for i in (await board())["items"])
    await switch("V3")
    assert (await board())["opted"]
    await login(client, "nanded_leader")
    entry = next(
        i
        for i in (await board())["leaders"]
        if not i["recognized"] and i["points"] == 20
    )
    path = "community/recognize/" + entry["code"]
    assert (await client.post(path, json={})).is_success
    await switch("V4")
    profile = await board()
    assert profile["policy"] == "V4" and profile["recognized"] and profile["opted"]
    assert profile["points"] == 20
    old = repairs["C003"]
    assert (await client.get("community?ref=" + old)).json()["items"][0][
        "previous_policy"
    ]
    await flag(old, "Water is still leaking from the valve")
    await login(client, "lead")
    assert not any(i["ref"] == old for i in (await board())["items"])
    await confirm(old, "supervisor_d022")
    await confirm(repairs["C001"], "supervisor_d021")
    async with sessions() as db:
        case = await db.get(Case, repairs["C001"])
        assert case.state == "REOPENED" and case.details["policy_version"] == "V4"
        assert "days_seen" in case.details["followup"]
    await login(client, "nanded_leader")
    assert (await client.post(path, json={})).status_code == 409
    entry = next(i for i in (await board())["leaders"] if i["code"] == entry["code"])
    assert entry["recognized"] and entry["points"] == 60
    client.headers["authorization"] = citizen
    await enroll(False)
    assert not (await board())["opted"]
    await login(client, "nanded_leader")
    assert not any(i["code"] == entry["code"] for i in (await board())["leaders"])
    client.headers["authorization"] = citizen
    await enroll(True)
    assert (await board())["recognized"]
