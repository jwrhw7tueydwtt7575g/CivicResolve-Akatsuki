"""End-to-end coverage with local fixtures and no external providers."""

import base64
import hashlib
import io
from pathlib import Path
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from PIL import Image, PngImagePlugin
from sqlalchemy import func, select
from test_api import client as client
from test_api import create, draft, drain, intent, login
from test_community import policy_database as policy_database
from test_intake_upgrade import session

from services.api.app import deepfake, impact, news
from services.api.app.coordination import clarify_departments
from services.api.app.db import (
    Audit,
    Case,
    Event,
    HotspotReport,
    Upload,
    Workflow,
    now,
    sessions,
)
from services.api.app.importer import activate


@pytest.fixture
async def area(client, policy_database):
    if not Path("Datasets").exists():
        pytest.skip("Local policy snapshots required")
    await activate(Path("Datasets"), seed=True)
    await login(client)
    return client


async def test_impact_bounds_and_privacy(monkeypatch):
    d = dict(
        description="Market pothole blocking traffic",
        category="C001",
        zone="Nanded",
        affected=1000000,
        answers=dict(access_blocked=True, days_seen=99, time_band="night"),
    )
    value = impact.rules_score(d, 100, 100)
    assert value == impact.rules_score(d, 100, 100)
    assert all(0 <= x <= 100 for x in [value["score"], *value["dimensions"].values()])
    provider = AsyncMock(return_value=dict(value, source="deepseek"))
    monkeypatch.setattr(impact, "deepseek", provider)
    for extra in [
        dict(risk=True),
        dict(hidden=True),
        dict(sensitive=True),
        dict(restricted=True),
        dict(category="C017"),
    ]:
        assert (await impact.score_with_llm(d | extra))["source"] == "rules"
    provider.assert_not_called()
    assert (await impact.score_with_llm(d))["source"] == "deepseek"
    provider.return_value = {"score": 200}
    assert (await impact.score_with_llm(d))["source"] == "rules"
    provider.side_effect = TimeoutError
    assert (await impact.score_with_llm(d))["source"] == "rules"


async def test_preview_cache_and_submit(client, monkeypatch):
    path = await draft(client)
    provider = AsyncMock(return_value=None)
    monkeypatch.setattr(impact, "deepseek", provider)
    for _ in range(2):
        result = await client.post(path + "impact", json={"version": 1})
        assert result.status_code == 200
    provider.assert_awaited_once()
    assert (await client.post(path + "impact", json={"version": 2})).status_code == 409
    saved = (await client.post(path + "confirm", json=intent())).json()
    assert saved["impact"] == result.json()
    assert (await client.post(path + "impact", json={"version": 1})).status_code == 409
    assert (await create(client))["impact"]["source"] == "rules"
    provider.assert_awaited_once()


async def test_bulletins(area, monkeypatch):
    async with sessions.begin() as db:
        items = await news.seed_demo(db)
        assert 18 <= len(items) <= 22
        assert len({a.source_url for a in items}) == len(items)
        assert all(a.category or not a.zone for a in items)
        assert {a.id for a in items} == {a.id for a in await news.seed_demo(db)}
        assert not await news.retrieve(db, "Kinwat", None, "Kinwat zzzunknown news")
    for query, zone, lang in [
        ("news in Nanded", "Nanded", "en"),
        ("Nanded road news", "Nanded", "en"),
        ("नांडेड बातम्या", "Nanded", "mr"),
        ("भोकरातील ताज्या बातम्या", "Bhokar", "mr"),
        ("नांदेड समाचार", "Nanded", "hi"),
    ]:
        chat, result = await session(area, query, lang=lang)
        row = result["news"]
        assert row and row["zone"] == zone and 1 <= len(row["items"]) <= 5, query
        assert all(item["synthetic"] for item in row["items"])
        assert any(item["zone"] == zone for item in row["items"])
        assert {a["id"] for a in row["citations"]} <= {a["id"] for a in row["items"]}
        async with sessions() as db:
            assert await db.scalar(
                select(Event.seq).where(Event.chat == chat, Event.kind == "news_items")
            )
    monkeypatch.setenv("MODE", "production")
    async with sessions() as db:
        with pytest.raises(PermissionError):
            await news.seed_demo(db)


