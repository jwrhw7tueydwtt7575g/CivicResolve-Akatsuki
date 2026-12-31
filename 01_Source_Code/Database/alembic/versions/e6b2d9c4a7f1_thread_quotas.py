"""thread episode column for DB-backed quota limits

Revision ID: e6b2d9c4a7f1
Revises: d9a4f1c73e52
Create Date: 2026-12-26 17:00:00.000000

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "e6b2d9c4a7f1"
down_revision: Union[str, Sequence[str], None] = "d9a4f1c73e52"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table("case_messages") as batch_op:
        batch_op.add_column(
            sa.Column("episode", sa.Integer(), nullable=False, server_default="1")
        )
    op.create_index("ix_case_messages_ref_created", "case_messages", ["ref", "created"])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("ix_case_messages_ref_created", table_name="case_messages")
    with op.batch_alter_table("case_messages") as batch_op:
        batch_op.drop_column("episode")
