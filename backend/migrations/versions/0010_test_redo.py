"""test redo: a schedule can be a redo of an earlier finished or missed one

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-04 12:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0010'
down_revision: Union[str, None] = '0009'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('assessment_schedules', sa.Column('redo_of_id', sa.Integer(), nullable=True))
    op.add_column('assessment_schedules', sa.Column('redo_reason', sa.Text(), nullable=True))
    op.create_foreign_key('fk_assessment_schedules_redo_of_id', 'assessment_schedules', 'assessment_schedules', ['redo_of_id'], ['id'], ondelete='SET NULL')


def downgrade() -> None:
    op.drop_constraint('fk_assessment_schedules_redo_of_id', 'assessment_schedules', type_='foreignkey')
    op.drop_column('assessment_schedules', 'redo_reason')
    op.drop_column('assessment_schedules', 'redo_of_id')
