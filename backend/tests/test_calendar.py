"""The calendar feed: one list of everything dated, filtered by who is asking."""

from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select

from app.database import SessionLocal
from app.models import AssessmentSchedule, Interview, InterviewMode, InterviewStatus, RescheduleRequest
from tests.conftest import applicant_client, recruiter, user_id
from tests.test_assessments import approved_app
from tests.test_scheduling import iso, make_schedule, publish, seed_bank  # noqa: F401  (autouse fixture)


def feed(c, start_h=-48, end_h=24 * 20, **kw):
    r = c.get("/api/calendar", params={"start": iso(start_h), "end": iso(end_h)})
    assert r.status_code == 200, r.text
    return r.json()


def kinds(events):
    return sorted(e["kind"] for e in events)


def add_interview(app_id, hours, **kw):
    with SessionLocal() as db:
        iv = Interview(application_id=app_id, scheduled_start=datetime.now(UTC) + timedelta(hours=hours), duration_minutes=45, mode=InterviewMode.ONLINE,
                       status=InterviewStatus.SCHEDULED, **kw)
        db.add(iv)
        db.commit()
        return iv.id


def add_reschedule(schedule_id, hours):
    with SessionLocal() as db:
        db.add(RescheduleRequest(schedule_id=schedule_id, reason="Clash", preferred_start=datetime.now(UTC) + timedelta(hours=hours)))
        db.commit()


def setup(admin):
    o, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a, start=24, end=30)
    return o, ap, a, s


def test_admin_sees_tests_interviews_reschedules_and_deadlines(admin):
    o, ap, a, s = setup(admin)
    deadline = (date.today() + timedelta(days=5)).isoformat()
    assert admin.patch(f"/api/job-openings/{o['id']}", json={"deadline": deadline}).status_code == 200
    add_interview(a["id"], 50)
    add_reschedule(s["id"], 60)
    ev = feed(admin)
    assert kinds(ev) == ["deadline", "interview", "reschedule", "test"]
    test = next(e for e in ev if e["kind"] == "test")
    assert test["link"] == f"/schedules/{s['id']}" and test["status"] == "invited" and test["all_day"] is False
    dl = next(e for e in ev if e["kind"] == "deadline")
    assert dl["all_day"] is True and dl["start"] == deadline and dl["link"] == f"/openings/{o['id']}"
    timed = [e["start"] for e in ev if not e["all_day"]]
    assert timed == sorted(timed)  # oldest first


def test_range_limits_what_is_returned_and_is_validated(admin):
    o, ap, a, s = setup(admin)
    assert kinds(feed(admin, 0, 48)) == ["test"]
    assert feed(admin, 24 * 10, 24 * 12) == []  # nothing that day
    assert feed(admin, 26, 28)[0]["kind"] == "test"  # a window that started earlier still overlaps
    bad = admin.get("/api/calendar", params={"start": iso(10), "end": iso(5)})
    assert bad.status_code == 422
    long = admin.get("/api/calendar", params={"start": iso(0), "end": iso(24 * 90)})
    assert long.status_code == 422
    assert admin.get("/api/calendar", params={"start": "2030-01-01T00:00:00", "end": "2030-01-10T00:00:00"}).status_code == 200  # naive means UTC


def test_closed_and_draft_openings_do_not_show_deadlines(admin):
    o, ap, a, s = setup(admin)
    admin.patch(f"/api/job-openings/{o['id']}", json={"deadline": (date.today() + timedelta(days=3)).isoformat()})
    assert "deadline" in kinds(feed(admin))
    assert admin.post(f"/api/job-openings/{o['id']}/close").status_code == 200
    assert "deadline" not in kinds(feed(admin))


def test_cancelled_interviews_are_left_out(admin):
    o, ap, a, s = setup(admin)
    iid = add_interview(a["id"], 40)
    assert "interview" in kinds(feed(admin))
    with SessionLocal() as db:
        db.get(Interview, iid).status = InterviewStatus.CANCELLED
        db.commit()
    assert "interview" not in kinds(feed(admin))


def test_applicants_only_see_their_own_tests_and_interviews(admin):
    o, ap, a, s = setup(admin)
    add_interview(a["id"], 50)
    admin.patch(f"/api/job-openings/{o['id']}", json={"deadline": (date.today() + timedelta(days=5)).isoformat()})
    mine = feed(ap)
    assert kinds(mine) == ["interview", "test"]
    t = next(e for e in mine if e["kind"] == "test")
    assert t["link"] == f"/my-tests/{s['id']}" and "@" not in (t["title"] + (t["subtitle"] or ""))
    assert next(e for e in mine if e["kind"] == "interview")["link"] == "/my-interviews"
    other = applicant_client("someone.else@gmail.com")
    assert feed(other) == []
    # a cancelled test disappears for the applicant
    with SessionLocal() as db:
        db.scalars(select(AssessmentSchedule)).first().status = "cancelled"
        db.commit()
    assert kinds(feed(ap)) == ["interview"]


def test_employees_only_see_their_assigned_openings_and_permitted_items(admin):
    o, ap, a, s = setup(admin)
    add_interview(a["id"], 50)
    admin.patch(f"/api/job-openings/{o['id']}", json={"deadline": (date.today() + timedelta(days=5)).isoformat()})
    stranger = recruiter(admin, "stranger@solidpro-test.com", perms=("schedule_tests", "manage_interviews"))
    assert feed(stranger) == []  # not assigned to this opening
    sched = recruiter(admin, "sched@solidpro-test.com", perms=("schedule_tests",))
    admin.patch(f"/api/job-openings/{o['id']}", json={"assigned_employee_ids": [user_id(sched)]})
    got = feed(sched)
    assert kinds(got) == ["deadline", "test"]  # no manage_interviews, and not the interviewer, so no interview
    iv = recruiter(admin, "ivonly@solidpro-test.com", perms=("manage_interviews",))
    admin.patch(f"/api/job-openings/{o['id']}", json={"assigned_employee_ids": [user_id(sched), user_id(iv)]})
    assert kinds(feed(iv)) == ["deadline", "interview"]  # no schedule_tests, so no test windows


