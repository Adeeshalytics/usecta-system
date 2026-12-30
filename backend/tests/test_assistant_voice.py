"""The spoken voice of the Ask assistant, against a fake network."""
import base64
import json
import uuid

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.core import ratelimit
from app.core.security import create_access_token
from app.database import SessionLocal
from app.main import app
from app.models.user import User
from app.services import assistant_voice

client = TestClient(app)


def events(*chunks: bytes, end: str = "interaction.completed") -> bytes:
    lines = [{"event_type": "interaction.created"}]
    lines += [{"event_type": "step.delta", "delta": {"type": "audio", "data": base64.b64encode(c).decode()}} for c in chunks]
    return b"".join(b"event: x\ndata: " + json.dumps(e).encode() + b"\n\n" for e in [*lines, {"event_type": end}])


@pytest.fixture
def google(monkeypatch):
    class Fake:
        status, body = 200, events(b"\x01\x02", b"\x03\x04")
        sent: list = []

        def handle(self, request):
            assert request.headers["x-goog-api-key"] == "test-key" and "test-key" not in str(request.url)
            self.sent.append(json.loads(request.content))
            return httpx.Response(self.status, content=self.body)

    fake = Fake()
    fake.sent = []
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(assistant_voice, "_client", lambda: httpx.Client(transport=httpx.MockTransport(fake.handle)))
    assistant_voice._kept.clear()
    ratelimit._hits.clear()
    yield fake
    assistant_voice._kept.clear()
    ratelimit._hits.clear()


@pytest.fixture
def staff():
    db = SessionLocal()
    user = db.query(User).filter(User.role == "admin").first()
    db.close()
    return {"Authorization": f"Bearer {create_access_token(str(user.id), {'role': 'admin'})}"}


def say(headers, text="It closes on 3 November."):
    return client.post("/api/assistant/voice", headers=headers, json={"text": text})


def test_the_words_come_back_as_sound(google, staff):
    r = say(staff)
    assert r.status_code == 200 and r.content == b"\x01\x02\x03\x04"
    assert r.headers["content-type"].startswith("audio/l16")
    [sent] = google.sent
    [words] = sent["input"][0]["content"]
    assert words["text"] == "It closes on 3 November." and "British" in words["annotations"][0]["style"]
    assert sent["store"] is False and sent["stream"] is True


def test_text_cannot_smuggle_in_voice_directions(google, staff):
    say(staff, "Hello <scream> there")
    assert google.sent[0]["input"][0]["content"][0]["text"] == "Hello scream there"


@pytest.mark.parametrize("upstream", [400, 401, 429, 500])
def test_no_voice_is_reported_so_the_browser_can_step_in(google, staff, upstream):
    google.status, google.body = upstream, b'{"error": {"message": "no"}}'
    r = say(staff)
    assert r.status_code == 503 and "test-key" not in r.text


def test_an_empty_recording_counts_as_no_voice(google, staff):
    google.body = events(end="error")
    assert say(staff).status_code == 503


def test_short_phrases_are_kept_to_save_the_free_allowance(google, staff):
    assert say(staff, "Goodbye.").content == say(staff, "Goodbye.").content == b"\x01\x02\x03\x04"
    assert len(google.sent) == 1
    long = "The lowest price was 196.90 US dollars. " * 4
    say(staff, long)
    say(staff, long)
    assert len(google.sent) == 3  # answers are not kept


def test_a_cut_off_phrase_is_not_kept(google, staff):
    google.body = events(b"\x01\x02", end="error")
    say(staff, "Goodbye.")
    say(staff, "Goodbye.")
    assert len(google.sent) == 2


def test_without_a_key_there_is_no_voice(google, staff, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    assert say(staff).status_code == 503 and not google.sent


def test_only_staff_and_only_reasonable_lengths(google, staff):
    assert say({}).status_code == 401
    assert say(staff, " ").status_code == 422 and say(staff, "x" * 2001).status_code == 422
    db = SessionLocal()
    u = User(email=f"_test_{uuid.uuid4().hex[:8]}@example.com", name="_test", password_hash="x", role="supplier")
    db.add(u)
    db.commit()
    try:
        assert say({"Authorization": f"Bearer {create_access_token(str(u.id), {'role': 'supplier'})}"}).status_code == 403
    finally:
        db.delete(u)
        db.commit()
        db.close()
    assert not google.sent
