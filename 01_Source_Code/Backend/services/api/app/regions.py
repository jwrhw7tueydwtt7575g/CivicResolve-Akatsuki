"""Officer-verified regional civic map feed and local status.

Public reads aggregate ONLY non-sensitive, non-hidden, non-restricted open
grievances and suppress any category group below k=3. Advisories are published
and verified only by scoped human staff (`officer`/`supervisor`); AI_SYSTEM can
never verify, resolve, or publish. All data is synthetic demo data. No PII, no
exact street/GPS coordinates, and no raw complaint text is exposed here.
"""

import re
from collections import Counter
from datetime import datetime, timedelta
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from .api import AUTH, DB
from .db import (
    AdvisoryFeedback,
    Audit,
    Case,
    Category,
    Department,
    Incident,
    Operation,
    RegionalAdvisory,
    User,
    now,
    uid,
    utc,
)
from .domain import (
    Input,
    broadcast,
    current,
    fingerprint,
    previous,
    require,
)
from .geo import ZONE_ALIASES, snap_pin
from .privacy import mask
from .retrieval import breach_rates

router = APIRouter(prefix="/api/v1")

SEVERITIES = ("INFO", "LOW", "MEDIUM", "HIGH")
SEVERITY_RANK = {s: i for i, s in enumerate(SEVERITIES)}
STATUSES = ("SCHEDULED", "IN_PROGRESS", "DELAYED", "RESOLVED", "CANCELLED")
CLOSED_STATES = ("RESOLVED", "CLOSED")
K_ANONYMITY = 3

REGION_INTENT = re.compile(
    r"(?:what(?:'s| is| are)? (?:going on|happening|happened)|\bnews\b|"
    r"\bupdates?\b|\bstatus\b|\bsituation\b|\boverview\b|\bconditions?\b|"
    r"\b(?:area|region|taluka)\s+info\b|\bhow\s+is\b|\btell me about\b|"
    r"\babout\s+[a-z]+\b|\beta\b|\bwhen will\b|"
    r"काय चालू|काय चालले|काय सुरू|माहिती|अपडेट|परिस्थिती|आढावा|तपशील|कधी|कब|"
    r"स्थिति|हालत|बारे में|समाचार|खबर|क्या चल|क्या हो रहा|होगा|येणार|"
    r"chal raha|chalu|kab tak|kya chal|mahiti|kasa ahe|kaisa hai|halat|paristhiti)",
    re.I,
)


class Publish(Input):
    title_en: str = Field(min_length=2, max_length=160)
    title_mr: str = Field(default="", max_length=160)
    title_hi: str = Field(default="", max_length=160)
    body_en: str = Field(min_length=2, max_length=1000)
    body_mr: str = Field(default="", max_length=1000)
    body_hi: str = Field(default="", max_length=1000)
    severity: Literal["INFO", "LOW", "MEDIUM", "HIGH"] = "INFO"
    status: Literal["SCHEDULED", "IN_PROGRESS", "DELAYED", "RESOLVED", "CANCELLED"] = (
        "SCHEDULED"
    )
    category: str | None = Field(default=None, max_length=64)
    incident_id: str | None = Field(default=None, max_length=64)
    estimated_completion_at: datetime | None = None
    published: bool = True
    confirm: Literal[True]
    operation: UUID


class Verify(Input):
    version: int = Field(gt=0)
    confirm: Literal[True]
    operation: UUID
    status: (
        Literal["SCHEDULED", "IN_PROGRESS", "DELAYED", "RESOLVED", "CANCELLED"] | None
    ) = None
    estimated_completion_at: datetime | None = None
    body_en: str | None = Field(default=None, max_length=1000)
    body_mr: str | None = Field(default=None, max_length=1000)
    body_hi: str | None = Field(default=None, max_length=1000)


class Feedback(Input):
    vote: Literal["STILL_ACTIVE", "FIXED_CONFIRMED"]
    operation: UUID


async def active_zones(db, pack):
    return sorted(
        set(
            await db.scalars(
                select(Department.zone).where(Department.pack == pack).distinct()
            )
        )
    )


def _masked(value, label="text"):
    if not value:
        return ""
    masked = mask(value)
    require(not masked.risky, 422, "risk text not allowed")
    return masked.text


