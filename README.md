# USECTA Procurement System

Web application for USECTA, a Sri Lankan pharmaceutical local agent. It has two parts:

- **SPMC intelligence (USECTA staff only):** historical SPMC tender bid prices, item
  benchmarks, traders / manufacturers / local agents, bid preparation, documents,
  submissions and analytics.
- **Supplier portal (`/supplier`):** suppliers sign up, browse published tender items and
  submit quotations and documents (COA, quotation letter, …) item by item. USECTA staff
  review offers under **Supplier Portal** in the staff app (accept / reject / request
  changes, with a message thread per offer).
- **Buyer portal (`/buyer`):** buyers (clients / manufacturers) create a simple account and
  post requests: items, quantity, target price, payment terms and the documents they need.
  Only USECTA sees them (staff: **Buyer Requests**); USECTA quotes in USD, uploads the
  documents and sends the quote; the buyer can accept it.

## Stack

- **Backend:** FastAPI (Python) + SQLAlchemy + Alembic + PostgreSQL
- **Frontend:** Next.js 14 (App Router) + Tailwind CSS
- **Auth:** JWT (email/password). Roles: `admin`, `analyst`, `viewer` (USECTA staff) and
  `supplier` (portal). Every API route outside `/api/auth` requires a staff role; the
  guard is applied centrally in `app/main.py`.

## Quick start (Docker)

```bash
docker compose up --build
```

- Frontend: http://localhost:3001
- Backend API + docs: http://localhost:8000/docs
- Postgres: localhost:5434
- Default admin (seeded on first boot): `admin@spmc.local` / `admin123`. Change it before
  the system is reachable from the internet.

## Production

Deployed as one Docker Compose stack (`docker-compose.prod.yml`: PostgreSQL, backend,
frontend, Caddy for HTTPS) on an Oracle Cloud VM at **https://portal.usecta.com**
(suppliers: **https://portal.usecta.com/supplier**). Step-by-step: [deploy/DEPLOY.md](deploy/DEPLOY.md).
Every push to `main` deploys automatically (`.github/workflows/deploy.yml`).

## Uploaded files

Uploads (PDF, JPG, PNG; max `MAX_UPLOAD_MB`, default 20 MB) are validated by content,
stored under random names in the `uploads` Docker volume, and are **never served
publicly**. They are only returned through authenticated download endpoints after an
access check (`app/services/storage.py`).

## Email

All emails go through `app/services/email_service.py`; business code calls named helpers
in `app/services/portal_emails.py` (`send_verification_email`, `send_password_reset_email`,
`send_quote_status_email`, …). `EMAIL_BACKEND=console` (default) writes emails to the
backend log instead of sending them; `EMAIL_BACKEND=resend` + `RESEND_API_KEY` sends via
Resend from `EMAIL_FROM` (`USECTA <noreply@usecta.com>`). Keep the API key in
the server environment only.

Suppliers and buyers don't have to verify their email: they use the portal straight after
signing up. Emails go out for password resets, offer decisions and quotes.

Send a test email with `python -m app.services.email_service you@example.com` (inside the
backend container: `docker compose exec backend python -m app.services.email_service ...`).
Tests always use the console backend, whatever `backend/.env` says.

## Ask assistant

The **Ask** button on staff pages answers questions by typing or voice ("What quantity of
prednisolone is in SPMC 3 2026?"). Google Gemini works out what is being asked and picks
read-only look-ups (`backend/app/services/assistant_lookups.py`); the figures and the table under
each answer come from the database.

- Needs `GEMINI_API_KEY` in the server's `.env`. Without it the panel says it is not set up.
- Each question, the recent conversation and the matching records (prices and company names included)
  are sent to Google. On a **free** key Google may use them to improve its products and people may
  review them, and its terms say not to send confidential information; on a key with billing it does
  not use them that way. Contact names, emails and phone numbers are never sent, only shown on screen.
- The free key has a request limit per minute and per day (aistudio.google.com/rate-limit); one
  question uses about 2-4 requests. The backend log shows the requests and tokens of every question.
- Voice uses the browser's speech feature (Chrome or Edge, English), which may process audio online.
- **Hands-free** ("Turn on hands-free" in the panel, once per computer): say "Hello USECTA", then keep
  talking; "stop" interrupts, "thank you" or 20 seconds of silence ends it. Waiting for the name runs
  on the device (`frontend/lib/speech.ts`, about 60 MB download the first time); after that, speech goes
  to the browser's online service. The switch is hidden in browsers without on-device recognition.
  It works only while the portal is open in a tab. Conversation rules: `frontend/lib/handsfree.ts`.
- **Spoken voice**: Google text-to-speech in a calm British style, on the same Gemini key
  (`backend/app/services/assistant_voice.py`; `ASSISTANT_VOICE` picks another Gemini voice). The words
  spoken are sent to Google. Without a key, or when the free limit is reached, the browser's best British
  voice is used instead (most natural in Chrome and Edge).
- General questions are answered under "General knowledge, not from your records".
- Tests use a fake network: nothing is sent. `npm test` in `frontend` checks hands-free.

## Local development (without Docker)

### Backend

```bash
cd backend
python -m venv .venv
source .venv/Scripts/activate   # Windows Git Bash
pip install -r requirements.txt -r requirements-dev.txt
# Point DATABASE_URL at a running Postgres, then:
alembic upgrade head
python -m app.seed          # seed admin user
uvicorn app.main:app --reload
```

Tests (access control, upload validation, full portal workflow) run against the database
in `DATABASE_URL`; they create and remove their own throwaway data:

```bash
DATABASE_URL=postgresql://spmc:spmc_pass@localhost:5434/spmc_tender pytest tests
```

### Frontend

```bash
cd frontend
npm install
cp .env.local.example .env.local
npm run dev
```

## Build status

- **My Bids:** per tender item, the supplier price (accepted portal offer, workspace quote or
  typed) + USECTA's mark-up = bid price, compared with the previous tender's lowest, with
  commission (LKR) and bid bond totals.
- **SPMC intelligence (complete):** tenders, item master, historical bid import, workspace,
  companies (traders / manufacturers / local agents), documents, submissions,
  notifications, exports, analytics.
- **Supplier portal**
  - Phase A (complete): rename, staff-only API lock, supplier accounts model, private
    file storage, Zoho email settings.
  - Phase B (complete): tender publishing, supplier sign-up / email verification /
    password reset, landing page, quotation + COA submission, staff review
    (accept / reject / request changes), messaging, pluggable email (console / Resend).
  - Phase C (complete): per-tender list of documents required after acceptance (MSDS, GMP,
    MAL, POA by default, plus custom ones), supplier upload + submit, per-document
    approve / request replacement, automatic completion, zip downloads per offer and per
    tender.
  - Reference files: tender reference documents (shown under the tender title) and a
    shared sample library (sample letters / blank forms, PDF or Word) that suppliers get
    once an offer is accepted, one by one or as a zip. Step-by-step progress bar per offer.
  - Phase D: deployment (Oracle Cloud, `usecta.com` subdomain, HTTPS, backups).
