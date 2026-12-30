import os

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.deps import require_buyer, require_staff, require_supplier, require_supplier_account
from app.routers import (
    analytics,
    assistant,
    auth,
    bids,
    buyer,
    buyer_admin,
    buyer_auth,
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
    trade,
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
# Buyer portal: public sign-up / password reset, then the buyer's own requests only.
app.include_router(buyer_auth.router)
app.include_router(buyer.router, dependencies=[Depends(require_buyer)])

# SPMC intelligence and bid preparation: USECTA staff only. The guard is applied
# here so no router can accidentally be left open to supplier accounts.
_STAFF_ROUTERS = (
    tenders,
    items,
    historical,
    workspace,
    bids,
    traders,
    exchange,
    analytics,
    trade,
    manufacturers,
    companies,
    documents,
    calendar,
    submissions,
    notifications,
    exports,
    portal_admin,
    buyer_admin,
    assistant,
)
for _module in _STAFF_ROUTERS:
    app.include_router(_module.router, dependencies=[Depends(require_staff)])


@app.get("/health", tags=["meta"])
def health():
    return {"status": "ok"}


@app.on_event("startup")
async def _start_fx_updates():
    """Fetch exchange rates in the background once a week (checked at start-up and
    every few hours). "Update now" in Settings fetches on demand. Safe with several
    workers (one row per currency per day)."""
    if not settings.FX_AUTO_UPDATE:
        return
    import asyncio

    from datetime import timedelta

    from app.core.timeutil import now_local
    from app.database import SessionLocal
    from app.services import fx

    def update_if_stale():
        db = SessionLocal()
        try:
            if not fx.has_rate_for(db, now_local().date() - timedelta(days=7)):
                source, day, added = fx.update_rates(db)
                print(f"[fx] {added} rate(s) for {day} from {source}")
        except Exception as exc:  # offline etc.: try again later
            print(f"[fx] update skipped: {exc}")
        finally:
            db.close()

    async def loop():
        while True:
            await asyncio.to_thread(update_if_stale)
            await asyncio.sleep(6 * 3600)

    app.state.fx_task = asyncio.create_task(loop())


@app.on_event("startup")
def _startup_seed():
    """Best-effort admin seed on startup (safe to run repeatedly)."""
    try:
        from app.seed import seed_admin

        seed_admin()
    except Exception as exc:  # pragma: no cover - startup convenience only
        print(f"[startup] seed skipped: {exc}")
