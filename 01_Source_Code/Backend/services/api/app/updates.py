import csv
import os
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter
from sqlalchemy import select, update

from .api import AUTH, DB
from .db import Audit, Case, Category, Current, Department, Outbox, Pack, Revision, utc
from .domain import Input, audit, current, mapping, require
from .notification import enqueue_alert
from .policy_pack import load, missing, snapshots

router = APIRouter(prefix="/api/v1")


class Selection(Input):
    version: Literal["V1", "V2", "V3", "V4"]
    invalid: (
        Literal["duplicate_id", "unknown_department", "unknown_field", "unsafe_closure"]
        | None
    ) = None
    expected_pack: str


async def revision(db, pack):
    return await db.scalar(select(Revision).where(Revision.pack == pack))


@router.get("/packs")
async def revisions(db=DB, u=AUTH):
    require(u.role == "admin")
    pack = await current(db)
    rev = await revision(db, pack)
    rows = await db.scalars(
        select(Audit)
        .where(Audit.trace == "policy-log")
        .order_by(Audit.created.desc())
        .limit(30)
    )
    return dict(
        pack=pack,
        version=rev.version if rev else "V1",
        enabled=os.getenv("POLICY_LAB") == "1" and os.getenv("MODE") == "development",
        snapshots=snapshots(),
        log=[dict(at=r.created, **r.decision) for r in rows],
    )


@router.post("/packs/preview")
async def preview(body: Selection, db=DB, u=AUTH):
    return await change(db, u, body, False)


@router.post("/packs/activate")
async def activate(body: Selection, db=DB, u=AUTH):
    return await change(db, u, body, True)


async def change(db, u, body, apply):
    require(
        u.role == "admin"
        and os.getenv("POLICY_LAB") == "1"
        and os.getenv("MODE") == "development"
    )
    if apply and db.bind.dialect.name == "sqlite":
        await db.execute(
            update(Current).where(Current.id == 1).values(pack=Current.pack)
        )
    pointer = await db.get(Current, 1, with_for_update=True, populate_existing=True)
    old = pointer.pack
    previous = await revision(db, old)
    base = previous.history_pack if previous else old
    require(
        await db.scalar(
            select(Department.id).where(
                Department.pack == base, Department.code == "D001"
            )
        ),
        409,
        "Nanded V1 required",
    )

    def log(status, **fields):
        result = dict(version=body.version, status=status, **fields)
        if apply:
            db.add(
                Audit(
                    actor=u.id,
                    trace="policy-log",
                    decision=dict(reason="policy update", **result),
                )
            )
        return result

    target = base
    cats = {}
    if body.version != "V1":
        try:
            target, depts, cats = load(body.version, body.invalid)
        except (ValueError, UnicodeError, OSError, csv.Error) as exc:
            return log(
                "rejected",
                error=str(exc) if type(exc) is ValueError else "Unreadable snapshot",
            )
        require(not body.invalid, 422)
    if target == old:
        return dict(version=body.version, status="active", already_applied=True)
    require(body.expected_pack == old, 409, "Reload current policy")
    existing = await db.get(Pack, target)
    if existing:
        cats = {
            (cat.code, dept.zone): cat
            for cat, dept in (
                await db.execute(
                    select(Category, Department)
                    .join(Department)
                    .where(Department.pack == target)
                )
            )
        }
    cases = list(
        await db.scalars(
            select(Case)
            .where(Case.pack == old, Case.state.notin_(["CLOSED", "RESOLVED"]))
            .order_by(Case.id)
            .with_for_update()
        )
    )
    changes = []
    for c in cases:
        new = cats.get((c.details["category"], c.details["zone"]))
        if not new:
            return log("rejected", error="Open case has no mapping in target version")
        before, dept = await mapping(db, old, c.details)
        meta = new.policy_data or {}
        after = (
            meta.get("department_id") or (await db.get(Department, new.department)).code
        )
        due = utc(c.created) + timedelta(hours=new.hours)
        questions = missing(meta, c.details.get("answers", {}))
        restricted = c.restricted or new.hidden or new.sensitive
        if not restricted:
            changes.append(
                dict(
                    ref=c.id,
                    before=dept.code,
                    after=after,
                    days=new.hours // 24,
                    previous_days=before.hours // 24,
                    due=due,
                    evidence_mode=meta.get("evidence", "original"),
                    escalation_hours=meta.get("windows", [24, 12]),
                    missing=questions,
                    review=meta.get("review", not new.eligible),
                )
            )
    if not apply:
        return dict(status="preview", changes=changes, affected=len(cases))
    if not existing:
        db.add(Pack(id=target, digest=target, demo=True))
        await db.flush()
        db.add_all(
            Department(id=id, pack=target, code=d, zone=z)
            for (d, z), id in depts.items()
        )
        await db.flush()
        db.add_all(cats.values())
        db.add(Revision(version=body.version, pack=target, history_pack=base))
        await db.flush()
    for c in cases:
        previous_category = c.category
        cat = cats[c.details["category"], c.details["zone"]]
        meta = cat.policy_data or {}
        old_deadline = utc(c.deadline).isoformat() if c.deadline else None
        c.pack, c.category = target, cat.id
        c.restricted = c.restricted or cat.sensitive or cat.hidden
        c.deadline = utc(c.created) + timedelta(hours=cat.hours)
        c.details = dict(
            c.details,
            evidence_mode=meta.get("evidence", "original"),
            followup=missing(meta, c.details.get("answers", {})),
            policy_version=body.version,
        )
        from .coordination import SERVICES
        from .workflow import notify_team, rows

        for task in await rows(db, c, "task"):
            data = task.data
            if data["status"] in ("done", "dismissed"):
                continue
            service = SERVICES[data["name"]]
            route = cats[service, c.details["zone"]]
            destination = (await db.get(Department, route.department)).code
            task.data = dict(
                data,
                dept=destination,
                owner=destination,
                revision=data.get("revision", 0) + 1,
                deadline=c.deadline.isoformat(),
            )
            if (
                not c.restricted
                and not data.get("frozen")
                and not route.hidden
                and not route.sensitive
                and data["status"] in ("ready", "blocked")
            ):
                await notify_team(db, c, task.data)
        c.version += 1
        if (
            c.restricted
            or meta.get("review")
            or c.state != "IN_PROGRESS"
            or previous_category != c.category
        ):
            if c.state != "HUMAN_REVIEW":
                c.state = "HUMAN_REVIEW"
                await enqueue_alert(db, c, c.state)
        await db.execute(
            update(Outbox)
            .where(Outbox.ref == c.id, Outbox.state != "sent")
            .values(state="dead")
        )
        audit(
            db,
            c,
            u.id,
            "policy reassigned",
            previous_pack=old,
            previous_category=previous_category,
            previous_deadline=old_deadline,
            deadline=c.deadline.isoformat(),
            missing=c.details["followup"],
            evidence=[cat.id],
        )
    pointer.pack = target
    from .db import CivicArticle
    from .news import carry_articles

    await db.flush()
    await carry_articles(db, old, target)
    if await db.scalar(
        select(CivicArticle.id)
        .where(CivicArticle.pack == old, CivicArticle.synthetic)
        .limit(1)
    ):
        from .news import seed_demo

        await db.flush()
        await seed_demo(db)
    return log("active", affected=len(cases), pack=target)


