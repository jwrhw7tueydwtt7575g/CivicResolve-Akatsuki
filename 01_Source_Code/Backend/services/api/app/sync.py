import asyncio
import base64
import hashlib
import io
import logging
import os
from datetime import datetime, timedelta
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from PIL import Image
from pydantic import Field
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError

from . import i18n, vision
from . import matches as matches_module
from . import urgency as triage
from .actions import resolution, status
from .api import AUTH, DB, authorized, catalog
from .chat import affected_count
from .db import Audit, Case, Chat, Support, Upload, User, now, sessions
from .domain import (
    Confirm,
    Draft,
    Input,
    audit,
    current,
    edit,
    emit,
    fingerprint,
    intake_context,
    owned,
    pack_zones,
    previous,
    require,
    scoped_chat,
    snapshot,
    submit,
)
from .geo import nearest_zone, protect_terms, valid_pin, zones_in_text
from .intake_text import needs_issue
from .privacy import mask, seal, unseal

router = APIRouter(prefix="/api/v1")
log = logging.getLogger("civic.sync")


class Push(Confirm):
    account: str
    local: UUID
    seq: int = Field(gt=0)
    created: datetime
    pack: str = Field(max_length=64)
    kind: Literal["submit", "dispute"]
    draft: Draft | None = None
    ref: str | None = None


@router.post("/sync/push")
async def push(body: Push, db=DB, u=AUTH):
    require(u.role == "citizen" and u.id == body.account)
    await db.get(User, u.id, with_for_update=True)
    serialized = body.model_dump()
    if body.draft and body.draft.selected_services is None:
        serialized["draft"].pop("selected_services", None)
    fp = fingerprint(serialized)
    if saved := await previous(db, u, body.operation, fp):
        return saved
    require(body.pack == await current(db), 409, "policy updated, review again")
    if body.kind == "dispute":
        require(body.ref and not body.draft, 422)
        return await resolution(db, await owned(db, u, body.ref), u, body, True, fp)
    d = body.draft
    require(
        d and d.version == body.version and d.affected and d.urgency != "unknown", 409
    )
    id = str(body.local)
    require(not await db.get(Chat, id), 409)
    chat = Chat(id=id, owner=u.id, pack=body.pack, version=d.version - 1)
    db.add(chat)
    await db.flush()
    try:
        await edit(db, u, chat, d.model_copy(update={"version": d.version - 1}))
        return await submit(db, u, chat, body, fp)
    except IntegrityError:
        # Two devices pushed the same local identifier concurrently.
        raise HTTPException(409, "conflict, retry") from None


class PhotoCoordinates(Input):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class Chunk(Input):
    photo_gps: PhotoCoordinates | None = None
    lang: Literal["en", "mr", "hi"] | None = None
    digest: str = Field(pattern="^[a-f0-9]{64}$")
    size: int = Field(gt=0, le=5000000)
    offset: int = Field(ge=0)
    data: str = Field(max_length=360000)
    mime: Literal["image/jpeg", "image/png"]
    consent: Literal[True]


def photo_coordinates(im):
    """Read GPS before JPEG re-encoding. Ignore absent, corrupt or non-local GPS."""
    try:
        gps = im.getexif().get_ifd(34853)

        def coordinate(key, hemispheres):
            ref = gps[key]
            if isinstance(ref, bytes):
                ref = ref.decode("ascii").rstrip("\x00")
            degrees, minutes, seconds = map(float, gps[key + 1])
            if ref not in hemispheres or not (
                0 <= degrees <= 180 and 0 <= minutes < 60 and 0 <= seconds < 60
            ):
                raise ValueError
            return (degrees + minutes / 60 + seconds / 3600) * (
                1 if ref == hemispheres[0] else -1
            )

        lat, lon = coordinate(1, ("N", "S")), coordinate(3, ("E", "W"))
        if valid_pin(lat, lon):
            return round(lat, 6), round(lon, 6)
    except Exception:
        # Corrupt optional metadata must not prevent a valid private attachment.
        return None


