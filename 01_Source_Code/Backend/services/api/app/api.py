import hmac
import json
import os
from asyncio import to_thread
from datetime import timedelta
from typing import Literal

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBearer
from pydantic import ConfigDict, Field
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError

from . import i18n, sla
from .db import (
    Action,
    Case,
    Category,
    Chat,
    CircleVote,
    Department,
    Operation,
    Support,
    User,
    Vault,
    database,
    now,
    uid,
    utc,
)
from .domain import (
    Confirm,
    Draft,
    Input,
    audit,
    can_review,
    completion_distance_limit,
    current,
    edit,
    emit,
    fingerprint,
    mapping,
    owned,
    require,
    scoped_chat,
    snapshot,
    submit,
    view,
)
from .geo import snap_pin
from .importer import DEMO_ACCOUNTS
from .lexicon import aliases, suggest
from .privacy import unseal

router = APIRouter(prefix="/api/v1")
DB = Depends(database, scope="function")


class Login(Input):
    account: str = Field(max_length=64)
    password: str = Field(max_length=200)


_decoy_hash = None


def decoy():
    # Unknown accounts still perform one Argon2 verification so login timing
    # does not reveal which account names exist.
    global _decoy_hash
    if _decoy_hash is None:
        _decoy_hash = PasswordHasher().hash("civicresolve-decoy-password")
    return _decoy_hash


def key():
    secret = os.environ["JWT_KEY"]
    require(len(secret) >= 32, 503)
    return secret


MFA_SLOT = "auth:mfa"
MFA_TTL = timedelta(minutes=5)
MFA_ATTEMPTS = 5


class SessionResponse(Input):
    account: str
    role: str
    dept: str | None
    zone: str | None
    token: str


class ChallengeResponse(Input):
    mfa_required: Literal[True]
    challenge: str


class Verification(Input):
    model_config = ConfigDict(str_strip_whitespace=False)
    challenge: str = Field(min_length=1, max_length=2048)
    code: str = Field(pattern=r"^[0-9]{6}$", max_length=6)


def demo_code():
    enabled = os.getenv("MFA_ENABLED", "0")
    if enabled == "0":
        return None
    code = os.getenv("MFA_DEMO_CODE", "")
    require(
        enabled == "1"
        and os.getenv("MODE") == "development"
        and len(code) == 6
        and code.isascii()
        and code.isdigit(),
        503,
        "MFA unavailable",
    )
    return code


async def mfa_slot(db, account):
    # Serialize issuance, failed attempts and consumption across API workers.
    # Application operation keys are UUIDs. This private slot is bounded to
    # one record per account and holds neither a code nor a bearer credential.
    if db.bind.dialect.name == "sqlite":
        await db.execute(update(User).where(User.id == account).values(role=User.role))
    user = await db.get(User, account, with_for_update=True, populate_existing=True)
    slot = await db.scalar(
        select(Operation)
        .where(Operation.owner == account, Operation.key == MFA_SLOT)
        .with_for_update()
    )
    return user, slot


def challenge_fingerprint(user, challenge):
    return fingerprint([challenge, user.password, user.role, user.dept, user.zone])


async def issue_challenge(db, user):
    password_hash = user.password
    user, slot = await mfa_slot(db, user.id)
    require(user and user.password == password_hash and user.role != "citizen", 401)
    challenge = jwt.encode(
        dict(sub=user.id, aud="civic-mfa", exp=now() + MFA_TTL, jti=uid()),
        key(),
        algorithm="HS256",
    )
    if not slot:
        slot = Operation(owner=user.id, key=MFA_SLOT)
        db.add(slot)
    slot.fingerprint = challenge_fingerprint(user, challenge)
    slot.receipt = {"attempts": 0}
    return dict(mfa_required=True, challenge=challenge)


@router.post("/auth", response_model=SessionResponse | ChallengeResponse)
async def login(body: Login, db=DB):
    user = await db.get(User, body.account)
    try:
        if user:
            ok = await to_thread(PasswordHasher().verify, user.password, body.password)
        else:
            await to_thread(PasswordHasher().verify, decoy(), body.password)
            ok = False
        require(ok, 401)
    except VerificationError:
        require(False, 401)
    if user.role != "citizen" and demo_code() is not None:
        return await issue_challenge(db, user)
    return signed(user)