def _eta_state(a, at):
    if a.status == "RESOLVED":
        return "RESOLVED"
    if a.status == "CANCELLED" or not a.estimated_completion_at:
        return "UNKNOWN"
    return "OVERDUE" if utc(a.estimated_completion_at) < at else "ON_TRACK"


def _view(a, lang, verifier, active_count, fixed_count, my_vote, at):
    lang = lang if lang in ("en", "mr", "hi") else "en"
    titles = {
        lg: (getattr(a, f"title_{lg}") or a.title_en) for lg in ("en", "mr", "hi")
    }
    bodies = {lg: (getattr(a, f"body_{lg}") or a.body_en) for lg in ("en", "mr", "hi")}
    role = verifier.role if verifier else None
    dept = verifier.dept if verifier else None
    label = (
        f"{role.title()} · {dept}"
        if role and dept
        else (role.title() if role else None)
    )
    return dict(
        id=a.id,
        zone=a.zone,
        department=a.department,
        category=a.category,
        title=titles[lang],
        body=bodies[lang],
        translations={
            lg: dict(title=titles[lg], body=bodies[lg]) for lg in ("en", "mr", "hi")
        },
        severity=a.severity,
        status=a.status,
        estimated_completion_at=utc(a.estimated_completion_at).isoformat()
        if a.estimated_completion_at
        else None,
        eta_state=_eta_state(a, at),
        verified=a.verified_by is not None,
        verified_by_role=role,
        verified_by_dept=dept,
        verified_label=label,
        verified_at=utc(a.verified_at).isoformat() if a.verified_at else None,
        audit_ref=a.audit_id,
        confirm_fixed_count=fixed_count,
        confirm_active_count=active_count,
        my_vote=my_vote,
        version=a.version,
        updated=utc(a.updated).isoformat() if a.updated else None,
    )


def _clusters(zone_stats):
    clusters, below = [], False
    for code, v in sorted(zone_stats.items(), key=lambda kv: (-kv[1]["count"], kv[0])):
        if v["count"] < K_ANONYMITY:
            below = True
            continue
        deadlines = sorted(v["deadlines"])
        clusters.append(
            dict(
                category=code,
                label=v["label"],
                count=v["count"],
                status_summary=v["states"].most_common(1)[0][0],
                earliest_demo_sla=deadlines[0].isoformat() if deadlines else None,
                latest_demo_sla=deadlines[-1].isoformat() if deadlines else None,
                suppressed_below_k=False,
            )
        )
    return clusters, below


async def _zone_cluster_stats(db, pack):
    rows = (
        await db.execute(
            select(
                Department.zone,
                Category.code,
                Category.policy_data,
                Case.state,
                Case.deadline,
                Case.created,
                Department.code,
            )
            .select_from(Case)
            .join(Category, Case.category == Category.id)
            .join(Department, Category.department == Department.id)
            .where(
                Department.pack == pack,
                Case.pack == pack,
                ~Category.sensitive,
                ~Category.hidden,
                ~Case.restricted,
                Case.state.notin_(list(CLOSED_STATES)),
            )
        )
    ).all()
    zones = {}
    for zone, code, pd, state, deadline, created, department in rows:
        bucket = zones.setdefault(zone, {}).setdefault(
            code,
            dict(
                label=(pd or {}).get("subcategory") or code,
                count=0,
                states=Counter(),
                deadlines=[],
                arrivals=[],
                department=department,
            ),
        )
        bucket["arrivals"].append(utc(created))
        bucket["count"] += 1
        bucket["states"][state] += 1
        if deadline:
            bucket["deadlines"].append(utc(deadline))
    return zones


async def _vote_maps(db, ids, viewer_id):
    counts, mine = {}, {}
    if not ids:
        return counts, mine
    for aid, vote, n in (
        await db.execute(
            select(
                AdvisoryFeedback.advisory_id,
                AdvisoryFeedback.vote,
                func.count(),
            )
            .where(AdvisoryFeedback.advisory_id.in_(ids))
            .group_by(AdvisoryFeedback.advisory_id, AdvisoryFeedback.vote)
        )
    ).all():
        active, fixed = counts.get(aid, (0, 0))
        counts[aid] = (n, fixed) if vote == "STILL_ACTIVE" else (active, n)
    if viewer_id:
        for aid, vote in (
            await db.execute(
                select(AdvisoryFeedback.advisory_id, AdvisoryFeedback.vote).where(
                    AdvisoryFeedback.advisory_id.in_(ids),
                    AdvisoryFeedback.owner == viewer_id,
                )
            )
        ).all():
            mine[aid] = vote
    return counts, mine


