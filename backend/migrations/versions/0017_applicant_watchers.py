"""applicant watchers: staff chosen to monitor an applicant and to be notified about them

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-15 15:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0017'
down_revision: Union[str, None] = '0016'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'applicant_watchers',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('candidate_id', sa.Integer(), sa.ForeignKey('candidate_profiles.id', ondelete='CASCADE'), nullable=False),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('notify', sa.Boolean(), nullable=False, server_default='true'),
        sa.Column('added_by', sa.Integer(), sa.ForeignKey('users.id', ondelete='SET NULL'), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint('candidate_id', 'user_id', name=op.f('uq_applicant_watchers_candidate_user')),
    )
    op.create_index(op.f('ix_applicant_watchers_candidate_id'), 'applicant_watchers', ['candidate_id'])
    op.create_index(op.f('ix_applicant_watchers_user_id'), 'applicant_watchers', ['user_id'])


def downgrade() -> None:
    op.drop_table('applicant_watchers')