@router.post("/auth/mfa", response_model=SessionResponse)
async def verify_mfa(body: Verification, db=DB):
    expected = demo_code()
    require(expected is not None, 404)
    try:
        claims = jwt.decode(
            body.challenge,
            key(),
            algorithms=["HS256"],
            audience="civic-mfa",
            options={"require": ["sub", "exp", "jti", "aud"]},
        )
    except jwt.InvalidTokenError:
        raise HTTPException(401, "MFA restart") from None
    user, slot = await mfa_slot(db, claims["sub"])
    require(
        user
        and user.role != "citizen"
        and slot
        and claims["exp"] > now().timestamp()
        and hmac.compare_digest(
            slot.fingerprint, challenge_fingerprint(user, body.challenge)
        ),
        401,
        "MFA restart",
    )
    if not hmac.compare_digest(body.code, expected):
        attempts = slot.receipt["attempts"] + 1
        # Return a response so the transaction commits the failed attempt.
        if attempts >= MFA_ATTEMPTS:
            await db.delete(slot)
            return JSONResponse({"detail": "MFA restart"}, status_code=401)
        slot.receipt = {"attempts": attempts}
        return JSONResponse({"detail": "Incorrect demo code"}, status_code=401)
    await db.delete(slot)
    return signed(user, verified=True)


class Signup(Login):
    model_config = ConfigDict(str_strip_whitespace=False)
    account: str = Field(pattern=r"^[a-z][a-z0-9_-]{2,47}$")
    password: str = Field(min_length=12, max_length=200)


@router.post("/signup", status_code=201)
async def signup(body: Signup, db=DB):
    require(body.password.strip() == body.password, 422, "Remove outer whitespace")
    reserved = {name for name, *_ in DEMO_ACCOUNTS}
    require(body.account not in reserved, 409, "Account unavailable")
    user = User(
        id=body.account,
        password=await to_thread(PasswordHasher().hash, body.password),
        role="citizen",
    )
    db.add(user)
    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(409, "Account unavailable") from None
    return signed(user)


def signed(user, *, verified=False):
    return dict(
        account=user.id,
        role=user.role,
        dept=user.dept,
        zone=user.zone,
        token=jwt.encode(
            dict(
                sub=user.id,
                exp=now() + timedelta(hours=1),
                aud="civic",
                **({"mfa": True} if verified else {}),
            ),
            key(),
            algorithm="HS256",
        ),
    )


async def actor(auth=Depends(HTTPBearer()), db=DB):
    try:
        claims = jwt.decode(
            auth.credentials,
            key(),
            algorithms=["HS256"],
            audience="civic",
            options={"require": ["sub", "exp"]},
        )
    except jwt.InvalidTokenError:
        require(False, 401)
    u = await db.get(User, claims["sub"])
    require(u, 401)
    if u.role != "citizen" and demo_code() is not None:
        require(claims.get("mfa") is True, 401)
    return u


AUTH = Depends(actor, scope="function")


@router.get("/catalog")
async def catalog(db=DB, u=AUTH):
    pack = await current(db)
    rows = (
        await db.execute(
            select(Category, Department).join(Department).where(Department.pack == pack)
        )
    ).all()
    return dict(
        pack=pack,
        lab=os.getenv("MODE") == "development" and os.getenv("POLICY_LAB") == "1",
        items=[
            dict(
                code=c.code,
                zone=d.zone,
                department=d.code,
                hours=c.hours,
                aliases=aliases(c.code),
                questions=(c.policy_data or {}).get("questions", {}),
                label=(c.policy_data or {}).get("subcategory", c.code),
            )
            for c, d in rows
        ],
    )


@router.post("/intake/sessions")
async def start(db=DB, u=AUTH):
    require(u.role == "citizen")
    chat = Chat(owner=u.id, pack=await current(db))
    db.add(chat)
    await db.flush()
    return {"chat": chat.id}


@router.put("/intake/sessions/{id}/draft")
async def draft(id: str, body: Draft, db=DB, u=AUTH):
    chat = await scoped_chat(db, u, id)
    saved = await edit(db, u, chat, body)
    lang = chat.draft["lang"]
    await emit(
        db,
        chat,
        "message.delta",
        dict(text=i18n.t("saved", lang), mode="saved", lang=lang),
    )
    return saved


