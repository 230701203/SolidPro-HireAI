"""Help Center and the post-assessment rating."""

from tests.conftest import applicant_client, recruiter
from tests.test_assessments import approved_app
from tests.test_scheduling import accepted_start, make_schedule, publish, seed_bank, sess  # noqa: F401  (autouse fixture)

GOOD = {"kind": "problem", "subject": "Camera will not turn on", "body": "The camera stays black on the My Tests page.", "page": "/my-tests/3"}


def test_anyone_can_send_a_request_and_sees_it_with_the_reply(admin):
    ap = applicant_client("help.one@gmail.com", complete=False, resume=False)
    other = applicant_client("help.two@gmail.com", complete=False, resume=False)
    r = ap.post("/api/help/tickets", json=GOOD)
    assert r.status_code == 201 and r.json()["status"] == "open" and r.json()["admin_reply"] is None
    tid = r.json()["id"]
    assert [t["id"] for t in ap.get("/api/help/tickets/mine").json()] == [tid]
    assert other.get("/api/help/tickets/mine").json() == []  # nobody else's
    # validation
    assert ap.post("/api/help/tickets", json={**GOOD, "subject": "x"}).status_code == 422
    assert ap.post("/api/help/tickets", json={**GOOD, "body": "short"}).status_code == 422
    assert ap.post("/api/help/tickets", json={**GOOD, "kind": "complaint"}).status_code == 422
    # admins are told, applicants cannot read the inbox or answer
    assert any(n["type"] == "help_request" for n in admin.get("/api/notifications").json()["items"])
    assert ap.get("/api/help/tickets").status_code == 403
    assert ap.patch(f"/api/help/tickets/{tid}", json={"reply": "hi"}).status_code == 403
    # admin reads and replies
    inbox = admin.get("/api/help/tickets", params={"kind": "problem"}).json()
    row = next(i for i in inbox["items"] if i["id"] == tid)
    assert row["user_email"] == "help.one@gmail.com" and row["user_role"] == "applicant"
    u = admin.patch(f"/api/help/tickets/{tid}", json={"reply": "  Please allow camera access in the address bar.  "})
    assert u.status_code == 200 and u.json()["admin_reply"] == "Please allow camera access in the address bar." and u.json()["status"] == "in_progress"
    assert admin.patch(f"/api/help/tickets/{tid}", json={"status": "resolved"}).json()["status"] == "resolved"
    mine = ap.get("/api/help/tickets/mine").json()[0]
    assert mine["admin_reply"].startswith("Please allow") and mine["status"] == "resolved"
    assert any(n["type"] == "help_reply" for n in ap.get("/api/notifications").json()["items"])
    assert admin.patch("/api/help/tickets/999999", json={"reply": "x"}).status_code == 404


def test_employees_can_send_but_not_read_the_inbox(admin):
    emp = recruiter(admin, "help.emp@solidpro-test.com", perms=("schedule_tests",))
    assert emp.post("/api/help/tickets", json={**GOOD, "kind": "suggestion", "subject": "Dark mode for tables"}).status_code == 201
    assert emp.get("/api/help/tickets").status_code == 403


def test_applicant_rates_the_assessment_once_after_submitting_and_staff_see_it(admin):
    _, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a)
    att = accepted_start(ap, s)
    url = f"/api/attempts/{att['id']}/feedback"
    assert ap.post(url, json={"rating": 4}).json()["error"]["code"] == "not_finished"  # still in progress
    assert ap.post(f"/api/attempts/{att['id']}/submit", headers=sess(att)).status_code == 200
    assert ap.post(url, json={"rating": 6}).status_code == 422
    assert ap.post(url, json={"rating": 0}).status_code == 422
    ok = ap.post(url, json={"rating": 4, "comment": "  Clear instructions, the recording step was confusing.  "})
    assert ok.status_code == 201 and ok.json()["rating"] == 4 and ok.json()["comment"].startswith("Clear instructions")
    assert ap.post(url, json={"rating": 5}).json()["error"]["code"] == "already_given"
    # the reviewer sees it with the evaluation, and the admin inbox shows the average
    eid = admin.get(f"/api/schedules/{s['id']}").json()["evaluation_id"]
    cf = admin.get(f"/api/evaluations/{eid}").json()["candidate_feedback"]
    assert cf["rating"] == 4 and "recording step" in cf["comment"]
    box = admin.get("/api/help/tickets", params={"kind": "assessment"}).json()
    assert box["assessment_rating_count"] >= 1 and box["assessment_rating_average"] is not None
    assert all(i["kind"] == "assessment" for i in box["items"])
    # another applicant cannot rate someone else's attempt
    stranger = applicant_client("help.stranger@gmail.com", complete=False, resume=False)
    assert stranger.post(url, json={"rating": 1}).status_code in (403, 404)
