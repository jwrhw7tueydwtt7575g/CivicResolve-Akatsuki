"""Citizen pairing and private Telegram chat. Tokens stay in the poller."""

import hmac
import os
import re
import secrets
from asyncio import to_thread
from datetime import timedelta
from uuid import uuid4

from argon2 import PasswordHasher
from fastapi import APIRouter
from sqlalchemy import func, select

from .api import AUTH, DB, confirm, key, start
from .chat import Message, message
from .community import VALUE, lineage
from .db import Case, Category, Chat, Event, RepairCheck, TelegramLink, User, now, utc
from .domain import Confirm, current, require
from .i18n import DEADLINE_NOTICES, category_label, state_label
from .participation import timeline
from .privacy import seal

router = APIRouter(prefix="/api/v1/telegram")
HELP = """CivicResolve • Nanded | Synthetic demo
English · मराठी · हिन्दी
Use fictional details only. Telegram receives your messages. Never send passwords or sensitive reports.
/demo — start a separate demo account
/link CODE — connect your citizen account using Telegram settings in CivicResolve
/new — new draft
/confirm — submit the reviewed draft
/status CR-… — public progress
/points — your verified repair points by locality
/stop — disconnect and stop alerts"""
READY = """Connected. Public-case alerts are on. Send a civic issue in English, मराठी or हिन्दी. Try “Water supply problem in Nanded normal 2 people”. Use fictional details only. Use /stop to disconnect."""
PRIVATE = "Please use CivicResolve directly for sensitive reports. No submission made."


def digest(value):
    return hmac.new(key().encode(), value.encode(), "sha256").hexdigest()


@router.get("")
async def connection(db=DB, u=AUTH):
    require(u.role == "citizen", 403)
    link = await db.get(TelegramLink, u.id)
    return {
        "connected": bool(link and link.peer),
        "bot": os.getenv("TELEGRAM_USERNAME", ""),
    }


@router.post("/code")
async def pairing(db=DB, u=AUTH):
    require(u.role == "citizen", 403)
    require(os.getenv("TELEGRAM_USERNAME"), 503)
    link = await db.get(TelegramLink, u.id, with_for_update=True)
    require(not link or not link.peer, 409, "Already connected")
    if not link:
        link = TelegramLink(owner=u.id)
        db.add(link)
    link.cursor = await db.scalar(select(func.max(Event.seq))) or 0
    code = secrets.token_urlsafe(18)
    link.code = digest("code:" + code)
    link.expires = now() + timedelta(minutes=5)
    return {"code": code}


@router.post("/unlink")
async def unlink(db=DB, u=AUTH):
    require(u.role == "citizen", 403)
    link = await db.get(TelegramLink, u.id, with_for_update=True)
    if link:
        await db.delete(link)
    return {"connected": False}


