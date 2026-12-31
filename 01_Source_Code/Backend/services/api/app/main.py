import logging
import os
import re
from collections import defaultdict, deque
from datetime import timedelta
from time import monotonic

from fastapi import Depends, FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import select

from . import deepfake, hotspot_reports
from . import inspection as inspection
from . import workflow as workflow
from .admin import router as admin_router
from .api import router
from .chat import router as chat_router
from .community import router as community_router
from .db import Audit, Current, database, now, sessions, utc
from .domain import RateLimited
from .metrics import latency, requests
from .metrics import router as metrics_router
from .news import router as news_router
from .notification import router as notification_router
from .participation import router as participation_router
from .regions import router as regions_router
from .sync import router as sync_router
from .telegram import router as telegram_router
from .thread import router as thread_router
from .tools import router as tools_router
from .updates import router as updates_router
from .voice_call import router as voice_call_router

log = logging.getLogger("civic.api")

# API schema/docs stay enabled in development and disappear outside it.
development = os.getenv("MODE", "development") == "development"

app = FastAPI(
    title="CivicResolve",
    docs_url="/docs" if development else None,
    redoc_url=None,
    openapi_url="/openapi.json" if development else None,
)


@app.get("/health/live")
def live():
    return {"status": "live"}


@app.get("/health/ready")
async def ready(db=Depends(database)):
    if not await db.get(Current, 1):
        raise HTTPException(503, "catalog unavailable")
    return {"status": "ready"}


app.add_middleware(
    CORSMiddleware,
    allow_origins=["null"],
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["Authorization", "Content-Type"],
)


app.include_router(router)
app.include_router(deepfake.router)
app.include_router(hotspot_reports.router)
app.include_router(admin_router)
app.include_router(community_router)
app.include_router(telegram_router)
app.include_router(notification_router)
app.include_router(participation_router)
app.include_router(metrics_router)
limits = defaultdict(deque)


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    return JSONResponse({"detail": "invalid input"}, 422)


@app.exception_handler(RateLimited)
async def rate_limited(request, exc: RateLimited):
    # Persist one concise blocked-attempt audit per rule window outside the
    # rolled-back request transaction (no message text is ever recorded).
    if exc.actor and exc.ref and exc.decision:
        try:
            async with sessions.begin() as db:
                cutoff = now() - timedelta(seconds=exc.window)
                rows = await db.scalars(
                    select(Audit)
                    .where(Audit.ref == exc.ref, Audit.actor == exc.actor)
                    .order_by(Audit.created.desc())
                    .limit(50)
                )
                duplicate = any(
                    isinstance(a.decision, dict)
                    and a.decision.get("reason") == "thread_rate_limited"
                    and a.decision.get("code") == exc.code
                    and utc(a.created) >= cutoff
                    for a in rows
                )
                if not duplicate:
                    db.add(
                        Audit(
                            actor=exc.actor,
                            ref=exc.ref,
                            trace=exc.trace or exc.ref,
                            decision=exc.decision,
                        )
                    )
        except Exception:
            log.exception("rate limit audit failed ref=%s code=%s", exc.ref, exc.code)
    return JSONResponse(
        {"detail": exc.detail, "code": exc.code, "retry_after": exc.retry_after},
        status_code=429,
        headers={"Retry-After": str(exc.retry_after)},
    )


@app.middleware("http")
async def guard(request, call_next):
    login = request.url.path.rstrip("/").endswith(("/auth", "/auth/mfa", "/signup"))
    host = request.client.host if request.client else "unknown"
    t = monotonic()
    if len(limits) > 1000:
        stale = [k for k, dq in limits.items() if not dq or dq[-1] < t - 60]
        for k in stale:
            del limits[k]
    q = limits[host, login]
    while q and q[0] < t - 60:
        q.popleft()
    # Keep withdrawal of consent available even when the shared IP is busy.
    revoke = request.method == "POST" and re.fullmatch(
        r"/api/v1/grievances/[^/]+/callback-revoke/?", request.url.path
    )
    if not revoke:
        if len(q) >= (15 if login else 300):
            return JSONResponse({}, 429, headers={"Retry-After": "60"})
        q.append(t)
    if request.method in ("PUT", "POST"):
        length = request.headers.get("content-length", "")
        if not length.isdigit() or int(length) > 8_000_000:
            return JSONResponse({}, 413)
    response = await call_next(request)
    requests.labels(str(response.status_code)).inc()
    latency.observe(monotonic() - t)
    response.headers["Cache-Control"] = "no-store"
    return response


app.include_router(chat_router)
app.include_router(tools_router)
app.include_router(sync_router)
app.include_router(thread_router)
app.include_router(regions_router)
app.include_router(news_router)
app.include_router(voice_call_router)
app.include_router(updates_router)
