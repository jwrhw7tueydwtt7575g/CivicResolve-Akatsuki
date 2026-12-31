"""Local similarity and metadata checks are signals for a reviewer, never proof."""

import base64
import hashlib
import io
import json
import math
from statistics import median
from typing import Literal

from PIL import Image, ImageFilter, ImageStat
from sqlalchemy import select

from .api import AUTH, DB, authorized
from .db import Workflow
from .domain import Input, audit, completion_distance_limit, require
from .geo import distance_m, valid_pin
from .privacy import seal, unseal
from .updates import router

# Low-frequency 2-D DCT. Retain the original gradient hashes for older uploads.
_BASIS = tuple(
    tuple(math.cos((2 * x + 1) * k * math.pi / 64) for x in range(32)) for k in range(8)
)


def perceptual_hash(patch):
    pixels = patch.resize((32, 32)).tobytes()
    columns = [
        tuple(math.sumprod(pixels[i : i + 32], wave) for i in range(0, 1024, 32))
        for wave in _BASIS
    ]
    ac = [round(math.sumprod(col, wave), 5) for col in columns for wave in _BASIS][1:]
    midpoint = median(ac)
    return sum(1 << i for i, value in enumerate(ac) if value > midpoint)


def hashes(jpeg, perceptual=None):
    result = []
    with Image.open(io.BytesIO(jpeg)) as image:
        grey = image.convert("L")
        w, h = grey.size
        for frac in (0, 0.05, 0.1, 0.15, 0.2, 0.25):
            patch = grey.crop((w * frac, h * frac, w * (1 - frac), h * (1 - frac)))
            if perceptual is not None:
                perceptual.append(perceptual_hash(patch))
            data = list(patch.resize((9, 8)).tobytes())
            result.append(
                sum(
                    1 << (8 * y + x)
                    for y in range(8)
                    for x in range(8)
                    if data[y * 9 + x] > data[y * 9 + x + 1]
                )
            )
        weak = (
            min(w, h) < 320
            or ImageStat.Stat(
                grey.resize((256, 256))
                .filter(ImageFilter.FIND_EDGES)
                .crop((2, 2, 254, 254))
            ).stddev[0]
            < 8
        )
    return result, weak


def compare(a, b):
    return (
        min(
            (x ^ y).bit_count()
            for x in a
            for y in b
            if 6 < x.bit_count() < 59 and 6 < y.bit_count() < 59
        )
        if any(6 < x.bit_count() < 59 for x in a)
        and any(6 < x.bit_count() < 59 for x in b)
        else 64
    )


async def classify(db, c, body, jpeg, before, mismatch, ai_check):
    from .sync import photo_coordinates

    with Image.open(io.BytesIO(base64.b64decode(body.photo))) as im:
        coords = photo_coordinates(im)
        try:
            stamp = str(
                im.getexif().get_ifd(34665).get(36867) or im.getexif().get(306) or ""
            )[:32]
        except Exception:
            stamp = ""
    digest = hashlib.sha256(jpeg).hexdigest()
    phashes = []
    bits, weak = hashes(jpeg, phashes)
    minimum = 64
    for prior in await db.scalars(select(Workflow).where(Workflow.kind == "photo")):
        minimum = min(
            minimum,
            compare(bits, prior.data["bits"]),
            compare(phashes, prior.data.get("phashes", [])),
        )
    for photo in before:
        previous = []
        gradients, _ = hashes(unseal(photo.encrypted, c.chat + photo.digest), previous)
        minimum = min(minimum, compare(bits, gradients), compare(phashes, previous))
    if coords and valid_pin(c.lat, c.lon):
        mismatch = (
            mismatch or distance_m(*coords, c.lat, c.lon) > completion_distance_limit()
        )
    verdict = (
        "Suspicious"
        if ai_check["ai_generated"] or minimum <= 5 or mismatch
        else "Uncertain"
        if not coords or not stamp or weak or not valid_pin(c.lat, c.lon) or not before
        else "Matched"
    )
    info = dict(
        verdict=verdict,
        ai_check=ai_check,
        source=ai_check["source"],
        disclaimer=ai_check["disclaimer"],
        has_gps=bool(coords),
        timestamp=bool(stamp),
        weak=weak,
        mismatch=mismatch,
        similarity=round(100 * (1 - minimum / 64)),
        paired=bool(before),
    )
    raw = json.dumps(dict(coords=coords, stamp=stamp)).encode()
    key = f"{c.id}:proof:{c.episode}:{c.version}"
    db.add(
        Workflow(
            ref=c.id,
            kind="photo",
            key=key,
            data=dict(
                bits=bits,
                phashes=phashes,
                digest=digest,
                metadata=base64.b64encode(seal(raw, key)).decode(),
                **info,
            ),
        )
    )
    c.details = dict(c.details, verification=info)
    audit(db, c, "AI_SYSTEM", "photo screening", evidence=[digest], **info)
    return verdict


class Decision(Input):
    action: Literal["approve", "retry", "flag"]
    version: int


@router.post("/officer/{ref}/verify")
async def decide(ref: str, body: Decision, db=DB, u=AUTH):
    from .actions import status
    from .workflow import gate

    c, _ = await authorized(db, u, ref)
    require(u.role == "reviewer")
    require(
        c.version == body.version
        and c.state == "HUMAN_REVIEW"
        and c.details.get("verification", {}).get("pending"),
        409,
    )
    await gate(db, c)
    info = dict(
        c.details["verification"], pending=body.action == "flag", decision=body.action
    )
    require(
        body.action != "approve"
        or info.get("paired", False)
        or c.details.get("evidence_mode") != "before_after",
        409,
        "Paired evidence required",
    )
    c.details = dict(c.details, verification=info)
    audit(db, c, u.id, "proof " + body.action)
    if body.action == "retry":
        c.episode += 1
    await status(
        db,
        c,
        {"approve": "RESOLVED", "retry": "IN_PROGRESS", "flag": "HUMAN_REVIEW"}[
            body.action
        ],
        u.id,
    )
    return info
