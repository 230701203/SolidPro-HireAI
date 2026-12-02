"""One calendar feed for everything that has a date.

* Staff: test windows (schedule_tests), pending reschedule requests (schedule_tests), interviews, and the application
  deadlines of the job openings they can see. Employees only get items for openings they are assigned to.
* Applicants: their own test windows and interviews.

Every kind reuses the access rules of the screen that normally lists it, so the calendar never shows more than those screens do.
"""

from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import (
    AssessmentSchedule,
    CandidateProfile,
    Interview,
    InterviewStatus,
    JobApplication,
    JobOpening,
    OpeningStatus,
    RescheduleRequest,
    RescheduleStatus,
    Role,
    ScheduleStatus,
    User,
)
from app.schemas.calendar import CalendarEvent
from app.services import access
from app.services.scheduling_service import _rows_query

MAX_SPAN = timedelta(days=62)


def _check_range(start: datetime, end: datetime) -> None:
    if end <= start:
        raise AppError(422, "invalid_range", "The end of the range must be after its start.")
    if end - start > MAX_SPAN:
        raise AppError(422, "invalid_range", "Choose a range of at most 62 days.")


def _tests(db: Session, user: User, start: datetime, end: datetime) -> list[CalendarEvent]:
    out: list[CalendarEvent] = []
    if user.role == Role.APPLICANT:
        cp = db.scalar(select(CandidateProfile).where(CandidateProfile.user_id == user.id))
        if cp is None:
            return out
        rows = db.execute(
            select(AssessmentSchedule, JobOpening)
            .join(JobApplication, JobApplication.id == AssessmentSchedule.application_id)
            .join(JobOpening, JobOpening.id == JobApplication.opening_id)
            .where(AssessmentSchedule.candidate_id == cp.id, AssessmentSchedule.status != ScheduleStatus.CANCELLED,
                   AssessmentSchedule.window_start < end, AssessmentSchedule.window_end > start)
        ).all()
        for sch, opening in rows:
            out.append(CalendarEvent(id=f"test-{sch.id}", kind="test", title="Online test", subtitle=opening.title, start=sch.window_start,
                                     end=sch.window_end, status=sch.status.value, link=f"/my-tests/{sch.id}", detail=f"{sch.duration_minutes} minutes"))
        return out
    if not access.has_permission(db, user, "schedule_tests"):
        return out
    rows = db.execute(_rows_query(db, user).where(AssessmentSchedule.window_start < end, AssessmentSchedule.window_end > start)).all()
    for sch, _app, opening, cand_user, assessment in rows:
        out.append(CalendarEvent(id=f"test-{sch.id}", kind="test", title=f"Test: {cand_user.full_name}", subtitle=f"{opening.title} · {assessment.title}",
                                 start=sch.window_start, end=sch.window_end, status=sch.status.value, link=f"/schedules/{sch.id}",
                                 detail=f"{sch.duration_minutes} minutes"))
    # pending reschedule requests: the candidate's preferred new time
    req = db.execute(
        _rows_query(db, user).add_columns(RescheduleRequest)
        .join(RescheduleRequest, RescheduleRequest.schedule_id == AssessmentSchedule.id)
        .where(RescheduleRequest.status == RescheduleStatus.PENDING, RescheduleRequest.preferred_start >= start, RescheduleRequest.preferred_start < end)
    ).all()
    for sch, _app, opening, cand_user, _assessment, rr in req:
        out.append(CalendarEvent(id=f"reschedule-{rr.id}", kind="reschedule", title=f"Reschedule requested: {cand_user.full_name}", subtitle=opening.title,
                                 start=rr.preferred_start, end=rr.preferred_start + timedelta(minutes=sch.duration_minutes), status=rr.status.value,
                                 link=f"/schedules/{sch.id}", detail="Preferred time"))
    return out


def _interviews(db: Session, user: User, start: datetime, end: datetime) -> list[CalendarEvent]:
    q = (select(Interview, JobOpening, JobApplication)
         .join(JobApplication, JobApplication.id == Interview.application_id)
         .join(JobOpening, JobOpening.id == JobApplication.opening_id)
         .where(Interview.scheduled_start.is_not(None), Interview.scheduled_start < end, Interview.status != InterviewStatus.CANCELLED))
    if user.role == Role.APPLICANT:
        cp = db.scalar(select(CandidateProfile).where(CandidateProfile.user_id == user.id))
        if cp is None:
            return []
        q = q.where(JobApplication.candidate_id == cp.id)
    else:
        scope = access.staff_scope(db, user)
        if scope is not None:
            q = q.where(JobApplication.opening_id.in_(scope))
        if not access.has_permission(db, user, "manage_interviews"):
            q = q.where(Interview.interviewer_id == user.id)  # same rule as the interviews list
    out: list[CalendarEvent] = []
    for iv, opening, app in db.execute(q).all():
        iv_end = iv.scheduled_start + timedelta(minutes=iv.duration_minutes)
        if iv_end <= start:
            continue
        if user.role == Role.APPLICANT:
            title, link = f"{iv.interview_type.value.title()} interview", "/my-interviews"
            detail = iv.location if iv.mode.value == "onsite" else "Online"
        else:
            cand = db.get(User, db.get(CandidateProfile, app.candidate_id).user_id)
            title, link = f"Interview: {cand.full_name if cand else 'Candidate'}", f"/interviews/{iv.id}"
            detail = f"{iv.interview_type.value.title()}, {iv.mode.value}"
        out.append(CalendarEvent(id=f"interview-{iv.id}", kind="interview", title=title, subtitle=opening.title, start=iv.scheduled_start, end=iv_end,
                                 status=iv.status.value, link=link, detail=detail))
    return out


def _deadlines(db: Session, user: User, start: datetime, end: datetime) -> list[CalendarEvent]:
    if user.role == Role.APPLICANT:
        return []
    lo, hi = start.date() - timedelta(days=1), end.date() + timedelta(days=1)  # the browser trims to its own local days
    q = select(JobOpening).where(JobOpening.status == OpeningStatus.PUBLISHED, JobOpening.deadline.is_not(None), JobOpening.deadline >= lo, JobOpening.deadline <= hi)
    scope = access.staff_scope(db, user)
    if scope is not None:
        q = q.where(JobOpening.id.in_(scope))
    out: list[CalendarEvent] = []
    for o in db.scalars(q).all():
        d: date = o.deadline
        out.append(CalendarEvent(id=f"deadline-{o.id}", kind="deadline", title=f"Applications close: {o.title}", subtitle=o.location or None, start=d, end=d,
                                 all_day=True, status=o.status.value, link=f"/openings/{o.id}"))
    return out


def events(db: Session, user: User, start: datetime, end: datetime) -> list[CalendarEvent]:
    _check_range(start, end)
    if user.role not in (Role.ADMIN, Role.EMPLOYEE, Role.APPLICANT):
        return []
    items = [*_tests(db, user, start, end), *_interviews(db, user, start, end), *_deadlines(db, user, start, end)]

    def key(e: CalendarEvent) -> datetime:
        s = e.start
        return s if isinstance(s, datetime) else datetime(s.year, s.month, s.day, tzinfo=start.tzinfo)

    return sorted(items, key=key)
