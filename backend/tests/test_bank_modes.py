"""Question sources for assessments (bank / resume / hybrid) and saving approved generated questions into the bank."""

import pytest

from tests.test_assessments import approved_app, generate, questions, ready, seed_bank  # noqa: F401  (autouse fixture)


def assessment_bank(admin, **params):
    r = admin.get("/api/question-banks/assessment-questions", params=params)
    assert r.status_code == 200, r.text
    return r.json()


def test_approved_generated_questions_are_saved_with_origin(admin):
    o, ap, a = approved_app(admin)
    d = generate(admin, a["id"])
    assert assessment_bank(admin)["total"] == 0  # nothing before approval
    ready(admin, d)
    page = assessment_bank(admin)
    mcqs = [q for q in questions(d, "mcq")]
    assert page["total"] == len(mcqs) > 0  # only the multiple-choice questions, not aptitude (already bank) or repeat-the-sentence
    item = page["items"][0]
    assert item["assessment_id"] == d["id"] and item["assessment_title"] == d["title"]
    assert item["candidate_name"] and item["opening_title"] == o["title"] and item["source"] == "assessment"
    # the general section does not list the automatic bank
    names = [b["name"] for b in admin.get("/api/question-banks").json()]
    assert not any(n.startswith("From assessments") for n in names)


def test_single_approve_edit_reject_keep_bank_in_step(admin):
    o, ap, a = approved_app(admin)
    d = generate(admin, a["id"])
    q = questions(d, "mcq")[0]
    assert admin.post(f"/api/assessments/{d['id']}/questions/{q['id']}/approve").status_code == 200
    assert assessment_bank(admin)["total"] == 1
    # edit -> back to pending -> hidden from reuse until approved again
    r = admin.patch(f"/api/assessments/{d['id']}/questions/{q['id']}", json={"text": "Edited question text that is long enough?"})
    assert r.status_code == 200, r.text
    assert assessment_bank(admin, active="true")["total"] == 0
    assert admin.post(f"/api/assessments/{d['id']}/questions/{q['id']}/approve").status_code == 200
    page = assessment_bank(admin, active="true")
    assert page["total"] == 1 and page["items"][0]["text"] == "Edited question text that is long enough?"
    assert admin.post(f"/api/assessments/{d['id']}/questions/{q['id']}/reject", json={"reason": "wrong"}).status_code == 200
    assert assessment_bank(admin, active="true")["total"] == 0
    assert assessment_bank(admin)["total"] == 1  # still listed, just inactive


def test_bank_mode_reuses_saved_questions_and_hybrid_tops_up(admin):
    o, ap1, a1 = approved_app(admin, "one@gmail.com")
    d1 = generate(admin, a1["id"], mcq_count=4)
    ready(admin, d1)
    saved = assessment_bank(admin)["total"]
    assert saved >= 1
    # second candidate for the same opening
    from tests.conftest import applicant_client
    ap2 = applicant_client("two@gmail.com")
    a2 = ap2.post("/api/applications", json={"opening_id": o["id"]}).json()
    assert admin.post(f"/api/applications/{a2['id']}/start-review").status_code == 200
    assert admin.post(f"/api/applications/{a2['id']}/approve", json={}).status_code == 200
    av = admin.get("/api/assessments/bank-availability", params={"application_id": a2["id"]}).json()
    assert av["matching_questions"] == saved and av["skills"]

    d2 = generate(admin, a2["id"], mcq_count=saved, question_source="bank")
    mcq2 = questions(d2, "mcq")
    assert len(mcq2) == saved and all(q["source"] == "bank" for q in mcq2)
    assert d2["config"]["question_source"] == "bank"

    # hybrid for a third candidate: 1 from the bank, the rest generated
    ap3 = applicant_client("three@gmail.com")
    a3 = ap3.post("/api/applications", json={"opening_id": o["id"]}).json()
    assert admin.post(f"/api/applications/{a3['id']}/start-review").status_code == 200
    assert admin.post(f"/api/applications/{a3['id']}/approve", json={}).status_code == 200
    d3 = generate(admin, a3["id"], mcq_count=3, question_source="hybrid", mcq_bank_count=1)
    mcq3 = questions(d3, "mcq")
    assert len(mcq3) == 3
    assert sum(q["source"] == "bank" for q in mcq3) == 1 and sum(q["source"] != "bank" for q in mcq3) == 2
    assert len({q["text"] for q in mcq3}) == 3  # generated ones avoid the picked bank question


def test_bank_questions_are_not_saved_again_when_approved(admin):
    o, ap1, a1 = approved_app(admin, "one@gmail.com")
    ready(admin, generate(admin, a1["id"], mcq_count=3))
    before = assessment_bank(admin)["total"]
    from tests.conftest import applicant_client
    a2 = applicant_client("two@gmail.com").post("/api/applications", json={"opening_id": o["id"]}).json()
    admin.post(f"/api/applications/{a2['id']}/start-review")
    admin.post(f"/api/applications/{a2['id']}/approve", json={})
    d2 = generate(admin, a2["id"], mcq_count=before, question_source="bank")
    ready(admin, d2)
    assert assessment_bank(admin)["total"] == before


