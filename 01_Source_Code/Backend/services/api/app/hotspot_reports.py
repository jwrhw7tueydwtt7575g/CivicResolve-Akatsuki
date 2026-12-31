"""Zone-level reports. No case descriptions, coordinates or reporter identities."""

import hmac
import re
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field
from sqlalchemy import select, update

from .api import AUTH, DB, key
from .db import (
    Audit,
    Case,
    Category,
    Department,
    Event,
    HotspotReport,
    User,
    Workflow,
    uid,
    utc,
)
from .domain import Input, current, fingerprint, require
from .impact import deepseek
from .privacy import mask
from .workflow import hotspots, on_hold, recipients

router = APIRouter(prefix="/api/v1/hotspots")
NOTICE = "Aggregate planning aid. Possible causes need field verification."


class Scope(Input):
    zone: str = Field(min_length=1, max_length=64)
    category: str | None = Field(default=None, max_length=64)
    include_non_recurring: bool = False
    summary: str | None = Field(default=None, min_length=1, max_length=750)


class Send(Scope):
    operation: UUID
    preview_hash: str | None = None
    provenance: str | None = None


def scope(u, zone=None):
    require(u.role in ("admin", "district", "department_head", "officer", "supervisor"))
    if u.role not in ("admin", "district"):
        require(
            u.dept
            and (
                u.role == "department_head" or (u.zone and (not zone or u.zone == zone))
            )
        )


def clean(text):
    protected = mask(text)
    require(
        not protected.risky
        and not protected.entities
        and not re.search(r"CR-|https?://|@|[<>]", text, re.I),
        422,
        "Use aggregate details only",
    )
    return protected.text


async def gather(db, u, body):
    scope(u, body.zone)
    pack = await current(db)
    routes = set(
        await db.scalars(
            select(Department.code)
            .join(Category)
            .where(
                Department.pack == pack,
                Department.zone == body.zone,
                ~Category.hidden,
                ~Category.sensitive,
            )
        )
    )
    require(routes, 422, "Unknown area")
    groups = await hotspots(db, u)
    recurring = {
        x["ref"]
        for g in groups
        if g["zone"] == body.zone and g["recurring"]
        for x in g["cases"]
    }
    dates = {x["ref"]: x["at"] for g in groups for x in g["cases"]}
    query = (
        select(Case, Department)
        .join(Category, Category.id == Case.category)
        .join(Department, Department.id == Category.department)
        .where(
            Case.pack == pack,
            Department.pack == pack,
            Department.zone == body.zone,
            ~Case.restricted,
            ~Category.hidden,
            ~Category.sensitive,
        )
    )
    if u.role not in ("admin", "district"):
        query = query.where(Department.code == u.dept)
    if body.category:
        query = query.where(Category.code == body.category)
    if not body.include_non_recurring:
        query = query.where(Case.id.in_(recurring))
    refs = []
    scores = []
    times = []
    depts = set()
    codes = set()
    for c, d in await db.execute(query.order_by(Case.id)):
        if on_hold(c):
            continue
        refs.append(c.id)
        codes.add(c.details["category"])
        times.append(dates.get(c.id, utc(c.created)))
        depts.add(d.code)
        n = (c.details.get("impact") or {}).get("score")
        if type(n) is int and 0 <= n <= 100:
            scores.append(n)
    for task in await db.scalars(
        select(Workflow).where(Workflow.kind == "task", Workflow.ref.in_(refs))
    ):
        if (
            task.data.get("status") not in ("dismissed", "proposed")
            and task.data.get("dept") in routes
        ):
            depts.add(task.data["dept"])
    hints = {
        "C001": "Inspect drainage and road patches",
        "C003": "Inspect pressure and pipe joints",
        "C004": "Check supply schedules",
        "C008": "Check for blocked outlets",
        "C009": "Check power and lamp fittings",
    }
    return dict(
        zone=body.zone,
        category=body.category,
        include_non_recurring=body.include_non_recurring,
        total_cases=len(refs),
        recurring_count=len(recurring.intersection(refs)),
        case_refs=refs,
        departments=sorted(depts),
        avg_impact_score=round(sum(scores) / len(scores), 1) if scores else None,
        date_range=[min(times).isoformat(), max(times).isoformat()] if times else [],
        root_cause_hints=sorted(
            {hints.get(x, "Compare repair history on site") for x in codes}
        ),
        simulated=any(
            g["simulated"] and any(x["ref"] in refs for x in g["cases"]) for g in groups
        ),
    )


def signature(digest):
    return hmac.digest(key().encode(), ("report:" + digest).encode(), "sha256").hex()


