"""Referrals: staff share a job (or a general invite) by link or email.

Rules: the link expires 3 days after it was created (a new one must be created afterwards), a referral
is claimed by one person only, and the referrer is information for reviewers - it never changes scoring.
"""

from datetime import timedelta

from fastapi import BackgroundTasks, Request
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import generate_token, hash_token
from app.models import (
    AccountStatus,
    CandidateProfile,
    JobApplication,
    JobOpening,
    Referral,
    Role,
    User,
)
from app.models.base import utcnow
from app.schemas.referral import (
    ClaimResult,
    ReferralCreate,
    ReferralCreated,
    ReferralItem,
    ReferralPublic,
    ReferralPublicOpening,
)
from app.services import audit_service, email_service, notification_service
from app.services.opening_service import is_open

LINK_VALID_DAYS = 3
DAILY_EMAIL_LIMIT = 20
DAILY_LINK_LIMIT = 50


def link_for(raw: str) -> str:
    return f"{get_settings().frontend_url.rstrip('/')}/refer/{raw}"


def by_token(db: Session, raw: str) -> Referral | None:
    return db.scalar(select(Referral).where(Referral.token_hash == hash_token(raw)))


def _state(r: Referral) -> str:
    if r.revoked_at is not None:
        return "revoked"
    if r.referee_id is not None:
        return "claimed"
    if r.expires_at < utcnow():
        return "expired"
    return "valid"


def _sent_today(db: Session, referrer_id: int, *, email_only: bool) -> int:
    q = select(func.count()).select_from(Referral).where(
        Referral.referrer_id == referrer_id, Referral.created_at >= utcnow() - timedelta(days=1)
    )
    if email_only:
        q = q.where(Referral.channel == "email")
    return db.scalar(q) or 0


# ------------------------------------------------------------------ create


def create(db: Session, user: User, data: ReferralCreate, background: BackgroundTasks, request: Request) -> ReferralCreated:
    opening = None
    if data.opening_id is not None:
        opening = db.get(JobOpening, data.opening_id)
        if opening is None or not is_open(opening):
            raise AppError(409, "opening_not_open", "Only open positions can be shared. This one is closed or not published.")

    email = data.email
    if email:
        if email == user.email:
            raise AppError(422, "validation_error", "Please correct the highlighted fields.", fields={"email": "You cannot refer yourself"})
        existing = db.scalar(select(User).where(User.email == email))
        if existing is not None and existing.role != Role.APPLICANT:
            raise AppError(422, "validation_error", "Please correct the highlighted fields.", fields={"email": "This person is already on the team"})
        if existing is not None and opening is not None:
            cp = db.scalar(select(CandidateProfile).where(CandidateProfile.user_id == existing.id))
            if cp and db.scalar(select(JobApplication.id).where(JobApplication.candidate_id == cp.id, JobApplication.opening_id == opening.id)):
                raise AppError(409, "already_applied", "This person has already applied to this position.")
        same_position = Referral.opening_id == opening.id if opening else Referral.opening_id.is_(None)
        live = db.scalar(
            select(Referral).where(
                Referral.invitee_email == email, same_position, Referral.referee_id.is_(None),
                Referral.revoked_at.is_(None), Referral.expires_at > utcnow(),
            )
        )
        if live is not None:
            raise AppError(409, "referral_exists", "An active invite for this email and position already exists. Wait until it expires or revoke it from your referrals, then create a new one.")
        if _sent_today(db, user.id, email_only=True) >= DAILY_EMAIL_LIMIT:
            raise AppError(429, "referral_limit", f"You can send up to {DAILY_EMAIL_LIMIT} email invites per day.")
    if _sent_today(db, user.id, email_only=False) >= DAILY_LINK_LIMIT:
        raise AppError(429, "referral_limit", f"You can create up to {DAILY_LINK_LIMIT} invites per day.")

    raw, hashed = generate_token()
    ref = Referral(
        token_hash=hashed, referrer_id=user.id, opening_id=opening.id if opening else None, channel="email" if email else "link",
        invitee_name=data.name, invitee_email=email, note=data.note, expires_at=utcnow() + timedelta(days=LINK_VALID_DAYS),
    )
    db.add(ref)
    db.flush()
    link = link_for(raw)
    s = get_settings()
    if email:
        what = f"the “{opening.title}” position" if opening else f"a career at {s.app_name}"
        paragraphs = [
            f"Hello {data.name}," if data.name else "Hello,",
            f"{user.full_name} thinks you would be a good fit for {what} at SolidPro and invited you to apply.",
        ]
        if data.note:
            paragraphs.append(f"Message from {user.full_name}: “{data.note}”")
        paragraphs.append(f"This invitation link expires in {LINK_VALID_DAYS} days. If it has expired, please ask {user.full_name} for a new one.")
        email_service.queue_email(
            db, background, to_email=email, subject=f"{user.full_name} invited you to apply at SolidPro", template="referral_invite",
            title="You have been invited to apply", paragraphs=paragraphs, button=("View the position" if opening else "Get started", link),
        )
    audit_service.log_action(
        db, "referral.created", actor=user, entity_type="referral", entity_id=ref.id,
        details={"opening_id": ref.opening_id, "channel": ref.channel, "invitee_email": email}, request=request,
    )
    db.commit()
    return ReferralCreated(id=ref.id, link=link, expires_at=ref.expires_at, emailed=bool(email))