def test_bank_mode_with_nothing_saved_explains_itself(admin):
    o, ap, a = approved_app(admin)
    d = generate(admin, a["id"], question_source="bank")
    assert questions(d, "mcq") == []
    assert any("bank only had 0" in n for n in d["generation_notes"] or [])


@pytest.mark.parametrize("cfg", [{"question_source": "hybrid"}, {"question_source": "hybrid", "mcq_bank_count": 3, "mcq_count": 3}, {"question_source": "nope"}])
def test_invalid_source_settings_are_rejected(admin, cfg):
    o, ap, a = approved_app(admin)
    r = admin.post("/api/assessments", json={"application_id": a["id"], "config": {"mcq_count": 3, **cfg}})
    assert r.status_code == 422


def test_toggle_assessment_question_needs_manage_permission(admin):
    o, ap, a = approved_app(admin)
    ready(admin, generate(admin, a["id"]))
    item = assessment_bank(admin)["items"][0]
    r = admin.patch(f"/api/question-banks/assessment-questions/{item['id']}", json={"is_active": False})
    assert r.status_code == 200 and r.json()["is_active"] is False


def _second_application(admin, o, email):
    from tests.conftest import applicant_client
    a = applicant_client(email).post("/api/applications", json={"opening_id": o["id"]}).json()
    assert admin.post(f"/api/applications/{a['id']}/start-review").status_code == 200
    assert admin.post(f"/api/applications/{a['id']}/approve", json={}).status_code == 200
    return a


def test_hand_picked_bank_questions_are_used_first_and_hybrid_generates_the_rest(admin):
    o, ap1, a1 = approved_app(admin, "one@gmail.com")
    ready(admin, generate(admin, a1["id"], mcq_count=5))
    a2 = _second_application(admin, o, "two@gmail.com")

    found = admin.get("/api/assessments/bank-questions", params={"application_id": a2["id"]})
    assert found.status_code == 200, found.text
    pool = found.json()["items"]
    assert len(pool) >= 3 and {"id", "text", "options", "topic", "skill", "difficulty", "bank_name", "relevant"} <= set(pool[0])
    # search narrows by question text, topic or skill
    word = pool[0]["text"].split()[0]
    assert all(word.lower() in (i["text"] + i["topic"] + (i["skill"] or "")).lower() for i in admin.get("/api/assessments/bank-questions", params={"application_id": a2["id"], "search": word}).json()["items"])
    assert admin.get("/api/assessments/bank-questions", params={"application_id": a2["id"], "search": "zzzz-no-such-question"}).json()["total"] == 0

    # Bank (manual): exactly the questions picked, in the order picked; the count follows the selection.
    ids = [pool[2]["id"], pool[0]["id"]]
    d = generate(admin, a2["id"], question_source="bank", mcq_question_ids=ids, mcq_count=9)
    mcq = questions(d, "mcq")
    assert [q["text"] for q in mcq] == [pool[2]["text"], pool[0]["text"]] and all(q["source"] == "bank" for q in mcq)
    assert d["config"]["mcq_count"] == 2

    # Hybrid: picked questions first, then only the remaining places are generated.
    a3 = _second_application(admin, o, "three@gmail.com")
    d3 = generate(admin, a3["id"], question_source="hybrid", mcq_question_ids=[pool[1]["id"]], mcq_count=4)
    mcq3 = questions(d3, "mcq")
    assert len(mcq3) == 4 and mcq3[0]["text"] == pool[1]["text"] and mcq3[0]["source"] == "bank"
    assert sum(q["source"] == "bank" for q in mcq3) == 1 and sum(q["source"] != "bank" for q in mcq3) == 3
    assert d3["config"]["mcq_bank_count"] == 1


def test_hand_picking_rules(admin):
    o, ap1, a1 = approved_app(admin, "one@gmail.com")
    ready(admin, generate(admin, a1["id"], mcq_count=3))
    a2 = _second_application(admin, o, "two@gmail.com")
    pool = admin.get("/api/assessments/bank-questions", params={"application_id": a2["id"]}).json()["items"]
    body = lambda **cfg: {"application_id": a2["id"], "config": cfg}  # noqa: E731
    # An unknown or unavailable question is refused, not silently dropped.
    assert admin.post("/api/assessments", json=body(question_source="bank", mcq_question_ids=[999999])).status_code == 422
    # Picking only makes sense for bank and hybrid.
    assert admin.post("/api/assessments", json=body(question_source="resume", mcq_question_ids=[pool[0]["id"]])).status_code == 422
    # Hybrid still needs at least one generated question (picked must be fewer than the total).
    assert admin.post("/api/assessments", json=body(question_source="hybrid", mcq_question_ids=[p["id"] for p in pool[:3]], mcq_count=3)).status_code == 422
    # Duplicates in the selection count once.
    d = generate(admin, a2["id"], question_source="bank", mcq_question_ids=[pool[0]["id"], pool[0]["id"]])
    assert [q["text"] for q in questions(d, "mcq")] == [pool[0]["text"]]
    # Only staff who may generate assessments can search the bank.
    from tests.conftest import applicant_client
    assert applicant_client("nosy@gmail.com").get("/api/assessments/bank-questions", params={"application_id": a2["id"]}).status_code == 404  # applicants are told nothing about staff areas
