"""Follow an incident and store episode-specific completion evidence."""

import sqlalchemy as sa
from alembic import op

revision = "c71f9a4bd803"
down_revision = "e6b2d9c4a7f1"


def common():
    return [
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ref", sa.String(), sa.ForeignKey("grievances.id"), nullable=False),
    ]


def upgrade():
    op.create_table(
        "incident_support",
        *common(),
        sa.Column("owner", sa.String(), sa.ForeignKey("accounts.id"), nullable=False),
        sa.Column(
            "chat",
            sa.String(),
            sa.ForeignKey("sessions.id"),
            unique=True,
            nullable=False,
        ),
        sa.UniqueConstraint("ref", "owner"),
    )
    op.create_table(
        "completion_photos",
        *common(),
        sa.Column("episode", sa.Integer(), nullable=False),
        sa.Column("encrypted", sa.LargeBinary(), nullable=False),
        sa.Column("digest", sa.String(), nullable=False),
        sa.UniqueConstraint("ref", "episode"),
    )


def downgrade():
    op.drop_table("completion_photos")
    op.drop_table("incident_support")
