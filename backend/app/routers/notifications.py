from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.user import Notification, User
from app.schemas.notification import NotificationOut, PrefsUpdate, UnreadCount
from app.services.notification_generator import DEFAULT_PREFS, generate_for_user

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


@router.get("", response_model=list[NotificationOut])
def list_notifications(
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    # Lazily generate on fetch (frontend polls ~60s).
    generate_for_user(db, user)
    return (
        db.query(Notification)
        .filter(Notification.user_id == user.id)
        .order_by(Notification.read.asc(), Notification.created_at.desc())
        .limit(100)
        .all()
    )


@router.get("/unread-count", response_model=UnreadCount)
def unread_count(
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    generate_for_user(db, user)
    n = (
        db.query(Notification)
        .filter(Notification.user_id == user.id, Notification.read.is_(False))
        .count()
    )
    return UnreadCount(unread=n)


@router.patch("/{notification_id}/read", response_model=NotificationOut)
def mark_read(
    notification_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    n = (
        db.query(Notification)
        .filter(Notification.id == notification_id, Notification.user_id == user.id)
        .first()
    )
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found")
    n.read = True
    db.commit()
    db.refresh(n)
    return n


@router.post("/read-all")
def mark_all_read(
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    db.query(Notification).filter(
        Notification.user_id == user.id, Notification.read.is_(False)
    ).update({Notification.read: True})
    db.commit()
    return {"status": "ok"}


@router.get("/preferences")
def get_preferences(user: User = Depends(get_current_user)):
    prefs = dict(DEFAULT_PREFS)
    prefs.update(user.notification_prefs or {})
    return prefs


@router.patch("/preferences")
def update_preferences(
    body: PrefsUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    prefs = dict(DEFAULT_PREFS)
    prefs.update(user.notification_prefs or {})
    for k, v in body.model_dump(exclude_unset=True).items():
        prefs[k] = v
    user.notification_prefs = prefs
    db.commit()
    return prefs
