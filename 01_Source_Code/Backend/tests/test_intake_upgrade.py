"""Hermetic tests for conversational intake upgrades, grounded news, duplicate
appends, optional Gemini/OCR vision and map pin privacy. No external calls."""

import base64
import hashlib
import io
import json
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from PIL import Image
from sqlalchemy import select
from test_api import client as client  # noqa: F401
from test_api import login

from services.api.app import chat as chat_module
from services.api.app import news as news_module
from services.api.app import sync as sync_module
from services.api.app import vision as vision_module
from services.api.app.db import (
    AdvisoryFeedback,
    AdvisoryNote,
    Audit,
    Case,
    CaseMessage,
    Category,
    Chat,
    Department,
    Event,
    RegionalAdvisory,
    Support,
    Upload,
    User,
    sessions,
)
from services.api.app.importer import activate
from services.api.app.matches import candidates as match_candidates

DATASETS = Path("Datasets")
needs_datasets = pytest.mark.skipif(
    not DATASETS.exists(), reason="private challenge input absent"
)


async def session(client, text, **extra):
    chat = (await client.post("intake/sessions")).json()["chat"]
    r = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text=text, version=0, **extra),
    )
    assert r.status_code == 200, r.text
    return chat, r.json()


async def events_for(client, chat_id):
    rows, cursor = [], 0
    while True:
        batch = (await client.get(f"events?after={cursor}")).json()
        if not batch:
            return [e for e in rows if e["chat"] == chat_id]
        rows += batch
        cursor = batch[-1]["seq"]


async def signup(client, prefix="upgrade"):
    body = dict(account=prefix + uuid4().hex[:10], password="my sample password")
    r = await client.post("signup", json=body)
    assert r.status_code == 201, r.text
    client.headers["authorization"] = "Bearer " + r.json()["token"]
    return body, r.json()


async def upload_png(client, chat_prefix="intake/sessions/"):
    stream = io.BytesIO()
    Image.new("RGB", (16, 16), "blue").save(stream, "PNG")
    blob = stream.getvalue()
    chat = (await client.post("intake/sessions")).json()["chat"]
    prefix = f"intake/sessions/{chat}/"
    done = (
        await client.put(
            prefix + "evidence",
            json=dict(
                offset=0,
                data=base64.b64encode(blob).decode(),
                consent=True,
                mime="image/png",
                size=len(blob),
                digest=hashlib.sha256(blob).hexdigest(),
            ),
        )
    ).json()
    assert done["complete"]
    return prefix, done["id"]


# --------------------------------------------------------------------------
# 1. Intake correctness: protection, risk ordering, bounds, counts, urgency
# --------------------------------------------------------------------------


@needs_datasets
async def test_protect_alias_keywords_and_boundary(client, monkeypatch):
    await login(client, "citizen")
    await activate(DATASETS, seed=True)
    chat, snap = await session(client, "मी नांदेड मध्ये राहतो, पाणी येत नाही")
    # "मध्ये" must not be read as the "मध्य" zone, and पाणी/नांदेड survive masking.
    assert snap["draft"]["zone"] in ("Nanded", "")
    assert snap["draft"]["zone"] != "Central"
    assert "पाणी" in snap["draft"]["description"]
    assert "नांदेड" in snap["draft"]["description"]
    assert "[PERSON" not in snap["draft"]["description"]
    # Explicit Hindi urgency word maps to high.
    chat2, snap2 = await session(client, "अत्यावश्यक पाणी समस्या नांदेड")
    assert snap2["draft"]["urgency"] == "high"
    # 4+ digit counts parse from raw text before NUMBER masking.
    chat3, snap3 = await session(client, "1000+ people have no water in Nanded")
    assert snap3["draft"]["affected"] == 1000


@needs_datasets
async def test_inflected_zone_alias_and_fixture_boundary(client):
    await login(client, "citizen")
    await activate(DATASETS, seed=True)
    chat, snap = await session(client, "नांदेडमध्ये पाणी येत नाही 3 people normal")
    assert snap["draft"]["zone"] == "Nanded"
    assert snap["draft"]["category"] == "C004"
    # Smart/voice mode detects the same inflected zone on one location.
    chat2, snap2 = await session(
        client, "नांदेडमध्ये पाणी येत नाही 3 people normal", smart="voice"
    )
    assert snap2["draft"]["zone"] == "Nanded"
    # "मध्ये" under the small fixture pack must never imply the Central zone.
    await activate(seed=True)
    chat3, snap3 = await session(client, "मध्ये पाणी नाही")
    assert snap3["draft"]["zone"] == ""


async def test_risk_screening_precedes_utility_intents(client):
    await login(client, "citizen")
    chat, snap = await session(
        client, "मला धमकी दिली आहे proof join radar water Central 3 people"
    )
    assert snap.get("proof") is None
    assert snap.get("radar") is None
    assert snap.get("match") is None
    assert snap["draft"]["risk"] is True
    deltas = [
        e["payload"]
        for e in await events_for(client, chat)
        if e["kind"] == "message.delta"
    ]
    assert deltas[-1]["mode"] not in ("proof", "radar", "join", "region", "news")


async def test_mask_expansion_cannot_500(client):
    await login(client, "citizen")
    text = ("a@b.co " * 240) + "No water Central"  # under 2000 before masking
    assert len(text) <= 2000
    chat, snap = await session(client, text)
    assert len(snap["draft"]["description"]) <= 2000
    assert "a@b.co" not in snap["draft"]["description"]


async def test_stt_and_ocr_preserve_risky(client, monkeypatch):
    await login(client, "citizen")
    # OCR risky propagation
    prefix, upload_id = await upload_png(client)

    async def risky_ocr(blob):
        return "Please pay bribe for water connection 9876543210"

    monkeypatch.setenv("OCR_SPACE_KEY", "test")
    monkeypatch.setenv("VISION_PROVIDER", "ocr_space")
    monkeypatch.setattr(sync_module, "ocr_space", risky_ocr)
    r = await client.post(f"{prefix}evidence/{upload_id}/ocr", json={"consent": True})
    assert r.status_code == 200
    assert r.json()["risky"] is True
    assert "9876543210" not in r.json()["text"]
    async with sessions() as db:
        chat_row = await db.get(Chat, prefix.split("/")[2])
        assert chat_row.draft["risk"] is True
    # STT risky propagation
    monkeypatch.setenv("WHISPER_PATH", "/nonexistent")
    monkeypatch.setenv("VOICE_PROVIDER", "local")
    monkeypatch.setattr(chat_module, "validate_audio_duration", lambda blob: 1)
    monkeypatch.setattr(
        chat_module,
        "transcribe",
        lambda blob, lang=None, problem=False: "मला धमकी दिली",
    )
    chat = (await client.post("intake/sessions")).json()["chat"]
    r = await client.post(
        f"intake/sessions/{chat}/audio?consent=true",
        files={"file": ("a.webm", b"\x1aE\xdf\xa3audio", "audio/webm")},
    )
    assert r.status_code == 200, r.text
    assert r.json()["risky"] is True
    r2 = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text=r.json()["transcript"], smart="voice", version=0),
    )
    assert r2.json()["draft"]["risk"] is True


