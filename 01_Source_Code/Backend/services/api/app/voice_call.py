"""Twilio Voice dial-in helpline for citizens without smartphones.

Flow:
  POST /helpline/voice           -> Language selection (<Gather>)
  POST /helpline/voice/language  -> Record complaint (<Record>)
  POST /helpline/voice/recorded  -> Transcribe (Sarvam / Whisper) + confirm (<Gather>)
  POST /helpline/voice/confirm   -> Create grievance reference + optional SMS receipt
  POST /helpline/voice/outbound  -> Trigger outbound call using TWILIO_TWIML_URL
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import logging
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from html import escape
from urllib.parse import quote
from uuid import NAMESPACE_URL, uuid5

import httpx
from argon2 import PasswordHasher
from fastapi import APIRouter, HTTPException, Request, Response
from sqlalchemy import select

from .api import AUTH
from .db import Case, Chat, User, sessions
from .domain import Confirm, Draft, audit, current, edit, pack_zones, require, submit
from .geo import detect_zone
from .lexicon import suggest
from .notification import send_sms

log = logging.getLogger("civic.voice_call")
router = APIRouter(prefix="/helpline/voice", tags=["helpline-voice"])

# Short-lived in-memory call drafts keyed by Twilio CallSid.
_PENDING_CALLS: dict[str, dict] = {}
_DRAFT_TTL = timedelta(minutes=20)

_LANG_MAP = {
    "1": "mr",
    "2": "hi",
    "3": "en",
}

_TWILIO_VOICE = {
    "mr": ("mr-IN", "Polly.Aditi"),
    "hi": ("hi-IN", "Polly.Aditi"),
    "en": ("en-IN", "Polly.Raveena"),
}

_PROMPTS = {
    "welcome": (
        "Welcome to CivicResolve Helpline. "
        "Marathi sathi ek daba. Hindi ke liye do dabaiye. For English, press three."
    ),
    "record": {
        "mr": "Bip nantar tumchi takrar aani thikan spasht pane sanga. Samplyavar hash daba.",
        "hi": "Beep ke baad apni shikayat aur sthan spasht roop se batayein. Samapt hone par hash dabayein.",
        "en": "After the beep, please state your complaint and location clearly. Press hash when finished.",
    },
    "no_audio": {
        "mr": "Aawaj aikoo ala nahi. Krupaya punha prayatna kara.",
        "hi": "Awaaz sunai nahi di. Kripya dubara koshish karein.",
        "en": "We could not capture your audio. Please try again.",
    },
    "confirm": {
        "mr": "Tumchi {cat} takrar nondavali aahe: {summary}. Pathavanyasathi ek daba. Punha record karanyasathi don daba.",
        "hi": "Aapki {cat} shikayat darj ki ja rahi hai: {summary}. Jama karne ke liye ek dabayein. Dubara record karne ke liye do dabayein.",
        "en": "We understood your {cat} complaint as: {summary}. Press 1 to submit, or press 2 to record again.",
    },
    "done": {
        "mr": "Dhanyawad. Tumcha sandarbh kramank aahe {ref}.",
        "hi": "Dhanyawad. Aapka sandarbh kramank hai {ref}.",
        "en": "Thank you. Your grievance reference number is {ref}.",
    },
}


def _twiml(inner: str) -> Response:
    xml = f'<?xml version="1.0" encoding="UTF-8"?><Response>{inner}</Response>'
    return Response(content=xml, media_type="application/xml")


def _say(text: str, lang: str = "en") -> str:
    language, voice = _TWILIO_VOICE.get(lang, _TWILIO_VOICE["en"])
    return f'<Say language="{language}" voice="{voice}">{escape(text)}</Say>'


def _cleanup_drafts() -> None:
    cutoff = datetime.now(timezone.utc) - _DRAFT_TTL
    stale = [
        k for k, v in _PENDING_CALLS.items() if v.get("created_at", cutoff) < cutoff
    ]
    for k in stale:
        _PENDING_CALLS.pop(k, None)
    while len(_PENDING_CALLS) >= 500:
        _PENDING_CALLS.pop(next(iter(_PENDING_CALLS)), None)


def _base_url(request: Request) -> str:
    configured = os.getenv("TWILIO_TWIML_URL", "").strip()
    if configured:
        # Use origin + base path if TWILIO_TWIML_URL points directly to /helpline/voice
        marker = "/helpline/voice"
        if marker in configured:
            return configured.split(marker, 1)[0].rstrip("/")
        return configured.rstrip("/")
    proto = request.headers.get("x-forwarded-proto", request.url.scheme)
    host = request.headers.get("x-forwarded-host", request.url.netloc)
    return f"{proto}://{host}".rstrip("/")


def _mask_phone(phone: str) -> str:
    digits = "".join(ch for ch in (phone or "") if ch.isdigit())
    if len(digits) < 4:
        return "unknown"
    return f"***{digits[-4:]}"


def _verify_twilio_signature(request: Request, form_data: dict[str, str]) -> bool:
    if (
        os.getenv("TWILIO_VALIDATE_SIGNATURE", "1") == "0"
        and os.getenv("MODE") == "development"
    ):
        return True
    token = os.getenv("TWILIO_AUTH_TOKEN", "")
    signature = request.headers.get("X-Twilio-Signature", "")
    if not token or not signature:
        return False
    url = str(request.url)
    if os.getenv("TWILIO_TWIML_URL", "").strip():
        url = _base_url(request) + request.url.path
        if request.url.query:
            url += "?" + request.url.query
    payload = url + "".join(f"{k}{form_data[k]}" for k in sorted(form_data.keys()))
    digest = hmac.new(token.encode(), payload.encode(), hashlib.sha1).digest()
    expected = base64.b64encode(digest).decode()
    return hmac.compare_digest(expected, signature)


async def _fetch_recording(recording_url: str) -> tuple[bytes, str]:
    sid = os.getenv("TWILIO_ACCOUNT_SID", "")
    token = os.getenv("TWILIO_AUTH_TOKEN", "")
    # Only send Basic credentials to this account's Twilio recordings.
    if (
        not token
        or not re.fullmatch(r"AC[0-9a-fA-F]{32}", sid)
        or not re.fullmatch(
            rf"https://api\.twilio\.com/2010-04-01/Accounts/{sid}/Recordings/RE[0-9a-fA-F]{{32}}(?:\.(?:mp3|wav))?",
            recording_url,
        )
    ):
        raise ValueError("Invalid Twilio recording source")
    url = (
        recording_url
        if recording_url.endswith((".mp3", ".wav"))
        else f"{recording_url}.mp3"
    )
    auth = (sid, token)
    async with httpx.AsyncClient(timeout=20, trust_env=False) as client:
        resp = await client.get(url, auth=auth)
        resp.raise_for_status()
        content_type = resp.headers.get("content-type", "audio/mpeg").split(";")[0]
        return resp.content, content_type


async def _transcribe_bytes(
    blob: bytes, content_type: str, lang: str
) -> tuple[str, str]:
    """Reuse existing Sarvam STT / local faster-whisper helpers from chat.py."""
    from .chat import sarvam_transcribe, transcribe

    voice_mode = os.getenv("VOICE_PROVIDER", "auto").lower()
    if os.getenv("SARVAM_API_KEY") and voice_mode in ("auto", "sarvam"):
        try:
            text, _ = await asyncio.wait_for(
                sarvam_transcribe(blob, content_type), timeout=14
            )
            if text and text.strip():
                return text.strip(), os.getenv("SARVAM_STT_MODEL", "saaras:v4")
        except Exception as exc:
            log.warning("sarvam STT failed during voice call; falling back: %s", exc)
    text = await asyncio.to_thread(transcribe, blob, lang, False)
    return (text or "").strip(), "faster-whisper-small"


@router.post("")
async def voice_welcome(request: Request):
    """Entry point for incoming Twilio Voice calls."""
    form = dict(await request.form())
    if not _verify_twilio_signature(request, form):
        raise HTTPException(status_code=403, detail="invalid twilio signature")
    base = _base_url(request)
    action = f"{base}/helpline/voice/language"
    inner = (
        f'<Gather numDigits="1" timeout="8" action="{escape(action)}" method="POST">'
        f"{_say(_PROMPTS['welcome'], 'en')}"
        "</Gather>"
        f'<Redirect method="POST">{escape(action)}</Redirect>'
    )
    return _twiml(inner)


@router.post("/language")
async def voice_language(request: Request):
    """Handles language digit selection and starts complaint recording."""
    form = dict(await request.form())
    if not _verify_twilio_signature(request, form):
        raise HTTPException(status_code=403, detail="invalid twilio signature")
    digit = str(form.get("Digits", "3")).strip()
    lang = _LANG_MAP.get(digit, "en")
    base = _base_url(request)
    action = f"{base}/helpline/voice/recorded?lang={quote(lang)}"
    inner = (
        f"{_say(_PROMPTS['record'][lang], lang)}"
        f'<Record maxLength="90" timeout="5" finishOnKey="#" playBeep="true" '
        f'action="{escape(action)}" method="POST" />'
        f"{_say(_PROMPTS['no_audio'][lang], lang)}"
        f'<Redirect method="POST">{escape(base)}/helpline/voice</Redirect>'
    )
    return _twiml(inner)


@router.post("/recorded")
async def voice_recorded(request: Request, lang: str = "en"):
    """Downloads Twilio recording, transcribes it, and asks caller to confirm."""
    _cleanup_drafts()
    form = dict(await request.form())
    if not _verify_twilio_signature(request, form):
        raise HTTPException(status_code=403, detail="invalid twilio signature")
    lang = lang if lang in ("mr", "hi", "en") else "en"
    call_sid = str(form.get("CallSid", secrets.token_hex(6)))
    caller = str(form.get("From", ""))
    recording_url = str(form.get("RecordingUrl", "")).strip()
    base = _base_url(request)

    if not recording_url:
        inner = (
            f"{_say(_PROMPTS['no_audio'][lang], lang)}"
            f'<Redirect method="POST">{escape(base)}/helpline/voice/language</Redirect>'
        )
        return _twiml(inner)

    try:
        blob, content_type = await _fetch_recording(recording_url)
        transcript, provider = await _transcribe_bytes(blob, content_type, lang)
    except Exception as exc:
        log.warning("voice call transcription failed: %s", type(exc).__name__)
        transcript, provider = "", "unavailable"

    if not transcript:
        inner = (
            f"{_say(_PROMPTS['no_audio'][lang], lang)}"
            f'<Redirect method="POST">{escape(base)}/helpline/voice/language</Redirect>'
        )
        return _twiml(inner)

    from .db import Category, Department
    from .guard import extract
    from .privacy import mask

    async with sessions() as db:
        pack = await current(db)
        zone = detect_zone(transcript, await pack_zones(db, pack))
        active = set(
            await db.scalars(
                select(Category.code).join(Department).where(Department.pack == pack)
            )
        )
    category = suggest(extract(transcript), active)
    if not category or not zone or not form.get("CallSid"):
        return _twiml(
            f"{_say(_PROMPTS['record'][lang], lang)}"
            + f'<Redirect method="POST">{escape(base)}/helpline/voice</Redirect>'
        )
    summary = mask(extract(transcript)).text[:180]
    _PENDING_CALLS[call_sid] = {
        "lang": lang,
        "caller": caller,
        "masked_caller": _mask_phone(caller),
        "transcript": transcript[:2000],
        "zone": zone,
        "pack": pack,
        "category": category,
        "provider": provider,
        "created_at": datetime.now(timezone.utc),
    }

    action = f"{base}/helpline/voice/confirm?lang={quote(lang)}"
    prompt = _PROMPTS["confirm"][lang].format(cat=category, summary=summary)
    inner = (
        f'<Gather numDigits="1" timeout="10" action="{escape(action)}" method="POST">'
        f"{_say(prompt, lang)}"
        "</Gather>"
        f'<Redirect method="POST">{escape(action)}</Redirect>'
    )
    return _twiml(inner)


@router.post("/confirm")
async def voice_confirm(request: Request, lang: str = "en"):
    """Confirms submission, logs audit record, and optionally sends SMS reference."""
    form = dict(await request.form())
    if not _verify_twilio_signature(request, form):
        raise HTTPException(status_code=403, detail="invalid twilio signature")
    lang = lang if lang in ("mr", "hi", "en") else "en"
    call_sid = str(form.get("CallSid", ""))
    digit = str(form.get("Digits", "")).strip()
    base = _base_url(request)

    if digit != "1":
        _PENDING_CALLS.pop(call_sid, None)
        return _twiml(
            f'<Redirect method="POST">{escape(base)}/helpline/voice</Redirect>'
        )

    _cleanup_drafts()
    draft = _PENDING_CALLS.get(call_sid)
    if not call_sid or len(call_sid) > 100:
        raise HTTPException(422, "Missing call reference")
    operation = uuid5(NAMESPACE_URL, "civic:ivr:" + call_sid)
    chat_id = str(operation)
    async with sessions.begin() as db:
        saved = await db.scalar(select(Case).where(Case.chat == chat_id))
        if saved:
            spoken = " ".join(saved.id.replace("-", " "))
            return _twiml(
                _say(_PROMPTS["done"][lang].format(ref=spoken), lang) + "<Hangup/>"
            )
        if not draft or draft["pack"] != await current(db):
            return _twiml(
                f'<Redirect method="POST">{escape(base)}/helpline/voice</Redirect>'
            )
        # An unlinked caller cannot impersonate an existing account.
        owner = User(
            id="ivr-" + operation.hex,
            password=await asyncio.to_thread(
                PasswordHasher().hash, secrets.token_urlsafe(36)
            ),
            role="citizen",
        )
        db.add(owner)
        await db.flush()
        chat = Chat(
            id=chat_id,
            owner=owner.id,
            pack=draft["pack"],
            draft={"lang": draft["lang"], "channel": "voice"},
        )
        db.add(chat)
        await db.flush()
        await edit(
            db,
            owner,
            chat,
            Draft(
                version=0,
                description=draft["transcript"],
                zone=draft["zone"],
                category=draft["category"],
                urgency="unknown",
            ),
        )
        receipt = await submit(
            db,
            owner,
            chat,
            Confirm(operation=operation, confirm=True, version=chat.version),
        )
        ref = receipt["ref"]
        c = await db.get(Case, ref)
        audit(
            db,
            c,
            "HELPLINE_VOICE",
            "citizen confirmed via IVR key press",
            provider=draft["provider"],
        )
    _PENDING_CALLS.pop(call_sid, None)
    caller = draft.get("caller")
    if (
        caller
        and not c.restricted
        and os.getenv("TWILIO_VALIDATE_SIGNATURE", "1") != "0"
        and os.getenv("TWILIO_ACCOUNT_SID")
        and os.getenv("TWILIO_AUTH_TOKEN")
    ):
        try:
            await send_sms(caller, f"CivicResolve demo receipt {ref}")
        except Exception as exc:
            log.warning("IVR receipt unavailable: %s", type(exc).__name__)
    spoken_ref = " ".join(ref.replace("-", " "))
    inner = f"{_say(_PROMPTS['done'][lang].format(ref=spoken_ref), lang)}<Hangup/>"
    return _twiml(inner)


@router.post("/outbound")
async def trigger_outbound_call(request: Request, u=AUTH):
    """Initiate an outbound Twilio call pointing to TWILIO_TWIML_URL."""
    require(u.role in ("admin", "supervisor"), 403)
    body = await request.json()
    to_number = str(body.get("to", "")).strip()
    if not to_number:
        raise HTTPException(status_code=400, detail="missing 'to' phone number")
    sid = os.getenv("TWILIO_ACCOUNT_SID")
    token = os.getenv("TWILIO_AUTH_TOKEN")
    sender = os.getenv("TWILIO_FROM")
    twiml_url = os.getenv("TWILIO_TWIML_URL")
    if not (sid and token and sender and twiml_url):
        raise HTTPException(
            status_code=503, detail="twilio voice credentials not configured"
        )
    async with httpx.AsyncClient(timeout=10, trust_env=False) as client:
        resp = await client.post(
            f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Calls.json",
            auth=(sid, token),
            data={"From": sender, "To": to_number, "Url": twiml_url, "Method": "POST"},
        )
    if resp.status_code >= 300:
        raise HTTPException(status_code=502, detail="twilio call initiation failed")
    data = resp.json()
    return {"call_sid": data.get("sid"), "status": data.get("status")}
