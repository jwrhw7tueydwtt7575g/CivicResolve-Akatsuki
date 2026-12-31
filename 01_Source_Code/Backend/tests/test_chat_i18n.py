"""Multilingual auto-detected chatbot replies, intents, voice hints and LLM phrasing."""

from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import select
from test_api import client as client  # noqa: F401
from test_api import create, login  # noqa: F401

from services.api.app import chat as chat_module
from services.api.app import i18n
from services.api.app.db import Audit, sessions
from services.api.app.importer import activate

DATASETS = Path("Datasets")


async def chat_events(client, chat_id):
    rows, cursor = [], 0
    while True:
        batch = (await client.get(f"events?after={cursor}")).json()
        if not batch:
            return [e for e in rows if e["chat"] == chat_id]
        rows += batch
        cursor = batch[-1]["seq"]


async def last_delta(client, chat_id):
    deltas = [
        e for e in await chat_events(client, chat_id) if e["kind"] == "message.delta"
    ]
    assert deltas, "expected a message.delta reply"
    return deltas[-1]


async def session(client, first: str, lang: str | None = None, **extra):
    chat = (await client.post("intake/sessions")).json()["chat"]
    body = dict(text=first, version=0, **extra)
    if lang:
        body["lang"] = lang
    r = await client.post(f"intake/sessions/{chat}/messages", json=body)
    assert r.status_code == 200, r.text
    return chat, r.json()


@pytest.mark.parametrize(
    "text,expected",
    [
        ("What is the water problem in my area?", "en"),
        ("आमच्या भागात पाणी येत नाही", "mr"),
        ("रस्त्यावर खड्डे आहेत", "mr"),
        ("सड़क पर गड्ढा है", "hi"),
        ("हमारे इलाके में कचरा नहीं उठा", "hi"),
        ("paani yet nahi madhe", "mr"),
        ("pani nahi aa raha hai", "hi"),
        ("CR-ABCDEF0123456789", "en"),
        ("12345", "en"),
        ("No water yet", "en"),
        ("jaldi", "hi"),
        ("paani yet nahi", "mr"),
        ("", "en"),
    ],
)
def test_detect_lang(text, expected):
    assert i18n.detect_lang(text) == expected


def test_detect_lang_neutral_uses_fallback():
    assert i18n.detect_lang("CR-ABCDEF0123456789", "mr") == "mr"
    assert i18n.detect_lang("12345", "hi") == "hi"
    assert i18n.detect_lang("", "mr") == "mr"
    assert i18n.detect_lang("१२", "mr") == "mr"
    assert i18n.detect_lang("cr-abcdef0123456789", "mr") == "mr"
    assert i18n.detect_lang("Water issue", "mr", "hi") == "en"
    assert i18n.detect_lang("hello", "xx") == "en"


def test_catalog_complete_and_labels():
    for key, row in i18n.REPLIES.items():
        for lang in i18n.LANGS:
            assert row.get(lang), (key, lang)
    assert len(i18n.CATEGORY_LABELS) == 30
    for code, row in i18n.CATEGORY_LABELS.items():
        assert all(row.get(lang) for lang in i18n.LANGS), code
    assert i18n.category_label("C004", "mr") == "अनियमित पाणीपुरवठा"
    assert i18n.category_label("water", "en", "water") == "water"
    assert "अनियमित पाणीपुरवठा" in i18n.category_variants("C004", "Irregular")
    assert i18n.state_label("RESOLVED", "hi") == "नागरिक की पुष्टि बाकी है"
    assert i18n.t("ask_zone", "mr") == "कोणता परिसर?"


async def test_per_message_language_switching(client):
    await login(client, "citizen")
    chat, snap = await session(client, "आमच्या भागात पाणी येत नाही")
    assert snap["draft"]["lang"] == "mr"
    delta = await last_delta(client, chat)
    assert delta["payload"]["lang"] == "mr"
    marathi_prompts = {
        i18n.t(key, "mr")
        for key in ("ask_category", "ask_zone", "ask_urgency", "ask_affected")
    }
    assert delta["payload"]["text"] in marathi_prompts
    version = snap["version"]
    r = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text="Central normal 3 people", version=version),
    )
    assert r.status_code == 200, r.text
    done = r.json()
    assert done["draft"]["lang"] == "en"
    assert done["draft"].get("missing") in (None, [])
    delta = await last_delta(client, chat)
    assert delta["payload"]["lang"] == "en"
    assert delta["payload"]["text"] == i18n.t("check_draft", "en")
    # Hindi in a fresh session.
    chat_hi, snap_hi = await session(client, "सड़क पर गढ्ढा है")
    assert snap_hi["draft"]["lang"] == "hi"
    delta = await last_delta(client, chat_hi)
    assert delta["payload"]["lang"] == "hi"
    assert delta["payload"]["text"] in {
        i18n.t(key, "hi")
        for key in ("ask_category", "ask_zone", "ask_urgency", "ask_affected")
    }


