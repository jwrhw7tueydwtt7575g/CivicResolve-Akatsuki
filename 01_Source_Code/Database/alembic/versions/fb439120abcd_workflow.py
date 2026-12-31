"""Additive version links and case workflow records."""

import sqlalchemy as sa
from alembic import op

revision = "fb439120abcd"
down_revision = "fa31b84a91cc"


def base():
    return [
        sa.Column("id", sa.String, primary_key=True),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
    ]


def upgrade():
    op.create_table(
        "policy_revisions",
        *base(),
        sa.Column("version", sa.String, nullable=False),
        sa.Column(
            "pack", sa.String, sa.ForeignKey("packs.id"), nullable=False, unique=True
        ),
        sa.Column("history_pack", sa.String, sa.ForeignKey("packs.id"), nullable=False),
    )
    op.create_table(
        "case_workflow",
        *base(),
        sa.Column(
            "ref", sa.String, sa.ForeignKey("grievances.id"), nullable=False, index=True
        ),
        sa.Column("kind", sa.String, nullable=False),
        sa.Column("data", sa.JSON, nullable=False),
        sa.Column("key", sa.String, unique=True, nullable=False),
    )


def downgrade():
    op.drop_table("case_workflow")
    op.drop_table("policy_revisions")