def revoke(db: Session, user: User, referral_id: int, request: Request) -> None:
    ref = db.get(Referral, referral_id)
    if ref is None or (ref.referrer_id != user.id and user.role != Role.ADMIN):
        raise AppError(404, "not_found", "Referral not found.")
    if ref.referee_id is not None:
        raise AppError(409, "referral_claimed", "Someone has already used this link, so it can no longer be revoked.")
    if ref.revoked_at is None:
        ref.revoked_at = utcnow()
        audit_service.log_action(db, "referral.revoked", actor=user, entity_type="referral", entity_id=ref.id, request=request)
        db.commit()


# ------------------------------------------------------------------ public landing and claiming


def public_view(db: Session, raw: str) -> ReferralPublic:
    ref = by_token(db, raw)
    if ref is None:
        return ReferralPublic(state="invalid")
    referrer = db.get(User, ref.referrer_id)
    opening = db.get(JobOpening, ref.opening_id) if ref.opening_id else None
    out = ReferralPublic(
        state=_state(ref), referrer_name=referrer.full_name if referrer else None, invitee_name=ref.invitee_name,
        note=ref.note, expires_at=ref.expires_at,
    )
    if opening is not None:
        out.opening_closed = not is_open(opening)
        out.opening = ReferralPublicOpening(
            id=opening.id, title=opening.title, category_name=opening.category.name, description=opening.description,
            location=opening.location, employment_type=opening.employment_type.value, work_mode=opening.work_mode.value, deadline=opening.deadline,
        )
    return out


def _referrer_active(db: Session, ref: Referral) -> bool:
    referrer = db.get(User, ref.referrer_id)
    return referrer is not None and referrer.status == AccountStatus.ACTIVE and referrer.role in (Role.ADMIN, Role.EMPLOYEE)


def claim(db: Session, user: User, raw: str, request: Request | None = None, *, commit: bool = True) -> ClaimResult:
    """Attach `user` (an applicant) to the referral. Expiry only gates claiming, not later applying."""
    ref = by_token(db, raw)
    if ref is None or ref.revoked_at is not None:
        raise AppError(404, "referral_invalid", "This invite link is not valid.")
    if ref.referee_id == user.id:
        return ClaimResult(opening_id=ref.opening_id)
    if ref.referee_id is not None:
        raise AppError(409, "referral_claimed", "This invite link has already been used.")
    if ref.expires_at < utcnow():
        raise AppError(410, "referral_expired", "This invite link has expired. Ask the person who invited you for a new one.")
    if ref.referrer_id == user.id or not _referrer_active(db, ref):
        raise AppError(409, "referral_invalid", "This invite link cannot be used.")
    if user.role != Role.APPLICANT:
        raise AppError(403, "forbidden", "Only candidate accounts can use a referral link.")
    if ref.opening_id is not None:
        cp = db.scalar(select(CandidateProfile).where(CandidateProfile.user_id == user.id))
        if cp and db.scalar(select(JobApplication.id).where(JobApplication.candidate_id == cp.id, JobApplication.opening_id == ref.opening_id)):
            raise AppError(409, "already_applied", "You have already applied to this position, so the referral cannot be added.")
    ref.referee_id = user.id
    ref.claimed_at = utcnow()
    notification_service.notify(
        db, ref.referrer_id, "referral_registered", "Your referral joined",
        f"{user.full_name} used your invite link.", "/referrals",
    )
    audit_service.log_action(db, "referral.claimed", actor=user, entity_type="referral", entity_id=ref.id, details={"referrer_id": ref.referrer_id}, request=request)
    if commit:
        db.commit()
    return ClaimResult(opening_id=ref.opening_id)


