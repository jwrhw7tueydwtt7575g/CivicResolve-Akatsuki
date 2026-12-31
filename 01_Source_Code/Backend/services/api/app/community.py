"""Citizen checks of completed public repairs. Only verified findings score."""

import asyncio
import base64
import hashlib
import io
import json
import os
import re
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from PIL import Image
from pydantic import Field
from sqlalchemy import case, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import aliased, defer

from .actions import reopen
from .api import AUTH, DB
from .db import (
    Audit,
    Case,
    Category,
    Completion,
    Department,
    Event,
    Recognition,
    RepairCheck,
    Revision,
    Upload,
    User,
    Workflow,
    now,
    uid,
    utc,
)
from .domain import Input, audit, can_review, current, require
from .guard import COMMAND, normalized
from .participation import sanitize
from .policy_pack import missing
from .privacy import mask, seal, unseal
from .retrieval import historical

router = APIRouter(prefix="/api/v1/community")
POINTS = 20
VALUE = case((RepairCheck.award.like("v2:%"), POINTS), else_=10)


def places():
    value = os.getenv("CIVIC_RECOGNITION_LIMIT", "5")
    return int(value) if value in {"5", "6", "7", "8", "9", "10"} else 5


async def lineage(db, pack, column):
    base = await historical(db, pack)
    return (column == base) | column.in_(
        select(Revision.pack).where(Revision.history_pack == base)
    )


async def eligible(db, pack, viewer):
    # Keep the original completion immutable. Both mappings must be public.
    original = aliased(Category)
    source = aliased(Department)
    return (
        select(Case, Department, Completion.created)
        .select_from(Case)
        .join(original, original.id == Case.category)
        .join(source, (source.id == original.department) & (source.pack == Case.pack))
        .join(Department, (Department.pack == pack) & (Department.zone == source.zone))
        .join(
            Category,
            (Category.department == Department.id) & (Category.code == original.code),
        )
        .join(
            Completion,
            (Completion.ref == Case.id) & (Completion.episode == Case.episode),
        )
        .where(
            await lineage(db, pack, Case.pack),
            Case.owner != viewer,
            ~Case.restricted,
            ~original.hidden,
            ~original.sensitive,
            ~Category.hidden,
            ~Category.sensitive,
            Case.state.in_(["RESOLVED", "CLOSED"]),
        )
    )


async def memberships(db, pack, zone):
    # Older installations can have multiple rows. Resolve consent before filtering
    # opted members, and retain a prior honour even if the latest row lacks it.
    order = [Recognition.created.desc(), Recognition.id.desc()]
    honour = [Recognition.recognized.asc().nulls_last(), Recognition.id]
    return (
        select(
            Recognition.id,
            func.row_number()
            .over(partition_by=Recognition.owner, order_by=order)
            .label("position"),
            func.max(Recognition.recognized)
            .over(partition_by=Recognition.owner)
            .label("recognized"),
            func.first_value(Recognition.program)
            .over(partition_by=Recognition.owner, order_by=honour)
            .label("program"),
        )
        .where(await lineage(db, pack, Recognition.pack), Recognition.zone == zone)
        .subquery()
    )


async def membership(db, pack, zone, owner, *, lock=False):
    members = await memberships(db, pack, zone)
    query = (
        select(Recognition, members.c.recognized, members.c.program)
        .join(members, members.c.id == Recognition.id)
        .where(Recognition.owner == owner, members.c.position == 1)
    )
    if lock:
        query = query.with_for_update(of=Recognition)
    return (await db.execute(query)).first()


@router.get("/balance")
async def balance(db=DB, u=AUTH):
    require(u.role == "citizen")
    points, confirmed = (
        await db.execute(
            select(func.coalesce(func.sum(VALUE), 0), func.count(RepairCheck.id))
            .join(Case, Case.id == RepairCheck.ref)
            .where(
                await lineage(db, await current(db), Case.pack),
                RepairCheck.owner == u.id,
                RepairCheck.award.is_not(None),
            )
        )
    ).one()
    return dict(points=points, confirmed=confirmed)