async def _verifiers(db, ids):
    ids = {i for i in ids if i}
    if not ids:
        return {}
    return {u.id: u for u in await db.scalars(select(User).where(User.id.in_(ids)))}


async def _pin_clusters(db, pack):
    """Public pin clusters: snapped grid cells, k>=3, protected cases excluded."""
    rows = (
        await db.execute(
            select(
                Department.zone,
                Category.code,
                Category.policy_data,
                Case.state,
                Case.owner,
                Case.lat,
                Case.lon,
            )
            .select_from(Case)
            .join(Category, Case.category == Category.id)
            .join(Department, Category.department == Department.id)
            .where(
                Department.pack == pack,
                Case.pack == pack,
                ~Category.sensitive,
                ~Category.hidden,
                ~Case.restricted,
                Case.state.notin_(list(CLOSED_STATES)),
                Case.lat.is_not(None),
                Case.lon.is_not(None),
            )
        )
    ).all()
    buckets: dict[tuple, dict] = {}
    for zone, code, pd, state, owner, lat, lon in rows:
        slat, slon = snap_pin(float(lat), float(lon))
        key = (zone, code, slat, slon)
        bucket = buckets.setdefault(
            key,
            dict(
                zone=zone,
                category=code,
                label=(pd or {}).get("subcategory") or code,
                owners=set(),
                lat=slat,
                lon=slon,
                count=0,
                states=Counter(),
            ),
        )
        bucket["owners"].add(owner)
        bucket["count"] += 1
        bucket["states"][state] += 1
    out, suppressed = {}, set()
    for (zone, *_), bucket in sorted(
        buckets.items(), key=lambda kv: (-kv[1]["count"], kv[0])
    ):
        if len(bucket["owners"]) < K_ANONYMITY:
            suppressed.add(zone)
            continue
        out.setdefault(zone, []).append(
            dict(
                zone=bucket["zone"],
                category=bucket["category"],
                label=bucket["label"],
                lat=bucket["lat"],
                lon=bucket["lon"],
                count=bucket["count"],
                status_summary=bucket["states"].most_common(1)[0][0],
                precision="snapped",
                suppressed_below_k=False,
            )
        )
    return out, suppressed


async def region_detail(db, zone, lang="en", viewer_id=None):
    pack = await current(db)
    require(zone in await active_zones(db, pack), 404, "unknown area")
    at = now()
    rows = list(
        await db.scalars(
            select(RegionalAdvisory)
            .where(
                RegionalAdvisory.pack == pack,
                RegionalAdvisory.zone == zone,
                RegionalAdvisory.published.is_(True),
            )
            .order_by(RegionalAdvisory.created.desc())
        )
    )
    stats = (await _zone_cluster_stats(db, pack)).get(zone, {})
    clusters, below = _clusters(stats)
    pin_map, pins_below = await _pin_clusters(db, pack)
    counts, mine = await _vote_maps(db, [a.id for a in rows], viewer_id)
    users = await _verifiers(db, [a.verified_by for a in rows])
    advisories = [
        _view(
            a,
            lang,
            users.get(a.verified_by),
            counts.get(a.id, (0, 0))[0],
            counts.get(a.id, (0, 0))[1],
            mine.get(a.id),
            at,
        )
        for a in rows
    ]
    upcoming = [
        utc(a.estimated_completion_at)
        for a in rows
        if a.status not in ("RESOLVED", "CANCELLED")
        and a.estimated_completion_at
        and utc(a.estimated_completion_at) >= at
    ]
    return dict(
        zone=zone,
        advisories=advisories,
        clusters=clusters,
        last_sync=at.isoformat(),
        next_eta=min(upcoming).isoformat() if upcoming else None,
        verified_count=sum(1 for a in rows if a.verified_by),
        suppressed_below_k=below,
        pins=pin_map.get(zone, []),
        suppressed_pins_below_k=zone in pins_below,
        data_origin="SYNTHETIC_DEMO",
    )


