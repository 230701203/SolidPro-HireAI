"""Help Center: report a problem, give feedback or a suggestion; admins read and answer them."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select

from app.api.dependencies.auth import AdminUser, CurrentUser, DbSession
from app.core.errors import AppError
from app.core.rate_limit import rate_limit
from app.models import FeedbackEntry, User
from app.models.base import utcnow
from app.schemas.common import make_page
from app.schemas.help import TicketAdminOut, TicketCreate, TicketOut, TicketUpdate
from app.services import notification_service

router = APIRouter(prefix="/help", tags=["Help Center"])

KIND_LABEL = {"problem": "Problem report", "feedback": "Feedback", "suggestion": "Suggestion"}


@router.post("/tickets", response_model=TicketOut, status_code=201, dependencies=[Depends(rate_limit("help_ticket", 10, 3600))])
def send(payload: TicketCreate, user: CurrentUser, db: DbSession):
    row = FeedbackEntry(user_id=user.id, kind=payload.kind, subject=payload.subject, body=payload.body, page=payload.page)
    db.add(row)
    for admin in notification_service.active_admins(db):
        notification_service.notify(db, admin.id, "help_request", f"New {KIND_LABEL[payload.kind].lower()}", f"{user.full_name}: {payload.subject}", "/help?tab=inbox")
    db.commit()
    db.refresh(row)
    return row


@router.get("/tickets/mine", response_model=list[TicketOut])
def mine(user: CurrentUser, db: DbSession):
    """What this user has sent, newest first, with any reply."""
    q = select(FeedbackEntry).where(FeedbackEntry.user_id == user.id, FeedbackEntry.kind != "assessment").order_by(FeedbackEntry.id.desc()).limit(100)
    return list(db.scalars(q))


@router.get("/tickets")
def inbox(admin: AdminUser, db: DbSession, kind: str | None = None, status: str | None = None,
          page: int = Query(default=1, ge=1), page_size: int = Query(default=20, ge=1, le=100)):
    q = select(FeedbackEntry)
    if kind:
        q = q.where(FeedbackEntry.kind == kind)
    if status:
        q = q.where(FeedbackEntry.status == status)
    total = db.scalar(select(func.count()).select_from(q.subquery())) or 0
    rows = db.scalars(q.order_by(FeedbackEntry.id.desc()).limit(page_size).offset((page - 1) * page_size)).all()
    users = {u.id: u for u in db.scalars(select(User).where(User.id.in_({r.user_id for r in rows})))} if rows else {}
    items = [TicketAdminOut(**TicketOut.model_validate(r).model_dump(), user_name=users[r.user_id].full_name, user_email=users[r.user_id].email,
                            user_role=users[r.user_id].role.value, schedule_id=r.schedule_id) for r in rows]
    avg = db.scalar(select(func.avg(FeedbackEntry.rating)).where(FeedbackEntry.kind == "assessment"))
    rated = db.scalar(select(func.count()).select_from(FeedbackEntry).where(FeedbackEntry.kind == "assessment")) or 0
    page_out = make_page(items, total, page, page_size)
    page_out.update(assessment_rating_average=round(float(avg), 2) if avg is not None else None, assessment_rating_count=rated)
    return page_out


@router.patch("/tickets/{ticket_id}", response_model=TicketOut)
def update(ticket_id: int, payload: TicketUpdate, admin: AdminUser, db: DbSession):
    row = db.get(FeedbackEntry, ticket_id)
    if row is None:
        raise AppError(404, "not_found", "That request does not exist.")
    reply = (payload.reply or "").strip()
    if payload.status:
        row.status = payload.status
    if reply:
        row.admin_reply, row.replied_by, row.replied_at = reply, admin.id, utcnow()
        if row.status == "open" and not payload.status:
            row.status = "in_progress"
        notification_service.notify(db, row.user_id, "help_reply", "Reply from the Help Center", f"Re: {row.subject}", "/help")
    db.commit()
    db.refresh(row)
    return row
