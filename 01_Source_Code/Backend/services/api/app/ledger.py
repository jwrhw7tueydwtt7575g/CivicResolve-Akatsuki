"""Canonical per-trace audit chains. A trusted external checkpoint binds each prefix."""

import hashlib
import json
from datetime import timezone

from sqlalchemy import select, text

GENESIS = "0" * 64


def canonical(value):
    return json.dumps(
        value,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        allow_nan=False,
    ).encode()


def digest(row):
    at = row.created
    if at.tzinfo is None:
        at = at.replace(tzinfo=timezone.utc)
    return hashlib.sha256(
        canonical(
            [
                "civic-audit-v1",
                row.trace,
                row.seq,
                row.previous,
                row.id,
                at.astimezone(timezone.utc).isoformat(),
                row.ref,
                row.actor,
                row.decision,
            ]
        )
    ).hexdigest()


def append(mapper, connection, row):
    from .db import Audit, now, uid

    if connection.dialect.name == "postgresql":
        connection.execute(
            text("select pg_advisory_xact_lock(7412, hashtext(:trace))"),
            {"trace": row.trace},
        )
    last = connection.execute(
        select(Audit.seq, Audit.checksum)
        .where(Audit.trace == row.trace)
        .order_by(Audit.seq.desc())
        .limit(1)
    ).first()
    row.seq, row.previous = (last.seq + 1, last.checksum) if last else (1, GENESIS)
    row.created = row.created or now()
    row.id = row.id or uid()
    d = dict(row.decision)
    d.setdefault("model", "rules-v1" if row.actor == "AI_SYSTEM" else "human-v1")
    d.setdefault("evidence", [])
    d.setdefault("confidence", None)
    d.setdefault("outcome", d.get("state", d["reason"]))
    d.setdefault(
        "override",
        d["reason"] in {"correction", "dispute", "link_approved", "review accepted"},
    )
    d.setdefault("rationale", RATIONALE.get(d["reason"], d["reason"].replace("_", " ")))
    row.decision = d
    row.checksum = digest(row)


RATIONALE = {
    "ASSIGN": "Mapped service and jurisdiction passed the routing rules.",
    "RESTRICTED": "A protected category or risk flag requires a scoped reviewer.",
    "MANUAL": "Policy or incomplete checks require human review.",
    "MOCK_ONLY": "Eligible high-confidence demo service. Require a matching local receipt.",
    "draft only": "Draft suggestion only. Submission requires explicit confirmation.",
    "possible_duplicate": "Recent matching service and area with similar descriptions. Staff approval required.",
    "link_approved": "Staff reviewed the candidate and approved the incident link.",
    "verified_mock_completion": "Simulated artifact matches the order, department, reference and trace.",
    "work_order": "Simulated work order recorded for the mapped department.",
    "mock_ack": "Simulated acknowledgement of a local work order.",
    "after_photo": "New evidence received. Citizen confirmation remains pending.",
    "RESOLVED": "Completion recorded. Awaiting the original reporter’s decision.",
    "CLOSED": "The reporter accepted completion with current-episode proof.",
    "REOPENED": "Dispute or missing proof requires a new episode.",
    "pre_breach": "Rule-based alert within four hours of the deadline.",
    "breach": "The stored deadline has passed.",
    "department_escalation": "24 hours overdue. Escalated for department oversight or protected review.",
    "district_escalation": "48 hours overdue. Escalated for district oversight or protected review.",
    "mandatory_review": "72 hours overdue. Administrative review required before completion.",
    "admin_review": "The responsible reviewer accepted the delay reason and revised estimate.",
}


def verify(rows, trusted=None, exact=False):
    heads = {}
    seen = set()
    for row in rows:
        n, prev = heads.get(row.trace, [0, GENESIS])
        if (row.seq, row.previous) != (n + 1, prev) or row.checksum != digest(row):
            raise ValueError(f"Invalid audit chain at {row.trace} / {n + 1}")
        heads[row.trace] = [row.seq, row.checksum]
        if trusted and trusted.get(row.trace) == heads[row.trace]:
            seen.add(row.trace)
    if trusted is not None and (seen != set(trusted) or (exact and heads != trusted)):
        raise ValueError("Checkpoint mismatch or missing events")
    return heads
