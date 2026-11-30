"""password reset tokens

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-30 13:22:28.705489
"""

from collections.abc import Sequence

import sqlalchemy as sa
import sqlmodel
from alembic import op

revision: str = "0002"
down_revision: str | Sequence[str] | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "passwordresettoken",
        sa.Column("token_hash", sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column("teacher_id", sa.Integer(), nullable=False),
        sa.Column("expires_at", sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["teacher_id"],
            ["teacher.id"],
        ),
        sa.PrimaryKeyConstraint("token_hash"),
    )
    with op.batch_alter_table("passwordresettoken", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_passwordresettoken_teacher_id"), ["teacher_id"], unique=False
        )


def downgrade() -> None:
    with op.batch_alter_table("passwordresettoken", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_passwordresettoken_teacher_id"))

    op.drop_table("passwordresettoken")
