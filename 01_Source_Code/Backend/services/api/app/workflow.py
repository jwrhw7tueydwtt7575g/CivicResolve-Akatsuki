"""Case-scoped operations. Serialize mutations on the grievance row."""

import hashlib
import json
import os
from datetime import timedelta
from typing import Literal

from pydantic import Field
from sqlalchemy import select

from .api import AUTH, DB, authorized
from .db import Audit, Case, Category, Department, Event, User, Workflow, now, utc
from .domain import Input, audit, current, mapping, require
from .privacy import mask
from .updates import router


async def rows(db, c, kind):
    return list(
        await db.scalars(
            select(Workflow)
            .where(Workflow.ref == c.id, Workflow.kind == kind)
            .order_by(Workflow.created)
        )
    )


async def signal(db, c, role, dept, kind, extra: dict | None = None):
    if c.restricted:
        role = "reviewer"
    query = select(User.id).where(User.role == role, User.dept == dept)
    if role != "department_head":
        query = query.where(User.zone == c.details["zone"])
    for owner in await db.scalars(query):
        db.add(
            Event(
                owner=owner,
                kind=kind,
                trace=c.id,
                payload=dict(
                    ref=c.id,
                    step=c.details.get("level", 0),
                    **(extra or {}),
                ),
            )
        )


def task_state_hash(task, episode):
    """Fingerprint the task progress state used to detect a hand-off loop."""
    return hashlib.sha256(
        json.dumps(
            [task["status"], task.get("release"), episode], sort_keys=True
        ).encode()
    ).hexdigest()


ESCALATION_KINDS = ("breach", "department_escalation", "mandatory_review")


async def advance(db, c, at, dispute=False):
    from .actions import record, webhook
    from .db import Action

    cat, dept = await mapping(db, c.pack, c.details)
    level = c.details.get("level", 0)
    existing = set(
        await db.scalars(
            select(Action.kind).where(
                Action.key.in_(
                    [f"{c.id}:{c.episode}:{kind}" for kind in ESCALATION_KINDS]
                )
            )
        )
    )
    derived = (
        3
        if "mandatory_review" in existing
        else 2
        if "department_escalation" in existing
        else 1
        if "breach" in existing
        else 0
    )
    if derived > level:
        level = derived
        c.details = dict(
            c.details,
            level=level,
            **({"needs_human_intervention": True} if level >= 3 else {}),
        )
    if level >= 3 or not c.deadline or (not dispute and utc(at) < utc(c.deadline)):
        return
    windows = (cat.policy_data or {}).get("windows", [24, 12])
    prior = utc(c.deadline).isoformat()
    if level < 2:
        c.deadline = utc(at) + timedelta(hours=windows[level])
    c.details = dict(c.details, level=level + 1, needs_human_intervention=level == 2)
    kind = ["breach", "department_escalation", "mandatory_review"][level]
    role = (
        "reviewer"
        if c.restricted
        else ("supervisor" if level == 0 else "department_head")
    )
    await record(
        db,
        c,
        kind,
        dict(
            deadline=prior,
            recipient=role,
            next_deadline=utc(c.deadline).isoformat(),
            risk=None,
        ),
    )
    await signal(db, c, role, dept.code, "sla.alert")
    if not dispute:
        await webhook(db, c, kind, dict(dept=dept.code))


async def recipients(db, dept, zone, admins=False):
    scope = (User.dept == dept) & (
        ((User.zone == zone) & User.role.in_(["officer", "supervisor"]))
        | (User.role == "department_head")
    )
    if admins:
        scope = scope | (User.role == "admin")
    return list(await db.scalars(select(User.id).where(scope).order_by(User.id)))


def on_hold(c):
    return c.restricted or c.details.get("risk") or c.details.get("ai_review_required")