def test_requires_sign_in():
    from tests.conftest import new_client
    c = new_client()
    assert c.get("/api/calendar", params={"start": iso(0), "end": iso(24)}).status_code == 401


def test_notes_are_private_to_their_author_and_validated(admin):
    me = applicant_client("notes.one@gmail.com", complete=False, resume=False)
    other = applicant_client("notes.two@gmail.com", complete=False, resume=False)
    day = date.today().isoformat()
    r = me.post("/api/calendar/notes", json={"note_date": day, "body": "  Call HR about the offer  "})
    assert r.status_code == 201 and r.json()["body"] == "Call HR about the offer"
    me.post("/api/calendar/notes", json={"note_date": (date.today() + timedelta(days=1)).isoformat(), "body": "Tomorrow"})
    window = {"start": day, "end": (date.today() + timedelta(days=7)).isoformat()}
    assert [n["body"] for n in me.get("/api/calendar/notes", params=window).json()] == ["Call HR about the offer", "Tomorrow"]
    assert other.get("/api/calendar/notes", params=window).json() == []  # nobody else sees them
    assert admin.get("/api/calendar/notes", params=window).json() == []
    nid = r.json()["id"]
    assert other.patch(f"/api/calendar/notes/{nid}", json={"body": "hijack"}).status_code == 404
    e = me.patch(f"/api/calendar/notes/{nid}", json={"body": "  Call HR on Monday  "})
    assert e.status_code == 200 and e.json()["body"] == "Call HR on Monday" and e.json()["note_date"] == day
    assert me.patch(f"/api/calendar/notes/{nid}", json={"body": "  "}).status_code == 422
    assert me.patch(f"/api/calendar/notes/{nid}", json={"body": "x" * 1001}).status_code == 422
    assert other.delete(f"/api/calendar/notes/{nid}").status_code == 404  # not yours looks like missing
    assert me.delete(f"/api/calendar/notes/{nid}").status_code == 204
    assert [n["body"] for n in me.get("/api/calendar/notes", params=window).json()] == ["Tomorrow"]
    assert me.post("/api/calendar/notes", json={"note_date": day, "body": "   "}).status_code == 422
    assert me.post("/api/calendar/notes", json={"note_date": day, "body": "x" * 1001}).status_code == 422
    assert me.get("/api/calendar/notes", params={"start": day, "end": (date.today() + timedelta(days=90)).isoformat()}).status_code == 422


def test_a_day_holds_a_limited_number_of_notes_and_notes_need_sign_in(admin):
    from tests.conftest import new_client
    day = date.today().isoformat()
    for i in range(30):
        assert admin.post("/api/calendar/notes", json={"note_date": day, "body": f"n{i}"}).status_code == 201
    assert admin.post("/api/calendar/notes", json={"note_date": day, "body": "one too many"}).status_code == 422
    assert new_client().get("/api/calendar/notes", params={"start": day, "end": day}).status_code == 401


def test_public_notes_are_visible_to_admins_and_employees_only(admin):
    day = date.today().isoformat()
    window = {"start": day, "end": day}
    emp = recruiter(admin, "pubnotes.emp@solidpro-test.com", perms=("schedule_tests",))
    emp2 = recruiter(admin, "pubnotes.emp2@solidpro-test.com", perms=("schedule_tests",))
    ap = applicant_client("pubnotes.app@gmail.com", complete=False, resume=False)

    pub = emp.post("/api/calendar/notes", json={"note_date": day, "body": "Panel interviews all day Friday", "is_public": True})
    assert pub.status_code == 201 and pub.json()["is_public"] is True and pub.json()["is_mine"] is True
    priv = emp.post("/api/calendar/notes", json={"note_date": day, "body": "my private reminder"}).json()
    assert priv["is_public"] is False

    seen = {n["body"]: n for n in emp2.get("/api/calendar/notes", params=window).json()}
    assert list(seen) == ["Panel interviews all day Friday"]  # the other employee sees only the public one
    assert seen["Panel interviews all day Friday"]["is_mine"] is False and seen["Panel interviews all day Friday"]["author_name"]
    assert {n["body"] for n in admin.get("/api/calendar/notes", params=window).json()} == {"Panel interviews all day Friday"}
    assert ap.get("/api/calendar/notes", params=window).json() == []  # applicants never see them

    # Applicants cannot post public notes; others cannot edit someone else's note.
    assert ap.post("/api/calendar/notes", json={"note_date": day, "body": "hi", "is_public": True}).status_code == 403
    nid = pub.json()["id"]
    assert emp2.patch(f"/api/calendar/notes/{nid}", json={"body": "hijack"}).status_code == 404
    assert emp2.delete(f"/api/calendar/notes/{nid}").status_code == 404

    # The author can switch a note between public and private; private again hides it.
    off = emp.patch(f"/api/calendar/notes/{nid}", json={"body": "Panel interviews all day Friday", "is_public": False})
    assert off.status_code == 200 and off.json()["is_public"] is False
    assert emp2.get("/api/calendar/notes", params=window).json() == []
    emp.patch(f"/api/calendar/notes/{nid}", json={"body": "Panel interviews all day Friday", "is_public": True})

    # An admin can remove a public note (moderation) but not someone's private one.
    assert admin.delete(f"/api/calendar/notes/{priv['id']}").status_code == 404
    assert admin.delete(f"/api/calendar/notes/{nid}").status_code == 204