async def attach_to_draft(db, chat, coords, language, flagged=False):
    data = dict(chat.draft)
    if flagged:
        data["ai_review_required"] = True
        if data.get("policy_gate") != "RESTRICTED":
            data["policy_gate"] = "MANUAL"
    lang = language or data.get("lang") or "en"
    zones = await pack_zones(db, chat.pack)
    prompt = []
    if coords and data.get("lat") is None and not data.get("risk"):
        zone = nearest_zone(*coords, zones)
        if zone and (not data.get("zone") or data["zone"] == zone):
            data.update(
                lat=coords[0], lon=coords[1], zone=zone, location_precision="gps"
            )
            prompt.append(i18n.t("photo_pin", lang, zone=zone))
    if not data.get("category"):
        data["photo_unresolved"] = True
    if needs_issue(data.get("description"), zones):
        data["description"] = ""
        prompt.append(i18n.t("photo_issue", lang))
    if prompt or data != chat.draft:
        data.pop("impact", None)
        data.pop("_impact_key", None)
        if data.get("zone") != chat.draft.get("zone") or data.get(
            "description"
        ) != chat.draft.get("description"):
            data.pop("selected_services", None)
            data.pop("dept_clarification", None)
        data["lang"] = lang
        data["missing"] = [
            key
            for key in ("description", "category", "zone", "affected")
            if not data.get(key)
        ]
        if data != chat.draft:
            # Only a changed location or previously saved draft needs a new version.
            if flagged or chat.version or data.get("lat") is not None:
                chat.version += 1
            chat.draft = data
            await emit(db, chat, "draft", snapshot(chat))
        if prompt:
            await emit(
                db,
                chat,
                "message.delta",
                dict(text=" ".join(prompt), mode="photo", lang=lang),
            )


def upload_receipt(row, chat):
    result = dict(id=row.id, offset=row.offset, complete=row.complete)
    if row.complete:
        data = chat.draft
        result["ai_check"] = row.ai_check
        result["draft"] = snapshot(chat)
        result["geotag"] = (
            {key: data[key] for key in ("lat", "lon", "zone")}
            if data.get("lat") is not None and not data.get("risk")
            else None
        )
    return result


def normalize_upload(raw, mime):
    try:
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG"]) as im:
            if im.width * im.height > 12000000 or Image.MIME[im.format] != mime:
                raise ValueError
            im.load()
            coords = photo_coordinates(im)
            out = io.BytesIO()
            im.convert("RGB").save(out, "JPEG", quality=85)
            return out.getvalue(), coords
    except Exception:
        require(False, 422, "invalid image")


@router.put("/intake/sessions/{id}/evidence")
async def upload(id: str, body: Chunk, db=DB, u=AUTH):
    chat = await scoped_chat(db, u, id, finalize=True)
    require(
        not await db.scalar(select(Case.id).where(Case.chat == id))
        and not await db.scalar(select(Support.id).where(Support.chat == id)),
        409,
        "Evidence must precede submission",
    )
    # Expire abandoned attempts under the chat lock, including pre-fix partials.
    if body.offset == 0:
        await db.execute(
            delete(Upload).where(
                Upload.chat == id,
                ~Upload.complete,
                Upload.created < now() - timedelta(days=1),
            )
        )
    # Row lock serializes chunk appends on PostgreSQL; concurrent same-offset
    # chunks then retry with the advanced offset instead of double-appending.
    row = await db.scalar(
        select(Upload)
        .where(Upload.chat == id, Upload.digest == body.digest)
        .with_for_update()
    )
    scope = id + body.digest
    if not row:
        require(
            await db.scalar(select(func.count(Upload.id)).where(Upload.chat == id)) < 5,
            413,
        )
        row = Upload(
            owner=u.id,
            chat=id,
            digest=body.digest,
            size=body.size,
            mime=body.mime,
            offset=0,
            encrypted=seal(b"", scope),
        )
        db.add(row)
        await db.flush()
    require(row.owner == u.id and row.size == body.size and row.mime == body.mime, 409)
    if row.offset == body.offset and not row.complete:
        try:
            chunk = base64.b64decode(body.data, validate=True)
        except ValueError:
            require(False, 422)
        raw = unseal(row.encrypted, scope) + chunk
        require(len(chunk) > 0 and len(raw) <= body.size, 413)
        row.offset = len(raw)
        if row.offset == body.size:
            from .deepfake import screen

            try:
                require(hashlib.sha256(raw).hexdigest() == row.digest, 422)
                row.ai_check = await screen(raw)
                raw, coords = normalize_upload(raw, row.mime)
            except HTTPException as exc:
                # Earlier chunks committed independently. Return an error response
                # so the request transaction commits deletion of the partial row.
                await db.delete(row)
                return JSONResponse({"detail": exc.detail}, status_code=exc.status_code)
            db.add(
                Audit(
                    actor="AI_SYSTEM",
                    trace=id,
                    decision=dict(
                        reason="photo screening", evidence=[row.id], **row.ai_check
                    ),
                )
            )
            row.complete = True
            db.add(
                Audit(
                    actor=u.id,
                    trace=id,
                    decision=dict(
                        reason="evidence submitted",
                        rule=chat.pack,
                        evidence=[row.id],
                        outcome="Image accepted for review",
                        rationale="Image format and upload digest checked. Repair remains unverified.",
                    ),
                )
            )
            await emit(db, chat, "evidence", dict(id=row.id, verified=False))
            # Expo can return GPS separately when re-encoding a picked photo.
            gps = body.photo_gps
            if not coords and gps and valid_pin(gps.lat, gps.lon):
                coords = (round(gps.lat, 6), round(gps.lon, 6))
            await attach_to_draft(
                db, chat, coords, body.lang, row.ai_check["ai_generated"]
            )
        row.encrypted = seal(raw, scope)
    return upload_receipt(row, chat)