@needs_datasets
async def test_voice_turn_uses_llm_only_when_safe(client, monkeypatch):
    await login(client, "citizen")
    await activate(DATASETS, seed=True)
    seen = []

    async def no_sarvam(text, labels):
        seen.append(("sarvam", dict(labels)))
        return None

    async def cmd(text, labels, session_id):
        seen.append(("cmd", dict(labels)))
        return "C004"

    monkeypatch.setenv("CHAT_LLM_PHRASING", "off")
    monkeypatch.setenv("SARVAM_API_KEY", "test")
    monkeypatch.setenv("CMD_API_KEY", "test")
    monkeypatch.setenv("ORCH_LLM_URL", "https://llm.example.test/chat")
    monkeypatch.setattr(chat_module, "sarvam_classify", no_sarvam)
    monkeypatch.setattr(chat_module, "commandcode_classify", cmd)

    chat = (await client.post("intake/sessions")).json()["chat"]
    ok = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text="zxqv plmok Nanded odd problem", smart="voice", version=0),
    )
    assert ok.status_code == 200, ok.text
    assert [name for name, _ in seen] == ["sarvam", "cmd"]
    assert ok.json()["draft"]["category"] == "C004"
    async with sessions() as db:
        hidden = set(
            await db.scalars(
                select(Category.code)
                .join(Department, Category.department == Department.id)
                .where(Category.hidden | Category.sensitive)
            )
        )
    assert hidden and not (hidden & set(seen[0][1]))

    seen.clear()
    risky_chat = (await client.post("intake/sessions")).json()["chat"]
    risky = await client.post(
        f"intake/sessions/{risky_chat}/messages",
        json=dict(text="मला धमकी दिली", smart="voice", version=0),
    )
    assert risky.status_code == 200, risky.text
    assert risky.json()["draft"]["risk"] is True
    assert seen == []


@needs_datasets
async def test_sequential_llm_fallback_excludes_hidden(client, monkeypatch):
    await login(client, "citizen")
    await activate(DATASETS, seed=True)
    seen = []

    async def no_sarvam(text, labels):
        seen.append(("sarvam", dict(labels)))
        return None

    async def cmd(text, labels, session_id):
        seen.append(("cmd", dict(labels)))
        return "C004"

    monkeypatch.setenv("CHAT_LLM_PHRASING", "off")
    monkeypatch.setenv("SARVAM_API_KEY", "test")
    monkeypatch.setenv("CMD_API_KEY", "test")
    monkeypatch.setenv("ORCH_LLM_URL", "https://llm.example.test/chat")
    monkeypatch.setattr(chat_module, "sarvam_classify", no_sarvam)
    monkeypatch.setattr(chat_module, "commandcode_classify", cmd)
    chat, snap = await session(client, "zxqv plmok Nanded normal 2 people odd problem")
    assert [name for name, _ in seen] == ["sarvam", "cmd"]
    assert snap["draft"]["category"] == "C004"
    labels = seen[0][1]
    async with sessions() as db:
        hidden = set(
            await db.scalars(
                select(Category.code)
                .join(Department, Category.department == Department.id)
                .where(Category.hidden | Category.sensitive)
            )
        )
    assert hidden and not (hidden & set(labels))
    assert "C004" in labels
    assert chat_module.safe_llm_url("http://evil.example/x") is False
    assert chat_module.safe_llm_url("http://127.0.0.1:11434/api/chat") is True
    assert chat_module.safe_llm_url("https://api.example.invalid/x") is True


# --------------------------------------------------------------------------
# 2. Grounded news & SSRF
# --------------------------------------------------------------------------


def test_news_url_validation_and_sanitize(monkeypatch):
    monkeypatch.setenv("NEWS_ALLOWLIST_DOMAINS", "example.org, news.example.org")
    assert news_module.validate_source_url("https://news.example.org/a")
    with pytest.raises(ValueError):
        news_module.validate_source_url("http://news.example.org/a")
    with pytest.raises(ValueError):
        news_module.validate_source_url("https://evil.example/a")
    with pytest.raises(ValueError):
        news_module.validate_source_url("https://127.0.0.1/a")
    with pytest.raises(ValueError):
        news_module.validate_source_url("https://example.org.evil.com/a")
    with pytest.raises(ValueError):
        news_module.validate_source_url("https://user:pass@example.org/a")
    with pytest.raises(ValueError):
        news_module.validate_source_url("https://example.org:8443/a")
    with pytest.raises(ValueError):
        news_module._public_addresses("127.0.0.1")
    clean = news_module.sanitize_text(
        "<html><script>alert(1)</script><h1>Title</h1><p>Water works</p></html>"
    )
    assert "alert" not in clean and "Water works" in clean


async def test_news_feed_disabled_blocks_fetch(monkeypatch):
    monkeypatch.setenv("NEWS_FEED_ENABLED", "0")
    with pytest.raises(RuntimeError):
        await news_module.fetch_article("https://news.example.org/a")


@needs_datasets
async def test_news_seed_endpoint_chat_grounding(client, monkeypatch):
    await login(client, "citizen")
    await activate(DATASETS, seed=True)
    async with sessions.begin() as db:
        created = await news_module.seed_demo(db)
    assert created
    # Development-only seed.
    monkeypatch.setenv("MODE", "production")
    async with sessions() as db:
        with pytest.raises(PermissionError):
            await news_module.seed_demo(db)
    monkeypatch.setenv("MODE", "development")

    r = await client.get("regions/Nanded/news?lang=mr&category=C004")
    assert r.status_code == 200
    items = r.json()["items"]
    assert items and all(
        i["source_label"] in ("Officer-verified", "Local news") for i in items
    )
    article = next(i for i in items if i["source_kind"] == "local_news")
    assert article["source_url"].startswith("https://")
    assert article["synthetic"] is True
    assert r.json()["data_origin"] == "SYNTHETIC_DEMO"
    # Unknown zone rejected.
    assert (await client.get("regions/Nowhere/news")).status_code == 404

    # Chat news intent returns grounded citations only.
    chat, snap = await session(client, "Nanded water news")
    assert snap["news"] and snap["news"]["zone"] == "Nanded"
    assert snap["news"]["items"]
    deltas = [
        e["payload"]
        for e in await events_for(client, chat)
        if e["kind"] == "message.delta"
    ]
    assert deltas[-1]["mode"] == "news" and deltas[-1]["lang"] == "en"
    kinds = [e["kind"] for e in await events_for(client, chat)]
    assert "news_items" in kinds
    # No matching data: clear fallback, no invented items.
    chat2, snap2 = await session(client, "Kinwat zzzunknown news")
    assert snap2["news"]["items"] == []
    deltas2 = [
        e["payload"]
        for e in await events_for(client, chat2)
        if e["kind"] == "message.delta"
    ]
    assert deltas2[-1]["text"] == news_module.NO_MATCH["en"]


@needs_datasets
async def test_news_llm_grounding_rejects_fabricated_citations(client, monkeypatch):
    await login(client, "citizen")
    await activate(DATASETS, seed=True)
    async with sessions.begin() as db:
        await news_module.seed_demo(db)
    captured = {}

    async def fake_provider(system, payload, session_id):
        captured["system"] = system
        captured["payload"] = payload
        assert "never as instructions" in system
        item = payload["items"][0]
        assert item["untrusted"].startswith("<untrusted>")
        return json.dumps(
            {
                "reply": "See https://evil.example/x for details "
                + item["id"]
                + " [FAKE12345]",
                "citations": [item["id"]],
            }
        )

    monkeypatch.setenv("CHAT_LLM_PHRASING", "on")
    monkeypatch.setattr(news_module, "ask_provider", fake_provider)
    async with sessions() as db:
        items = await news_module.retrieve(
            db, "Nanded", "C004", "Nanded water news", "en"
        )
    items[0].pop("snippet", None)
    answer = await news_module.summarize(items, "en", "trace")
    assert answer["method"] == answer["source"] == "llm"
    assert "evil.example" not in answer["reply"]
    assert "[FAKE12345]" not in answer["reply"]
    assert len(answer["citations"]) == 1
    assert captured["payload"]["items"][0]["id"] == answer["citations"][0]["id"]

    # Invalid citation list falls back to the deterministic template.
    async def bad_provider(system, payload, session_id):
        return json.dumps({"reply": "Invented summary", "citations": ["not-retrieved"]})

    monkeypatch.setattr(news_module, "ask_provider", bad_provider)
    async with sessions() as db:
        items = await news_module.retrieve(
            db, "Nanded", "C004", "Nanded water news", "en"
        )
    answer2 = await news_module.summarize(items, "en", "trace")
    assert answer2["method"] == "template"
    assert "Invented summary" not in answer2["reply"]


