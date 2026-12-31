import json
from datetime import timedelta
from uuid import uuid4

import httpx
from sqlalchemy import select
from test_api import client as client
from test_api import create, drain, login

from services.api.app.db import Event, TelegramLink, now, sessions
from services.worker.telegram import deliver, handle


def update(index, text, peer=7701, kind="private"):
    return {
        "update_id": index,
        "message": {
            "text": text,
            "chat": {"id": peer, "type": kind},
            "from": {"id": peer},
        },
    }


async def test_telegram_bridge(client, monkeypatch):
    monkeypatch.setenv("TELEGRAM_USERNAME", "test_bot")
    # Workers process all queued cases, including earlier tests. Give this
    # subscriber an independent inbox instead of assuming eight polls suffice.
    owner = "bridge_" + uuid4().hex
    auth = await client.post("signup", json={"account": owner, "password": uuid4().hex})
    auth.raise_for_status()
    token = "Bearer " + auth.json()["token"]
    client.headers["authorization"] = token
    sent = []

    def respond(req):
        assert req.url.path.endswith("/sendMessage")
        sent.append(json.loads(req.content))
        return httpx.Response(200, json={"ok": True, "result": {}})

    async with httpx.AsyncClient(
        base_url="https://telegram.invalid/", transport=httpx.MockTransport(respond)
    ) as bot:
        code = (await client.post("telegram/code", json={})).json()["code"]
        bot_id = str(uuid4())

        async def post(i, text, peer=7701, kind="private"):
            await handle(bot, bot_id, update(i, text, peer, kind))
            if sent:
                return sent[-1]["text"]

        await post(1, "/link " + code, kind="group")
        assert not sent
        assert "Connected" in await post(2, "/link " + code)
        assert "Invalid" in await post(3, "/link " + code, 7702)
        assert (await client.get("telegram")).json()["connected"]
        assert "complete draft" in await post(4, "/confirm")
        assert "area" in (await post(5, "No water")).lower()
        assert "/confirm" not in await post(6, "Central normal")
        assert "/confirm" in await post(7, "2")
        receipt = await post(8, "/confirm")
        assert "CR-" in receipt
        ref = receipt.split()[-1]
        n = len(sent)
        await post(8, "/confirm")
        assert len(sent) == n
        assert ref in (await client.get("grievances")).text
        assert "Submitted" in await post(9, "/status " + ref)
        await drain()
        await login(client, "officer")
        assert (await client.post("telegram/code", json={})).status_code == 403
        assert (
            await client.post(
                "officer/" + ref + "/messages",
                json={"operation": str(uuid4()), "text": "This is a private note"},
            )
        ).is_success
        # Drain through the actual reply sequence. Every poll must advance,
        # and the final notice must correspond to this specific complaint.
        async with sessions() as db:
            reply = await db.scalar(
                select(Event.seq).where(
                    Event.owner == owner, Event.kind == "case.message"
                )
            )
            cursor = (await db.get(TelegramLink, owner)).cursor
        assert reply and reply > cursor
        while cursor < reply:
            await deliver(bot, owner)
            async with sessions() as db:
                advanced = (await db.get(TelegramLink, owner)).cursor
            assert advanced > cursor
            cursor = advanced
        assert ref in sent[-1]["text"]
        assert sent[-1]["chat_id"] == 7701
        assert "Officer replied" in sent[-1]["text"] and "private note" not in str(sent)
        n = len(sent)
        await deliver(bot, owner)
        assert len(sent) == n
        client.headers["authorization"] = token
        private = await create(client, "harassment", "Central", "private report")
        async with sessions.begin() as db:
            db.add(
                Event(
                    owner=owner,
                    chat=private["chat"],
                    kind="case.message",
                    trace="hidden",
                    payload={"sender": "officer", "ref": private["ref"]},
                )
            )
        await deliver(bot, owner)
        assert len(sent) == n
        assert "private" in await post(10, "/status " + private["ref"])
        assert "stopped" in await post(11, "/stop")
        assert not (await client.get("telegram")).json()["connected"]
        expired = (await client.post("telegram/code", json={})).json()["code"]
        async with sessions.begin() as db:
            link = await db.get(TelegramLink, owner)
            link.expires = now() - timedelta(seconds=1)
        assert "Invalid" in await post(12, "/link " + expired)
        await client.post("telegram/unlink", json={})
        assert "Connected" in await post(13, "/demo")
        async with sessions() as db:
            assert (
                await db.scalar(
                    select(TelegramLink.owner).where(TelegramLink.peer.is_not(None))
                )
            ).startswith("tg.")
        assert "Verified points" in await post(14, "/points")
        await post(15, "/stop")


async def test_nanded_telegram_demo(client):
    from services.api.app.importer import activate
    from services.api.app.nanded_demo import activate_demo
    from services.api.app.telegram import receive

    await activate_demo()

    async def chat(text):
        async with sessions.begin() as db:
            return await receive(db, 9901, text)

    try:
        assert "Connected" in await chat("/demo")
        assert "/confirm" in await chat(
            "Water supply problem in Nanded normal 2 people"
        )
        ref = (await chat("/confirm")).split()[-1]
        assert ref.startswith("CR-")
        assert ref in await chat("/status " + ref)
        assert "complete draft" in await chat("/confirm")
        assert "sensitive" in await chat("harassment in Nanded normal 2 people")
        assert "complete draft" in await chat("/confirm")
        assert any(
            "\u0900" <= ch <= "\u097f" for ch in await chat("नांदेडमध्ये पाणी येत नाही")
        )
    finally:
        await chat("/stop")
        await activate(seed=True)


async def test_reply_after_filtered_page(client):
    from sqlalchemy import func

    from services.api.app.db import Case
    from services.api.app.telegram import next_notice

    ref = (await create(client))["ref"]
    async with sessions() as db:
        case = await db.get(Case, ref)
        cursor = await db.scalar(select(func.max(Event.seq)))
        link = TelegramLink(owner=case.owner, lang="en", cursor=cursor)

        def event(name, **data):
            return Event(
                owner=case.owner,
                chat=case.chat,
                trace=ref,
                kind=name,
                payload=dict(ref=ref, **data),
            )

        db.add_all(event("status", state="ASSIGNED") for _ in range(9))
        db.add_all(event("receipt", kind="work_order") for _ in range(100))
        reply = event("case.message", sender="officer")
        db.add(reply)
        await db.flush()
        for _ in range(9):
            assert "Assigned" in await next_notice(db, link)
        before = link.cursor
        assert await next_notice(db, link) is None
        assert before < link.cursor < reply.seq
        assert "Officer replied" in await next_notice(db, link)
        assert link.cursor == reply.seq
        assert await next_notice(db, link) is None
