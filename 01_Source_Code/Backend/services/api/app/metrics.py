import os

from fastapi import APIRouter, Depends, Response
from prometheus_client import (
    CONTENT_TYPE_LATEST,
    Counter,
    Gauge,
    Histogram,
    generate_latest,
)
from sqlalchemy import func, select

from . import news, vision
from .db import Outbox, database

router = APIRouter()
requests = Counter("civic_requests", "HTTP responses", ["status"])
latency = Histogram("civic_request_seconds", "Time to response headers")
depth = Gauge("civic_outbox", "Durable operations by state", ["state"])


@router.get("/metrics", include_in_schema=False)
async def metrics(db=Depends(database)):
    totals = dict(
        (
            await db.execute(select(Outbox.state, func.count()).group_by(Outbox.state))
        ).all()
    )
    for state in ("pending", "leased", "dead", "sent"):
        depth.labels(state).set(totals.get(state, 0))
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)


@router.get("/health/models")
async def models(db=Depends(database)):
    from ml.pipeline import load

    version = os.getenv("MODEL_VERSION")
    semantic = bool(os.getenv("E5_VERSION") and os.getenv("E5_PATH"))
    langfuse = bool(
        (os.getenv("LANGFUSE_BASE_URL") or os.getenv("LANGFUSE_HOST"))
        and os.getenv("LANGFUSE_PUBLIC_KEY")
        and os.getenv("LANGFUSE_SECRET_KEY")
    )
    sarvam = bool(os.getenv("SARVAM_API_KEY"))
    voice_providers = []
    if sarvam and os.getenv("VOICE_PROVIDER", "auto").lower() in ("auto", "sarvam"):
        voice_providers.append(os.getenv("SARVAM_STT_MODEL", "saaras:v4"))
    if os.getenv("WHISPER_PATH"):
        voice_providers.append("faster-whisper-small")
    active = vision.resolve_provider()
    remaining = await vision.remaining(db) if active == "gemini" else None
    common = dict(
        speech=bool(voice_providers),
        speech_providers=voice_providers,
        semantic=semantic,
        encoder=os.getenv("E5_VERSION") if semantic else None,
        sarvam_configured=sarvam,
        ocr=bool(os.getenv("OCR_SPACE_KEY")),
        gemini_configured=bool(os.getenv("GEMINI_API_KEY")),
        vision_provider=vision.provider_mode(),
        vision_active="off" if remaining == 0 else active,
        photo_attempts_remaining=remaining,
        news_feed_enabled=news.feed_enabled(),
        urgency_model_configured=bool(os.getenv("URGENCY_MODEL_PATH")),
        orchestrator_configured=bool(
            os.getenv("CMD_API_KEY") and os.getenv("ORCH_LLM_URL")
        ),
        langfuse=langfuse,
    )
    if not version:
        return dict(category="rules", **common)
    try:
        meta = load(version)["meta"]
        return dict(
            version=version,
            model=meta["method"],
            usage="DEMO_ONLY",
            **common,
        )
    except (OSError, KeyError, ValueError):
        return dict(category="unavailable", **common)