def radar(groups, at, scope=None, hist=None):
    """Live deadline-pressure radar.

    `hist` maps service code to the historical breach fraction for the pack
    (completed rows only, min 5 samples). It is blended as a small diagnostic
    weight and never shown as a probability or used for automated actions.
    """
    risks = []
    for code, g in groups.items():
        if scope and g["department"] != scope:
            continue
        if (not scope and g["count"] < K_ANONYMITY) or not g["deadlines"]:
            continue
        late = sum(t <= at for t in g["deadlines"])
        soon = sum(at < t <= at + timedelta(hours=4) for t in g["deadlines"])
        recent = sum(t >= at - timedelta(days=1) for t in g["arrivals"])
        previous = sum(
            at - timedelta(days=2) <= t < at - timedelta(days=1) for t in g["arrivals"]
        )
        growth = max(0, recent - previous) / g["count"]
        rate = (hist or {}).get(code)
        score = round(
            100 * (0.65 * late + 0.45 * soon) / g["count"]
            + 20 * growth
            + 15 * min(g["count"] / 20, 1)
            + (10 * rate if rate else 0)
        )
        level = (
            "overdue"
            if late
            else "high"
            if soon or score >= 40
            else "watch"
            if score >= 20
            else "low"
        )
        risks.append(
            dict(
                level=level,
                score=score,
                department=g["department"],
                category=code,
                historical_breach_rate=rate,
                trend="rising"
                if recent > previous
                else "falling"
                if recent < previous
                else "steady",
                target=min(g["deadlines"]),
            )
        )
    return max(
        risks,
        key=lambda r: (
            ["low", "watch", "high", "overdue"].index(r["level"]),
            r["score"],
            -r["target"].timestamp(),
        ),
        default=None,
    )


async def region_list(db, u=None):
    pack = await current(db)
    zones = await active_zones(db, pack)
    at = now()
    rows = list(
        await db.scalars(
            select(RegionalAdvisory).where(
                RegionalAdvisory.pack == pack,
                RegionalAdvisory.published.is_(True),
            )
        )
    )
    stats = await _zone_cluster_stats(db, pack)
    hist = await breach_rates(db, pack)
    out = []
    for zone in zones:
        advs = [a for a in rows if a.zone == zone]
        active = [a for a in advs if a.status not in ("RESOLVED", "CANCELLED")]
        clusters, _ = _clusters(stats.get(zone, {}))
        total = sum(c["count"] for c in clusters)
        upcoming = [
            utc(a.estimated_completion_at)
            for a in active
            if a.estimated_completion_at and utc(a.estimated_completion_at) >= at
        ]
        # A featured notice must come from the current published feed.
        featured = max(
            (a for a in active if a.verified_by),
            key=lambda a: (
                _eta_state(a, at) == "OVERDUE",
                SEVERITY_RANK.get(a.severity, -1),
                utc(a.updated),
                a.id,
            ),
            default=None,
        )
        updated = [utc(a.updated) for a in advs if a.updated]
        top = max(
            (a.severity for a in active),
            key=lambda s: SEVERITY_RANK.get(s, -1),
            default=None,
        )
        out.append(
            dict(
                zone=zone,
                radar=radar(stats.get(zone, {}), at, hist=hist),
                staff_radar=radar(stats.get(zone, {}), at, u.dept, hist)
                if u and u.role in ("officer", "supervisor") and u.zone == zone
                else None,
                headline={
                    lg: getattr(featured, f"title_{lg}") or featured.title_en
                    for lg in ("en", "mr", "hi")
                }
                if featured
                else None,
                active_advisories=len(active),
                verified_advisories=sum(1 for a in advs if a.verified_by),
                overdue_advisories=sum(
                    1 for a in active if _eta_state(a, at) == "OVERDUE"
                ),
                suppressed_aggregate_count=total if total >= K_ANONYMITY else 0,
                top_severity=top,
                next_eta=min(upcoming).isoformat() if upcoming else None,
                last_updated=max(updated).isoformat() if updated else None,
                categories=sorted({a.category for a in active if a.category}),
                data_origin="SYNTHETIC_DEMO",
            )
        )
    return out


