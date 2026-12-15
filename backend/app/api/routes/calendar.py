from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Query, Response
from sqlalchemy import func, or_, select

from app.api.dependencies.auth import CurrentUser, DbSession
from app.core.errors import AppError
from app.models import CalendarNote, Role, User
from app.schemas.calendar import CalendarEvent, CalendarNoteCreate, CalendarNoteOut, CalendarNoteUpdate
from app.services import calendar_service

router = APIRouter(prefix="/calendar", tags=["Calendar"])


def _utc(d: datetime) -> datetime:
    return d.replace(tzinfo=timezone.utc) if d.tzinfo is None else d.astimezone(timezone.utc)


@router.get("", response_model=list[CalendarEvent])
def calendar_events(user: CurrentUser, db: DbSession, start: datetime = Query(...), end: datetime = Query(..., description="At most 62 days after start")):
    """Everything dated that the current user may see between start and end: test windows, interviews, reschedule requests, opening deadlines."""
    return calendar_service.events(db, user, _utc(start), _utc(end))


MAX_NOTES_PER_DAY = 30


def _is_staff(user: User) -> bool:
    return user.role in (Role.ADMIN, Role.EMPLOYEE)


def _out(db, note: CalendarNote, user: User) -> CalendarNoteOut:
    author = db.get(User, note.user_id)
    return CalendarNoteOut(id=note.id, note_date=note.note_date, body=note.body, created_at=note.created_at, is_public=note.is_public,
                           is_mine=note.user_id == user.id, author_name=author.full_name if author else None)


@router.get("/notes", response_model=list[CalendarNoteOut])
def list_notes(user: CurrentUser, db: DbSession, start: date = Query(...), end: date = Query(...)):
    """The user's own notes between two dates (inclusive, at most 62 days), plus, for admins and employees, notes others posted as public."""
    if end < start or end - start > timedelta(days=62):
        raise AppError(422, "invalid_range", "Ask for at most 62 days, with the end on or after the start.")
    visible = CalendarNote.user_id == user.id
    if _is_staff(user):
        visible = or_(visible, CalendarNote.is_public.is_(True))
    q = select(CalendarNote).where(visible, CalendarNote.note_date >= start, CalendarNote.note_date <= end)
    return [_out(db, n, user) for n in db.scalars(q.order_by(CalendarNote.note_date, CalendarNote.id))]


def _check_public(user: User, wanted: bool | None) -> None:
    if wanted and not _is_staff(user):
        raise AppError(403, "forbidden", "Only admins and employees can post a public note.")


@router.post("/notes", response_model=CalendarNoteOut, status_code=201)
def add_note(payload: CalendarNoteCreate, user: CurrentUser, db: DbSession):
    _check_public(user, payload.is_public)
    count = db.scalar(select(func.count()).select_from(CalendarNote).where(CalendarNote.user_id == user.id, CalendarNote.note_date == payload.note_date))
    if (count or 0) >= MAX_NOTES_PER_DAY:
        raise AppError(422, "too_many_notes", f"A day can hold at most {MAX_NOTES_PER_DAY} notes. Delete one first.")
    note = CalendarNote(user_id=user.id, note_date=payload.note_date, body=payload.body, is_public=payload.is_public)
    db.add(note)
    db.commit()
    db.refresh(note)
    return _out(db, note, user)


@router.patch("/notes/{note_id}", response_model=CalendarNoteOut)
def edit_note(note_id: int, payload: CalendarNoteUpdate, user: CurrentUser, db: DbSession):
    note = db.get(CalendarNote, note_id)
    if note is None or note.user_id != user.id:  # someone else's note looks exactly like a missing one
        raise AppError(404, "not_found", "That note does not exist.")
    _check_public(user, payload.is_public)
    note.body = payload.body
    if payload.is_public is not None:
        note.is_public = payload.is_public
    db.commit()
    db.refresh(note)
    return _out(db, note, user)


@router.delete("/notes/{note_id}", status_code=204)
def delete_note(note_id: int, user: CurrentUser, db: DbSession):
    note = db.get(CalendarNote, note_id)
    moderating = note is not None and note.is_public and user.role == Role.ADMIN  # an admin may remove any public note
    if note is None or (note.user_id != user.id and not moderating):  # someone else's private note looks exactly like a missing one
        raise AppError(404, "not_found", "That note does not exist.")
    db.delete(note)
    db.commit()
    return Response(status_code=204)
