"""help center: problem reports, feedback, suggestions and post-assessment ratings

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-15 12:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0016'
down_revision: Union[str, None] = '0015'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'feedback_entries',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('kind', sa.String(20), nullable=False),
        sa.Column('subject', sa.String(150), nullable=False, server_default=''),
        sa.Column('body', sa.Text(), nullable=False, server_default=''),
        sa.Column('page', sa.String(200), nullable=True),
        sa.Column('rating', sa.SmallInteger(), nullable=True),
        sa.Column('status', sa.String(20), nullable=False, server_default='open'),
        sa.Column('attempt_id', sa.Integer(), sa.ForeignKey('test_attempts.id', ondelete='SET NULL'), nullable=True),
        sa.Column('schedule_id', sa.Integer(), sa.ForeignKey('assessment_schedules.id', ondelete='SET NULL'), nullable=True),
        sa.Column('admin_reply', sa.Text(), nullable=True),
        sa.Column('replied_by', sa.Integer(), sa.ForeignKey('users.id', ondelete='SET NULL'), nullable=True),
        sa.Column('replied_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_feedback_entries_kind_status', 'feedback_entries', ['kind', 'status', 'created_at'])
    op.create_index('ix_feedback_entries_attempt', 'feedback_entries', ['attempt_id'], unique=True)


def downgrade() -> None:
    op.drop_index('ix_feedback_entries_attempt', table_name='feedback_entries')
    op.drop_index('ix_feedback_entries_kind_status', table_name='feedback_entries')
    op.drop_table('feedback_entries')