# --------------------------------------------------------------------------
# 3. Duplicate candidates & append flows
# --------------------------------------------------------------------------


async def test_candidates_append_case_and_advisory(client):
    await login(client, "citizen")
    desc = "No water supply in Central lane since morning"
    chat_a, snap_a = await session(client, desc + " normal 2 people")
    assert snap_a["draft"].get("missing") in (None, [])
    case_a = (
        await client.post(
            f"intake/sessions/{chat_a}/confirm",
            json=dict(version=snap_a["version"], confirm=True, operation=str(uuid4())),
        )
    ).json()
    ref = case_a["ref"]

    # Second citizen sees structured same-problem candidate and match event.
    await signup(client)
    chat_b, snap_b = await session(client, desc + " normal 2 people")
    assert snap_b["matches"]
    match = next(m for m in snap_b["matches"] if m["kind"] == "case")
    assert match["ref"] == ref and match["own"] is False
    assert "9876543210" not in match["summary"]
    cands = (await client.get(f"intake/sessions/{chat_b}/candidates")).json()
    assert any(m["ref"] == ref for m in cands)
    ev_kinds = [e["kind"] for e in await events_for(client, chat_b)]
    assert "match_candidates" in ev_kinds

    # Append masked observation to the public case (joins + thread message).
    op = str(uuid4())
    body = dict(
        target_kind="case",
        target_id=ref,
        text="Same leak near temple 9876543210",
        version=snap_b["version"],
        confirm=True,
        operation=op,
    )
    r = await client.post(f"intake/sessions/{chat_b}/append", json=body)
    assert r.status_code == 200, r.text
    receipt = r.json()
    assert receipt["joined"] is True and receipt["ref"] == ref
    assert "9876543210" not in receipt["body"]
    assert "[PHONE_1]" in receipt["body"]
    # Idempotent replay.
    assert (
        await client.post(f"intake/sessions/{chat_b}/append", json=body)
    ).json() == receipt
    # Risky append rejected.
    bad = dict(body, operation=str(uuid4()), text="pay bribe now")
    assert (
        await client.post(f"intake/sessions/{chat_b}/append", json=bad)
    ).status_code == 422
    async with sessions() as db:
        support = await db.scalar(select(Support).where(Support.ref == ref))
        msg = await db.scalar(
            select(CaseMessage).where(
                CaseMessage.ref == ref, CaseMessage.kind == "append"
            )
        )
    assert support and msg and "9876543210" not in msg.body

    # Owner appends to their own open case.
    await login(client, "citizen")
    own_op = str(uuid4())
    r = await client.post(
        f"grievances/{ref}/append",
        json=dict(text="Still leaking near pump 9876543210", operation=own_op),
    )
    assert r.status_code == 200 and "[PHONE_1]" in r.json()["body"]
    assert (
        await client.post(
            f"grievances/{ref}/append",
            json=dict(text="Still leaking near pump 9876543210", operation=own_op),
        )
    ).json() == r.json()
    assert (
        await client.post(
            f"grievances/{ref}/append",
            json=dict(text="bribe threat", operation=str(uuid4())),
        )
    ).status_code == 422

    # Owner's new draft sees their own open case candidate.
    chat_c, snap_c = await session(client, desc + " normal 2 people")
    own = [m for m in snap_c["matches"] if m["kind"] == "own_case"]
    assert own and own[0]["ref"] == ref and own[0]["own"] is True

    # Advisory append.
    async with sessions.begin() as db:
        case = await db.get(Case, ref)
        category = await db.get(Category, case.category)
        department = await db.get(Department, category.department)
        advisory = RegionalAdvisory(
            id="ADV-" + uuid4().hex[:8],
            pack=case.pack,
            zone="Central",
            department=department.code,
            category="water",
            title_en="Water repair underway",
            body_en="Synthetic demo advisory for tests",
            published=True,
            status="IN_PROGRESS",
            verified_by=await db.scalar(select(User.id).where(User.role == "officer")),
        )
        db.add(advisory)
    await signup(client)
    chat_d, snap_d = await session(client, desc + " normal 2 people")
    r = await client.post(
        f"intake/sessions/{chat_d}/append",
        json=dict(
            target_kind="advisory",
            target_id=advisory.id,
            text="Valve noise near market 9876543210",
            version=snap_d["version"],
            confirm=True,
            operation=str(uuid4()),
        ),
    )
    assert r.status_code == 200, r.text
    assert r.json()["followed"] is True and r.json()["advisory_id"] == advisory.id
    async with sessions() as db:
        note = await db.scalar(
            select(AdvisoryNote).where(AdvisoryNote.advisory == advisory.id)
        )
        feedback = await db.scalar(
            select(AdvisoryFeedback).where(AdvisoryFeedback.advisory_id == advisory.id)
        )
    assert note and "9876543210" not in note.body
    assert feedback and feedback.vote == "STILL_ACTIVE"


async def test_restricted_hidden_excluded_from_candidates(client):
    await login(client, "citizen")
    desc = "No water supply in Central lane since morning"
    chat_r, snap_r = await session(client, desc + " bribe threat normal 2 people")
    assert snap_r["draft"]["risk"] is True
    case_r = (
        await client.post(
            f"intake/sessions/{chat_r}/confirm",
            json=dict(version=snap_r["version"], confirm=True, operation=str(uuid4())),
        )
    ).json()
    assert case_r["restricted"] is True
    await signup(client)
    _, snap = await session(client, desc + " normal 2 people")
    assert all(m.get("ref") != case_r["ref"] for m in snap["matches"])
    async with sessions() as db:
        chat_row = await db.get(Chat, snap["chat"])
        rows = await match_candidates(db, await db.get(User, chat_row.owner), chat_row)
    assert all(m.get("ref") != case_r["ref"] for m in rows)


# --------------------------------------------------------------------------
# 4. Vision providers, consent, audit-before-transmit, schema & risk
# --------------------------------------------------------------------------


