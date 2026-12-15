"""Phase 5: scheduling, invitations, accept / reschedule, online test taking, Repeat-the-Sentence recordings."""

import re
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, text

from app.database import SessionLocal
from app.models import AssessmentSchedule, AuditLog, EmailLog, TestAttempt
from app.models.base import utcnow
from app.services import attempt_service
from app.services.question_bank_service import sync_seed_bank
from tests.conftest import applicant_client, new_client, recruiter, user_id
from tests.test_assessments import approved_app, generate, ready

AUDIO = b"\x1a\x45\xdf\xa3" + b"\x00" * 200


@pytest.fixture(autouse=True)
def seed_bank():
    with SessionLocal() as db:
        sync_seed_bank(db)
        db.commit()


def iso(delta_hours: float) -> str:
    return (datetime.now(UTC) + timedelta(hours=delta_hours)).isoformat()


def publish(admin, a, **cfg):
    d = generate(admin, a["id"], **cfg)
    ready(admin, d)
    assert admin.post(f"/api/assessments/{d['id']}/approve", json={}).status_code == 200
    assert admin.post(f"/api/assessments/{d['id']}/versions/1/publish").status_code == 200
    return d


def make_schedule(admin, a, start=-0.1, end=3, **kw):
    r = admin.post("/api/schedules", json={"application_id": a["id"], "window_start": iso(start), "window_end": iso(end), **kw})
    assert r.status_code == 201, r.text
    return r.json()


def invite_token(email: str) -> str:
    with SessionLocal() as db:
        log = db.scalars(select(EmailLog).where(EmailLog.to_email == email, EmailLog.template == "test_invitation").order_by(EmailLog.id.desc())).first()
        assert log is not None
        return re.search(r"/test/([A-Za-z0-9_\-]+)", log.body_text).group(1)


@pytest.fixture
def case(admin):
    o, ap, a = approved_app(admin)
    d = publish(admin, a)
    s = make_schedule(admin, a)
    return admin, ap, a, d, s


def start(ap, s, consent=True, camera_ready=True):
    return ap.post(f"/api/test-invitations/{s['id']}/start", json={"consent": consent, "camera_ready": camera_ready})


def accepted_start(ap, s):
    assert ap.post(f"/api/test-invitations/{s['id']}/accept").status_code == 200
    r = start(ap, s)
    assert r.status_code == 200, r.text
    return r.json()


def sess(att):
    return {"X-Attempt-Session": att["session_id"]}


def qs(att, kind):
    return [q for sec in att["sections"] if sec["kind"] == kind for q in sec["questions"]]


# ------------------------------------------------------------------ creating schedules

def test_schedule_needs_approved_application_and_published_version(admin):
    o, ap, a = approved_app(admin)
    body = {"application_id": a["id"], "window_start": iso(1), "window_end": iso(5)}
    r = admin.post("/api/schedules", json=body)
    assert r.status_code == 409 and r.json()["error"]["code"] == "no_published_assessment"
    d = generate(admin, a["id"])
    ready(admin, d)
    admin.post(f"/api/assessments/{d['id']}/approve", json={})
    assert admin.post("/api/schedules", json=body).status_code == 409  # approved but not published
    admin.post(f"/api/assessments/{d['id']}/versions/1/publish")
    assert admin.post("/api/schedules", json=body).status_code == 201


def test_window_validation_and_single_active_schedule(admin):
    _, _, a = approved_app(admin)
    publish(admin, a)
    base = {"application_id": a["id"]}
    assert admin.post("/api/schedules", json={**base, "window_start": "2030-01-01T10:00:00", "window_end": "2030-01-01T12:00:00"}).status_code == 422  # naive time
    assert admin.post("/api/schedules", json={**base, "window_start": iso(5), "window_end": iso(1)}).status_code == 422
    assert admin.post("/api/schedules", json={**base, "window_start": iso(-5), "window_end": iso(-1)}).json()["error"]["code"] == "window_in_past"
    r = admin.post("/api/schedules", json={**base, "window_start": iso(1), "window_end": iso(1.1)})
    assert r.status_code == 422 and r.json()["error"]["code"] == "window_too_short"
    make_schedule(admin, a)
    assert admin.post("/api/schedules", json={**base, "window_start": iso(1), "window_end": iso(6)}).json()["error"]["code"] == "schedule_exists"


def test_link_is_emailed_once_and_stored_hashed(case):
    admin, ap, a, d, s = case
    assert s["invite_link"].startswith("http://localhost:5173/test/")
    token = s["invite_link"].rsplit("/", 1)[1]
    assert invite_token("cand@gmail.com") == token
    assert admin.get(f"/api/schedules/{s['id']}").json()["invite_link"] is None
    with SessionLocal() as db:
        row = db.execute(text("select token_hash from assessment_schedules")).scalar_one()
        assert row != token and len(row) == 64
    notes = ap.get("/api/notifications").json()
    assert any(n["type"] == "test_invitation" for n in (notes["items"] if isinstance(notes, dict) else notes))


def test_staff_permissions_and_scope(admin):
    o, _, a = approved_app(admin)
    publish(admin, a)
    nobody = recruiter(admin, "nobody@solidpro-test.com", perms=("review_applications",))
    sched_emp = recruiter(admin, "sched@solidpro-test.com", perms=("schedule_tests",))
    admin.patch(f"/api/job-openings/{o['id']}", json={"assigned_employee_ids": [user_id(nobody)]})
    body = {"application_id": a["id"], "window_start": iso(1), "window_end": iso(5)}
    assert nobody.post("/api/schedules", json=body).status_code == 403
    assert sched_emp.post("/api/schedules", json=body).status_code == 404  # has the permission, not assigned
    admin.patch(f"/api/job-openings/{o['id']}", json={"assigned_employee_ids": [user_id(nobody), user_id(sched_emp)]})
    assert sched_emp.post("/api/schedules", json=body).status_code == 201
    assert sched_emp.get("/api/schedules").json()["total"] == 1
    assert nobody.get("/api/schedules").status_code == 403


# ------------------------------------------------------------------ applicant invitations

