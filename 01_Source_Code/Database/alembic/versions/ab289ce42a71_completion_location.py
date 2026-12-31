"""Keep optional completion location separate from image bytes."""

import sqlalchemy as sa
from alembic import op

revision = "ab289ce42a71"
down_revision = "7a3f1c9d2b64"

columns = dict(
    lat=sa.Float,
    lon=sa.Float,
    accuracy_m=sa.Float,
    location_source=sa.String,
    captured_at=sa.DateTime(timezone=True),
    distance_to_case_m=sa.Float,
    geotag_mismatch=sa.Boolean,
)
checks = dict(
    completion_pair="(lat IS NULL) = (lon IS NULL)",
    completion_bounds="lat BETWEEN 18.25 AND 19.95 AND lon BETWEEN 76.9 AND 78.4",
    completion_source="location_source IN ('gps','pin','exif')",
    completion_accuracy="accuracy_m >= 0",
)


def upgrade():
    with op.batch_alter_table("completion_photos") as batch:
        for name, kind in columns.items():
            batch.add_column(sa.Column(name, kind))
        for name, expression in checks.items():
            batch.create_check_constraint(name, expression)


def downgrade():
    with op.batch_alter_table("completion_photos") as batch:
        for name in checks:
            batch.drop_constraint(name, type_="check")
        for name in columns:
            batch.drop_column(name)
