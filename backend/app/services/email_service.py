"""Transactional email delivery behind a pluggable backend.

Business code never talks to a provider directly: it calls the named helpers in
app.services.portal_emails (or send_email here), and EMAIL_BACKEND picks how the
message leaves the system:

- "console" (default): the email is written to the backend log. Nothing is sent.
- "resend": delivered through the Resend HTTP API. Needs RESEND_API_KEY (kept in
  the server environment only) and a verified sending domain.

A failure to send never fails the request that triggered it.
"""
import json
import urllib.error
import urllib.request
from dataclasses import dataclass

from app.config import settings


@dataclass
class Email:
    to: list[str]
    subject: str
    text: str


class ConsoleBackend:
    def send(self, email: Email) -> bool:
        banner = "=" * 70
        print(
            f"\n{banner}\n[email:console] To: {', '.join(email.to)}\n"
            f"Subject: {email.subject}\n\n{email.text}\n{banner}\n",
            flush=True,
        )
        return True


class ResendBackend:
    URL = "https://api.resend.com/emails"

    def send(self, email: Email) -> bool:
        body = json.dumps(
            {
                "from": settings.EMAIL_FROM,
                "to": email.to,
                "subject": email.subject,
                "text": email.text,
            }
        ).encode()
        req = urllib.request.Request(
            self.URL,
            data=body,
            method="POST",
            headers={
                "Authorization": f"Bearer {settings.RESEND_API_KEY}",
                "Content-Type": "application/json",
                # Resend's firewall rejects Python's default "Python-urllib" agent
                # (Cloudflare error 1010), so identify the app explicitly.
                "User-Agent": "usecta-procurement/1.0",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                return 200 <= resp.status < 300
        except urllib.error.HTTPError as exc:
            # Surface Resend's own explanation (e.g. unverified domain, bad key).
            detail = exc.read().decode(errors="replace")[:300]
            raise RuntimeError(f"Resend HTTP {exc.code}: {detail}") from None


def _backend():
    if settings.EMAIL_BACKEND == "resend" and settings.RESEND_API_KEY:
        return ResendBackend()
    return ConsoleBackend()


def is_configured() -> bool:
    """True when email actually leaves the system (not just logged)."""
    return isinstance(_backend(), ResendBackend)


def staff_recipients() -> list[str]:
    return [e.strip() for e in settings.STAFF_NOTIFY_EMAILS.split(",") if e.strip()]


def send_email(to: str | list[str], subject: str, body: str) -> bool:
    """Send a plain-text email. Returns True on success, False if not sent."""
    recipients = [r for r in ([to] if isinstance(to, str) else to) if r]
    if not recipients:
        return False
    try:
        return _backend().send(Email(to=recipients, subject=subject, text=body))
    except Exception as exc:  # pragma: no cover - network dependent
        print(f"[email] send to {', '.join(recipients)} failed: {exc}", flush=True)
        return False


if __name__ == "__main__":  # python -m app.services.email_service you@example.com
    import sys

    if len(sys.argv) != 2:
        sys.exit("usage: python -m app.services.email_service <recipient>")
    backend = type(_backend()).__name__
    ok = send_email(sys.argv[1], "USECTA Supplier Portal test email",
                    "If you can read this, transactional email from the portal is working.")
    print(f"backend={backend} sent={ok}")