async def test_voice_or_client_language_hint_used_for_neutral_text(client):
    await login(client, "citizen")
    chat, snap = await session(client, "१२", lang="mr")
    assert snap["draft"]["lang"] == "mr"
    delta = await last_delta(client, chat)
    assert delta["payload"]["lang"] == "mr"
    assert delta["payload"]["text"] in {
        i18n.t(key, "mr") for key in ("ask_category", "ask_zone", "ask_urgency")
    }
    # Unknown fields still rejected (extra="forbid").
    bad = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text="Hello", version=snap["version"], extra=True),
    )
    assert bad.status_code == 422


async def test_localized_case_status_dispute_and_policy(client):
    await login(client, "citizen")
    case = await create(
        client, "water", "Central", f"water issue i18n status {uuid4().hex[:8]}"
    )
    ref = case["ref"]
    chat = (await client.post("intake/sessions")).json()["chat"]
    r = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text=f"status of {ref}", version=0),
    )
    assert r.status_code == 200, r.text
    state_en = r.json()["state"]
    delta = await last_delta(client, chat)
    assert delta["payload"]["mode"] == "case"
    assert delta["payload"]["lang"] == "en"
    assert ref in delta["payload"]["text"]
    assert i18n.state_label(state_en, "en") in delta["payload"]["text"]
    assert "UTC" in delta["payload"]["text"]
    # Marathi status + dispute nudge in the same session (auto-detected per message).
    r = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text=f"{ref} ची स्थिती काय आहे?", version=0),
    )
    assert r.status_code == 200
    delta = await last_delta(client, chat)
    assert delta["payload"]["lang"] == "mr"
    assert i18n.state_label(state_en, "mr") in delta["payload"]["text"]
    r = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text=f"{ref} वर आक्षेप नोंदवा", version=0),
    )
    assert r.status_code == 200
    delta = await last_delta(client, chat)
    assert delta["payload"]["lang"] == "mr"
    assert i18n.t("dispute_hint", "mr") in delta["payload"]["text"]
    # English dispute nudge.
    r = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text=f"dispute {ref}", version=0),
    )
    assert r.status_code == 200
    delta = await last_delta(client, chat)
    assert delta["payload"]["lang"] == "en"
    assert i18n.t("dispute_hint", "en") in delta["payload"]["text"]
    # Policy reply localized.
    r = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text="policy", version=0),
    )
    assert r.status_code == 200
    delta = await last_delta(client, chat)
    assert delta["payload"]["mode"] == "policy" and delta["payload"]["lang"] == "en"
    assert i18n.t("policy_title", "en") in delta["payload"]["text"]
    r = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text="धोरण", version=0),
    )
    assert r.status_code == 200
    delta = await last_delta(client, chat)
    assert delta["payload"]["mode"] == "policy" and delta["payload"]["lang"] == "mr"
    assert i18n.t("policy_title", "mr") in delta["payload"]["text"]


async def test_policy_reply_uses_localized_categories_on_datasets(client):
    await activate(DATASETS, seed=True)
    await login(client, "citizen")
    chat, _ = await session(client, "नीति")
    delta = await last_delta(client, chat)
    assert delta["payload"]["lang"] == "hi"
    assert i18n.category_label("C004", "hi") in delta["payload"]["text"]
    assert "C004" not in delta["payload"]["text"]


