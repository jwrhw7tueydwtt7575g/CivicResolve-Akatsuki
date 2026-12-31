import os
from datetime import datetime, timezone
from uuid import uuid4

from dotenv import load_dotenv
from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    UniqueConstraint,
    event,
)
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.orm import Mapped as M
from sqlalchemy.orm import mapped_column as col

from .ledger import append

load_dotenv()
url = os.getenv("DATABASE_URL", "sqlite+aiosqlite:///civic.db")
engine = create_async_engine(
    url,
    hide_parameters=True,
    pool_pre_ping=not url.startswith("sqlite"),
)
sessions = async_sessionmaker(engine, expire_on_commit=False)


if engine.dialect.name == "sqlite":

    @event.listens_for(engine.sync_engine, "connect")
    def configure_sqlite(connection, _record):
        cursor = connection.cursor()
        try:
            cursor.execute("PRAGMA busy_timeout=5000")
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA foreign_keys=ON")
        finally:
            cursor.close()


def now():
    return datetime.now(timezone.utc)


def uid():
    return str(uuid4())


def utc(d: datetime):
    return d.replace(tzinfo=timezone.utc) if d.tzinfo is None else d


async def database():
    # Close rolls back errors. External-provider paths can explicitly end a
    # transaction and re-lock fresh rows before continuing in a new one.
    async with sessions() as db:
        yield db
        await db.commit()


class Base(DeclarativeBase):
    type_annotation_map = {datetime: DateTime(timezone=True), dict: JSON, list: JSON}


class Record:
    id: M[str] = col(primary_key=True, default=uid)
    created: M[datetime] = col(default=now)


class Pack(Record, Base):
    __tablename__ = "packs"
    digest: M[str] = col(unique=True)
    demo: M[bool]


class Current(Base):
    __tablename__ = "active_policy"
    id: M[int] = col(primary_key=True)
    pack: M[str] = col(ForeignKey("packs.id"))


class Department(Record, Base):
    __tablename__ = "departments"
    pack: M[str] = col(ForeignKey("packs.id"))
    code: M[str]
    zone: M[str]
    __table_args__ = (UniqueConstraint("pack", "code", "zone"),)


class Category(Record, Base):
    policy_data: M[dict | None]
    __tablename__ = "categories"
    department: M[str] = col(ForeignKey("departments.id"))
    code: M[str]
    sensitive: M[bool]
    hidden: M[bool]
    eligible: M[bool]
    hours: M[int]
    __table_args__ = (UniqueConstraint("department", "code"),)


class History(Record, Base):
    outcome: M[dict | None]
    __tablename__ = "history"
    category: M[str] = col(ForeignKey("categories.id"))
    source: M[str]
    opened: M[datetime]
    description: M[str]
    embedding: M[list | None]
    model: M[str | None]
    __table_args__ = (UniqueConstraint("category", "source"),)


class User(Record, Base):
    __tablename__ = "accounts"
    password: M[str]
    role: M[str]
    dept: M[str | None]
    zone: M[str | None]


class Vault(Record, Base):
    __tablename__ = "vault"
    owner: M[str] = col(ForeignKey("accounts.id"))
    encrypted: M[bytes]
    expires: M[datetime]


class Chat(Record, Base):
    __tablename__ = "sessions"
    owner: M[str] = col(ForeignKey("accounts.id"), index=True)
    draft: M[dict] = col(default=dict)
    version: M[int] = col(default=0)
    pack: M[str] = col(ForeignKey("packs.id"))
    vault: M[str | None] = col(ForeignKey("vault.id"))


class Incident(Record, Base):
    __tablename__ = "incidents"
    service: M[str]
    zone: M[str]
    anchor: M[str]


