from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    DATABASE_URL: str = "postgresql://spmc:spmc_pass@localhost:5432/spmc_tender"
    SECRET_KEY: str = "change-me-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    SEED_ADMIN_EMAIL: str = "admin@spmc.local"
    SEED_ADMIN_PASSWORD: str = "admin123"

    FRONTEND_ORIGIN: str = "http://localhost:3000"

    UPLOAD_DIR: str = "uploads"
    # Interactive API docs (/docs). Off in production.
    ENABLE_API_DOCS: bool = True
    MAX_UPLOAD_MB: int = 20

    # Local-agent name prefix identifying our own bids in historical data.
    OWN_AGENT_NAME: str = "USECTA"
    # Exchange rates to LKR fetched daily from public sources (app.services.fx).
    FX_AUTO_UPDATE: bool = True
    FX_CURRENCIES: list[str] = ["USD", "EUR", "INR", "GBP", "CNY"]

    # Email. "console" logs emails instead of sending them; "resend" delivers via
    # the Resend API. RESEND_API_KEY belongs in the server environment only.
    EMAIL_BACKEND: str = "console"
    RESEND_API_KEY: str = ""
    EMAIL_FROM: str = "USECTA <noreply@usecta.com>"
    # Comma-separated USECTA addresses that receive portal notifications.
    STAFF_NOTIFY_EMAILS: str = ""

    # Ask assistant (Google Gemini). Without a key the panel says it is not set up.
    # The key belongs in the server environment only.
    GEMINI_API_KEY: str = ""
    # Free, and quick on the free tier (2-7 s an answer when measured; the bigger free models took 25 s or more).
    ASSISTANT_MODEL: str = "gemini-3.5-flash-lite"
    # Spoken replies: any Gemini voice name or voice_... id. Also has a free tier.
    ASSISTANT_VOICE_MODEL: str = "gemini-3.8-flash-tts"
    ASSISTANT_VOICE: str = "Charon"

    # Supplier portal
    PORTAL_BASE_URL: str = "http://localhost:3001"  # used to build links in emails
    # Business timezone (Sri Lanka, UTC+05:30) for portal deadlines.
    APP_UTC_OFFSET_MINUTES: int = 330
    EXCHANGE_RATE_API_KEY: str = ""


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
