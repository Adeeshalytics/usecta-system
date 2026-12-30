from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.security import decode_token, password_mark
from app.database import get_db
from app.models.supplier import Supplier
from app.models.user import STAFF_ROLES, SUPPLIER_ROLE, User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

_credentials_exc = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Could not validate credentials",
    headers={"WWW-Authenticate": "Bearer"},
)


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    payload = decode_token(token)
    if not payload or payload.get("type") != "access":
        raise _credentials_exc
    user_id = payload.get("sub")
    if not user_id:
        raise _credentials_exc
    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active:
        raise _credentials_exc
    # Sign-ins from before marks were added have none; they run out within a day.
    if "pw" in payload and payload["pw"] != password_mark(user.password_hash):
        raise _credentials_exc
    return user


def require_staff(user: User = Depends(get_current_user)) -> User:
    """USECTA staff only. Guards every route outside the supplier portal."""
    if user.role not in STAFF_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="USECTA staff access only"
        )
    return user


def require_admin(user: User = Depends(require_staff)) -> User:
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required"
        )
    return user


def require_supplier_account(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> User:
    """A portal user whose supplier company is not blocked. Email verification is
    not required here: this guards the account pages (profile, verify email)."""
    if user.role != SUPPLIER_ROLE or not user.supplier_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Supplier portal access only"
        )
    supplier = db.query(Supplier).filter(Supplier.id == user.supplier_id).first()
    if not supplier or supplier.status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="This supplier account is blocked"
        )
    return user


def require_supplier(user: User = Depends(require_supplier_account)) -> User:
    """Tenders and offers. No email verification: like buyers, suppliers can use
    the portal straight after signing up (password reset still goes by email)."""
    return user


def require_buyer(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> User:
    """A buyer portal user whose buyer company is not blocked."""
    from app.models.buyer import BUYER_ROLE, Buyer

    if user.role != BUYER_ROLE or not user.buyer_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Buyer portal access only")
    buyer = db.query(Buyer).filter(Buyer.id == user.buyer_id).first()
    if not buyer or buyer.status != "active":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This buyer account is blocked")
    return user
