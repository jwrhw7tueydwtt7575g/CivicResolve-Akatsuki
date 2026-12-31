from collections import Counter
from typing import Literal

from fastapi import APIRouter
from sqlalchemy import select

from . import sla
from .actions import find, record, resolution, status
from .api import AUTH, DB, authorized, queue
from .db import Action, Case, Incident, Pack, utc
from .domain import Confirm, audit, mapping, owned, require, view
from .privacy import mask

router = APIRouter(prefix="/api/v1")


@router.post("/grievances/{ref}/dispute")
async def dispute(ref: str, body: Confirm, db=DB, u=AUTH):
    return await resolution(db, await owned(db, u, ref), u, body, True)


@router.post("/grievances/{ref}/confirm-resolution")
async def accept(ref: str, body: Confirm, db=DB, u=AUTH):
    return await resolution(db, await owned(db, u, ref), u, body, False)


@router.post("/officer/{ref}/link")
async def link(ref: str, body: Confirm, db=DB, u=AUTH):
    c, _ = await authorized(db, u, ref)
    action = await find(db, c, "possible_duplicate")
    require(
        action
        and not c.restricted
        and c.version == body.version
        and not c.incident
        and c.state == "HUMAN_REVIEW",
        409,
    )
    group = await db.get(Incident, action.payload["candidate"], with_for_update=True)
    require(group, 409, "candidate missing")
    anchor = await db.get(Case, group.anchor, with_for_update=True)
    require(
        anchor
        and anchor.state not in ("RESOLVED", "CLOSED")
        and anchor.incident == group.id
        and group.zone == c.details["zone"]
        and group.service == c.details["category"]
        and anchor.pack == c.pack
        and anchor.category == c.category
        and not anchor.restricted
        and abs((utc(c.created) - utc(anchor.created)).total_seconds()) <= 172800,
        409,
        "Incident candidate expired",
    )
    c.incident = group.id
    await record(db, c, "link_approved", dict(incident=group.id), u.id, False)
    await status(db, c, "IN_PROGRESS", u.id)
    return view(c)


@router.get("/supervisor/incidents")
async def incidents(db=DB, u=AUTH):
    require(u.role == "supervisor")
    groups = Counter(
        (r["category"], r["zone"])
        for r in {
            r["incident"]: r
            for r in await queue(db, u)
            if r["incident"] and not r["restricted"]
        }.values()
    )
    return [
        dict(category=k[0], zone=k[1], incidents=n) for k, n in groups.items() if n >= 3
    ]


@router.get("/supervisor/sla")
async def alerts(db=DB, u=AUTH):
    require(u.role == "supervisor")
    active = {
        r["ref"]: r["episode"]
        for r in await queue(db, u)
        if r["state"] not in ("CLOSED", "RESOLVED")
    }
    latest = {}
    for action in await db.scalars(
        select(Action).where(Action.ref.in_(active), Action.kind.in_(sla.STEPS))
    ):
        if action.key != f"{action.ref}:{active[action.ref]}:{action.kind}":
            continue
        if (
            action.ref not in latest
            or sla.STEPS[action.kind] > sla.STEPS[latest[action.ref]["kind"]]
        ):
            latest[action.ref] = dict(
                ref=action.ref,
                kind=action.kind,
                at=utc(action.created),
                **action.payload,
            )
    return list(latest.values())


class Correction(Confirm):
    category: str
    consent: Literal[True]


@router.post("/officer/{ref}/correction")
async def correct(ref: str, body: Correction, db=DB, u=AUTH):
    c, _ = await authorized(db, u, ref)
    require(
        not c.restricted
        and c.version == body.version
        and body.category != c.details["category"]
        and not await find(db, c, "correction"),
        409,
    )
    cat, _ = await mapping(db, c.pack, dict(c.details, category=body.category))
    require(not cat.sensitive and not cat.hidden and (await db.get(Pack, c.pack)).demo)
    a = await record(
        db, c, "correction", dict(category=cat.code, consent=True), u.id, False
    )
    return {"id": a.id}


@router.get("/supervisor/corrections")
async def corrections(db=DB, u=AUTH):
    require(u.role == "supervisor")
    allowed = {r["ref"] for r in await queue(db, u) if not r["restricted"]}
    result = []
    for a in await db.scalars(
        select(Action).where(Action.ref.in_(allowed), Action.kind == "correction")
    ):
        c = await db.get(Case, a.ref)
        if not a.payload.get("consent"):
            continue
        audit(db, c, u.id, "correction export")
        result.append(
            dict(
                description=mask(c.details["description"]).text,
                category=a.payload["category"],
                pack=c.pack,
            )
        )
    return result


@router.post("/supervisor/{ref}/acknowledge")
async def acknowledge(ref: str, body: Confirm, db=DB, u=AUTH):
    c, _ = await authorized(db, u, ref)
    require(u.role == "supervisor" and not c.restricted and c.version == body.version)
    current = await sla.current_alert(db, c)
    alert = await find(db, c, current["step"]) if current else None
    require(alert, 409)
    kind = "ack_" + alert.kind
    a = await find(db, c, kind) or await record(
        db, c, kind, dict(alert=alert.id), u.id, False
    )
    return {"id": a.id}
