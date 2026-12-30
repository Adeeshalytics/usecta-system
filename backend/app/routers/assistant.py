"""Ask assistant: staff questions answered from the portal's own records."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.config import settings
from app.core.ratelimit import check
from app.database import get_db
from app.deps import require_staff
from app.models.user import User
from app.schemas.assistant import AskRequest, AskResponse, AssistantStatus
from app.services import assistant

router = APIRouter(prefix="/api/assistant", tags=["assistant"])


@router.get("/status", response_model=AssistantStatus)
def status():
    return {"configured": bool(settings.ANTHROPIC_API_KEY)}


@router.post("/ask", response_model=AskResponse)
def ask(body: AskRequest, user: User = Depends(require_staff), db: Session = Depends(get_db)):
    check("assistant", str(user.id), 30, 600, "That's a lot of questions at once. Please wait a few minutes.")
    try:
        return assistant.ask(db, [m.model_dump() for m in body.messages])
    except assistant.AssistantUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except assistant.NoAnswer as exc:
        print(f"[assistant] no answer: {exc}")
        raise HTTPException(status_code=502, detail="I couldn't work that one out. Please try asking it another way.") from exc
