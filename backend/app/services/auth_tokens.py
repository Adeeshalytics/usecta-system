"""Single-use tokens for email verification and password reset. Only a SHA-256
hash is stored, so a database leak does not expose usable links."""
import hashlib
import secrets
from datetime import timedelta

from sqlalchemy.orm import Session

from app.core.timeutil import utcnow
from app.models.portal import AuthToken
from app.models.user import User

VERIFY_EMAIL = "verify_email"
RESET_PASSWORD = "reset_password"
_TTL = {VERIFY_EMAIL: timedelta(days=3), RESET_PASSWORD: timedelta(hours=2)}


def _hash(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def issue(db: Session, user: User, purpose: str) -> str:
    """Create a token (invalidating earlier unused ones) and return the raw value."""
    db.query(AuthToken).filter(
        AuthToken.user_id == user.id, AuthToken.purpose == purpose, AuthToken.used_at.is_(None)
    ).delete()
    raw = secrets.token_urlsafe(32)
    db.add(
        AuthToken(user_id=user.id, purpose=purpose, token_hash=_hash(raw), expires_at=utcnow() + _TTL[purpose])
    )
    db.flush()
    return raw


def consume(db: Session, raw: str, purpose: str) -> User | None:
    """Mark a valid token used and return its user; None if invalid/expired/used."""
    tok = (
        db.query(AuthToken)
        .filter(AuthToken.token_hash == _hash(raw or ""), AuthToken.purpose == purpose)
        .first()
    )
    if not tok or tok.used_at is not None or tok.expires_at < utcnow():
        return None
    tok.used_at = utcnow()
    return db.query(User).filter(User.id == tok.user_id).first()