def test_applicants_only_see_their_own_invitations(case):
    admin, ap, a, d, s = case
    other = applicant_client("other@gmail.com")
    assert len(ap.get("/api/test-invitations").json()) == 1
    assert other.get("/api/test-invitations").json() == []
    assert other.get(f"/api/test-invitations/{s['id']}").status_code == 404
    assert other.post(f"/api/test-invitations/{s['id']}/accept").status_code == 404
    assert other.get("/api/schedules").status_code == 404
    assert new_client().get("/api/test-invitations").status_code == 401
    inv = ap.get(f"/api/test-invitations/{s['id']}").json()
    assert "correct_index" not in str(inv) and not any("text" in sec for sec in inv["sections"])


def test_token_link_only_works_for_the_invited_applicant_and_resend_rotates_it(case):
    admin, ap, a, d, s = case
    token = invite_token("cand@gmail.com")
    other = applicant_client("other@gmail.com")
    assert other.get(f"/api/test-invitations/by-token/{token}").status_code == 404
    assert ap.get(f"/api/test-invitations/by-token/{token}").json()["id"] == s["id"]
    assert ap.get("/api/test-invitations/by-token/nonsense").status_code == 404
    r = admin.post(f"/api/schedules/{s['id']}/resend")
    assert r.status_code == 200
    new = r.json()["invite_link"].rsplit("/", 1)[1]
    assert new != token
    assert ap.get(f"/api/test-invitations/by-token/{token}").status_code == 404
    assert ap.get(f"/api/test-invitations/by-token/{new}").status_code == 200


def test_expired_link_is_410(admin):
    _, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a, start=1, end=5, link_expires_at=iso(2))
    with SessionLocal() as db:
        db.execute(text("update assessment_schedules set link_expires_at = now() - interval '1 minute'"))
        db.commit()
    r = ap.get(f"/api/test-invitations/by-token/{s['invite_link'].rsplit('/', 1)[1]}")
    assert r.status_code == 410 and r.json()["error"]["code"] == "link_expired"


def test_accept_is_idempotent_and_start_rules(admin):
    _, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a, start=2, end=6)
    assert start(ap, s).json()["error"]["code"] == "not_startable"  # not accepted yet
    assert ap.post(f"/api/test-invitations/{s['id']}/accept").json()["status"] == "accepted"
    assert ap.post(f"/api/test-invitations/{s['id']}/accept").json()["status"] == "accepted"
    assert start(ap, s, consent=False).json()["error"]["code"] == "consent_required"
    r = start(ap, s)
    assert r.status_code == 409 and r.json()["error"]["code"] == "too_early"
    inv = ap.get(f"/api/test-invitations/{s['id']}").json()
    assert inv["can_start"] is False and "opens" in inv["start_blocked_reason"]


def test_missed_window_expires(admin):
    _, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a)
    ap.post(f"/api/test-invitations/{s['id']}/accept")
    with SessionLocal() as db:
        db.execute(text("update assessment_schedules set window_end = now() - interval '1 minute'"))
        db.commit()
    assert start(ap, s).json()["error"]["code"] == "not_startable"
    assert ap.get(f"/api/test-invitations/{s['id']}").json()["status"] == "expired"
    # an expired schedule frees the application for a new one
    assert admin.post("/api/schedules", json={"application_id": a["id"], "window_start": iso(1), "window_end": iso(5)}).status_code == 201


def test_sweeper_expires_missed_and_auto_submits_overdue(admin):
    _, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a)
    att = accepted_start(ap, s)
    with SessionLocal() as db:
        db.execute(text("update test_attempts set deadline_at = now() - interval '5 minutes'"))
        db.commit()
        assert attempt_service.sweep(db) == {"auto_submitted": 1, "expired": 0}
    d = admin.get(f"/api/schedules/{s['id']}").json()
    assert d["status"] == "completed" and d["attempt"]["submit_reason"] == "timeout"
    assert ap.get(f"/api/attempts/{att['id']}").json()["status"] == "submitted"


# ------------------------------------------------------------------ taking the test

def test_attempt_never_exposes_answer_keys_or_the_sentence(case):
    admin, ap, a, d, s = case
    att = accepted_start(ap, s)
    blob = str(att)
    for forbidden in ("correct_index", "explanation", "correct", "sha256"):
        assert forbidden not in blob
    assert all(q["text"] for q in qs(att, "mcq")) and all(len(q["options"]) >= 2 for q in qs(att, "mcq"))
    rs = qs(att, "repeat_sentence")
    assert rs and all(q["text"] is None and q["options"] is None for q in rs)
    assert att["session_id"] and att["deadline_at"] > att["server_now"]
    assert ap.get(f"/api/attempts/{att['id']}").json()["session_id"] is None


def test_options_are_shuffled_per_attempt_but_ids_stay_original(case):
    admin, ap, a, d, s = case
    att = accepted_start(ap, s)
    snap = admin.get(f"/api/assessments/{d['id']}/versions/1").json()["snapshot"]
    originals = {q["question_id"]: q for sec in snap["sections"] for q in sec["questions"]}
    for q in qs(att, "mcq"):
        o = originals[q["id"]]
        assert sorted(x["id"] for x in q["options"]) == list(range(len(o["options"])))
        assert all(x["text"] == o["options"][x["id"]] for x in q["options"])


def test_autosave_is_idempotent_ordered_and_validated(case):
    admin, ap, a, d, s = case
    att = accepted_start(ap, s)
    h, q = sess(att), qs(att, "mcq")[0]
    url = f"/api/attempts/{att['id']}/answers"
    put = lambda **kw: ap.put(url, headers=h, json={"answers": [{"question_id": q["id"], **kw}]})  # noqa: E731
    assert put(selected_index=1, seq=5).status_code == 200
    assert put(selected_index=0, seq=3).status_code == 200  # stale, ignored
    cur = [x for x in qs(ap.get(f"/api/attempts/{att['id']}").json(), "mcq") if x["id"] == q["id"]][0]
    assert cur["selected"] == 1
    assert put(selected_index=2, seq=6, marked_for_review=True).status_code == 200
    cur = [x for x in qs(ap.get(f"/api/attempts/{att['id']}").json(), "mcq") if x["id"] == q["id"]][0]
    assert cur["selected"] == 2 and cur["marked"] is True
    assert put(selected_index=99, seq=7).json()["error"]["code"] == "bad_answer"
    assert ap.put(url, headers=h, json={"answers": [{"question_id": 999999, "selected_index": 0, "seq": 1}]}).json()["error"]["code"] == "unknown_question"
    rs = qs(att, "repeat_sentence")[0]
    assert ap.put(url, headers=h, json={"answers": [{"question_id": rs["id"], "selected_index": 0, "seq": 1}]}).status_code == 422
    assert ap.put(url, json={"answers": [{"question_id": q["id"], "selected_index": 0, "seq": 9}]}).json()["error"]["code"] == "session_replaced"


