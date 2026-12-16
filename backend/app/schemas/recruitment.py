import re
from datetime import date, datetime
from urllib.parse import urlparse

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models import (
    ApplicationStatus,
    EmploymentType,
    ExperienceKind,
    OpeningStatus,
    SkillKind,
    WorkMode,
)

_URL_RE = re.compile(r"^https?://[^\s]+$", re.IGNORECASE)
_GRADE_RE = re.compile(r"^(\d{1,3}(?:\.\d{1,2})?)\s*(?:%|cgpa|gpa|/\s*(?:4|5|10|100))?$", re.IGNORECASE)
_CITY_RE = re.compile(r"^[^\W\d_][\w .'\-]*$", re.UNICODE)
_HOSTS = {"linkedin_url": ("linkedin.com", "LinkedIn"), "github_url": ("github.com", "GitHub")}


def _clean_list(values: list[str]) -> list[str]:
    seen: dict[str, str] = {}
    for v in values:
        v = v.strip()
        if v:
            if len(v) > 100:
                raise ValueError("Each skill must be at most 100 characters")
            seen.setdefault(v.lower(), v)
    if len(seen) > 60:
        raise ValueError("Too many skills (max 60)")
    return list(seen.values())


# ------------------------------------------------------------------ categories


class CategoryIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=1000)
    is_internship: bool = False

    @field_validator("name")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 2:
            raise ValueError("Name is too short")
        return v


class CategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=1000)
    is_internship: bool | None = None
    is_active: bool | None = None


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    description: str | None
    is_internship: bool
    is_active: bool
    openings_count: int = 0


# ------------------------------------------------------------------ openings


