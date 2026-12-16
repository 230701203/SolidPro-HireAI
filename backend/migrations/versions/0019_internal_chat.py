"""internal chat: one-to-one conversations and messages

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-15 19:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '0019'
down_revision: Union[str, None] = '0018'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'chat_conversations',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_a_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('user_b_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('started_by', sa.Integer(), sa.ForeignKey('users.id', ondelete='SET NULL'), nullable=True),
        sa.Column('a_last_read_id', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('b_last_read_id', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('last_message_at', sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint('user_a_id', 'user_b_id', name=op.f('uq_chat_conversations_pair')),
        sa.CheckConstraint('user_a_id < user_b_id', name=op.f('ck_chat_conversations_order')),
    )
    op.create_index(op.f('ix_chat_conversations_user_a_id'), 'chat_conversations', ['user_a_id'])
    op.create_index(op.f('ix_chat_conversations_user_b_id'), 'chat_conversations', ['user_b_id'])
    op.create_table(
        'chat_messages',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('conversation_id', sa.Integer(), sa.ForeignKey('chat_conversations.id', ondelete='CASCADE'), nullable=False),
        sa.Column('sender_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='SET NULL'), nullable=True),
        sa.Column('body', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_chat_messages_conversation_id_id', 'chat_messages', ['conversation_id', 'id'])


def downgrade() -> None:
    op.drop_index('ix_chat_messages_conversation_id_id', table_name='chat_messages')
    op.drop_table('chat_messages')
    op.drop_table('chat_conversations')
