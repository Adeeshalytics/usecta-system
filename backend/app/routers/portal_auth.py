"""Public supplier-portal account endpoints: sign-up, email verification and
password reset. Login itself is the shared /api/auth/login."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core import ratelimit
from app.core.security import create_access_token, create_refresh_token, hash_password
from app.database import get_db
from app.models.supplier import Supplier
from app.models.user import SUPPLIER_ROLE, User
from app.schemas.auth import Token
from app.schemas.portal import ForgotPassword, ResetPassword, SupplierRegister, TokenBody
from app.services import auth_tokens, portal_emails
from app.services import offers as offers_svc

router = APIRouter(prefix="/api/portal/auth", tags=["portal-auth"])


@router.post(
    "/register",
    response_model=Token,
    status_code=201,
    dependencies=[Depends(ratelimit.limit("register", 5, 3600))],
)
def register(body: SupplierRegister, db: Session = Depends(get_db)):
    email = body.email.lower()
    if db.query(User).filter(func.lower(User.email) == email).first():
        raise HTTPException(status_code=400, detail="An account with this email already exists")
    supplier = Supplier(
        name=body.company_name.strip(),
        business_type=body.business_type,
        country=body.country.strip(),
        address=body.address,
        contact_person=body.contact_person.strip(),
        email=email,
        phone=body.phone,
        website=body.website,
        status="active",
    )
    db.add(supplier)
    db.flush()
    user = User(
        name=body.contact_person.strip(),
        email=email,
        password_hash=hash_password(body.password),
        role=SUPPLIER_ROLE,
        supplier_id=supplier.id,
        email_verified=False,
        notification_prefs={},
    )
    db.add(user)
    db.flush()
    raw = auth_tokens.issue(db, user, auth_tokens.VERIFY_EMAIL)
    offers_svc.notify_staff(db, f"New supplier registered: {supplier.name}",
                            f"{supplier.country} · {body.business_type}", "/supplier-portal/suppliers")
    db.commit()
    portal_emails.send_verification_email(user, raw)
    sub = str(user.id)
    return Token(
        access_token=create_access_token(sub, {"role": user.role}),
        refresh_token=create_refresh_token(sub),
    )


@router.post("/verify-email", dependencies=[Depends(ratelimit.limit("verify", 20, 3600))])
def verify_email(body: TokenBody, db: Session = Depends(get_db)):
    user = auth_tokens.consume(db, body.token, auth_tokens.VERIFY_EMAIL)
    if not user:
        raise HTTPException(status_code=400, detail="This verification link is invalid or has expired")
    user.email_verified = True
    db.commit()
    return {"status": "verified"}


@router.post("/forgot-password", dependencies=[Depends(ratelimit.limit("forgot", 5, 3600))])
def forgot_password(body: ForgotPassword, db: Session = Depends(get_db)):
    user = (
        db.query(User)
        .filter(func.lower(User.email) == body.email.lower(), User.role == SUPPLIER_ROLE,
                User.is_active.is_(True))
        .first()
    )
    if user:
        raw = auth_tokens.issue(db, user, auth_tokens.RESET_PASSWORD)
        db.commit()
        portal_emails.send_password_reset_email(user, raw)
    # Same answer either way, so the endpoint can't be used to discover accounts.
    return {"status": "If an account exists for this email, a reset link has been sent."}


@router.post("/reset-password", dependencies=[Depends(ratelimit.limit("reset", 10, 3600))])
def reset_password(body: ResetPassword, db: Session = Depends(get_db)):
    user = auth_tokens.consume(db, body.token, auth_tokens.RESET_PASSWORD)
    if not user:
        raise HTTPException(status_code=400, detail="This reset link is invalid or has expired")
    user.password_hash = hash_password(body.password)
    user.email_verified = True  # they proved control of the mailbox
    db.commit()
    return {"status": "Password updated. You can now sign in."}
