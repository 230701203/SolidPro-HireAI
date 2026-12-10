from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models.assessment import APTITUDE_TOPICS, AssessmentStatus, Difficulty, QuestionSource, QuestionStatus, SectionKind

Topic = Literal["numerical", "logical", "analytical", "verbal", "data_interpretation", "pattern"]


def _clean_options(v: list[str] | None) -> list[str] | None:
    if v is None:
        return None
    return [str(o).strip() for o in v]


class OptionsMixin(BaseModel):
    @model_validator(mode="after")
    def _opts(self):
        opts = getattr(self, "options", None)
        ci = getattr(self, "correct_index", None)
        if opts is not None:
            if not 2 <= len(opts) <= 6:
                raise ValueError("Provide between 2 and 6 answer options")
            if any(not o for o in opts):
                raise ValueError("Answer options cannot be empty")
            if len({o.lower() for o in opts}) != len(opts):
                raise ValueError("Answer options must be different from each other")
            if ci is not None and not 0 <= ci < len(opts):
                raise ValueError("The correct answer must be one of the options")
        return self


# ---------------------------------------------------------------- question bank


class BankCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    category_id: int | None = None


class BankUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    category_id: int | None = None
    is_active: bool | None = None


class BankOut(BaseModel):
    id: int
    name: str
    description: str | None
    category_id: int | None
    category_name: str | None
    is_active: bool
    question_count: int
    active_question_count: int


class BankQuestionIn(OptionsMixin):
    topic: Topic
    text: str = Field(min_length=10, max_length=2000)
    options: list[str]
    correct_index: int = Field(ge=0)
    explanation: str | None = Field(default=None, max_length=2000)
    difficulty: Difficulty = Difficulty.MEDIUM
    marks: int = Field(default=1, ge=1, le=10)

    @field_validator("options", mode="before")
    @classmethod
    def _o(cls, v):
        return _clean_options(v)


class BankQuestionUpdate(OptionsMixin):
    topic: Topic | None = None
    text: str | None = Field(default=None, min_length=10, max_length=2000)
    options: list[str] | None = None
    correct_index: int | None = Field(default=None, ge=0)
    explanation: str | None = Field(default=None, max_length=2000)
    difficulty: Difficulty | None = None
    marks: int | None = Field(default=None, ge=1, le=10)
    is_active: bool | None = None

    @field_validator("options", mode="before")
    @classmethod
    def _o(cls, v):
        return _clean_options(v)


class BankQuestionOut(BaseModel):
    id: int
    bank_id: int
    topic: str
    text: str
    options: list[str]
    correct_index: int
    explanation: str | None
    difficulty: Difficulty
    marks: int
    is_active: bool
    source: str
    verified_by_name: str | None
    updated_at: datetime
    # only set for questions saved from an assessment
    skill: str | None = None
    bank_name: str | None = None
    assessment_id: int | None = None
    assessment_title: str | None = None
    candidate_name: str | None = None
    opening_title: str | None = None


class ActiveToggle(BaseModel):
    is_active: bool


class BankPick(BaseModel):
    """A reusable technical question offered for hand-picking when building an assessment."""
    id: int
    text: str
    options: list[str]
    topic: str
    skill: str | None
    difficulty: Difficulty
    bank_name: str
    relevant: bool  # matches the role's skills


class BankAvailability(BaseModel):
    """How many reusable technical questions in the bank fit an application's role."""
    matching_questions: int
    skills: list[str]


class ImportRowIssue(BaseModel):
    row: int
    message: str
    skipped: bool = False


class ImportResult(BaseModel):
    dry_run: bool
    total_rows: int
    valid: int
    imported: int
    duplicates: int
    failed: int
    issues: list[ImportRowIssue]


# ---------------------------------------------------------------- assessments


QuestionSourceMode = Literal["bank", "resume", "hybrid"]


class AssessmentConfig(BaseModel):
    question_source: QuestionSourceMode = "resume"  # bank = reuse bank questions, resume = generate from the resume and job, hybrid = some of each
    mcq_bank_count: int = Field(default=0, ge=0, le=40)  # hybrid only: how many of the MCQs to take from the bank
    # Hand-picked technical bank questions (bank and hybrid). Picked first; for hybrid the remaining MCQs are generated.
    # Empty keeps the old behaviour of choosing from the bank automatically.
    mcq_question_ids: list[int] = Field(default_factory=list, max_length=40)
    mcq_count: int = Field(default=10, ge=1, le=40)
    mcq_marks: int = Field(default=1, ge=1, le=10)
    aptitude_count: int = Field(default=6, ge=1, le=30)
    aptitude_marks: int = Field(default=1, ge=1, le=10)
    aptitude_topics: list[Topic] = Field(default_factory=lambda: list(APTITUDE_TOPICS), min_length=1)
    rs_count: int = Field(default=5, ge=1, le=15)
    rs_marks: int = Field(default=2, ge=1, le=10)
    rs_max_replays: int = Field(default=1, ge=0, le=3)
    rs_max_attempts: int = Field(default=1, ge=1, le=3)
    rs_record_seconds: int = Field(default=20, ge=5, le=60)
    writing_count: int = Field(default=1, ge=0, le=3)  # essay / email questions (0 = no Writing section)
    writing_marks: int = Field(default=10, ge=1, le=10)
    writing_min_words: int = Field(default=50, ge=10, le=300)
    writing_max_words: int = Field(default=100, ge=20, le=500)

    @model_validator(mode="after")
    def _source(self):
        if self.writing_max_words <= self.writing_min_words:
            raise ValueError("The most words allowed must be more than the fewest words.")
        ids = list(dict.fromkeys(self.mcq_question_ids))
        if self.question_source == "resume" and ids:
            raise ValueError("Questions can only be picked from the bank when the source is the bank or hybrid.")
        self.mcq_question_ids = ids
        if ids:
            if self.question_source == "bank":
                self.mcq_count = len(ids)  # a hand-picked assessment has exactly the questions that were picked
            else:
                self.mcq_bank_count = len(ids)  # hybrid: everything picked is used, the rest of mcq_count is generated
        if self.question_source == "hybrid" and not 1 <= self.mcq_bank_count < self.mcq_count:
            raise ValueError("For a hybrid assessment choose at least 1 question from the bank and fewer than the total number of technical questions.")
        return self


