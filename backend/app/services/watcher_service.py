"""Who monitors an applicant, and who gets told about them.

An applicant with no watchers keeps the normal routing (assigned reviewers, the person who scheduled the test, admins).
As soon as an admin picks watchers, only those marked "notify" are alerted about that applicant; everyone else is not.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AccountStatus, ApplicantWatcher, Role, User


def _active_staff(db: Session, ids: list[int]) -> list[int]:
    if not ids:
        return []
    return list(db.scalars(select(User.id).where(User.id.in_(ids), User.status == AccountStatus.ACTIVE, User.role.in_([Role.ADMIN, Role.EMPLOYEE]))).all())


def recipients(db: Session, candidate_id: int | None, default_ids: list[int]) -> list[int]:
    """User ids to alert about this applicant: the chosen watchers if any were set, otherwise `default_ids`."""
    if candidate_id is None:
        return list(dict.fromkeys(default_ids))
    rows = db.execute(select(ApplicantWatcher.user_id, ApplicantWatcher.notify).where(ApplicantWatcher.candidate_id == candidate_id)).all()
    if not rows:
        return list(dict.fromkeys(default_ids))
    return _active_staff(db, [uid for uid, notify in rows if notify])
