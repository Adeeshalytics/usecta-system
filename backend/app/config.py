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

    # Local-agent name prefix identifying our own bids in historical data.
    OWN_AGENT_NAME: str = "USECTA"

    # Phase 4 — email (unused in Phase 1)
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASS: str = ""
    EXCHANGE_RATE_API_KEY: str = ""


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
