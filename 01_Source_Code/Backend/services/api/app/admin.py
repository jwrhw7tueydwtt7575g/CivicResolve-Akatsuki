"""Active-pack administration. Protected cases only contribute district totals."""

from collections import Counter
from datetime import timedelta

from fastapi import APIRouter
from pydantic import Field
from sqlalchemy import func, select, update

from .actions import escalate_due, status
from .api import AUTH, DB, authorized
from .db import (
    Action,
    Case,
    CaseCallback,
    Category,
    Department,
    Event,
    Incident,
    RegionalAdvisory,
    User,
    now,
    utc,
)
from .domain import Confirm, audit, current, fingerprint, mapping, previous, require
from .participation import save_receipt

router = APIRouter(prefix="/api/v1/admin")


@router.get("/overview")
async def overview(db=DB, u=AUTH):
    require(u.role == "admin", 403, "admin only")
    pack = await current(db)
    at = now()
    # Include unoccupied queues. Never infer a department from a private report.
    routes = (
        await db.execute(
            select(Department.code, Department.zone, Category.code)
            .join(Category, Category.department == Department.id)
            .where(Department.pack == pack, ~Category.hidden, ~Category.sensitive)
            .order_by(Department.code, Department.zone, Category.code)
        )
    ).all()
    departments = {}
    for code, zone, category in routes:
        departments.setdefault((code, zone), []).append(category)

    state_counts, by_department, by_zone, workload = (
        Counter(),
        Counter(),
        Counter(),
        Counter(),
    )
    restricted_total = restricted_open = overdue = 0
    private = Case.restricted | Category.hidden | Category.sensitive
    rows = await db.execute(
        select(
            Department.code,
            Department.zone,
            Case.state,
            private,
            func.count(),
            func.count().filter(Case.deadline < at),
        )
        .join(Category, Category.department == Department.id)
        .join(Case, Case.category == Category.id)
        .where(Case.pack == pack, Department.pack == pack)
        .group_by(Department.code, Department.zone, Case.state, private)
    )
    for code, zone, state, protected, total, late in rows:
        active = state not in ("RESOLVED", "CLOSED")
        if protected:
            restricted_total += total
            if active:
                restricted_open += total
            continue
        state_counts[state] += total
        by_department[code] += total
        by_zone[zone] += total
        if active:
            overdue += late
            for key in ((code, zone), (code, None), (None, zone), (None, None)):
                workload[key] += total

    staff = []
    for person in await db.scalars(
        select(User)
        .where(User.role != "citizen")
        .order_by(User.role, User.dept, User.zone, User.id)
    ):
        # These counts describe the shared scope, not personal assignments.
        count = (
            workload[person.dept, person.zone] if person.role != "local_leader" else 0
        )
        staff.append(
            dict(
                account=person.id,
                role=person.role,
                dept=person.dept,
                zone=person.zone,
                open_cases=count,
                active=count > 0,
            )
        )
    advisories = (
        await db.execute(
            select(
                func.count(RegionalAdvisory.id),
                func.count().filter(
                    RegionalAdvisory.status.notin_(("RESOLVED", "CANCELLED"))
                ),
                func.count().filter(RegionalAdvisory.verified_by.is_not(None)),
            ).where(RegionalAdvisory.pack == pack)
        )
    ).one()
    return dict(
        pack=pack,
        generated_at=at.isoformat(),
        totals=dict(
            cases=sum(state_counts.values()),
            open=workload[None, None],
            overdue=overdue,
            resolved=state_counts["RESOLVED"],
            closed=state_counts["CLOSED"],
            restricted_total=restricted_total,
            restricted_open=restricted_open,
        ),
        by_state=dict(state_counts),
        by_department=dict(sorted(by_department.items())),
        by_zone=dict(sorted(by_zone.items())),
        departments=[
            dict(code=code, zone=zone, categories=cats, open_cases=workload[code, zone])
            for (code, zone), cats in departments.items()
        ],
        zones=sorted({zone for _, zone in departments}),
        staff=staff,
        staff_by_role=dict(sorted(Counter(p["role"] for p in staff).items())),
        advisories=dict(
            total=advisories[0], active=advisories[1], verified=advisories[2]
        ),
    )