class OpeningBase(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    category_id: int
    description: str = Field(min_length=10, max_length=20000)
    responsibilities: str | None = Field(default=None, max_length=20000)
    required_skills: list[str] = []
    preferred_skills: list[str] = []
    required_qualifications: str | None = Field(default=None, max_length=5000)
    preferred_qualifications: str | None = Field(default=None, max_length=5000)
    required_experience: str | None = Field(default=None, max_length=100)
    employment_type: EmploymentType
    work_mode: WorkMode
    location: str | None = Field(default=None, max_length=150)
    vacancies: int = Field(default=1, ge=1, le=1000)
    deadline: date | None = None
    intern_college: str | None = Field(default=None, max_length=200)
    intern_degree: str | None = Field(default=None, max_length=100)
    intern_department: str | None = Field(default=None, max_length=100)
    intern_graduation_year: int | None = Field(default=None, ge=1990, le=2100)
    intern_duration: str | None = Field(default=None, max_length=100)
    intern_availability: str | None = Field(default=None, max_length=150)
    intern_stipend: str | None = Field(default=None, max_length=100)

    @field_validator("required_skills", "preferred_skills")
    @classmethod
    def _skills(cls, v: list[str]) -> list[str]:
        return _clean_list(v)

    @field_validator("title")
    @classmethod
    def _title(cls, v: str) -> str:
        return " ".join(v.split())


class OpeningCreate(OpeningBase):
    assigned_employee_ids: list[int] = []


class OpeningUpdate(BaseModel):
    """Partial update: only the fields sent are changed."""

    title: str | None = Field(default=None, min_length=3, max_length=200)
    category_id: int | None = None
    description: str | None = Field(default=None, min_length=10, max_length=20000)
    responsibilities: str | None = Field(default=None, max_length=20000)
    required_skills: list[str] | None = None
    preferred_skills: list[str] | None = None
    required_qualifications: str | None = Field(default=None, max_length=5000)
    preferred_qualifications: str | None = Field(default=None, max_length=5000)
    required_experience: str | None = Field(default=None, max_length=100)
    employment_type: EmploymentType | None = None
    work_mode: WorkMode | None = None
    location: str | None = Field(default=None, max_length=150)
    vacancies: int | None = Field(default=None, ge=1, le=1000)
    deadline: date | None = None
    intern_college: str | None = Field(default=None, max_length=200)
    intern_degree: str | None = Field(default=None, max_length=100)
    intern_department: str | None = Field(default=None, max_length=100)
    intern_graduation_year: int | None = Field(default=None, ge=1990, le=2100)
    intern_duration: str | None = Field(default=None, max_length=100)
    intern_availability: str | None = Field(default=None, max_length=150)
    intern_stipend: str | None = Field(default=None, max_length=100)
    assigned_employee_ids: list[int] | None = None

    @field_validator("required_skills", "preferred_skills")
    @classmethod
    def _skills(cls, v: list[str] | None) -> list[str] | None:
        return None if v is None else _clean_list(v)


class AssigneeOut(BaseModel):
    id: int
    full_name: str
    email: str


class OpeningListItem(BaseModel):
    id: int
    title: str
    category_id: int
    category_name: str
    status: OpeningStatus
    employment_type: EmploymentType
    work_mode: WorkMode
    location: str | None
    vacancies: int
    deadline: date | None
    is_open: bool
    applications_count: int
    pending_count: int
    assignees: list[AssigneeOut]
    created_at: datetime


class OpeningOut(OpeningBase):
    id: int
    status: OpeningStatus
    category_name: str
    category_is_internship: bool
    is_open: bool
    published_at: datetime | None
    closed_at: datetime | None
    created_at: datetime
    created_by_name: str | None
    applications_count: int
    assignees: list[AssigneeOut]


class PublicJobOut(BaseModel):
    """What an applicant may see. No assignees, no internal fields."""

    id: int
    title: str
    category_name: str
    description: str
    responsibilities: str | None
    required_skills: list[str]
    preferred_skills: list[str]
    required_qualifications: str | None
    preferred_qualifications: str | None
    required_experience: str | None
    employment_type: EmploymentType
    work_mode: WorkMode
    location: str | None
    vacancies: int
    deadline: date | None
    published_at: datetime | None
    is_internship: bool
    intern_college: str | None
    intern_degree: str | None
    intern_department: str | None
    intern_graduation_year: int | None
    intern_duration: str | None
    intern_availability: str | None
    intern_stipend: str | None
    applied: bool = False
    application_id: int | None = None


# ------------------------------------------------------------------ candidate profile


class EducationIn(BaseModel):
    degree: str = Field(min_length=2, max_length=150)
    institution: str = Field(min_length=2, max_length=200)
    department: str | None = Field(default=None, max_length=150)
    graduation_year: int = Field(ge=1970)  # the form always asks for it; an entry without one is unusable for screening
    grade: str | None = Field(default=None, max_length=50)

    @field_validator("graduation_year")
    @classmethod
    def _year(cls, v: int) -> int:
        if v > date.today().year + 6:
            raise ValueError(f"Enter a year between 1970 and {date.today().year + 6}")
        return v

    @field_validator("grade")
    @classmethod
    def _grade(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        v = v.strip()
        m = _GRADE_RE.match(v)
        if not m or float(m.group(1)) > 100:
            raise ValueError("Enter a grade such as 8.5 CGPA, 8.5/10 or 72%")
        return v


class RegistrationEducation(BaseModel):
    """Education a candidate must give when registering: the degree, the 10th and the 12th (or a diploma).
    Each entry reuses the profile's education rules; here the department/board and the grade are mandatory too."""

    degree: EducationIn
    tenth: EducationIn
    twelfth: EducationIn
    twelfth_kind: Literal["12th", "Diploma"]

    @model_validator(mode="after")
    def _all_filled(self) -> "RegistrationEducation":
        errors: list[tuple[str, str]] = []
        for key, label in (("degree", "degree"), ("tenth", "10th"), ("twelfth", self.twelfth_kind)):
            e: EducationIn = getattr(self, key)
            if not (e.department and e.department.strip()):
                errors.append((key, "Enter the branch" if key == "degree" or (key == "twelfth" and self.twelfth_kind == "Diploma") else "Enter the board"))
            if not e.grade:
                errors.append((key, f"Enter your {label} grade or percentage"))
        if errors:
            raise ValueError("; ".join(f"{k}: {m}" for k, m in errors))
        return self

    def entries(self) -> list[EducationIn]:
        """The three entries as profile education rows, with canonical degree names for 10th and 12th/Diploma."""
        return [
            self.degree,
            self.twelfth.model_copy(update={"degree": self.twelfth_kind}),
            self.tenth.model_copy(update={"degree": "10th"}),
        ]


class EducationOut(EducationIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class ExperienceIn(BaseModel):
    kind: ExperienceKind
    organization: str | None = Field(default=None, max_length=200)
    title: str = Field(min_length=2, max_length=200)
    start_date: date | None = None
    end_date: date | None = None
    description: str | None = Field(default=None, max_length=3000)

    @field_validator("end_date")
    @classmethod
    def _order(cls, v: date | None, info) -> date | None:
        start = info.data.get("start_date")
        if v and start and v < start:
            raise ValueError("End date cannot be before the start date")
        return v


class ExperienceOut(ExperienceIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class SkillIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    kind: SkillKind


class SkillOut(SkillIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class ProfileIn(BaseModel):
    mobile: str | None = None  # asked for after sign-up; blank leaves the saved number unchanged
    date_of_birth: date | None = None
    address: str | None = Field(default=None, max_length=500)
    city: str | None = Field(default=None, max_length=100)
    state: str | None = Field(default=None, max_length=100)
    country: str | None = Field(default=None, max_length=100)
    linkedin_url: str | None = Field(default=None, max_length=300)
    portfolio_url: str | None = Field(default=None, max_length=300)
    github_url: str | None = Field(default=None, max_length=300)
    highest_qualification: str | None = Field(default=None, max_length=150)
    total_experience_years: float | None = Field(default=None, ge=0, le=60)
    father_name: str | None = Field(default=None, max_length=100)
    father_occupation: str | None = Field(default=None, max_length=100)
    mother_name: str | None = Field(default=None, max_length=100)
    mother_occupation: str | None = Field(default=None, max_length=100)
    family_income: int | None = Field(default=None, ge=0, le=10_000_000_000)  # annual, in rupees
    education: list[EducationIn] = Field(default=[], max_length=20)
    experience: list[ExperienceIn] = Field(default=[], max_length=40)
    skills: list[SkillIn] = Field(default=[], max_length=120)

    @field_validator("mobile")
    @classmethod
    def _mobile_ok(cls, v: str | None) -> str | None:
        from app.schemas.auth import _clean_mobile

        return _clean_mobile(v)

    @field_validator("linkedin_url", "portfolio_url", "github_url")
    @classmethod
    def _url(cls, v: str | None, info) -> str | None:
        if v is None or not v.strip():
            return None
        v = v.strip()
        if not _URL_RE.match(v):
            raise ValueError("Enter a full URL starting with http:// or https://")
        host = urlparse(v).hostname or ""
        if "." not in host:
            raise ValueError("Enter a valid web address")
        want = _HOSTS.get(info.field_name)
        if want and not (host == want[0] or host.endswith("." + want[0])):
            raise ValueError(f"Enter your {want[1]} link (it should be on {want[0]})")
        return v

    @field_validator("address")
    @classmethod
    def _address(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        v = re.sub(r"\s+", " ", v.strip())
        if len(v) < 5:
            raise ValueError("Enter your full address (at least 5 characters)")
        return v

    @field_validator("father_name", "mother_name")
    @classmethod
    def _parent_name(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        v = re.sub(r"\s+", " ", v.strip())
        if len(v) < 2 or not _CITY_RE.match(v):
            raise ValueError("Use letters, spaces and . ' - only")
        return v

    @field_validator("father_occupation", "mother_occupation")
    @classmethod
    def _occupation(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        v = re.sub(r"\s+", " ", v.strip())
        if len(v) < 2:
            raise ValueError("Enter at least 2 characters")
        return v

    @field_validator("city", "state", "country")
    @classmethod
    def _place(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        v = re.sub(r"\s+", " ", v.strip())
        if len(v) < 2 or not _CITY_RE.match(v):
            raise ValueError("Use letters, spaces and . ' - only")
        return v

    @field_validator("date_of_birth")
    @classmethod
    def _dob(cls, v: date | None) -> date | None:
        if v and (v.year < 1930 or v > date.today().replace(year=date.today().year - 16)):
            raise ValueError("Enter a valid date of birth (you must be at least 16)")
        return v


class ResumeOut(BaseModel):
    id: int
    version: int
    original_filename: str
    content_type: str
    size_bytes: int
    created_at: datetime
    is_current: bool = False


class ProfileOut(BaseModel):
    candidate_id: int
    user_id: int
    full_name: str
    email: str
    mobile: str | None
    date_of_birth: date | None
    address: str | None
    city: str | None
    state: str | None
    country: str | None
    linkedin_url: str | None
    portfolio_url: str | None
    github_url: str | None
    highest_qualification: str | None
    total_experience_years: float | None
    father_name: str | None = None
    father_occupation: str | None = None
    mother_name: str | None = None
    mother_occupation: str | None = None
    family_income: int | None = None
    education: list[EducationOut]
    experience: list[ExperienceOut]
    skills: list[SkillOut]
    resumes: list[ResumeOut]
    completion: int
    missing: list[str]


class ApplicantListItem(BaseModel):
    candidate_id: int
    user_id: int
    full_name: str
    email: str
    mobile: str | None
    city: str | None
    highest_qualification: str | None
    applications_count: int
    created_at: datetime


# ------------------------------------------------------------------ applications


class ApplyRequest(BaseModel):
    opening_id: int
    resume_id: int | None = None
    cover_note: str | None = Field(default=None, max_length=3000)


class ReasonRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=2000)


class MessageRequest(BaseModel):
    message: str = Field(min_length=3, max_length=2000)


class OptionalNoteRequest(BaseModel):
    note: str | None = Field(default=None, max_length=2000)


class RespondRequest(BaseModel):
    message: str = Field(min_length=3, max_length=2000)
    resume_id: int | None = None


class HistoryOut(BaseModel):
    id: int
    from_status: ApplicationStatus | None
    to_status: ApplicationStatus
    comment: str | None
    actor_name: str | None
    actor_role: str | None
    visible_to_applicant: bool
    created_at: datetime


class ApplicationListItem(BaseModel):
    id: int
    status: ApplicationStatus
    opening_id: int
    opening_title: str
    category_name: str
    candidate_id: int
    candidate_name: str
    candidate_email: str
    submitted_at: datetime
    updated_at: datetime
    referred_by: str | None = None  # staff only: name of the employee/admin who referred this candidate (information only)


class ApplicationDetail(ApplicationListItem):
    cover_note: str | None
    resume: ResumeOut
    decision_reason: str | None
    decided_at: datetime | None
    decided_by_name: str | None
    history: list[HistoryOut]
    can_review: bool = False
    # Staff only (None for the applicant): required skills versus what the profile lists is Phase 3 (AI)
    candidate: ProfileOut | None = None
