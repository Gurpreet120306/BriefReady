import asyncio
import hashlib
import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import BaseModel, EmailStr, Field, PastDate, StringConstraints
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.config import settings
from app.database import database

from app.services.signup_email import EmailDeliveryError, email_delivery_configured, send_signup_code


REGISTRATION_FIELD_ERRORS = {
    "first_name": "Enter a first name between 1 and 50 characters.",
    "last_name": "Enter a last name between 1 and 50 characters.",
    "date_of_birth": "Select a valid date of birth in the past.",
    "username": "Use 3 to 30 letters, numbers, or underscores for your username.",
    "email": "Enter a valid email address.",
    "password": "Use a password between 8 and 128 characters.",
    "role": "Choose Client or Developer.",
}


class AuthRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def handle(request: Request):
            try:
                return await handler(request)
            except RequestValidationError as error:
                detail = "Check the details you entered and try again."
                if self.name == "register":
                    for issue in error.errors():
                        location = issue["loc"]
                        if len(location) == 2 and location[0] == "body" and location[1] in REGISTRATION_FIELD_ERRORS:
                            detail = REGISTRATION_FIELD_ERRORS[location[1]]
                            break
                raise HTTPException(422, detail) from None

        return handle


router = APIRouter(prefix="/auth", tags=["Authentication"], route_class=AuthRoute)

AccountRole = Literal["client", "developer"]
COOKIE_NAME = "briefready_session"

users = database["users"]
sessions = database["sessions"]
guest_counters = database["guest_counters"]


Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)
]
Username = Annotated[
    str, StringConstraints(strip_whitespace=True, pattern=r"^[A-Za-z0-9_]{3,30}$")
]


class RegisterInput(BaseModel):
    first_name: Name
    last_name: Name
    date_of_birth: PastDate
    username: Username
    email: EmailStr
    password: str = Field(min_length=8, max_length=128, repr=False)
    role: AccountRole


class RegisterResponse(BaseModel):
    challenge_id: str


OTP_RESEND_COOLDOWN = timedelta(seconds=60)


class ResendCodeInput(BaseModel):
    challenge_id: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")


class VerifyEmailInput(ResendCodeInput):
    code: str = Field(pattern=r"^[0-9]{6}$", repr=False)


class AddPasswordInput(VerifyEmailInput):
    password: str = Field(min_length=8, max_length=128, repr=False)


class ResetPasswordStartInput(BaseModel):
    identifier: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=254)]
    date_of_birth: PastDate


class GuestUpgradeInput(BaseModel):
    email: EmailStr
    date_of_birth: PastDate
    role: AccountRole


class LoginInput(BaseModel):
    email: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=1, max_length=128)
    remember: bool = False
    role: AccountRole | None = None


class RevealPasswordResponse(BaseModel):
    password: str


class UserResponse(BaseModel):
    id: str
    name: str
    email: str
    role: AccountRole | None = None
    first_name: str | None = None
    last_name: str | None = None
    username: str | None = None
    can_add_password: bool = False
    has_password: bool = False
    demo_password_reveal: bool = False
    is_guest: bool = False


async def create_auth_indexes() -> None:
    await users.create_index("email", unique=True)
    await users.create_index("google_subject", unique=True, sparse=True)
    await users.create_index("facebook_subject", unique=True, sparse=True)
    await users.create_index("github_subject", unique=True, sparse=True)
    await users.create_index("x_subject", unique=True, sparse=True)
    await users.create_index("username_key", unique=True, sparse=True)
    await users.create_index("signup_challenge", unique=True, sparse=True)
    await users.create_index("signup_expires_at", expireAfterSeconds=0)
    await users.create_index("guest_expires_at", expireAfterSeconds=0)
    await users.create_index("password_reset.id", unique=True, sparse=True)
    await sessions.create_index("expires_at", expireAfterSeconds=0)
    await users.update_many(
        {"demo_account": {"$ne": True}, "$or": [
            {"demo_password": {"$exists": True}}, {"password_reveal": {"$exists": True}},
        ]},
        {"$unset": {"demo_password": "", "password_reveal": ""}},
    )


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


def _demo_password_key() -> bytes | None:
    secret = settings.OTP_SECRET
    if not settings.DEMO_PASSWORD_REVEAL or not secret or len(secret.get_secret_value()) < 32:
        return None
    return hashlib.sha256(b"briefready:demo-password:" + secret.get_secret_value().encode("utf-8")).digest()


def _demo_keystream(key: bytes, nonce: bytes, length: int) -> bytes:
    blocks = []
    counter = 0
    while sum(len(b) for b in blocks) < length:
        blocks.append(hmac.new(key, nonce + counter.to_bytes(4, "big"), hashlib.sha256).digest())
        counter += 1
    return b"".join(blocks)[:length]