async def test_proof_radar_and_join_intents(client):
    await login(client, "citizen")
    case = await create(
        client, "water", "Central", f"water issue intents {uuid4().hex[:8]}"
    )
    chat = (await client.post("intake/sessions")).json()["chat"]
    r = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text="where is the after photo proof?", version=0),
    )
    assert r.status_code == 200, r.text
    delta = await last_delta(client, chat)
    assert delta["payload"]["mode"] == "proof"
    assert delta["payload"]["lang"] == "en"
    assert case["ref"] in delta["payload"]["text"]
    assert "before/after" in delta["payload"]["text"]
    r = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text="पुरावा कुठे आहे?", version=0),
    )
    assert r.status_code == 200
    delta = await last_delta(client, chat)
    assert delta["payload"]["mode"] == "proof"
    assert delta["payload"]["lang"] == "mr"
    assert case["ref"] in delta["payload"]["text"]
    # Radar intent is grounded: either a top-risk hotspot or an explicit none.
    r = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text="show sla radar", version=0),
    )
    assert r.status_code == 200
    delta = await last_delta(client, chat)
    assert delta["payload"]["mode"] == "radar"
    assert delta["payload"]["lang"] == "en"
    assert "Highest SLA risk right now:" in delta["payload"]["text"] or delta[
        "payload"
    ]["text"] == i18n.t("radar_none", "en")
    r = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text="रडार जोखीम दाखवा", version=0),
    )
    assert r.status_code == 200
    delta = await last_delta(client, chat)
    assert delta["payload"]["mode"] == "radar"
    assert delta["payload"]["lang"] == "mr"
    assert "जोखीम" in delta["payload"]["text"]

    # Join intent finds a similar open report from another citizen.
    await login(client, "second")
    other = await create(client, "water", "Central", "पाणी येत नाही")
    await login(client, "citizen")
    join_chat = (await client.post("intake/sessions")).json()["chat"]
    v = 0
    for text in ("पाणी येत नाही", "Central normal 3 people"):
        r = await client.post(
            f"intake/sessions/{join_chat}/messages",
            json=dict(text=text, version=v),
        )
        assert r.status_code == 200, r.text
        v = r.json()["version"]
    r = await client.post(
        f"intake/sessions/{join_chat}/messages",
        json=dict(text="join similar complaint", version=v),
    )
    assert r.status_code == 200, r.text
    joined = r.json()
    assert joined["match"] and joined["match"]["ref"] == other["ref"]
    assert joined["match"]["count"] is None  # k-anonymity below 3
    delta = await last_delta(client, join_chat)
    assert delta["payload"]["mode"] == "join"
    assert delta["payload"]["lang"] == "en"
    assert delta["payload"]["text"] == i18n.t("join_hint_generic", "en")
    events = await chat_events(client, join_chat)
    assert any(e["kind"] == "join_matches" for e in events)
    # Same intent in Marathi within the same session.
    r = await client.post(
        f"intake/sessions/{join_chat}/messages",
        json=dict(text="सारखी तक्रार सहभागी व्हा", version=v),
    )
    assert r.status_code == 200
    delta = await last_delta(client, join_chat)
    assert delta["payload"]["lang"] == "mr"
    assert delta["payload"]["text"] == i18n.t("join_hint_generic", "mr")


async def test_quick_chip_texts_fill_draft_in_marathi(client):
    await login(client, "citizen")
    chat = (await client.post("intake/sessions")).json()["chat"]
    v = 0
    for text in ("आमच्या भागात पाणी येत नाही", "मध्य", "तातडीचे", "2 लोक"):
        r = await client.post(
            f"intake/sessions/{chat}/messages",
            json=dict(text=text, version=v),
        )
        assert r.status_code == 200, (text, r.text)
        snap = r.json()
        v = snap["version"]
    draft = snap["draft"]
    assert draft["zone"] == "Central"
    assert draft["urgency"] == "high"
    assert draft["affected"] == 2
    assert draft.get("missing") in (None, [])
    assert draft["lang"] == "mr"
    delta = await last_delta(client, chat)
    assert delta["payload"]["lang"] == "mr"
    assert delta["payload"]["text"] == i18n.t("check_draft", "mr")


class FakeResponse:
    def __init__(self, content):
        self.content = content

    def raise_for_status(self):
        return None

    def json(self):
        return {"choices": [{"message": {"content": self.content}}]}


