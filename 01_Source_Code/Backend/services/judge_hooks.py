"""Loopback demo receiver. Keep only a bounded, redacted view of signed payloads."""

import hashlib
import hmac
import json
import os
import re
from collections import deque
from datetime import datetime, timezone
from html import escape
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse

app = FastAPI(openapi_url=None)
receipts = deque(maxlen=80)
routes = {"department": "WEBHOOK_SECRET", "notifications": "NOTIFY_WEBHOOK_SECRET"}


@app.get("/health")
async def health():
    return {"ready": all(os.getenv(k) for k in routes.values())}


@app.post("/{route}")
async def receive(route: str, request: Request):
    if route not in routes:
        raise HTTPException(404)
    raw = bytearray()
    async for chunk in request.stream():
        raw.extend(chunk)
        if len(raw) > 4096:
            raise HTTPException(413)
    try:
        data = json.loads(raw)
    except (ValueError, RecursionError):
        raise HTTPException(400) from None
    secret = os.getenv(routes[route])
    if not secret or not isinstance(data, dict):
        raise HTTPException(403)
    signature = (
        "sha256="
        + hmac.new(
            secret.encode(), json.dumps(data, sort_keys=True).encode(), hashlib.sha256
        ).hexdigest()
    )
    if not hmac.compare_digest(
        signature.encode(), request.headers.get("x-civic-signature", "").encode()
    ):
        raise HTTPException(403)
    fields = ["ref", "event", "state"]
    if route == "department":
        fields.append("dept")
    if not all(re.fullmatch(r"[\w-]{1,40}", str(data.get(k, ""))) for k in fields):
        raise HTTPException(422)
    if not re.fullmatch(r"CR-[A-Z0-9]{16}", str(data["ref"])):
        raise HTTPException(422)
    receipts.appendleft(
        {
            "at": datetime.now(timezone.utc).strftime("%H:%M:%S"),
            "route": route,
            "ref": data["ref"][-6:],
            "event": data["event"],
            "state": data["state"],
            "dept": data.get("dept", "") if route == "department" else "",
        }
    )
    return {"accepted": True}


@app.get("/events")
async def events():
    return list(receipts)


def label(value):
    return escape(str(value).replace("_", " ").capitalize())


@app.get("/", response_class=HTMLResponse)
async def dashboard():
    try:
        report = json.loads(Path("/demo/report.json").read_text())
    except (FileNotFoundError, ValueError):
        report = {}
    rows = "".join(
        f"<tr><td>{r['at']}</td><td>{label(r['route'])}</td><td>{label(r['event'])}</td><td>{label(r['state'])}</td><td>{escape(r['dept'])}</td><td>…{r['ref']}</td></tr>"
        for r in receipts
    )
    steps = "".join(
        f"<article><small>0{i} &nbsp; {escape(step['title'])}</small><h2>{escape(step['result'])}</h2><p>{escape(step['detail'])}</p></article>"
        for i, step in enumerate(report.get("steps", []), 1)
    )
    audit = "".join(
        f"<tr><td>{escape(r['at'][11:19])}</td><td>{label(r['actor'])}</td><td>{label(r['reason'])}</td><td><code>{escape(r['checksum'][:16])}</code></td></tr>"
        for r in report.get("audit", [])
    )
    template = Path(__file__).with_name("judge_hooks.html").read_text()
    return HTMLResponse(
        template.replace("{{steps}}", steps)
        .replace("{{audit}}", audit)
        .replace("{{events}}", rows)
        .replace("{{when}}", escape(report.get("when", "Awaiting demo run"))),
        headers={
            "Cache-Control": "no-store",
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
        },
    )