def test_second_window_takes_over_and_the_first_is_refused(case):
    admin, ap, a, d, s = case
    first = accepted_start(ap, s)
    second = start(ap, s).json()
    assert second["id"] == first["id"] and second["session_id"] != first["session_id"]
    q = qs(first, "mcq")[0]
    body = {"answers": [{"question_id": q["id"], "selected_index": 0, "seq": 1}]}
    assert ap.put(f"/api/attempts/{first['id']}/answers", headers=sess(first), json=body).json()["error"]["code"] == "session_replaced"
    assert ap.put(f"/api/attempts/{first['id']}/answers", headers=sess(second), json=body).status_code == 200


def test_other_applicants_cannot_touch_an_attempt(case):
    admin, ap, a, d, s = case
    att = accepted_start(ap, s)
    other = applicant_client("other@gmail.com")
    q = qs(att, "mcq")[0]
    assert other.get(f"/api/attempts/{att['id']}").status_code == 404
    assert other.put(f"/api/attempts/{att['id']}/answers", headers=sess(att), json={"answers": [{"question_id": q["id"], "selected_index": 0, "seq": 1}]}).status_code == 404
    assert other.post(f"/api/attempts/{att['id']}/submit", headers=sess(att)).status_code == 404
    assert admin.get(f"/api/attempts/{att['id']}").status_code == 404  # staff use schedule endpoints


def test_time_is_enforced_on_the_server(case):
    admin, ap, a, d, s = case
    att = accepted_start(ap, s)
    q = qs(att, "mcq")[0]
    with SessionLocal() as db:
        db.execute(text("update test_attempts set deadline_at = now() - interval '5 minutes'"))
        db.commit()
    r = ap.put(f"/api/attempts/{att['id']}/answers", headers=sess(att), json={"answers": [{"question_id": q["id"], "selected_index": 0, "seq": 1}]})
    assert r.status_code == 409 and r.json()["error"]["code"] == "time_up"
    done = ap.get(f"/api/attempts/{att['id']}").json()
    assert done["status"] == "submitted" and done["sections"] == []
    assert admin.get(f"/api/schedules/{s['id']}").json()["attempt"]["submit_reason"] == "timeout"
    assert start(ap, s).json()["error"]["code"] == "already_submitted"


def test_grace_period_accepts_a_save_just_after_the_deadline(case):
    admin, ap, a, d, s = case
    att = accepted_start(ap, s)
    q = qs(att, "mcq")[0]
    with SessionLocal() as db:
        db.execute(text("update test_attempts set deadline_at = now() - interval '3 seconds'"))
        db.commit()
    r = ap.put(f"/api/attempts/{att['id']}/answers", headers=sess(att), json={"answers": [{"question_id": q["id"], "selected_index": 0, "seq": 1}]})
    assert r.status_code == 200


def test_submit_is_idempotent_and_locks_the_attempt(case):
    admin, ap, a, d, s = case
    att = accepted_start(ap, s)
    q = qs(att, "mcq")[0]
    ap.put(f"/api/attempts/{att['id']}/answers", headers=sess(att), json={"answers": [{"question_id": q["id"], "selected_index": 0, "seq": 1}]})
    r1 = ap.post(f"/api/attempts/{att['id']}/submit", headers=sess(att))
    r2 = ap.post(f"/api/attempts/{att['id']}/submit", headers=sess(att))
    assert r1.status_code == r2.status_code == 200
    assert r1.json()["submit_reason"] == "manual" and r1.json()["answered"] == 1
    assert r1.json()["submitted_at"] == r2.json()["submitted_at"]
    assert ap.put(f"/api/attempts/{att['id']}/answers", headers=sess(att), json={"answers": [{"question_id": q["id"], "selected_index": 1, "seq": 2}]}).json()["error"]["code"] == "attempt_closed"
    inv = ap.get(f"/api/test-invitations/{s['id']}").json()
    assert inv["status"] == "completed" and inv["can_start"] is False
    assert any(n["type"] == "test_submitted" for n in admin.get("/api/notifications").json()["items"])


# ------------------------------------------------------------------ repeat the sentence

def test_play_is_counted_on_the_server_and_reveals_the_sentence(admin):
    _, ap, a = approved_app(admin)
    publish(admin, a, rs_max_replays=1)
    s = make_schedule(admin, a)
    att = accepted_start(ap, s)
    rs = qs(att, "repeat_sentence")[0]
    assert rs["plays_allowed"] == 2 and rs["plays_used"] == 0
    url = f"/api/attempts/{att['id']}/questions/{rs['id']}/play"
    r1 = ap.post(url, headers=sess(att))
    assert r1.status_code == 200 and r1.json()["sentence"] and r1.json()["plays_used"] == 1
    assert ap.post(url, headers=sess(att)).json()["plays_used"] == 2
    assert ap.post(url, headers=sess(att)).json()["error"]["code"] == "no_plays_left"
    assert qs(ap.get(f"/api/attempts/{att['id']}").json(), "repeat_sentence")[0]["plays_used"] == 2
    mcq = qs(att, "mcq")[0]
    assert ap.post(f"/api/attempts/{att['id']}/questions/{mcq['id']}/play", headers=sess(att)).status_code == 404


def test_recording_rules(admin):
    _, ap, a = approved_app(admin)
    publish(admin, a, rs_max_attempts=2, rs_record_seconds=15)
    s = make_schedule(admin, a)
    att = accepted_start(ap, s)
    rs = qs(att, "repeat_sentence")[0]
    rec = f"/api/attempts/{att['id']}/questions/{rs['id']}/recording"
    up = lambda data=AUDIO, **form: ap.post(rec, headers=sess(att), files={"file": ("r.webm", data, "audio/webm")}, data=form)  # noqa: E731
    assert up().json()["error"]["code"] == "play_first"
    ap.post(f"/api/attempts/{att['id']}/questions/{rs['id']}/play", headers=sess(att))
    assert up(b"").json()["error"]["code"] == "empty_recording"
    assert up(b"MZ" + b"\x00" * 100).json()["error"]["code"] == "bad_audio"  # not audio, whatever the filename says
    assert up(AUDIO, duration_ms="60000").json()["error"]["code"] == "recording_too_long"
    ok = up(AUDIO, duration_ms="9000")
    assert ok.status_code == 201 and ok.json()["attempt_no"] == 1 and ok.json()["mime"] == "audio/webm"
    assert up().json()["attempt_no"] == 2
    assert up().json()["error"]["code"] == "no_recordings_left"
    cur = qs(ap.get(f"/api/attempts/{att['id']}").json(), "repeat_sentence")[0]
    assert cur["recordings_used"] == 2 and cur["recordings_allowed"] == 2
    assert "stored_name" not in str(ok.json())


