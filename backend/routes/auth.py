import os
"""Local account sessions. Only digests of high-entropy session IDs reach SQLite."""
import hashlib
import secrets
import threading
import time
from collections import defaultdict, deque
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field, SecretStr, field_validator
from sqlalchemy import delete, select

from backend.services.evidence import Account, Login, transaction

router = APIRouter(prefix="/api/auth", tags=["accounts"])
COOKIE = "pl_session"
LIFETIME = 8 * 3600
attempts = defaultdict(deque)
lock = threading.Lock()
hash_slot = threading.Semaphore(2)


class Credentials(BaseModel, extra="forbid"):
    username: str = Field(pattern=r"^[a-zA-Z0-9_.-]{3,48}$")
    password: SecretStr = Field(min_length=12, max_length=256)

    @field_validator("username")
    @classmethod
    def normalize(cls, value):
        return value.lower()


def limited(request, name):
    now = time.monotonic()
    ip = request.client.host if request.client else "local"
    with lock:
        for key in list(attempts):
            while attempts[key] and attempts[key][0] < now - 300:
                attempts[key].popleft()
            if not attempts[key]:
                del attempts[key]
        for key, cap in [(ip, 30), ((ip, name), 8)]:
            if len(attempts[key]) >= cap:
                raise HTTPException(429, "Too many attempts. Try again in five minutes.")
            attempts[key].append(now)


def derive(password, salt):
    with hash_slot:
        return hashlib.scrypt(password.get_secret_value().encode(), salt=salt,
                              n=2**17, r=8, p=1, maxmem=192 * 1024**2).hex()


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def user(db, request, required=True):
    login = db.get(Login, digest(request.cookies.get(COOKIE, "")))
    if login and login.expires > time.time():
        return db.get(Account, login.owner_id)
    if required:
        raise HTTPException(401, "Sign in again to access saved assessments.")


def authenticate(request, response, body, signup):
    limited(request, body.username)
    with transaction() as db:
        account = db.scalar(select(Account).where(Account.username == body.username))
        salt = account.salt if account and not signup else secrets.token_bytes(16)
    derived = derive(body.password, salt)
    token = secrets.token_urlsafe(32)
    with transaction() as db:
        account = db.scalar(select(Account).where(Account.username == body.username))
        if signup:
            if account:
                raise HTTPException(409, "Username unavailable.")
            account = Account(id=uuid4().hex, username=body.username, salt=salt,
                              password_hash=derived, created=time.time())
            db.add(account)
            db.flush()
        elif not account or not secrets.compare_digest(derived, account.password_hash):
            raise HTTPException(401, "Incorrect username or password.")
        db.execute(delete(Login).where(Login.id == digest(request.cookies.get(COOKIE, ""))))
        db.add(Login(id=digest(token), owner_id=account.id, expires=time.time() + LIFETIME))
    response.set_cookie(COOKIE, token, httponly=True, samesite="strict", path="/api",
                        secure=bool(os.getenv("PROPERTYLENS_ORIGIN")) or request.url.scheme == "https", max_age=LIFETIME)
    return {"username": body.username}


@router.post("/register", status_code=201)
def register(request: Request, response: Response, body: Credentials):
    return authenticate(request, response, body, True)


@router.post("/login")
def login(request: Request, response: Response, body: Credentials):
    return authenticate(request, response, body, False)


@router.get("/me")
def me(request: Request):
    with transaction() as db:
        account = user(db, request, False)
        return {"username": account.username if account else None}


@router.post("/logout")
def logout(request: Request, response: Response):
    with transaction() as db:
        db.execute(delete(Login).where(Login.id == digest(request.cookies.get(COOKIE, ""))))
    response.delete_cookie(COOKIE, path="/api", httponly=True, samesite="strict")
    return {"username": None}