@router.get("/officer/{ref}/evidence")
async def evidence(ref: str, db=DB, u=AUTH):
    c, _ = await authorized(db, u, ref)
    audit(db, c, u.id, "evidence accessed")
    return [
        dict(
            id=r.id,
            verified=False,
            ai_check=r.ai_check,
            jpeg=base64.b64encode(unseal(r.encrypted, c.chat + r.digest)).decode(),
            ocr=unseal(r.ocr, c.chat + r.digest).decode() if r.ocr else None,
            hazard_flags=((r.analysis or {}).get("suggestion") or {}).get(
                "hazard_flags", []
            ),
        )
        for r in await db.scalars(
            select(Upload).where(Upload.chat == c.chat, Upload.complete)
        )
    ]


ocr_slot = asyncio.Semaphore(2)
vision_slot = asyncio.Semaphore(2)


def downscale_for_ocr(raw: bytes) -> bytes:
    # The OCR.space free tier accepts files up to 1 MB (per official docs);
    # keep a safety margin below it.
    if len(raw) <= 900_000:
        return raw
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    small = raw
    for limit, quality in ((1600, 82), (1200, 78), (900, 72), (700, 66)):
        scale = min(1.0, limit / max(im.size))
        buf = io.BytesIO()
        im.resize(
            (max(1, round(im.width * scale)), max(1, round(im.height * scale)))
        ).save(buf, "JPEG", quality=quality)
        small = buf.getvalue()
        if len(small) <= 900_000:
            return small
    return small


ocr_space = vision.ocr_space


class Analyze(Input):
    consent: Literal[True]


_URGENCY_RANK = {"low": 0, "normal": 1, "high": 2}


async def restrict_photo(db, chat, *, emit_draft: bool = True):
    """Submission may have committed while cloud analysis was in flight."""
    case = await db.scalar(select(Case).where(Case.chat == chat.id).with_for_update())
    if case and not case.restricted:
        case.restricted = True
        case.details = dict(case.details, risk=True)
        audit(db, case, "AI_SYSTEM", "photo requires restricted review")
        await status(db, case, "HUMAN_REVIEW")
    if not chat.draft.get("risk"):
        chat.draft = dict(chat.draft, risk=True)
        if emit_draft:
            chat.version += 1
            await emit(db, chat, "draft", snapshot(chat))


def _photo_preface(lang: str, summary: str, filled: bool) -> str:
    if summary:
        short = summary[:140].rstrip()
        if len(summary) > 140:
            short = short.rsplit(" ", 1)[0] if " " in short else short
            short = short.rstrip(".,;: ") + "..."
        elif short[-1:] not in (".", "?", "!", "।"):
            short += "."
        return i18n.t("from_photo", lang, summary=short)
    if filled:
        return i18n.t("from_photo_filled", lang)
    return ""


