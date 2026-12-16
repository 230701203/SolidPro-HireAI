from app.database import SessionLocal
from app.models import AccountStatus, User
from tests.conftest import applicant_client, approved_employee, make_admin_client, make_opening, recruiter, user_id


def _send(c, to, body="hello"):
    return c.post("/api/chat/messages", json={"recipient_id": to, "body": body})


def test_chat_rules_between_applicants_employees_and_admins():
    admin = make_admin_client()
    emp = recruiter(admin, "chat-emp@solidpro-test.com")
    emp2 = approved_employee(admin, "chat-emp2@solidpro-test.com", perms=("review_applications",))
    o = make_opening(emp, title="Chat Role")
    ap = applicant_client("chatter@gmail.com")
    other_ap = applicant_client("chatter2@gmail.com")
    ap.post("/api/applications", json={"opening_id": o["id"]})
    a_id, e_id, e2_id, ad_id, oa_id = user_id(ap), user_id(emp), user_id(emp2), user_id(admin), user_id(other_ap)

    # Applicants: admins yes, employees not first, other applicants never.
    assert [p["role"] for p in ap.get("/api/chat/contacts").json()] == ["admin"]
    assert _send(ap, e_id).status_code == 403
    assert _send(ap, oa_id).status_code == 403
    assert _send(ap, a_id).status_code == 403
    r = _send(ap, ad_id, "  Hi admin  ")
    assert r.status_code == 201 and r.json()["body"] == "Hi admin" and r.json()["mine"] is True
    assert _send(ap, ad_id, "   ").status_code == 422
    assert _send(ap, ad_id, "x" * 2001).status_code == 422

    # Employee writes first to an applicant of their opening; then the applicant may reply. Others can't.
    assert _send(emp2, a_id).status_code == 403  # not assigned to that opening
    assert _send(emp, a_id, "Please send your portfolio").status_code == 201
    assert _send(ap, e_id, "Sure, tomorrow").status_code == 201
    assert _send(emp, oa_id).status_code == 403  # that applicant never applied to this employee's opening

    # Staff talk to each other freely; the admin can write to any applicant.
    assert _send(emp, ad_id).status_code == 201 and _send(admin, e2_id).status_code == 201
    assert _send(admin, oa_id, "Welcome").status_code == 201

    # Unread, reading, and privacy.
    convs = ap.get("/api/chat/conversations").json()
    assert {c["other"]["full_name"] for c in convs} and all(c["can_reply"] for c in convs)
    admin_conv = next(c for c in admin.get("/api/chat/conversations").json() if c["other"]["user_id"] == a_id)
    assert admin_conv["unread"] == 1 and admin.get("/api/chat/unread-count").json()["count"] >= 2
    msgs = admin.get(f"/api/chat/conversations/{admin_conv['id']}/messages").json()
    assert [m["body"] for m in msgs] == ["Hi admin"] and msgs[0]["mine"] is False
    assert admin.post(f"/api/chat/conversations/{admin_conv['id']}/read").status_code == 200
    assert next(c for c in admin.get("/api/chat/conversations").json() if c["id"] == admin_conv["id"])["unread"] == 0
    assert other_ap.get(f"/api/chat/conversations/{admin_conv['id']}/messages").status_code == 404
    assert admin.get(f"/api/chat/conversations/{admin_conv['id']}/messages", params={"after_id": msgs[-1]["id"]}).json() == []

    # An applicant who has not been messaged by an employee sees that employee as blocked once the thread exists only via admin.
    info = other_ap.get(f"/api/chat/with/{e_id}").json()
    assert info["can_write"] is False and info["conversation_id"] is None


def test_admin_can_message_any_user_even_an_inactive_one():
    admin = make_admin_client()
    emp = recruiter(admin, "chat-any@solidpro-test.com")
    ap = applicant_client("chat-any@gmail.com")
    a_id, e_id = user_id(ap), user_id(emp)
    with SessionLocal() as db:
        db.get(User, a_id).status = AccountStatus.SUSPENDED
        db.commit()

    listed = {p["user_id"]: p for p in admin.get("/api/chat/contacts").json()}  # no search needed
    assert listed[a_id]["active"] is False and listed[e_id]["active"] is True
    assert _send(admin, a_id).status_code == 201
    assert _send(emp, a_id).status_code == 403
    assert a_id not in [p["user_id"] for p in emp.get("/api/chat/contacts", params={"search": "chat-any"}).json()]