async def ranking(db, pack, zone):
    members = await memberships(db, pack, zone)
    scores = (
        select(
            RepairCheck.owner.label("owner"),
            func.sum(VALUE).label("wins"),
            func.max(RepairCheck.decided).label("last"),
        )
        .join(Case, Case.id == RepairCheck.ref)
        .where(
            await lineage(db, pack, Case.pack),
            RepairCheck.zone == zone,
            RepairCheck.award.is_not(None),
        )
        .group_by(RepairCheck.owner)
        .subquery()
    )
    return (
        await db.execute(
            select(Recognition, scores.c.wins, members.c.recognized, members.c.program)
            .join(members, members.c.id == Recognition.id)
            .join(scores, scores.c.owner == Recognition.owner)
            .where(members.c.position == 1, Recognition.opted)
            .order_by(scores.c.wins.desc(), scores.c.last, Recognition.id)
            .limit(places())
        )
    ).all()


def notice(db, owner, kind, value):
    db.add(
        Event(
            owner=owner, chat=None, kind="community." + kind, payload=value, trace=uid()
        )
    )


async def flush(db):
    try:
        await db.flush()
    except IntegrityError as exc:
        raise HTTPException(409, "Already recorded") from exc


@router.get("")
async def dashboard(zone: str = "", ref: str = "", offset: int = 0, db=DB, u=AUTH):
    require(u.role in ("citizen", "supervisor", "district", "local_leader"))
    pack = await current(db)
    zones = list(
        await db.scalars(
            select(Department.zone)
            .where(Department.pack == pack)
            .distinct()
            .order_by(Department.zone)
        )
    )
    version = (
        await db.scalar(select(Revision.version).where(Revision.pack == pack)) or "V1"
    )
    query = await eligible(db, pack, u.id)
    if u.role in ("supervisor", "local_leader"):
        require(u.zone, 403)
        zone = u.zone
    elif ref and u.role == "citizen":
        query = query.where(Case.id == ref)
        row = (await db.execute(query)).first()
        require(row, 404, "No eligible repair")
        zone = row[1].zone
    zone = zone or ("Nanded" if "Nanded" in zones else zones[0])
    require(zone in zones and offset >= 0, 422)
    query = query.where(Department.zone == zone)
    if u.role == "supervisor":
        rows = await db.execute(
            query.join(
                RepairCheck,
                (RepairCheck.ref == Case.id) & (RepairCheck.episode == Case.episode),
            )
            .add_columns(RepairCheck)
            .options(defer(RepairCheck.encrypted))
            .where(
                Department.code == u.dept,
                RepairCheck.result == "pending",
                RepairCheck.owner != u.id,
                RepairCheck.owner != Case.owner,
            )
            .order_by(RepairCheck.created)
            .limit(50)
        )
        return dict(
            zone=zone,
            policy=version,
            items=[
                dict(
                    ref=c.id,
                    category=c.details["category"],
                    episode=c.episode,
                    at=utc(check.created),
                    issue=check.issue,
                    id=check.id,
                    state=c.state,
                    department=dept.code,
                    previous_policy=c.pack != pack,
                )
                for c, dept, _, check in rows
            ],
        )
    board = await ranking(db, pack, zone)
    leaders = [
        dict(
            code=r.id,
            points=n,
            mine=r.owner == u.id,
            recognized=bool(recognized),
            program=program,
        )
        for r, n, recognized, program in board
    ]
    result = dict(
        zone=zone,
        limit=places(),
        policy=version,
        leaders=leaders
        if len(board) >= 3 or u.role in ("district", "local_leader")
        else [],
        program=os.getenv("CIVIC_RECOGNITION_PROGRAM", "").strip()[:80] or None,
    )
    if u.role in ("district", "local_leader"):
        return result
    member = await membership(db, pack, zone, u.id)
    history = (
        select(RepairCheck)
        .join(Case, Case.id == RepairCheck.ref)
        .where(
            await lineage(db, pack, Case.pack),
            RepairCheck.owner == u.id,
            RepairCheck.zone == zone,
        )
    )
    wins = await db.scalar(
        history.with_only_columns(func.coalesce(func.sum(VALUE), 0)).where(
            RepairCheck.award.is_not(None)
        )
    )
    checks = list(
        await db.scalars(
            history.options(defer(RepairCheck.encrypted))
            .order_by(RepairCheck.created.desc())
            .limit(20)
        )
    )
    rows = (
        await db.execute(
            query.order_by(Completion.created.desc(), Case.id).offset(offset).limit(11)
        )
    ).all()
    submitted = set(
        await db.execute(
            select(RepairCheck.ref, RepairCheck.episode).where(
                RepairCheck.owner == u.id,
                RepairCheck.ref.in_([c.id for c, _, _ in rows]),
            )
        )
    )
    return dict(
        **result,
        points=wins,
        opted=bool(member and member[0].opted),
        recognized=bool(member and member.recognized),
        recognition=member.program if member else None,
        more=len(rows) > 10,
        history=[
            dict(
                ref=x.ref,
                result=x.result,
                points=(POINTS if x.award.startswith("v2:") else 10) if x.award else 0,
            )
            for x in checks
        ],
        items=[
            dict(
                ref=c.id,
                episode=c.episode,
                state=c.state,
                department=dept.code,
                previous_policy=c.pack != pack,
                at=utc(completed),
                category=c.details["category"],
                demo_site=c.locality
                if c.details.get("channel") == "demo_peer"
                else None,
                submitted=(c.id, c.episode) in submitted,
            )
            for c, dept, completed in rows[:10]
        ],
    )


