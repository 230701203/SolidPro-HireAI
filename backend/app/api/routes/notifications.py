import asyncio
import json

from fastapi import APIRouter, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select, update

from app.api.dependencies.auth import CurrentUser, DbSession
from app.core.errors import AppError
from app.database import SessionLocal
from app.models import Notification
from app.models.base import utcnow
from app.schemas.admin import NotificationOut
from app.schemas.common import Message, make_page

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("")
def list_notifications(
    user: CurrentUser,
    db: DbSession,
    unread_only: bool = False,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    stmt = select(Notification).where(Notification.user_id == user.id)
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(stmt.order_by(Notification.created_at.desc(), Notification.id.desc()).limit(page_size).offset((page - 1) * page_size)).all()
    return make_page([NotificationOut.model_validate(n) for n in rows], total, page, page_size)


def new_notifications(user_id: int, after_id: int) -> tuple[list[dict], int, int]:
    """Notifications for this user newer than `after_id`, the new high-water mark and the unread count.
    Uses its own short-lived session so a long-open stream never pins a database connection."""
    with SessionLocal() as db:
        rows = db.scalars(
            select(Notification).where(Notification.user_id == user_id, Notification.id > after_id).order_by(Notification.id).limit(20)
        ).all()
        unread = db.scalar(
            select(func.count()).select_from(Notification).where(Notification.user_id == user_id, Notification.is_read.is_(False))
        ) or 0
    items = [{"id": n.id, "type": n.type, "title": n.title, "message": n.message, "link": n.link} for n in rows]
    return items, (items[-1]["id"] if items else after_id), unread


def latest_notification_id(user_id: int) -> int:
    with SessionLocal() as db:
        return db.scalar(select(func.max(Notification.id)).where(Notification.user_id == user_id)) or 0


def latest_chat_id(user_id: int) -> int:
    """Highest chat message id in any of this user's conversations (a cheap "did anything arrive?" marker)."""
    from sqlalchemy import or_

    from app.models import ChatConversation, ChatMessage

    with SessionLocal() as db:
        return db.scalar(
            select(func.max(ChatMessage.id)).join(ChatConversation, ChatConversation.id == ChatMessage.conversation_id)
            .where(or_(ChatConversation.user_a_id == user_id, ChatConversation.user_b_id == user_id))
        ) or 0


STREAM_POLL_SECONDS = 3
STREAM_HEARTBEAT_SECONDS = 15


@router.get("/stream")
async def stream(request: Request, user: CurrentUser):
    """Server-sent events: pushes a `notification` event the moment a new notification exists for the signed-in
    user, so open pages can refresh themselves without a manual reload. Cookie-authenticated like every other call."""
    user_id = user.id

    async def events():
        last_id = await asyncio.to_thread(latest_notification_id, user_id)  # start from "now": no replay
        yield "retry: 5000\n\n"
        last_chat = await asyncio.to_thread(latest_chat_id, user_id)
        quiet = 0
        while not await request.is_disconnected():
            await asyncio.sleep(STREAM_POLL_SECONDS)
            chat_id = await asyncio.to_thread(latest_chat_id, user_id)
            if chat_id != last_chat:
                last_chat = chat_id
                quiet = 0
                yield f"event: chat\ndata: {json.dumps({'last_id': chat_id})}\n\n"
            items, last_id, unread = await asyncio.to_thread(new_notifications, user_id, last_id)
            if items:
                quiet = 0
                yield f"event: notification\ndata: {json.dumps({'items': items, 'unread': unread})}\n\n"
            else:
                quiet += STREAM_POLL_SECONDS
                if quiet >= STREAM_HEARTBEAT_SECONDS:
                    quiet = 0
                    yield ": keep-alive\n\n"

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"},
    )


@router.get("/unread-count")
def unread_count(user: CurrentUser, db: DbSession):
    n = db.scalar(
        select(func.count()).select_from(Notification).where(Notification.user_id == user.id, Notification.is_read.is_(False))
    )
    return {"count": n or 0}


@router.post("/read-all", response_model=Message)
def mark_all_read(user: CurrentUser, db: DbSession):
    db.execute(
        update(Notification)
        .where(Notification.user_id == user.id, Notification.is_read.is_(False))
        .values(is_read=True, read_at=utcnow())
    )
    db.commit()
    return Message(message="All notifications marked as read.")


@router.post("/{notification_id}/read", response_model=NotificationOut)
def mark_read(notification_id: int, user: CurrentUser, db: DbSession):
    n = db.get(Notification, notification_id)
    if n is None or n.user_id != user.id:  # other users' notifications look nonexistent
        raise AppError(404, "not_found", "Notification not found.")
    if not n.is_read:
        n.is_read = True
        n.read_at = utcnow()
        db.commit()
    return NotificationOut.model_validate(n)