async def linked(client):
    path = await draft(client, "C001", "Nanded", "Dark pothole on a flooded road")
    data = dict(
        description="Dark pothole on a flooded road",
        category="C001",
        zone="Nanded",
        urgency="normal",
        affected=8,
        version=1,
    )
    for invalid in [
        dict(selected_services=["admin"]),
        dict(impact={}),
        dict(dept_clarification={}),
    ]:
        assert (
            await client.put(path + "draft", json=data | invalid)
        ).status_code == 422
    data.update(selected_services=["water", "water", "electric", "drainage"])
    result = (await client.put(path + "draft", json=data)).json()["draft"]
    assert result["selected_services"] == ["road", "water", "electric", "drainage"]
    assert result["dept_clarification"]["primary"] == "road"
    return (await client.post(path + "confirm", json=intent(2))).json()


async def test_teams_and_notifications(area):
    assert len(clarify_departments("C001", "dark flooded road")["candidates"]) == 4
    row = await linked(area)
    assert len(row["notified_depts"]) == 4 and not row["external_alert_queued"]
    await login(area, "admin")
    tasks = {
        t["name"]: t for t in (await area.get("work")).json() if t["ref"] == row["ref"]
    }
    assert all(
        t["basis"] == "user_confirmed" and t["notified_at"] for t in tasks.values()
    )
    assert tasks["road"]["status"] == "blocked"
    for team in ("water", "drainage"):
        for revision, action in enumerate(["start", "finish"]):
            res = await area.post(
                "work/" + tasks[team]["id"], json=dict(revision=revision, action=action)
            )
            assert res.status_code == 200
        road = next(
            t for t in (await area.get("work")).json() if t["id"] == tasks["road"]["id"]
        )
        assert road["status"] == ("blocked" if team == "water" else "ready")
    async with sessions() as db:
        events = list(
            await db.scalars(
                select(Event).where(
                    Event.trace == row["trace"],
                    Event.kind.in_(["task.ready", "case.alert"]),
                )
            )
        )
        assert {e.payload["dept"] for e in events} == set(row["notified_depts"])
        assert len({(e.owner, e.payload["dept"], e.kind) for e in events}) == len(
            events
        )
    await login(area)
    assert "notified_depts" not in await create(area, "C001", "Nanded", "Pothole")
    assert "notified_depts" not in await create(
        area, "C017", "Nanded", "Broken streetlight and pothole"
    )


async def test_offline_services(area):
    chat = (await area.get("catalog")).json()
    body = dict(
        **intent(),
        pack=chat["pack"],
        account="citizen",
        local=str(uuid4()),
        seq=1,
        created=now().isoformat(),
        kind="submit",
        draft=dict(
            version=1,
            category="C001",
            zone="Nanded",
            description="Dark pothole",
            urgency="normal",
            affected=4,
            selected_services=["electric"],
        ),
    )
    saved = (await area.post("sync/push", json=body)).json()
    assert len(saved["notified_depts"]) == 2
    assert (await area.post("sync/push", json=body)).json() == saved


def photo(marker=""):
    stream = io.BytesIO()
    info = PngImagePlugin.PngInfo()
    if marker:
        info.add_text("Software", marker)
    Image.new("RGB", (12, 12)).save(stream, "PNG", pnginfo=info)
    return stream.getvalue()


