import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import get_db
import models
import schemas
from core import local_auth
from core.firebase_auth import get_current_user, verify_firebase_token
from core.rls import email_account_kind, find_user_id_by_email, find_user_id_by_firebase_uid, load_user, set_rls_user

router = APIRouter(prefix="/api/auth", tags=["Auth"])


def _split_name(full_name: str) -> tuple:
    first, _, last = full_name.strip().partition(" ")
    return first, last.strip()


@router.post("/sync", response_model=schemas.CurrentUserResponse)
def sync_user(claims: dict = Depends(verify_firebase_token), db: Session = Depends(get_db)):
    """Called after every Google sign-in. Finds the account for this Firebase user, or --
    on first-ever sign-in -- either links it to the existing account with the same
    (verified) email or creates a new one with an empty Profile. There is one account
    per email: a person who registered with a password and later uses Google (or the
    reverse) always lands on the same user row.
    """
    uid = claims["uid"]
    email = (claims.get("email") or "").strip().lower()
    name = claims.get("name") or ""

    user_id = find_user_id_by_firebase_uid(db, uid)
    user = load_user(db, user_id) if user_id else None

    if user is None and email:
        existing_id = find_user_id_by_email(db, email)
        if existing_id:
            if not claims.get("email_verified"):
                raise HTTPException(
                    status_code=409,
                    detail="An account with this email already exists. Sign in with your password instead.",
                )
            user = load_user(db, existing_id)
            user.firebase_uid = uid
            # The password was set on an email nobody had verified, so it can't be
            # trusted to belong to this person -- drop it so a stranger who pre-registered
            # this address can't keep access to the account the real owner just claimed.
            user.password_hash = None

    if user is None:
        first, last = _split_name(name)
        set_rls_user(db, uid)
        user = models.User(
            id=uid, firebase_uid=uid, email=email, display_name=name, first_name=first, last_name=last
        )
        db.add(user)
        db.flush()
        db.add(models.Profile(user_id=uid, email=email, full_name=name))
    elif name and not user.first_name and not user.last_name:
        user.first_name, user.last_name = _split_name(name)

    db.commit()
    db.refresh(user)
    return user


@router.post("/register", response_model=schemas.AuthTokenResponse, status_code=201)
def register(payload: schemas.RegisterRequest, db: Session = Depends(get_db)):
    """Creates an email/password account (no email verification) and signs it in."""
    existing_kind = email_account_kind(db, payload.email)
    if existing_kind:
        # Never attach a password to an existing account here: the email isn't verified,
        # so anyone could claim someone else's Google account this way.
        detail = (
            "An account with this email already exists. Try signing in."
            if existing_kind == "password"
            else "This email is already registered with Google. Use \"Sign in with Google\"."
        )
        raise HTTPException(status_code=409, detail=detail)

    full_name = f"{payload.first_name} {payload.last_name}"
    user_id = uuid.uuid4().hex
    set_rls_user(db, user_id)
    user = models.User(
        id=user_id,
        email=payload.email,
        display_name=full_name,
        first_name=payload.first_name,
        last_name=payload.last_name,
        password_hash=local_auth.hash_password(payload.password),
    )
    db.add(user)
    db.flush()
    db.add(models.Profile(user_id=user.id, email=payload.email, full_name=full_name))
    try:
        db.commit()
    except IntegrityError:
        # Lost a race with another registration for the same email.
        db.rollback()
        raise HTTPException(status_code=409, detail="An account with this email already exists. Try signing in.")
    db.refresh(user)
    return {"token": local_auth.create_access_token(user.id), "user": user}


@router.post("/login", response_model=schemas.AuthTokenResponse)
def login(payload: schemas.LoginRequest, db: Session = Depends(get_db)):
    user_id = find_user_id_by_email(db, payload.email, password_accounts_only=True)
    user = load_user(db, user_id) if user_id else None
    # Always run one scrypt verification, even for an unknown email, so timing doesn't
    # reveal which emails have accounts.
    stored_hash = user.password_hash if user else local_auth.DUMMY_PASSWORD_HASH
    password_ok = local_auth.verify_password(payload.password, stored_hash)
    if not user or not password_ok:
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    return {"token": local_auth.create_access_token(user.id), "user": user}


@router.post("/extension-token", response_model=schemas.AuthTokenResponse)
def issue_extension_token(current_user: models.User = Depends(get_current_user)):
    """Issues a token for the Backedstory Chrome extension, for whoever is signed in to the
    web app. The web app hands it to the extension, so the extension always uses the same
    account as the site. It is our own JWT rather than the caller's token, so it also works
    for Google accounts, whose Firebase ID tokens expire hourly and can't be refreshed by
    the extension."""
    return {"token": local_auth.create_access_token(current_user.id), "user": current_user}


@router.get("/me", response_model=schemas.CurrentUserResponse)
def get_me(current_user: models.User = Depends(get_current_user)):
    return current_user
