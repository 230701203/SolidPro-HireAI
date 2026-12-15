from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator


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


class CalendarNoteUpdate(BaseModel):
    body: str = Field(max_length=1000)
    is_public: bool | None = None  # omit to leave as it is

    @field_validator("body")
    @classmethod
    def _not_blank(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Write something first.")
        return v


class CalendarNoteCreate(BaseModel):
    note_date: date
    body: str = Field(max_length=1000)
    is_public: bool = False  # admins and employees only: shown to every admin and employee

    @field_validator("body")
    @classmethod
    def _not_blank(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Write something first.")
        return v


class CalendarNoteOut(BaseModel):
    model_config = {"from_attributes": True}

    id: int
    note_date: date
    body: str
    is_public: bool = False
    is_mine: bool = True
    author_name: str | None = None
    created_at: datetime