def encrypt_demo_password(password: str) -> bytes | None:
    key = _demo_password_key()
    if key is None:
        return None
    nonce = secrets.token_bytes(16)
    plaintext = password.encode("utf-8")
    stream = _demo_keystream(key, nonce, len(plaintext))
    ciphertext = bytes(a ^ b for a, b in zip(plaintext, stream))
    tag = hmac.new(key, b"tag:" + nonce + ciphertext, hashlib.sha256).digest()
    return nonce + ciphertext + tag


def decrypt_demo_password(blob: bytes | None) -> str | None:
    key = _demo_password_key()
    if key is None or not isinstance(blob, (bytes, bytearray)) or len(blob) < 48:
        return None
    raw = bytes(blob)
    nonce, ciphertext, tag = raw[:16], raw[16:-32], raw[-32:]
    expected = hmac.new(key, b"tag:" + nonce + ciphertext, hashlib.sha256).digest()
    if not hmac.compare_digest(tag, expected):
        return None
    stream = _demo_keystream(key, nonce, len(ciphertext))
    return bytes(a ^ b for a, b in zip(ciphertext, stream)).decode("utf-8", errors="strict")


def can_reveal_demo_password(user: dict) -> bool:
    return bool(user.get("demo_account") is True and not user.get("is_guest")
                and user.get("email") and user.get("password_hash") and user.get("demo_password")
                and _demo_password_key() is not None)


def public_user(user: dict) -> UserResponse:
    return UserResponse(
        id=str(user["_id"]),
        name=user["name"],
        email="" if user.get("is_guest") else user["email"],
        is_guest=bool(user.get("is_guest")),
        role="client" if user.get("is_guest") else user.get("role"),
        first_name=user.get("first_name"),
        last_name=user.get("last_name"),
        username=user.get("username"),
        can_add_password=bool(user.get("google_subject") and not user.get("password_hash")),
        has_password=bool(user.get("password_hash")),
        demo_password_reveal=can_reveal_demo_password(user),
    )


def require_trusted_origin(request: Request) -> None:
    if request.headers.get("origin") not in settings.trusted_frontend_origins:
        raise HTTPException(
            status_code=403,
            detail="Request origin is not allowed.",
        )