async def _apply_vision_to_draft(db, u, chat, provider, clean, labels):
    """Autofill only empty draft slots from masked photo analysis, then ask for what is missing."""
    existing = dict(chat.draft or {})
    cat_data = await catalog(db, u)
    codes = {i["code"] for i in cat_data["items"]}
    zones = {i["zone"] for i in cat_data["items"]}
    summary = (clean.get("summary") or "").strip()
    extracted = (clean.get("extracted_text") or "").strip()
    lang = existing.get("lang") or i18n.detect_lang(extracted or summary, fallback="en")
    risk = bool(existing.get("risk") or clean.get("risky"))

    existing_desc = str(existing.get("description") or "").strip()
    description = existing.get("description") or ""
    filled_desc = False
    if len(existing_desc) < 2 or needs_issue(existing_desc, zones):
        description = ""
        candidate_desc = (
            summary[:2000]
            if len(summary) >= 2
            else extracted[:500]
            if len(extracted) >= 2
            else ""
        )
        if candidate_desc and not needs_issue(candidate_desc, zones):
            description = candidate_desc
            filled_desc = True

    category = existing.get("category") or ""
    filled_cat = False
    suggested = clean.get("suggested_category") or ""
    unresolved = bool(existing.get("photo_unresolved"))
    if not category or unresolved:
        if suggested and suggested in labels and suggested in codes:
            category = suggested
            filled_cat = True
            unresolved = False
        elif provider == "gemini":
            unresolved = True
            category = vision.review_category(labels)

    zone = existing.get("zone") or ""
    filled_zone = False
    if not zone:
        found = zones_in_text(f"{extracted} {summary}", zones)
        if len(found) == 1:
            zone = next(iter(found))
            filled_zone = True

    affected = existing.get("affected")
    filled_affected = False
    if not affected:
        parsed_affected = affected_count(extracted) or affected_count(summary)
        if parsed_affected:
            affected = parsed_affected
            filled_affected = True

    missing = [
        k
        for k, v in [
            ("description", description),
            ("category", category),
            ("zone", zone),
            ("affected", affected),
        ]
        if not v
    ]
    if not missing and not any(
        i["code"] == category and i["zone"] == zone for i in cat_data["items"]
    ):
        missing = ["zone"]

    existing_urgency = existing.get("urgency")
    explicit_urgency = (
        existing_urgency in _URGENCY_RANK and "urgency_estimate" not in existing
    )
    urgency = existing_urgency or "unknown"
    estimate = None
    hint = (
        clean.get("urgency_hint")
        if clean.get("urgency_hint") in _URGENCY_RANK
        else None
    )
    if not explicit_urgency:
        triage_desc = " ".join(
            part
            for part in (description, " ".join(clean.get("hazard_flags") or []))
            if part
        ).strip()
        if len(triage_desc) >= 2:
            triage_draft = Draft(
                description=triage_desc[:2000],
                category=category if category in codes else "",
                zone=zone,
                urgency="unknown",
                affected=affected,
                version=chat.version,
                lat=existing.get("lat"),
                lon=existing.get("lon"),
                locality=existing.get("locality"),
                location_precision=existing.get("location_precision"),
            )
            est_level, est_meta = await triage.estimate(
                db, cat_data["pack"], triage_draft, risk
            )
            factors = list(est_meta["factors"])
            if hint:
                if _URGENCY_RANK[hint] > _URGENCY_RANK[est_level]:
                    urgency = hint
                else:
                    urgency = est_level
                if "photo" not in factors:
                    factors.append("photo")
            else:
                urgency = est_level
            estimate = dict(source=est_meta["source"], factors=factors)
        elif hint:
            urgency = hint
            estimate = dict(source="vision", factors=["photo"])

    filled_any = filled_desc or filled_cat or filled_zone or filled_affected
    has_desc = len(str(description).strip()) >= 2
    if not missing and has_desc:
        chat.draft = dict(
            chat.draft,
            risk=risk,
            lang=lang,
            category=category,
            photo_unresolved=unresolved,
        )
        d = Draft(
            description=str(description)[:2000],
            category=category,
            zone=zone,
            urgency=urgency,
            affected=affected,
            version=chat.version,
            lat=existing.get("lat"),
            lon=existing.get("lon"),
            locality=existing.get("locality"),
            location_precision=existing.get("location_precision"),
        )
        await edit(db, u, chat, d, estimate=estimate)
    else:
        chat.version += 1
        chat.pack = cat_data["pack"]
        draft = dict(
            description=str(description)[:2000],
            category=category if category in codes else "",
            zone=zone,
            urgency=urgency,
            affected=affected,
            lat=existing.get("lat"),
            lon=existing.get("lon"),
            locality=existing.get("locality"),
            location_precision=existing.get("location_precision"),
            **intake_context(existing, private=True),
            risk=risk,
            entities=list(existing.get("entities") or []),
            missing=missing,
            lang=lang,
            confidence=0,
        )
        if unresolved:
            draft["photo_unresolved"] = True
        if estimate:
            draft["urgency_estimate"] = estimate
        chat.draft = draft
        await emit(db, chat, "draft", snapshot(chat))

    candidates = []
    if not risk and not unresolved and category and zone:
        try:
            candidates = await matches_module.candidates(db, u, chat)
        except Exception:
            candidates = []
        if candidates:
            payload = dict(chat=chat.id, version=chat.version, matches=candidates)
            await emit(db, chat, "join_matches", payload)
            await emit(db, chat, "match_candidates", payload)

    if not has_desc and not any((category, zone, affected)):
        follow_up = i18n.t("fallback", lang)
    else:
        question = i18n.t(
            i18n.PROMPT_KEYS[missing[0]] if missing else "check_draft", lang
        )
        preface = _photo_preface(lang, summary, filled_any)
        follow_up = f"{preface} {question}".strip()
    if unresolved and provider == "gemini":
        follow_up = i18n.t("photo_unresolved", lang) + " " + follow_up
    await emit(
        db,
        chat,
        "message.delta",
        dict(text=follow_up, mode="vision", lang=lang, provider=provider),
    )
    return dict(
        draft=snapshot(chat),
        missing=missing,
        prompt=follow_up,
        matches=candidates,
    )