class GenerateRequest(BaseModel):
    application_id: int
    title: str | None = Field(default=None, max_length=200)
    difficulty: Difficulty = Difficulty.MEDIUM
    duration_minutes: int = Field(default=45, ge=10, le=240)
    config: AssessmentConfig = Field(default_factory=AssessmentConfig)


class AssessmentUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    difficulty: Difficulty | None = None
    duration_minutes: int | None = Field(default=None, ge=10, le=240)
    config: AssessmentConfig | None = None


class QuestionCreate(OptionsMixin):
    section: SectionKind
    text: str = Field(min_length=5, max_length=2000)
    options: list[str] | None = None
    correct_index: int | None = Field(default=None, ge=0)
    explanation: str | None = Field(default=None, max_length=2000)
    difficulty: Difficulty = Difficulty.MEDIUM
    topic: str | None = Field(default=None, max_length=100)
    skill: str | None = Field(default=None, max_length=100)
    marks: int = Field(default=1, ge=1, le=10)
    q_type: Literal["essay", "email"] | None = None  # Writing questions only

    @field_validator("options", mode="before")
    @classmethod
    def _o(cls, v):
        return _clean_options(v)

    @model_validator(mode="after")
    def _kind_rules(self):
        if self.section == SectionKind.WRITING:
            if self.options or self.correct_index is not None:
                raise ValueError("Writing questions have a topic only, no options")
            self.q_type = self.q_type or "essay"
        elif self.section == SectionKind.REPEAT_SENTENCE:
            if self.options or self.correct_index is not None:
                raise ValueError("Repeat the Sentence questions have a sentence only, no options")
        else:
            if self.options is None or self.correct_index is None:
                raise ValueError("Provide the answer options and mark the correct one")
        return self


class QuestionUpdate(OptionsMixin):
    text: str | None = Field(default=None, min_length=5, max_length=2000)
    options: list[str] | None = None
    correct_index: int | None = Field(default=None, ge=0)
    explanation: str | None = Field(default=None, max_length=2000)
    difficulty: Difficulty | None = None
    topic: str | None = Field(default=None, max_length=100)
    skill: str | None = Field(default=None, max_length=100)
    marks: int | None = Field(default=None, ge=1, le=10)
    q_type: Literal["essay", "email"] | None = None

    @field_validator("options", mode="before")
    @classmethod
    def _o(cls, v):
        return _clean_options(v)


class RejectRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=1000)


class ApproveRequest(BaseModel):
    note: str | None = Field(default=None, max_length=2000)


class QuestionOut(BaseModel):
    id: int
    section: SectionKind
    position: int
    status: QuestionStatus
    source: QuestionSource
    text: str
    options: list[str] | None
    correct_index: int | None
    explanation: str | None
    difficulty: Difficulty
    topic: str | None
    skill: str | None
    q_type: str | None
    marks: int
    edited: bool
    is_placeholder: bool
    reviewed_by_name: str | None
    reviewed_at: datetime | None
    reject_reason: str | None


class SectionOut(BaseModel):
    id: int
    kind: SectionKind
    title: str
    total_marks: int
    questions: list[QuestionOut]


class VersionOut(BaseModel):
    id: int
    version: int
    total_marks: int
    duration_minutes: int
    content_hash: str
    approved_by_name: str | None
    approved_at: datetime
    published_at: datetime | None
    published_by_name: str | None


class ApprovalOut(BaseModel):
    id: int
    version: int
    reviewer_name: str | None
    decision: str
    note: str | None
    question_ids: list[int]
    changes: dict
    created_at: datetime


class AIInfo(BaseModel):
    provider: str
    model: str
    is_mock: bool
    prompt_version: str


class AssessmentDetail(BaseModel):
    id: int
    application_id: int
    candidate_name: str
    opening_title: str
    title: str
    status: AssessmentStatus
    difficulty: Difficulty
    duration_minutes: int
    config: AssessmentConfig
    ai: AIInfo
    created_by_name: str | None
    created_at: datetime
    updated_at: datetime
    sections: list[SectionOut]
    total_marks: int
    counts: dict[str, int]
    blockers: list[str]
    has_unapproved_changes: bool
    latest_version: int | None
    published_version: int | None
    versions: list[VersionOut]
    approvals: list[ApprovalOut]
    generation_notes: list[str]
    can_edit: bool
    can_generate: bool
    notice: str


class AssessmentListItem(BaseModel):
    id: int
    application_id: int
    candidate_name: str
    opening_title: str
    title: str
    status: AssessmentStatus
    is_mock: bool
    total_marks: int
    question_count: int
    pending_count: int
    latest_version: int | None
    published_version: int | None
    created_at: datetime


class FromBankRequest(BaseModel):
    bank_question_id: int


class VersionDetail(BaseModel):
    version: int
    content_hash: str
    integrity_ok: bool
    total_marks: int
    duration_minutes: int
    approved_by_name: str | None
    approved_at: datetime
    published_at: datetime | None
    snapshot: dict
