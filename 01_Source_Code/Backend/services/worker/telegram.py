"""One private-chat long poller per bot. Never log Telegram URLs or message bodies."""

import asyncio
import logging
import os
from time import monotonic

import httpx
from fastapi import HTTPException
from sqlalchemy import select

from services.api.app.db import TelegramLink, TelegramOffset, sessions
from services.api.app.privacy import unseal
from services.api.app.telegram import next_notice, receive

log = logging.getLogger("telegram")
COMMANDS = {
    "start": "Help and privacy",
    "demo": "Start a separate synthetic demo",
    "link": "Link using your CivicResolve code",
    "new": "Start a new draft",
    "confirm": "Submit reviewed draft",
    "status": "Public progress by CR reference",
    "points": "Your verified repair points by locality",
    "stop": "Disconnect and stop notifications",
}


# Single polling replica. Bound per-peer work without keeping message text.
traffic: dict[int, tuple[float, int]] = {}


def limited(peer):
    now = monotonic()
    if len(traffic) > 2000:
        for k, (until, _) in list(traffic.items()):
            if until <= now:
                del traffic[k]
    until, count = traffic.get(peer, (0, 0))
    if now >= until:
        until, count = now + 60, 0
    traffic[peer] = (until, count + 1)
    return count >= 30


class DeliveryError(Exception):
    pass


async def call(client, method, **body):
    response = await client.post(method, json=body)
    if response.status_code == 403 and method == "sendMessage":
        raise PermissionError
    if response.status_code != 200 or not response.json().get("ok"):
        raise DeliveryError(response.status_code)
    return response.json()["result"]


async def send(client, peer, text):
    await call(
        client,
        "sendMessage",
        chat_id=peer,
        text=text[:4000],
        protect_content=True,
        link_preview_options={"is_disabled": True},
    )


async def handle(client, bot, update):
    msg = update.get("message", {})
    chat = msg.get("chat", {})
    sender = msg.get("from", {})
    peer = chat.get("id")
    text = msg.get("text", "").strip()
    reply = None
    async with sessions.begin() as db:
        offset = await db.get(TelegramOffset, bot, with_for_update=True)
        if offset and update["update_id"] < offset.position:
            return
        if not offset:
            offset = TelegramOffset(bot=bot)
            db.add(offset)
        offset.position = update["update_id"] + 1
        if (
            peer
            and chat.get("type") == "private"
            and peer == sender.get("id")
            and not sender.get("is_bot")
        ):
            if text != "/stop" and limited(peer):
                return
            try:
                async with db.begin_nested():
                    reply = await receive(db, peer, text)
            except HTTPException as exc:
                reply = {
                    404: "Unavailable or private.",
                    409: "Draft changed. Check CivicResolve or use /new.",
                }.get(exc.status_code, "Please check your input or use /new.")
            except Exception as exc:
                log.warning("Update failed (%s)", type(exc).__name__)
                reply = "Unable to process this message. Please try again."
    if reply:
        await send(client, peer, reply)


async def deliver(client, owner):
    async with sessions.begin() as db:
        link = await db.get(TelegramLink, owner, with_for_update=True)
        if link and link.address:
            notice = await next_notice(db, link)
            if notice:
                try:
                    await send(client, int(unseal(link.address, owner)), notice)
                except PermissionError:
                    await db.delete(link)


async def notifications(client):
    while True:
        try:
            async with sessions() as db:
                owners = list(
                    await db.scalars(
                        select(TelegramLink.owner).where(
                            TelegramLink.address.is_not(None)
                        )
                    )
                )
            for owner in owners:
                try:
                    await deliver(client, owner)
                except Exception as exc:
                    log.warning("Alert deferred (%s)", type(exc).__name__)
        except Exception as exc:
            log.warning("Alert scan failed (%s)", type(exc).__name__)
        await asyncio.sleep(3)


async def run(client):
    me = await call(client, "getMe")
    bot = me["username"]
    if bot != os.environ["TELEGRAM_USERNAME"]:
        raise DeliveryError("Bot identity mismatch")
    if (await call(client, "getWebhookInfo"))["url"]:
        raise DeliveryError("Existing webhook configured")
    await call(
        client,
        "setMyCommands",
        commands=[{"command": k, "description": v} for k, v in COMMANDS.items()],
    )
    print("Telegram ready @" + bot, flush=True)
    task = asyncio.create_task(notifications(client))
    try:
        while True:
            try:
                async with sessions() as db:
                    offset = await db.get(TelegramOffset, bot)
                updates = await call(
                    client,
                    "getUpdates",
                    offset=offset.position if offset else 0,
                    timeout=20,
                    allowed_updates=["message"],
                )
                for update in updates:
                    await handle(client, bot, update)
            except Exception as exc:
                log.warning("Polling interrupted (%s)", type(exc).__name__)
                await asyncio.sleep(5)
    finally:
        task.cancel()


async def main():
    logging.getLogger("httpx").setLevel(logging.WARNING)
    token = os.environ["TELEGRAM_BOT_TOKEN"]
    async with httpx.AsyncClient(
        base_url=f"https://api.telegram.org/bot{token}/", timeout=35
    ) as client:
        await run(client)


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except Exception as exc:
        raise SystemExit(f"Telegram startup failed ({type(exc).__name__})") from None