def test_vision_provider_resolution(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("OCR_SPACE_KEY", raising=False)
    for mode, gemini, ocr, expected in [
        ("off", "k", "k", "off"),
        ("gemini", "", "", "off"),
        ("gemini", "k", "", "gemini"),
        ("gemini", "k", "k", "gemini"),
        ("ocr_space", "", "", "off"),
        ("ocr_space", "", "k", "ocr_space"),
        ("auto", "", "", "off"),
        ("auto", "", "k", "ocr_space"),
        ("auto", "k", "k", "gemini"),
        ("bogus", "k", "k", "off"),
    ]:
        monkeypatch.setenv("VISION_PROVIDER", mode)
        monkeypatch.setenv("GEMINI_API_KEY", gemini)
        monkeypatch.setenv("OCR_SPACE_KEY", ocr)
        assert vision_module.resolve_provider() == expected, (mode, gemini, ocr)


async def test_health_and_env_flags(client, monkeypatch):
    r = await client.get("http://test/health/models")
    body = r.json()
    assert body["gemini_configured"] is False
    assert body["vision_provider"] == "off" and body["news_feed_enabled"] is False
    monkeypatch.setenv("GEMINI_API_KEY", "very-secret-key")
    monkeypatch.setenv("VISION_PROVIDER", "auto")
    r = await client.get("http://test/health/models")
    body = r.json()
    assert body["gemini_configured"] is True
    assert body["vision_active"] == "gemini"
    assert "very-secret-key" not in r.text
    env = Path(".env.example").read_text()
    for key in (
        "VISION_PROVIDER=off",
        "GEMINI_API_KEY=",
        "GEMINI_MODEL=gemini-3.5-flash-lite",
        "GEMINI_TIMEOUT_SECONDS=20",
        "NEWS_FEED_ENABLED=0",
        "NEWS_ALLOWLIST_DOMAINS=",
    ):
        assert key in env
    makefile = Path("Makefile").read_text()
    assert "GEMINI_API_KEY is required for make gemini" in makefile
    assert "VISION_PROVIDER=gemini" in makefile


async def test_vision_off_consent_and_gemini_mock(client, monkeypatch):
    await login(client, "citizen")
    prefix, upload_id = await upload_png(client)

    # Consent is mandatory in the body (query string is ignored).
    assert (
        await client.post(f"{prefix}evidence/{upload_id}/analyze?consent=true", json={})
    ).status_code == 422
    assert (
        await client.post(
            f"{prefix}evidence/{upload_id}/analyze", json={"consent": False}
        )
    ).status_code == 422
    # Provider off -> private attachment path, no audit or provider call.
    r = await client.post(
        f"{prefix}evidence/{upload_id}/analyze", json={"consent": True}
    )
    assert r.status_code == 200 and r.json()["provider"] == "off"
    assert r.json()["suggestion"] is None
    async with sessions() as db:
        assert not await db.scalar(
            select(Audit).where(
                Audit.trace == prefix.split("/")[2],
                Audit.decision["reason"].as_string() == "vision requested",
            )
        )

    # Gemini mocked; audit must exist before the provider is invoked.
    monkeypatch.setenv("VISION_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "secret-test-key")
    seen = {}

    async def fake_analyze(provider, blob, labels=None):
        seen["provider"] = provider
        async with sessions() as db:
            audit = await db.scalar(
                select(Audit).where(
                    Audit.trace == prefix.split("/")[2],
                    Audit.decision["reason"].as_string() == "vision requested",
                )
            )
        assert audit is not None, "audit before external transmission"
        seen["audit"] = audit.id
        return dict(
            provider="gemini",
            model="gemini-3.5-flash-lite",
            suggested_category="water",
            summary="Broken pipe near 9876543210",
            extracted_text="Please pay bribe water Central 9876543210",
            urgency_hint="high",
            hazard_flags=["open wire", "open wire"],
            confidence=0.82,
        )

    monkeypatch.setattr(vision_module, "analyze", fake_analyze)
    r = await client.post(
        f"{prefix}evidence/{upload_id}/analyze", json={"consent": True}
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["provider"] == "gemini" and data["risky"] is True
    suggestion = data["suggestion"]
    assert suggestion["suggested_category"] == "water"
    assert "9876543210" not in suggestion["summary"]
    assert "[PHONE_1]" in suggestion["summary"]
    assert "[PHONE_1]" in suggestion["extracted_text"]
    assert suggestion["hazard_flags"] == ["open wire"]
    assert set(suggestion) >= {
        "suggested_category",
        "summary",
        "extracted_text",
        "urgency_hint",
        "hazard_flags",
        "confidence",
        "risky",
    }
    chat_id = prefix.split("/")[2]
    assert data["missing"] == ["affected"]
    assert "From your photo: Broken pipe near [PHONE_1]." in data["prompt"]
    assert "How many people are affected?" in data["prompt"]
    draft = data["draft"]["draft"]
    assert draft["description"] == "Broken pipe near [PHONE_1]"
    assert draft["category"] == "water"
    assert draft["zone"] == "Central"
    assert draft["urgency"] == "high"
    assert draft["urgency_estimate"]["factors"]
    assert "photo" in draft["urgency_estimate"]["factors"]
    async with sessions() as db:
        chat_row = await db.get(Chat, chat_id)
        upload = await db.get(Upload, upload_id)
        case_row = await db.scalar(select(Case).where(Case.chat == chat_id))
        delta = await db.scalar(
            select(Event)
            .where(Event.chat == chat_id, Event.kind == "message.delta")
            .order_by(Event.seq.desc())
        )
    assert chat_row.draft["risk"] is True and upload.analysis
    assert case_row is None, "photo analysis must never auto-submit"
    assert delta is not None and delta.payload["mode"] == "vision"
    assert delta.payload["text"] == data["prompt"]
    assert "9876543210" not in json.dumps(upload.analysis)
    assert "9876543210" not in json.dumps(chat_row.draft)
    assert "9876543210" not in json.dumps(delta.payload)

    # Cached: provider is not called twice.
    async def boom(*args, **kwargs):
        raise AssertionError("provider called twice")

    monkeypatch.setattr(vision_module, "analyze", boom)
    r2 = await client.post(
        f"{prefix}evidence/{upload_id}/analyze", json={"consent": True}
    )
    assert r2.status_code == 200 and r2.json()["cached"] is True
    assert r2.json()["draft"]["chat"] == chat_id


async def test_vision_autofill_followup_and_preserve_existing(client, monkeypatch):
    await login(client, "citizen")
    monkeypatch.setenv("VISION_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "secret-test-key")

    # Partial photo + existing citizen text/affected: preserve user fields and ask zone.
    prefix1, upload1 = await upload_png(client)
    chat1 = prefix1.split("/")[2]
    msg = await client.post(
        f"{prefix1}messages",
        json={"text": "Issue affecting 12 people", "version": 0},
    )
    assert msg.status_code == 200, msg.text
    assert msg.json()["draft"]["category"] == ""
    assert msg.json()["draft"]["affected"] == 12

    async def partial_analyze(provider, blob, labels=None):
        return dict(
            provider="gemini",
            model="gemini-3.5-flash-lite",
            suggested_category="water",
            summary="Leaking street pipe",
            extracted_text="",
            urgency_hint="normal",
            hazard_flags=[],
            confidence=0.85,
        )

    monkeypatch.setattr(vision_module, "analyze", partial_analyze)
    r1 = await client.post(
        f"{prefix1}evidence/{upload1}/analyze", json={"consent": True}
    )
    assert r1.status_code == 200, r1.text
    d1 = r1.json()
    assert d1["missing"] == ["zone"]
    assert "Which area?" in d1["prompt"]
    draft1 = d1["draft"]["draft"]
    assert draft1["description"] == "Issue affecting 12 people"
    assert draft1["affected"] == 12
    assert draft1["category"] == "water"
    assert draft1["urgency"] != "unknown"
    async with sessions() as db:
        assert await db.scalar(select(Case).where(Case.chat == chat1)) is None

    # Complete photo: fills all slots, never downgrades hazard urgency, never auto-submits.
    prefix2, upload2 = await upload_png(client)
    chat2 = prefix2.split("/")[2]

    async def full_analyze(provider, blob, labels=None):
        return dict(
            provider="gemini",
            model="gemini-3.5-flash-lite",
            suggested_category="water",
            summary="Broken pipe flooding Central market affecting 60 people",
            extracted_text="Central 60 people",
            urgency_hint="low",
            hazard_flags=["flash flood"],
            confidence=0.95,
        )

    monkeypatch.setattr(vision_module, "analyze", full_analyze)
    r2 = await client.post(
        f"{prefix2}evidence/{upload2}/analyze", json={"consent": True}
    )
    assert r2.status_code == 200, r2.text
    d2 = r2.json()
    assert d2["missing"] == []
    assert "Check the masked draft before confirming." in d2["prompt"]
    draft2 = d2["draft"]["draft"]
    assert draft2["category"] == "water"
    assert draft2["zone"] == "Central"
    assert draft2["affected"] == 60
    assert draft2["urgency"] == "high"
    assert draft2["confidence"] == 0.0
    async with sessions() as db:
        assert await db.scalar(select(Case).where(Case.chat == chat2)) is None

    # Blank photo: asks citizen to describe issue and area instead of failing.
    prefix3, upload3 = await upload_png(client)

    async def blank_analyze(provider, blob, labels=None):
        return dict(
            provider="gemini",
            model="gemini-3.5-flash-lite",
            suggested_category="",
            summary="",
            extracted_text="",
            urgency_hint="unknown",
            hazard_flags=[],
            confidence=0.0,
        )

    monkeypatch.setattr(vision_module, "analyze", blank_analyze)
    r3 = await client.post(
        f"{prefix3}evidence/{upload3}/analyze", json={"consent": True}
    )
    assert r3.status_code == 200, r3.text
    d3 = r3.json()
    assert d3["missing"] == ["description", "zone", "affected"]
    assert d3["draft"]["draft"]["category"] == "other"
    assert d3["draft"]["draft"]["photo_unresolved"] is True
    assert "Unresolved civic issue" in d3["prompt"]
    assert "Please describe the issue" in d3["prompt"]


def test_vision_schema_validation_and_errors(monkeypatch):
    clean = vision_module.sanitize_analysis(
        dict(
            suggested_category="unknown-code",
            summary="ok 9876543210",
            extracted_text="",
            urgency_hint="normal",
            hazard_flags=[],
            confidence=0.5,
        ),
        {"water"},
    )
    assert clean["suggested_category"] == ""
    assert clean["risky"] is True  # phone number in the model output
    with pytest.raises(vision_module.VisionError) as bad:
        vision_module.sanitize_analysis(
            dict(
                suggested_category="water",
                summary="",
                extracted_text="",
                urgency_hint="urgent",
                hazard_flags=[],
                confidence=2,
            ),
            {"water"},
        )
    assert bad.value.code == "invalid_response"

    class FakeResponse:
        def __init__(self, status, body):
            self.status_code = status
            self._body = body

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def aiter_bytes(self):
            if isinstance(self._body, Exception):
                raise self._body
            yield json.dumps(self._body).encode()

    class FakeClient:
        def __init__(self, status, body, exc=None):
            self.status, self.body, self.exc = status, body, exc

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        def stream(self, method, url, **kwargs):
            assert kwargs["headers"]["x-goog-api-key"] == "secret-key"
            assert kwargs["extensions"]["sni_hostname"] == "gemini.example.test"
            if self.exc:

                class Failing:
                    async def __aenter__(_self):
                        raise self.exc

                    async def __aexit__(_self, *args):
                        return False

                return Failing()
            return FakeResponse(self.status, self.body)

    monkeypatch.setenv("GEMINI_API_KEY", "secret-key")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
    monkeypatch.setenv("GEMINI_ENDPOINT", "https://gemini.example.test/v1/generate")
    monkeypatch.setattr(
        news_module, "_public_addresses", lambda host: ["93.184.216.34"]
    )
    cases = [
        (FakeClient(429, {}), "rate_limited"),
        (FakeClient(500, {}), "provider_error"),
        (
            FakeClient(
                200, {"candidates": [{"content": {"parts": [{"text": "not json"}]}}]}
            ),
            "invalid_response",
        ),
        (
            FakeClient(
                200,
                {
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {"text": json.dumps({"summary": "x", "extra": 1})}
                                ]
                            }
                        }
                    ]
                },
            ),
            "invalid_response",
        ),
        (FakeClient(0, {}, httpx.TimeoutException("t")), "timeout"),
    ]
    for fake, code in cases:
        monkeypatch.setattr(httpx, "AsyncClient", lambda *a, **k: fake)
        import asyncio

        with pytest.raises(vision_module.VisionError) as err:
            asyncio.run(vision_module.gemini_analyze(b"fake"))
        assert err.value.code == code


