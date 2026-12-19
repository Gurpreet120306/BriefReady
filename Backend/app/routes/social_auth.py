import secrets
from datetime import datetime, timezone
from typing import Literal

import httpx
from authlib.integrations.starlette_client import OAuth, OAuthError
from fastapi import APIRouter, HTTPException, Request
from pymongo.errors import DuplicateKeyError

from app.config import settings
from app.routes.auth import AccountRole, create_session, normalize_email, users
from app.routes.google_auth import redirect_to_page

router = APIRouter(prefix="/auth", tags=["Authentication"])
oauth = OAuth()
Provider = Literal["github", "x"]
providers: dict[str, str] = {}

if settings.GITHUB_CLIENT_ID and settings.GITHUB_CLIENT_SECRET and settings.GITHUB_REDIRECT_URI:
    providers["github"] = settings.GITHUB_REDIRECT_URI
    oauth.register(
        name="github",
        client_id=settings.GITHUB_CLIENT_ID,
        client_secret=settings.GITHUB_CLIENT_SECRET.get_secret_value(),
        authorize_url="https://github.com/login/oauth/authorize",
        access_token_url="https://github.com/login/oauth/access_token",
        api_base_url="https://api.github.com/",
        client_kwargs={
            "scope": "user:email",
            "token_endpoint_auth_method": "client_secret_post",
            "code_challenge_method": "S256",
        },
    )

if settings.X_CLIENT_ID and settings.X_CLIENT_SECRET and settings.X_REDIRECT_URI:
    providers["x"] = settings.X_REDIRECT_URI
    oauth.register(
        name="x",
        client_id=settings.X_CLIENT_ID,
        client_secret=settings.X_CLIENT_SECRET.get_secret_value(),
        authorize_url="https://x.com/i/oauth2/authorize",
        access_token_url="https://api.x.com/2/oauth2/token",
        api_base_url="https://api.x.com/2/",
        client_kwargs={
            "scope": "tweet.read users.read users.email",
            "token_endpoint_auth_method": "client_secret_basic",
            "code_challenge_method": "S256",
        },
    )


def enabled_provider(provider: Provider) -> str:
    callback = providers.get(provider)
    if callback is None:
        raise HTTPException(503, "This sign-in provider is not configured.")
    return callback


@router.get("/{provider}/start")
async def social_start(
    provider: Provider, request: Request,
    flow: Literal["login", "register"], role: AccountRole | None = None,
):
    callback = enabled_provider(provider)
    if flow == "register" and role is None:
        raise HTTPException(422, "Choose Client or Developer first.")

    request.session.clear()
    state = secrets.token_urlsafe(32)
    request.session["social_flow"] = {
        "provider": provider, "state": state, "flow": flow, "role": role,
    }
    try:
        response = await oauth.create_client(provider).authorize_redirect(
            request, callback, state=state
        )
    except (OAuthError, httpx.HTTPError):
        request.session.clear()
        raise HTTPException(502, "This sign-in provider is temporarily unavailable.") from None

    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


async def load_identity(provider: Provider, client, token: dict) -> tuple[str, str, str]:
    if provider == "github":
        profile_response = await client.get("user", token=token)
        profile_response.raise_for_status()
        profile = profile_response.json()
        if not isinstance(profile.get("id"), int):
            raise ValueError("Missing GitHub ID")

        return str(profile["id"]), profile.get("name") or profile.get("login") or "", ""

    profile_response = await client.get(
        "users/me", token=token, params={"user.fields": "confirmed_email"}
    )
    profile_response.raise_for_status()
    profile = profile_response.json()["data"]
    if not isinstance(profile.get("id"), str) or not profile["id"]:
        raise ValueError("Missing X ID")
    return profile["id"], profile.get("name") or profile.get("username") or "", profile.get("confirmed_email") or ""


async def github_verified_email(client, token: dict) -> str:
    response = await client.get("user/emails", token=token)
    response.raise_for_status()
    for address in response.json():
        if address.get("primary") is True and address.get("verified") is True:
            return address.get("email") or ""
    return ""


@router.get("/{provider}/callback")
async def social_callback(provider: Provider, request: Request, state: str | None = None):
    enabled_provider(provider)
    attempt = request.session.pop("social_flow", None)
    if not attempt or attempt["provider"] != provider or attempt["state"] != state:
        request.session.clear()
        raise HTTPException(400, "Start sign-in again from BriefReady.")

    client = oauth.create_client(provider)
    try:
        token = await client.authorize_access_token(request)
        subject, name, email = await load_identity(provider, client, token)
    except (OAuthError, httpx.HTTPError, KeyError, TypeError, ValueError):
        raise HTTPException(400, "Sign-in could not be completed. Please try again.") from None
    finally:
        request.session.clear()

    subject_field = f"{provider}_subject"
    user = await users.find_one({subject_field: subject})
    role = attempt["role"]

    if user is None:
        if attempt["flow"] != "register" or role is None:
            return redirect_to_page("/register")
        if provider == "github":
            try:
                email = await github_verified_email(client, token)
            except (httpx.HTTPError, TypeError, ValueError):
                raise HTTPException(403, "Allow GitHub to share your verified email and try again.") from None

        if not isinstance(email, str) or "@" not in email:
            raise HTTPException(403, "The provider did not share a verified email. Check its email permissions or sign up with email.")
        email = normalize_email(email)
        if await users.find_one({"email": email}, {"_id": 1}):
            raise HTTPException(409, "This email already has an account. Use its existing sign-in method.")

        user = {
            "name": (name.strip() or email.split("@", 1)[0])[:100],
            "email": email,
            "role": role,
            "provider": provider,
            subject_field: subject,
            "created_at": datetime.now(timezone.utc),
        }
        try:
            result = await users.insert_one(user)
        except DuplicateKeyError:
            raise HTTPException(409, "An account already exists. Try signing in.") from None
        user["_id"] = result.inserted_id

    if role is not None and user.get("role") != role:
        raise HTTPException(403, "This account already has a different role.")

    response = redirect_to_page("/")
    await create_session(user, request, response, reactivate=True)
    return response