async def notify_team(db, c, data):
    if on_hold(c):
        return
    category = await db.get(Category, c.category)
    if (
        not category
        or category.hidden
        or category.sensitive
        or not await db.scalar(
            select(Category.id)
            .join(Department)
            .where(
                Department.code == data["dept"],
                Department.zone == c.details["zone"],
                Department.pack == c.pack,
                ~Category.hidden,
                ~Category.sensitive,
            )
            .limit(1)
        )
    ):
        return
    stage = data["status"]
    dept = data["dept"]
    guard = f"{c.episode}:{dept}:{stage}"
    if guard in data.get("sent", []):
        return
    owners = await recipients(db, dept, c.details["zone"], True)
    for owner in owners:
        db.add(
            Event(
                owner=owner,
                kind="task.ready" if stage == "ready" else "case.alert",
                trace=c.trace,
                payload=dict(
                    ref=c.id,
                    task=data["name"],
                    dept=dept,
                    status=stage,
                    text="Linked work · " + dept + " · " + stage,
                ),
            )
        )
    at = now().isoformat() if owners else None
    notified = sorted(
        set([*c.details.get("notified_depts", []), *([dept] if owners else [])])
    )
    data.update(
        sent=[*data.get("sent", []), guard],
        notified_depts=[dept] if owners else [],
        notified_at=at,
        external_alert_queued=False,
    )
    c.details = dict(
        c.details,
        notified_depts=notified,
        notified_at=at or c.details.get("notified_at"),
        external_alert_queued=False,
    )


async def start_tasks(db, c):
    from .coordination import configured, plan

    if on_hold(c) or await rows(db, c, "task"):
        return
    selected = c.details.get("selected_services")
    teams = await plan(db, c.pack, dict(c.details), selected)
    if len(teams) < 2:
        return
    primary = next(iter(teams))
    verify = configured()
    c.details = dict(c.details, linked_services=list(teams))
    for name, dept in teams.items():
        depends = (
            next((n for n in ("water", "drainage") if n in teams), None)
            if name == "road"
            else None
        )
        pending = verify and name != primary and not selected
        data = dict(
            name=name,
            dept=dept,
            owner=dept,
            depends=depends,
            primary=name == primary,
            basis="user_confirmed" if selected else "rules",
            dependencies=[v for v in ("water", "drainage") if v in teams]
            if name == "road"
            else [],
            verification="pending" if pending else "rules",
            status="proposed" if pending else "blocked" if depends else "ready",
            history=[],
            frozen=False,
            deadline=utc(c.deadline).isoformat(),
        )
        if not pending:
            await notify_team(db, c, data)
        db.add(Workflow(ref=c.id, key=c.id + ":task:" + name, kind="task", data=data))

    audit(db, c, "AI_SYSTEM", "linked repairs created", evidence=list(teams))


async def authorize_task(db, c, t, source):
    dep = t.data["depends"]
    blocked = any(
        row.data["name"] in t.data.get("dependencies", [dep])
        and row.data["status"] not in ("done", "dismissed")
        for row in await rows(db, c, "task")
    )
    t.data = dict(t.data, status="blocked" if blocked else "ready", verification=source)
    updated = dict(
        t.data, basis=t.data.get("basis", "rules") if source == "admin" else "deepseek"
    )
    await notify_team(db, c, updated)
    t.data = updated


async def verify_tasks(db, c, check):
    if c.restricted or c.details.get("risk"):
        return
    for t in await rows(db, c, "task"):
        if t.data["status"] != "proposed":
            continue
        t.data = dict(
            t.data, revision=t.data.get("revision", 0) + 1, verification=check["status"]
        )
        if t.data["name"] in check["confirmed"]:
            await authorize_task(db, c, t, check["model"])
    audit(
        db,
        c,
        "AI_SYSTEM",
        "department verification",
        model=check["model"],
        outcome=check["status"],
        evidence=check["confirmed"],
        attempts=check["attempts"],
        source=check.get("source", "rules"),
        disclaimer=check.get("disclaimer", "Advisory team check."),
    )


async def gate(db, c):
    require(not c.details.get("followup"), 409, "Complete policy questions first")
    require(
        all(
            t.data["status"] in ("done", "dismissed") for t in await rows(db, c, "task")
        ),
        409,
        "Complete linked work first",
    )


class TaskChange(Input):
    action: Literal["start", "finish", "transfer", "release", "approve", "dismiss"]
    department: str = ""
    reason: str = Field(default="", max_length=300)
    revision: int


@router.get("/work")
async def inbox(db=DB, u=AUTH):
    require(u.role in ("officer", "admin", "supervisor", "department_head", "reviewer"))
    result = []
    for t, c in await db.execute(
        select(Workflow, Case)
        .join(Case, Workflow.ref == Case.id)
        .where(
            Case.pack == await current(db),
            ~Case.restricted,
            Workflow.kind == "task",
            Case.state.notin_(["CLOSED", "RESOLVED"]),
        )
    ):
        if on_hold(c):
            continue
        if t.data["status"] in ("proposed", "dismissed") and u.role != "admin":
            continue
        if u.role == "admin" or (
            u.dept == t.data["dept"]
            and (u.role == "department_head" or u.zone == c.details["zone"])
        ):
            result.append(dict(ref=c.id, id=t.id, **t.data))
    return result


