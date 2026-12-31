import base64

from sqlalchemy import select
from test_api import client as client
from test_api import intent, login

from services.api.app.db import Audit, Case, Chat, sessions
from services.api.app.nanded_demo import activate_demo
from services.api.app.privacy import unseal


def call(**changes):
    return (
        dict(
            owner_account="citizen",
            read_back=True,
            lang="mr",
            zone="Nanded",
            locality="बाजार चौक",
            problem="पाणी येत नाही 9876543210",
            affected=5,
            urgency="high",
            role="neighbour",
            on_behalf_of="आशा",
        )
        | changes
    )


async def test_assisted_call_and_owner(client):
    await activate_demo()
    result = await client.post("helpline/draft", json=call())
    assert result.status_code == 200, result.text
    entry = result.json()
    chat, draft = entry["chat"], entry["draft"]
    assert entry["version"] == 1 and not entry.get("ref")
    assert draft["category"] == "C004" and draft["lang"] == "mr"
    assert "9876543210" not in result.text and "बाजार चौक" in draft["description"]
    assert draft["channel"] == "helpline_sim"
    assert draft["filed_by"] == {"helper": True, "role": "neighbour"}
    assert "on_behalf_of" not in draft
    async with sessions() as db:
        sealed = (await db.get(Chat, chat)).draft["on_behalf_of"]
        assert (
            unseal(base64.b64decode(sealed), "helpline:name:" + chat).decode() == "आशा"
        )
        assert not await db.scalar(select(Case).where(Case.chat == chat))
        logs = list(await db.scalars(select(Audit.decision).where(Audit.trace == chat)))
        assert "आशा" not in str(logs) and sealed not in str(logs)
        assert any(log.get("filed_by") == draft["filed_by"] for log in logs)
    path = f"intake/sessions/{chat}/"
    edit = {
        key: draft[key]
        for key in ("description", "category", "zone", "urgency", "affected")
    }
    edit.update(version=1, affected=6)
    assert (await client.put(path + "draft", json=edit)).is_success
    ref = (await client.post(path + "confirm", json=intent(2))).json()["ref"]
    assert ref.startswith("CR-")
    async with sessions() as db:
        case = await db.scalar(select(Case).where(Case.chat == chat))
        assert case.owner == "citizen"
        assert case.details["on_behalf_of"] == sealed
        for field in ("channel", "filed_by"):
            assert case.details[field] == draft[field]
    await login(client, "second")
    assert (
        await client.post(f"grievances/{ref}/confirm-resolution", json=intent())
    ).status_code == 404


async def test_call_before_yes_is_stateless(client, monkeypatch):
    await activate_demo()
    async with sessions() as db:
        before = set(await db.scalars(select(Chat.id)))
    monkeypatch.setenv("WHISPER_PATH", "local")
    monkeypatch.setenv("VOICE_PROVIDER", "local")
    monkeypatch.setattr("services.api.app.chat.validate_audio_duration", lambda _: 2)
    monkeypatch.setattr(
        "services.api.app.chat.transcribe",
        lambda blob, lang, problem: "पाणी येत नाही" if lang == "mr" and problem else "",
    )
    files = {"file": ("answer.m4a", b"test", "audio/mp4")}
    assert (await client.post("helpline/audio", files=files)).status_code == 415
    voice = await client.post(
        "helpline/audio?consent=true&lang=mr&problem=true", files=files
    )
    assert voice.json()["transcript"] == "पाणी येत नाही"
    preview = await client.post(
        "helpline/preview", json={k: call()[k] for k in ("problem", "locality")}
    )
    assert preview.is_success and "9876543210" not in preview.text
    for changes in (
        dict(read_back=False),
        dict(zone="Mumbai"),
        dict(role=None),
        dict(on_behalf_of=None),
        dict(on_behalf_of="आशा पाटील"),
        dict(owner_account="second"),
    ):
        assert (
            await client.post("helpline/draft", json=call(**changes))
        ).status_code in (403, 422)
    async with sessions() as db:
        assert before == set(await db.scalars(select(Chat.id)))
    result = await client.post(
        "helpline/draft", json=call(role=None, on_behalf_of=None)
    )
    assert result.json()["draft"]["filed_by"] == {"helper": False, "role": None}