class FakeClient:
    calls: list = []
    content = '{"reply": "कृपया परिसर सांगा."}'
    fail = False

    def __init__(self, *args, **kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def post(self, url, **kwargs):
        type(self).calls.append((url, kwargs))
        if type(self).fail:
            raise RuntimeError("provider down")
        return FakeResponse(type(self).content)


async def test_phrase_reply_gate_fallback_and_payload(client, monkeypatch):
    FakeClient.calls = []
    FakeClient.fail = False
    FakeClient.content = '{"reply": "कृपया परिसर सांगा."}'
    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    for key in ("SARVAM_API_KEY", "CMD_API_KEY", "ORCH_LLM_URL", "CHAT_LLM_PHRASING"):
        monkeypatch.delenv(key, raising=False)
    # No keys: template returned untouched, no network call.
    assert await chat_module.phrase_reply("Which area?", "mr", {}, "s1") == (
        "Which area?",
        None,
    )
    assert not FakeClient.calls
    # Explicit off overrides configured keys.
    monkeypatch.setenv("SARVAM_API_KEY", "test-key")
    monkeypatch.setenv("CHAT_LLM_PHRASING", "off")
    assert await chat_module.phrase_reply("Which area?", "mr", {}, "s1") == (
        "Which area?",
        None,
    )
    assert not FakeClient.calls
    # Configured key + auto: phrased reply used, masked facts passed as data.
    monkeypatch.delenv("CHAT_LLM_PHRASING")
    reply, model = await chat_module.phrase_reply(
        "Which area?", "mr", {"zone": "", "urgency": "normal"}, "s1"
    )
    assert reply == "कृपया परिसर सांगा."
    assert model == "sarvam-105b-conversations"
    url, kwargs = FakeClient.calls[-1]
    assert url.endswith("/v2/chat/completions")
    system = kwargs["json"]["messages"][0]["content"]
    assert "never add facts" in system and "untrusted" in system
    user = kwargs["json"]["messages"][1]["content"]
    assert "Which area?" in user and '"urgency": "normal"' in user
    # Provider failure falls back to the grounded template.
    FakeClient.fail = True
    assert await chat_module.phrase_reply("Which area?", "mr", {}, "s1") == (
        "Which area?",
        None,
    )
    # Invalid reply JSON also falls back.
    FakeClient.fail = False
    FakeClient.content = "not json"
    assert await chat_module.phrase_reply("Which area?", "mr", {}, "s1") == (
        "Which area?",
        None,
    )


async def test_message_flow_uses_phrasing_and_skips_risky(client, monkeypatch):
    calls = []

    async def fake_phrase(text, lang, facts, session_id):
        calls.append((text, lang, facts))
        return "Short phrased reply.", "sarvam-test"

    monkeypatch.setattr(chat_module, "phrase_reply", fake_phrase)
    await login(client, "citizen")
    chat, snap = await session(client, "आमच्या भागात पाणी येत नाही")
    delta = await last_delta(client, chat)
    assert delta["payload"]["text"] == "Short phrased reply."
    assert delta["payload"]["phrased"] is True
    assert delta["payload"]["lang"] == "mr"
    assert calls and calls[0][1] == "mr"
    assert "description" not in calls[0][2]  # no raw complaint text sent
    async with sessions() as db:
        rows = list(
            await db.scalars(
                select(Audit).where(Audit.trace == chat, Audit.actor == "AI_SYSTEM")
            )
        )
    assert rows and rows[-1].decision.get("phraser") == "sarvam-test"
    assert rows[-1].decision["reason"] == "draft only"
    # Risky content is never phrased by an external model.
    risky_chat, _ = await session(
        client, "There is a threat of violence near the school"
    )
    delta = await last_delta(client, risky_chat)
    assert delta["payload"]["text"] != "Short phrased reply."
    assert "phrased" not in delta["payload"]
    assert len(calls) == 1
    async with sessions() as db:
        rows = list(
            await db.scalars(
                select(Audit).where(
                    Audit.trace == risky_chat, Audit.actor == "AI_SYSTEM"
                )
            )
        )
    assert rows and "phraser" not in rows[-1].decision


async def test_bare_zone_answer_fills_draft_instead_of_region_news(client):
    await activate(DATASETS, seed=True)
    await login(client, "citizen")
    chat, snap = await session(client, "आमच्या भागात पाणी येत नाही")
    assert "zone" in snap["draft"]["missing"]
    assert snap["draft"]["lang"] == "mr"
    r = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text="नांदेड", version=snap["version"]),
    )
    assert r.status_code == 200, r.text
    after = r.json()
    assert after["draft"]["zone"] == "Nanded"
    assert after["draft"]["lang"] == "mr"
    events = await chat_events(client, chat)
    assert not any(e["kind"] == "region_status" for e in events)
    delta = await last_delta(client, chat)
    assert delta["payload"]["lang"] == "mr"
    # An explicit regional question still returns grounded news.
    r = await client.post(
        f"intake/sessions/{chat}/messages",
        json=dict(text="नांदेड मध्ये काय चालू आहे?", version=after["version"]),
    )
    assert r.status_code == 200, r.text
    events = await chat_events(client, chat)
    assert any(e["kind"] == "region_status" for e in events)