async def test_screening_and_upload(client, monkeypatch):
    monkeypatch.delenv("AI_IMAGE_MODEL_PATH", raising=False)
    plain = await deepfake.scan(photo())
    assert plain["verdict"] == "uncertain" and not plain["ai_generated"]
    for marker in [
        "ComfyUI",
        "DALL-E",
        "Midjourney",
        "Stable Diffusion",
        "Firefly",
        "Flux",
        "Imagen",
        "NovelAI",
        "C2PA synthetic",
    ]:
        assert (await deepfake.scan(photo(marker)))["ai_generated"]
    raw = photo("ComfyUI")
    encoded = base64.b64encode(raw).decode()
    path = await draft(client)
    async with sessions() as db:
        count = await db.scalar(select(func.count(Upload.id)))
    monkeypatch.setenv("AI_IMAGE_BLOCK", "1")
    assert (await client.post("media/scan", json=dict(photo=encoded))).json()["blocked"]
    payload = dict(
        size=len(raw),
        offset=0,
        mime="image/png",
        consent=True,
        digest=hashlib.sha256(raw).hexdigest(),
        data=encoded,
    )
    assert (await client.put(path + "evidence", json=payload)).status_code == 422
    async with sessions() as db:
        assert await db.scalar(select(func.count(Upload.id))) == count
    monkeypatch.setenv("AI_IMAGE_BLOCK", "0")
    assert (await client.post("media/scan", json=dict(photo=encoded))).json()["warning"]
    uploaded = (await client.put(path + "evidence", json=payload)).json()
    async with sessions() as db:
        entry = await db.get(Upload, uploaded["id"])
        assert entry.ai_check["ai_generated"] and not entry.analysis
    r = (
        await client.post(path + "confirm", json=intent(uploaded["draft"]["version"]))
    ).json()
    assert (
        r["state"] == "HUMAN_REVIEW" and not r["restricted"] and r["ai_review_required"]
    )


async def test_completion_scan(client, monkeypatch):
    ref = (await create(client))["ref"]
    await drain()
    version = (await client.get("grievances/" + ref)).json()["version"]
    await login(client, "officer")
    path = "officer/" + ref
    v = (await client.post(path + "/review", json=intent(version))).json()["version"]
    body = dict(**intent(v), photo=base64.b64encode(photo("Firefly")).decode())
    monkeypatch.setenv("AI_IMAGE_BLOCK", "1")
    assert (await client.post(path + "/complete", json=body)).status_code == 422
    monkeypatch.setenv("AI_IMAGE_BLOCK", "0")
    result = (await client.post(path + "/complete", json=body)).json()
    assert result["state"] == "HUMAN_REVIEW"
    assert (
        result["verification"]["verdict"] == "Suspicious"
        and result["verification"]["pending"]
    )
    async with sessions() as db:
        workflow = await db.scalar(
            select(Workflow).where(Workflow.ref == ref, Workflow.kind == "photo")
        )
        assert workflow.data["ai_check"]["ai_generated"]


async def test_dispatch(area):
    linked_row = await linked(area)
    secret = await create(area, "C017", "Nanded", "Pothole on a dark road")
    scope = dict(zone="Nanded", include_non_recurring=True)
    path = "hotspots/report/"
    assert (await area.post(path + "preview", json=scope)).status_code == 403
    await login(area, "admin")
    preview = (await area.post(path + "preview", json=scope)).json()
    assert preview["case_refs"] == [linked_row["ref"]] and secret["ref"] not in str(
        preview
    )
    assert len(preview["departments"]) == 4
    assert not preview["simulated"]
    manual = await area.post(
        path + "preview", json=dict(scope, summary="Inspect this road")
    )
    assert manual.json()["source"] == "manual"
    assert not (await area.get("hotspots/reports")).json()
    body = dict(
        **scope,
        summary=preview["summary"],
        preview_hash=preview["report_hash"],
        operation=str(uuid4()),
    )
    assert (
        await area.post(path + "send", json=body | {"summary": "Edited report"})
    ).status_code == 409
    sent = (await area.post(path + "send", json=body)).json()
    assert not sent["already_sent"] and sent["report_hash"] == preview["report_hash"]
    assert (await area.post(path + "send", json=body)).json()["already_sent"]
    assert (
        await area.post(path + "send", json=body | {"zone": "Kinwat"})
    ).status_code == 409
    async with sessions() as db:
        assert await db.scalar(select(func.count(HotspotReport.id))) == 1
        assert (
            await db.scalar(select(Audit.actor).where(Audit.trace == sent["report_id"]))
            == "admin"
        )
        events = list(
            await db.scalars(select(Event).where(Event.kind == "hotspot.report"))
        )
        assert events and len(events) == sum(
            d["recipient_count"] for d in sent["dispatch"]
        )
        assert {e.payload["report_hash"] for e in events} == {sent["report_hash"]}
        assert secret["ref"] not in str([e.payload for e in events])
        assert (await db.get(Case, secret["ref"])).restricted
    await login(area, "water")
    assert (
        await area.post(path + "preview", json=scope | dict(zone="Kinwat"))
    ).status_code == 403
    assert len((await area.get("hotspots/reports")).json()) == 1
    await login(area, "routing")
    assert not (await area.get("hotspots/reports")).json()
    assert (
        Upload.__table__.c.ai_check.nullable and "ref" not in HotspotReport.__table__.c
    )


