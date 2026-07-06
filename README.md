# SPMC Tender Intelligence System

Full-stack web application for a Sri Lankan pharmaceutical local agent to track historical
SPMC tender prices, benchmark incoming supplier quotes, manage supplier/manufacturer
relationships, and track bid preparation.

## Stack

- **Backend:** FastAPI (Python) + SQLAlchemy + Alembic + PostgreSQL
- **Frontend:** Next.js 14 (App Router) + Tailwind CSS
- **Auth:** JWT (email/password, multi-user)

## Quick start (Docker)

```bash
docker compose up --build
```

- Frontend: http://localhost:3000
- Backend API + docs: http://localhost:8000/docs
- Default admin (seeded on first boot): `admin@spmc.local` / `admin123`

## Local development (without Docker)

### Backend

```bash
cd backend
python -m venv .venv
source .venv/Scripts/activate   # Windows Git Bash
pip install -r requirements.txt
# Point DATABASE_URL at a running Postgres, then:
alembic upgrade head
python -m app.seed          # seed admin user
uvicorn app.main:app --reload
```

### Frontend

```bash
cd frontend
npm install
cp .env.local.example .env.local
npm run dev
```

## Build status

- **Phase 1 (complete):** Project scaffold, Docker Compose, full DB schema (Alembic),
  FastAPI auth (JWT), Tender CRUD, Item Master CRUD + aliases, Next.js dark-theme
  layout with sidebar navigation.
- Phase 2–4: see the build plan.
