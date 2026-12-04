from datetime import timedelta

from sqlalchemy import select

from app.database import SessionLocal
from app.models import EmailLog, Referral
from app.models.base import utcnow
from tests.conftest import (
    REGISTRATION_EDUCATION,
    applicant_client,
    approved_employee,
    login,
    make_opening,
    new_client,
    recruiter,
    verify,
)


def _token(link: str) -> str:
    return link.rsplit("/refer/", 1)[1]


def _expire(referral_id: int):
    with SessionLocal() as db:
        r = db.get(Referral, referral_id)
        r.expires_at = utcnow() - timedelta(minutes=1)
        db.commit()


def test_any_employee_can_share_any_open_job_by_link(admin):
    rec = recruiter(admin)
    opening = make_opening(rec)
    plain = approved_employee(admin, "plain@solidpro-test.com", perms=())  # no permissions, not assigned
    jobs = plain.get("/api/referrals/shareable-openings").json()
    assert [j["id"] for j in jobs] == [opening["id"]]
    r = plain.post("/api/referrals", json={"opening_id": opening["id"]})
    assert r.status_code == 201, r.text
    body = r.json()
    assert "/refer/" in body["link"] and body["emailed"] is False
    assert 2.9 < (_parse(body["expires_at"]) - utcnow()).total_seconds() / 86400 <= 3.0


def _parse(ts: str):
    from datetime import datetime
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))


def test_cannot_share_draft_or_closed_job_and_applicants_cannot_refer(admin):
    rec = recruiter(admin)
    draft = make_opening(rec, publish=False)
    assert admin.post("/api/referrals", json={"opening_id": draft["id"]}).status_code == 409
    app_c = applicant_client("a@gmail.com", complete=False, resume=False)
    assert app_c.post("/api/referrals", json={}).status_code == 403
    assert new_client().post("/api/referrals", json={}).status_code == 401


def test_email_invite_sends_mail_and_rules(admin):
    opening = make_opening(admin)
    r = admin.post("/api/referrals", json={"opening_id": opening["id"], "email": "friend@gmail.com", "name": "Fran", "note": "Great team"})
    assert r.status_code == 201, r.text
    assert r.json()["emailed"] is True
    with SessionLocal() as db:
        log = db.scalars(select(EmailLog).where(EmailLog.to_email == "friend@gmail.com")).one()
    assert log.template == "referral_invite" and "Great team" in log.body_text and "3 days" in log.body_text
    assert _token(r.json()["link"]) in log.body_text

    dup = admin.post("/api/referrals", json={"opening_id": opening["id"], "email": "friend@gmail.com"})
    assert dup.status_code == 409 and dup.json()["error"]["code"] == "referral_exists"
    assert admin.post("/api/referrals", json={"opening_id": opening["id"], "email": "admin@solidpro-test.com"}).status_code == 422
    assert admin.post("/api/referrals", json={"opening_id": opening["id"], "email": "x@solidpro-test.com"}).status_code in (201, 422)
    assert admin.post("/api/referrals", json={"opening_id": opening["id"], "email": "not-an-email"}).status_code == 422

    # After expiry a fresh invite is allowed again.
    _expire(r.json()["id"])
    assert admin.post("/api/referrals", json={"opening_id": opening["id"], "email": "friend@gmail.com"}).status_code == 201


def test_public_landing_states(admin):
    opening = make_opening(admin)
    c = admin.post("/api/referrals", json={"opening_id": opening["id"], "name": "Sam"}).json()
    tok = _token(c["link"])
    anon = new_client()
    v = anon.get(f"/api/referrals/public/{tok}").json()
    assert v["state"] == "valid" and v["opening"]["title"] == opening["title"] and v["referrer_name"]
    assert anon.get("/api/referrals/public/not-a-real-token-123").json()["state"] == "invalid"
    _expire(c["id"])
    assert anon.get(f"/api/referrals/public/{tok}").json()["state"] == "expired"


