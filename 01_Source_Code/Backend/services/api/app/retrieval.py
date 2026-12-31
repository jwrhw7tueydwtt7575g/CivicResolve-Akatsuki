import asyncio
import json
import logging
import os
import re
from datetime import datetime, timedelta, timezone
from difflib import SequenceMatcher

from sqlalchemy import select, text

from ml.pipeline import embeddings

from .db import Category, Department, History, sessions
from .domain import current
from .guard import COMMAND
from .lexicon import suggest
from .privacy import mask

log = logging.getLogger("civic.retrieval")

SYNONYMS = {
    "पाणी": "water",
    "पानी": "water",
    "pani": "water",
    "paani": "water",
    "जल": "water",
    "supply": "water",
    "पुरवठा": "water",
    "आपूर्ति": "water",
    "खड्डा": "pothole",
    "खड्डे": "pothole",
    "गड्ढा": "pothole",
    "गड्ढे": "pothole",
    "khadda": "pothole",
    "gaddha": "pothole",
    "potholes": "pothole",
    "रस्ता": "road",
    "रस्ते": "road",
    "सड़क": "road",
    "सड़कें": "road",
    "rasta": "road",
    "sadak": "road",
    "कचरा": "garbage",
    "कूड़ा": "garbage",
    "kachra": "garbage",
    "kuda": "garbage",
    "trash": "garbage",
    "waste": "garbage",
    "गटार": "drain",
    "नाला": "drain",
    "नाली": "drain",
    "gatar": "drain",
    "naali": "drain",
    "nala": "drain",
    "drainage": "drain",
    "दिवा": "light",
    "दिवे": "light",
    "पथदिवे": "light",
    "लाइट": "light",
    "बत्ती": "light",
    "streetlight": "light",
    "streetlights": "light",
    "पाण्याची": "water",
    "पाण्याचे": "water",
    "पाण्यात": "water",
    "पाण्यासाठी": "water",
    "पानीपुरवठा": "water",
    "पाणीपुरवठा": "water",
}


def normalized(t):
    words = re.findall(r"[a-z]+|[\u0900-\u097f]+|[\u0966-\u096f\d]+", t.lower())
    out = []
    for word in words:
        word = word.translate(str.maketrans("०१२३४५६७८९", "0123456789"))
        canonical = SYNONYMS.get(word, word)
        if (
            canonical.endswith("s")
            and len(canonical) > 4
            and canonical[:-1] in SYNONYMS.values()
        ):
            canonical = canonical[:-1]
        out.append(canonical)
    return " ".join(out)


def similarity(a, b):
    a, b = normalized(a)[:500], normalized(b)[:500]
    if not a or not b:
        return 0
    return max(
        SequenceMatcher(None, a, b, autojunk=False).ratio(),
        len(set(a.split()) & set(b.split()))
        / max(1, len(set(a.split()) | set(b.split()))),
    )


def precedent(source, description, outcome):
    """Evidence entry: precedent id, snippet and the recorded past resolution.

    Retrieved history is supporting context only — never the final decision.
    """
    outcome = outcome or {}
    return dict(
        id=source,
        text=(description or "")[:160],
        status=outcome.get("status"),
        resolved=outcome.get("resolved"),
        resolution_text=(outcome.get("resolution_text") or "")[:500],
    )


async def historical(db, pack):
    from .db import Revision

    return (
        await db.scalar(select(Revision.history_pack).where(Revision.pack == pack))
        or pack
    )


async def history_stats(db, c):
    """Historical resolution duration vs SLA for this category and zone.

    Diagnostic context for reviewers and traces, clearly labelled; it must
    never authorize automated actions or be shown as a live probability.
    """
    rows = (
        await db.execute(
            select(History, Category.hours)
            .join(Category, History.category == Category.id)
            .join(Department, Category.department == Department.id)
            .where(
                Department.pack == await historical(db, c.pack),
                Category.code == c.details["category"],
                Department.zone == c.details["zone"],
                ~Category.sensitive,
                ~Category.hidden,
            )
        )
    ).all()
    durations, breaches, completed = [], 0, 0
    for h, hours in rows:
        if not h.outcome or not h.outcome.get("resolved"):
            continue
        resolved = datetime.fromisoformat(h.outcome["resolved"])
        if resolved.tzinfo is None:
            resolved = resolved.replace(tzinfo=h.opened.tzinfo or timezone.utc)
        durations.append((resolved - h.opened).total_seconds() / 3600)
        breaches += int(resolved > h.opened + timedelta(hours=hours))
        completed += 1
    if not completed:
        return dict(
            sample=0,
            breach_rate=None,
            avg_resolution_hours=None,
            usage="DIAGNOSTIC_ONLY",
        )
    return dict(
        sample=completed,
        breach_rate=round(breaches / completed, 3),
        avg_resolution_hours=round(sum(durations) / len(durations), 1),
        usage="DIAGNOSTIC_ONLY",
    )


async def breach_rates(db, pack):
    """Per-service historical breach fraction over completed rows (min 5 samples).

    Blended into the live radar as a small diagnostic weight. Empty when the
    pack carries no completed history, so demos on sparse packs are unaffected.
    """
    rows = (
        await db.execute(
            select(Category.code, History.opened, History.outcome, Category.hours)
            .join(Category, History.category == Category.id)
            .join(Department, Category.department == Department.id)
            .where(
                Department.pack == await historical(db, pack),
                ~Category.sensitive,
                ~Category.hidden,
            )
        )
    ).all()
    counts = {}
    for code, opened, outcome, hours in rows:
        if not outcome or not outcome.get("resolved"):
            continue
        resolved = datetime.fromisoformat(outcome["resolved"])
        if resolved.tzinfo is None:
            resolved = resolved.replace(tzinfo=opened.tzinfo)
        tallies = counts.setdefault(code, [0, 0])
        tallies[1] += 1
        tallies[0] += int(resolved > opened + timedelta(hours=hours))
    return {
        code: round(late / total, 2)
        for code, (late, total) in counts.items()
        if total >= 5
    }


