"""Local repair verification and voluntary recognition."""

import sqlalchemy as sa
from alembic import op

revision = "36f735ac91c2"
down_revision = "17c53bf46d20"


def base_columns():
    return (
        sa.Column("id", sa.String, primary_key=True),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
        sa.Column("owner", sa.String, sa.ForeignKey("accounts.id"), nullable=False),
        sa.Column("zone", sa.String, nullable=False),
    )


def upgrade():
    op.create_table(
        "repair_checks",
        *base_columns(),
        sa.Column("ref", sa.String, sa.ForeignKey("grievances.id"), nullable=False),
        sa.Column("episode", sa.Integer, nullable=False),
        sa.Column("issue", sa.String, nullable=False),
        sa.Column("encrypted", sa.LargeBinary, nullable=False),
        sa.Column("digest", sa.String, nullable=False, unique=True),
        sa.Column("result", sa.String, nullable=False),
        sa.Column("reviewer", sa.String, sa.ForeignKey("accounts.id")),
        sa.Column("decided", sa.DateTime(timezone=True)),
        sa.Column("award", sa.String, unique=True),
        sa.UniqueConstraint("ref", "episode", "owner"),
    )
    for column in ("owner", "ref"):
        op.create_index("ix_repair_checks_" + column, "repair_checks", [column])
    op.create_table(
        "local_recognition",
        *base_columns(),
        sa.Column("pack", sa.String, sa.ForeignKey("packs.id"), nullable=False),
        sa.Column("opted", sa.Boolean, nullable=False),
        sa.Column("recognized", sa.DateTime(timezone=True)),
        sa.Column("leader", sa.String, sa.ForeignKey("accounts.id")),
        sa.Column("program", sa.String),
        sa.Column("rank", sa.Integer),
        sa.UniqueConstraint("owner", "zone", "pack"),
    )


def downgrade():
    op.drop_table("local_recognition")
    op.drop_table("repair_checks")
