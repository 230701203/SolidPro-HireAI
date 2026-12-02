"""Referrals: every admin/employee can share any open position by link or email."""

from datetime import date

from fastapi import APIRouter, BackgroundTasks, Query, Request, Response
from sqlalchemy import or_, select

from app.api.dependencies.auth import ApplicantUser, DbSession, StaffUser
from app.models import JobOpening, OpeningStatus
from app.schemas.common import make_page
from app.schemas.referral import (
    ClaimRequest,
    ClaimResult,
    ReferralCreate,
    ReferralCreated,
    ReferralPublic,
    ShareableOpening,
)
from app.services import referral_service

router = APIRouter(prefix="/referrals", tags=["Referrals"])


@router.get("/shareable-openings", response_model=list[ShareableOpening])
def shareable_openings(_: StaffUser, db: DbSession):
    """Every open position, regardless of assignment: any employee may share any open job."""
    rows = db.scalars(
        select(JobOpening)
        .where(JobOpening.status == OpeningStatus.PUBLISHED, or_(JobOpening.deadline.is_(None), JobOpening.deadline >= date.today()))
        .order_by(JobOpening.published_at.desc().nulls_last(), JobOpening.id.desc())
    ).all()
    return [
        ShareableOpening(
            id=o.id, title=o.title, category_name=o.category.name, location=o.location,
            employment_type=o.employment_type.value, work_mode=o.work_mode.value, deadline=o.deadline,
        )
        for o in rows
    ]


@router.post("", response_model=ReferralCreated, status_code=201)
def create_referral(data: ReferralCreate, background: BackgroundTasks, request: Request, user: StaffUser, db: DbSession):
    return referral_service.create(db, user, data, background, request)


@router.get("")
def list_referrals(
    user: StaffUser, db: DbSession, scope: str = Query(default="mine", pattern="^(mine|all)$"), status: str | None = Query(default=None, pattern="^(pending|registered|applied|expired|revoked)$"),
    search: str | None = Query(default=None, max_length=100), page: int = Query(default=1, ge=1), page_size: int = Query(default=15, ge=1, le=50),
):
    items, total = referral_service.list_items(db, user, scope=scope, status=status, search=search, page=page, page_size=page_size)
    return make_page(items, total, page, page_size)


@router.post("/{referral_id}/revoke", status_code=204)
def revoke_referral(referral_id: int, request: Request, user: StaffUser, db: DbSession):
    referral_service.revoke(db, user, referral_id, request)
    return Response(status_code=204)


@router.get("/public/{token}", response_model=ReferralPublic)
def public_referral(token: str, db: DbSession):
    """No sign-in needed: what a candidate sees when they open an invite link."""
    return referral_service.public_view(db, token)


@router.post("/claim", response_model=ClaimResult)
def claim_referral(data: ClaimRequest, request: Request, user: ApplicantUser, db: DbSession):
    return referral_service.claim(db, user, data.token, request)