class Report(Input):
    episode: int = Field(ge=1)
    issue: Literal["incomplete", "recurring"]
    observation: str = Field(min_length=15, max_length=600)
    photo: str = Field(min_length=1, max_length=7000000)
    consent: Literal[True]


def screen(body):
    observation = mask(normalized(body.observation))
    letters = [ch for ch in observation.text.casefold() if ch.isalpha()]
    require(
        not COMMAND.search(observation.text)
        and not observation.risky
        and not observation.entities
        and len(letters) >= 10
        and len(set(letters)) >= 5,
        422,
        "Check the observation",
    )
    jpeg = sanitize(body.photo)
    with Image.open(io.BytesIO(jpeg)) as image:
        require(
            min(image.size) >= 96 and image.convert("L").entropy() > 2,
            422,
            "Use a clear photo",
        )
    return observation.text, jpeg, hashlib.sha256(jpeg).hexdigest()


def relevance(note, code, pack, label, base=None):
    """Use the local pack classifier, with multilingual coverage for short field notes."""
    from ml.pipeline import predict

    from .lexicon import suggest

    try:
        prediction = predict(note, pack, {code})
        if prediction is None and base and base != pack:
            prediction = predict(note, base, {code})
    except (OSError, ValueError, RuntimeError, KeyError):
        prediction = None
    if prediction and prediction["category"] == code:
        return prediction["version"]
    groups = [
        (
            {"water", "C003", "C004"},
            r"\b(?:valve|leak|tap|pipe|faucet)|गळत|रिसाव|नळ|नल",
        ),
        ({"road", "roads", "C001"}, r"\b(?:asphalt|tarmac|pothole|roadway)|डांबर"),
        ({"lights", "C009"}, r"\b(?:bulb|lamp|light pole)|बल्ब"),
        ({"garbage", "C006", "C007"}, r"\b(?:rubbish|trash|waste|bins?)\b"),
    ]
    matching = suggest(note, {code}) is not None
    for family, pattern in groups:
        if code in family:
            matching |= bool(suggest(note, family) or re.search(pattern, note, re.I))
    terms = [
        x
        for x in label.casefold().split()
        if len(x) >= 5
        and x not in {"other", "issue", "service", "complaint", "problem", "repair"}
    ]
    require(
        matching or any(x in note.casefold() for x in terms),
        422,
        "Describe the repair category",
    )
    return "category-terms-v1"


