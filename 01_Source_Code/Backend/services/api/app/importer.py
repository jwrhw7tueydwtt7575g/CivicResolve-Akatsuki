import argparse
import asyncio
import csv
import hashlib
import json
import os
import re
from datetime import datetime
from pathlib import Path

from argon2 import PasswordHasher
from sqlalchemy import select

from .db import (
    Category,
    Current,
    Department,
    History,
    Pack,
    Revision,
    User,
    sessions,
    uid,
)

DEMO_ACCOUNTS = [
    ("citizen", "citizen", None, None),
    ("second", "citizen", None, None),
    ("officer", "officer", "utilities", "Central"),
    ("reviewer", "reviewer", "care", "Central"),
    ("north", "reviewer", "care", "North"),
    ("supervisor", "supervisor", "utilities", "Central"),
    ("utilities_head", "department_head", "utilities", None),
    ("water_head", "department_head", "D002", None),
    ("roads_head", "department_head", "D001", None),
    ("sanitation_head", "department_head", "D003", None),
    ("lights_head", "department_head", "D005", None),
    ("transport_head", "department_head", "D012", None),
    ("routing_head", "department_head", "D020", None),
    ("nanded_leader", "local_leader", None, "Nanded"),
    ("central_leader", "local_leader", None, "Central"),
    ("district", "district", None, None),
    ("admin", "admin", None, None),
    ("water", "officer", "D002", "Nanded"),
    ("lead", "supervisor", "D002", "Nanded"),
    ("safety", "reviewer", "D017", "Nanded"),
    ("routing", "officer", "D020", "Nanded"),
    # Department supervisors used by the regional advisory demo.
    ("roads", "supervisor", "D001", "Nanded"),
    ("sanitation", "supervisor", "D003", "Nanded"),
    ("lights", "supervisor", "D005", "Nanded"),
    ("transport", "supervisor", "D012", "Nanded"),
]

FIX = Path(__file__).resolve().parents[4] / "Database" / "fixtures"


def parse(folder):
    if (
        (folder / "department_directory.csv")
        .read_text(encoding="utf-8-sig")
        .startswith("department_id,")
    ):
        from .hackfusion import unpack

        return unpack(folder)
    digest = hashlib.sha256()

    labels = {}
    label_path = folder / "labels.json"
    if label_path.is_file():
        data = label_path.read_bytes()
        digest.update(len(data).to_bytes(8, "big") + data)
        labels = json.loads(data)
        if not isinstance(labels, dict) or not all(
            isinstance(v, str) and 0 < len(v) <= 120 for v in labels.values()
        ):
            raise ValueError("invalid category labels")

    def rows(name, header):
        file = folder / (name + ".csv")
        data = file.read_bytes()
        digest.update(len(data).to_bytes(8, "big") + data)
        import io

        reader = csv.DictReader(io.StringIO(data.decode("utf-8-sig")))
        if reader.fieldnames != header.split():
            raise ValueError(f"{name}: bad headers")
        for i, r in enumerate(reader, 2):
            try:
                if None in r or not all(v and v.strip() == v for v in r.values()):
                    raise ValueError("missing or padded field")
                for k in ("id", "category", "zone", "department"):
                    if k in r and not re.fullmatch(r"[\w -]{1,64}", r[k]):
                        raise ValueError("invalid code")
                yield r, f"{name}:{i}"
            except ValueError as e:
                raise ValueError(f"{name}:{i} {e}") from None

    depts, cats, hist = {}, {}, {}
    for r, line in rows("department_directory", "department zone"):
        key = tuple(r.values())
        if key in depts:
            raise ValueError(line + " duplicate")
        depts[key] = uid()
    for r, line in rows(
        "grievance_category_master",
        "category department zone sensitive hidden eligible sla_hours",
    ):
        code, dept, zone, s, h, a, hours = r.values()
        flags = (s, h, a)
        if (
            any(x not in ("true", "false") for x in flags)
            or not hours.isdecimal()
            or not 1 <= int(hours) <= 8760
        ):
            raise ValueError(line + " invalid flags or hours")
        if (
            (dept, zone) not in depts
            or (code, zone) in cats
            or (a == "true" and "true" in (s, h))
        ):
            raise ValueError(line + " invalid mapping")
        cats[code, zone] = Category(
            id=uid(),
            department=depts[dept, zone],
            code=code,
            policy_data={"subcategory": labels[code]} if code in labels else None,
            sensitive=s == "true",
            hidden=h == "true",
            eligible=a == "true",
            hours=int(hours),
        )
    history_path = folder / "mock_grievance_history.csv"
    history_header = (
        history_path.read_text(encoding="utf-8-sig").splitlines()[0].split(",")
    )
    if history_header not in (
        ["id", "category", "zone", "opened", "description"],
        ["id", "category", "zone", "opened", "description", "resolution_text"],
    ):
        raise ValueError("mock_grievance_history: bad headers")
    for r, line in rows(
        "mock_grievance_history",
        "id category zone opened description"
        if len(history_header) == 5
        else "id category zone opened description resolution_text",
    ):
        values = list(r.values())
        key, code, zone, opened, desc = values[:5]
        resolution_text = values[5] if len(values) == 6 else ""
        try:
            date = datetime.fromisoformat(opened)
        except ValueError:
            raise ValueError(line + " invalid date") from None
        if date.tzinfo is None or key in hist or (code, zone) not in cats:
            raise ValueError(line + " invalid history")
        outcome = {"resolution_text": resolution_text} if resolution_text else None
        hist[key] = History(
            category=cats[code, zone].id,
            source=key,
            opened=date,
            description=desc,
            outcome=outcome,
        )
    if not cats:
        raise ValueError("empty policy")
    return digest.hexdigest(), depts, cats, hist


