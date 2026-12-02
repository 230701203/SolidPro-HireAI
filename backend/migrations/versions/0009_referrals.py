"""referrals: staff invites to openings by link or email

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-02 10:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0009'
down_revision: Union[str, None] = '0008'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'referrals',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('token_hash', sa.String(length=64), nullable=False),
        sa.Column('referrer_id', sa.Integer(), nullable=False),
        sa.Column('opening_id', sa.Integer(), nullable=True),
        sa.Column('channel', sa.String(length=10), nullable=False),
        sa.Column('invitee_name', sa.String(length=120), nullable=True),
        sa.Column('invitee_email', sa.String(length=254), nullable=True),
        sa.Column('note', sa.Text(), nullable=True),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('referee_id', sa.Integer(), nullable=True),
        sa.Column('claimed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('application_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['referrer_id'], ['users.id'], name=op.f('fk_referrals_referrer_id_users'), ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['opening_id'], ['job_openings.id'], name=op.f('fk_referrals_opening_id_job_openings'), ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['referee_id'], ['users.id'], name=op.f('fk_referrals_referee_id_users'), ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['application_id'], ['job_applications.id'], name=op.f('fk_referrals_application_id_job_applications'), ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_referrals')),
        sa.UniqueConstraint('token_hash', name=op.f('uq_referrals_token_hash')),
        sa.UniqueConstraint('application_id', name=op.f('uq_referrals_application_id')),
    )
    op.create_index('ix_referrals_referrer_id', 'referrals', ['referrer_id'])
    op.create_index('ix_referrals_opening_id', 'referrals', ['opening_id'])
    op.create_index('ix_referrals_referee_id', 'referrals', ['referee_id'])
    op.create_index('ix_referrals_invitee_email', 'referrals', ['invitee_email'])


def downgrade() -> None:
    op.drop_table('referrals')