class Answers(Input):
    answers: dict
    version: int


@router.put("/grievances/{ref}/answers")
async def answer(ref: str, body: Answers, db=DB, u=AUTH):
    c = await db.get(Case, ref, with_for_update=True)
    require(c and u.role == "citizen" and c.owner == u.id, 404)
    require(c.version == body.version and c.state not in ("CLOSED", "RESOLVED"), 409)
    cat, _ = await mapping(db, c.pack, c.details)
    require(
        body.answers and set(body.answers) <= set(c.details.get("followup", [])),
        422,
        "Answer outstanding questions only",
    )
    values = clean_answers(
        cat.policy_data or {}, body.answers, c.details.get("answers", {})
    )
    c.details = dict(
        c.details, answers=values, followup=missing(cat.policy_data or {}, values)
    )
    c.version += 1
    audit(db, c, u.id, "policy answers saved", missing=c.details["followup"])
    return dict(missing=c.details["followup"])


def clean_answers(meta, answers, previous):
    from .policy_pack import valid
    from .privacy import mask

    values = dict(previous or {})
    for key, value in answers.items():
        f = meta.get("questions", {}).get(key)
        require(f and valid(f, value), 422, "Invalid policy answer")
        values[key] = mask(value.strip()).text if f["type"] == "text" else value
    return values


class Probe(Input):
    text: str


@router.post("/packs/check-input")
async def probe(body: Probe, db=DB, u=AUTH):
    from .guard import simulate

    require(u.role == "admin")
    require(len(body.text) <= 2000, 422)
    result = simulate(body.text)
    if result["blocked"]:
        db.add(
            Audit(
                trace="instruction-screening",
                actor=u.id,
                decision=dict(
                    reason="injection_blocked",
                    action="injection_blocked",
                    scope="admin_probe",
                ),
            )
        )
    return result
