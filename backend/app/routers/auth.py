from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core import ratelimit
from app.core.security import (
    decode_token,
    hash_password,
    password_mark,
    sign_in_tokens,
    verify_password,
)
from app.database import get_db
from app.deps import get_current_user, require_admin, require_staff
from app.models.user import STAFF_ROLES, User
from app.schemas.auth import ChangePassword, RefreshRequest, Token, UserCreate, UserOut

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login", response_model=Token, dependencies=[Depends(ratelimit.limit("login", 20, 900))])
def login(
    form: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    # OAuth2PasswordRequestForm uses `username`; we treat it as email.
    user = db.query(User).filter(func.lower(User.email) == form.username.strip().lower()).first()
    if not user or not verify_password(form.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="This account is disabled"
        )
    return Token(**sign_in_tokens(user))


@router.post("/refresh", response_model=Token)
def refresh(body: RefreshRequest, db: Session = Depends(get_db)):
    payload = decode_token(body.refresh_token)
    if not payload or payload.get("type") != "refresh":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token"
        )
    user = db.query(User).filter(User.id == payload.get("sub")).first()
    if not user or not user.is_active or payload.get("pw") != password_mark(user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token"
        )
    return Token(**sign_in_tokens(user))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.post("/change-password", response_model=Token)
def change_password(
    body: ChangePassword, db: Session = Depends(get_db), user: User = Depends(require_staff)
):
    """Signs out every other device; the answer is a fresh sign-in for this one."""
    ratelimit.check("change-password", str(user.id), 10, 900,
                    "Too many attempts. Please wait a few minutes.")
    # 400, not 401: the portal takes a 401 as "signed out".
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Your current password is not right")
    if body.new_password == body.current_password:
        raise HTTPException(status_code=400, detail="Choose a password different from your current one")
    user.password_hash = hash_password(body.new_password)
    db.commit()
    return Token(**sign_in_tokens(user))


@router.get("/users", response_model=list[UserOut])
def list_users(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return db.query(User).order_by(User.created_at).all()


@router.post("/users", response_model=UserOut, status_code=201)
def create_user(
    body: UserCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    if body.role not in STAFF_ROLES:
        raise HTTPException(status_code=400, detail="Role must be admin, analyst or viewer")
    if db.query(User).filter(User.email == body.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    user = User(
        name=body.name,
        email=body.email,
        role=body.role,
        password_hash=hash_password(body.password),
        notification_prefs={},
        email_verified=True,  # created by an admin, not self-registered
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user