def test_oversized_recording_is_refused(admin, monkeypatch):
    from app.core import config
    monkeypatch.setenv("MAX_RECORDING_MB", "1")
    config.get_settings.cache_clear()
    try:
        _, ap, a = approved_app(admin)
        publish(admin, a)
        s = make_schedule(admin, a)
        att = accepted_start(ap, s)
        rs = qs(att, "repeat_sentence")[0]
        ap.post(f"/api/attempts/{att['id']}/questions/{rs['id']}/play", headers=sess(att))
        r = ap.post(f"/api/attempts/{att['id']}/questions/{rs['id']}/recording", headers=sess(att), files={"file": ("r.webm", AUDIO + b"\x00" * 1_100_000, "audio/webm")})
        assert r.status_code == 413
    finally:
        config.get_settings.cache_clear()


def test_staff_playback_is_scoped_and_audited_and_applicants_cannot_use_it(admin):
    o, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a)
    att = accepted_start(ap, s)
    rs = qs(att, "repeat_sentence")[0]
    ap.post(f"/api/attempts/{att['id']}/questions/{rs['id']}/play", headers=sess(att))
    rid = ap.post(f"/api/attempts/{att['id']}/questions/{rs['id']}/recording", headers=sess(att), files={"file": ("r.webm", AUDIO, "audio/webm")}).json()["id"]
    r = admin.get(f"/api/recordings/{rid}/file")
    assert r.status_code == 200 and r.content == AUDIO and r.headers["content-type"] == "audio/webm"
    assert "no-store" in r.headers["cache-control"]
    assert [x["id"] for x in admin.get(f"/api/schedules/{s['id']}/recordings").json()] == [rid]
    assert ap.get(f"/api/recordings/{rid}/file").status_code == 404
    assert ap.get(f"/api/schedules/{s['id']}/recordings").status_code == 404
    unassigned = recruiter(admin, "un@solidpro-test.com", perms=("schedule_tests",))
    assert unassigned.get(f"/api/recordings/{rid}/file").status_code == 404
    with SessionLocal() as db:
        assert db.scalars(select(AuditLog).where(AuditLog.action == "recording.accessed")).all()


def test_a_results_reviewer_can_play_recordings_without_the_schedule_permission(admin):
    o, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a)
    att = accepted_start(ap, s)
    rs = qs(att, "repeat_sentence")[0]
    ap.post(f"/api/attempts/{att['id']}/questions/{rs['id']}/play", headers=sess(att))
    rid = ap.post(f"/api/attempts/{att['id']}/questions/{rs['id']}/recording", headers=sess(att), files={"file": ("r.webm", AUDIO, "audio/webm")}).json()["id"]
    reviewer = recruiter(admin, "rr@solidpro-test.com", perms=("review_results",))
    assert reviewer.get(f"/api/recordings/{rid}/file").status_code == 404  # not assigned to the opening
    admin.patch(f"/api/job-openings/{o['id']}", json={"assigned_employee_ids": [user_id(reviewer)]})
    r = reviewer.get(f"/api/recordings/{rid}/file")
    assert r.status_code == 200 and r.content == AUDIO
    nobody = recruiter(admin, "nb@solidpro-test.com", perms=("review_applications",))
    admin.patch(f"/api/job-openings/{o['id']}", json={"assigned_employee_ids": [user_id(reviewer), user_id(nobody)]})
    assert nobody.get(f"/api/recordings/{rid}/file").status_code == 403  # assigned, but neither permission


# ------------------------------------------------------------------ monitoring events never punish

def test_client_events_are_recorded_for_context_and_change_nothing(case):
    admin, ap, a, d, s = case
    att = accepted_start(ap, s)
    ev = lambda *kinds: ap.post(f"/api/attempts/{att['id']}/events", headers=sess(att), json={"events": [{"kind": k} for k in kinds]})  # noqa: E731
    assert ev("tab_hidden", "tab_visible", "copy", "paste", "offline", "online").json() == {"recorded": 6}
    assert ev("keylogger").status_code == 422  # whitelist only
    after = ap.get(f"/api/attempts/{att['id']}").json()
    assert after["status"] == "in_progress"
    inv = ap.get(f"/api/test-invitations/{s['id']}").json()
    assert inv["status"] == "in_progress" and inv["can_start"] is True
    events = admin.get(f"/api/schedules/{s['id']}").json()["events"]
    client = [e for e in events if e["client_reported"]]
    assert len(client) == 6 and all(e["kind"].startswith("client_") for e in client)
    assert ap.post(f"/api/attempts/{att['id']}/events", headers=sess(att), json={"events": [{"kind": "copy"}] * 51}).status_code == 422
    assert ap.post(f"/api/attempts/{att['id']}/submit", headers=sess(att)).json()["submit_reason"] == "manual"


def test_start_needs_agreement_and_a_camera_and_counts_tab_switches(case):
    admin, ap, a, d, s = case
    assert ap.post(f"/api/test-invitations/{s['id']}/accept").status_code == 200
    r = start(ap, s, consent=False)
    assert r.status_code == 422 and r.json()["error"]["code"] == "consent_required"
    r = start(ap, s, camera_ready=False)
    assert r.status_code == 422 and r.json()["error"]["code"] == "camera_required"
    assert ap.post(f"/api/test-invitations/{s['id']}/start", json={"consent": True}).json()["error"]["code"] == "camera_required"  # camera_ready defaults to false
    att = start(ap, s).json()
    assert att["tab_switches"] == 0
    ev = lambda *kinds: ap.post(f"/api/attempts/{att['id']}/events", headers=sess(att), json={"events": [{"kind": k} for k in kinds]})  # noqa: E731
    assert ev("tab_hidden", "tab_visible", "tab_hidden", "camera_off", "camera_on", "camera_denied").json() == {"recorded": 6}
    assert ap.get(f"/api/attempts/{att['id']}").json()["tab_switches"] == 2
    resumed = start(ap, s).json()  # resuming also needs the camera, and keeps the count
    assert resumed["tab_switches"] == 2 and resumed["id"] == att["id"]
    assert start(ap, s, camera_ready=False).status_code == 422
    kinds = {e["kind"] for e in admin.get(f"/api/schedules/{s['id']}").json()["events"]}
    assert {"client_camera_off", "client_camera_on", "client_camera_denied", "attempt_started"} <= kinds