@router.post("/work/{key}")
async def task(key: str, body: TaskChange, db=DB, u=AUTH):
    t = await db.get(Workflow, key)
    require(t and t.kind == "task", 404)
    c = await db.get(Case, t.ref, with_for_update=True)
    await db.refresh(t)
    d = dict(t.data)
    require(
        not on_hold(c)
        and c.pack == await current(db)
        and c.state not in ("RESOLVED", "CLOSED")
    )
    senior = u.role == "admin" or (u.role == "department_head" and u.dept == d["dept"])
    require(
        senior
        or (
            u.role in ("officer", "supervisor")
            and u.dept == d["dept"]
            and u.zone == c.details["zone"]
        )
    )
    require(
        body.revision == d.get("revision", 0)
        and d["status"] not in ("done", "dismissed"),
        409,
    )
    if body.action in ("approve", "dismiss"):
        legacy = (
            body.action == "dismiss"
            and "basis" not in d
            and d["name"] in ("electric", "road")
            and d["status"] in ("ready", "blocked")
            and not d["frozen"]
            and not d["history"]
        )
        require(
            u.role == "admin" and (d["status"] == "proposed" or legacy) and body.reason
        )
        if body.action == "approve":
            await authorize_task(db, c, t, "admin")
            d = t.data
        else:
            d.update(status="dismissed", verification="admin")
        d["review_reason"] = mask(body.reason).text
    elif body.action == "release":
        require(senior and d["frozen"] and body.reason)
        d.update(frozen=False, release=body.revision)
    else:
        require(not d["frozen"] and d["status"] not in ("blocked", "proposed"), 409)
        if body.action == "transfer":
            require(
                body.reason
                and body.department != d["dept"]
                and await db.scalar(
                    select(Department.id).where(
                        Department.pack == c.pack,
                        Department.zone == c.details["zone"],
                        Department.code == body.department,
                    )
                ),
                422,
            )
            state = task_state_hash(d, c.episode)
            loop = any(
                h["from"] == body.department and h["state_hash"] == state
                for h in d["history"]
            )
            entry = {
                "from": d["dept"],
                "to": body.department,
                "reason": mask(body.reason).text,
                "at": now().isoformat(),
                "state_hash": state,
            }
            d["history"] = [*d["history"], entry]
            d.update(dept=body.department, owner=body.department, frozen=loop)
            await signal(
                db,
                c,
                "department_head" if loop else "officer",
                d["dept"],
                "task.loop" if loop else "task.ready",
                dict(
                    task=d["name"],
                    **{
                        "from": entry["from"],
                        "to": entry["to"],
                        "state_hash": state,
                    },
                )
                if loop
                else None,
            )
        elif body.action == "start":
            require(d["status"] == "ready", 409)
            d["status"] = "in_progress"
        else:
            require(d["status"] == "in_progress", 409)
            d["status"] = "done"
    if d["status"] in ("done", "dismissed"):
        tasks = await rows(db, c, "task")
        for other in tasks:
            deps = other.data.get("dependencies", [other.data["depends"]])
            if d["name"] in deps and other.data["status"] == "blocked":
                remaining = [
                    x.data["name"]
                    for x in tasks
                    if x.id != t.id
                    and x.data["name"] in deps
                    and x.data["status"] not in ("done", "dismissed")
                ]
                if remaining:
                    other.data = dict(other.data, depends=remaining[0])
                    continue
                other.data = dict(
                    other.data,
                    status="ready",
                    revision=other.data.get("revision", 0) + 1,
                )
                await notify_team(db, c, other.data)
    t.data = dict(d, revision=body.revision + 1)
    audit(
        db,
        c,
        u.id,
        "task loop frozen" if d["frozen"] else "task " + body.action,
        evidence=[key],
        task=d["name"],
        frozen=d["frozen"],
        rationale=mask(body.reason).text
        if body.reason
        else "Linked task " + body.action,
    )
    return t.data


class Clock(Input):
    hours: Literal[6, 24, 336, 0]


