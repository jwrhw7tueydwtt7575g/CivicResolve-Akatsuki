"""Structured duplicate / same-problem candidates and append helpers.

Only non-restricted, non-hidden, non-sensitive public records are matched.
Matches are advisory: citizens can append a masked observation or keep filing
their own complaint; nothing is merged automatically.
"""

import os
import re
from datetime import timedelta

from sqlalchemy import select

from .db import (
    Case,
    Category,
    CivicArticle,
    Department,
    RegionalAdvisory,
    Support,
    now,
    utc,
)
from .domain import (
    current,
    mapping,
    policy,
    require,
)
from .geo import protect_terms
from .privacy import mask
from .retrieval import similarity


def _snippet(text: str, limit: int = 160) -> str:
    clean = re.sub(r"\s+", " ", mask(text).text).strip()
    return clean[:limit]


def _tokens(text: str) -> set[str]:
    words = re.findall(r"[a-z]{3,}|[\u0900-\u097f]{2,}|\d+", (text or "").lower())
    return {w for w in words if w not in {"the", "and", "for", "with", "this", "that"}}


async def public_cases(db, u, *, category_id, zone, description, limit=30):
    stmt = (
        select(Case)
        .join(Category, Case.category == Category.id)
        .join(Department, Category.department == Department.id)
        .where(
            Department.zone == zone,
            Case.category == category_id,
            ~Case.restricted,
            ~Category.hidden,
            ~Category.sensitive,
            Case.state.notin_(["RESOLVED", "CLOSED"]),
            Case.created >= now() - timedelta(hours=48),
            Case.owner != u.id,
            ~Case.id.in_(select(Support.ref).where(Support.owner == u.id)),
        )
        .order_by(Case.created.desc())
        .limit(limit)
    )
    rows = list(await db.scalars(stmt))
    if not rows:
        return []
    try:
        from .participation import scores

        scored = await scores(db, description, rows)
    except Exception:
        scored = [similarity(description, row.details["description"]) for row in rows]
    return sorted(zip(scored, rows), key=lambda pair: pair[0], reverse=True)


async def candidates(db, u, chat, *, include_articles=True):
    """Same-problem candidates for the current citizen draft, strictly filtered."""
    d = chat.draft
    if not d.get("description") or not d.get("category") or not d.get("zone"):
        return []
    if chat.pack != await current(db):
        return []
    try:
        cat, dept = await mapping(db, chat.pack, d)
    except Exception:
        return []
    if policy(cat, d) in ("RESTRICTED", "MOCK_ONLY") or cat.code == "other":
        return []
    description = d["description"]
    out = []

    # The citizen's own open cases (append via the case thread).
    own_rows = list(
        await db.scalars(
            select(Case)
            .join(Category, Case.category == Category.id)
            .where(
                Case.owner == u.id,
                Case.category == cat.id,
                Case.pack == chat.pack,
                ~Case.restricted,
                ~Category.hidden,
                ~Category.sensitive,
                Case.state.notin_(["RESOLVED", "CLOSED"]),
            )
            .order_by(Case.created.desc())
            .limit(10)
        )
    )
    for c in own_rows:
        sim = similarity(description, c.details["description"])
        if c.details.get("zone") != d["zone"] or sim < 0.45:
            continue
        out.append(
            dict(
                kind="own_case",
                id=c.id,
                ref=c.id,
                zone=c.details["zone"],
                category=c.details["category"],
                state=c.state,
                summary=_snippet(c.details["description"]),
                similarity=round(float(sim), 3),
                reason="Your open case in this area",
                own=True,
                created=utc(c.created).isoformat(),
            )
        )

    # Another citizen's public open case.
    for score, c in await public_cases(
        db,
        u,
        category_id=cat.id,
        zone=d["zone"],
        description=description,
    ):
        if score < 0.72:
            continue
        out.append(
            dict(
                kind="case",
                id=c.id,
                ref=c.id,
                zone=c.details["zone"],
                category=c.details["category"],
                state=c.state,
                summary=_snippet(c.details["description"]),
                similarity=round(float(score), 3),
                reason="Similar open complaint nearby",
                own=False,
                created=utc(c.created).isoformat(),
            )
        )

    # Active officer-verified advisories in the same area.
    advs = list(
        await db.scalars(
            select(RegionalAdvisory)
            .where(
                RegionalAdvisory.pack == chat.pack,
                RegionalAdvisory.zone == d["zone"],
                RegionalAdvisory.published.is_(True),
                RegionalAdvisory.verified_by.is_not(None),
                RegionalAdvisory.status.notin_(["RESOLVED", "CANCELLED"]),
            )
            .order_by(RegionalAdvisory.updated.desc())
            .limit(20)
        )
    )
    q_tokens = _tokens(description)
    for a in advs:
        text = " ".join([a.title_en, a.body_en, a.category or ""])
        overlap = len(q_tokens & _tokens(text))
        same = a.category == cat.code
        if not same and overlap < 1:
            continue
        score = min(0.95, 0.55 + 0.15 * overlap + (0.2 if same else 0))
        out.append(
            dict(
                kind="advisory",
                id=a.id,
                advisory_id=a.id,
                zone=a.zone,
                category=a.category or cat.code,
                state=a.status,
                summary=_snippet(a.title_en),
                similarity=round(score, 3),
                reason="Active advisory in this area",
                own=False,
                created=utc(a.updated or a.created).isoformat(),
            )
        )

    # Grounded local articles in the same area/category.
    if include_articles:
        at = now()
        articles = list(
            await db.scalars(
                select(CivicArticle)
                .where(
                    CivicArticle.pack == chat.pack,
                    CivicArticle.published_at <= at,
                    CivicArticle.synthetic.is_(False)
                    if os.getenv("MODE") != "development"
                    else True,
                    (CivicArticle.zone == d["zone"]) | (CivicArticle.zone.is_(None)),
                    (CivicArticle.expires_at.is_(None))
                    | (CivicArticle.expires_at > at),
                )
                .order_by(CivicArticle.published_at.desc())
                .limit(30)
            )
        )
        for a in articles:
            text = " ".join([a.title, a.summary, a.category or ""])
            overlap = len(q_tokens & _tokens(text))
            same = a.category == cat.code
            if not same and overlap < 2:
                continue
            score = min(0.85, 0.4 + 0.15 * overlap + (0.2 if same else 0))
            out.append(
                dict(
                    kind="article",
                    id=a.id,
                    article_id=a.id,
                    zone=a.zone,
                    category=a.category,
                    state="PUBLISHED",
                    summary=_snippet(a.title),
                    similarity=round(score, 3),
                    reason="Local news linked to this issue",
                    own=False,
                    created=utc(a.published_at).isoformat() if a.published_at else None,
                )
            )
    out.sort(key=lambda item: item["similarity"], reverse=True)
    return out[:6]


async def candidates_for_chat(db, u, chat):
    rows = await candidates(db, u, chat)
    return rows


def mask_append(text: str, zones) -> str:
    protected = mask(text, protect=protect_terms(zones))
    require(not protected.risky, 422, "risk text not allowed")
    clean = protected.text.strip()[:1000]
    require(len(clean) >= 2, 422, "Observation too short")
    return clean


async def save_operation(db, u, operation, fp, receipt):
    from fastapi import HTTPException
    from sqlalchemy.exc import IntegrityError

    from .db import Operation

    db.add(Operation(owner=u.id, key=str(operation), fingerprint=fp, receipt=receipt))
    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(409, "conflict, retry") from None
    return receipt