def verify_photo(raw, jpeg, old, sites, prior=()):
    from .domain import completion_distance_limit
    from .geo import distance_m, valid_pin
    from .inspection import compare, hashes
    from .sync import photo_coordinates

    new_ph = []
    after, _ = hashes(jpeg, new_ph)
    for previous in (old, *prior):
        old_ph = []
        before, _ = hashes(previous, old_ph)
        require(
            jpeg != previous
            and compare(before, after) > 5
            and compare(old_ph, new_ph) > 6,
            409,
            "Use a new site photo",
        )
    with Image.open(io.BytesIO(base64.b64decode(raw))) as im:
        gps = photo_coordinates(im)
        require(gps or 34853 not in im.getexif(), 422, "Check the repair location")
    pins = [pin for pin in sites if valid_pin(*pin)]
    if gps and pins:
        require(
            all(distance_m(*gps, *pin) <= completion_distance_limit() for pin in pins),
            422,
            "Check the repair location",
        )
        return "near"
    return "unavailable"


@router.post("/{ref}/report")
async def report(ref: str, body: Report, db=DB, u=AUTH):
    require(u.role == "citizen")
    pack = await current(db)
    query = (
        (await eligible(db, pack, u.id))
        .add_columns(Category)
        .where(Case.id == ref, Case.episode == body.episode)
    )
    if db.bind.dialect.name == "sqlite":
        await db.execute(update(User).where(User.id == u.id).values(role=User.role))
    await db.get(User, u.id, with_for_update=True)
    row = (await db.execute(query.with_for_update())).first()
    require(row, 404, "No eligible repair")
    c, dept, _, cat = row
    require(c.owner != u.id)
    recent = select(func.count()).select_from(RepairCheck)
    cutoff = now() - timedelta(minutes=10)
    require(
        await db.scalar(
            recent.where(
                RepairCheck.owner == u.id,
                RepairCheck.created >= now() - timedelta(days=1),
            )
        )
        < 5
        and await db.scalar(
            recent.where(RepairCheck.ref == ref, RepairCheck.created >= cutoff)
        )
        < 5
        and not await db.scalar(
            select(RepairCheck.id).where(
                RepairCheck.owner == u.id,
                RepairCheck.result == "rejected",
                RepairCheck.decided > cutoff,
            )
        )
        and await db.scalar(
            select(func.count(Audit.id)).where(
                Audit.actor == u.id,
                Audit.created > cutoff,
                Audit.decision["reason"].as_string() == "repair_screen_failed",
            )
        )
        < 5,
        429,
        "Please wait before trying again",
    )
    require(
        not await db.scalar(
            select(RepairCheck.id).where(
                RepairCheck.owner == u.id,
                RepairCheck.ref == ref,
                RepairCheck.episode == c.episode,
            )
        ),
        409,
    )
    proof = await db.scalar(
        select(Completion).where(Completion.ref == ref, Completion.episode == c.episode)
    )
    try:
        note, jpeg, digest = await asyncio.to_thread(screen, body)
        require(
            not await db.scalar(
                select(Completion.id).where(Completion.digest == digest)
            ),
            409,
            "Use a new site photo",
        )
        require(
            not await db.scalar(
                select(RepairCheck.id).where(RepairCheck.digest == digest)
            ),
            409,
            "Use a new site photo",
        )
        # Compare crops and re-encodings of the original evidence and other
        # submissions for this repair, in addition to the completion photo.
        prior = [
            unseal(upload.encrypted, c.chat + upload.digest)
            for upload in await db.scalars(
                select(Upload).where(Upload.chat == c.chat, Upload.complete)
            )
        ]
        for check in await db.scalars(
            select(RepairCheck).where(
                RepairCheck.ref == ref,
                RepairCheck.episode == c.episode,
                RepairCheck.result == "pending",
            )
        ):
            data = json.loads(unseal(check.encrypted, check.id))
            prior.append(base64.b64decode(data["photo"]))
        location = await asyncio.to_thread(
            verify_photo,
            body.photo,
            jpeg,
            unseal(proof.encrypted, f"{ref}:{c.episode}"),
            [(c.lat, c.lon), (proof.lat, proof.lon)],
            prior,
        )
        from . import deepfake

        ai_check = await deepfake.screen(deepfake.decode(body.photo))
        model = await asyncio.to_thread(
            relevance,
            note,
            cat.code,
            pack,
            (cat.policy_data or {}).get("subcategory") or cat.code,
            await historical(db, pack),
        )
    except HTTPException as exc:
        # Commit only the failed attempt. Never log excluded photos, notes or GPS.
        db.add(
            Audit(
                actor=u.id,
                trace=uid(),
                decision=dict(reason="repair_screen_failed", status=exc.status_code),
            )
        )
        return JSONResponse({"detail": exc.detail}, status_code=exc.status_code)
    key = uid()
    data = json.dumps(
        dict(
            note=note,
            location=location,
            model=model,
            ai_check=ai_check,
            photo=base64.b64encode(jpeg).decode(),
        )
    ).encode()
    db.add(
        RepairCheck(
            id=key,
            owner=u.id,
            ref=ref,
            episode=c.episode,
            zone=dept.zone,
            issue=body.issue,
            encrypted=seal(data, key),
            digest=digest,
        )
    )
    await flush(db)
    audit(
        db,
        c,
        "participant",
        "repair_screened",
        evidence=[key],
        model=model,
        location=location,
        ai_check=ai_check,
        outcome="Pending image review"
        if ai_check["ai_generated"]
        else "Pending field verification",
    )
    for owner in await db.scalars(
        select(User.id).where(
            User.role == "supervisor",
            User.dept == dept.code,
            User.zone == dept.zone,
            User.id != c.owner,
        )
    ):
        notice(db, owner, "pending", dict(ref=ref))
    return dict(result="pending", points=0)


