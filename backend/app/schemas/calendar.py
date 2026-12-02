from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel


class CalendarEvent(BaseModel):
    id: str  # unique per kind, e.g. "test-12"
    kind: Literal["test", "interview", "deadline", "reschedule"]
    title: str
    subtitle: str | None = None
    start: datetime | date  # a plain date when all_day
    end: datetime | date
    all_day: bool = False
    status: str | None = None
    link: str | None = None  # in-app route
    detail: str | None = None  # mode, location or similar one-liner
