"""privacy-safe notification preferences and outbox

Revision ID: fa31b84a91cc
Revises: e6b2d9c4a7f1
Create Date: 2026-12-30
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "fa31b84a91cc"
down_revision: Union[str, Sequence[str], None] = "ab289ce42a71"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "notification_preferences",
        sa.Column("owner", sa.String(), sa.ForeignKey("accounts.id"), primary_key=True),
        sa.Column("email_encrypted", sa.LargeBinary(), nullable=True),
        sa.Column("phone_encrypted", sa.LargeBinary(), nullable=True),
        sa.Column("email_opt_in", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("sms_opt_in", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("email_verified", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("sms_verified", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("verification_channel", sa.String(), nullable=True),
        sa.Column("verification_code_hash", sa.String(), nullable=True),
        sa.Column("verification_expires", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_table(
        "notification_outbox",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
        sa.Column("owner", sa.String(), sa.ForeignKey("accounts.id"), nullable=False),
        sa.Column("ref", sa.String(), sa.ForeignKey("grievances.id"), nullable=True),
        sa.Column("event", sa.String(), nullable=False),
        sa.Column("channels", sa.JSON(), nullable=False),
        sa.Column("state", sa.String(), nullable=False, server_default="pending"),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("due", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_notification_outbox_owner", "notification_outbox", ["owner"])
    op.create_index("ix_notification_outbox_ref", "notification_outbox", ["ref"])
    op.create_table(
        "notification_deliveries",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "outbox",
            sa.String(),
            sa.ForeignKey("notification_outbox.id"),
            nullable=False,
        ),
        sa.Column("owner", sa.String(), sa.ForeignKey("accounts.id"), nullable=False),
        sa.Column("channel", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("provider", sa.String(), nullable=False),
        sa.Column("detail", sa.String(), nullable=True),
    )
    op.create_index(
        "ix_notification_deliveries_outbox",
        "notification_deliveries",
        ["outbox"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_notification_deliveries_outbox", table_name="notification_deliveries"
    )
    op.drop_table("notification_deliveries")
    op.drop_index("ix_notification_outbox_ref", table_name="notification_outbox")
    op.drop_index("ix_notification_outbox_owner", table_name="notification_outbox")
    op.drop_table("notification_outbox")
    op.drop_table("notification_preferences")