async def test_camera_metadata_and_local_model(monkeypatch):
    monkeypatch.delenv("AI_IMAGE_MODEL_PATH", raising=False)
    buf = io.BytesIO()
    tags = Image.Exif()
    tags[271] = "Camera"
    tags[272] = "Demo"
    tags[33434] = 1
    Image.effect_noise((128, 128), 32).save(buf, "JPEG", exif=tags)
    assert (await deepfake.scan(buf.getvalue()))["verdict"] == "authentic_likely"
    monkeypatch.setenv("AI_IMAGE_MODEL_PATH", "local-only")
    for score in (0.77, 0.78):
        monkeypatch.setattr(deepfake, "_predict", lambda path, raw: score)
        result = await deepfake.scan(photo())
        assert result["source"] == "local_model" and result["ai_generated"] == (
            score >= 0.78
        )


async def test_aggregate_deepseek_provenance(area, monkeypatch):
    from services.api.app import hotspot_reports

    await linked(area)
    await login(area, "district")
    provider = AsyncMock(return_value={"summary": "Inspect public roads and drainage."})
    monkeypatch.setattr(hotspot_reports, "deepseek", provider)
    body = dict(zone="Nanded", include_non_recurring=True)
    preview = (await area.post("hotspots/report/preview", json=body)).json()
    assert preview["source"] == "deepseek"
    assert (
        "description" not in provider.await_args.args[1]
        and "case_refs" not in provider.await_args.args[1]
    )
    payload = dict(
        **body,
        operation=str(uuid4()),
        summary=preview["summary"],
        preview_hash=preview["report_hash"],
        provenance=preview["provenance"],
    )
    result = await area.post("hotspots/report/send", json=payload)
    assert result.json()["source"] == "deepseek"
    provider.assert_awaited_once()
    await login(area)
    await create(area, "C001", "Nanded", "Another pothole")
    await login(area, "district")
    payload["operation"] = str(uuid4())
    assert (await area.post("hotspots/report/send", json=payload)).status_code == 409


async def test_impact_changes_and_only_primary(area, monkeypatch):
    path = await draft(area, "C001", "Nanded", "Pothole and blocked drain")
    expected = impact.rules_score(dict(category="C001", description="Pothole"))
    provider = AsyncMock(return_value=dict(expected, source="deepseek"))
    monkeypatch.setattr(impact, "deepseek", provider)
    assert (await area.post(path + "impact", json={"version": 1})).json()[
        "source"
    ] == "deepseek"
    await login(area, "second")
    assert (await area.post(path + "impact", json={"version": 1})).status_code == 404
    await login(area)
    data = dict(
        category="C001",
        zone="Nanded",
        description="Pothole and blocked drain",
        affected=200,
        version=1,
        urgency="normal",
        selected_services=["road"],
    )
    edited = (await area.put(path + "draft", json=data)).json()
    assert "impact" not in edited["draft"]
    saved = (await area.post(path + "confirm", json=intent(2))).json()
    assert saved["impact"]["source"] == "rules" and "linked_services" not in saved
    provider.assert_awaited_once()