def _audit(db, a, actor, reason, action):
    row = Audit(
        id=uid(),
        actor=actor,
        ref=None,
        trace=a.id,
        decision=dict(
            rule=a.pack,
            state=a.status,
            version=a.version,
            reason=reason,
            model="human-review",
            confidence=None,
            evidence=[],
            advisory=a.id,
            zone=a.zone,
            department=a.department,
            action=action,
        ),
    )
    db.add(row)
    return row.id


async def _check_category(db, pack, dept_code, zone, code):
    if code is None:
        return
    row = (
        await db.execute(
            select(Category, Department)
            .join(Department)
            .where(
                Department.pack == pack,
                Department.zone == zone,
                Category.code == code,
            )
        )
    ).first()
    require(row, 409, "unmapped category")
    cat, dept = row
    # Sensitive/identity-hiding categories are rejected explicitly (403),
    # even though they belong to other departments.
    require(not cat.sensitive and not cat.hidden, 403, "protected category")
    require(dept.code == dept_code, 403, "category outside department")


def _require_staff(u, dept, zone):
    require(u.role in ("officer", "supervisor") and u.dept, 403, "staff only")
    require(u.dept == dept, 403, "department mismatch")
    require(u.zone == zone or u.role == "supervisor", 403, "area outside scope")


@router.get("/regions")
async def regions(db=DB, u=AUTH):
    return await region_list(db, u)


@router.get("/regions/{zone}")
async def region(zone: str, lang: str = "en", db=DB, u=AUTH):
    return await region_detail(db, zone, lang, viewer_id=u.id)


@router.post("/regions/{zone}/advisories")
async def publish(zone: str, body: Publish, db=DB, u=AUTH):
    pack = await current(db)
    require(zone in await active_zones(db, pack), 404, "unknown area")
    require(u.role in ("officer", "supervisor") and u.dept, 403, "staff only")
    require(u.zone == zone or u.role == "supervisor", 403, "area outside scope")
    await _check_category(db, pack, u.dept, zone, body.category)
    if body.incident_id:
        inc = await db.get(Incident, body.incident_id)
        require(inc and inc.zone == zone, 409, "incident mismatch")
    fp = fingerprint(["advisory_publish", zone, body.model_dump(mode="json")])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    texts = {}
    for field in ("title", "body"):
        for lang in ("en", "mr", "hi"):
            texts[f"{field}_{lang}"] = _masked(getattr(body, f"{field}_{lang}"))
    a = RegionalAdvisory(
        id=uid(),
        pack=pack,
        zone=zone,
        department=u.dept,
        category=body.category,
        severity=body.severity,
        status=body.status,
        incident_id=body.incident_id,
        estimated_completion_at=body.estimated_completion_at,
        published=body.published,
        version=1,
        updated=now(),
        verified_by=u.id,
        verified_at=now(),
        resolved_at=now() if body.status == "RESOLVED" else None,
        confirm_count=0,
        **texts,
    )
    db.add(a)
    await db.flush()
    a.audit_id = _audit(db, a, u.id, "advisory published", "publish")
    receipt = _view(a, "en", u, 0, 0, None, now())
    db.add(
        Operation(owner=u.id, key=str(body.operation), fingerprint=fp, receipt=receipt)
    )
    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(409, "conflict, retry") from None
    await broadcast(
        db,
        "region.advisory",
        dict(
            zone=zone,
            id=a.id,
            action="published",
            status=a.status,
            version=a.version,
            verified=True,
        ),
    )
    return receipt


