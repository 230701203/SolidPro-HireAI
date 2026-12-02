from datetime import date, datetime

from pydantic import BaseModel, EmailStr, Field, field_validator


class ReferralCreate(BaseModel):
    opening_id: int | None = None  # None = a general "join us" invite
    email: EmailStr | None = None  # given -> the invite is also sent by email; omitted -> just a link to share
    name: str | None = Field(default=None, max_length=120)
    note: str | None = Field(default=None, max_length=500)

    @field_validator("email")
    @classmethod
    def _lower(cls, v: str | None) -> str | None:
        return v.strip().lower() if v else v

    @field_validator("name", "note")
    @classmethod
    def _blank_is_none(cls, v: str | None) -> str | None:
        v = (v or "").strip()
        return v or None


class ReferralCreated(BaseModel):
    id: int
    link: str
    expires_at: datetime
    emailed: bool


class ReferralItem(BaseModel):
    id: int
    channel: str
    opening_id: int | None
    opening_title: str | None
    referrer_name: str
    invitee_name: str | None
    invitee_email: str | None
    referee_name: str | None
    status: str  # pending | registered | applied | expired | revoked
    application_id: int | None
    application_status: str | None
    note: str | None
    expires_at: datetime
    created_at: datetime


class ShareableOpening(BaseModel):
    id: int
    title: str
    category_name: str
    location: str | None
    employment_type: str
    work_mode: str
    deadline: date | None


class ReferralPublicOpening(BaseModel):
    id: int
    title: str
    category_name: str
    description: str
    location: str | None
    employment_type: str
    work_mode: str
    deadline: date | None


class ReferralPublic(BaseModel):
    state: str  # valid | expired | claimed | revoked | invalid
    referrer_name: str | None = None
    invitee_name: str | None = None
    note: str | None = None
    expires_at: datetime | None = None
    opening: ReferralPublicOpening | None = None
    opening_closed: bool = False


class ClaimRequest(BaseModel):
    token: str = Field(min_length=10, max_length=200)


class ClaimResult(BaseModel):
    opening_id: int | None
