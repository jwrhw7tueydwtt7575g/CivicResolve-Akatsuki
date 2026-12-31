"""Snapshot masked operational alerts separately from preference notifications."""

import sqlalchemy as sa
from alembic import op

revision = "fc28ab72de01"
down_revision = "fb439120abcd"


def upgrade():
    op.add_column("notification_outbox", sa.Column("alert", sa.JSON(), nullable=True))


def downgrade():
    op.drop_column("notification_outbox", "alert")