def attach_to_application(db: Session, user: User, app: JobApplication) -> None:
    """On apply: link the user's claimed referral (prefer one for this very opening) to the application."""
    refs = db.scalars(
        select(Referral).where(
            Referral.referee_id == user.id, Referral.application_id.is_(None), Referral.revoked_at.is_(None),
            or_(Referral.opening_id == app.opening_id, Referral.opening_id.is_(None)),
        ).order_by(Referral.opening_id.is_(None), Referral.claimed_at)
    ).all()
    if not refs:
        return
    ref = refs[0]
    ref.application_id = app.id
    notification_service.notify(
        db, ref.referrer_id, "referral_applied", "Your referral applied",
        f"{user.full_name} applied for “{app.opening.title}”.", "/referrals",
    )


def notify_status(db: Session, app: JobApplication, status_label: str) -> None:
    ref = db.scalar(select(Referral).where(Referral.application_id == app.id))
    if ref is None:
        return
    notification_service.notify(
        db, ref.referrer_id, "referral_status", "Referral update",
        f"The application you referred for “{app.opening.title}” is now {status_label}.", "/referrals",
    )


def referrer_for(db: Session, application_id: int) -> tuple[str, str] | None:
    row = db.execute(
        select(User.full_name, User.role).join(Referral, Referral.referrer_id == User.id).where(Referral.application_id == application_id)
    ).first()
    return (row[0], row[1].value) if row else None


def referrers_map(db: Session, application_ids: list[int]) -> dict[int, str]:
    if not application_ids:
        return {}
    rows = db.execute(
        select(Referral.application_id, User.full_name).join(User, User.id == Referral.referrer_id).where(Referral.application_id.in_(application_ids))
    ).all()
    return {a: n for a, n in rows}


# ------------------------------------------------------------------ listing


def list_items(db: Session, user: User, *, scope: str, status: str | None, search: str | None, page: int, page_size: int) -> tuple[list[ReferralItem], int]:
    referrer = User.__table__.alias("referrer")
    referee = User.__table__.alias("referee")
    q = (
        select(Referral, referrer.c.full_name, referee.c.full_name, JobOpening.title)
        .join(referrer, referrer.c.id == Referral.referrer_id)
        .outerjoin(referee, referee.c.id == Referral.referee_id)
        .outerjoin(JobOpening, JobOpening.id == Referral.opening_id)
    )
    if scope != "all" or user.role != Role.ADMIN:
        q = q.where(Referral.referrer_id == user.id)
    now = utcnow()
    if status == "revoked":
        q = q.where(Referral.revoked_at.is_not(None))
    elif status == "applied":
        q = q.where(Referral.revoked_at.is_(None), Referral.application_id.is_not(None))
    elif status == "registered":
        q = q.where(Referral.revoked_at.is_(None), Referral.referee_id.is_not(None), Referral.application_id.is_(None))
    elif status == "expired":
        q = q.where(Referral.revoked_at.is_(None), Referral.referee_id.is_(None), Referral.expires_at < now)
    elif status == "pending":
        q = q.where(Referral.revoked_at.is_(None), Referral.referee_id.is_(None), Referral.expires_at >= now)
    if search:
        like = f"%{search.strip()}%"
        q = q.where(or_(Referral.invitee_email.ilike(like), Referral.invitee_name.ilike(like), referee.c.full_name.ilike(like), JobOpening.title.ilike(like), referrer.c.full_name.ilike(like)))
    total = db.scalar(select(func.count()).select_from(q.subquery())) or 0
    rows = db.execute(q.order_by(Referral.created_at.desc(), Referral.id.desc()).limit(page_size).offset((page - 1) * page_size)).all()
    items = []
    for r, referrer_name, referee_name, title in rows:
        app = db.get(JobApplication, r.application_id) if r.application_id else None
        if r.revoked_at is not None:
            st = "revoked"
        elif app is not None:
            st = "applied"
        elif r.referee_id is not None:
            st = "registered"
        elif r.expires_at < now:
            st = "expired"
        else:
            st = "pending"
        items.append(ReferralItem(
            id=r.id, channel=r.channel, opening_id=r.opening_id, opening_title=title, referrer_name=referrer_name,
            invitee_name=r.invitee_name, invitee_email=r.invitee_email, referee_name=referee_name, status=st,
            application_id=r.application_id, application_status=app.status.value if app else None, note=r.note,
            expires_at=r.expires_at, created_at=r.created_at,
        ))
    return items, total