class TeamChoice(Input):
    version: int
    selected_services: list[Literal["water", "electric", "road", "drainage"]] = Field(
        min_length=1, max_length=4
    )


@router.put("/intake/sessions/{id}/teams")
async def choose_teams(id: str, body: TeamChoice, db=DB, u=AUTH):
    # A choice must not rewrite masked text, consent, policy answers or evidence.
    chat = await scoped_chat(db, u, id, finalize=True)
    options = chat.draft.get("dept_clarification")
    require(
        options
        and chat.version == body.version
        and chat.pack == await current(db)
        and not chat.draft.get("missing")
        and not chat.draft.get("risk")
        and not await db.scalar(select(Case.id).where(Case.chat == id))
        and not await db.scalar(select(Support.id).where(Support.chat == id)),
        409,
        "Refresh the draft",
    )
    offered = [item["service"] for item in options["candidates"]]
    selected = set(body.selected_services)
    require(
        options["primary"] in selected and selected.issubset(offered),
        422,
        "Choose available teams",
    )
    confirmed = [name for name in offered if name in selected]
    chat.draft = dict(
        chat.draft,
        selected_services=confirmed,
        dept_clarification=dict(options, confirmed=confirmed),
    )
    chat.version += 1
    result = snapshot(chat)
    await emit(db, chat, "draft", result)
    lang = chat.draft.get("lang", "en")
    await emit(
        db,
        chat,
        "message.delta",
        dict(text=i18n.t("saved", lang), mode="saved", lang=lang),
    )
    return result


@router.post("/intake/sessions/{id}/confirm")
async def confirm(id: str, body: Confirm, db=DB, u=AUTH):
    await db.get(User, u.id, with_for_update=True)
    try:
        return await submit(db, u, await scoped_chat(db, u, id, finalize=True), body)
    except IntegrityError:
        # Concurrent double confirmation on SQLite (no row locks) surfaces as a
        # recoverable conflict instead of a 500. PostgreSQL serializes on the
        # account lock above and replays the saved receipt.
        raise HTTPException(409, "conflict, retry") from None


async def linked_work(db, cases):
    from .db import Workflow

    refs = [case.id for case in cases if not case.restricted]
    result = {}
    if not refs:
        return result
    for task in await db.scalars(
        select(Workflow)
        .where(Workflow.ref.in_(refs), Workflow.kind == "task")
        .order_by(Workflow.created)
    ):
        if task.data["status"] in ("dismissed", "proposed"):
            continue
        summary = {
            key: task.data.get(key)
            for key in (
                "name",
                "dept",
                "owner",
                "status",
                "depends",
                "frozen",
                "deadline",
            )
        }
        result.setdefault(task.ref, []).append(summary)
    return result


@router.get("/grievances")
async def mine(db=DB, u=AUTH):
    cases = list(
        await db.scalars(
            select(Case)
            .where(Case.owner == u.id)
            .order_by(Case.created.desc())
            .limit(100)
        )
    )
    alerts = await sla.summaries(db, cases)
    teams = await linked_work(db, cases)
    return [
        dict(**view(c), linked_work=teams.get(c.id, []), sla=alerts.get(c.id))
        for c in cases
    ]


@router.get("/grievances/{ref}")
async def track(ref: str, db=DB, u=AUTH):
    c = await owned(db, u, ref)
    return dict(
        **view(c),
        linked_work=(await linked_work(db, [c])).get(c.id, []),
        sla=await sla.current_alert(db, c),
        actions=[
            dict(kind=a.kind, at=utc(a.created), id=a.id)
            for a in await db.scalars(
                select(Action).where(Action.ref == ref).order_by(Action.created)
            )
        ],
    )


