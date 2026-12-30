"""The Ask assistant endpoint. The real Anthropic SDK runs against a fake
network, so nothing leaves the machine and nothing is billed."""
import json
import uuid
from datetime import datetime

import anthropic
import httpx2
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.core import ratelimit
from app.core.security import create_access_token
from app.database import SessionLocal
from app.main import app
from app.models.tender import Tender
from app.models.user import User
from app.services import assistant

client = TestClient(app)
REF = "ZQA/05/2092"


def message(content: list, stop: str = "end_turn") -> dict:
    return {"id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-5-6", "content": content,
            "stop_reason": stop, "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1}}


def call(name: str, **args) -> dict:
    return message([{"type": "tool_use", "id": f"toolu_{uuid.uuid4().hex[:8]}", "name": name, "input": args}], "tool_use")


def final(answer: str, rows: list, general: str = "") -> dict:
    return message([{"type": "text", "text": json.dumps({"answer": answer, "general": general, "rows": rows})}])


@pytest.fixture
def claude(monkeypatch):
    """Scripted replies; .sent collects the request bodies."""
    class Fake:
        replies: list = []
        sent: list = []
        status = 200

        def handle(self, request):
            self.sent.append(json.loads(request.content))
            if self.status != 200:
                return httpx2.Response(self.status, json={"type": "error", "error": {"type": "x", "message": "no"}})
            return httpx2.Response(200, json=self.replies.pop(0) if len(self.replies) > 1 else self.replies[0])

    fake = Fake()
    fake.replies, fake.sent = [], []
    monkeypatch.setattr(settings, "ANTHROPIC_API_KEY", "test-key")
    monkeypatch.setattr(assistant, "_client", lambda: anthropic.Anthropic(
        api_key="test-key", max_retries=0,
        http_client=anthropic.DefaultHttpxClient(transport=httpx2.MockTransport(fake.handle))))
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


def test_answer_comes_with_the_database_row(claude, staff):
    claude.replies = [call("find_tenders", reference="ZQA 5 2092"), final("It closes on 3 November 2092 at 10:00.", ["t1", "b7"])]
    r = ask(staff, "When does ZQA 5 2092 close?")
    assert r.status_code == 200, r.text
    assert r.json()["answer"] == "It closes on 3 November 2092 at 10:00."
    [table] = r.json()["tables"]
    assert table["rows"][0]["cells"][0] == REF and "3 November 2092, 10:00" in table["rows"][0]["cells"]
    result = claude.sent[1]["messages"][-1]["content"][0]
    assert result["type"] == "tool_result" and REF in json.dumps(result["content"])


def test_follow_up_keeps_the_conversation(claude, staff):
    claude.replies = [final("ok", [])]
    assert ask(staff, "Lowest price?", "USD 5.", "And second?").status_code == 200
    assert [m["content"] for m in claude.sent[0]["messages"]] == ["Lowest price?", "USD 5.", "And second?"]


def test_bad_look_up_input_is_reported_back_not_a_crash(claude, staff):
    claude.replies = [call("bid_prices", limit="lots"), call("no_such_tool"), final("Sorry.", [])]
    assert ask(staff, "x").status_code == 200
    for sent in claude.sent[1:]:
        assert sent["messages"][-1]["content"][0]["is_error"] is True


def test_look_up_rounds_are_capped(claude, staff):
    claude.replies = [call("find_tenders")]
    r = ask(staff, "loop")
    assert r.status_code == 502 and len(claude.sent) == assistant.MAX_ROUNDS
    assert claude.sent[-1]["tool_choice"] == {"type": "none"}


@pytest.mark.parametrize("stop", ["refusal", "max_tokens", "schema_enforcement_failed"])
def test_incomplete_replies_are_never_shown_as_answers(claude, staff, stop):
    claude.replies = [message([{"type": "text", "text": '{"answer": "USD 1", "rows": []}'}], stop)]
    assert ask(staff, "x").status_code == 502


@pytest.mark.parametrize("upstream", [400, 401, 429, 500])
def test_service_problems_give_a_plain_message(claude, staff, upstream):
    claude.replies, claude.status = [{}], upstream
    r = ask(staff, "x")
    assert r.status_code == 503 and "test-key" not in r.text and "assistant" in r.json()["detail"].lower()


def test_not_set_up_without_a_key(staff, monkeypatch):
    monkeypatch.setattr(settings, "ANTHROPIC_API_KEY", "")
    assert client.get("/api/assistant/status", headers=staff).json() == {"configured": False}
    assert ask(staff, "x").status_code == 503


@pytest.mark.parametrize("role", ["supplier", "buyer"])
def test_suppliers_and_buyers_are_refused(claude, role):
    db = SessionLocal()
    u = User(email=f"_test_{uuid.uuid4().hex[:8]}@example.com", name="_test", password_hash="x", role=role)
    db.add(u)
    db.commit()
    h = {"Authorization": f"Bearer {create_access_token(str(u.id), {'role': role})}"}
    try:
        assert ask(h, "x").status_code == 403
        assert client.get("/api/assistant/status", headers=h).status_code == 403
        assert ask({}, "x").status_code == 401 and not claude.sent
    finally:
        db.delete(u)
        db.commit()
        db.close()


def test_question_limit_per_person(claude, staff):
    claude.replies = [final("ok", [])]
    codes = [ask(staff, "x").status_code for _ in range(31)]
    assert codes[:30] == [200] * 30 and codes[30] == 429


def test_conversation_must_end_with_a_question_and_stay_short(claude, staff):
    assert ask(staff, "q", "a").status_code == 422
    assert ask(staff, "x" * 4001).status_code == 422
    assert ask(staff, "   ").status_code == 422


def test_general_knowledge_is_kept_apart_from_the_records(claude, staff):
    claude.replies = [final("", [], "It is a corticosteroid used for inflammation.")]
    r = ask(staff, "What is prednisolone used for?").json()
    assert r == {"answer": "", "general": "It is a corticosteroid used for inflammation.", "tables": []}
    claude.replies = [final("It closes on 3 November.", [])]
    assert ask(staff, "When does it close?").json()["general"] == ""


def test_a_reply_with_nothing_in_it_is_not_an_answer(claude, staff):
    claude.replies = [final(" ", [], "")]
    assert ask(staff, "x").status_code == 502