def signup_code_digest(challenge_id: str, code: str) -> str:
    secret = settings.OTP_SECRET
    if not secret or len(secret.get_secret_value()) < 32:
        raise HTTPException(503, "Email verification is temporarily unavailable.")

    return hmac.new(
        secret.get_secret_value().encode("utf-8"),
        f"{challenge_id}:{code}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


@router.post("/register", response_model=RegisterResponse, status_code=201)
async def register(payload: RegisterInput, request: Request) -> RegisterResponse:
    require_trusted_origin(request)

    if not email_delivery_configured():
        raise HTTPException(503, "Email verification is temporarily unavailable.")

    email = normalize_email(str(payload.email))
    username_key = payload.username.casefold()
    challenge_id = secrets.token_urlsafe(32)
    code = f"{secrets.randbelow(1_000_000):06d}"
    digest = signup_code_digest(challenge_id, code)
    now = datetime.now(timezone.utc)

    await users.delete_many({
        "signup_expires_at": {"$lte": now},
        "$or": [{"email": email}, {"username_key": username_key}],
    })

    if await users.find_one(
        {"$or": [{"email": email}, {"username_key": username_key}]},
        {"_id": 1},
    ):
        raise HTTPException(409, "That email or username is unavailable.")

    salt = secrets.token_bytes(16)
    password_hash = await asyncio.to_thread(hash_password, payload.password, salt)
    now = datetime.now(timezone.utc)

    try:
        result = await users.insert_one({
            "name": f"{payload.first_name} {payload.last_name}",
            "first_name": payload.first_name,
            "last_name": payload.last_name,
            "signup_date_of_birth": payload.date_of_birth.isoformat(),
            "username": payload.username,
            "username_key": username_key,
            "email": email,
            "role": payload.role,
            "provider": "email",
            "password_salt": salt,
            "password_hash": password_hash,
            "created_at": now,
            "email_verified_at": None,
            "signup_challenge": challenge_id,
            "signup_code_digest": digest,
            "signup_expires_at": now + timedelta(minutes=10),
            "signup_attempts_left": 5,
            "signup_resend_at": now + OTP_RESEND_COOLDOWN,
        })
    except DuplicateKeyError as error:
        raise HTTPException(409, "That email or username is unavailable.") from error

    try:
        await send_signup_code(email, code)
    except EmailDeliveryError as error:
        await users.delete_one({
            "_id": result.inserted_id,
            "signup_challenge": challenge_id,
        })
        raise HTTPException(
            503, "We couldn't send your code. Please try signing up again."
        ) from error

    return RegisterResponse(challenge_id=challenge_id)


@router.post("/register/resend", status_code=202)
async def resend_signup_code(payload: ResendCodeInput, request: Request) -> Response:
    require_trusted_origin(request)
    if not email_delivery_configured():
        raise HTTPException(503, "Email verification is temporarily unavailable.")

    now = datetime.now(timezone.utc)
    code = f"{secrets.randbelow(1_000_000):06d}"
    digest = signup_code_digest(payload.challenge_id, code)
    user = await users.find_one_and_update(
        {
            "signup_challenge": payload.challenge_id,
            "signup_expires_at": {"$gt": now},
            "signup_attempts_left": {"$gt": 0},
            "$or": [
                {"signup_resend_at": {"$lte": now}},
                {"signup_resend_at": {"$exists": False}},
            ],
        },
        {"$set": {
            "signup_code_digest": digest,
            "signup_resend_at": now + OTP_RESEND_COOLDOWN,
        }},
        projection={"email": 1},
    )
    if user is None:
        raise HTTPException(400, "Wait before requesting another code. If it expired, sign up again.")

    try:
        await send_signup_code(user["email"], code)
    except EmailDeliveryError:
        raise HTTPException(503, "We couldn't send your code. Try again after the cooldown.") from None
    return Response(status_code=202)


@router.post("/verify-email", response_model=UserResponse)
async def verify_email(
    payload: VerifyEmailInput, request: Request, response: Response
) -> UserResponse:
    require_trusted_origin(request)

    digest = signup_code_digest(payload.challenge_id, payload.code)
    now = datetime.now(timezone.utc)
    eligible = {
        "signup_challenge": payload.challenge_id,
        "signup_expires_at": {"$gt": now},
        "signup_attempts_left": {"$gt": 0},
    }

    user = await users.find_one_and_update(
        {**eligible, "signup_code_digest": digest},
        {
            "$set": {"email_verified_at": now},
            "$unset": {
                "signup_challenge": "",
                "signup_code_digest": "",
                "signup_expires_at": "",
                "signup_attempts_left": "",
                "signup_resend_at": "",
            },
        },
        return_document=ReturnDocument.AFTER,
    )

    if user is None:
        await users.update_one(eligible, {"$inc": {"signup_attempts_left": -1}})
        raise HTTPException(400, "The code is incorrect, expired, or out of attempts.")

    await create_session(user, request, response)
    return public_user(user)


@router.post("/login", response_model=UserResponse)
async def login(
    payload: LoginInput,
    request: Request,
    response: Response,
) -> UserResponse:
    require_trusted_origin(request)

    identifier = normalize_email(payload.email)
    lookup_field = "email" if "@" in identifier else "username_key"
    user = await users.find_one({lookup_field: identifier, "is_guest": {"$ne": True}})

    # Perform the same password check even when the email is unknown.
    password_hash = user.get("password_hash") if user else None
    salt = user["password_salt"] if password_hash else bytes(16)
    expected_hash = password_hash or bytes(64)
    candidate_hash = await asyncio.to_thread(hash_password, payload.password, salt)
    password_matches = hmac.compare_digest(candidate_hash, expected_hash)

    if user is None or not password_hash or not password_matches:
        raise HTTPException(status_code=401, detail="Incorrect email or password.")

    if "signup_challenge" in user:
        raise HTTPException(403, "Finish email verification before signing in.")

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
        "credential_version": user.get("credential_version", 0),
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



async def next_guest_identity() -> dict[str, str]:
    counter = await guest_counters.find_one_and_update(
        {"_id": "guest_username"},
        {"$inc": {"number": 1}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    username = f"guest_{counter['number']}"
    return {"name": username, "username": username, "username_key": username}


async def shorten_guest_username(user: dict) -> dict | None:
    if re.fullmatch(r"guest_[1-9][0-9]*", user.get("username") or ""):
        return user

    for _ in range(16):
        try:
            identity = await next_guest_identity()
            updated = await users.find_one_and_update(
                {
                    "_id": user["_id"],
                    "is_guest": True,
                    "username": user.get("username"),
                },
                {"$set": {**identity, "role": "client"}},
                return_document=ReturnDocument.AFTER,
            )
        except DuplicateKeyError:
            continue
        if updated is not None:
            return updated
        return await users.find_one({"_id": user["_id"]})

    raise HTTPException(503, "We couldn't update your guest username. Please try again.")


async def session_user(request: Request) -> dict | None:
    token = request.cookies.get(COOKIE_NAME)

    if token:
        session = await sessions.find_one({
            "_id": session_key(token),
            "expires_at": {"$gt": datetime.now(timezone.utc)},
        })

        if session:
            user = await users.find_one({"_id": session["user_id"]})
            if user and user.get("is_guest"):
                if "guest_expires_at" in user:
                    now = datetime.now(timezone.utc)
                    if user["guest_expires_at"] <= now:
                        return None

                    # Keep the account that owns saved work after its session expires.
                    await users.update_one(
                        {"_id": user["_id"], "is_guest": True, "guest_expires_at": {"$gt": now}},
                        {"$unset": {"guest_expires_at": ""}},
                    )
                    user = await users.find_one({"_id": session["user_id"]})
                if user and user.get("is_guest"):
                    user = await shorten_guest_username(user)

            if user and session.get("credential_version", 0) == user.get("credential_version", 0):
                return user

    return None


async def require_user(request: Request) -> dict:
    user = await session_user(request)
    if user:
        return user
    raise HTTPException(status_code=401, detail="Sign in to continue.")


@router.get("/me", response_model=UserResponse)
async def me(request: Request) -> UserResponse:
    user = await session_user(request)
    if user is None:
        raise HTTPException(401, "Sign in to continue.")
    return public_user(user)


@router.post("/logout", status_code=204)
async def logout(request: Request) -> Response:
    require_trusted_origin(request)

    token = request.cookies.get(COOKIE_NAME)
    if token:
        await sessions.delete_one({"_id": session_key(token)})

    return clear_session_cookie()


def clear_session_cookie() -> Response:
    response = Response(status_code=204, headers={"Cache-Control": "no-store"})
    response.delete_cookie(
        key=COOKIE_NAME,
        path="/",
        secure=settings.AUTH_COOKIE_SECURE,
        httponly=True,
        samesite="lax",
    )
    return response



async def _issue_password_challenge(
    request: Request,
    user: dict,
    field: str,
    eligibility_filter: dict,
    purpose: str,
) -> RegisterResponse:
    if not email_delivery_configured():
        raise HTTPException(503, "Email verification is temporarily unavailable.")

    now = datetime.now(timezone.utc)
    challenge_id = secrets.token_urlsafe(32)
    code = f"{secrets.randbelow(1_000_000):06d}"
    challenge = {
        "id": challenge_id,
        "digest": signup_code_digest(challenge_id, code),
        "session": session_key(request.cookies[COOKIE_NAME]),
        "expires_at": now + timedelta(minutes=10),
        "attempts_left": 5,
        "resend_at": now + OTP_RESEND_COOLDOWN,
    }

    result = await users.update_one(
        {
            **eligibility_filter,
            "$or": [
                {field: {"$exists": False}},
                {f"{field}.expires_at": {"$lte": now}},
            ],
        },
        {"$set": {field: challenge}},
    )
    if not result.modified_count:
        raise HTTPException(409, "A code may already be active. Try again after it expires.")

    try:
        await send_signup_code(user["email"], code, purpose=purpose)
    except EmailDeliveryError as error:
        await users.update_one(
            {"_id": user["_id"], f"{field}.id": challenge_id},
            {"$unset": {field: ""}},
        )
        raise HTTPException(503, "We couldn't send your code. Please try again.") from error

    return RegisterResponse(challenge_id=challenge_id)


async def _consume_password_challenge(
    request: Request,
    payload: AddPasswordInput,
    response: Response,
    field: str,
    eligibility_filter: dict,
    expired_detail: str,
) -> UserResponse:
    digest = signup_code_digest(payload.challenge_id, payload.code)
    eligible = {
        **eligibility_filter,
        f"{field}.id": payload.challenge_id,
        f"{field}.session": session_key(request.cookies[COOKIE_NAME]),
        f"{field}.expires_at": {"$gt": datetime.now(timezone.utc)},
        f"{field}.attempts_left": {"$gt": 0},
    }

    matching = {**eligible, f"{field}.digest": digest}
    if not await users.find_one(matching, {"_id": 1}):
        await users.update_one(eligible, {"$inc": {f"{field}.attempts_left": -1}})
        raise HTTPException(400, "The code is incorrect, expired, or out of attempts.")

    salt = secrets.token_bytes(16)
    password_hash = await asyncio.to_thread(hash_password, payload.password, salt)
    await require_user(request)
    matching[f"{field}.expires_at"] = {"$gt": datetime.now(timezone.utc)}
    updated = await users.find_one_and_update(
        matching,
        {
            "$set": {
                "password_salt": salt,
                "password_hash": password_hash,
            },
            "$unset": {name: "" for name in (field, "password_reset", "password_reveal", "demo_password")},
            "$inc": {"credential_version": 1},
        },
        return_document=ReturnDocument.AFTER,
    )
    if updated is None:
        raise HTTPException(409, expired_detail)

    await create_session(updated, request, response)
    return public_user(updated)


async def _resend_account_code(
    request: Request,
    challenge_id: str,
    field: str,
    account_filter: dict,
    purpose: str,
) -> Response:
    if not email_delivery_configured():
        raise HTTPException(503, "Email verification is temporarily unavailable.")

    now = datetime.now(timezone.utc)
    code = f"{secrets.randbelow(1_000_000):06d}"
    digest = signup_code_digest(challenge_id, code)
    email_field = f"{field}.email" if field == "guest_upgrade" else "email"
    user = await users.find_one_and_update(
        {
            **account_filter,
            f"{field}.id": challenge_id,
            f"{field}.session": session_key(request.cookies[COOKIE_NAME]),
            f"{field}.expires_at": {"$gt": now},
            f"{field}.attempts_left": {"$gt": 0},
            "$or": [
                {f"{field}.resend_at": {"$lte": now}},
                {f"{field}.resend_at": {"$exists": False}},
            ],
        },
        {"$set": {
            f"{field}.digest": digest,
            f"{field}.resend_at": now + OTP_RESEND_COOLDOWN,
        }},
        projection={email_field: 1},
    )
    if user is None:
        raise HTTPException(400, "Wait before requesting another code. If it expired, start again.")

    email = user[field]["email"] if field == "guest_upgrade" else user["email"]
    try:
        await send_signup_code(email, code, purpose=purpose)
    except EmailDeliveryError:
        raise HTTPException(503, "We couldn't send your code. Try again after the cooldown.") from None

    return Response(status_code=202)


@router.post("/password/setup/start", response_model=RegisterResponse)
async def start_password_setup(request: Request) -> RegisterResponse:
    require_trusted_origin(request)
    user = await require_user(request)

    if not user.get("google_subject") or user.get("password_hash"):
        raise HTTPException(409, "Adding a password is unavailable for this account.")

    return await _issue_password_challenge(
        request,
        user,
        "password_setup",
        {
            "_id": user["_id"],
            "google_subject": user["google_subject"],
            "email": user["email"],
            "password_hash": None,
        },
        "add a password",
    )


@router.post("/password/setup/resend", status_code=202)
async def resend_password_setup(payload: ResendCodeInput, request: Request) -> Response:
    require_trusted_origin(request)
    user = await require_user(request)
    if not user.get("google_subject") or user.get("password_hash"):
        raise HTTPException(409, "Adding a password is unavailable for this account.")

    return await _resend_account_code(
        request, payload.challenge_id, "password_setup",
        {
            "_id": user["_id"],
            "google_subject": user["google_subject"],
            "email": user["email"],
            "password_hash": None,
        },
        "add a password",
    )


@router.post("/password/setup/complete", response_model=UserResponse)
async def complete_password_setup(
    payload: AddPasswordInput, request: Request, response: Response,
) -> UserResponse:
    require_trusted_origin(request)
    user = await require_user(request)
    if not user.get("google_subject") or user.get("password_hash"):
        raise HTTPException(409, "Adding a password is unavailable for this account.")

    return await _consume_password_challenge(
        request,
        payload,
        response,
        "password_setup",
        {
            "_id": user["_id"],
            "google_subject": user["google_subject"],
            "email": user["email"],
            "password_hash": None,
        },
        "The request expired or a password was already added.",
    )


@router.post("/password/change/start", response_model=RegisterResponse)
async def start_password_change(request: Request) -> RegisterResponse:
    require_trusted_origin(request)
    user = await require_user(request)

    if not user.get("password_hash") or user.get("is_guest") or not user.get("email"):
        raise HTTPException(409, "Changing password is unavailable for this account.")

    return await _issue_password_challenge(
        request,
        user,
        "password_change",
        {
            "_id": user["_id"],
            "email": user["email"],
            "password_hash": {"$exists": True, "$ne": None},
        },
        "change your password",
    )


@router.post("/password/change/resend", status_code=202)
async def resend_password_change(payload: ResendCodeInput, request: Request) -> Response:
    require_trusted_origin(request)
    user = await require_user(request)
    if not user.get("password_hash") or user.get("is_guest") or not user.get("email"):
        raise HTTPException(409, "Changing password is unavailable for this account.")

    return await _resend_account_code(
        request, payload.challenge_id, "password_change",
        {
            "_id": user["_id"],
            "email": user["email"],
            "password_hash": {"$exists": True, "$ne": None},
        },
        "change your password",
    )


@router.post("/password/change/complete", response_model=UserResponse)
async def complete_password_change(
    payload: AddPasswordInput, request: Request, response: Response,
) -> UserResponse:
    require_trusted_origin(request)
    user = await require_user(request)
    if not user.get("password_hash") or user.get("is_guest") or not user.get("email"):
        raise HTTPException(409, "Changing password is unavailable for this account.")

    return await _consume_password_challenge(
        request,
        payload,
        response,
        "password_change",
        {
            "_id": user["_id"],
            "email": user["email"],
            "password_hash": {"$exists": True, "$ne": None},
        },
        "The request expired or the password was already changed.",
    )


@router.post("/password/reveal/start", response_model=RegisterResponse)
async def start_password_reveal(request: Request) -> RegisterResponse:
    require_trusted_origin(request)
    user = await require_user(request)

    if not can_reveal_demo_password(user):
        raise HTTPException(409, "Password reveal is unavailable for this account.")

    return await _issue_password_challenge(
        request,
        user,
        "password_reveal",
        {
            "_id": user["_id"],
            "email": user["email"],
            "password_hash": {"$exists": True, "$ne": None},
            "demo_account": True,
            "demo_password": {"$exists": True, "$ne": None},
        },
        "reveal your demo password",
    )


@router.post("/password/reveal/resend", status_code=202)
async def resend_password_reveal(payload: ResendCodeInput, request: Request) -> Response:
    require_trusted_origin(request)
    user = await require_user(request)

    if not can_reveal_demo_password(user):
        raise HTTPException(409, "Password reveal is unavailable for this account.")

    return await _resend_account_code(
        request,
        payload.challenge_id,
        "password_reveal",
        {
            "_id": user["_id"],
            "email": user["email"],
            "password_hash": {"$exists": True, "$ne": None},
            "demo_account": True,
            "demo_password": {"$exists": True, "$ne": None},
        },
        "reveal your demo password",
    )


@router.post("/password/reveal/complete", response_model=RevealPasswordResponse)
async def complete_password_reveal(
    payload: VerifyEmailInput, request: Request,
) -> RevealPasswordResponse:
    require_trusted_origin(request)
    user = await require_user(request)

    if not can_reveal_demo_password(user):
        raise HTTPException(409, "Password reveal is unavailable for this account.")

    digest = signup_code_digest(payload.challenge_id, payload.code)
    eligible = {
        "_id": user["_id"],
        "email": user["email"],
        "password_hash": {"$exists": True, "$ne": None},
        "demo_account": True,
        "demo_password": {"$exists": True, "$ne": None},
        "password_reveal.id": payload.challenge_id,
        "password_reveal.session": session_key(request.cookies[COOKIE_NAME]),
        "password_reveal.expires_at": {"$gt": datetime.now(timezone.utc)},
        "password_reveal.attempts_left": {"$gt": 0},
    }

    matching = {**eligible, "password_reveal.digest": digest}
    if not await users.find_one(matching, {"_id": 1}):
        await users.update_one(eligible, {"$inc": {"password_reveal.attempts_left": -1}})
        raise HTTPException(400, "The code is incorrect, expired, or out of attempts.")

    updated = await users.find_one_and_update(
        matching,
        {"$unset": {"password_reveal": ""}},
        return_document=ReturnDocument.AFTER,
    )
    if updated is None:
        raise HTTPException(409, "The request expired or was already used.")

    password = decrypt_demo_password(updated.get("demo_password"))
    if password is None:
        raise HTTPException(409, "Saved demo password is unavailable.")

    return RevealPasswordResponse(password=password)


@router.post("/guest", response_model=UserResponse)
async def guest(request: Request, response: Response) -> UserResponse:
    require_trusted_origin(request)
    existing = await session_user(request)
    if existing:
        return public_user(existing)

    for _ in range(16):
        now = datetime.now(timezone.utc)
        try:
            identity = await next_guest_identity()
            user = {
                **identity,
                "email": f"{secrets.token_hex(24)}@guest.invalid",
                "is_guest": True,
                "role": "client",
                "created_at": now,
            }
            result = await users.insert_one(user)
        except DuplicateKeyError:
            continue

        user["_id"] = result.inserted_id
        await create_session(user, request, response)
        return public_user(user)

    raise HTTPException(503, "We couldn't start a guest session. Please try again.")


def profile_birth_date(account: dict, profile: dict | None) -> str | None:
    upgraded_at = account.get("guest_upgraded_at")
    profile_updated_at = (profile or {}).get("updated_at")
    if upgraded_at and (not profile_updated_at or profile_updated_at <= upgraded_at):
        return account.get("signup_date_of_birth")
    return (profile or {}).get("details", {}).get("dateOfBirth", account.get("signup_date_of_birth"))


async def deliver_reset_code(email: str, code: str) -> None:
    try:
        await send_signup_code(email, code, purpose="reset your password")
    except EmailDeliveryError:
        # Keep the challenge eligible for a resend after the cooldown.
        pass


@router.post("/password/reset/start", response_model=RegisterResponse, status_code=202)
async def start_password_reset(
    payload: ResetPasswordStartInput, request: Request, tasks: BackgroundTasks,
) -> RegisterResponse:
    require_trusted_origin(request)
    if not email_delivery_configured():
        raise HTTPException(503, "Email verification is temporarily unavailable.")

    now = datetime.now(timezone.utc)
    challenge_id = secrets.token_urlsafe(32)
    code = f"{secrets.randbelow(1_000_000):06d}"
    digest = signup_code_digest(challenge_id, code)
    identifier = normalize_email(payload.identifier)
    account_lookup = {"email" if "@" in identifier else "username_key": identifier}
    account = await users.find_one(
        {**account_lookup, "is_guest": {"$ne": True}},
        {"_id": 1, "signup_date_of_birth": 1, "guest_upgraded_at": 1},
    )
    if account is None:
        return RegisterResponse(challenge_id=challenge_id)

    profile = await database["account_profiles"].find_one(
        {"_id": account["_id"]},
        {"_id": 0, "details.dateOfBirth": 1, "updated_at": 1},
    )
    if profile_birth_date(account, profile) != payload.date_of_birth.isoformat():
        return RegisterResponse(challenge_id=challenge_id)

    user = await users.find_one_and_update(
        {
            "_id": account["_id"],
            **account_lookup,
            "password_hash": {"$exists": True, "$ne": None},
            "signup_challenge": {"$exists": False},
            "$or": [
                {"password_reset": {"$exists": False}},
                {"password_reset.expires_at": {"$lte": now}},
            ],
        },
        {"$set": {"password_reset": {
            "id": challenge_id,
            "digest": digest,
            "expires_at": now + timedelta(minutes=10),
            "attempts_left": 5,
            "resend_at": now + OTP_RESEND_COOLDOWN,
        }}},
        projection={"email": 1},
    )
    if user:
        tasks.add_task(deliver_reset_code, user["email"], code)
    return RegisterResponse(challenge_id=challenge_id)


@router.post("/password/reset/resend", status_code=202)
async def resend_reset_code(
    payload: ResendCodeInput, request: Request, tasks: BackgroundTasks,
) -> Response:
    require_trusted_origin(request)
    if not email_delivery_configured():
        raise HTTPException(503, "Email verification is temporarily unavailable.")

    now = datetime.now(timezone.utc)
    code = f"{secrets.randbelow(1_000_000):06d}"
    digest = signup_code_digest(payload.challenge_id, code)
    user = await users.find_one_and_update(
        {
            "password_reset.id": payload.challenge_id,
            "password_reset.expires_at": {"$gt": now},
            "password_reset.attempts_left": {"$gt": 0},
            "$or": [
                {"password_reset.resend_at": {"$lte": now}},
                {"password_reset.resend_at": {"$exists": False}},
            ],
        },
        {"$set": {
            "password_reset.digest": digest,
            "password_reset.resend_at": now + OTP_RESEND_COOLDOWN,
        }},
        projection={"email": 1},
    )
    if user:
        tasks.add_task(deliver_reset_code, user["email"], code)
    # Match the reset-start response behavior for unknown or ineligible accounts.
    return Response(status_code=202)


@router.post("/password/reset/complete", status_code=204)
async def complete_password_reset(payload: AddPasswordInput, request: Request) -> Response:
    require_trusted_origin(request)
    digest = signup_code_digest(payload.challenge_id, payload.code)
    eligible = {
        "password_reset.id": payload.challenge_id,
        "password_reset.expires_at": {"$gt": datetime.now(timezone.utc)},
        "password_reset.attempts_left": {"$gt": 0},
    }
    matching = {**eligible, "password_reset.digest": digest}
    if not await users.find_one(matching, {"_id": 1}):
        await users.update_one(eligible, {"$inc": {"password_reset.attempts_left": -1}})
        raise HTTPException(400, "The code is incorrect, expired, or out of attempts.")

    salt = secrets.token_bytes(16)
    password_hash = await asyncio.to_thread(hash_password, payload.password, salt)
    matching["password_reset.expires_at"] = {"$gt": datetime.now(timezone.utc)}
    result = await users.update_one(
        matching,
        {
            "$set": {
                "password_salt": salt,
                "password_hash": password_hash,
            },
            "$unset": {name: "" for name in ("password_reset", "password_change", "password_setup", "password_reveal", "demo_password")},
            "$inc": {"credential_version": 1},
        },
    )
    if not result.modified_count:
        raise HTTPException(400, "The code is incorrect, expired, or out of attempts.")

    return Response(status_code=204)



async def require_named_guest(request: Request) -> dict:
    user = await session_user(request)
    if not user or not user.get("is_guest") or not user.get("username"):
        raise HTTPException(403, "Start a guest session with a username first.")
    return user


@router.post("/guest/upgrade/start", response_model=RegisterResponse)
async def start_guest_upgrade(payload: GuestUpgradeInput, request: Request) -> RegisterResponse:
    require_trusted_origin(request)
    guest_user = await require_named_guest(request)
    if not email_delivery_configured():
        raise HTTPException(503, "Email verification is temporarily unavailable.")

    email = normalize_email(str(payload.email))
    if await users.find_one({"email": email}, {"_id": 1}):
        raise HTTPException(409, "That email already has an account. Sign in to it instead.")

    now = datetime.now(timezone.utc)
    challenge_id = secrets.token_urlsafe(32)
    code = f"{secrets.randbelow(1_000_000):06d}"
    result = await users.update_one(
        {
            "_id": guest_user["_id"],
            "is_guest": True,
            "$or": [
                {"guest_upgrade": {"$exists": False}},
                {"guest_upgrade.expires_at": {"$lte": now}},
            ],
        },
        {"$set": {"guest_upgrade": {
            "id": challenge_id,
            "email": email,
            "role": payload.role,
            "date_of_birth": payload.date_of_birth.isoformat(),
            "digest": signup_code_digest(challenge_id, code),
            "session": session_key(request.cookies[COOKIE_NAME]),
            "expires_at": now + timedelta(minutes=10),
            "attempts_left": 5,
            "resend_at": now + OTP_RESEND_COOLDOWN,
        }}},
    )
    if not result.modified_count:
        raise HTTPException(409, "A code may already be active. Try again when it expires.")

    try:
        await send_signup_code(email, code)
    except EmailDeliveryError as error:
        await users.update_one(
            {"_id": guest_user["_id"], "guest_upgrade.id": challenge_id},
            {"$unset": {"guest_upgrade": ""}},
        )
        raise HTTPException(503, "We couldn't send your code. Please try again.") from error
    return RegisterResponse(challenge_id=challenge_id)


@router.post("/guest/upgrade/resend", status_code=202)
async def resend_guest_upgrade(payload: ResendCodeInput, request: Request) -> Response:
    require_trusted_origin(request)
    user = await require_named_guest(request)
    return await _resend_account_code(
        request, payload.challenge_id, "guest_upgrade",
        {"_id": user["_id"], "is_guest": True},
        "verify your email",
    )


@router.post("/guest/upgrade/complete", response_model=UserResponse)
async def complete_guest_upgrade(
    payload: AddPasswordInput, request: Request, response: Response,
) -> UserResponse:
    require_trusted_origin(request)
    guest_user = await require_named_guest(request)
    now = datetime.now(timezone.utc)
    eligible = {
        "_id": guest_user["_id"],
        "is_guest": True,
        "guest_upgrade.id": payload.challenge_id,
        "guest_upgrade.session": session_key(request.cookies[COOKIE_NAME]),
        "guest_upgrade.expires_at": {"$gt": now},
        "guest_upgrade.attempts_left": {"$gt": 0},
    }
    matching = {
        **eligible,
        "guest_upgrade.digest": signup_code_digest(payload.challenge_id, payload.code),
    }
    attempt = await users.find_one(matching, {"guest_upgrade": 1})
    if attempt is None:
        await users.update_one(eligible, {"$inc": {"guest_upgrade.attempts_left": -1}})
        raise HTTPException(400, "The code is incorrect, expired, or out of attempts.")

    birth_date = attempt["guest_upgrade"].get("date_of_birth")
    if not birth_date:
        await users.update_one(matching, {"$unset": {"guest_upgrade": ""}})
        raise HTTPException(409, "Start the upgrade again to enter your date of birth.")

    salt = secrets.token_bytes(16)
    password_hash = await asyncio.to_thread(hash_password, payload.password, salt)
    await require_named_guest(request)
    now = datetime.now(timezone.utc)
    matching["guest_upgrade.expires_at"] = {"$gt": now}
    try:
        user = await users.find_one_and_update(
            matching,
            {
                "$set": {
                    "email": attempt["guest_upgrade"]["email"],
                    "role": attempt["guest_upgrade"]["role"],
                    "signup_date_of_birth": birth_date,
                    "guest_upgraded_at": now,
                    "provider": "email",
                    "email_verified_at": now,
                    "password_hash": password_hash,
                    "password_salt": salt,
                },
                "$unset": {"is_guest": "", "guest_expires_at": "", "guest_upgrade": ""},
                "$inc": {"credential_version": 1},
            },
            return_document=ReturnDocument.AFTER,
        )
    except DuplicateKeyError as error:
        await users.update_one(matching, {"$unset": {"guest_upgrade": ""}})
        raise HTTPException(409, "That email already has an account. Sign in to it instead.") from error
    if user is None:
        raise HTTPException(400, "The code expired or was already used.")

    await create_session(user, request, response)
    return public_user(user)
