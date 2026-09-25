"""Buyer portal sign-up and password reset (public). Sign-in uses /api/auth/login."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core import ratelimit
from app.core.security import create_access_token, create_refresh_token, hash_password
from app.database import get_db
from app.models.buyer import BUYER_ROLE, Buyer
from app.models.user import User
from app.schemas.auth import Token
from app.schemas.buyer import BuyerRegister
from app.schemas.portal import ForgotPassword, ResetPassword
from app.services import auth_tokens, portal_emails
from app.services import offers as offers_svc

router = APIRouter(prefix="/api/buyer/auth", tags=["buyer-auth"])


@router.post("/register", response_model=Token, status_code=201,
             dependencies=[Depends(ratelimit.limit("buyer-register", 5, 3600))])
def register(body: BuyerRegister, db: Session = Depends(get_db)):
    email = body.email.lower()
    if db.query(User).filter(func.lower(User.email) == email).first():
        raise HTTPException(status_code=400, detail="An account with this email already exists. Please sign in.")
    buyer = Buyer(name=body.company_name.strip(), contact_person=body.contact_person.strip(), email=email,
                  phone=(body.phone or "").strip() or None, country=(body.country or "").strip() or None)
    db.add(buyer)
    db.flush()
    user = User(name=body.contact_person.strip(), email=email, password_hash=hash_password(body.password),
                role=BUYER_ROLE, buyer_id=buyer.id, email_verified=False, notification_prefs={})
    db.add(user)
    offers_svc.notify_staff(db, f"New buyer registered: {buyer.name}", buyer.country, "/buyer-requests",
                            type_="buyer_request")
    db.commit()
    sub = str(user.id)
    return Token(access_token=create_access_token(sub, {"role": user.role}), refresh_token=create_refresh_token(sub))


@router.post("/forgot-password", dependencies=[Depends(ratelimit.limit("buyer-forgot", 5, 3600))])
def forgot_password(body: ForgotPassword, db: Session = Depends(get_db)):
    user = (
        db.query(User)
        .filter(func.lower(User.email) == body.email.lower(), User.role == BUYER_ROLE, User.is_active.is_(True))
        .first()
    )
    if user:
        raw = auth_tokens.issue(db, user, auth_tokens.RESET_PASSWORD)
        db.commit()
        portal_emails.send_buyer_password_reset_email(user, raw)
    # Same answer either way, so the endpoint can't be used to discover accounts.
    return {"status": "If an account exists for this email, a reset link has been sent."}


@router.post("/reset-password", dependencies=[Depends(ratelimit.limit("buyer-reset", 10, 3600))])
def reset_password(body: ResetPassword, db: Session = Depends(get_db)):
    user = auth_tokens.consume(db, body.token, auth_tokens.RESET_PASSWORD)
    if not user or user.role != BUYER_ROLE:
        raise HTTPException(status_code=400, detail="This reset link is invalid or has expired")
    user.password_hash = hash_password(body.password)
    user.email_verified = True  # they proved control of the mailbox
    db.commit()
    return {"status": "Password updated. You can now sign in."}