def test_monitoring_summary_flags_for_review_but_never_changes_the_attempt(case):
    admin, ap, a, d, s = case
    assert ap.post(f"/api/test-invitations/{s['id']}/accept").status_code == 200
    assert admin.get(f"/api/schedules/{s['id']}").json()["monitoring"] is None  # nothing to summarise before an attempt
    att = start(ap, s).json()
    post = lambda *kinds: ap.post(f"/api/attempts/{att['id']}/events", headers=sess(att), json={"events": [{"kind": k} for k in kinds]})  # noqa: E731
    post("tab_hidden", "tab_visible", "tab_hidden", "copy", "camera_off")
    m = admin.get(f"/api/schedules/{s['id']}").json()["monitoring"]
    assert (m["tab_switches"], m["copy_paste"], m["camera_off"]) == (2, 1, 1)
    assert m["flagged"] is False and m["flag_reasons"] == []
    assert all(i["monitoring_flagged"] is False for i in admin.get("/api/schedules").json()["items"])

    post("tab_hidden", "tab_hidden", "tab_hidden", "camera_off", "camera_off")  # 5 tab switches, 3 camera-off: both thresholds reached
    d2 = admin.get(f"/api/schedules/{s['id']}").json()
    assert d2["monitoring"]["flagged"] is True
    assert any("left the test tab: 5" in r for r in d2["monitoring"]["flag_reasons"]) and any("camera turned off: 3" in r for r in d2["monitoring"]["flag_reasons"])
    assert d2["monitoring_flagged"] is True
    assert [i for i in admin.get("/api/schedules").json()["items"] if i["id"] == s["id"]][0]["monitoring_flagged"] is True
    # A covered camera is counted on its own and flagged at 2; it is information only like the rest.
    post("camera_covered")
    assert admin.get(f"/api/schedules/{s['id']}").json()["monitoring"]["camera_covered"] == 1
    post("camera_covered", "no_face", "multiple_faces")
    m3 = admin.get(f"/api/schedules/{s['id']}").json()["monitoring"]
    assert m3["camera_covered"] == 2 and m3["face_events"] == 2 and any("camera looked covered: 2" in r for r in m3["flag_reasons"])
    # Flagged is information only: the attempt carries on and can still be submitted normally.
    assert ap.get(f"/api/attempts/{att['id']}").json()["status"] == "in_progress"
    assert ap.get(f"/api/attempts/{att['id']}").json()["tab_switches"] == 5


# ------------------------------------------------------------------ redo


def redo(admin, s, reason="Browser crashed during the test", start=-0.1, end=3, **kw):
    return admin.post(f"/api/schedules/{s['id']}/redo", json={"reason": reason, "window_start": iso(start), "window_end": iso(end), **kw})


def test_redo_gives_a_finished_test_a_new_attempt_and_keeps_the_old_one(case):
    admin, ap, a, d, s = case
    att = accepted_start(ap, s)
    assert ap.post(f"/api/attempts/{att['id']}/submit", headers=sess(att)).status_code == 200
    before = admin.get(f"/api/schedules/{s['id']}").json()
    assert before["status"] == "completed" and before["can_redo"] is True and before["redone_as_id"] is None

    r = redo(admin, s, instructions="Please close other apps first.")
    assert r.status_code == 201, r.text
    new = r.json()
    assert new["id"] != s["id"] and new["redo_of_id"] == s["id"] and new["is_redo"] is True and new["redo_reason"] == "Browser crashed during the test"
    assert new["status"] == "invited" and new["attempt"] is None  # a fresh, upcoming test

    old = admin.get(f"/api/schedules/{s['id']}").json()
    assert old["status"] == "completed" and old["redone_as_id"] == new["id"] and old["can_redo"] is False
    assert old["attempt"]["id"] == att["id"] and old["attempt"]["status"] == "submitted"  # the earlier attempt is untouched
    assert any(e["kind"] == "redo_scheduled" for e in old["events"]) and any(e["kind"] == "redo_created" for e in new["events"])
    assert {i["id"]: i["is_redo"] for i in admin.get("/api/schedules").json()["items"]} == {s["id"]: False, new["id"]: True}

    # The candidate sees the new invitation, takes it as a brand new attempt, and the first result is still there.
    assert ap.post(f"/api/test-invitations/{new['id']}/accept").status_code == 200
    att2 = start(ap, new).json()
    assert att2["id"] != att["id"]
    assert admin.get(f"/api/schedules/{s['id']}").json()["attempt"]["id"] == att["id"]
    assert ap.post(f"/api/attempts/{att2['id']}/submit", headers=sess(att2)).status_code == 200


def test_redo_rules(case):
    admin, ap, a, d, s = case
    # An upcoming test is edited or cancelled, not redone.
    r = redo(admin, s)
    assert r.status_code == 409 and r.json()["error"]["code"] == "not_redoable"
    att = accepted_start(ap, s)
    assert redo(admin, s).status_code == 409  # in progress
    assert ap.post(f"/api/attempts/{att['id']}/submit", headers=sess(att)).status_code == 200
    # A reason is required, and the window has to make sense.
    assert redo(admin, s, reason="no").status_code == 422
    assert redo(admin, s, start=1, end=-1).status_code == 422
    assert redo(admin, s, start=-3, end=-2).status_code == 422  # window already over
    first = redo(admin, s)
    assert first.status_code == 201
    # Only one redo at a time...
    again = redo(admin, s)
    assert again.status_code == 409 and again.json()["error"]["code"] == "already_redone"
    # ...but if that redo is cancelled the test can be redone again.
    assert admin.post(f"/api/schedules/{first.json()['id']}/cancel", json={"reason": "Candidate unavailable"}).status_code == 200
    assert admin.get(f"/api/schedules/{s['id']}").json()["can_redo"] is True
    assert redo(admin, s).status_code == 201


