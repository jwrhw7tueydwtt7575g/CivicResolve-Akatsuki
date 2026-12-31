"""Local evidence screening. Never returns image content or raw metadata."""

import asyncio
import base64
import io
import os
import re
from functools import lru_cache
from threading import Lock
from typing import Literal

from fastapi import APIRouter
from PIL import Image, ImageFilter, ImageStat
from pydantic import ConfigDict, Field

from .api import AUTH
from .domain import Input, require

router = APIRouter(prefix="/api/v1")
NOTICE = "Screening signals are inconclusive. Verify the original evidence on site."
MARKERS = re.compile(
    r"\b(?:midjourney|dall[· ._-]?e|stable[ _-]?diffusion|comfyui|(?:adobe )?firefly|flux|imagen|novelai|digitalSourceType[/\s:]+trainedAlgorithmicMedia|c2pa.{0,64}synthetic)\b",
    re.I,
)
_lock = Lock()


class Scan(Input):
    model_config = ConfigDict(strict=True, extra="forbid")
    ai_generated: bool
    is_authentic: bool
    verdict: Literal["authentic_likely", "uncertain", "suspected_ai"]
    score: float = Field(ge=0, le=1)
    signals: list[str]
    source: Literal["local_model", "forensics"]
    disclaimer: str


class Photo(Input):
    model_config = ConfigDict(strict=True, extra="forbid")
    photo: str = Field(min_length=1, max_length=6666668)


def decode(photo):
    try:
        raw = base64.b64decode(photo, validate=True)
    except ValueError:
        require(False, 422, "Invalid image")
    require(0 < len(raw) <= 5000000, 422, "Invalid image size")
    return raw


def inspect_bytes(raw):
    require(0 < len(raw) <= 5000000, 422)
    try:
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG"]) as im:
            require(
                im.width * im.height <= 12000000
                and not getattr(im, "is_animated", False),
                422,
            )
            size = im.size
            im.draft("RGB", (256, 256))
            im.load()
            exif = im.getexif()
            camera = bool(
                exif.get(271)
                and exif.get(272)
                and (exif.get(33434) or exif.get_ifd(34665).get(33434))
            )
            metadata = [
                str(v)[:20000]
                for v in [
                    *exif.values(),
                    *im.info.values(),
                    *getattr(im, "text", {}).values(),
                ]
            ]
            metadata.extend(
                data.decode("latin1")
                for name, data in getattr(im, "applist", [])
                if name.startswith("APP")
            )
            # Pillow exposes unparsed PNG ancillary data separately (e.g. caBX/JUMBF).
            metadata.extend(
                data.decode("latin1")
                for name, data, *_ in getattr(im, "private_chunks", [])
                if name == b"caBX"
            )
            marker = any(MARKERS.search(value) for value in metadata)
            small = im.convert("L")
            small.thumbnail((192, 192))
            edges = small.filter(
                ImageFilter.Kernel(
                    (3, 3), (0, -1, 0, -1, 4, -1, 0, -1, 0), scale=1, offset=128
                )
            )
            noise = ImageStat.Stat(
                edges.crop((1, 1, edges.width - 1, edges.height - 1))
                if min(edges.size) > 3
                else small
            ).stddev[0]
            signals = []
            if marker:
                signals.append("Generator metadata detected")
            if not camera:
                signals.append("Missing camera metadata")
                if size in {
                    (512, 512),
                    (768, 768),
                    (1024, 1024),
                    (1024, 1792),
                    (1792, 1024),
                }:
                    signals.append("Common synthetic dimensions")
            else:
                signals.append("Camera and exposure tags present")
            if noise < 3:
                signals.append(
                    "Low JPEG detail" if im.format == "JPEG" else "Uniform texture"
                )
            return marker, camera and noise >= 3 and min(size) >= 96, signals
    except Exception:
        require(False, 422, "Invalid JPEG or PNG")


@lru_cache(maxsize=1)
def _load(path):
    from transformers import AutoImageProcessor, AutoModelForImageClassification

    return AutoImageProcessor.from_pretrained(
        path, local_files_only=True
    ), AutoModelForImageClassification.from_pretrained(
        path, local_files_only=True, use_safetensors=True
    ).eval()


def _predict(path, raw):
    if not _lock.acquire(blocking=False):
        return None
    try:
        import torch

        processor, model = _load(path)
        with Image.open(io.BytesIO(raw)) as im, torch.inference_mode():
            logits = model(
                **processor(images=im.convert("RGB"), return_tensors="pt")
            ).logits
            for index, label in model.config.id2label.items():
                if re.fullmatch(
                    "ai([ _-]generated)?|fake|synthetic|artificial", label, re.I
                ):
                    return float(logits.softmax(-1)[0, int(index)])
    finally:
        _lock.release()


async def scan(raw):
    strong, likely, signals = await asyncio.to_thread(inspect_bytes, raw)
    source = "forensics"
    score = 1.0 if strong else 0.1 if likely else 0.35
    path = os.getenv("AI_IMAGE_MODEL_PATH")
    if path and not strong:
        try:
            result = await asyncio.wait_for(asyncio.to_thread(_predict, path, raw), 3)
            if result is not None and 0 <= result <= 1:
                source = "local_model"
                score = result
                strong = result >= 0.78
                if strong:
                    signals.append("Local classifier flagged synthetic content")
        except Exception:
            signals.append("Local classifier unavailable")
    real = likely and not strong and score < 0.5
    return Scan(
        ai_generated=strong,
        is_authentic=real,
        verdict="suspected_ai"
        if strong
        else "authentic_likely"
        if real
        else "uncertain",
        signals=signals,
        score=score,
        source=source,
        disclaimer=NOTICE,
    ).model_dump()


async def screen(raw):
    result = await scan(raw)
    require(
        not result["ai_generated"] or os.getenv("AI_IMAGE_BLOCK") != "1",
        422,
        "Suspected AI-generated photo",
    )
    return result


@router.post("/media/scan")
async def media_scan(body: Photo, u=AUTH):
    result = await scan(decode(body.photo))
    blocked = result["ai_generated"] and os.getenv("AI_IMAGE_BLOCK") == "1"
    return dict(result, blocked=blocked, warning=result["ai_generated"] and not blocked)