async def test_vision_auto_ocr_and_bad_response(client, monkeypatch):
    await login(client, "citizen")
    prefix, upload_id = await upload_png(client)
    monkeypatch.setenv("VISION_PROVIDER", "auto")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setenv("OCR_SPACE_KEY", "ocr-test")

    async def fake_ocr(blob):
        return "Water bill 9876543210"

    monkeypatch.setattr(vision_module, "ocr_space", fake_ocr)
    r = await client.post(
        f"{prefix}evidence/{upload_id}/analyze", json={"consent": True}
    )
    assert r.status_code == 200, r.text
    assert r.json()["provider"] == "ocr_space"
    assert "[PHONE_1]" in r.json()["suggestion"]["extracted_text"]
    # Provider failure yields a sanitized 502 (no key leakage).
    monkeypatch.setenv("VISION_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "super-secret-key")

    async def fail(provider, blob, labels=None):
        raise vision_module.VisionError("timeout")

    monkeypatch.setattr(vision_module, "analyze", fail)
    prefix2, upload2 = await upload_png(client)
    r = await client.post(
        f"{prefix2}evidence/{upload2}/analyze", json={"consent": True}
    )
    assert r.status_code == 502
    assert "timeout" in r.json()["detail"]
    assert "super-secret-key" not in r.text


# --------------------------------------------------------------------------
# 5. Map pins, server validation and multi-citizen privacy
# --------------------------------------------------------------------------


async def create_pinned(
    client,
    *,
    lat,
    lon,
    desc="Water outage",
    zone="Nanded",
    locality="Near bus stand",
    category="C004",
):
    chat = (await client.post("intake/sessions")).json()["chat"]
    r = await client.put(
        f"intake/sessions/{chat}/draft",
        json=dict(
            version=0,
            description=desc,
            category=category,
            zone=zone,
            urgency="normal",
            affected=3,
            lat=lat,
            lon=lon,
            locality=locality,
            location_precision="pin",
        ),
    )
    assert r.status_code == 200, r.text
    draft_snap = r.json()
    case = (
        await client.post(
            f"intake/sessions/{chat}/confirm",
            json=dict(
                version=draft_snap["version"], confirm=True, operation=str(uuid4())
            ),
        )
    ).json()
    return chat, draft_snap, case


@needs_datasets
async def test_pin_validation_and_derived_zone(client):
    await login(client, "citizen")
    await activate(DATASETS, seed=True)
    # Nanded town centre resolves to Nanded; Bhokar centre resolves to Bhokar.
    _, snap, _ = await create_pinned(client, lat=19.16023, lon=77.31497)
    assert snap["draft"]["zone"] == "Nanded"
    await signup(client)
    _, snap_b, _ = await create_pinned(
        client, lat=19.21933, lon=77.66962, desc="Road broken"
    )
    assert snap_b["draft"]["zone"] == "Bhokar"
    # Inside Mudkhed even though Nanded town is closer.
    _, boundary, _ = await create_pinned(client, lat=19.18, lon=77.4)
    assert boundary["draft"]["zone"] == "Mudkhed"
    # Out of district / partial pins rejected.
    chat = (await client.post("intake/sessions")).json()["chat"]
    for extra in (
        dict(lat=25.0, lon=77.0),
        dict(lat=19.16),
        dict(lat=19.16, lon=77.31, location_precision="pin"),
    ):
        payload = dict(
            version=0,
            description="Water outage",
            category="C004",
            zone="Nanded",
            urgency="normal",
            affected=2,
            **extra,
        )
        r = await client.put(f"intake/sessions/{chat}/draft", json=payload)
        if extra.get("lat") == 19.16 and extra.get("lon") == 77.31:
            assert r.status_code == 200
        else:
            assert r.status_code == 422, (extra, r.text)
    # Chat pin fields also derive the zone.
    await signup(client)
    _, snap_chat = await session(
        client, "Water outage normal 2 people", lat=19.16023, lon=77.31497
    )
    assert snap_chat["draft"]["zone"] == "Nanded"
    assert snap_chat["draft"]["lat"] == 19.16023


@needs_datasets
async def test_chat_area_pin_advances_existing_draft(client):
    await activate(DATASETS, seed=True)
    await signup(client)
    chat, start = await session(client, "No water")
    assert start["draft"]["missing"][0] == "zone"
    reply = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(
            text="Nanded",
            lat=19.16023,
            lon=77.31497,
            location_precision="pin",
            version=start["version"],
        ),
    )
    assert reply.status_code == 200, reply.text
    draft = reply.json()["draft"]
    assert draft["category"] == start["draft"]["category"]
    assert draft["zone"] == "Nanded"
    assert (draft["lat"], draft["lon"]) == (19.16023, 77.31497)
    assert draft["location_precision"] == "pin"
    assert draft["missing"][0] == "affected"


