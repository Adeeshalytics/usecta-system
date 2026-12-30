"""The Ask assistant endpoint, against a fake network: nothing leaves the
machine and no quota is used."""
import json
import uuid
from datetime import datetime

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.core import ratelimit
from app.core.security import create_access_token
from app.database import SessionLocal
from app.main import app
from app.models.trader import Trader
from app.models.tender import Tender
from app.models.user import User
from app.services import assistant

client = TestClient(app)
REF = "ZQA/05/2092"


THOUGHT = {"type": "thought", "signature": "sig", "summary": []}


def message(steps: list, status: str = "completed") -> dict:
    return {"status": status, "steps": steps, "usage": {"total_input_tokens": 1, "total_output_tokens": 1}}


def call(name: str, /, **args) -> dict:
    return message([THOUGHT, {"type": "function_call", "id": f"fc_{uuid.uuid4().hex[:8]}", "name": name,
                              "arguments": args}], "requires_action")


def text(words: str) -> list:
    return [{"type": "model_output", "content": [{"type": "text", "text": words}]}]


def final(answer: str, rows: list, general: str = "") -> dict:
    return message([THOUGHT, *text(json.dumps({"answer": answer, "general": general, "rows": rows}))])


@pytest.fixture
def gemini(monkeypatch):
    """Scripted replies; .sent collects the request bodies."""
    class Fake:
        replies: list = []
        sent: list = []
        status = 200

        def handle(self, request):
            assert request.headers["x-goog-api-key"] == "test-key" and "test-key" not in str(request.url)
            self.sent.append(json.loads(request.content))
            if self.status != 200:
                return httpx.Response(self.status, json={"error": {"code": self.status, "message": "no"}})
            return httpx.Response(200, json=self.replies.pop(0) if len(self.replies) > 1 else self.replies[0])

    fake = Fake()
    fake.replies, fake.sent = [], []
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(assistant, "RETRY_WAIT", 0)
    monkeypatch.setattr(assistant, "_client", lambda: httpx.Client(transport=httpx.MockTransport(fake.handle)))
    ratelimit._hits.clear()
    yield fake
    ratelimit._hits.clear()


@pytest.fixture
def staff():
    db = SessionLocal()
    user = db.query(User).filter(User.role == "admin").first()
    t = Tender(reference=REF, status="active", closing_date=datetime(2092, 11, 3, 10, 0))
    db.add(t)
    db.commit()
    tid = t.id
    yield {"Authorization": f"Bearer {create_access_token(str(user.id), {'role': 'admin'})}"}
    db.query(Tender).filter(Tender.id == tid).delete()
    db.commit()
    db.close()


def ask(headers, *texts):
    turns = [{"role": "user" if i % 2 == 0 else "assistant", "content": t} for i, t in enumerate(texts)]
    return client.post("/api/assistant/ask", headers=headers, json={"messages": turns})


def test_answer_comes_with_the_database_row(gemini, staff):
    gemini.replies = [call("find_tenders", reference="ZQA 5 2092"), final("It closes on 3 November 2092 at 10:00.", ["t1", "b7"])]
    r = ask(staff, "When does ZQA 5 2092 close?")
    assert r.status_code == 200, r.text
    assert r.json()["answer"] == "It closes on 3 November 2092 at 10:00."
    [table] = r.json()["tables"]
    assert table["rows"][0]["cells"][0] == REF and "3 November 2092, 10:00" in table["rows"][0]["cells"]
    first, second = gemini.sent
    assert first["store"] is False and second["store"] is False  # Google keeps no conversation for later turns
    thought, asked, result = second["input"][-3:]
    assert thought == THOUGHT and asked["type"] == "function_call"  # sent back exactly as received
    assert result["type"] == "function_result" and result["call_id"] == asked["id"]
    assert REF in result["result"][0]["text"]


def test_follow_up_keeps_the_conversation(gemini, staff):
    gemini.replies = [final("ok", [])]
    assert ask(staff, "Lowest price?", "USD 5.", "And second?").status_code == 200
    assert [(m["type"], m["content"][0]["text"]) for m in gemini.sent[0]["input"]] == [
        ("user_input", "Lowest price?"), ("model_output", "USD 5."), ("user_input", "And second?")]


def test_bad_look_up_input_is_reported_back_not_a_crash(gemini, staff):
    gemini.replies = [call("bid_prices", limit="lots"), call("no_such_tool"), final("Sorry.", [])]
    assert ask(staff, "x").status_code == 200
    for sent in gemini.sent[1:]:
        assert sent["input"][-1]["is_error"] is True


def test_look_up_rounds_are_capped(gemini, staff):
    gemini.replies = [call("find_tenders")]
    r = ask(staff, "loop")
    assert r.status_code == 502 and len(gemini.sent) == assistant.MAX_ROUNDS
    assert gemini.sent[-1]["generation_config"]["tool_choice"] == "none"


