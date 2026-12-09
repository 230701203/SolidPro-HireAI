from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.api.dependencies.auth import ApplicantUser, DbSession
from app.core.rate_limit import rate_limit
from app.services import mock_test_service

router = APIRouter(prefix="/mock-test", tags=["Mock test"])


class MockQuestion(BaseModel):
    id: str
    section: str
    text: str
    options: list[str]


class MockTest(BaseModel):
    questions: list[MockQuestion]
    sentences: list[str]
    record_seconds: int


class MockAnswers(BaseModel):
    answers: dict[str, int | None] = Field(default_factory=dict)


class SectionScore(BaseModel):
    score: int
    total: int


class MockScore(BaseModel):
    score: int
    total: int
    sections: dict[str, SectionScore]


@router.get("", response_model=MockTest, dependencies=[Depends(rate_limit("mock_test", 30, 600))])
def get_mock_test(_: ApplicantUser, db: DbSession):
    """A fresh random practice set (no answer keys). Nothing is stored."""
    return mock_test_service.build(db)


@router.post("/score", response_model=MockScore, dependencies=[Depends(rate_limit("mock_score", 30, 600))])
def score_mock_test(payload: MockAnswers, _: ApplicantUser, db: DbSession):
    """Marks the practice answers and returns the score only. Nothing is stored and no application is touched."""
    return mock_test_service.score(db, payload.answers)
