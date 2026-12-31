"""Opt-in Telegram delivery and polling cursors."""

import sqlalchemy as sa
from alembic import op

revision = "17c53bf46d20"
down_revision = "a761bea985d0"


def upgrade():
    op.create_table(
        "telegram_links",
        sa.Column("owner", sa.String(), sa.ForeignKey("accounts.id"), primary_key=True),
        sa.Column("code", sa.String(), unique=True),
        sa.Column("expires", sa.DateTime(timezone=True)),
        sa.Column("peer", sa.String(), unique=True),
        sa.Column("address", sa.LargeBinary()),
        sa.Column("chat", sa.String()),
        sa.Column("preview", sa.Integer()),
        sa.Column("cursor", sa.Integer(), nullable=False),
        sa.Column("lang", sa.String(), nullable=False),
    )
    op.create_table(
        "telegram_offsets",
        sa.Column("bot", sa.String(), primary_key=True),
        sa.Column("position", sa.Integer(), nullable=False),
    )


def downgrade():
    op.drop_table("telegram_offsets")
    op.drop_table("telegram_links")