async def pending(db, u, key):
    require(u.role == "supervisor")
    ref = await db.scalar(select(RepairCheck.ref).where(RepairCheck.id == key))
    require(ref, 404)
    if db.bind.dialect.name == "sqlite":
        await db.execute(
            update(Case).where(Case.id == ref).values(version=Case.version)
        )
    pack = await current(db)
    c = await db.get(Case, ref, with_for_update=True)
    check = await db.get(RepairCheck, key, with_for_update=True)
    require(
        c and check and u.id not in (c.owner, check.owner) and check.owner != c.owner
    )
    require(
        check.result == "pending"
        and c.episode == check.episode
        and c.state in ("CLOSED", "RESOLVED"),
        409,
    )
    row = (
        await db.execute(
            (await eligible(db, pack, u.id)).add_columns(Category).where(Case.id == ref)
        )
    ).first()
    require(row and can_review(u, c, row[1]) and check.zone == row[1].zone)
    return c, row[3], check


@router.get("/checks/{key}")
async def evidence(key: str, db=DB, u=AUTH):
    c, _, check = await pending(db, u, key)
    audit(db, c, u.id, "repair_evidence_viewed", evidence=[key])
    data = json.loads(unseal(check.encrypted, key))
    proof = await db.scalar(
        select(Completion).where(
            Completion.ref == c.id, Completion.episode == check.episode
        )
    )
    if proof:
        data["after"] = base64.b64encode(
            unseal(proof.encrypted, f"{c.id}:{check.episode}")
        ).decode()
    return data


class Decision(Input):
    outcome: Literal["confirmed", "rejected"]
    field_checked: Literal[True]


