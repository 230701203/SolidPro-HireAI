"""Build one PDF per applicant: a profile summary followed by their current resume.

A PDF resume is appended page by page. A DOCX resume cannot be embedded as-is, so its extracted text is added instead.
"""

import html

import pymupdf
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import CandidateProfile, CandidateResume, JobApplication, JobOpening
from app.services import profile_service, storage_service

_CSS = """
body { font-family: sans-serif; font-size: 10pt; color: #1e293b; }
h1 { font-size: 20pt; margin: 0; } h2 { font-size: 12pt; color: #0f4c81; margin: 14pt 0 4pt 0; border-bottom: 1px solid #cbd5e1; }
p { margin: 2pt 0; } .muted { color: #64748b; } td { padding: 2pt 8pt 2pt 0; vertical-align: top; }
"""


def _e(v) -> str:
    return html.escape("" if v is None else str(v))


def _row(label: str, value) -> str:
    return f"<tr><td class='muted'>{_e(label)}</td><td>{_e(value) if value not in (None, '') else '—'}</td></tr>"


def _summary_html(db: Session, cp: CandidateProfile) -> str:
    p = profile_service.build_profile(db, cp)
    apps = db.execute(
        select(JobApplication, JobOpening).join(JobOpening, JobOpening.id == JobApplication.opening_id)
        .where(JobApplication.candidate_id == cp.id).order_by(JobApplication.submitted_at.desc())
    ).all()
    place = ", ".join(x for x in (p.city, p.state, p.country) if x)
    out = [f"<h1>{_e(p.full_name)}</h1><p class='muted'>{_e(p.email)}</p>", "<h2>Contact and profile</h2><table>"]
    out += [
        _row("Mobile", p.mobile), _row("Date of birth", p.date_of_birth), _row("Location", place), _row("Address", p.address),
        _row("Highest qualification", p.highest_qualification),
        _row("Total experience", None if p.total_experience_years is None else f"{p.total_experience_years:g} years"),
        _row("LinkedIn", p.linkedin_url), _row("GitHub", p.github_url), _row("Portfolio", p.portfolio_url),
        _row("Father", " · ".join(x for x in (p.father_name, p.father_occupation) if x)),
        _row("Mother", " · ".join(x for x in (p.mother_name, p.mother_occupation) if x)),
        _row("Annual family income", None if p.family_income is None else f"₹ {p.family_income:,}"),
        _row("Profile completion", f"{p.completion}%"), "</table>",
    ]
    out.append("<h2>Education</h2>")
    out += [f"<p><b>{_e(e.degree)}</b>, {_e(e.institution)}{', ' + _e(e.department) if e.department else ''}"
            f"{' · ' + _e(e.graduation_year) if e.graduation_year else ''}{' · ' + _e(e.grade) if e.grade else ''}</p>" for e in p.education] or ["<p class='muted'>None added.</p>"]
    out.append("<h2>Experience and projects</h2>")
    for x in p.experience:
        kind = getattr(x.kind, "value", x.kind)
        span = f"{_e(x.start_date or '')} – {_e(x.end_date or 'present')}"
        out.append(f"<p><b>{_e(x.title)}</b>, {_e(x.organization)} <span class='muted'>({_e(kind)} · {span})</span></p>")
        if x.description:
            out.append(f"<p class='muted'>{_e(x.description)}</p>")
    if not p.experience:
        out.append("<p class='muted'>None added.</p>")
    out.append("<h2>Skills</h2>")
    for kind in sorted({getattr(s.kind, "value", s.kind) for s in p.skills}):
        names = ", ".join(_e(s.name) for s in p.skills if getattr(s.kind, "value", s.kind) == kind)
        out.append(f"<p><b>{_e(kind).capitalize()}:</b> {names}</p>")
    if not p.skills:
        out.append("<p class='muted'>None added.</p>")
    out.append("<h2>Applications</h2>")
    out += [f"<p><b>{_e(o.title)}</b> <span class='muted'>· {_e(getattr(a.status, 'value', a.status))} · {a.submitted_at:%d %b %Y}</span></p>" for a, o in apps] or ["<p class='muted'>No applications yet.</p>"]
    return "".join(out)


def _story_doc(body: str) -> pymupdf.Document:
    buf = pymupdf.open()  # in-memory result built from a Story
    import io

    stream = io.BytesIO()
    writer = pymupdf.DocumentWriter(stream)
    story = pymupdf.Story(html=body, user_css=_CSS)
    mediabox = pymupdf.paper_rect("a4")
    where = mediabox + (48, 48, -48, -48)
    more = 1
    while more:
        dev = writer.begin_page(mediabox)
        more, _ = story.place(where)
        story.draw(dev)
        writer.end_page()
    writer.close()
    buf.close()
    return pymupdf.open("pdf", stream.getvalue())


def build_applicant_pdf(db: Session, cp: CandidateProfile) -> bytes:
    doc = _story_doc(_summary_html(db, cp))
    resume = db.scalars(select(CandidateResume).where(CandidateResume.candidate_id == cp.id).order_by(CandidateResume.version.desc()).limit(1)).first()
    if resume is None:
        doc.insert_pdf(_story_doc("<h2>Resume</h2><p class='muted'>This applicant has not uploaded a resume.</p>"))
    else:
        appended = False
        if resume.content_type == "application/pdf":
            try:
                with pymupdf.open(storage_service.path_for(resume.stored_name)) as src:
                    doc.insert_pdf(src)
                appended = True
            except Exception:  # missing or damaged file: fall back to the extracted text
                appended = False
        if not appended:
            text = _e(resume.extracted_text or "The resume file could not be included.").replace("\n", "<br>")
            doc.insert_pdf(_story_doc(f"<h2>Resume ({_e(resume.original_filename)}, text only)</h2><p>{text}</p>"))
    doc.set_metadata({"title": f"Applicant profile – {cp.id}", "creator": "Solid HIRE"})
    data = doc.tobytes(garbage=3, deflate=True)
    doc.close()
    return data
