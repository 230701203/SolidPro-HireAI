from datetime import datetime, timezone

from fastapi import APIRouter, Query

from app.api.dependencies.auth import CurrentUser, DbSession
from app.schemas.calendar import CalendarEvent
from app.services import calendar_service

router = APIRouter(prefix="/calendar", tags=["Calendar"])


def _utc(d: datetime) -> datetime:
    return d.replace(tzinfo=timezone.utc) if d.tzinfo is None else d.astimezone(timezone.utc)


@router.get("", response_model=list[CalendarEvent])
def calendar_events(user: CurrentUser, db: DbSession, start: datetime = Query(...), end: datetime = Query(..., description="At most 62 days after start")):
    """Everything dated that the current user may see between start and end: test windows, interviews, reschedule requests, opening deadlines."""
    return calendar_service.events(db, user, _utc(start), _utc(end))
