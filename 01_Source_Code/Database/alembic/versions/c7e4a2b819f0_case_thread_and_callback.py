"""masked case thread and consented callback vault

Revision ID: c7e4a2b819f0
Revises: b3d91c7a52e4
Create Date: 2026-12-26 15:15:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c7e4a2b819f0"
down_revision: Union[str, Sequence[str], None] = "b3d91c7a52e4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "case_messages",
        sa.Column("ref", sa.String(), sa.ForeignKey("grievances.id"), nullable=False),
        sa.Column("actor", sa.String(), sa.ForeignKey("accounts.id"), nullable=False),
        sa.Column("sender", sa.String(), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("body", sa.String(), nullable=False),
        sa.Column("audit_id", sa.String(), nullable=True),
        sa.Column("id", sa.String(), primary_key=True, nullable=False),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_case_messages_ref", "case_messages", ["ref"])
    op.create_table(
        "case_callbacks",
        sa.Column("ref", sa.String(), sa.ForeignKey("grievances.id"), nullable=False),
        sa.Column("owner", sa.String(), sa.ForeignKey("accounts.id"), nullable=False),
        sa.Column("encrypted", sa.LargeBinary(), nullable=False),
        sa.Column("expires", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.String(), primary_key=True, nullable=False),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("ref"),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table("case_callbacks")
    op.drop_index("ix_case_messages_ref", table_name="case_messages")
    op.drop_table("case_messages")