async def test_chunk_cleanup_hold_and_release(area, monkeypatch):
    path = await draft(area, "C001", "Nanded", "Dark pothole on a flooded road")
    (
        await area.put(
            path + "draft",
            json=dict(
                version=1,
                description="Dark pothole on a flooded road",
                category="C001",
                zone="Nanded",
                urgency="normal",
                affected=3,
                selected_services=["water", "electric"],
            ),
        )
    ).raise_for_status()
    chat = path.split("/")[2]

    async def chunks(raw, digest=None):
        body = dict(
            size=len(raw),
            mime="image/png",
            consent=True,
            digest=digest or hashlib.sha256(raw).hexdigest(),
        )
        for offset, data in ((0, raw[:20]), (20, raw[20:])):
            response = await area.put(
                path + "evidence",
                json=dict(body, offset=offset, data=base64.b64encode(data).decode()),
            )
            if not offset:
                assert response.is_success and response.json()["offset"] == 20
        return response

    monkeypatch.setenv("AI_IMAGE_BLOCK", "1")
    for i in range(5):
        assert (await chunks(photo(f"ComfyUI {i}"))).status_code == 422
    assert (await chunks(photo(), "0" * 64)).status_code == 422
    assert (await chunks(b"broken" * 20)).status_code == 422
    async with sessions() as db:
        assert not await db.scalar(select(Upload.id).where(Upload.chat == chat))

    monkeypatch.setenv("AI_IMAGE_BLOCK", "0")
    uploaded = (await chunks(photo("Firefly"))).raise_for_status().json()
    assert uploaded["draft"]["version"] == 3
    async with sessions() as db:
        events = list(
            await db.scalars(
                select(Event).where(Event.chat == chat, Event.kind == "draft")
            )
        )
        assert (
            len(
                [
                    e
                    for e in events
                    if e.payload["version"] == 3
                    and e.payload["draft"]["ai_review_required"]
                ]
            )
            == 1
        )
    case = (await area.post(path + "confirm", json=intent(3))).raise_for_status().json()
    ref = case["ref"]
    assert case["ai_review_required"] and not case.get("notified_depts")
    await login(area, "admin")

    async def included():
        preview = await area.post(
            "hotspots/report/preview",
            json=dict(zone="Nanded", include_non_recurring=True),
        )
        return ref in preview.raise_for_status().json()["case_refs"]

    assert not await included()
    assert not any(t["ref"] == ref for t in (await area.get("work")).json())
    reviewed = (
        (await area.post(f"officer/{ref}/review", json=intent(case["version"])))
        .raise_for_status()
        .json()
    )
    assert not reviewed["ai_review_required"] and reviewed["notified_depts"]
    assert await included()


async def test_community_screening(client, monkeypatch):
    from test_community import repaired, signup, submission

    ref, _ = await repaired(client)
    await signup(client)
    body = submission()
    result = await deepfake.scan(photo("Firefly"))
    scan = AsyncMock(return_value=result)
    monkeypatch.setattr(deepfake, "scan", scan)
    path = f"community/{ref}/report"
    monkeypatch.setenv("AI_IMAGE_BLOCK", "1")
    assert (await client.post(path, json=body)).status_code == 422
    scan.assert_awaited_once_with(base64.b64decode(body["photo"]))
    monkeypatch.setenv("AI_IMAGE_BLOCK", "0")
    assert (await client.post(path, json=body)).json()["result"] == "pending"
    await login(client, "supervisor")
    key = next(
        i["id"]
        for i in (await client.get("community")).json()["items"]
        if i["ref"] == ref
    )
    assert (await client.get("community/checks/" + key)).json()["ai_check"] == result


