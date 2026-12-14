from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg.errors import UndefinedColumn
from sqlalchemy.exc import ProgrammingError

from app.core.errors import register_error_handlers


def test_health_reports_whether_the_database_is_up_to_date(client):
    body = client.get("/api/health").json()
    assert body["status"] == "ok"
    assert body["schema"] == "ok"  # "outdated" means `alembic upgrade head` has not been run


def test_a_database_behind_the_code_gives_a_clear_503_not_a_vague_500():
    app = FastAPI()
    register_error_handlers(app)

    @app.get("/boom")
    def boom():
        raise ProgrammingError("select x", {}, UndefinedColumn("column assessments.writing_count does not exist"))

    r = TestClient(app, raise_server_exceptions=False).get("/boom")
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "database_outdated"
    assert "alembic upgrade head" in r.json()["error"]["message"]