def test_a_missed_test_can_be_redone_and_applicants_cannot_redo(case):
    admin, ap, a, d, s = case
    with SessionLocal() as db:  # the window passed without the candidate taking it
        row = db.get(AssessmentSchedule, s["id"])
        row.window_start, row.window_end, row.link_expires_at = datetime.now(UTC) - timedelta(hours=5), datetime.now(UTC) - timedelta(hours=2), datetime.now(UTC) - timedelta(hours=2)
        db.commit()
    assert admin.get(f"/api/schedules/{s['id']}").json()["status"] == "expired"
    assert ap.post(f"/api/schedules/{s['id']}/redo", json={"reason": "Please let me retry", "window_start": iso(0), "window_end": iso(3)}).status_code == 404
    r = redo(admin, s, reason="Candidate was ill on the day")
    assert r.status_code == 201 and r.json()["redo_of_id"] == s["id"]
    assert ap.get(f"/api/test-invitations/{r.json()['id']}").status_code == 200  # the candidate can open the new invitation


# ------------------------------------------------------------------ reschedule

def test_reschedule_request_then_approve_applies_the_new_window(admin):
    _, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a, start=2, end=6)
    assert ap.post(f"/api/test-invitations/{s['id']}/reschedule", json={"reason": "x"}).status_code == 422
    r = ap.post(f"/api/test-invitations/{s['id']}/reschedule", json={"reason": "I have an exam that day", "preferred_start": iso(30)})
    assert r.status_code == 201 and r.json()["reschedules"][0]["status"] == "pending"
    assert ap.post(f"/api/test-invitations/{s['id']}/reschedule", json={"reason": "again please"}).json()["error"]["code"] == "not_reschedulable"
    d = admin.get(f"/api/schedules/{s['id']}").json()
    assert d["pending_reschedule"] is True
    rid = d["reschedules"][0]["id"]
    new = {"action": "approve", "new_window_start": iso(30), "new_window_end": iso(34)}
    ok = admin.post(f"/api/schedules/{s['id']}/reschedule-requests/{rid}", json=new)
    assert ok.status_code == 200 and ok.json()["reschedules"][0]["status"] == "approved"
    assert abs(datetime.fromisoformat(ok.json()["window_start"]) - datetime.fromisoformat(new["new_window_start"])).total_seconds() < 1
    assert admin.post(f"/api/schedules/{s['id']}/reschedule-requests/{rid}", json=new).json()["error"]["code"] == "already_decided"
    assert any(n["type"] == "reschedule_update" for n in ap.get("/api/notifications").json()["items"])


def test_reject_needs_a_reason_and_keeps_the_original_window(admin):
    _, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a, start=2, end=6)
    ap.post(f"/api/test-invitations/{s['id']}/reschedule", json={"reason": "family function"})
    rid = admin.get(f"/api/schedules/{s['id']}").json()["reschedules"][0]["id"]
    assert admin.post(f"/api/schedules/{s['id']}/reschedule-requests/{rid}", json={"action": "reject"}).status_code == 422
    r = admin.post(f"/api/schedules/{s['id']}/reschedule-requests/{rid}", json={"action": "reject", "comment": "Deadline is fixed"})
    assert r.status_code == 200 and r.json()["window_start"] == s["window_start"]
    assert ap.get(f"/api/test-invitations/{s['id']}").json()["can_request_reschedule"] is True  # may ask again


def test_alternative_suggestion_can_be_accepted_or_declined(admin):
    _, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a, start=2, end=6)
    for accept in (False, True):
        ap.post(f"/api/test-invitations/{s['id']}/reschedule", json={"reason": "cannot make it then"})
        d = admin.get(f"/api/schedules/{s['id']}").json()
        rid = d["reschedules"][0]["id"]
        sug = {"action": "suggest", "new_window_start": iso(40), "new_window_end": iso(44), "comment": "How about this?"}
        assert admin.post(f"/api/schedules/{s['id']}/reschedule-requests/{rid}", json=sug).json()["reschedules"][0]["status"] == "alternative_suggested"
        assert ap.post(f"/api/test-invitations/{s['id']}/reschedule", json={"reason": "second request"}).status_code == 409  # one open request at a time
        r = ap.post(f"/api/test-invitations/{s['id']}/reschedule/{rid}/respond", json={"accept": accept})
        assert r.status_code == 200
        assert r.json()["reschedules"][0]["status"] == ("alternative_accepted" if accept else "alternative_declined")
    assert abs(datetime.fromisoformat(admin.get(f"/api/schedules/{s['id']}").json()["window_start"]) - datetime.fromisoformat(iso(40))).total_seconds() < 5


def test_reschedule_is_allowed_while_the_window_is_open_but_not_once_started(admin):
    _, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a)  # window already open: still allowed before the test is started
    assert ap.get(f"/api/test-invitations/{s['id']}").json()["can_request_reschedule"] is True
    accepted_start(ap, s)
    assert ap.get(f"/api/test-invitations/{s['id']}").json()["can_request_reschedule"] is False
    assert ap.post(f"/api/test-invitations/{s['id']}/reschedule", json={"reason": "something came up"}).status_code == 409


# ------------------------------------------------------------------ staff management

def test_edit_changes_window_and_requires_reaccept_cancel_blocks_everything(admin):
    _, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a, start=2, end=6)
    ap.post(f"/api/test-invitations/{s['id']}/accept")
    r = admin.patch(f"/api/schedules/{s['id']}", json={"window_start": iso(10), "window_end": iso(14)})
    assert r.status_code == 200 and r.json()["status"] == "invited" and r.json()["invite_link"]
    assert admin.patch(f"/api/schedules/{s['id']}", json={"window_start": iso(10), "window_end": iso(10.05)}).status_code == 422
    c = admin.post(f"/api/schedules/{s['id']}/cancel", json={"reason": "Position on hold"})
    assert c.status_code == 200 and c.json()["status"] == "cancelled"
    assert ap.post(f"/api/test-invitations/{s['id']}/accept").status_code == 409
    assert start(ap, s).status_code == 409
    assert admin.post(f"/api/schedules/{s['id']}/cancel", json={"reason": "again"}).status_code == 409
    assert admin.patch(f"/api/schedules/{s['id']}", json={"instructions": "hi"}).status_code == 409


