"""Episode-scoped escalation receipts and limited oversight views."""

from datetime import datetime, timedelta
from typing import Literal

from sqlalchemy import select

from .db import Action, now, utc

STEPS = {
    "pre_breach": -4,
    "breach": 0,
    "department_escalation": 24,
    "district_escalation": 48,
    "mandatory_review": 72,
}
OVERSIGHT = ("department_head", "district")
DelayReason = Literal["materials", "access", "weather", "coordination", "inspection"]


def due(c, at):
    if not c.deadline or c.state in ("CLOSED", "RESOLVED"):
        return []
    elapsed = utc(at) - utc(c.deadline)
    return [
        kind
        for kind, hours in STEPS.items()
        if elapsed >= timedelta(hours=hours) and (hours >= 0 or elapsed < timedelta(0))
    ]


def recipient(c, kind):
    if c.restricted:
        return "reviewer"
    return {
        "pre_breach": "officer",
        "breach": "supervisor",
        "department_escalation": "department_head",
        "district_escalation": "district",
        "mandatory_review": "district",
    }[kind]


async def summaries(db, cases):
    """Read only active-episode receipts. Never carry approvals across reopen."""
    active = {c.id: c for c in cases if c.state not in ("RESOLVED", "CLOSED")}
    if not active:
        return {}
    rows = await db.scalars(
        select(Action).where(
            Action.ref.in_(active),
            Action.kind.in_(
                [*STEPS, *("ack_" + s for s in STEPS), "delay_update", "admin_review"]
            ),
        )
    )
    grouped = {}
    for a in rows:
        if not a.key.startswith(f"{a.ref}:{active[a.ref].episode}:"):
            continue
        data = grouped.setdefault(a.ref, {})
        if a.kind in STEPS or a.kind.startswith("ack_"):
            data[a.kind] = a
        elif (
            a.kind not in data or a.payload["version"] > data[a.kind].payload["version"]
        ):
            data[a.kind] = a
    result = {}
    for ref, actions in grouped.items():
        step = next((s for s in reversed(STEPS) if s in actions), None)
        if not step:
            continue
        c = active[ref]
        update = actions.get("delay_update")
        plan = update.payload if update else {}
        review = actions.get("admin_review")
        pending = step != "pre_breach" and (
            plan.get("step") != step or datetime.fromisoformat(plan["target"]) <= now()
        )
        result[ref] = dict(
            step=step,
            acknowledged="ack_" + step in actions,
            recipient=recipient(c, step),
            reason=plan.get("reason"),
            target=plan.get("target"),
            needs_update=pending,
            needs_review=step == "mandatory_review"
            and (pending or not review or review.payload["plan"] != update.id),
        )
    return result


async def current_alert(db, c):
    return (await summaries(db, [c])).get(c.id)


def oversight_allowed(u, c, dept, alert):
    if not alert or c.restricted:
        return False
    hours = STEPS[alert["step"]]
    return (u.role == "department_head" and u.dept == dept.code and hours >= 24) or (
        u.role == "district" and hours >= 48
    )
