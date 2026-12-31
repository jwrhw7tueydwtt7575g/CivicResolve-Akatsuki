"""Area-level dispatch records and separate local upload screening."""

import sqlalchemy as sa
from alembic import op

revision = "fe73a1dc0501"
down_revision = "fd720beccd14"


def upgrade():
    op.add_column("uploads", sa.Column("ai_check", sa.JSON, nullable=True))
    op.create_table(
        "hotspot_reports",
        sa.Column("id", sa.String, primary_key=True),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
        sa.Column("owner", sa.String, sa.ForeignKey("accounts.id"), nullable=False),
        sa.Column("pack", sa.String, sa.ForeignKey("packs.id"), nullable=False),
        *[
            sa.Column(name, sa.String, nullable=False)
            for name in (
                "operation",
                "fingerprint",
                "zone",
                "report_hash",
                "summary",
                "source",
            )
        ],
        sa.Column("category", sa.String),
        *[
            sa.Column(name, sa.Boolean, nullable=False)
            for name in ("include_non_recurring", "simulated")
        ],
        *[
            sa.Column(name, sa.JSON, nullable=False)
            for name in ("case_refs", "departments", "dispatch", "metrics")
        ],
        sa.UniqueConstraint("owner", "operation"),
    )


def downgrade():
    op.drop_table("hotspot_reports")
    op.drop_column("uploads", "ai_check")
