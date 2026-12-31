"""Map pins, grounded articles, advisory notes and cached photo analysis."""

import sqlalchemy as sa
from alembic import op

revision = "7a3f1c9d2b64"
down_revision = "36f735ac91c2"


def upgrade():
    with op.batch_alter_table("grievances") as batch:
        batch.add_column(sa.Column("lat", sa.Float))
        batch.add_column(sa.Column("lon", sa.Float))
        batch.add_column(sa.Column("locality", sa.String))
        batch.add_column(sa.Column("location_precision", sa.String))
    with op.batch_alter_table("uploads") as batch:
        batch.add_column(sa.Column("analysis", sa.JSON))
    op.create_table(
        "civic_articles",
        sa.Column("id", sa.String, primary_key=True),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
        sa.Column("pack", sa.String, sa.ForeignKey("packs.id"), nullable=False),
        sa.Column("zone", sa.String),
        sa.Column("category", sa.String),
        sa.Column("lang", sa.String, nullable=False),
        sa.Column("source_name", sa.String, nullable=False),
        sa.Column("source_url", sa.String, nullable=False),
        sa.Column("source_kind", sa.String, nullable=False),
        sa.Column("title", sa.String, nullable=False),
        sa.Column("summary", sa.String, nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True)),
        sa.Column("verified", sa.Boolean, nullable=False),
        sa.Column("synthetic", sa.Boolean, nullable=False),
        sa.Column("content_hash", sa.String, nullable=False, unique=True),
        sa.Column("embedding", sa.JSON),
    )
    op.create_index("ix_civic_articles_pack", "civic_articles", ["pack"])
    op.create_index("ix_civic_articles_zone", "civic_articles", ["zone"])
    op.create_table(
        "advisory_notes",
        sa.Column("id", sa.String, primary_key=True),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "advisory",
            sa.String,
            sa.ForeignKey("regional_advisories.id"),
            nullable=False,
        ),
        sa.Column("owner", sa.String, sa.ForeignKey("accounts.id"), nullable=False),
        sa.Column("body", sa.String, nullable=False),
    )
    op.create_index("ix_advisory_notes_advisory", "advisory_notes", ["advisory"])


def downgrade():
    op.drop_table("advisory_notes")
    op.drop_table("civic_articles")
    with op.batch_alter_table("uploads") as batch:
        batch.drop_column("analysis")
    with op.batch_alter_table("grievances") as batch:
        batch.drop_column("location_precision")
        batch.drop_column("locality")
        batch.drop_column("lon")
        batch.drop_column("lat")
