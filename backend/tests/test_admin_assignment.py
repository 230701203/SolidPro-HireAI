"""Admins can promote active employees to administrator (and take it back)."""

from app.database import SessionLocal
from app.models import AuditLog
from sqlalchemy import select

from tests.conftest import approved_employee, login, new_client, register


def user_id(admin, email):
    r = admin.get("/api/users", params={"search": email})
    return next(u["id"] for u in r.json()["items"] if u["email"] == email)


def test_promoted_employee_gets_admin_access_after_signing_in_again(admin):
    emp = approved_employee(admin, "boss@solidpro-test.com", perms=())
    assert emp.get("/api/employees").status_code == 403  # an employee cannot reach admin screens
    uid = user_id(admin, "boss@solidpro-test.com")
    r = admin.post(f"/api/users/{uid}/make-admin")
    assert r.status_code == 200 and r.json()["role"] == "admin"
    assert emp.get("/api/auth/me").status_code == 401  # old session ended so the new role is picked up cleanly
    assert login(emp, "boss@solidpro-test.com").json()["role"] == "admin"
    assert emp.get("/api/employees").status_code == 200
    # recorded and notified
    with SessionLocal() as db:
        assert db.scalar(select(AuditLog).where(AuditLog.action == "user.made_admin", AuditLog.entity_id == str(uid))) is not None
    n = emp.get("/api/notifications").json()
    items = n["items"] if isinstance(n, dict) else n
    assert any(x["type"] == "role_changed" for x in items)


def test_only_active_employees_can_be_promoted(admin):
    # pending employee
    c = new_client()
    assert register(c, "pending@solidpro-test.com", name="Pen Ding", mobile=None).status_code == 201
    uid = user_id(admin, "pending@solidpro-test.com")
    assert admin.post(f"/api/users/{uid}/make-admin").status_code == 409
    # applicant
    from tests.conftest import applicant_client
    applicant_client("someone@gmail.com")
    aid = user_id(admin, "someone@gmail.com")
    assert admin.post(f"/api/users/{aid}/make-admin").status_code == 409
    # suspended employee
    approved_employee(admin, "sus@solidpro-test.com", perms=())
    sid = user_id(admin, "sus@solidpro-test.com")
    assert admin.patch(f"/api/users/{sid}/status", json={"status": "suspended"}).status_code == 200
    assert admin.post(f"/api/users/{sid}/make-admin").status_code == 409
    assert admin.post("/api/users/99999/make-admin").status_code == 404


def test_cannot_promote_yourself_or_an_existing_admin(admin):
    me = admin.get("/api/auth/me").json()["id"]
    assert admin.post(f"/api/users/{me}/make-admin").status_code == 409
    approved_employee(admin, "two@solidpro-test.com", perms=())
    uid = user_id(admin, "two@solidpro-test.com")
    assert admin.post(f"/api/users/{uid}/make-admin").status_code == 200
    assert admin.post(f"/api/users/{uid}/make-admin").status_code == 409


def test_non_admins_cannot_assign_admins(admin):
    emp = approved_employee(admin, "plain@solidpro-test.com", perms=("review_applications",))
    other = approved_employee(admin, "other@solidpro-test.com", perms=())
    oid = user_id(admin, "other@solidpro-test.com")
    assert emp.post(f"/api/users/{oid}/make-admin").status_code == 403
    assert emp.post(f"/api/users/{oid}/remove-admin").status_code == 403
    del other


def test_remove_admin_returns_to_employee_and_protects_yourself(admin):
    approved_employee(admin, "temp@solidpro-test.com", perms=("review_applications",))
    uid = user_id(admin, "temp@solidpro-test.com")
    assert admin.post(f"/api/users/{uid}/make-admin").status_code == 200
    r = admin.post(f"/api/users/{uid}/remove-admin")
    assert r.status_code == 200 and r.json()["role"] == "employee"
    assert admin.post(f"/api/users/{uid}/remove-admin").status_code == 409  # no longer an admin
    me_id = admin.get("/api/auth/me").json()["id"]
    assert admin.post(f"/api/users/{me_id}/remove-admin").status_code == 409  # not yourself
    # their earlier permissions come back unchanged
    detail = admin.get(f"/api/employees/{uid}").json()
    assert detail["permissions"] == ["review_applications"]
