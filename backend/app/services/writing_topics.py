"""Curated prompts for the Writing section. A person can edit or replace any of them before approving the assessment."""

ESSAY_TOPICS = [
    "Describe a project or piece of work you are proud of, and explain what you learned from it.",
    "Why is clear communication important in a team, and how do you make sure you communicate well?",
    "Technology is changing how we work. Share your view on how it will change the job you are applying for.",
    "Describe a difficult problem you solved. What was your approach and what would you do differently?",
    "What does being a responsible professional mean to you? Give an example.",
    "How do you keep learning new skills? Explain with a recent example.",
    "Discuss the importance of meeting deadlines and how you plan your work to meet them.",
    "Explain why teamwork matters, using an experience from college or work.",
]

EMAIL_TOPICS = [
    "Write an email to your manager asking for one day of leave next week. Give a reason and say how your work will be covered.",
    "Write an email to a client apologising for a delay in delivering a report, and give a new delivery date.",
    "Write an email to your team inviting them to a meeting on Friday to plan the next release. Include the purpose and the time.",
    "Write an email to a colleague asking for help with a task you are stuck on. Explain what you have already tried.",
    "Write an email to the HR team asking about the next steps after your interview.",
    "Write an email to a customer who reported a problem, explaining that it is being fixed and when you will update them.",
    "Write an email to your professor or mentor requesting a recommendation letter for a job application.",
    "Write an email to your manager giving a short status update on your project and one risk you see.",
]

KINDS = ("essay", "email")


def pick(seed: int, count: int) -> list[tuple[str, str]]:
    """`count` (kind, prompt) pairs, alternating essay and email, stable for a given seed and different between assessments."""
    out: list[tuple[str, str]] = []
    pools = {"essay": ESSAY_TOPICS, "email": EMAIL_TOPICS}
    for i in range(count):
        kind = KINDS[(seed + i) % 2]
        pool = pools[kind]
        out.append((kind, pool[(seed * 7 + i * 3) % len(pool)]))
    return out


def count_words(text: str) -> int:
    return len(text.split())
