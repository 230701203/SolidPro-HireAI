"""Mock test: a short practice run for applicants. It stores nothing, is never linked to an application,
and only ever returns a score, never the answer key."""

import random

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import BankQuestion, QuestionBank

# Generic computing questions written for practice only (not used in any real assessment).
MCQ_POOL: list[tuple[str, str, list[str], int]] = [
    ("m1", "Which data structure works on a last-in, first-out basis?", ["Queue", "Stack", "Array", "Heap"], 1),
    ("m2", "What does SQL stand for?", ["Structured Query Language", "Simple Question Logic", "Sequential Query Layout", "Stored Query Library"], 0),
    ("m3", "Which HTTP status code means that a resource was not found?", ["200", "301", "404", "500"], 2),
    ("m4", "In Python, which of these is an immutable type?", ["list", "dict", "set", "tuple"], 3),
    ("m5", "What does the 'git commit' command do?", ["Uploads code to a remote", "Records staged changes in the local history", "Creates a new branch", "Deletes a file"], 1),
    ("m6", "Which of these is a relational database?", ["PostgreSQL", "Redis", "Prometheus", "Kafka"], 0),
]
MCQ_COUNT = 4
APTITUDE_COUNT = 4

SENTENCES = [
    "The new project meeting starts at nine tomorrow morning.",
    "Please send the final report to the team before the end of the week.",
    "Our engineers tested the system carefully and fixed every error.",
]
SENTENCE_COUNT = 2
RECORD_SECONDS = 20


def build(db: Session) -> dict:
    mcq = random.sample(MCQ_POOL, MCQ_COUNT)
    bank = list(db.scalars(
        select(BankQuestion).join(QuestionBank, QuestionBank.id == BankQuestion.bank_id)
        .where(BankQuestion.is_active.is_(True), QuestionBank.is_active.is_(True), QuestionBank.kind == "general")
    ).all())
    apt = random.sample(bank, min(APTITUDE_COUNT, len(bank)))
    questions = [{"id": q[0], "section": "mcq", "text": q[1], "options": list(q[2])} for q in mcq]
    questions += [{"id": f"a{q.id}", "section": "aptitude", "text": q.text, "options": list(q.options)} for q in apt]
    return {"questions": questions, "sentences": random.sample(SENTENCES, SENTENCE_COUNT), "record_seconds": RECORD_SECONDS}


def score(db: Session, answers: dict[str, int | None]) -> dict:
    """Marks the answers sent back. Unknown ids are refused; unanswered questions score 0."""
    if len(answers) > 30:
        raise AppError(422, "validation_error", "Too many answers.")
    totals = {"mcq": [0, 0], "aptitude": [0, 0]}
    keys = {m[0]: m[3] for m in MCQ_POOL}
    for qid, picked in answers.items():
        if qid in keys:
            sec, key = "mcq", keys[qid]
        elif qid.startswith("a") and qid[1:].isdigit():
            bq = db.get(BankQuestion, int(qid[1:]))
            if bq is None or not bq.is_active:
                raise AppError(422, "validation_error", "That question is not part of the mock test.")
            sec, key = "aptitude", bq.correct_index
        else:
            raise AppError(422, "validation_error", "That question is not part of the mock test.")
        totals[sec][1] += 1
        if picked is not None and picked == key:
            totals[sec][0] += 1
    return {
        "score": totals["mcq"][0] + totals["aptitude"][0],
        "total": totals["mcq"][1] + totals["aptitude"][1],
        "sections": {k: {"score": v[0], "total": v[1]} for k, v in totals.items()},
    }
