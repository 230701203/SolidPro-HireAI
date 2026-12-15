from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class ApplicantWatcher(Base):
    """An admin or employee chosen to monitor one applicant. `notify` says whether they get that applicant's alerts.

    Once an applicant has any watcher, only watchers with notify=true are alerted about that applicant.
    """

    __tablename__ = "applicant_watchers"
    __table_args__ = (UniqueConstraint("candidate_id", "user_id", name="uq_applicant_watchers_candidate_user"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidate_profiles.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    notify: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    added_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
