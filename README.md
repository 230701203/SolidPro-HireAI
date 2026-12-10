# Solid HIRE

AI-assisted recruitment and assessment platform for SolidPro Engineering Support Pvt Ltd.

Solid HIRE takes a candidate from **applying** to a job opening, through **resume review**, an **online assessment**, **evaluation** and **shortlisting**, to an **interview**. AI helps (it summarises resumes and drafts questions) but **never decides**: a person approves every assessment, reviews every result, and makes every hiring decision.

* [Features](#features) · [Setup](#setup) · [Running the project](#running-the-project) · [After you pull new code](#after-you-pull-new-code) · [Configuration](#configuration) · [Tests](#tests) · [Troubleshooting](#troubleshooting)
* More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (design and ER diagram), [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) (production), [CHECKLIST.md](CHECKLIST.md) (what is built, tested, and the honest limitations).

| Layer | Stack |
|---|---|
| Frontend | React 19 + TypeScript, Vite, Tailwind CSS 4, React Router 7, TanStack Query, React Hook Form + Zod, Recharts |
| Backend | Python 3.12+ (3.13 works), FastAPI, SQLAlchemy 2, Alembic, Pydantic v2 |
| Database | PostgreSQL 14+ |
| In the browser only | Face detection (`@vladmandic/face-api`, tiny model in `frontend/public/models/`), speech synthesis and recording (MediaRecorder) |

---

## Who uses it

| Role | How they get in | What they can do |
|---|---|---|
| **Admin** | Created by `python -m app.cli bootstrap` | Everything. Approves employees and chooses their permissions. |
| **Employee** | Registers with a company email, verifies it, then an admin approves | Only what the admin granted (see permissions below), and only on openings they are assigned to. A company email alone never gives access. |
| **Applicant** | Registers with any other email and verifies it | Completes a profile, applies to jobs, takes tests, sees released results and interview details. |

**Employee permissions** (an admin ticks these when approving, and can change them later): manage categories · manage job openings · review applications · analyze resumes · bulk upload resumes · manage question bank · generate assessments · approve assessments · schedule tests · review results · manage interviews · view analytics.

---

## Features

The sidebar shows the **main modules**. Inside a module, its pages are the **tabs across the top** of the page.

### Dashboard
Real numbers from the database for your role. Admins and staff with *View analytics* also get a short **Hiring summary**: applications, approval rate, test completion rate and selection rate (each rate says what it is out of), plus the hiring funnel and applications per month. Applicants see their applications, tests and next steps.

### Calendar
One calendar of everything that matters to you: online test windows, interviews, reschedule requests and application deadlines (staff see more than applicants). Filter by type, move between months, and select a day to see its events with links. **Select a day to write private notes**: add as many as you like (up to 30 per day), delete them later. Only you can see your notes, and days with notes show a small marker.

### Hiring (staff)
* **Job Openings**: create, edit, publish, close, duplicate and delete openings (deletion is blocked once applications exist). Draft → published → closed. Publishing needs required skills, a future deadline and an active category. Assign employees to an opening; they only see openings they are assigned to. A **Categories** tab (permission *manage categories*) manages recruitment categories such as CAD, Digital Transform and Intern (with an internship flag).
* **Applications**: the review queue. Start a review, request more information from the applicant, approve, or reject with a reason (decisions are final). Reviewer comments are internal and never visible to the applicant. A **By applicant** tab lists the people behind the applications, with their profile and resumes.
* **AI resume analysis** (permission *analyze resumes*): a score, matched and missing skills, strengths, gaps and interview topics. It is **advisory only**: it never approves or rejects anyone, applicants never see it, and a reviewer can add their own override score with a written reason. Name and contact details are not sent to the AI. Without an API key it runs in a clearly labelled **mock** mode (keyword matching).
* **Referrals**: any staff member can share any open position by link or email. The invited person claims the invitation after signing in; staff can revoke it.
* **Bulk Screening**: upload up to 50 PDF/DOCX resumes against one opening and get them ranked with an advisory match score, extracted details (clearly labelled as guesses), duplicate detection, filters and a live progress bar. It creates no accounts and changes no applicant. Results can be exported to CSV/XLSX.

### Tests and Interviews (staff)
* **Assessments**: created for an application approved for assessment. Four sections: **MCQ**, **Aptitude**, **Repeat the Sentence** and **Writing** (an essay or an email on a given topic; the applicant types between 50 and 100 words; the topic comes from a curated list and can be edited, replaced or switched off with *Writing tasks = 0* when generating). Questions can be chosen three ways: **AI** generates them, **manual** (search the question bank and pick), or **hybrid** (pick some by hand, and AI fills only the remaining places). Aptitude questions only ever come from the reusable bank, never from AI. Every question is reviewed (approve, reject, edit, regenerate); approving the whole assessment creates an **immutable, versioned snapshot** with a fingerprint. Editing an approved assessment starts a new draft and a new version; the approved one is untouched.
* **Question Bank**: reusable aptitude and technical questions (a starter set is included, to be reviewed by a subject expert), plus Excel import with a downloadable template and a dry-run check.
* **Test Schedules**: schedule a test from a published version, send the invitation (email and in-app), handle **reschedule requests** (approve, decline with a reason, or suggest another time), edit, resend and cancel. A finished or missed test can be given a **redo** with a reason. Staff see each attempt's activity and **monitoring summary** (see below).
* **Results**: automatic scoring of MCQ and aptitude against the approved keys; **Repeat the Sentence** is compared word by word; **Writing** answers are read and scored by a reviewer (the answer, its word count and whether it is under the minimum are shown on the result page). Uncertain speech is flagged for a person to listen and confirm. Reviewers see every answer and recording, can override a score with a reason, then approve the evaluation (final) and **release** it to the applicant (and withdraw the release). **Compare** puts 2 to 5 candidates side by side. Shortlisting and rejection are human decisions with a reason.
* **Interviews**: schedule (type, mode, link or location, instructions), reschedule, cancel, complete, and record internal feedback with a recommendation. The applicant only sees time, mode, link and instructions.

### The online test (applicants)
* A secure invitation link works only for the invited, signed-in applicant. The deadline is owned by the server; questions and options are shuffled per attempt; answer keys are never sent to the browser.
* Autosave, an offline banner with retry, mark for review, a question navigator, a submit confirmation and auto-submit at zero. One browser owns an attempt at a time.
* **Writing**: the topic and a live word counter are shown; typing stops at the maximum, and a manual submit is blocked until the answer has the minimum number of words (a timed-out test is submitted as it stands).
* **Repeat the Sentence**: the sentence is played a limited number of times, then the applicant records it (microphone permission, countdown, upload retry).
* **Camera check and test pictures.** While the camera is on, the preview draws a **box around the detected face** and shows a warning if the **camera looks covered or blocked** (a dark or flat picture), **no face** is visible, or **more than one face** is visible. A problem must last about 3 seconds before it shows. The detection runs in the browser and **no video is ever recorded**. During the test, small **still pictures** are taken (at the start, about every 90 seconds, and when a face problem is flagged; at most 60 per test) and shown to authorised admins/employees on the schedule and result pages, so they can confirm who sat the test. They are stored privately, served only through permission-checked endpoints (viewing is audit-logged), and are advisory only. Everywhere else (System check, Mock test) nothing is saved or sent. The **System check** page lets applicants test camera, microphone and browser before the test.
* **Mock test (applicants, practice only).** A short sample of all three sections: a few multiple-choice and aptitude questions (drawn from the question bank, answers never sent to the browser) and two Repeat the Sentence items with a real microphone recording you can replay. At the end it shows **a score only**, with no correct answers; speaking is not scored. Nothing is saved or visible to staff, recordings stay on the device, and it can be repeated with a fresh set. An optional camera check shows the face box and warnings.
* **Monitoring is for review, never a verdict.** Tab switches, copy/paste, going offline, fullscreen exits, camera and microphone problems, face events and covered-camera events are counted and shown to reviewers as a summary, and flagged when a count passes a threshold (settings below). A flag never fails, rejects or changes the score of an applicant.

### Applicant pages
* **Profile**: personal details, education (degree, 10th, and 12th or diploma are mandatory), experience, projects and skills, with a completion percentage. Phone numbers, dates, grades and links are validated.
* **Browse Jobs / My Applications**: apply (needs a complete profile and a resume), track each application with a timeline, reply to information requests, withdraw.
* **My Assessments**: My Tests, System Check, Mock Test, My Results (only released ones) and My Interviews.

### Administration (admin)
* **User Management**: approve or reject employees (with reason) and assign permissions, suspend, reactivate, unlock, reset passwords. Sessions of suspended accounts end immediately.
* **Audit Logs**: filterable log of security and review events.
* **Email Delivery**: every email with its delivery status and a retry.
* **System Settings**: company email domains and other settings.

### Everywhere
Notifications (bell icon) · **live updates**: the server pushes new notifications (server-sent events, `GET /api/notifications/stream`), so open pages show a toast and refresh their data by themselves, and pages also refresh when you return to the tab (behind a proxy the stream path must not be buffered; `frontend/nginx.conf` already does this) · light/dark theme · collapsible sidebar · role-based menus and route guards · **Back** button on pages · loading skeletons · red-bordered fields with messages on forms.

---

## Project layout

```
backend/     FastAPI app (app/), Alembic migrations (migrations/), tests (tests/)
frontend/    React app (src/), static files (public/, including the face model), nginx.conf
docs/        ARCHITECTURE.md, DEPLOYMENT.md
docker-compose.yml        local Postgres + Mailpit
docker-compose.prod.yml   production stack (see docs/DEPLOYMENT.md)
CHECKLIST.md              what is built and tested, and known limitations
```

---

## Setup

### Prerequisites
* **Python 3.12 or newer** and **Node 20 or newer** (CI uses Node 22).
* **PostgreSQL 14+**. The easiest way is Docker Desktop: `docker compose up -d`.
* A current **Chrome, Edge or Safari** for the online test (camera, microphone and speech need it).

### 1. Database and mail
```bash
docker compose up -d      # Postgres on :5432 (user/password/db: hireai) and Mailpit inbox on http://localhost:8025
```
Without Docker, create a database and user yourself and put the URL in `backend/.env` (`DATABASE_URL`).

### 2. Backend
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate             # Windows PowerShell   (macOS/Linux: source .venv/bin/activate)
pip install -r requirements-dev.txt
copy .env.example .env             # macOS/Linux: cp .env.example .env
```
Edit `backend/.env`:
* `SECRET_KEY`: generate one with `python -c "import secrets; print(secrets.token_urlsafe(48))"`
* `COMPANY_EMAIL_DOMAINS`: your real company domain(s), for example `solidpro.com`
* `ADMIN_EMAIL`: the first administrator's address

Then create the tables and the first administrator:
```bash
alembic upgrade head               # create / update the database schema
python -m app.cli bootstrap        # permissions, company domains, categories, first admin
```
`bootstrap` prints a **one-time admin password** (or uses `ADMIN_INITIAL_PASSWORD` if you set it). The admin must change it at first sign-in. It is safe to run again and never overwrites an existing admin.

Optional sample data for development: `python -m app.cli seed-dev` creates sample accounts with random passwords, printed once.

### 3. Frontend
```bash
cd frontend
npm install
```

---

## Running the project

Run these in two terminals (the database from step 1 must be up).

**Backend** (API on http://localhost:8000, interactive docs at http://localhost:8000/api/docs):
```bash
cd backend
.venv\Scripts\activate
uvicorn app.main:app --reload
```

**Frontend** (http://localhost:5173, which proxies `/api` to the backend):
```bash
cd frontend
npm run dev
```

Open http://localhost:5173 and sign in as the admin.

### A first walk-through
1. Sign in as the admin and change the password.
2. Register an employee at `/register` with an address on your company domain. Open the verification link (in Mailpit at http://localhost:8025, or in **Administration → Email Delivery**).
3. As admin, open **Administration → User Management**, open the ⋮ menu on that employee, choose **Approve** and tick the permissions.
4. As the employee (or admin), create and **publish a job opening** under **Hiring → Job Openings**.
5. Register an applicant with any other address, complete the profile, upload a resume and apply.
6. Review and approve the application, then create and approve an assessment, schedule a test, take it as the applicant, review the result and release it.

### Production build
```bash
cd frontend && npm run build       # type-checks and builds to frontend/dist
```
For a full deployment with Docker, nginx and HTTPS, follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). In production set `ENVIRONMENT=production`, `COOKIE_SECURE=true`, a strong `SECRET_KEY` (the app refuses to start otherwise) and serve over HTTPS.

---

## After you pull new code

Do these whenever you pull, because new versions can add packages and database changes:

```bash
cd backend
.venv\Scripts\activate
pip install -r requirements-dev.txt     # only if requirements changed
alembic upgrade head                    # applies new database migrations (latest is 0011)
cd ../frontend
npm install                             # installs any new packages
```
Then **restart both servers** and hard-refresh the browser (Ctrl+Shift+R). Run `alembic current` to see which migration your database is on; it should match the newest file in `backend/migrations/versions/`.

---

## Configuration

All backend settings live in `backend/.env` (copy `backend/.env.example`). The ones you will touch most:

| Setting | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `SECRET_KEY` | Signs sessions. Long, random, secret. |
| `COMPANY_EMAIL_DOMAINS` | Domains that may register as employees (still need admin approval) |
| `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_INITIAL_PASSWORD` | First administrator (used only by `bootstrap`) |
| `FRONTEND_URL`, `CORS_ORIGINS` | Where the app is served (links in emails, allowed origins) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_*` | Outgoing email. Empty host in development means emails are only logged. Mailpit uses port 1025. |
| `UPLOAD_DIR`, `MAX_UPLOAD_MB`, `BULK_MAX_FILES` | Private file storage for resumes, recordings and test pictures, and upload limits. A relative `UPLOAD_DIR` (default `./storage`) is always resolved inside `backend/`, wherever the server is started from. **Back this folder up and keep it when you redeploy**: if it is lost or changed, recordings can no longer be played (the player says the file is missing) |
| `AI_PROVIDER` | `mock` (default), `anthropic` or `gemini` |
| `STT_PROVIDER` | Speech-to-text for Repeat the Sentence: `mock` (every recording needs a person) or `openai` |
| `SWEEPER_ENABLED` | Background job that auto-submits overdue tests and expires missed windows |
| `MONITORING_TAB_SWITCH_FLAG`, `MONITORING_CAMERA_OFF_FLAG`, `MONITORING_COPY_PASTE_FLAG`, `MONITORING_FACE_EVENT_FLAG`, `MONITORING_CAMERA_COVERED_FLAG` | How many events of each kind flag an attempt for review (`0` turns that flag off). Flags are information only. |

### AI configuration
Resume analysis and assessment generation run in **mock mode by default** (keyword matching, labelled MOCK everywhere). To use real AI, set in `backend/.env`:
```
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=<your key>      # never commit this
AI_MODEL=claude-sonnet-5-5
```
or, for **Google Gemini**:
```
AI_PROVIDER=gemini
GEMINI_API_KEY=<your key>         # never commit this
GEMINI_MODEL=gemini-2.5-flash
```
Restart the backend after changing `.env`. Resume text is sent to the provider (names and contact details are not), so check the provider's data-use terms first: free Gemini keys may allow Google to use submitted content, which is not appropriate for real applicant data. If a real provider is selected without a key, you get an error; it never falls back to mock silently.

---

## Tests

```bash
cd backend && pytest                       # needs TEST_DATABASE_URL
cd frontend && npm test                    # component tests (Vitest)
cd frontend && npm run build               # type-check + production build
```
Backend tests run the real Alembic migrations on a real PostgreSQL database and **truncate it**, so never point `TEST_DATABASE_URL` at data you care about. With the Docker setup above use:
`postgresql+psycopg://hireai:hireai@localhost:5432/hireai_test` (the `hireai_test` database is created for you by `docker/init-test-db.sql`).

CI (`.github/workflows/ci.yml`) runs lint, tests, the build and `alembic check` on every push.

---

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| A page shows "Something went wrong on our side" (HTTP 500) | Usually the database is behind the code. Run `alembic upgrade head` in `backend/` and restart the backend. The terminal running uvicorn shows the exact error. |
| Red Vite error "Failed to resolve import ... face-api" | A package is missing. Run `npm install` **inside the `frontend` folder** (not the repository root), then restart `npm run dev`. |
| `npm error ENOENT ... package.json` | You ran npm in the wrong folder. `package.json` is in `frontend/`. |
| "Can't locate revision identified by '00xx'" | The database is on a newer migration than your code (for example after switching branches). Update your code to match, or ask for the rollback steps before changing the database by hand. |
| Camera box or warnings do not appear | Allow the camera in the browser. The face model must exist at `frontend/public/models/`. If the detector cannot load, the check is skipped silently and nothing is blocked. |
| Emails never arrive | With `SMTP_HOST` empty they are only logged. Start Mailpit (`docker compose up -d`) and open http://localhost:8025, or configure real SMTP. |
| Cannot sign in after several attempts | The account is locked for `LOCKOUT_MINUTES`. An admin can unlock it in User Management. |
| Port 5432 or 8025 already in use | Another Postgres or Mailpit is running. Stop it or change the port mapping in `docker-compose.yml` and `DATABASE_URL`. |

---

## Security summary
Argon2 password hashes · httpOnly SameSite cookie sessions (tokens never readable by JavaScript) · hashed single-use verification and reset tokens · account lockout and rate limiting on sensitive endpoints · server-side role and permission checks on every request · sessions revoked on password change or suspension · audit log of security events · private file storage served only through authorised endpoints · camera frames never leave the device · no secrets in source (`.env` is git-ignored). Never commit `backend/.env`.

## What is not done yet
Listed honestly in [CHECKLIST.md](CHECKLIST.md): notably a staging run of the deployment files, live testing of the real AI and speech providers, expert review of the starter aptitude questions, and a privacy notice and data-retention policy from SolidPro legal.