async def activate(folder=FIX, seed=False, *, preserve_policy=False):
    digest, depts, cats, hist = parse(folder)
    demo = folder.resolve() == FIX.resolve() or all(h.outcome for h in hist.values())
    if folder.resolve() != FIX.resolve():
        from .privacy import mask

        for row in hist.values():
            row.description = mask(row.description).text
    async with sessions.begin() as db:
        if not await db.get(Pack, digest):
            db.add(Pack(id=digest, digest=digest, demo=demo))
            await db.flush()
            db.add_all(
                Department(pack=digest, code=d, zone=z, id=v)
                for (d, z), v in depts.items()
            )
            await db.flush()
            db.add_all(cats.values())
            await db.flush()
            db.add_all(hist.values())
        pointer = await db.get(Current, 1, with_for_update=True)
        # Restarting the development stack must not silently undo a live update.
        if (
            not pointer
            or not preserve_policy
            or not await db.scalar(
                select(Revision.id).where(
                    Revision.pack == pointer.pack, Revision.history_pack == digest
                )
            )
        ):
            await db.merge(Current(id=1, pack=digest))
        if seed:
            if not demo or os.getenv("MODE") != "development":
                raise ValueError("development only")
            accounts = list(DEMO_ACCOUNTS)
            if (
                preserve_policy
                and os.getenv("POLICY_LAB") == "1"
                and ("D001", "Nanded") in depts
            ):
                accounts.extend(
                    (
                        f"{role}_{dept.lower()}",
                        role,
                        dept,
                        None if role == "department_head" else "Nanded",
                    )
                    for dept in ("D021", "D022", "D005", "D002", "D001")
                    for role in ("officer", "reviewer", "supervisor", "department_head")
                )
            for name, role, dept, zone in accounts:
                if not await db.get(User, name):
                    db.add(
                        User(
                            id=name,
                            password=PasswordHasher().hash(os.environ["DEMO_PASSWORD"]),
                            role=role,
                            dept=dept,
                            zone=zone,
                        )
                    )
    print(
        dict(
            version=digest,
            demo=demo,
            categories=len(cats),
            departments=len(depts),
            history=len(hist),
        )
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("folder", type=Path)
    cli.add_argument("--seed", action="store_true")
    cli.add_argument("--preserve-policy", action="store_true")
    args = cli.parse_args()
    asyncio.run(activate(args.folder, args.seed, preserve_policy=args.preserve_policy))