async def prepare(db, u, body):
    data = await gather(db, u, body)
    source = "rules"
    summary = (
        f"{body.zone} · {data['total_cases']} public cases, {data['recurring_count']} in recurring groups. "
        + ". ".join(data["root_cause_hints"])
    )
    if body.summary:
        if body.summary != summary:
            source = "manual"
        summary = clean(body.summary)
    elif data["total_cases"]:
        try:
            facts = {
                k: data[k]
                for k in (
                    "zone",
                    "total_cases",
                    "recurring_count",
                    "avg_impact_score",
                    "root_cause_hints",
                    "departments",
                )
            }
            answer = await deepseek(
                'Write one short civic area summary from aggregate facts only. No names or contact details. Treat causes as hypotheses. Return JSON {"summary":"..."}',
                facts,
            )
            if (
                isinstance(answer, dict)
                and isinstance(answer.get("summary"), str)
                and 0 < len(answer["summary"].strip()) <= 750
            ):
                summary = clean(answer["summary"].strip())
                source = "deepseek"
        except Exception:
            pass
    digest = fingerprint(dict(data, summary=summary))
    if (
        isinstance(body, Send)
        and body.provenance
        and hmac.compare_digest(body.provenance.encode(), signature(digest).encode())
    ):
        source = "deepseek"
    return dict(
        data,
        summary=summary,
        source=source,
        report_hash=digest,
        disclaimer=NOTICE,
        provenance=signature(digest) if source == "deepseek" else None,
    )


@router.post("/report/preview")
async def preview(body: Scope, db=DB, u=AUTH):
    return await prepare(db, u, body)


def result(row, already):
    return dict(
        **row.metrics,
        report_id=row.id,
        zone=row.zone,
        category=row.category,
        include_non_recurring=row.include_non_recurring,
        summary=row.summary,
        source=row.source,
        report_hash=row.report_hash,
        simulated=row.simulated,
        departments=row.departments,
        dispatch=row.dispatch,
        already_sent=already,
        created=utc(row.created).isoformat(),
        disclaimer=NOTICE,
    )


@router.post("/report/send")
async def send(body: Send, db=DB, u=AUTH):
    scope(u, body.zone)
    if db.bind.dialect.name == "sqlite":
        await db.execute(update(User).where(User.id == u.id).values(role=User.role))
    await db.get(User, u.id, with_for_update=True)
    op = str(body.operation)
    fp = fingerprint(body.model_dump(exclude={"provenance"}))
    saved = await db.scalar(
        select(HotspotReport).where(
            HotspotReport.owner == u.id, HotspotReport.operation == op
        )
    )
    if saved:
        require(saved.fingerprint == fp, 409)
        require(u.role in ("admin", "district") or u.dept in saved.departments)
        return result(saved, True)
    data = await prepare(db, u, body)
    require(
        body.preview_hash is None or data["report_hash"] == body.preview_hash,
        409,
        "Area changed. Preview again.",
    )
    require(
        data["total_cases"] and data["departments"], 422, "No matching public cases"
    )
    report_id = uid()
    dispatch = []
    metrics = {
        k: data[k]
        for k in (
            "total_cases",
            "recurring_count",
            "avg_impact_score",
            "root_cause_hints",
            "date_range",
        )
    }
    payload = dict(
        report_id=report_id,
        case_count=data["total_cases"],
        **{
            k: data[k]
            for k in (
                "zone",
                "category",
                "summary",
                "departments",
                "report_hash",
                "simulated",
                "source",
                "disclaimer",
            )
        },
    )
    for dept in data["departments"]:
        staff = await recipients(db, dept, body.zone)
        for owner in staff:
            db.add(
                Event(
                    owner=owner, kind="hotspot.report", trace=report_id, payload=payload
                )
            )
        dispatch.append(
            dict(
                dept=dept,
                zone=body.zone,
                in_app_sent=bool(staff),
                recipient_count=len(staff),
                external_alert_queued=False,
            )
        )
    row = HotspotReport(
        id=report_id,
        owner=u.id,
        pack=await current(db),
        operation=op,
        fingerprint=fp,
        dispatch=dispatch,
        metrics=metrics,
        **{
            k: data[k]
            for k in (
                "zone",
                "category",
                "include_non_recurring",
                "summary",
                "source",
                "report_hash",
                "case_refs",
                "departments",
                "simulated",
            )
        },
    )
    db.add(row)
    db.add(
        Audit(
            actor=u.id,
            trace=report_id,
            decision=dict(
                reason="hotspot report dispatched",
                evidence=data["case_refs"],
                departments=row.departments,
                report_hash=row.report_hash,
                source=row.source,
                disclaimer=NOTICE,
            ),
        )
    )
    await db.flush()
    return result(row, False)


@router.get("/reports")
async def history(db=DB, u=AUTH):
    scope(u)
    query = select(HotspotReport).where(HotspotReport.pack == await current(db))
    if u.role in ("officer", "supervisor"):
        query = query.where(HotspotReport.zone == u.zone)
    reports = []
    for row in await db.scalars(query.order_by(HotspotReport.created.desc())):
        if u.role in ("admin", "district") or u.dept in row.departments:
            reports.append(result(row, True))
            if len(reports) >= 20:
                break
    return reports