async def receive(db, peer_id, text):
    peer = digest("peer:" + str(peer_id))
    link = await db.scalar(
        select(TelegramLink).where(TelegramLink.peer == peer).with_for_update()
    )
    cmd, _, arg = text.strip().partition(" ")
    cmd = cmd.lower()
    if not text or cmd in ("/start", "/help"):
        return HELP
    if cmd == "/stop":
        if link:
            await db.delete(link)
        return "Disconnected. Alerts stopped."
    if cmd in ("/link", "/demo"):
        if link:
            return "Already connected. Use /stop before switching accounts."
        if cmd == "/demo":
            if os.getenv("MODE") != "development":
                return HELP
            # No usable password or login on other clients.
            user = User(
                id="tg." + uuid4().hex,
                role="citizen",
                password=await to_thread(
                    PasswordHasher().hash, secrets.token_urlsafe(32)
                ),
            )
            db.add(user)
            await db.flush()
            link = TelegramLink(owner=user.id)
            db.add(link)
        else:
            link = await db.scalar(
                select(TelegramLink)
                .where(TelegramLink.code == digest("code:" + arg.strip()))
                .with_for_update()
            )
            if not link or not link.expires or utc(link.expires) <= now() or link.peer:
                return "Invalid or expired code. Request a new code in CivicResolve."
        link.peer = peer
        link.address = seal(str(peer_id).encode(), link.owner)
        link.code = link.expires = None
        link.cursor = await db.scalar(select(func.max(Event.seq))) or 0
        return READY
    if not link:
        return HELP
    user = await db.get(User, link.owner)
    require(user and user.role == "citizen", 403)
    if cmd == "/points":
        rows = await db.execute(
            select(RepairCheck.zone, func.sum(VALUE))
            .join(Case, Case.id == RepairCheck.ref)
            .where(
                await lineage(db, await current(db), Case.pack),
                RepairCheck.owner == user.id,
                RepairCheck.award.is_not(None),
            )
            .group_by(RepairCheck.zone)
            .order_by(RepairCheck.zone)
        )
        label = {"mr": "पडताळलेले गुण", "hi": "सत्यापित अंक"}.get(
            link.lang, "Verified points"
        )
        return (
            label
            + "\n"
            + ("\n".join(f"{zone} · {points}" for zone, points in rows) or "0")
        )
    if cmd == "/new":
        link.chat = link.preview = None
        return "New draft. Describe the issue and area."
    if cmd == "/status":
        ref = arg.strip().upper()
        if not re.fullmatch("CR-[A-F0-9]{16}", ref):
            return "Use /status CR-…"
        steps = await timeline(ref, db)
        return ref + "\n" + "\n".join(s["stage"] for s in steps[-8:])
    if cmd == "/confirm":
        if not link.chat or not link.preview:
            return "Review a complete draft first."
        result = await confirm(
            link.chat,
            Confirm(confirm=True, operation=uuid4(), version=link.preview),
            db,
            user,
        )
        link.chat = link.preview = None
        return "Demo submitted • " + result["ref"] + "\n/status " + result["ref"]
    if cmd.startswith("/") or not 1 <= len(text) <= 2000:
        return HELP
    if re.search(r"CR-[A-F0-9]{16}", text, re.I):
        return "Use /status CR-… for public updates."
    if not link.chat:
        link.chat = (await start(db, user))["chat"]
    chat = await db.get(Chat, link.chat)
    if "affected" in (chat.draft.get("missing") or []) and text.isdecimal():
        if len(text) > 3 or int(text) == 0:
            return "Enter 1–999 people."
        unit = {"mr": "लोक", "hi": "लोग"}.get(link.lang, "people")
        text = f"{int(text)} {unit}"
    if len(text) < 2:
        return "Please describe the issue in a few words."
    link.preview = None
    await message(chat.id, Message(text=text, version=chat.version), db, user)
    reply = await db.scalar(
        select(Event)
        .where(Event.chat == chat.id, Event.kind == "message.delta")
        .order_by(Event.seq.desc())
        .limit(1)
    )
    draft = chat.draft
    if draft.get("risk"):
        link.chat = None
        return PRIVATE
    link.lang = draft.get("lang") or "en"
    answer = reply.payload["text"] if reply else "Continue in CivicResolve."
    if draft.get("category") and not draft.get("missing") and chat.version:
        link.preview = chat.version
        answer += (
            "\n\n"
            + str(draft.get("description", ""))
            + "\n"
            + category_label(draft["category"], link.lang)
            + f" · {draft['zone']} · {draft['urgency']} · {draft['affected']}"
            + "\n/confirm — submit this draft • /new — start over"
        )
    return answer


async def next_notice(db, link):
    rows = await db.execute(
        select(Event)
        .join(Case, Case.chat == Event.chat)
        .join(Category, Case.category == Category.id)
        .where(
            Event.seq > link.cursor,
            Event.owner == link.owner,
            Case.owner == link.owner,
            ~Case.restricted,
            ~Category.hidden,
            ~Category.sensitive,
            Event.kind.in_(
                ["status", "case.message", "case.escalated", "receipt", "eta"]
            ),
        )
        .order_by(Event.seq)
        .limit(100)
    )
    for event in rows.scalars():
        data = event.payload
        link.cursor = event.seq
        if event.kind == "case.message" and data.get("sender") not in (
            "officer",
            "supervisor",
            "reviewer",
        ):
            continue
        if event.kind == "receipt" and data.get("kind") not in DEADLINE_NOTICES:
            continue
        if not re.fullmatch(r"CR-[A-F0-9]{16}", data.get("ref") or ""):
            continue
        labels = {
            "case.message": (
                "Officer replied",
                "अधिकाऱ्यांचे उत्तर आले",
                "अधिकारी ने जवाब दिया",
            ),
            "status": ("Case updated", "तक्रार अद्यतनित", "शिकायत अपडेट हुई"),
            "case.escalated": ("Escalated", "वरिष्ठांकडे पाठवली", "वरिष्ठ को भेजी"),
            "receipt": ("Deadline alert", "मुदतीची सूचना", "समय सीमा सूचना"),
            "eta": ("Estimate updated", "अंदाज बदलला", "अनुमान बदला"),
        }
        title = (
            DEADLINE_NOTICES[data["kind"]]
            if event.kind == "receipt"
            else labels[event.kind]
        )[{"mr": 1, "hi": 2}.get(link.lang, 0)]
        if event.kind == "status" and data.get("state") in {
            "ASSIGNED",
            "TRIAGED",
            "IN_PROGRESS",
            "HUMAN_REVIEW",
            "CLOSED",
            "REOPENED",
            "RESOLVED",
        }:
            title = state_label(data["state"], link.lang)
        return f"CivicResolve demo • {title}\n/status {data['ref']}"
