from sqlalchemy import select

from app.api.routes.notifications import latest_notification_id, new_notifications
from app.database import SessionLocal
from app.models import Notification, User
from tests.conftest import ADMIN_EMAIL


def test_stream_requires_sign_in(client):
    assert client.get("/api/notifications/stream").status_code == 401


def test_new_notifications_only_returns_newer_ones_for_that_user():
    with SessionLocal() as db:
        uid = db.scalar(select(User.id).where(User.email == ADMIN_EMAIL))
        other = Notification(user_id=uid, type="t", title="one", message="m")
        db.add(other)
        db.commit()
        first = other.id
        second = Notification(user_id=uid, type="t", title="two", message="m")
        db.add(second)
        db.commit()
        second_id = second.id
    items, last, unread = new_notifications(uid, first)
    assert [i["title"] for i in items] == ["two"]
    assert last == second_id and unread >= 2
    assert new_notifications(uid, last)[0] == []
    assert latest_notification_id(uid) == second_id
    assert new_notifications(uid + 999, 0)[0] == []  # never leaks another user's notifications
