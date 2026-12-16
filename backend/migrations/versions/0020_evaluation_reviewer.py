"""evaluation results: assigned reviewer

Revision ID: 0020
Revises: 0019
Create Date: 2026-12-16 10:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0020'
down_revision: Union[str, None] = '0019'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('evaluation_results', sa.Column('reviewer_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='SET NULL', name=op.f('fk_evaluation_results_reviewer_id_users')), nullable=True))
    op.add_column('evaluation_results', sa.Column('assigned_at', sa.DateTime(timezone=True), nullable=True))
    op.create_index(op.f('ix_evaluation_results_reviewer_id'), 'evaluation_results', ['reviewer_id'])


def downgrade() -> None:
    op.drop_index(op.f('ix_evaluation_results_reviewer_id'), table_name='evaluation_results')
    op.drop_column('evaluation_results', 'assigned_at')
    op.drop_column('evaluation_results', 'reviewer_id')