async def reindex():
    version = os.environ["E5_VERSION"]
    async with sessions.begin() as db:
        if db.bind.dialect.name != "postgresql":
            raise ValueError("pgvector required")
        await db.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await db.execute(
            text(
                "CREATE TABLE IF NOT EXISTS precedent_vectors (id varchar primary key references history(id), model varchar not null, embedding vector not null)"
            )
        )
        rows = (
            await db.execute(
                select(History, Category)
                .join(Category, History.category == Category.id)
                .join(Department, Category.department == Department.id)
                .where(
                    Department.pack == await historical(db, await current(db)),
                    ~Category.sensitive,
                    ~Category.hidden,
                )
            )
        ).all()
        rows = [
            (h, cat)
            for h, cat in rows
            if not COMMAND.search(h.description) and not mask(h.description).risky
        ]

        def contextual(h, cat):
            pd = cat.policy_data or {}
            prefix = (
                f"{pd['category']}: {pd['subcategory']} | "
                if pd.get("category") and pd.get("subcategory")
                else ""
            )
            return prefix + mask(h.description).text

        vectors = await asyncio.to_thread(
            embeddings, [contextual(h, cat) for h, cat in rows], "passage"
        )
        for (h, _), v in zip(rows, vectors, strict=True):
            await db.execute(
                text(
                    "INSERT INTO precedent_vectors VALUES (:id,:model,cast(:vector as vector)) ON CONFLICT(id) DO UPDATE SET model=excluded.model,embedding=excluded.embedding"
                ),
                dict(id=h.id, model=version, vector=json.dumps(v.tolist())),
            )


async def retrieve_detailed(db, c):
    """Return structured precedent evidence dicts (never alters retrieve() IDs)."""
    desc = mask(c.details["description"])
    if c.restricted or desc.risky:
        return []
    if (
        os.getenv("E5_VERSION")
        and os.getenv("E5_PATH")
        and db.bind.dialect.name == "postgresql"
    ):
        try:
            v = (await asyncio.to_thread(embeddings, [desc.text]))[0]
            async with db.begin_nested():
                rows = (
                    await db.execute(
                        text(
                            """SELECT DISTINCT ON (h.description) h.source,
                                      1 - (v.embedding <=> cast(:v as vector)) AS score,
                                      h.description, h.outcome
                               FROM history h
                               JOIN precedent_vectors v ON h.id = v.id
                               JOIN categories p ON p.id = h.category
                               JOIN departments d ON d.id = p.department
                               WHERE d.pack = :pack
                                 AND v.model = :model
                                 AND NOT p.sensitive
                                 AND NOT p.hidden
                               ORDER BY h.description, score DESC"""
                        ),
                        dict(
                            pack=await historical(db, c.pack),
                            v=json.dumps(v.tolist()),
                            model=os.environ["E5_VERSION"],
                        ),
                    )
                ).all()
            if rows:
                ranked = sorted(
                    (
                        (float(s), k, d, o)
                        for k, s, d, o in rows
                        if not COMMAND.search(d) and not mask(d).risky
                    ),
                    reverse=True,
                )
                floor = float(os.getenv("E5_MIN_SCORE", "0.78"))
                entries = []
                for s, k, d, o in ranked[:3]:
                    if s >= floor:
                        entry = precedent(k, d, o)
                        entry["score"] = round(s, 3)
                        entry["method"] = "pgvector_e5"
                        entry["reason"] = (
                            f"Semantic match (cosine {round(s, 3)}) from non-sensitive precedent {k}"
                        )
                        entries.append(entry)
                return entries
        except Exception:
            log.warning("pgvector retrieval unavailable; using lexical fallback")
    # Search all non-sensitive, non-hidden history across the active pack (not a single taluka).
    rows = await db.scalars(
        select(History)
        .join(Category, History.category == Category.id)
        .join(Department, Category.department == Department.id)
        .where(
            Department.pack == await historical(db, c.pack),
            ~Category.sensitive,
            ~Category.hidden,
        )
        .limit(1000)
    )
    matches = []
    seen = set()
    for h in rows:
        if (
            h.description in seen
            or COMMAND.search(h.description)
            or mask(h.description).risky
        ):
            continue
        seen.add(h.description)
        if not set(normalized(desc.text).split()).intersection(
            normalized(h.description).split()
        ) and not (suggest(desc.text) and suggest(desc.text) == suggest(h.description)):
            continue
        score = similarity(desc.text, h.description)
        if suggest(desc.text) == suggest(h.description) == c.details["category"]:
            score = max(0.4, score)
        matches.append((score, h))
    ranked = sorted(matches, key=lambda m: m[0], reverse=True)[:3]
    entries = []
    for s, h in ranked:
        if s >= 0.32:
            entry = precedent(h.source, h.description, h.outcome)
            entry["score"] = round(s, 3)
            entry["method"] = "lexical"
            entry["reason"] = (
                f"Lexical/category match (score {round(s, 3)}) from non-sensitive precedent {h.source}"
            )
            entries.append(entry)
    return entries


async def retrieve(db, c):
    """Keep returning precedent source IDs so audit evidence stays string-typed."""
    return [row["id"] for row in await retrieve_detailed(db, c)]


if __name__ == "__main__":
    asyncio.run(reindex())
