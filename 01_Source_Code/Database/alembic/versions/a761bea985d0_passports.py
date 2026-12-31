"""Seal existing audits in timestamp order, then enforce append-only writes."""

from types import SimpleNamespace

import sqlalchemy as sa
from alembic import op

from services.api.app.ledger import GENESIS, digest

revision = "a761bea985d0"
down_revision = "c71f9a4bd803"


def upgrade():
    op.create_table(
        "circle_votes",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "owner",
            sa.String(),
            sa.ForeignKey("accounts.id"),
            nullable=False,
            index=True,
        ),
        sa.Column("ref", sa.String(), sa.ForeignKey("grievances.id"), nullable=False),
        sa.Column("signal", sa.String(), nullable=False),
        sa.Column("episode", sa.Integer(), nullable=False),
        sa.UniqueConstraint("ref", "owner"),
    )
    for name, typ in [
        ("seq", sa.Integer()),
        ("previous", sa.String()),
        ("checksum", sa.String()),
    ]:
        op.add_column("audit", sa.Column(name, typ))
    conn = op.get_bind()
    table = sa.Table("audit", sa.MetaData(), autoload_with=conn)
    heads = {}
    for data in (
        conn.execute(
            sa.select(table).order_by(table.c.trace, table.c.created, table.c.id)
        )
        .mappings()
        .all()
    ):
        row = SimpleNamespace(**data)
        n, row.previous = heads.get(row.trace, (0, GENESIS))
        row.seq = n + 1
        heads[row.trace] = (row.seq, digest(row))
        conn.execute(
            table.update()
            .where(table.c.id == row.id)
            .values(seq=row.seq, previous=row.previous, checksum=heads[row.trace][1])
        )
    with op.batch_alter_table("audit") as batch:
        for name in ("seq", "previous", "checksum"):
            batch.alter_column(name, nullable=False)
        batch.create_unique_constraint("uq_audit_sequence", ["trace", "seq"])
    if conn.dialect.name == "postgresql":
        op.execute("""CREATE FUNCTION civic_audit_guard() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'append-only audit'; END $$""")
        op.execute(
            "CREATE TRIGGER civic_audit_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON audit FOR EACH STATEMENT EXECUTE FUNCTION civic_audit_guard()"
        )
        op.execute("REVOKE UPDATE, DELETE, TRUNCATE ON audit FROM PUBLIC")
    else:
        for action in ("UPDATE", "DELETE"):
            op.execute(
                f"CREATE TRIGGER guard_{action} BEFORE {action} ON audit BEGIN SELECT RAISE(ABORT,'append-only audit'); END"
            )
        op.execute("""CREATE TRIGGER guard_replace BEFORE INSERT ON audit WHEN EXISTS
        (SELECT 1 FROM audit WHERE id=NEW.id OR (trace=NEW.trace AND seq=NEW.seq))
        BEGIN SELECT RAISE(ABORT,'append-only audit'); END""")


def downgrade():
    if op.get_bind().dialect.name == "postgresql":
        op.execute("DROP TRIGGER civic_audit_immutable ON audit")
        op.execute("DROP FUNCTION civic_audit_guard()")
    else:
        for name in ("UPDATE", "DELETE", "replace"):
            op.execute(f"DROP TRIGGER guard_{name}")
    with op.batch_alter_table("audit") as batch:
        batch.drop_constraint("uq_audit_sequence", type_="unique")
        for name in ("seq", "previous", "checksum"):
            batch.drop_column(name)
    op.drop_table("circle_votes")