class Case(Record, Base):
    __tablename__ = "grievances"
    chat: M[str] = col(ForeignKey("sessions.id"), unique=True)
    owner: M[str] = col(ForeignKey("accounts.id"), index=True)
    pack: M[str] = col(ForeignKey("packs.id"))
    category: M[str | None] = col(ForeignKey("categories.id"))
    incident: M[str | None] = col(ForeignKey("incidents.id"))
    state: M[str]
    version: M[int] = col(default=1)
    restricted: M[bool]
    deadline: M[datetime | None]
    episode: M[int] = col(default=1)
    trace: M[str] = col(default=uid)
    details: M[dict]
    lat: M[float | None] = col(default=None)
    lon: M[float | None] = col(default=None)
    locality: M[str | None] = col(default=None)
    location_precision: M[str | None] = col(default=None)


class Action(Record, Base):
    __tablename__ = "actions"
    ref: M[str] = col(ForeignKey("grievances.id"), index=True)
    kind: M[str]
    key: M[str] = col(unique=True)
    payload: M[dict]


class Operation(Record, Base):
    __tablename__ = "operations"
    owner: M[str] = col(ForeignKey("accounts.id"))
    key: M[str]
    fingerprint: M[str]
    receipt: M[dict]
    __table_args__ = (UniqueConstraint("owner", "key"),)


class Audit(Record, Base):
    __tablename__ = "audit"
    __mapper_args__ = {"batch": False}
    __table_args__ = (UniqueConstraint("trace", "seq"),)
    seq: M[int]
    previous: M[str]
    checksum: M[str]
    actor: M[str]
    ref: M[str | None] = col(ForeignKey("grievances.id"))
    trace: M[str]
    decision: M[dict]


class Event(Base):
    __tablename__ = "events"
    seq: M[int] = col(primary_key=True, autoincrement=True)
    owner: M[str | None] = col(ForeignKey("accounts.id"), index=True)
    chat: M[str | None] = col(ForeignKey("sessions.id"))
    created: M[datetime] = col(default=now)
    kind: M[str]
    payload: M[dict]
    trace: M[str]


class Outbox(Record, Base):
    __tablename__ = "outbox"
    ref: M[str] = col(ForeignKey("grievances.id"))
    key: M[str] = col(unique=True)
    kind: M[str]
    version: M[int]
    attempts: M[int] = col(default=0)
    state: M[str] = col(default="pending")
    due: M[datetime] = col(default=now)


class Upload(Record, Base):
    ai_check: M[dict | None] = col(default=None)
    __tablename__ = "uploads"
    owner: M[str] = col(ForeignKey("accounts.id"))
    chat: M[str] = col(ForeignKey("sessions.id"))
    digest: M[str]
    mime: M[str]
    size: M[int]
    offset: M[int] = col(default=0)
    encrypted: M[bytes]
    ocr: M[bytes | None] = col(default=None)
    analysis: M[dict | None] = col(default=None)
    complete: M[bool] = col(default=False)
    __table_args__ = (UniqueConstraint("chat", "digest"),)


class CaseMessage(Record, Base):
    __tablename__ = "case_messages"
    ref: M[str] = col(ForeignKey("grievances.id"), index=True)
    actor: M[str] = col(ForeignKey("accounts.id"))
    sender: M[str]
    kind: M[str] = col(default="message")
    body: M[str]
    audit_id: M[str | None]
    episode: M[int] = col(default=1, server_default="1")


class CaseCallback(Record, Base):
    __tablename__ = "case_callbacks"
    ref: M[str] = col(ForeignKey("grievances.id"), unique=True)
    owner: M[str] = col(ForeignKey("accounts.id"))
    encrypted: M[bytes]
    expires: M[datetime]


class RegionalAdvisory(Record, Base):
    __tablename__ = "regional_advisories"
    pack: M[str] = col(ForeignKey("packs.id"), index=True)
    zone: M[str] = col(index=True)
    updated: M[datetime] = col(default=now)
    department: M[str]
    category: M[str | None]
    title_en: M[str]
    title_mr: M[str] = col(default="")
    title_hi: M[str] = col(default="")
    body_en: M[str]
    body_mr: M[str] = col(default="")
    body_hi: M[str] = col(default="")
    severity: M[str] = col(default="INFO")
    status: M[str] = col(default="SCHEDULED")
    incident_id: M[str | None] = col(ForeignKey("incidents.id"))
    estimated_completion_at: M[datetime | None] = col(default=None)
    version: M[int] = col(default=1)
    published: M[bool] = col(default=True)
    verified_by: M[str | None] = col(ForeignKey("accounts.id"))
    verified_at: M[datetime | None] = col(default=None)
    resolved_at: M[datetime | None] = col(default=None)
    confirm_count: M[int] = col(default=0)
    audit_id: M[str | None] = col(default=None)


