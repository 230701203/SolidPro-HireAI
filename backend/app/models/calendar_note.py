from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Index, Text, false, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class CalendarNote(Base):
    """A note a user wrote on a calendar day. Private to its author unless posted as public, which admins and employees can read."""

    __tablename__ = "calendar_notes"
    __table_args__ = (Index("ix_calendar_notes_user_date", "user_id", "note_date"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    note_date: Mapped[date] = mapped_column(Date)
    body: Mapped[str] = mapped_column(Text)
    is_public: Mapped[bool] = mapped_column(Boolean, server_default=false(), default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