def test_register_with_link_attributes_and_apply_tags_application(admin):
    opening = make_opening(admin)
    link = admin.post("/api/referrals", json={"opening_id": opening["id"]}).json()["link"]
    c = new_client()
    r = c.post("/api/auth/register", json={"full_name": "New Person", "email": "new@gmail.com", "password": "Str0ngPassw0rd!", "mobile": "+919876543210", "accept_terms": True, "education": REGISTRATION_EDUCATION, "referral_token": _token(link)})
    assert r.status_code == 201, r.text
    assert verify(c, "new@gmail.com").status_code == 200 and login(c, "new@gmail.com").status_code == 200

    mine = admin.get("/api/referrals").json()["items"]
    assert mine[0]["status"] == "registered" and mine[0]["referee_name"] == "New Person"

    # complete the profile + resume and apply
    from tests.conftest import PROFILE, make_pdf
    assert c.put("/api/applicants/profile", json=PROFILE).status_code == 200
    assert c.post("/api/applicants/resumes", files={"file": ("r.pdf", make_pdf(), "application/pdf")}).status_code == 201
    a = c.post("/api/applications", json={"opening_id": opening["id"]})
    assert a.status_code == 201, a.text
    assert a.json()["referred_by"] is None  # the applicant never sees who referred them

    mine = admin.get("/api/referrals").json()["items"]
    assert mine[0]["status"] == "applied" and mine[0]["application_id"] == a.json()["id"]
    staff_view = admin.get(f"/api/applications/{a.json()['id']}").json()
    assert staff_view["referred_by"] == "Test Admin"
    listing = admin.get("/api/applications").json()["items"]
    assert listing[0]["referred_by"] == "Test Admin"
    assert c.get("/api/applications").json()["items"][0]["referred_by"] is None
    # the referrer was notified about the registration and the application
    notes = [n["type"] for n in admin.get("/api/notifications").json()["items"]]
    assert "referral_registered" in notes and "referral_applied" in notes


def test_expired_or_used_link_does_not_block_registration_and_is_single_use(admin):
    opening = make_opening(admin)
    created = admin.post("/api/referrals", json={"opening_id": opening["id"]}).json()
    _expire(created["id"])
    c = new_client()
    r = c.post("/api/auth/register", json={"full_name": "Late Person", "email": "late@gmail.com", "password": "Str0ngPassw0rd!", "mobile": "+919876543210", "accept_terms": True, "education": REGISTRATION_EDUCATION, "referral_token": _token(created["link"])})
    assert r.status_code == 201
    assert admin.get("/api/referrals").json()["items"][0]["status"] == "expired"

    fresh = admin.post("/api/referrals", json={"opening_id": opening["id"]}).json()
    first = applicant_client("one@gmail.com", complete=False, resume=False)
    assert first.post("/api/referrals/claim", json={"token": _token(fresh["link"])}).status_code == 200
    assert first.post("/api/referrals/claim", json={"token": _token(fresh["link"])}).status_code == 200  # idempotent
    second = applicant_client("two@gmail.com", complete=False, resume=False)
    r = second.post("/api/referrals/claim", json={"token": _token(fresh["link"])})
    assert r.status_code == 409 and r.json()["error"]["code"] == "referral_claimed"
    r = second.post("/api/referrals/claim", json={"token": _token(created["link"])})
    assert r.status_code == 410


def test_existing_applicant_can_claim_and_cannot_claim_after_applying(admin):
    opening = make_opening(admin)
    c = applicant_client("exist@gmail.com")
    assert c.post("/api/applications", json={"opening_id": opening["id"]}).status_code == 201
    link = admin.post("/api/referrals", json={"opening_id": opening["id"]}).json()["link"]
    r = c.post("/api/referrals/claim", json={"token": _token(link)})
    assert r.status_code == 409 and r.json()["error"]["code"] == "already_applied"
    # Inviting someone who already applied is refused up front.
    assert admin.post("/api/referrals", json={"opening_id": opening["id"], "email": "exist@gmail.com"}).status_code == 409


def test_revoke_scoping_and_listing(admin):
    opening = make_opening(admin)
    emp = approved_employee(admin, "e1@solidpro-test.com", perms=())
    other = approved_employee(admin, "e2@solidpro-test.com", perms=())
    created = emp.post("/api/referrals", json={"opening_id": opening["id"]}).json()
    assert other.get("/api/referrals").json()["total"] == 0  # employees only see their own
    assert other.post(f"/api/referrals/{created['id']}/revoke").status_code == 404
    assert admin.get("/api/referrals?scope=all").json()["total"] == 1
    assert other.get("/api/referrals?scope=all").json()["total"] == 0  # scope=all is admin-only
    assert emp.post(f"/api/referrals/{created['id']}/revoke").status_code == 204
    assert emp.get("/api/referrals?status=revoked").json()["total"] == 1
    anon = new_client()
    assert anon.get(f"/api/referrals/public/{_token(created['link'])}").json()["state"] == "revoked"
    app_c = applicant_client("late2@gmail.com", complete=False, resume=False)
    assert app_c.post("/api/referrals/claim", json={"token": _token(created["link"])}).status_code == 404


def test_general_invite_without_opening(admin):
    r = admin.post("/api/referrals", json={"email": "gen@gmail.com", "name": "Gen"})
    assert r.status_code == 201
    v = new_client().get(f"/api/referrals/public/{_token(r.json()['link'])}").json()
    assert v["state"] == "valid" and v["opening"] is None