class Transfer(Confirm):
    category: str = Field(min_length=1, max_length=64)
    department: str = Field(min_length=1, max_length=64)


@router.post("/cases/{ref}/transfer")
async def transfer(ref: str, body: Transfer, db=DB, u=AUTH):
    """Reclassify a public case for human review. Never auto-dispatch it."""
    require(u.role == "admin")
    if db.bind.dialect.name == "sqlite":
        # SQLite ignores SELECT FOR UPDATE. Serialize retries before reading the version.
        await db.execute(
            update(Case).where(Case.id == ref).values(version=Case.version)
        )
    c, source = await authorized(db, u, ref)
    require(
        not (c.restricted or source.hidden or source.sensitive or c.details.get("risk"))
    )
    fp = fingerprint(["transfer", ref, body.model_dump()])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    require(
        c.version == body.version
        and c.state
        in (
            "HUMAN_REVIEW",
            "SUBMITTED",
            "TRIAGED",
            "ASSIGNED",
            "IN_PROGRESS",
            "REOPENED",
        ),
        409,
        "Refresh the open case before transferring",
    )
    details = dict(
        c.details, category=body.category, routing_episode=c.episode + 1, confidence=0
    )
    target, dept = await mapping(db, c.pack, details)
    require(not target.hidden and not target.sensitive)
    from .policy_pack import category_version, missing

    meta = target.policy_data or {}
    details.update(
        evidence_mode=meta.get("evidence", "original"),
        followup=missing(meta, details.get("answers") or {}),
        policy_version=category_version(meta) or "V1",
    )
    require(
        target.id != source.id and dept.code == body.department,
        409,
        "Check the department and category",
    )
    original = await db.get(Department, source.department)
    if c.incident:
        group = await db.get(Incident, c.incident, with_for_update=True)
        if group.anchor == c.id:
            linked = await db.scalar(
                select(Case.id)
                .where(Case.incident == group.id, Case.id != ref)
                .limit(1)
            )
            advisory = await db.scalar(
                select(RegionalAdvisory.id)
                .where(RegionalAdvisory.incident_id == group.id)
                .limit(1)
            )
            require(
                not linked and not advisory, 409, "This case anchors a linked incident"
            )
        c.incident = None

    # A new assignment cannot inherit a previous team's approvals or callbacks.
    # Keep the original time budget, even when the new service has a longer SLA.
    at = now()
    if original.id != dept.id:
        await db.execute(
            update(CaseCallback)
            .where(CaseCallback.ref == ref, CaseCallback.expires > at)
            .values(expires=at)
        )
    c.episode += 1
    c.category = target.id
    c.details = details
    if not c.deadline:
        c.deadline = utc(c.created) + timedelta(hours=target.hours)
    await status(db, c, "HUMAN_REVIEW", u.id)
    db.add(
        Action(
            ref=c.id,
            kind="department_transfer",
            key=f"{ref}:{c.episode}:department_transfer",
            payload=dict(category=target.code, department=dept.code),
        )
    )
    audit(
        db,
        c,
        u.id,
        "department transfer",
        override=True,
        from_department=original.code,
        from_category=source.code,
        department=dept.code,
        category=target.code,
        rationale=f"{original.code} / {source.code} → {dept.code} / {target.code} · {dept.zone}",
    )
    await escalate_due(db, c, at)
    for account in await db.scalars(
        select(User.id).where(
            User.dept == dept.code,
            User.zone == dept.zone,
            User.role.in_(("officer", "supervisor", "reviewer")),
        )
    ):
        db.add(
            Event(
                owner=account,
                chat=None,
                kind="case.transferred",
                payload=dict(ref=ref),
                trace=c.trace,
            )
        )
    return await save_receipt(db, u, c, body, fp)