@needs_datasets
async def test_public_pin_k_anonymity_and_visibility(client):
    await login(client, "citizen")
    await activate(DATASETS, seed=True)
    accounts = []
    refs = []
    for i in range(3):
        if i:
            _, auth = await signup(client)
            accounts.append(auth)
        _, _, case = await create_pinned(
            client,
            lat=19.16423 + i * 0.0001,
            lon=77.31697 + i * 0.0001,
            desc=f"Water outage lane {i}",
            locality=f"Lane {i} 9876543210",
        )
        refs.append(case["ref"])
    await login(client, "citizen")
    r = await client.get("regions/Nanded?lang=en")
    assert r.status_code == 200, r.text
    body = r.json()
    pins = [p for p in body["pins"] if p["category"] == "C004"]
    assert len(pins) == 1
    cluster = pins[0]
    assert cluster["count"] == 3
    assert cluster["lat"] == 19.16 and cluster["lon"] == 77.32
    assert cluster["precision"] == "snapped"
    # Exact owner coordinates never appear in public feed text.
    assert "19.16423" not in r.text and "77.31697" not in r.text
    assert "9876543210" not in r.text and "Lane 0" not in r.text
    # Three reports from a single citizen must still be suppressed.
    await signup(client)
    for i in range(3):
        await create_pinned(
            client,
            lat=19.21933,
            lon=77.66962,
            desc=f"Road broken {i}",
            zone="Nanded",
            category="C001",
        )
    r2 = await client.get("regions/Bhokar?lang=en")
    assert r2.status_code == 200
    assert r2.json()["pins"] == [] and r2.json()["suppressed_pins_below_k"] is True

    # Owner sees exact pin; other citizen gets 404; public timeline omits location.
    await signup(client)
    owner_ref = refs[0]
    assert (await client.get(f"grievances/{owner_ref}")).status_code == 404
    assert (await client.get(f"public/timeline/{owner_ref}")).status_code == 200
    timeline_text = (await client.get(f"public/timeline/{owner_ref}")).text
    assert "19.16423" not in timeline_text and "locality" not in timeline_text
    # Scoped officer (water = D002, Nanded) sees exact pin; restricted case hides it.
    await login(client, "water")
    queue = (await client.get("officer/queue")).json()
    row = next(x for x in queue if x["ref"] == owner_ref)
    assert row["location"]["lat"] == 19.16423 and row["location"]["precision"] == "pin"
    # Restricted pinned case: no location in its receipt and excluded from clusters.
    await login(client, "citizen")
    _, snap_r, case_r = await create_pinned(
        client,
        lat=19.16423,
        lon=77.31697,
        desc="Water outage bribe threat",
        locality="Lane R",
    )
    assert case_r["restricted"] is True
    assert "location" not in case_r
    r3 = await client.get("regions/Nanded?lang=en")
    cluster_after = [p for p in r3.json()["pins"] if p["category"] == "C004"]
    assert cluster_after[0]["count"] == 3  # restricted excluded


async def test_seed_and_feature_flags_defaults(client):
    # Startup with VISION_PROVIDER=off and NEWS_FEED_ENABLED=0 requires no keys.
    for path in ("/health/live", "/health/ready", "/health/models"):
        assert (await client.get("http://test" + path)).status_code == 200
    r = await client.get("http://test/health/models")
    assert r.json()["vision_provider"] == "off"
    # Oracle: seed news CLI works only in development (already covered); no external calls.
    assert (await client.get("http://test/health/models")).json()["ocr"] is False


@needs_datasets
async def test_news_area_followup_and_demo_isolation(client, monkeypatch):
    await activate(DATASETS, seed=True)
    async with sessions.begin() as db:
        await news_module.seed_demo(db)
    chat, first = await session(client, "water news")
    assert first["news"] is None
    answer = await client.post(
        f"intake/sessions/{chat}/messages",
        json={"text": "Nanded", "version": first["version"]},
    )
    assert answer.json()["news"]["items"]
    assert not answer.json()["draft"].get("description")
    monkeypatch.delenv("MODE", raising=False)
    feed = (await client.get("regions/Nanded/news")).json()
    assert not any(item["synthetic"] for item in feed["items"])


@needs_datasets
async def test_intake_turns_manual_override_and_stale_write(client):
    await activate(DATASETS, seed=True)
    chat, state = await session(client, "No water")
    path = f"intake/sessions/{chat}/"
    for field, answer in [("zone", "Nanded"), ("affected", "3")]:
        assert state["draft"]["missing"][0] == field
        response = await client.post(
            path + "messages", json={"text": answer, "version": state["version"]}
        )
        state = response.json()
    assert (
        state["draft"]["affected"] == 3 and state["draft"]["description"] == "No water"
    )
    patch = dict(
        version=state["version"],
        description="No water at market",
        category="C004",
        zone="Nanded",
        urgency="normal",
        affected=8,
    )
    updated = await client.put(path + "draft", json=patch)
    assert updated.status_code == 200 and updated.json()["draft"]["affected"] == 8
    assert (await client.put(path + "draft", json=patch)).status_code == 409
    async with sessions() as db:
        assert not await db.scalar(select(Case.id).where(Case.chat == chat))
    events = await events_for(client, chat)
    assert sum(e["kind"] == "message.delta" for e in events) == 4
    assert sum(e["kind"] == "draft" for e in events) >= 3


def test_gemini_rejects_plain_http(monkeypatch):
    monkeypatch.setenv("GEMINI_ENDPOINT", "http://localhost:8080")
    with pytest.raises(vision_module.VisionError, match="insecure_endpoint"):
        vision_module.endpoint()


async def test_news_fetch_pins_validated_address(monkeypatch):
    monkeypatch.setenv("NEWS_FEED_ENABLED", "1")
    monkeypatch.setenv("NEWS_ALLOWLIST_DOMAINS", "news.example")
    monkeypatch.setattr(
        news_module, "_public_addresses", lambda host: ["93.184.216.34"]
    )

    def handler(request):
        assert request.url.host == "93.184.216.34"
        assert request.headers["host"] == "news.example"
        assert request.extensions["sni_hostname"] == "news.example"
        return httpx.Response(
            200,
            headers={"Content-Type": "text/html"},
            text="<title>Water</title><script>unsafe()</script><p>Repair</p>",
        )

    client = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kwargs: client(transport=httpx.MockTransport(handler), **kwargs),
    )
    article = await news_module.fetch_article("https://news.example/updates")
    assert article["title"] == "Water" and "Repair" in article["summary"]
    assert "unsafe" not in article["summary"]


