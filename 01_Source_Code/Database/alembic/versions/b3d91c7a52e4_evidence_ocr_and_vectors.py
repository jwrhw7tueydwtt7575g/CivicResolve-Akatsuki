"""evidence OCR text and precedent vectors

Revision ID: b3d91c7a52e4
Revises: 4b69a84ce0cb
Create Date: 2026-12-26 15:10:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "b3d91c7a52e4"
down_revision: Union[str, Sequence[str], None] = "4b69a84ce0cb"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column("uploads", sa.Column("ocr", sa.LargeBinary(), nullable=True))
    if op.get_bind().dialect.name == "postgresql":
        op.execute("CREATE EXTENSION IF NOT EXISTS vector")
        op.execute(
            "CREATE TABLE IF NOT EXISTS precedent_vectors "
            "(id varchar primary key references history(id), "
            "model varchar not null, embedding vector not null)"
        )


def downgrade() -> None:
    """Downgrade schema."""
    if op.get_bind().dialect.name == "postgresql":
        op.execute("DROP TABLE IF EXISTS precedent_vectors")
    op.drop_column("uploads", "ocr")
