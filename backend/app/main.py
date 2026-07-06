import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.routers import (
    analytics,
    auth,
    calendar,
    competitors,
    documents,
    exchange,
    exports,
    historical,
    items,
    manufacturers,
    notifications,
    submissions,
    tenders,
    traders,
    workspace,
)

app = FastAPI(title="SPMC Tender Intelligence API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.FRONTEND_ORIGIN, "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Uploaded documents (Phase 3) served statically.
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")

app.include_router(auth.router)
app.include_router(tenders.router)
app.include_router(items.router)
app.include_router(historical.router)
app.include_router(workspace.router)
app.include_router(traders.router)
app.include_router(exchange.router)
app.include_router(analytics.router)
app.include_router(manufacturers.router)
app.include_router(competitors.router)
app.include_router(documents.router)
app.include_router(calendar.router)
app.include_router(submissions.router)
app.include_router(notifications.router)
app.include_router(exports.router)


@app.get("/health", tags=["meta"])
def health():
    return {"status": "ok"}


@app.on_event("startup")
def _startup_seed():
    """Best-effort admin seed on startup (safe to run repeatedly)."""
    try:
        from app.seed import seed_admin

        seed_admin()
    except Exception as exc:  # pragma: no cover - startup convenience only
        print(f"[startup] seed skipped: {exc}")