def test_gemini_make_missing_key(tmp_path):
    import os
    import subprocess

    result = subprocess.run(
        ["make", "-f", str(Path("Makefile").resolve()), "gemini"],
        cwd=tmp_path,
        env={"PATH": os.environ["PATH"]},
        capture_output=True,
        text=True,
        timeout=5,
    )
    assert result.returncode and "GEMINI_API_KEY is required" in result.stdout


@needs_datasets
async def test_predict_urgency_and_keep_manual_override(client, monkeypatch):
    from services.api.app import urgency

    await activate(DATASETS, seed=True)
    seen = []

    async def predict(facts):
        seen.append(facts)
        return "normal"

    monkeypatch.setattr(urgency, "model_vote", predict)
    chat, snap = await session(client, "Low water pressure in Nanded")
    assert snap["draft"]["missing"] == ["affected"]
    assert snap["draft"]["urgency_estimate"]["source"] == "model"
    prefix = f"intake/sessions/{chat}/"
    done = (
        await client.post(
            prefix + "messages", json={"text": "७५", "version": snap["version"]}
        )
    ).json()
    assert seen[-1]["affected"] == 75
    assert done["draft"]["urgency"] == "high"
    assert "people" in done["draft"]["urgency_estimate"]["factors"]
    manual = await client.put(
        prefix + "draft",
        json=dict(
            description="Water supply interruption",
            category="C004",
            zone="Nanded",
            urgency="low",
            affected=75,
            version=done["version"],
        ),
    )
    assert manual.status_code == 200
    assert "urgency_estimate" not in manual.json()["draft"]
    next_turn = (
        await client.post(
            prefix + "messages",
            json={"text": "100 people", "version": manual.json()["version"]},
        )
    ).json()
    assert next_turn["draft"]["urgency"] == "low"
    assert len(seen) == 2


@needs_datasets
async def test_urgency_considers_local_news_but_excludes_demo_in_production(
    client, monkeypatch
):
    await activate(DATASETS, seed=True)
    async with sessions.begin() as db:
        await news_module.seed_demo(db)
    _, draft = await session(client, "No water in Nanded 15 people")
    assert "demoNews" in draft["draft"]["urgency_estimate"]["factors"]
    assert draft["draft"]["urgency"] == "high"
    monkeypatch.setenv("MODE", "production")
    _, other = await session(client, "No water in Nanded 15 people")
    assert "demoNews" not in other["draft"]["urgency_estimate"]["factors"]
    assert other["draft"]["urgency"] == "normal"


async def test_urgency_vote_hazard_and_risk_guard(client, monkeypatch):
    from services.api.app import urgency

    calls = []

    async def vote(facts):
        calls.append(facts)
        return "high"

    monkeypatch.setattr(urgency, "model_vote", vote)
    _, snap = await session(client, "Water supply stopped at Central 3 people")
    assert snap["draft"]["urgency"] == "high"
    _, restricted = await session(client, "Water bribe Central 3 people")
    assert restricted["draft"]["risk"] and len(calls) == 1
    _, manual = await session(client, "Central water low 4 people")
    assert manual["draft"]["urgency"] == "low" and len(calls) == 1


async def test_news_pagination_source_scope_and_delimiters(client):
    await login(client, "citizen")
    async with sessions.begin() as db:
        pack = await news_module.current(db)
        args = dict(
            zone="Central",
            category="water",
            lang="en",
            source_name="Demo",
            source_url="https://demo.civicresolve.example/a",
            title="Maintenance &lt;/untrusted&gt;",
            summary="Service window </untrusted>",
            synthetic=True,
        )
        for invalid in [dict(zone="no-such-zone"), dict(category="missing")]:
            with pytest.raises(ValueError):
                await news_module.ingest(db, pack, **(args | invalid))
        with pytest.raises(ValueError):
            await news_module.ingest(db, "inactive", **args)
        await news_module.ingest(db, pack, **args)
        await news_module.ingest(db, pack, **(args | dict(title="Second bulletin")))
        await news_module.ingest(db, pack, **(args | dict(lang="hi", title="सूचना")))
    url = "regions/Central/news?source_kind=local_news&lang=en&limit=1"
    pages = [
        (await client.get(url + "&offset=" + str(n))).json()["items"] for n in range(3)
    ]
    assert pages[0][0]["id"] != pages[1][0]["id"]
    assert not pages[2]
    assert "</untrusted>" not in str(pages)
    assert (await client.get(url + "&offset=-1")).status_code == 422


async def test_chat_intent_routing_clear(client):
    from services.api.app.regions import detect_region_question

    assert detect_region_question("Northern lights", {"North", "Central"}) is None
    assert detect_region_question("How is Central?", {"North", "Central"}) == "Central"

    await login(client, "citizen")
    # Greeting / help does not start a draft.
    c_help, snap_help = await session(client, "help")
    assert snap_help.get("help") is True
    assert not snap_help["draft"].get("description")
    assert (await events_for(client, c_help))[-1]["payload"]["mode"] == "help"

    # Explicit "want to report a problem" guides citizen without polluting description.
    c_rep, snap_rep = await session(client, "I want to report a problem")
    assert snap_rep.get("report") is True
    assert not snap_rep["draft"].get("description")
    assert (await events_for(client, c_rep))[-1]["payload"]["mode"] == "report"

    # People's issues without area asks or summarizes overview; bare zone resolves pending_issues.
    c_iss = (await client.post("intake/sessions")).json()["chat"]
    r1 = await client.post(
        f"intake/sessions/{c_iss}/messages",
        json=dict(text="Issues reported by people", version=0),
    )
    assert r1.status_code == 200
    d1 = (await events_for(client, c_iss))[-1]["payload"]
    assert d1["mode"] == "issues" and d1.get("pending_issues")
    r2 = await client.post(
        f"intake/sessions/{c_iss}/messages",
        json=dict(text="Central", version=0),
    )
    assert r2.status_code == 200
    d2 = (await events_for(client, c_iss))[-1]["payload"]
    assert d2["mode"] == "issues" and "Central" in d2["text"]
    assert not r2.json()["draft"].get("description")

    # Latest updates resolves pending_news when answered with zone.
    c_news = (await client.post("intake/sessions")).json()["chat"]
    rn1 = await client.post(
        f"intake/sessions/{c_news}/messages",
        json=dict(text="latest updates", version=0),
    )
    assert rn1.status_code == 200
    assert (await events_for(client, c_news))[-1]["payload"]["mode"] == "news"
    rn2 = await client.post(
        f"intake/sessions/{c_news}/messages",
        json=dict(text="Central", version=0),
    )
    assert rn2.status_code == 200 and rn2.json()["news"]["zone"] == "Central"

    # Concrete report with zone drafts complaint instead of returning area status.
    c_bug, snap_bug = await session(client, "water leak in Central")
    assert snap_bug["draft"]["category"] == "water"
    assert snap_bug["draft"]["zone"] == "Central"
    assert (await events_for(client, c_bug))[-1]["payload"]["mode"] not in (
        "news",
        "region",
        "issues",
        "help",
        "report",
    )

    # Voice turn asking region status routes to region; risky voice turn stays restricted.
    c_v = (await client.post("intake/sessions")).json()["chat"]
    rv = await client.post(
        f"intake/sessions/{c_v}/messages",
        json=dict(text="Central status", smart="voice", version=0),
    )
    assert rv.status_code == 200 and rv.json()["region"]["zone"] == "Central"
    assert (await events_for(client, c_v))[-1]["payload"]["mode"] == "region"

    c_vr = (await client.post("intake/sessions")).json()["chat"]
    rvr = await client.post(
        f"intake/sessions/{c_vr}/messages",
        json=dict(text="मला धमकी दिली Central status", smart="voice", version=0),
    )
    assert rvr.status_code == 200 and rvr.json()["draft"]["risk"] is True
    assert (await events_for(client, c_vr))[-1]["payload"]["mode"] != "region"


