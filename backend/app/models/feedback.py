from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, SmallInteger, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class FeedbackEntry(Base):
    """Something a user sent through the Help Center: a problem report, general feedback, a suggestion, or the
    one-tap rating an applicant leaves after finishing an assessment (kind "assessment", one per attempt)."""

    __tablename__ = "feedback_entries"
    __table_args__ = (Index("ix_feedback_entries_kind_status", "kind", "status", "created_at"),
                      Index("ix_feedback_entries_attempt", "attempt_id", unique=True))

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(20))  # problem | feedback | suggestion | assessment
    subject: Mapped[str] = mapped_column(String(150), default="")
    body: Mapped[str] = mapped_column(Text, default="")
    page: Mapped[str | None] = mapped_column(String(200), nullable=True)  # the screen it was sent from
    rating: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)  # 1 to 5
    status: Mapped[str] = mapped_column(String(20), default="open", server_default="open")  # open | in_progress | resolved
    attempt_id: Mapped[int | None] = mapped_column(ForeignKey("test_attempts.id", ondelete="SET NULL"), nullable=True)
    schedule_id: Mapped[int | None] = mapped_column(ForeignKey("assessment_schedules.id", ondelete="SET NULL"), nullable=True)
    admin_reply: Mapped[str | None] = mapped_column(Text, nullable=True)
    replied_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    replied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
