import asyncio
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

from app.config import settings
from app.database import database

router = APIRouter(prefix="/auth", tags=["Authentication"])

AccountRole = Literal["client", "developer"]
COOKIE_NAME = "briefready_session"

users = database["users"]
sessions = database["sessions"]


class RegisterInput(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=8, max_length=128)
    role: AccountRole


class LoginInput(BaseModel):
    email: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=1, max_length=128)
    remember: bool = False
    role: AccountRole | None = None


class UserResponse(BaseModel):
    id: str
    name: str
    email: str
    role: AccountRole | None = None


async def create_auth_indexes() -> None:
    await users.create_index("email", unique=True)
    await users.create_index("google_subject", unique=True, sparse=True)
    await sessions.create_index("expires_at", expireAfterSeconds=0)


def normalize_email(email: str) -> str:
    return email.strip().casefold()


def hash_password(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=2**17,
        r=8,
        p=1,
        maxmem=256 * 1024 * 1024,
    )


def session_key(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def public_user(user: dict) -> UserResponse:
    return UserResponse(
        id=str(user["_id"]),
        name=user["name"],
        email=user["email"],
        role=user.get("role"),
    )


def require_trusted_origin(request: Request) -> None:
    if request.headers.get("origin") not in settings.trusted_frontend_origins:
        raise HTTPException(
            status_code=403,
            detail="Request origin is not allowed.",
        )


@router.post("/register", response_model=UserResponse, status_code=201)
async def register(payload: RegisterInput, request: Request) -> UserResponse:
    require_trusted_origin(request)

    name = payload.name.strip()
    email = normalize_email(payload.email)
    local, separator, domain = email.partition("@")

    if (
        not name
        or not separator
        or not local
        or "." not in domain
        or "@" in domain
        or any(character.isspace() for character in email)
    ):
        raise HTTPException(
            status_code=422,
            detail="Enter a name and valid email.",
        )

    salt = secrets.token_bytes(16)
    password_hash = await asyncio.to_thread(hash_password, payload.password, salt)

    user = {
        "name": name,
        "email": email,
        "role": payload.role,
        "provider": "email",
        "password_salt": salt,
        "password_hash": password_hash,
        "created_at": datetime.now(timezone.utc),
    }

    try:
        result = await users.insert_one(user)
    except DuplicateKeyError as error:
        raise HTTPException(
            status_code=409,
            detail="Unable to create an account with that email.",
        ) from error

    user["_id"] = result.inserted_id
    return public_user(user)


@router.post("/login", response_model=UserResponse)
async def login(
    payload: LoginInput,
    request: Request,
    response: Response,
) -> UserResponse:
    require_trusted_origin(request)

    user = await users.find_one({"email": normalize_email(payload.email)})

    # Perform the same password check even when the email is unknown.
    password_hash = user.get("password_hash") if user else None
    salt = user["password_salt"] if password_hash else bytes(16)
    expected_hash = password_hash or bytes(64)
    candidate_hash = await asyncio.to_thread(hash_password, payload.password, salt)
    password_matches = hmac.compare_digest(candidate_hash, expected_hash)

    if user is None or not password_hash or not password_matches:
        raise HTTPException(status_code=401, detail="Incorrect email or password.")

    if payload.role is not None and user.get("role") != payload.role:
        raise HTTPException(
            status_code=403, detail="Choose the sign-in option for your account role."
        )

    await create_session(user, request, response, remember=payload.remember)
    return public_user(user)


async def create_session(
    user: dict, request: Request, response: Response, remember: bool = False
) -> None:
    previous_token = request.cookies.get(COOKIE_NAME)
    if previous_token:
        await sessions.delete_one({"_id": session_key(previous_token)})

    token = secrets.token_urlsafe(32)
    lifetime = timedelta(days=30) if remember else timedelta(hours=12)

    await sessions.insert_one({
        "_id": session_key(token),
        "user_id": user["_id"],
        "expires_at": datetime.now(timezone.utc) + lifetime,
    })

    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.AUTH_COOKIE_SECURE,
        samesite="lax",
        path="/",
        max_age=int(lifetime.total_seconds()) if remember else None,
    )



async def require_user(request: Request) -> dict:
    token = request.cookies.get(COOKIE_NAME)

    if token:
        session = await sessions.find_one({
            "_id": session_key(token),
            "expires_at": {"$gt": datetime.now(timezone.utc)},
        })

        if session:
            user = await users.find_one({"_id": session["user_id"]})
            if user:
                return user

    raise HTTPException(status_code=401, detail="Sign in to continue.")


@router.get("/me", response_model=UserResponse)
async def me(request: Request) -> UserResponse:
    return public_user(await require_user(request))


@router.post("/logout", status_code=204)
async def logout(request: Request) -> Response:
    require_trusted_origin(request)

    token = request.cookies.get(COOKIE_NAME)
    if token:
        await sessions.delete_one({"_id": session_key(token)})

    response = Response(status_code=204)
    response.delete_cookie(
        key=COOKIE_NAME,
        path="/",
        secure=settings.AUTH_COOKIE_SECURE,
        httponly=True,
        samesite="lax",
    )
    return response