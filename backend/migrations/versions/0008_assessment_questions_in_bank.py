"""assessment-generated questions in the question bank

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-01 10:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0008'
down_revision: Union[str, None] = '0007'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('question_banks', sa.Column('kind', sa.String(length=12), server_default='general', nullable=False))
    op.add_column('questions', sa.Column('skill', sa.String(length=100), nullable=True))
    op.add_column('questions', sa.Column('assessment_id', sa.Integer(), nullable=True))
    op.add_column('questions', sa.Column('assessment_question_id', sa.Integer(), nullable=True))
    op.create_foreign_key(op.f('fk_questions_assessment_id_assessments'), 'questions', 'assessments', ['assessment_id'], ['id'], ondelete='SET NULL')
    op.create_index('ix_questions_assessment_question_id', 'questions', ['assessment_question_id'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_questions_assessment_question_id', table_name='questions')
    op.drop_constraint(op.f('fk_questions_assessment_id_assessments'), 'questions', type_='foreignkey')
    op.drop_column('questions', 'assessment_question_id')
    op.drop_column('questions', 'assessment_id')
    op.drop_column('questions', 'skill')
    op.drop_column('question_banks', 'kind')