@router.post("/checks/{key}")
async def decide(key: str, body: Decision, db=DB, u=AUTH):
    c, cat, check = await pending(db, u, key)
    require(
        await db.scalar(
            select(Audit.id).where(
                Audit.ref == c.id,
                Audit.actor == u.id,
                Audit.decision["reason"].as_string() == "repair_evidence_viewed",
                Audit.decision["evidence"][0].as_string() == key,
            )
        ),
        409,
        "Review evidence first",
    )
    check.reviewer = u.id
    check.result = body.outcome
    check.decided = now()
    if body.outcome == "confirmed":
        check.award = f"v2:{c.id}:{c.episode}"
        db.add(
            Workflow(
                key=check.award,
                kind="credit",
                ref=c.id,
                data=dict(check=check.id, points=POINTS),
            )
        )
    await flush(db)
    audit(
        db,
        c,
        u.id,
        "repair_" + body.outcome,
        evidence=[key],
        outcome=body.outcome,
        points=POINTS if check.award else 0,
    )
    if check.award:
        pack = await current(db)
        if c.pack != pack:
            meta = cat.policy_data or {}
            version = (
                await db.scalar(select(Revision.version).where(Revision.pack == pack))
                or "V1"
            )
            previous = c.pack
            c.pack, c.category = pack, cat.id
            c.details = dict(
                c.details,
                policy_version=version,
                evidence_mode=meta.get("evidence", "original"),
                followup=missing(meta, c.details.get("answers") or {}),
            )
            audit(
                db,
                c,
                u.id,
                "policy reassigned",
                previous_pack=previous,
                evidence=[cat.id],
            )
        await reopen(db, c, cat, "Verified incomplete repair", u.id)
    notice(db, check.owner, "decision", dict(ref=c.id, result=check.result))
    return dict(result=check.result, points=POINTS if check.award else 0)


class Enroll(Input):
    zone: str
    opted: bool


@router.post("/enroll")
async def enroll(body: Enroll, db=DB, u=AUTH):
    require(u.role == "citizen")
    pack = await current(db)
    require(
        await db.scalar(
            select(RepairCheck.id)
            .join(Case, Case.id == RepairCheck.ref)
            .where(
                await lineage(db, pack, Case.pack),
                RepairCheck.owner == u.id,
                RepairCheck.zone == body.zone,
                RepairCheck.award.is_not(None),
            )
        ),
        409,
    )
    member = await membership(db, pack, body.zone, u.id, lock=True)
    if member:
        row = member[0]
    else:
        row = Recognition(owner=u.id, pack=await historical(db, pack), zone=body.zone)
        db.add(row)
    row.opted = body.opted
    await flush(db)
    return dict(opted=row.opted)


@router.post("/recognize/{key}")
async def recognize(key: str, db=DB, u=AUTH):
    require(u.role in ("district", "local_leader"))
    pack = await current(db)
    if db.bind.dialect.name == "sqlite":
        await db.execute(
            update(Recognition)
            .where(Recognition.id == key)
            .values(opted=Recognition.opted)
        )
    row = await db.get(Recognition, key, with_for_update=True)
    require(row and row.opted, 404)
    member = await membership(db, pack, row.zone, row.owner)
    require(member and member[0].id == key, 404)
    require(u.role == "district" or row.zone == u.zone)
    require(not member.recognized, 409)
    board = await ranking(db, pack, row.zone)
    rank = next(
        (i for i, (candidate, *_) in enumerate(board, 1) if candidate.id == key), None
    )
    require(rank, 409)
    row.recognized = now()
    row.rank = rank
    row.leader = u.id
    row.program = os.getenv("CIVIC_RECOGNITION_PROGRAM", "").strip()[:80] or None
    db.add(
        Audit(
            actor=u.id,
            trace=key,
            decision=dict(reason="local recognition", rank=rank, simulated=True),
        )
    )
    notice(db, row.owner, "recognition", dict(zone=row.zone))
    return dict(rank=rank, program=row.program)