async def test_changed_contact_invalidates_pending_code(client, monkeypatch):
    from services.api.app import notification

    send = AsyncMock()
    monkeypatch.setattr(notification, "_send_verification", send)
    path = "notifications/preferences"
    for channel, field, old, new in [
        ("email", "email", "a@example.invalid", "b@example.invalid"),
        ("sms", "phone", "+919876543210", "+919876543211"),
    ]:
        (await client.put(path, json={field: old})).raise_for_status()
        (
            await client.post(path + "/verify/request", json={"channel": channel})
        ).raise_for_status()
        code = send.await_args.args[-1]
        (await client.put(path, json={field: new})).raise_for_status()
        assert (
            await client.post(
                path + "/verify/confirm", json=dict(channel=channel, code=code)
            )
        ).status_code == 409


async def test_legacy_review_without_paired(client):
    ref = (await create(client, "other", "Central", "Road repairs needed"))["ref"]
    async with sessions.begin() as db:
        row = await db.get(Case, ref)
        row.state = "HUMAN_REVIEW"
        row.details = dict(
            row.details, verification={"pending": True}, evidence_mode="before_after"
        )
        body = dict(action="approve", version=row.version)
    await login(client, "reviewer")
    path = f"officer/{ref}/verify"
    assert (await client.post(path, json=body)).status_code == 409
    async with sessions.begin() as db:
        row = await db.get(Case, ref)
        row.details = dict(row.details, evidence_mode="original")
    assert (await client.post(path, json=body)).raise_for_status().json()[
        "decision"
    ] == "approve"


async def test_live_news_survives_pack_changes(area, monkeypatch):
    if not Path("HackFusion_Policy_Updates").exists():
        pytest.skip("Local policy snapshots required")
    monkeypatch.setenv("POLICY_LAB", "1")
    monkeypatch.setenv("NEWS_ALLOWLIST_DOMAINS", "bulletin.example.org")
    await login(area, "admin")
    pack = (await area.get("packs")).json()["pack"]
    fields = dict(
        zone="Nanded",
        category="C001",
        lang="en",
        source_name="Local paper",
        source_url="https://bulletin.example.org/road",
        title="Road maintenance",
        summary="Road repairs near market",
    )
    async with sessions.begin() as db:
        await news.ingest(db, pack, **fields)
    for version in ("V2", "V1"):
        result = await area.post(
            "packs/activate", json=dict(version=version, expected_pack=pack)
        )
        pack = result.raise_for_status().json()["pack"]
        async with sessions.begin() as db:
            items = await news.retrieve(db, "Nanded", "C001", "Nanded road news", "en")
            saved = await news.ingest(db, pack, **fields)
            assert [
                item["id"]
                for item in items
                if item["source_url"] == fields["source_url"]
            ] == [saved.id]


@pytest.mark.parametrize(
    "text",
    [
        "potholes on the road, and the streetlights are broken near Nanded",
        "There are potholes on the road and broken streetlights near Nanded.",
    ],
)
async def test_chat_team_followup(area, text):
    chat, first = await session(area, text)
    path = f"intake/sessions/{chat}/"
    second = (
        (
            await area.post(
                path + "messages", json=dict(text="10 people", version=first["version"])
            )
        )
        .raise_for_status()
        .json()
    )
    draft = second["draft"]
    choices = draft["dept_clarification"]
    assert {x["service"] for x in choices["candidates"]} == {"road", "electric"}
    async with sessions() as db:
        last = await db.scalar(
            select(Event)
            .where(Event.chat == chat, Event.kind == "message.delta")
            .order_by(Event.seq.desc())
        )
        assert "Which teams" in last.payload["text"]
    body = dict(version=second["version"], selected_services=["road", "electric"])
    assert (
        await area.put(path + "teams", json=body | dict(selected_services=["water"]))
    ).status_code == 422
    saved = (await area.put(path + "teams", json=body)).raise_for_status().json()
    assert saved["draft"]["description"] == draft["description"]
    assert (await area.put(path + "teams", json=body)).status_code == 409
    receipt = (
        (await area.post(path + "confirm", json=intent(saved["version"])))
        .raise_for_status()
        .json()
    )
    assert len(receipt["notified_depts"]) == 2