def test_cannot_edit_or_cancel_once_started(case):
    admin, ap, a, d, s = case
    accepted_start(ap, s)
    assert admin.patch(f"/api/schedules/{s['id']}", json={"instructions": "x"}).status_code == 409
    assert admin.post(f"/api/schedules/{s['id']}/cancel", json={"reason": "nope"}).status_code == 409
    assert admin.post(f"/api/schedules/{s['id']}/resend").status_code == 409


def test_pinned_version_is_unaffected_by_later_edits(admin):
    _, ap, a = approved_app(admin)
    d = publish(admin, a)
    s = make_schedule(admin, a)
    q = [q for sec in d["sections"] if sec["kind"] == "mcq" for q in sec["questions"]][0]
    admin.patch(f"/api/assessments/{d['id']}/questions/{q['id']}", json={"text": "A completely different question text?"})
    att = accepted_start(ap, s)
    assert "A completely different question text?" not in str(att)
    assert admin.get(f"/api/schedules/{s['id']}").json()["version"] == 1


def test_list_filters_and_audit(case):
    admin, ap, a, d, s = case
    assert admin.get("/api/schedules", params={"status": "invited"}).json()["total"] == 1
    assert admin.get("/api/schedules", params={"status": "completed"}).json()["total"] == 0
    assert admin.get("/api/schedules", params={"search": "Jane"}).json()["total"] == 1
    assert admin.get("/api/schedules", params={"application_id": a["id"] + 99}).json()["total"] == 0
    with SessionLocal() as db:
        actions = {x.action for x in db.scalars(select(AuditLog)).all()}
        assert "schedule.created" in actions
        att = db.scalars(select(TestAttempt)).first()
        assert att is None
    assert utcnow()


# ------------------------------------------------------------------ camera snapshots

JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 400


def test_snapshots_are_stored_for_reviewers_only_and_validated(admin):
    o, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a)
    att = accepted_start(ap, s)
    url = f"/api/attempts/{att['id']}/snapshots"

    def up(data=JPEG, reason="start", h=None):
        return ap.post(url, headers=h or sess(att), data={"reason": reason}, files={"file": ("p.jpg", data, "image/jpeg")})

    r = up()
    assert r.status_code == 201 and r.json()["reason"] == "start"
    sid = r.json()["id"]
    assert up(b"not an image").json()["error"]["code"] == "bad_image"
    assert up(b"").json()["error"]["code"] == "empty_snapshot"
    assert up(reason="weird").status_code == 422
    assert up(h={"X-Attempt-Session": "wrong"}).status_code == 409  # a replaced window cannot add pictures
    got = admin.get(f"/api/snapshots/{sid}/file")
    assert got.status_code == 200 and got.content == JPEG and got.headers["content-type"] == "image/jpeg"
    assert [x["id"] for x in admin.get(f"/api/schedules/{s['id']}/snapshots").json()] == [sid]
    assert ap.get(f"/api/snapshots/{sid}/file").status_code == 404  # the applicant cannot fetch it back
    assert ap.get(f"/api/schedules/{s['id']}/snapshots").status_code == 404
    unassigned = recruiter(admin, "sn@solidpro-test.com", perms=("schedule_tests",))
    assert unassigned.get(f"/api/snapshots/{sid}/file").status_code == 404
    with SessionLocal() as db:
        assert db.scalars(select(AuditLog).where(AuditLog.action == "snapshots.viewed")).all()


def test_snapshot_count_and_size_are_capped(admin, monkeypatch):
    from app.core.config import get_settings
    monkeypatch.setattr(get_settings(), "max_snapshots_per_attempt", 2)
    monkeypatch.setattr(get_settings(), "max_snapshot_kb", 1)
    o, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a)
    att = accepted_start(ap, s)
    url = f"/api/attempts/{att['id']}/snapshots"

    def post(d):
        return ap.post(url, headers=sess(att), data={"reason": "periodic"}, files={"file": ("p.jpg", d, "image/jpeg")})

    assert post(b"\xff\xd8\xff" + b"\x00" * 2000).status_code == 413
    assert post(JPEG).status_code == 201 and post(JPEG).status_code == 201
    assert post(JPEG).json()["error"]["code"] == "snapshot_limit"


# ------------------------------------------------------------------ writing section

def test_writing_section_is_generated_limited_saved_and_scored_by_a_person(case):
    admin, ap, a, d, s = case
    sec = [x for x in admin.get(f"/api/assessments/{d['id']}").json()["sections"] if x["kind"] == "writing"]
    assert sec and sec[0]["title"] == "Writing" and sec[0]["questions"][0]["q_type"] in ("essay", "email")
    att = accepted_start(ap, s)
    w = qs(att, "writing")[0]
    assert w["text"] and w["options"] is None and (w["min_words"], w["max_words"]) == (50, 100) and w["text_answer"] is None
    url, h = f"/api/attempts/{att['id']}/answers", sess(att)
    put = lambda text, seq, **kw: ap.put(url, headers=h, json={"answers": [{"question_id": w["id"], "text": text, "seq": seq, **kw}]})  # noqa: E731
    over = put(" ".join(["word"] * 101), 1)
    assert over.status_code == 422 and over.json()["error"]["code"] == "too_many_words"
    assert put("x", 2, selected_index=0).status_code == 422  # a written question has no options
    essay = " ".join(["word"] * 60)
    assert put(essay, 3).status_code == 200
    assert put("stale draft", 2).status_code == 200  # out of order: ignored
    assert [x for x in qs(ap.get(f"/api/attempts/{att['id']}").json(), "writing")][0]["text_answer"] == essay
    assert ap.post(f"/api/attempts/{att['id']}/submit", headers=h).status_code == 200
    ev = admin.get(f"/api/evaluations/{admin.get(f'/api/schedules/{s['id']}').json()['evaluation_id']}").json()
    item = [i for g in ev["groups"] if g["kind"] == "writing" for i in g["items"]][0]
    assert item["writing"]["words"] == 60 and item["writing"]["text"] == essay and item["final_marks"] is None and item["needs_review"]
    assert ev["blockers"]  # cannot be finalised until a person has scored it
    r = admin.post(f"/api/evaluations/{ev['id']}/items/{item['id']}/override", json={"marks": 7, "reason": "Clear and well organised"})
    assert r.status_code == 200
    again = admin.get(f"/api/evaluations/{ev['id']}").json()
    assert [i for g in again["groups"] if g["kind"] == "writing" for i in g["items"]][0]["final_marks"] == 7


