from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

TicketKind = Literal["problem", "feedback", "suggestion"]
TicketStatus = Literal["open", "in_progress", "resolved"]


def _clean(v: str) -> str:
    return " ".join(v.split()) if "\n" not in v else v.strip()


class TicketCreate(BaseModel):
    kind: TicketKind
    subject: str = Field(min_length=3, max_length=150)
    body: str = Field(min_length=10, max_length=2000)
    page: str | None = Field(default=None, max_length=200)

    @field_validator("subject", "body")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Please write something.")
        return v


class TicketOut(BaseModel):
    model_config = {"from_attributes": True}

    id: int
    kind: str
    subject: str
    body: str
    page: str | None
    rating: int | None = None
    status: str
    admin_reply: str | None
    replied_at: datetime | None
    created_at: datetime


class TicketAdminOut(TicketOut):
    user_name: str
    user_email: str
    user_role: str
    schedule_id: int | None = None


class TicketUpdate(BaseModel):
    status: TicketStatus | None = None
    reply: str | None = Field(default=None, max_length=2000)


class AssessmentFeedbackIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=500)


class AssessmentFeedbackOut(BaseModel):
    rating: int
    comment: str | None
    created_at: datetime