@pytest.mark.parametrize("stop", ["incomplete", "failed", "cancelled"])
def test_incomplete_replies_are_never_shown_as_answers(gemini, staff, stop):
    gemini.replies = [message(text('{"answer": "USD 1", "general": "", "rows": []}'), stop)]
    assert ask(staff, "x").status_code == 502


@pytest.mark.parametrize("upstream", [400, 401, 403, 404, 429, 500, 503])
def test_service_problems_give_a_plain_message(gemini, staff, upstream):
    gemini.replies, gemini.status = [{}], upstream
    r = ask(staff, "x")
    assert r.status_code == 503 and "test-key" not in r.text and "assistant" in r.json()["detail"].lower()


def test_not_set_up_without_a_key(staff, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    assert client.get("/api/assistant/status", headers=staff).json() == {"configured": False}
    assert ask(staff, "x").status_code == 503


@pytest.mark.parametrize("role", ["supplier", "buyer"])
def test_suppliers_and_buyers_are_refused(gemini, role):
    db = SessionLocal()
    u = User(email=f"_test_{uuid.uuid4().hex[:8]}@example.com", name="_test", password_hash="x", role=role)
    db.add(u)
    db.commit()
    h = {"Authorization": f"Bearer {create_access_token(str(u.id), {'role': role})}"}
    try:
        assert ask(h, "x").status_code == 403
        assert client.get("/api/assistant/status", headers=h).status_code == 403
        assert ask({}, "x").status_code == 401 and not gemini.sent
    finally:
        db.delete(u)
        db.commit()
        db.close()


def test_question_limit_per_person(gemini, staff):
    gemini.replies = [final("ok", [])]
    codes = [ask(staff, "x").status_code for _ in range(31)]
    assert codes[:30] == [200] * 30 and codes[30] == 429


def test_conversation_must_end_with_a_question_and_stay_short(gemini, staff):
    assert ask(staff, "q", "a").status_code == 422
    assert ask(staff, "x" * 4001).status_code == 422
    assert ask(staff, "   ").status_code == 422


def test_general_knowledge_is_kept_apart_from_the_records(gemini, staff):
    gemini.replies = [final("", [], "It is a corticosteroid used for inflammation.")]
    r = ask(staff, "What is prednisolone used for?").json()
    assert r == {"answer": "", "general": "It is a corticosteroid used for inflammation.", "tables": []}
    gemini.replies = [final("It closes on 3 November.", [])]
    assert ask(staff, "When does it close?").json()["general"] == ""


def test_a_reply_with_nothing_in_it_is_not_an_answer(gemini, staff):
    gemini.replies = [final(" ", [], "")]
    assert ask(staff, "x").status_code == 502


def test_running_out_of_free_questions_is_explained(gemini, staff):
    gemini.replies, gemini.status = [{}], 429
    assert "free" in ask(staff, "x").json()["detail"].lower() and len(gemini.sent) == 1


def test_a_busy_service_is_tried_once_more(gemini, staff):
    gemini.replies, gemini.status = [{}], 503
    ask(staff, "x")
    assert len(gemini.sent) == 2


def test_contact_details_stay_in_the_portal(gemini, staff):
    db = SessionLocal()
    m = Trader(company_name="Zzqx Test Pharma", contact_person="Priv Person", email="priv@example.com", phone="0771234567")
    db.add(m)
    db.commit()
    try:
        gemini.replies = [call("find_companies", name="Zzqx Test Pharma"), final("Details are in the table.", ["c1"])]
        r = ask(staff, "Contact for Zzqx Test Pharma?")
        sent = json.dumps(gemini.sent)
        assert "Zzqx Test Pharma" in gemini.sent[1]["input"][-1]["result"][0]["text"]
        assert not any(private in sent for private in ("Priv Person", "priv@example.com", "0771234567"))
        assert "priv@example.com" in r.text and "0771234567" in r.text
    finally:
        db.delete(m)
        db.commit()
        db.close()


def test_questions_use_the_quick_settings(gemini, staff):
    """Measured on the free tier, 2026-12-30: gemini-3.5-flash-lite on low thinking answered in 2-7 s;
    gemini-helium and gemini-3.8-flash took 25 s to over a minute."""
    assert type(settings).model_fields["ASSISTANT_MODEL"].default == "gemini-3.5-flash-lite"
    gemini.replies = [final("Hello.", [])]
    ask(staff, "Hello")
    assert gemini.sent[0]["generation_config"]["thinking_level"] == "low"


def test_a_silent_service_is_given_up_on_soon_and_explained(staff, monkeypatch):
    assert assistant._client().timeout.read <= 20

    def silent(request):
        raise httpx.ReadTimeout("no reply", request=request)

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(assistant, "_client", lambda: httpx.Client(transport=httpx.MockTransport(silent)))
    ratelimit._hits.clear()
    r = ask(staff, "When does ZQA 5 2092 close?")
    assert r.status_code == 503 and "taking too long" in r.json()["detail"]