def test_an_empty_writing_answer_scores_zero_without_needing_review(case):
    admin, ap, a, d, s = case
    att = accepted_start(ap, s)
    assert ap.post(f"/api/attempts/{att['id']}/submit", headers=sess(att)).status_code == 200
    ev = admin.get(f"/api/evaluations/{admin.get(f'/api/schedules/{s['id']}').json()['evaluation_id']}").json()
    item = [i for g in ev["groups"] if g["kind"] == "writing" for i in g["items"]][0]
    assert item["unanswered"] and item["final_marks"] == 0 and not item["needs_review"]


def test_writing_can_be_switched_off_and_added_by_hand(admin):
    o, ap, a = approved_app(admin)
    d = generate(admin, a["id"], writing_count=0)
    assert not [x for x in admin.get(f"/api/assessments/{d['id']}").json()["sections"] if x["kind"] == "writing"]
    bad = admin.post(f"/api/assessments/{d['id']}/questions", json={"section": "writing", "text": "Write about your best day at work.", "options": ["a", "b"], "correct_index": 0})
    assert bad.status_code == 422
    ok = admin.post(f"/api/assessments/{d['id']}/questions", json={"section": "writing", "text": "Write an email asking for feedback on your report.", "q_type": "email", "marks": 5})
    assert ok.status_code == 201
    w = [x for x in ok.json()["sections"] if x["kind"] == "writing"]
    assert w and w[0]["questions"][0]["q_type"] == "email" and w[0]["questions"][0]["marks"] == 5
    short = admin.post(f"/api/assessments/{d['id']}/questions", json={"section": "writing", "text": "Too short", "q_type": "essay"})
    assert short.status_code == 422


def test_missing_recording_file_is_a_clear_404_not_a_server_error(admin):
    import os
    from app.models import AttemptRecording
    o, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a)
    att = accepted_start(ap, s)
    rs = qs(att, "repeat_sentence")[0]
    ap.post(f"/api/attempts/{att['id']}/questions/{rs['id']}/play", headers=sess(att))
    rid = ap.post(f"/api/attempts/{att['id']}/questions/{rs['id']}/recording", headers=sess(att), files={"file": ("r.webm", AUDIO, "audio/webm")}).json()["id"]
    assert admin.get(f"/api/recordings/{rid}/file").status_code == 200
    with SessionLocal() as db:
        name = db.get(AttemptRecording, rid).stored_name
    from app.services import storage_service
    os.remove(storage_service.path_for(name))
    r = admin.get(f"/api/recordings/{rid}/file")
    assert r.status_code == 404 and r.json()["error"]["code"] == "recording_file_missing"


def test_relative_upload_dir_is_anchored_to_the_backend_folder_and_old_files_are_still_found(tmp_path, monkeypatch):
    from app.core.config import get_settings
    from app.services import storage_service
    monkeypatch.setattr(get_settings(), "upload_dir", "./hireai-anchor-test")
    elsewhere = tmp_path / "launch"
    elsewhere.mkdir()
    monkeypatch.chdir(elsewhere)
    root = storage_service._root()
    try:
        assert root == (storage_service.BACKEND_DIR / "hireai-anchor-test").resolve()  # not the launch folder
        name = storage_service.save_bytes(b"new")
        assert storage_service.path_for(name).parent == root
        legacy = elsewhere / "hireai-anchor-test"
        legacy.mkdir()
        (legacy / "abc123").write_bytes(b"old")  # saved by an older version that used the launch folder
        assert storage_service.path_for("abc123").read_bytes() == b"old"
    finally:
        storage_service.delete(name)
        for p in root.glob("*"):
            p.unlink()
        root.rmdir()


def test_wav_recordings_are_stored_and_served_as_audio_wav(admin):
    """The test page now records plain 16 kHz WAV (plays in every browser); the server must keep it intact."""
    import struct
    pcm = b"\x00\x10" * 3200
    wav = b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, 16000, 32000, 2, 16) + b"data" + struct.pack("<I", len(pcm)) + pcm
    o, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a)
    att = accepted_start(ap, s)
    rs = qs(att, "repeat_sentence")[0]
    ap.post(f"/api/attempts/{att['id']}/questions/{rs['id']}/play", headers=sess(att))
    up = ap.post(f"/api/attempts/{att['id']}/questions/{rs['id']}/recording", headers=sess(att), files={"file": ("answer.wav", wav, "audio/wav")}, data={"duration_ms": "200"})
    assert up.status_code in (200, 201), up.text
    r = admin.get(f"/api/recordings/{up.json()['id']}/file")
    assert r.status_code == 200 and r.content == wav and r.headers["content-type"] == "audio/wav"


def test_page_reloads_are_counted_and_shown_with_the_evaluation(admin):
    o, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a)
    att = accepted_start(ap, s)
    r = ap.post(f"/api/attempts/{att['id']}/events", headers=sess(att), json={"events": [{"kind": "page_reload"}, {"kind": "tab_hidden"}, {"kind": "page_reload"}]})
    assert r.status_code in (200, 201, 204), r.text
    assert admin.get(f"/api/schedules/{s['id']}").json()["monitoring"]["reloads"] == 2
    assert ap.post(f"/api/attempts/{att['id']}/submit", headers=sess(att)).status_code == 200
    eid = admin.get(f"/api/schedules/{s['id']}").json()["evaluation_id"]
    m = admin.get(f"/api/evaluations/{eid}").json()["monitoring"]
    assert m["reloads"] == 2 and m["tab_switches"] == 1


def test_reschedule_can_still_be_requested_after_the_window_opens_until_the_test_is_started(admin):
    _, ap, a = approved_app(admin)
    publish(admin, a)
    s = make_schedule(admin, a, start=-1, end=3)  # the window is open right now
    inv = ap.get(f"/api/test-invitations/{s['id']}").json()
    assert inv["can_request_reschedule"] is True
    r = ap.post(f"/api/test-invitations/{s['id']}/reschedule", json={"reason": "My internet is down today", "preferred_start": iso(30)})
    assert r.status_code == 201 and r.json()["reschedules"][0]["status"] == "pending"
