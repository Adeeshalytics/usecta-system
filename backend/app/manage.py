"""Staff account management from the command line (run on the server).

    docker compose -f docker-compose.prod.yml exec backend python -m app.manage list
    docker compose -f docker-compose.prod.yml exec backend python -m app.manage add-staff pavith@usecta.com "Pavith" admin
    docker compose -f docker-compose.prod.yml exec backend python -m app.manage set-password pavith@usecta.com
    docker compose -f docker-compose.prod.yml exec backend python -m app.manage disable admin@spmc.local

Passwords are asked for at a hidden prompt, so they never appear in the shell
history or the logs.
"""
import getpass
import sys

from sqlalchemy import func

from app.core.security import hash_password
from app.database import SessionLocal
from app.models.user import STAFF_ROLES, User

USAGE = __doc__


def _ask_password() -> str:
    while True:
        pw = getpass.getpass("New password (12+ characters): ")
        if len(pw) < 12:
            print("Too short.")
            continue
        if pw != getpass.getpass("Repeat password: "):
            print("Passwords don't match.")
            continue
        return pw


def _user(db, email: str) -> User:
    u = db.query(User).filter(func.lower(User.email) == email.lower()).first()
    if not u:
        sys.exit(f"No user with email {email}")
    return u


def main(argv: list[str]) -> None:
    if not argv:
        sys.exit(USAGE)
    cmd, args = argv[0], argv[1:]
    db = SessionLocal()
    try:
        if cmd == "list":
            for u in db.query(User).filter(User.role.in_(STAFF_ROLES)).order_by(User.created_at):
                print(f"{u.email:<35} {u.role:<8} {'active' if u.is_active else 'DISABLED'}  {u.name}")
        elif cmd == "add-staff" and len(args) == 3:
            email, name, role = args
            if role not in STAFF_ROLES:
                sys.exit(f"Role must be one of {', '.join(STAFF_ROLES)}")
            if db.query(User).filter(func.lower(User.email) == email.lower()).first():
                sys.exit(f"{email} already exists (use set-password)")
            db.add(User(email=email.lower(), name=name, role=role, password_hash=hash_password(_ask_password()),
                        email_verified=True, is_active=True, notification_prefs={}))
            db.commit()
            print(f"Created {role} {email}")
        elif cmd == "set-password" and len(args) == 1:
            u = _user(db, args[0])
            u.password_hash = hash_password(_ask_password())
            u.is_active = True
            db.commit()
            print(f"Password updated for {u.email}")
        elif cmd == "disable" and len(args) == 1:
            u = _user(db, args[0])
            u.is_active = False
            db.commit()
            print(f"Disabled {u.email}")
        else:
            sys.exit(USAGE)
    finally:
        db.close()


if __name__ == "__main__":
    main(sys.argv[1:])
