"""regional advisories, citizen feedback and broadcast events

Revision ID: d9a4f1c73e52
Revises: c7e4a2b819f0
Create Date: 2026-12-26 15:40:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "d9a4f1c73e52"
down_revision: Union[str, Sequence[str], None] = "c7e4a2b819f0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "regional_advisories",
        sa.Column("pack", sa.String(), sa.ForeignKey("packs.id"), nullable=False),
        sa.Column("zone", sa.String(), nullable=False),
        sa.Column("updated", sa.DateTime(timezone=True), nullable=False),
        sa.Column("department", sa.String(), nullable=False),
        sa.Column("category", sa.String(), nullable=True),
        sa.Column("title_en", sa.String(), nullable=False),
        sa.Column("title_mr", sa.String(), nullable=False),
        sa.Column("title_hi", sa.String(), nullable=False),
        sa.Column("body_en", sa.String(), nullable=False),
        sa.Column("body_mr", sa.String(), nullable=False),
        sa.Column("body_hi", sa.String(), nullable=False),
        sa.Column("severity", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column(
            "incident_id",
            sa.String(),
            sa.ForeignKey("incidents.id"),
            nullable=True,
        ),
        sa.Column("estimated_completion_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("published", sa.Boolean(), nullable=False),
        sa.Column(
            "verified_by",
            sa.String(),
            sa.ForeignKey("accounts.id"),
            nullable=True,
        ),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("confirm_count", sa.Integer(), nullable=False),
        sa.Column("audit_id", sa.String(), nullable=True),
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_regional_advisories_pack", "regional_advisories", ["pack"], unique=False
    )
    op.create_index(
        "ix_regional_advisories_zone", "regional_advisories", ["zone"], unique=False
    )
    op.create_table(
        "advisory_feedback",
        sa.Column(
            "advisory_id",
            sa.String(),
            sa.ForeignKey("regional_advisories.id"),
            nullable=False,
        ),
        sa.Column("owner", sa.String(), sa.ForeignKey("accounts.id"), nullable=False),
        sa.Column("vote", sa.String(), nullable=False),
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("advisory_id", "owner"),
    )
    op.create_index(
        "ix_advisory_feedback_advisory_id",
        "advisory_feedback",
        ["advisory_id"],
        unique=False,
    )
    with op.batch_alter_table("events") as batch:
        batch.alter_column("owner", existing_type=sa.String(), nullable=True)
        batch.alter_column("chat", existing_type=sa.String(), nullable=True)


def downgrade() -> None:
    """Downgrade schema."""
    op.execute("DELETE FROM events WHERE owner IS NULL OR chat IS NULL")
    with op.batch_alter_table("events") as batch:
        batch.alter_column("owner", existing_type=sa.String(), nullable=False)
        batch.alter_column("chat", existing_type=sa.String(), nullable=False)
    op.drop_index("ix_advisory_feedback_advisory_id", table_name="advisory_feedback")
    op.drop_table("advisory_feedback")
    op.drop_index("ix_regional_advisories_zone", table_name="regional_advisories")
    op.drop_index("ix_regional_advisories_pack", table_name="regional_advisories")
    op.drop_table("regional_advisories")