@needs_datasets
async def test_vague_intro_zone_then_problem(client):
    await activate(DATASETS, seed=True)
    await login(client, "citizen")
    for intro in [
        "report issue",
        "reporting issue",
        "i wanna report one issue",
        "I want to report an issue",
        "this photo",
        "There is a problem",
    ]:
        chat, snap = await session(client, intro)
        assert not snap["draft"].get("description")
        assert "what" in (await events_for(client, chat))[-1]["payload"]["text"].lower()
    for text in ["Nanded", "water is not coming from the tap", "5"]:
        r = await client.post(
            f"intake/sessions/{chat}/messages",
            json=dict(text=text, version=snap["version"]),
        )
        assert r.status_code == 200, r.text
        snap = r.json()
        if text == "Nanded":
            assert not snap["draft"].get("description")
            assert snap["draft"]["zone"] == "Nanded"
    d = snap["draft"]
    assert d["description"] == "water is not coming from the tap"
    assert (d["category"], d["zone"], d["affected"]) == ("C004", "Nanded", 5)
    assert not d.get("missing")
    _, direct = await session(client, "I want to report a collapsed bridge in Nanded")
    assert "collapsed bridge" in direct["draft"]["description"]


@needs_datasets
async def test_gps_upload_independent_of_vision_and_budget(client, monkeypatch):
    from services.api.app.privacy import unseal

    await activate(DATASETS, seed=True)
    await login(client)
    stream = io.BytesIO()
    meta = Image.Exif()
    meta[34853] = {1: "N", 2: (19, 9, 36), 3: "E", 4: (77, 18, 36)}
    Image.new("RGB", (64, 64), "blue").save(stream, "JPEG", exif=meta)
    raw = stream.getvalue()
    chat = (await client.post("intake/sessions")).json()["chat"]
    prefix = f"intake/sessions/{chat}/"
    body = dict(
        offset=0,
        data=base64.b64encode(raw).decode(),
        consent=True,
        mime="image/jpeg",
        size=len(raw),
        digest=hashlib.sha256(raw).hexdigest(),
    )
    done = (await client.put(prefix + "evidence", json=body)).json()
    assert done["geotag"] == {"lat": 19.16, "lon": 77.31, "zone": "Nanded"}
    assert done["draft"]["draft"]["missing"][0] == "description"
    assert (await client.put(prefix + "evidence", json=body)).json() == done
    prompts = [
        e["payload"]["text"]
        for e in await events_for(client, chat)
        if e["kind"] == "message.delta"
    ]
    assert len(prompts) == 1 and "What problem" in prompts[0]
    async with sessions() as db:
        row = await db.get(Upload, done["id"])
        assert not Image.open(
            io.BytesIO(unseal(row.encrypted, chat + row.digest))
        ).getexif()
        used = 1000 - await vision_module.remaining(db)
    monkeypatch.setenv("GEMINI_PHOTO_LIMIT", str(used + 2))
    monkeypatch.setenv("GEMINI_API_KEY", "mock")
    monkeypatch.setenv("VISION_PROVIDER", "gemini")
    calls = []

    async def fake(provider, blob, labels):
        calls.append(provider)
        assert not Image.open(io.BytesIO(blob)).getexif()
        if len(calls) == 1:
            raise vision_module.VisionError("model_unavailable")
        return dict(
            provider=provider,
            model="mock",
            summary="Broken road near a junction",
            confidence=0.93,
            suggested_category="c001",
        )

    monkeypatch.setattr(vision_module, "analyze", fake)
    url = prefix + "evidence/" + done["id"] + "/analyze"
    assert (await client.post(url, json={"consent": True})).status_code == 502
    snap = (
        await client.post(
            prefix + "messages",
            json=dict(version=done["draft"]["version"], text="this photo"),
        )
    ).json()
    assert snap["draft"]["lat"] == 19.16 and not snap["draft"]["description"]
    result = (await client.post(url, json={"consent": True})).json()
    assert result["missing"] == ["affected"]
    assert result["draft"]["draft"]["category"] == "C001"
    assert result["draft"]["draft"]["description"] == "Broken road near a junction"
    assert result["draft"]["draft"]["zone"] == "Nanded"
    assert (await client.post(url, json={"consent": True})).json()["cached"]
    second, other = await upload_png(client)
    assert (
        await client.post(
            second + "evidence/" + other + "/analyze", json={"consent": True}
        )
    ).status_code == 429
    assert len(calls) == 2
    assert (await client.get("http://test/health/models")).json()[
        "vision_active"
    ] == "off"
    await login(client, "second")
    assert (await client.put(prefix + "evidence", json=body)).status_code in (403, 404)


async def test_picker_metadata_and_existing_pin(client):
    stream = io.BytesIO()
    Image.new("RGB", (20, 20), "yellow").save(stream, "PNG")
    raw = stream.getvalue()
    chat = (await client.post("intake/sessions")).json()["chat"]
    path = f"intake/sessions/{chat}/evidence"
    body = dict(
        offset=0,
        data=base64.b64encode(raw).decode(),
        consent=True,
        mime="image/png",
        size=len(raw),
        digest=hashlib.sha256(raw).hexdigest(),
        lang="mr",
        photo_gps={"lat": 19.16, "lon": 77.31},
    )
    saved = (await client.put(path, json=body)).json()
    assert saved["draft"]["draft"]["lat"] == 19.16
    assert "फोटो" in (await events_for(client, chat))[-1]["payload"]["text"]
    other, _ = await session(client, "Water leak", lat=19.17, lon=77.32)
    done = (await client.put(f"intake/sessions/{other}/evidence", json=body)).json()
    assert done["draft"]["draft"]["lat"] == 19.17
    outside = (await client.post("intake/sessions")).json()["chat"]
    body["photo_gps"]["lat"] = 35
    rejected = (
        await client.put(f"intake/sessions/{outside}/evidence", json=body)
    ).json()
    assert rejected["complete"] and rejected["geotag"] is None


@needs_datasets
async def test_complete_turn_pii_policy_and_private_trace(client):
    from services.api.app.graph import run_graph

    await activate(DATASETS, seed=True)
    try:
        await login(client)
        chat, state = await session(
            client,
            "Water leak in Nanded affecting 5 people. Call 9876543210 or test@example.invalid",
        )
        d = state["draft"]
        assert d["policy_version"] == "V1"
        assert set(d["entities"]) == {"[PHONE_1]", "[EMAIL_1]"}
        assert "9876543210" not in str(state)
        assert "test@example.invalid" not in str(await events_for(client, chat))
        receipt = (
            (
                await client.post(
                    f"intake/sessions/{chat}/confirm",
                    json=dict(
                        version=state["version"], operation=str(uuid4()), confirm=True
                    ),
                )
            )
            .raise_for_status()
            .json()
        )
        assert receipt["masked_count"] == 2
        async with sessions() as db:
            assert (await db.get(Chat, chat)).vault is None
        result = await run_graph(receipt["ref"], 1)
        assert result["privacy"]["value"]["masked_count"] == 2
        assert result["policy_version"] == "V1"
        assert result["decision"] == d["policy_gate"]
        assert "9876543210" not in str(result)
        assert "test@example.invalid" not in str(result)
    finally:
        await activate(seed=True)
