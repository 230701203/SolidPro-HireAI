from datetime import datetime

from pydantic import BaseModel, Field, field_validator


class ChatPerson(BaseModel):
    user_id: int
    full_name: str
    role: str
    active: bool = True


class ChatSend(BaseModel):
    recipient_id: int
    body: str = Field(max_length=2000)

    @field_validator("body")
    @classmethod
    def _body(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Write a message first")
        return v


class ChatMessageOut(BaseModel):
    id: int
    conversation_id: int
    sender_id: int | None
    body: str
    created_at: datetime
    mine: bool


class ChatConversationOut(BaseModel):
    id: int
    other: ChatPerson
    last_message: str | None
    last_message_at: datetime | None
    unread: int
    can_reply: bool
    reply_blocked_reason: str | None = None
