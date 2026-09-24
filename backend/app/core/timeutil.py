"""Business-local time. Sri Lanka is UTC+05:30 with no daylight saving, so a
fixed offset is exact (and avoids depending on tzdata in the container)."""
from datetime import datetime, timedelta, timezone

from app.config import settings


def now_local() -> datetime:
    """Current Sri Lanka wall-clock time, naive (matches how dates are stored)."""
    offset = timedelta(minutes=settings.APP_UTC_OFFSET_MINUTES)
    return datetime.now(timezone.utc).astimezone(timezone(offset)).replace(tzinfo=None)


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)
