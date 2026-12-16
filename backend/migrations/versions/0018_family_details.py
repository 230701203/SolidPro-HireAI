"""applicant family details: parents' names and occupations, annual family income

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-15 17:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0018'
down_revision: Union[str, None] = '0017'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_COLS = [('father_name', sa.String(100)), ('father_occupation', sa.String(100)), ('mother_name', sa.String(100)),
         ('mother_occupation', sa.String(100)), ('family_income', sa.BigInteger())]


def upgrade() -> None:
    for name, type_ in _COLS:
        op.add_column('candidate_profiles', sa.Column(name, type_, nullable=True))


def downgrade() -> None:
    for name, _ in reversed(_COLS):
        op.drop_column('candidate_profiles', name)