class AdvisoryFeedback(Record, Base):
    __tablename__ = "advisory_feedback"
    advisory_id: M[str] = col(ForeignKey("regional_advisories.id"), index=True)
    owner: M[str] = col(ForeignKey("accounts.id"))
    vote: M[str]
    __table_args__ = (UniqueConstraint("advisory_id", "owner"),)


class Support(Record, Base):
    __tablename__ = "incident_support"
    ref: M[str] = col(ForeignKey("grievances.id"))
    owner: M[str] = col(ForeignKey("accounts.id"))
    chat: M[str] = col(ForeignKey("sessions.id"), unique=True)
    __table_args__ = (UniqueConstraint("ref", "owner"),)


class Completion(Record, Base):
    __tablename__ = "completion_photos"
    ref: M[str] = col(ForeignKey("grievances.id"))
    episode: M[int]
    encrypted: M[bytes]
    digest: M[str]
    lat: M[float | None]
    lon: M[float | None]
    accuracy_m: M[float | None]
    location_source: M[str | None]
    captured_at: M[datetime | None] = col(DateTime(timezone=True))
    distance_to_case_m: M[float | None]
    geotag_mismatch: M[bool | None]
    __table_args__ = (
        UniqueConstraint("ref", "episode"),
        CheckConstraint("(lat IS NULL) = (lon IS NULL)", name="completion_pair"),
        CheckConstraint(
            "lat BETWEEN 18.25 AND 19.95 AND lon BETWEEN 76.9 AND 78.4",
            name="completion_bounds",
        ),
        CheckConstraint(
            "location_source IN ('gps','pin','exif')", name="completion_source"
        ),
        CheckConstraint("accuracy_m >= 0", name="completion_accuracy"),
    )


class CircleVote(Record, Base):
    __tablename__ = "circle_votes"
    ref: M[str] = col(ForeignKey("grievances.id"))
    owner: M[str] = col(ForeignKey("accounts.id"), index=True)
    signal: M[str]
    episode: M[int]
    __table_args__ = (UniqueConstraint("ref", "owner"),)


event.listen(Audit, "before_insert", append)


class TelegramLink(Base):
    __tablename__ = "telegram_links"
    owner: M[str] = col(ForeignKey("accounts.id"), primary_key=True)
    code: M[str | None] = col(unique=True)
    expires: M[datetime | None]
    peer: M[str | None] = col(unique=True)
    address: M[bytes | None]
    chat: M[str | None]
    preview: M[int | None]
    cursor: M[int] = col(default=0)
    lang: M[str] = col(default="en")


class TelegramOffset(Base):
    __tablename__ = "telegram_offsets"
    bot: M[str] = col(primary_key=True)
    position: M[int]


class RepairCheck(Record, Base):
    __tablename__ = "repair_checks"
    ref: M[str] = col(ForeignKey("grievances.id"), index=True)
    episode: M[int]
    owner: M[str] = col(ForeignKey("accounts.id"), index=True)
    zone: M[str]
    issue: M[str]
    encrypted: M[bytes]
    digest: M[str] = col(unique=True)
    result: M[str] = col(default="pending")
    reviewer: M[str | None] = col(ForeignKey("accounts.id"))
    decided: M[datetime | None]
    award: M[str | None] = col(unique=True)
    __table_args__ = (UniqueConstraint("ref", "episode", "owner"),)


