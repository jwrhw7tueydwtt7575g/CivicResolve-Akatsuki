"""Development-only synthetic regional advisory seed (`--seed-demo`).

Idempotent by stable advisory IDs and refuses to run outside
MODE=development. Every seeded advisory is attributed to a real seeded staff
account of the matching department (never AI_SYSTEM) and records an Audit row.
All advisory content is SYNTHETIC DEMO content.
"""

import argparse
import asyncio
import json
import os
from datetime import timedelta

from sqlalchemy import select

from .db import (
    Audit,
    Category,
    Department,
    RegionalAdvisory,
    User,
    engine,
    now,
    sessions,
    uid,
)
from .domain import current
from .importer import FIX
from .regions import active_zones


async def seed_demo():
    if os.getenv("MODE", "development") != "development":
        raise ValueError("development only")
    async with sessions.begin() as db:
        pack = await current(db)
        zones = set(await active_zones(db, pack))
        created = skipped = 0
        for item in json.loads((FIX / "advisories.json").read_text(encoding="utf8")):
            if await db.get(RegionalAdvisory, item["id"]):
                skipped += 1
                continue
            if item["zone"] not in zones:
                skipped += 1
                continue
            cat = (
                await db.execute(
                    select(Category)
                    .join(Department)
                    .where(
                        Department.pack == pack,
                        Department.zone == item["zone"],
                        Category.code == item["category"],
                    )
                )
            ).scalar_one_or_none()
            if cat is None or cat.sensitive or cat.hidden:
                skipped += 1
                continue
            dept = await db.get(Department, cat.department)
            verifier = await db.scalar(
                select(User)
                .where(
                    User.role.in_(["officer", "supervisor"]),
                    User.dept == dept.code,
                    (User.zone == item["zone"]) | (User.role == "supervisor"),
                )
                .order_by(User.role.asc(), User.id)
                .limit(1)
            )
            if verifier is None:
                skipped += 1
                continue
            at = now()
            adv = RegionalAdvisory(
                id=item["id"],
                pack=pack,
                zone=item["zone"],
                department=dept.code,
                category=item["category"],
                severity=item["severity"],
                status=item["status"],
                estimated_completion_at=at + timedelta(hours=item["eta_hours"]),
                published=True,
                version=1,
                updated=at,
                verified_by=verifier.id,
                verified_at=at,
                resolved_at=at if item["status"] == "RESOLVED" else None,
                confirm_count=0,
                title_en=item["title_en"],
                title_mr=item["title_mr"],
                title_hi=item["title_hi"],
                body_en=item["body_en"],
                body_mr=item["body_mr"],
                body_hi=item["body_hi"],
            )
            db.add(adv)
            await db.flush()
            audit = Audit(
                id=uid(),
                actor=verifier.id,
                ref=None,
                trace=adv.id,
                decision=dict(
                    rule=pack,
                    state=adv.status,
                    version=adv.version,
                    reason="demo seed advisory",
                    model="human-review",
                    confidence=None,
                    evidence=[],
                    advisory=adv.id,
                    zone=adv.zone,
                    department=adv.department,
                    action="seed",
                ),
            )
            db.add(audit)
            await db.flush()
            adv.audit_id = audit.id
            created += 1
    result = dict(seeded=created, skipped=skipped)
    print(result)
    return result


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--seed-demo", action="store_true")
    args = cli.parse_args()
    if args.seed_demo:

        async def run():
            try:
                await seed_demo()
            finally:
                await engine.dispose()

        asyncio.run(run())
