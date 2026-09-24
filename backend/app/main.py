import os

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.deps import require_staff, require_supplier, require_supplier_account
from app.routers import (
    analytics,
    auth,
    calendar,
    companies,
    documents,
    exchange,
    exports,
    historical,
    items,
    manufacturers,
    notifications,
    portal,
    portal_admin,
    portal_auth,
    submissions,
    tenders,
    traders,
    workspace,
)

app = FastAPI(
    title="USECTA Procurement System API",
    version="0.2.0",
    docs_url="/docs" if settings.ENABLE_API_DOCS else None,
    redoc_url="/redoc" if settings.ENABLE_API_DOCS else None,
    openapi_url="/openapi.json" if settings.ENABLE_API_DOCS else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.FRONTEND_ORIGIN, "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Uploaded files are private: they are only served through authenticated
# download endpoints, never as static files.
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)

# Login / token refresh / profile: shared by staff and suppliers.
app.include_router(auth.router)
# Supplier portal sign-up, email verification, password reset: public.
app.include_router(portal_auth.router)
# Supplier portal: scoped to the signed-in supplier's own company.
app.include_router(portal.account_router, dependencies=[Depends(require_supplier_account)])
app.include_router(portal.router, dependencies=[Depends(require_supplier)])

# SPMC intelligence and bid preparation: USECTA staff only. The guard is applied
# here so no router can accidentally be left open to supplier accounts.
_STAFF_ROUTERS = (
    tenders,
    items,
    historical,
    workspace,
    traders,
    exchange,
    analytics,
    manufacturers,
    companies,
    documents,
    calendar,
    submissions,
    notifications,
    exports,
    portal_admin,
)
for _module in _STAFF_ROUTERS:
    app.include_router(_module.router, dependencies=[Depends(require_staff)])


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
