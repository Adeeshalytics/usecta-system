"""Seed the initial admin user. Idempotent."""
from app.config import settings
from app.core.security import hash_password
from app.database import SessionLocal
from app.models.user import User


def seed_admin() -> None:
    db = SessionLocal()
    try:
        existing = (
            db.query(User).filter(User.email == settings.SEED_ADMIN_EMAIL).first()
        )
        if existing:
            print(f"[seed] admin already exists: {settings.SEED_ADMIN_EMAIL}")
            return
        admin = User(
            name="Administrator",
            email=settings.SEED_ADMIN_EMAIL,
            role="admin",
            password_hash=hash_password(settings.SEED_ADMIN_PASSWORD),
            notification_prefs={},
            email_verified=True,
        )
        db.add(admin)
        db.commit()
        print(f"[seed] created admin: {settings.SEED_ADMIN_EMAIL}")
    finally:
        db.close()


if __name__ == "__main__":
    seed_admin()
