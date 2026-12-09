"""attempt snapshots: camera pictures taken during a test for reviewers

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-09 12:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0012'
down_revision: Union[str, None] = '0011'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'attempt_snapshots',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('attempt_id', sa.Integer(), sa.ForeignKey('test_attempts.id', ondelete='CASCADE'), nullable=False),
        sa.Column('stored_name', sa.String(100), nullable=False),
        sa.Column('mime', sa.String(30), nullable=False),
        sa.Column('size_bytes', sa.Integer(), nullable=False),
        sa.Column('sha256', sa.String(64), nullable=False),
        sa.Column('reason', sa.String(30), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_attempt_snapshots_attempt', 'attempt_snapshots', ['attempt_id', 'created_at'])


def downgrade() -> None:
    op.drop_index('ix_attempt_snapshots_attempt', table_name='attempt_snapshots')
    op.drop_table('attempt_snapshots')