@router.get("/officer/queue")
async def queue(db=DB, u=AUTH, live: bool = False):
    if u.role in sla.OVERSIGHT:
        district_map = live and u.role == "district"
        query = (
            select(Case, Department)
            .join(Category, Case.category == Category.id)
            .join(Department, Category.department == Department.id)
            .where(
                Case.pack == await current(db),
                ~Case.restricted,
                ~Category.hidden,
                ~Category.sensitive,
                Case.state.notin_(["RESOLVED", "CLOSED"]),
            )
        )
        if not district_map:
            query = query.where(
                select(Action.id)
                .where(Action.ref == Case.id, Action.kind == "department_escalation")
                .exists(),
            )
        if u.role == "department_head":
            query = query.where(Department.code == u.dept)
        items = (await db.execute(query)).all()
        alerts = await sla.summaries(db, [c for c, _ in items])

        teams = await linked_work(db, [c for c, _ in items])

        def district_location(c):
            if not district_map or c.lat is None or c.lon is None:
                return None
            lat, lon = snap_pin(c.lat, c.lon)
            return dict(lat=lat, lon=lon, precision="snapped", locality=None)

        return [
            dict(
                ref=c.id,
                state=c.state,
                urgency=c.details.get("urgency", "unknown"),
                location=district_location(c),
                zone=d.zone,
                department=d.code,
                category=c.details.get("category"),
                version=c.version,
                deadline=utc(c.deadline),
                episode=c.episode,
                sla=alerts.get(c.id)
                if sla.oversight_allowed(u, c, d, alerts.get(c.id))
                else None,
                oversight=True,
                linked_work=teams.get(c.id, []),
                **{
                    k: c.details[k]
                    for k in (
                        "impact",
                        "verification",
                        "policy_version",
                        "evidence_mode",
                        "followup",
                        "linked_services",
                        "notified_depts",
                        "ai_review_required",
                    )
                    if k in c.details
                },
            )
            for c, d in items
            if district_map or sla.oversight_allowed(u, c, d, alerts.get(c.id))
        ]
    admin = u.role == "admin"
    require(admin or u.role in ("officer", "reviewer", "supervisor"))
    query = (
        select(Case, Department, Category)
        .join(Category, Case.category == Category.id)
        .join(Department, Category.department == Department.id)
        .where(
            Department.pack == await current(db),
            Case.pack == await current(db),
        )
    )
    if admin:
        query = query.where(
            ~Case.restricted,
            ~Category.hidden,
            ~Category.sensitive,
        )
    else:
        query = query.where(
            Department.zone == u.zone,
            Department.code == u.dept,
        )
    rows = (await db.execute(query)).all()
    rows = [
        (c, d, cat)
        for c, d, cat in rows
        if can_review(u, c, d)
        and (u.role == "reviewer" or not (cat.hidden or cat.sensitive))
    ]
    permitted = {c.id for c, _, _ in rows}
    alerts = await sla.summaries(db, [c for c, _, _ in rows])
    teams = await linked_work(db, [c for c, _, _ in rows])
    permitted_chats = [c.chat for c, _, _ in rows]
    vaults = (
        set(
            await db.scalars(
                select(Chat.id).where(
                    Chat.id.in_(permitted_chats), Chat.vault.is_not(None)
                )
            )
        )
        if permitted_chats
        else set()
    )
    episodes = {c.id: c.episode for c, _, _ in rows}
    info = {}
    for a in await db.scalars(
        select(Action).where(Action.ref.in_(permitted)).order_by(Action.created)
    ):
        if a.kind in (
            "possible_duplicate",
            "closure_alert",
            "community_review",
        ) and not a.key.startswith(f"{a.ref}:{episodes[a.ref]}:"):
            continue
        data = info.setdefault(a.ref, {})
        if a.kind == "analysis":
            syn = a.payload.get("synthesis") or {}
            data.update(
                reason=a.payload["decision"],
                evidence=a.payload.get("retrieval", {})
                .get("value", {})
                .get("evidence", []),
                summary=syn.get("summary"),
                next_step=syn.get("next_step"),
                **a.payload.get("impact", {}).get("value", {}),
            )
        if a.kind in ("officer_eta", "delay_update") and a.key.startswith(
            f"{a.ref}:{episodes[a.ref]}:"
        ):
            data["estimate"] = a.payload["target"]
        if a.kind == "closure_alert":
            data["closure_alert"] = a.payload["reason"]
        if a.kind == "community_review":
            data["community_review"] = a.payload["episode"]
        if a.kind == "possible_duplicate":
            data["duplicate"] = a.payload
        data["last_action"] = a.kind
        if a.kind == "department_transfer":
            # Preserve the previous decision in the passport, not as live guidance.
            data.clear()
            data["last_action"] = a.kind
    for ref, episode, total, active in await db.execute(
        select(
            CircleVote.ref,
            CircleVote.episode,
            func.count(),
            func.count().filter(CircleVote.signal == "active"),
        )
        .join(Case, Case.id == CircleVote.ref)
        .where(CircleVote.ref.in_(permitted), CircleVote.episode == Case.episode)
        .group_by(CircleVote.ref, CircleVote.episode)
        .having(func.count() >= 3)
    ):
        info.setdefault(ref, {})["circle"] = dict(total=total, active=active)
    groups = {}
    for row, _, _ in rows:
        if row.incident and row.id in info and not row.restricted:
            groups.setdefault(row.incident, []).append(row.id)
    for ref, detail in info.items():
        candidate = detail.get("duplicate")
        if candidate:
            related = groups.get(candidate["candidate"], [])
            detail["duplicate"] = dict(candidate, related=related)
    for ref, count in await db.execute(
        select(Support.ref, func.count())
        .where(Support.ref.in_(permitted))
        .group_by(Support.ref)
    ):
        item = info.setdefault(ref, {})
        item["supporters"] = count + 1
        item["priority"] = round(
            min(1, (item.get("priority") or 0) + min(0.3, 0.05 * count)), 2
        )
    if admin:
        # Only suggest a public route from the same active pack and area.
        # Never second-guess an explicit administrator transfer.
        routes = {}
        for zone, code, service in await db.execute(
            select(Department.zone, Department.code, Category.code)
            .join(Category, Category.department == Department.id)
            .where(
                Department.pack == await current(db),
                ~Category.hidden,
                ~Category.sensitive,
            )
        ):
            routes.setdefault(zone, {})[service] = code
        for c, d, _ in rows:
            if c.state in ("RESOLVED", "CLOSED") or c.details.get("routing_episode"):
                continue
            choices = routes.get(d.zone, {})
            hint = suggest(c.details.get("description", ""), choices)
            if hint and choices[hint] != d.code:
                info.setdefault(c.id, {})["route_hint"] = dict(
                    category=hint, department=choices[hint]
                )
    return [
        dict(
            **view(c),
            **info.get(c.id, {}),
            linked_work=teams.get(c.id, []),
            sla=alerts.get(c.id),
            completion_max_distance_m=completion_distance_limit(),
            hidden=cat.hidden,
            department=d.code,
            description=c.details.get("description", ""),
            confidence=c.details.get("confidence", 0),
            incident=c.incident,
            unmask=u.role == "reviewer" and c.chat in vaults,
        )
        for c, d, cat in rows
    ]