async def private_media(db, chat):
    from .db import Category, Department

    data = chat.draft
    if (
        data.get("risk")
        or data.get("policy_gate") == "RESTRICTED"
        or data.get("category") == "C017"
        or chat.pack != await current(db)
    ):
        return True
    if await db.scalar(select(Case.id).where(Case.chat == chat.id, Case.restricted)):
        return True
    if not data.get("category"):
        return False
    return bool(
        await db.scalar(
            select(Category.id)
            .join(Department)
            .where(
                Department.pack == chat.pack,
                Category.code == data["category"],
                Category.sensitive | Category.hidden,
            )
            .limit(1)
        )
    )


@router.post("/intake/sessions/{id}/evidence/{upload}/ocr")
async def ocr(id: str, upload: str, body: Analyze | None = None, db=DB, u=AUTH):
    chat = await scoped_chat(db, u, id)
    require(body and body.consent, 403, "consent required")
    require(vision.resolve_provider() == "ocr_space", 503, "OCR unavailable")
    row = await db.scalar(select(Upload).where(Upload.chat == id, Upload.id == upload))
    require(row and row.owner == u.id, 404)
    scope = id + row.digest
    if row.ocr is not None:
        # Results are cached per upload: the free tier allows 500 calls/day.
        return dict(id=row.id, text=unseal(row.ocr, scope).decode(), cached=True)
    require(
        not await private_media(db, chat),
        403,
    )
    raw = unseal(row.encrypted, scope)
    require(row.complete and raw, 409, "upload incomplete")
    db.add(
        Audit(
            actor=u.id,
            trace=id,
            decision=dict(
                reason="vision requested",
                provider="ocr_space",
                rule=chat.pack,
                evidence=[row.id],
                outcome="Consent recorded before external analysis",
            ),
        )
    )
    await db.commit()
    try:
        async with ocr_slot:
            text = await ocr_space(await asyncio.to_thread(downscale_for_ocr, raw))
    except Exception:
        require(False, 502, "OCR failed")
    await db.get(User, u.id, with_for_update=True)
    await db.refresh(chat, with_for_update=True)
    await db.refresh(row, with_for_update=True)
    if row.ocr is not None:
        return dict(id=row.id, text=unseal(row.ocr, scope).decode(), cached=True)
    zones = await pack_zones(db, chat.pack)
    protected = mask(text, protect=protect_terms(zones))
    masked = protected.text[:2000]
    row.ocr = seal(masked.encode(), scope)
    if protected.risky or protected.entities:
        await restrict_photo(db, chat)
    db.add(
        Audit(
            actor="AI_SYSTEM",
            trace=id,
            decision=dict(
                reason="ocr",
                rule=chat.pack,
                evidence=[row.id],
                model="ocr.space-engine-2",
                outcome="Masked text stored",
                risky=protected.risky,
                rationale="The uploader consented to recognition on this image.",
            ),
        )
    )
    await emit(db, chat, "ocr", dict(id=row.id, text=masked, risky=protected.risky))
    return dict(
        id=row.id,
        text=masked,
        risky=bool(protected.risky or protected.entities),
        cached=False,
        version=chat.version,
    )