@router.post("/packs/clock")
async def tick(body: Clock, db=DB, u=AUTH):
    require(
        u.role == "admin"
        and os.getenv("POLICY_LAB") == "1"
        and os.getenv("MODE") == "development"
    )
    from .actions import remind_if_due

    if body.hours:
        db.add(
            Audit(
                actor=u.id,
                trace="lab-clock",
                decision=dict(reason="simulated time", hours=body.hours),
            )
        )
    for c in await db.scalars(
        select(Case)
        .where(Case.pack == await current(db), Case.state != "CLOSED")
        .with_for_update()
    ):
        if c.state == "RESOLVED":
            if not c.details.get("reminded"):
                hours = c.details.get("reminder_hours", 0) + body.hours
                c.details = dict(c.details, reminder_hours=hours)
                await remind_if_due(db, c, now() + timedelta(hours=hours))
        elif c.details.get("policy_version") in ("V2", "V3", "V4"):
            at = max(
                now(), utc(c.created) + timedelta(hours=c.details.get("demo_hours", 0))
            ) + timedelta(hours=body.hours)
            c.details = dict(
                c.details, demo_hours=(at - utc(c.created)).total_seconds() / 3600
            )
            await advance(db, c, at)
    return {"checked": True}


@router.get("/hotspots")
async def hotspots(db=DB, u=AUTH):
    require(u.role in ("officer", "supervisor", "admin", "district", "department_head"))
    # Only the lab timeline advances. Never rewrite case or evidence timestamps.
    ticks = []
    if os.getenv("POLICY_LAB") == "1" and os.getenv("MODE") == "development":
        ticks = [
            (utc(a.created), a.decision["hours"])
            for a in await db.scalars(select(Audit).where(Audit.trace == "lab-clock"))
        ]

    def event_time(at):
        return utc(at) + timedelta(
            hours=sum(hours for stamp, hours in ticks if stamp <= utc(at))
        )

    groups = {}
    query = (
        select(Case, Department)
        .join(Category, Category.id == Case.category)
        .join(Department, Category.department == Department.id)
        .where(
            Case.pack == await current(db),
            ~Case.restricted,
            ~Category.hidden,
            ~Category.sensitive,
        )
        .order_by(Case.created)
    )
    for c, d in await db.execute(query):
        if u.role not in ("admin", "district") and (
            d.code != u.dept or (u.role != "department_head" and d.zone != u.zone)
        ):
            continue
        if on_hold(c):
            continue
        key = (d.zone, c.details["category"])
        groups.setdefault(key, []).append(c)
    result = []
    for (zone, category), cases in groups.items():
        if len(cases) < 2:
            continue
        from .db import Action

        repairs = await db.execute(
            select(Action.ref, Action.created).where(
                Action.ref.in_([c.id for c in cases]),
                Action.kind.in_(
                    ["after_photo", "verified_mock_completion", "work_note"]
                ),
            )
        )
        dates = {}
        for ref, at in repairs:
            at = event_time(at)
            dates[ref] = max(at, dates.get(ref, at))
        recurring = any(
            a.id in dates
            and a.state in ("CLOSED", "RESOLVED", "REOPENED")
            and a.id != b.id
            and event_time(b.created) - dates[a.id] >= timedelta(days=14)
            and (not b.incident or a.incident != b.incident)
            for a in cases
            for b in cases
        )
        scheduled = bool(await rows(db, cases[-1], "inspection"))
        result.append(
            dict(
                scheduled=scheduled,
                zone=zone,
                category=category,
                recurring=recurring,
                simulated=bool(ticks),
                cases=[
                    dict(
                        ref=c.id,
                        at=event_time(c.created),
                        repair=dates.get(c.id),
                        state=c.state,
                    )
                    for c in cases
                ],
                recommendation="Possible repeat failure. Field inspection required."
                if recurring
                else "Compare incident reports",
            )
        )
    return result


@router.post("/hotspots/{ref}/inspect")
async def inspect(ref: str, db=DB, u=AUTH):
    c, _ = await authorized(db, u, ref)
    require(
        any(
            g["recurring"] and g["cases"][-1]["ref"] == ref
            for g in await hotspots(db, u)
        ),
        409,
    )
    if not await rows(db, c, "inspection"):
        db.add(
            Workflow(
                ref=ref,
                kind="inspection",
                key=ref + ":inspect",
                data=dict(status="scheduled"),
            )
        )
        audit(db, c, u.id, "preventive inspection scheduled")
    return dict(status="scheduled")