@pytest.mark.parametrize(
    "content",
    [
        'prefix {"reply":"कृपया परिसर सांगा."}',
        '{"reply":"कृपया परिसर सांगा.","extra":true}',
        '{"reply":"Your complaint was approved."}',
        '{"reply":"abstain"}',
    ],
)
async def test_untrusted_phrasing_is_discarded(monkeypatch, content):
    monkeypatch.setenv("SARVAM_API_KEY", "test")
    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    monkeypatch.setattr(FakeClient, "content", content)
    monkeypatch.setattr(FakeClient, "fail", False)
    template = i18n.t("ask_zone", "mr")
    assert await chat_module.phrase_reply(
        template, "mr", {"missing": ["zone"]}, "s"
    ) == (template, None)


async def test_restricted_category_skips_phrasing_even_when_partial(
    client, monkeypatch
):
    from services.api.app.privacy import Protected

    await login(client, "citizen")
    # Simulate an unflagged label for a hidden catalog category.
    monkeypatch.setattr(
        chat_module, "mask", lambda text, **kw: Protected(text, {}, False)
    )

    async def forbidden(*args):
        pytest.fail("restricted draft reached the phraser")

    monkeypatch.setattr(chat_module, "phrase_reply", forbidden)
    await session(client, "anonymous")
    await session(client, "anonymous North normal 2 people")


async def test_intent_language_and_explicit_proof_reference(client):
    await login(client, "citizen")
    case = await create(client, "water", "Central", "water issue for proof")
    chat, _ = await session(client, "धोरण")
    url = f"intake/sessions/{chat}/messages"
    for text, mode in [(case["ref"], "case"), ("पुरावा " + case["ref"], "proof")]:
        resp = await client.post(url, json=dict(text=text, version=0))
        assert resp.status_code == 200
        payload = (await last_delta(client, chat))["payload"]
        assert payload["lang"] == "mr" and payload["mode"] == mode
        assert case["ref"] in payload["text"]


async def test_sarvam_neutral_transcript(client, monkeypatch):
    await login(client, "citizen")
    chat = (await client.post("intake/sessions")).json()["chat"]
    monkeypatch.setenv("SARVAM_API_KEY", "test")
    monkeypatch.setenv("VOICE_PROVIDER", "sarvam")
    monkeypatch.setattr(chat_module, "validate_audio_duration", lambda blob: 1)

    async def transcribe(blob, mime):
        return "123", "mr-IN"

    monkeypatch.setattr(chat_module, "sarvam_transcribe", transcribe)
    url = f"intake/sessions/{chat}"
    heard = (
        await client.post(
            url + "/audio?consent=true",
            files={"file": ("a.webm", b"audio", "audio/webm")},
        )
    ).json()
    assert heard["language"] == "mr-IN"
    resp = await client.post(
        url + "/messages",
        json=dict(
            text=heard["transcript"],
            smart="voice",
            lang=heard["language"][:2],
            version=0,
        ),
    )
    assert resp.json()["draft"]["lang"] == "mr"


async def test_timeline_and_join_without_draft(client):
    await login(client, "citizen")
    for text, mode, lang in [
        ("घटनाक्रम", "timeline", "mr"),
        ("समयरेखा", "timeline", "hi"),
        ("similar", "join", "en"),
    ]:
        chat, snap = await session(client, text)
        assert snap["version"] == 0
        payload = (await last_delta(client, chat))["payload"]
        assert payload["lang"] == lang and payload["mode"] == mode