@router.post("/regions/{zone}/advisories/{id}/verify")
async def verify(zone: str, id: str, body: Verify, db=DB, u=AUTH):
    pack = await current(db)
    a = await db.get(RegionalAdvisory, id, with_for_update=True)
    require(a and a.pack == pack and a.zone == zone, 404, "not found")
    _require_staff(u, a.department, zone)
    fp = fingerprint(["advisory_verify", id, body.model_dump(mode="json")])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    require(a.version == body.version, 409, "stale version")
    changed = False
    if body.status is not None:
        a.status = body.status
        a.resolved_at = now() if body.status == "RESOLVED" else None
        changed = True
    if body.estimated_completion_at is not None:
        a.estimated_completion_at = body.estimated_completion_at
        changed = True
    for lang in ("en", "mr", "hi"):
        val = getattr(body, f"body_{lang}")
        if val is not None and val.strip():
            setattr(a, f"body_{lang}", _masked(val))
            changed = True
    require(changed, 422, "nothing to update")
    a.version += 1
    a.updated = now()
    a.verified_by = u.id
    a.verified_at = now()
    a.audit_id = _audit(db, a, u.id, "advisory verified", "verify")
    counts, _ = await _vote_maps(db, [a.id], None)
    receipt = _view(
        a,
        "en",
        u,
        counts.get(a.id, (0, 0))[0],
        counts.get(a.id, (0, 0))[1],
        None,
        now(),
    )
    db.add(
        Operation(owner=u.id, key=str(body.operation), fingerprint=fp, receipt=receipt)
    )
    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(409, "conflict, retry") from None
    await broadcast(
        db,
        "region.advisory",
        dict(
            zone=zone,
            id=a.id,
            action="verified",
            status=a.status,
            version=a.version,
            verified=True,
        ),
    )
    return receipt


@router.post("/regions/{zone}/advisories/{id}/feedback")
async def feedback(zone: str, id: str, body: Feedback, db=DB, u=AUTH):
    require(u.role == "citizen", 403, "citizen feedback only")
    pack = await current(db)
    a = await db.get(RegionalAdvisory, id, with_for_update=True)
    require(a and a.pack == pack and a.zone == zone and a.published, 404, "not found")
    fp = fingerprint(["advisory_feedback", id, body.vote])
    if saved := await previous(db, u, body.operation, fp):
        return saved
    row = await db.scalar(
        select(AdvisoryFeedback).where(
            AdvisoryFeedback.advisory_id == id, AdvisoryFeedback.owner == u.id
        )
    )
    if row:
        row.vote = body.vote
    else:
        db.add(AdvisoryFeedback(advisory_id=id, owner=u.id, vote=body.vote))
    await db.flush()
    counts, _ = await _vote_maps(db, [id], None)
    active, fixed = counts.get(id, (0, 0))
    a.confirm_count = active + fixed
    receipt = dict(
        advisory_id=id,
        confirm_active_count=active,
        confirm_fixed_count=fixed,
        my_vote=body.vote,
        status=a.status,
        resolved=False,
    )
    db.add(
        Operation(owner=u.id, key=str(body.operation), fingerprint=fp, receipt=receipt)
    )
    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(409, "conflict, retry") from None
    return receipt


def detect_region_question(text, zones):
    """Return a zone when the text asks for regional status/news for a zone."""
    zone = None
    folded = text.casefold()
    for z in sorted(zones):
        if re.search(r"(?<!\w)" + re.escape(z.casefold()) + r"(?!\w)", folded):
            zone = z
            break
    if zone is None:
        for z in sorted(zones):
            if any(alias in text for alias in ZONE_ALIASES.get(z, ())):
                zone = z
                break
    if zone is None:
        return None
    stripped = text.strip().strip("?.।! ")
    if stripped.casefold() == zone.casefold() or stripped in ZONE_ALIASES.get(zone, ()):
        return zone
    return zone if REGION_INTENT.search(text) else None


def regional_summary(detail, lang="en"):
    zone = detail["zone"]
    advs = detail["advisories"]
    active = sum(1 for a in advs if a["status"] not in ("RESOLVED", "CANCELLED"))
    verified = detail["verified_count"]
    eta = detail["next_eta"]
    eta_text = eta[:16].replace("T", " ") + " UTC" if eta else "—"
    clusters = len(detail["clusters"])
    if lang == "mr":
        return f"{zone}: {active} सक्रिय अद्यतने, {verified} पडताळलेली. पुढील अपेक्षित वेळ: {eta_text}. {clusters} समूह (किमान ३)."
    if lang == "hi":
        return f"{zone}: {active} सक्रिय अपडेट, {verified} सत्यापित. अगला अनुमानित समय: {eta_text}. {clusters} समूह (न्यूनतम 3)."
    return f"{zone}: {active} active updates, {verified} verified. Next ETA: {eta_text}. {clusters} aggregated area cluster(s) (k>=3)."