async def authorized(db, u, ref):
    c = await db.get(Case, ref, with_for_update=True)
    require(c and c.pack == await current(db), 409)
    cat, dept = await mapping(db, c.pack, c.details)
    require(c.category == cat.id and can_review(u, c, dept))
    require(u.role == "reviewer" or not (cat.hidden or cat.sensitive))
    return c, cat


@router.post("/officer/{ref}/unmask")
async def reveal(ref: str, db=DB, u=AUTH):
    c, cat = await authorized(db, u, ref)
    chat = await db.get(Chat, c.chat)
    require(u.role == "reviewer" and chat.vault and not cat.hidden)
    v = await db.get(Vault, chat.vault)
    require(v and utc(v.expires) > now())
    audit(db, c, u.id, "vault accessed")
    return json.loads(unseal(v.encrypted, chat.id))


@router.post("/officer/{ref}/review")
async def review(ref: str, body: Confirm, db=DB, u=AUTH):
    c, _ = await authorized(db, u, ref)
    require(
        c.version == body.version
        and not c.details.get("verification", {}).get("pending")
        and c.state in ("ASSIGNED", "HUMAN_REVIEW", "REOPENED"),
        409,
    )
    c.state = "IN_PROGRESS"
    c.version += 1
    from .actions import find, notify_followers, record
    from .notification import enqueue_alert

    await enqueue_alert(db, c, c.state)
    if c.details.get("ai_review_required"):
        from .workflow import start_tasks

        c.details = dict(c.details, ai_review_required=False)
        audit(db, c, u.id, "image review accepted")
        await start_tasks(db, c)
    audit(db, c, u.id, "review accepted")
    await notify_followers(db, c, "IN_PROGRESS")
    if not await find(db, c, "work_order"):
        _, dept = await mapping(db, c.pack, c.details)
        await record(db, c, "work_order", dict(dept=dept.code, trace=c.trace), u.id)
    await emit(db, await db.get(Chat, c.chat), "status", view(c), c.trace)
    return view(c)