class Recognition(Record, Base):
    __tablename__ = "local_recognition"
    owner: M[str] = col(ForeignKey("accounts.id"))
    zone: M[str]
    pack: M[str] = col(ForeignKey("packs.id"))
    opted: M[bool]
    recognized: M[datetime | None]
    leader: M[str | None] = col(ForeignKey("accounts.id"))
    program: M[str | None]
    rank: M[int | None]
    __table_args__ = (UniqueConstraint("owner", "zone", "pack"),)


class CivicArticle(Record, Base):
    """Grounded local news/bulletin records. Officer advisories stay authoritative."""

    __tablename__ = "civic_articles"
    pack: M[str] = col(ForeignKey("packs.id"), index=True)
    zone: M[str | None] = col(default=None, index=True)
    category: M[str | None] = col(default=None)
    lang: M[str] = col(default="en")
    source_name: M[str]
    source_url: M[str]
    source_kind: M[str] = col(default="local_news")
    title: M[str]
    summary: M[str]
    published_at: M[datetime] = col(default=now)
    expires_at: M[datetime | None] = col(default=None)
    verified: M[bool] = col(default=False)
    synthetic: M[bool] = col(default=True)
    content_hash: M[str] = col(unique=True)
    embedding: M[list | None] = col(default=None)


class AdvisoryNote(Record, Base):
    """Masked citizen observation appended to an existing public advisory."""

    __tablename__ = "advisory_notes"
    advisory: M[str] = col(ForeignKey("regional_advisories.id"), index=True)
    owner: M[str] = col(ForeignKey("accounts.id"))
    body: M[str]


class NotificationPreference(Base):
    __tablename__ = "notification_preferences"
    owner: M[str] = col(ForeignKey("accounts.id"), primary_key=True)
    email_encrypted: M[bytes | None]
    phone_encrypted: M[bytes | None]
    email_opt_in: M[bool] = col(default=False)
    sms_opt_in: M[bool] = col(default=False)
    email_verified: M[bool] = col(default=False)
    sms_verified: M[bool] = col(default=False)
    verification_channel: M[str | None]
    verification_code_hash: M[str | None]
    verification_expires: M[datetime | None]


class NotificationOutbox(Record, Base):
    __tablename__ = "notification_outbox"
    owner: M[str] = col(ForeignKey("accounts.id"), index=True)
    ref: M[str | None] = col(ForeignKey("grievances.id"), index=True)
    event: M[str]
    channels: M[list]
    alert: M[dict | None]
    state: M[str] = col(default="pending")
    attempts: M[int] = col(default=0)
    due: M[datetime] = col(default=now)


class NotificationDelivery(Record, Base):
    __tablename__ = "notification_deliveries"
    outbox: M[str] = col(ForeignKey("notification_outbox.id"), index=True)
    owner: M[str] = col(ForeignKey("accounts.id"), index=True)
    channel: M[str]
    status: M[str]
    provider: M[str]
    detail: M[str | None]


class Revision(Record, Base):
    __tablename__ = "policy_revisions"
    version: M[str]
    pack: M[str] = col(ForeignKey("packs.id"), unique=True)
    history_pack: M[str] = col(ForeignKey("packs.id"))


class Workflow(Record, Base):
    __tablename__ = "case_workflow"
    ref: M[str] = col(ForeignKey("grievances.id"), index=True)
    kind: M[str]
    data: M[dict]
    key: M[str] = col(unique=True)


class HotspotReport(Record, Base):
    __tablename__ = "hotspot_reports"
    owner: M[str] = col(ForeignKey("accounts.id"))
    pack: M[str] = col(ForeignKey("packs.id"))
    operation: M[str]
    fingerprint: M[str]
    zone: M[str]
    category: M[str | None]
    include_non_recurring: M[bool]
    report_hash: M[str]
    summary: M[str]
    source: M[str]
    simulated: M[bool]
    case_refs: M[list] = col(JSON)
    departments: M[list] = col(JSON)
    dispatch: M[list] = col(JSON)
    metrics: M[dict]
    __table_args__ = (UniqueConstraint("owner", "operation"),)
