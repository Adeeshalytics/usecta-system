"""SMTP email delivery (Phase 4). No-op unless SMTP_* settings are configured."""
import smtplib
from email.message import EmailMessage

from app.config import settings


def is_configured() -> bool:
    return bool(settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASS)


def send_email(to: str, subject: str, body: str) -> bool:
    """Send a plain-text email. Returns True on success, False if not sent."""
    if not is_configured() or not to:
        return False
    msg = EmailMessage()
    msg["From"] = settings.SMTP_USER
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(body)
    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as s:
            s.starttls()
            s.login(settings.SMTP_USER, settings.SMTP_PASS)
            s.send_message(msg)
        return True
    except Exception as exc:  # pragma: no cover - network dependent
        print(f"[email] send failed: {exc}")
        return False
