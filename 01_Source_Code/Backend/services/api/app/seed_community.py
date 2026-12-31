"""Development fixtures for peer audits. No awards, reviews or opt-ins are seeded."""

import argparse
import asyncio
import hashlib
import io
import os
from pathlib import Path

from PIL import Image, ImageDraw
from sqlalchemy import select

SITES = (
    ("C003", "Water valve · Market gate", 19.1628, 77.3164),
    ("C001", "Pothole · Bus stand road", 19.1561, 77.3092),
    ("C009", "Streetlight · Park entrance", 19.1742, 77.3105),
)


def scene(code, defect=False):
    """Distinct, explicitly illustrated test fixtures for both sides of the comparison."""
    sky = "#56799a" if code != "C009" else "#182648"
    image = Image.new("RGB", (640, 400), sky)
    pen = ImageDraw.Draw(image)
    for i in range(12):
        x = i * 60 - 30
        pen.rectangle((x, 110 + (i * 37) % 90, x + 55, 270), fill="#384e61")
    pen.rectangle((0, 250, 640, 400), fill="#62717b")
    pen.polygon([(200, 250), (400, 250), (620, 400), (10, 400)], fill="#37424f")
    if code == "C003":
        pen.line(
            [(160, 400), (160, 170), (460, 170), (460, 230)],
            fill="#86b5b7",
            width=48,
            joint="curve",
        )
        pen.rectangle((270, 120, 340, 210), fill="#3e737c")
        pen.ellipse((246, 88, 365, 130), fill="#e8a43e")
        if defect:
            pen.ellipse((258, 300, 624, 386), fill="#338ad4")
            pen.polygon(
                [(446, 225), (474, 225), (510, 348), (412, 346)], fill="#80d5ff"
            )
    elif code == "C001":
        pen.rectangle((165, 310, 416, 380), fill="#283642")
        if defect:
            pen.polygon(
                [(95, 330), (230, 290), (413, 310), (492, 362), (290, 397), (146, 383)],
                fill="#0f1920",
                outline="#aa9270",
                width=12,
            )
    else:
        pen.line([(200, 330), (200, 86), (340, 86)], fill="#a8afbc", width=18)
        if not defect:
            pen.polygon([(310, 98), (370, 98), (496, 340), (210, 340)], fill="#e2b957")
        pen.ellipse((286, 74, 398, 112), fill="#59596b" if defect else "#fffabe")
    if defect:
        image = image.crop((86, 48, 636, 400)).resize((640, 400))
    pen = ImageDraw.Draw(image)
    pen.text(
        (20, 20),
        "SYNTHETIC DEMO  /  "
        + code
        + ("  /  FIELD CHECK" if defect else "  /  COMPLETION"),
        fill="white",
        font_size=20,
    )
    buf = io.BytesIO()
    image.save(buf, "JPEG", quality=90)
    return buf.getvalue()


async def seed():
    from .db import (
        Case,
        Category,
        Chat,
        Completion,
        Department,
        Revision,
        User,
        sessions,
    )
    from .domain import audit, current
    from .privacy import seal

    if os.getenv("MODE") != "development":
        raise RuntimeError("Development only")
    created = 0
    async with sessions.begin() as db:
        pack = await current(db)
        revision = await db.scalar(
            select(Revision.version).where(Revision.pack == pack)
        )
        owner = await db.get(User, "second")
        if not owner or owner.role != "citizen":
            raise RuntimeError("Seed the demo accounts first")
        for code, site, lat, lon in SITES:
            cat = await db.scalar(
                select(Category)
                .join(Department)
                .where(
                    Department.pack == pack,
                    Department.zone == "Nanded",
                    Category.code == code,
                    ~Category.hidden,
                    ~Category.sensitive,
                )
            )
            ref = (
                "CR-"
                + hashlib.sha256(f"peer:{pack}:{code}".encode())
                .hexdigest()[:16]
                .upper()
            )
            if not cat or await db.get(Case, ref):
                continue
            details = dict(
                category=code,
                zone="Nanded",
                description="Synthetic demo repair · " + site,
                channel="demo_peer",
                lang="en",
                risk=False,
                urgency="normal",
                affected=1,
                lat=lat,
                lon=lon,
                locality=site,
                location_precision="pin",
                policy_version=revision or "V1",
            )
            chat = Chat(owner=owner.id, pack=pack, draft=details, version=1)
            db.add(chat)
            await db.flush()
            case = Case(
                id=ref,
                chat=chat.id,
                owner=owner.id,
                pack=pack,
                category=cat.id,
                state="CLOSED",
                restricted=False,
                details=details,
                lat=lat,
                lon=lon,
                locality=site,
                location_precision="pin",
            )
            db.add(case)
            await db.flush()
            photo = scene(code)
            db.add(
                Completion(
                    ref=ref,
                    episode=1,
                    encrypted=seal(photo, ref + ":1"),
                    digest=hashlib.sha256(photo).hexdigest(),
                    lat=lat,
                    lon=lon,
                    location_source="pin",
                )
            )
            audit(db, case, "demo_seed", "synthetic closed repair")
            created += 1
    return created


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--samples",
        type=Path,
        help="Write illustrative uploads only, without connecting to a database",
    )
    args = parser.parse_args()
    if args.samples:
        args.samples.mkdir(parents=True, exist_ok=True)
        for code, *_ in SITES:
            (args.samples / f"{code}-demo.jpg").write_bytes(scene(code, True))
    else:
        print("Demo repairs added", asyncio.run(seed()))
