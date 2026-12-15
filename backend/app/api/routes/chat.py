"""Internal chat. The bell-side chat icon is the only entry point; there is no separate page."""

from fastapi import APIRouter, Depends, Query

from app.api.dependencies.auth import CurrentUser, DbSession
from app.core.rate_limit import rate_limit
from app.models import User
from app.schemas.chat import ChatConversationOut, ChatMessageOut, ChatPerson, ChatSend
from app.schemas.common import Message
from app.services import chat_service

router = APIRouter(prefix="/chat", tags=["Chat"])


@router.get("/contacts", response_model=list[ChatPerson])
def contacts(user: CurrentUser, db: DbSession, search: str | None = Query(default=None, max_length=100)):
    return chat_service.contacts(db, user, search)


@router.get("/conversations", response_model=list[ChatConversationOut])
def conversations(user: CurrentUser, db: DbSession):
    return chat_service.conversations(db, user)


@router.get("/unread-count")
def unread_count(user: CurrentUser, db: DbSession):
    return {"count": chat_service.unread_total(db, user.id)}


@router.get("/with/{user_id}")
def with_user(user_id: int, user: CurrentUser, db: DbSession):
    """The conversation with one person (null if none yet) and whether you may write to them."""
    other = db.get(User, user_id)
    if other is None:
        return {"conversation_id": None, "can_write": False, "reason": "Person not found."}
    conv = chat_service.find_conversation(db, user.id, user_id)
    reason = chat_service.reply_block(db, user, other)
    return {"conversation_id": conv.id if conv else None, "can_write": reason is None, "reason": reason,
            "other": ChatPerson(user_id=other.id, full_name=other.full_name, role=other.role.value)}


@router.get("/conversations/{conversation_id}/messages", response_model=list[ChatMessageOut])
def messages(conversation_id: int, user: CurrentUser, db: DbSession, after_id: int = Query(default=0, ge=0), limit: int = Query(default=100, ge=1, le=200)):
    conv = chat_service.get_mine(db, user, conversation_id)
    return chat_service.messages(db, user, conv, after_id, limit)


@router.post("/conversations/{conversation_id}/read", response_model=Message)
def read(conversation_id: int, user: CurrentUser, db: DbSession):
    conv = chat_service.get_mine(db, user, conversation_id)
    chat_service.mark_read(db, user, conv)
    db.commit()
    return Message(message="Marked as read.")


@router.post("/messages", response_model=ChatMessageOut, status_code=201, dependencies=[Depends(rate_limit("chat_send", 60, 60))])
def send(data: ChatSend, user: CurrentUser, db: DbSession):
    out = chat_service.send(db, user, data.recipient_id, data.body)
    db.commit()
    return out
