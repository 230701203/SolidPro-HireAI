"""writing section: essay / email questions and typed answers

Revision ID: 0013
Revises: 0011
Create Date: 2026-12-09 15:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0013'
down_revision: Union[str, None] = '0011'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD = "('mcq', 'aptitude', 'repeat_sentence')"
NEW = "('mcq', 'aptitude', 'repeat_sentence', 'writing')"


def _swap(table: str, name: str, values: str) -> None:
    op.drop_constraint(op.f(name), table, type_='check')
    op.create_check_constraint(op.f(name), table, f"kind IN {values}")


def upgrade() -> None:
    _swap('assessment_sections', 'ck_assessment_sections_section_kind', NEW)
    _swap('assessment_questions', 'ck_assessment_questions_question_kind', NEW)
    op.add_column('attempt_answers', sa.Column('text_answer', sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column('attempt_answers', 'text_answer')
    op.execute("DELETE FROM assessment_questions WHERE kind = 'writing'")
    op.execute("DELETE FROM assessment_sections WHERE kind = 'writing'")
    _swap('assessment_questions', 'ck_assessment_questions_question_kind', OLD)
    _swap('assessment_sections', 'ck_assessment_sections_section_kind', OLD)