@router.post("/intake/sessions/{id}/evidence/{upload}/analyze")
async def analyze_evidence(id: str, upload: str, body: Analyze, u=AUTH, auth_db=DB):
    """Optional photo analysis (off | ocr_space | gemini | auto).

    Explicit consent is required in the body. The database transaction is
    committed and closed before any external HTTPS request, then a new
    transaction stores the masked, schema-validated suggestion.
    """
    require(u.role == "citizen", 403)
    await auth_db.commit()
    provider = vision.resolve_provider()
    async with sessions() as db:
        chat = await scoped_chat(db, u, id)
        row = await db.scalar(
            select(Upload).where(Upload.chat == id, Upload.id == upload)
        )
        require(row and row.owner == u.id, 404)
        require(row.complete, 409, "upload incomplete")
        if row.analysis is not None:
            saved = dict(row.analysis)
            return dict(id=row.id, cached=True, **saved, draft=snapshot(chat))
        if provider == "off" or await private_media(db, chat):
            return dict(id=row.id, provider="off", cached=False, suggestion=None)
        scope = id + row.digest
        raw = unseal(row.encrypted, scope)
        labels = await vision.safe_codes(db, chat.pack)
        model = (
            os.getenv("GEMINI_MODEL", vision.DEFAULT_MODEL)
            if provider == "gemini"
            else "ocr.space-engine-2"
        )
        # Reserve the attempt durably before releasing the transaction. The
        # lock serializes the budget across users, workers and simultaneous retries.
        if provider == "gemini":
            await vision.lock_budget(db)
            require(
                await vision.remaining(db) > 0,
                429,
                "Photo analysis limit reached. Your attachment is saved.",
            )
        # Audit the intent before anything leaves the process.
        db.add(
            Audit(
                actor=u.id,
                trace=id,
                decision=dict(
                    reason="vision requested",
                    rule=chat.pack,
                    evidence=[row.id],
                    provider=provider,
                    model=model,
                    outcome="Consent recorded before external analysis",
                    rationale="Citizen explicitly consented to cloud photo analysis.",
                ),
            )
        )
        await db.commit()
    blob = await asyncio.to_thread(downscale_for_ocr, raw)
    try:
        async with vision_slot:
            result = await vision.analyze(provider, blob, labels)
            clean = vision.sanitize_analysis(result, labels)
    except vision.VisionError as exc:
        log.warning("photo analysis failed provider=%s code=%s", provider, exc.code)
        raise HTTPException(502, "Photo analysis failed: " + exc.code) from None
    except Exception:
        log.exception("photo analysis failed provider=%s unexpected", provider)
        raise HTTPException(502, "Photo analysis failed") from None
    stored = dict(
        provider=result["provider"],
        model=result["model"],
        suggestion=clean,
        risky=clean["risky"],
    )
    async with sessions.begin() as db:
        chat = await scoped_chat(db, u, id, finalize=True)
        row = await db.scalar(
            select(Upload)
            .where(Upload.chat == id, Upload.id == upload)
            .with_for_update()
        )
        require(row and chat and chat.owner == u.id, 409)
        if row.analysis is not None:
            saved = dict(row.analysis)
            return dict(id=row.id, cached=True, **saved, draft=snapshot(chat))
        row.analysis = stored
        has_case = bool(await db.scalar(select(Case.id).where(Case.chat == id)))
        has_support = bool(
            await db.scalar(select(Support.id).where(Support.chat == id))
        )
        finalized = has_case or has_support
        if clean["risky"]:
            await restrict_photo(db, chat, emit_draft=finalized)
        db.add(
            Audit(
                actor="AI_SYSTEM",
                trace=id,
                decision=dict(
                    reason="vision analysis",
                    rule=chat.pack,
                    evidence=[row.id],
                    provider=provider,
                    model=result["model"],
                    outcome="Masked suggestion stored",
                    risky=clean["risky"],
                    rationale="Photo suggestions are advisory and editable.",
                ),
            )
        )
        await emit(
            db,
            chat,
            "vision.suggestion",
            dict(id=row.id, provider=provider, model=result["model"], **clean),
        )
        applied = {}
        if not finalized:
            applied = await _apply_vision_to_draft(
                db, u, chat, result["provider"], clean, labels
            )
    return dict(id=upload, cached=False, **stored, **applied)
