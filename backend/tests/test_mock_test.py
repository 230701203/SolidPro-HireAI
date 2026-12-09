"""Mock test: a practice run for applicants that scores only and stores nothing."""

from tests.conftest import applicant_client, new_client
from tests.test_scheduling import seed_bank  # noqa: F401  (autouse fixture that loads the starter question bank)


def test_mock_test_is_for_applicants_scores_only_and_stores_nothing(admin):
    me = applicant_client("mock.one@gmail.com", complete=False, resume=False)
    t = me.get("/api/mock-test").json()
    assert t["record_seconds"] > 0 and len(t["sentences"]) == 2
    assert {q["section"] for q in t["questions"]} == {"mcq", "aptitude"}
    assert all(set(q) == {"id", "section", "text", "options"} for q in t["questions"])  # no answer key is ever sent
    ids = [q["id"] for q in t["questions"]]
    none = me.post("/api/mock-test/score", json={"answers": {}}).json()
    assert none["score"] == 0 and none["total"] == 0
    r = me.post("/api/mock-test/score", json={"answers": {i: 0 for i in ids}}).json()
    assert r["total"] == len(ids) and 0 <= r["score"] <= r["total"]
    assert set(r["sections"]) == {"mcq", "aptitude"} and r["sections"]["mcq"]["total"] == 4
    assert me.post("/api/mock-test/score", json={"answers": {"zzz": 0}}).status_code == 422
    assert me.post("/api/mock-test/score", json={"answers": {"a999999999": 0}}).status_code == 422
    # staff and signed-out users cannot use it
    assert admin.get("/api/mock-test").status_code == 403
    assert new_client().get("/api/mock-test").status_code == 401


def test_the_right_answers_score_full_marks(admin):
    from app.database import SessionLocal
    from app.models import BankQuestion
    me = applicant_client("mock.two@gmail.com", complete=False, resume=False)
    t = me.get("/api/mock-test").json()
    from app.services.mock_test_service import MCQ_POOL
    keys = {m[0]: m[3] for m in MCQ_POOL}
    with SessionLocal() as db:
        for q in t["questions"]:
            keys.setdefault(q["id"], db.get(BankQuestion, int(q["id"][1:])).correct_index if q["id"].startswith("a") else 0)
    r = me.post("/api/mock-test/score", json={"answers": {q["id"]: keys[q["id"]] for q in t["questions"]}}).json()
    assert r["score"] == r["total"] == len(t["questions"])
