import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr, Field

from . import config
from .db import transaction

router = APIRouter(prefix="/api/auth")
bearer = HTTPBearer()

# 5 wrong passwords locks that email for 15 minutes (kept in memory, per server process)
MAX_FAILS, WINDOW = 5, 15 * 60
_fails: dict[str, list[float]] = defaultdict(list)
_DUMMY_HASH = bcrypt.hashpw(b"unused", bcrypt.gensalt())


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(max_length=72)


class Registration(Credentials):
    password: str = Field(min_length=8, max_length=72)
    full_name: str = Field(min_length=1, max_length=120)
    phone: str | None = None


class Agent(BaseModel):
    id: str
    email: str


def hash_password(password: str) -> str:
    raw = password.encode()
    if len(raw) > 72:  # bcrypt's limit
        raise HTTPException(422, "Password is too long")
    return bcrypt.hashpw(raw, bcrypt.gensalt()).decode()


def token_for(agent_id, email: str, version: int) -> dict:
    expires = datetime.now(timezone.utc) + timedelta(hours=12)
    payload = {"sub": str(agent_id), "email": email, "ver": version, "exp": expires}
    return {"token": jwt.encode(payload, config.JWT_SECRET, algorithm="HS256")}


@router.post("/register", status_code=201)
def register(body: Registration):
    if not config.ALLOW_SIGNUP:
        raise HTTPException(403, "New sign-ups are closed")
    email = body.email.lower()
    with transaction() as t:
        row = t.one("select register_agent(%s, %s, %s, %s) as id",
                    [email, hash_password(body.password), body.full_name, body.phone or ""])
    return token_for(row["id"], email, 1)


@router.post("/login")
def login(body: Credentials):
    email = body.email.lower()
    now = time.monotonic()
    recent = _fails[email] = [t for t in _fails[email] if now - t < WINDOW]
    if len(recent) >= MAX_FAILS:
        raise HTTPException(429, "Too many attempts. Try again in 15 minutes")
    with transaction() as t:
        rows = t.all("select * from find_login(%s)", [email])
    raw = body.password.encode()[:72]
    # always run bcrypt so response time does not reveal which emails exist
    try:
        good = bcrypt.checkpw(raw, rows[0]["password_hash"].encode() if rows else _DUMMY_HASH)
    except ValueError:  # a hash not made by this app: the password must be reset
        good = False
    if not (rows and good):
        recent.append(now)
        raise HTTPException(401, "Wrong email or password")
    _fails.pop(email, None)
    return token_for(rows[0]["id"], email, rows[0]["token_version"])


def current_agent(cred: HTTPAuthorizationCredentials = Depends(bearer)) -> Agent:
    expired = HTTPException(401, "Please sign in again")
    try:
        claims = jwt.decode(cred.credentials, config.JWT_SECRET, algorithms=["HS256"],
                            options={"require": ["sub", "exp", "ver"]})
    except jwt.InvalidTokenError:
        raise expired
    with transaction(claims["sub"]) as t:
        rows = t.all("select token_version from profiles where id = %s", [claims["sub"]])
    if not rows or rows[0]["token_version"] != claims["ver"]:
        raise expired
    return Agent(id=claims["sub"], email=claims["email"])
