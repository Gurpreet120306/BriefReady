import secrets
from datetime import datetime, timezone
from typing import Annotated, Literal
from urllib.parse import urlencode

import httpx
from authlib.integrations.starlette_client import OAuth, OAuthError
from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import RedirectResponse
from joserfc.errors import JoseError
from pymongo.errors import DuplicateKeyError

from app.config import settings
from app.routes.auth import AccountRole, create_session, normalize_email, users

router = APIRouter(prefix="/auth/google", tags=["Authentication"])
oauth = OAuth()
oauth.register(
    name="google",
    client_id=settings.GOOGLE_CLIENT_ID,
    client_secret=settings.GOOGLE_CLIENT_SECRET,
    server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
    client_kwargs={"scope": "openid email profile", "code_challenge_method": "S256"},
)


def redirect_to_page(path: str, status_code: int = 303) -> RedirectResponse:
    return RedirectResponse(
        f"{settings.FRONTEND_ORIGIN.rstrip('/')}{path}",
        status_code=status_code,
        headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"},
    )


@router.get("/start")
async def google_start(
    request: Request,
    flow: Literal["login", "register"],
    role: AccountRole | None = None,
):
    if flow == "register" and role is None:
        raise HTTPException(status_code=422, detail="Choose Client or Developer first.")

    # The session cookie is dedicated to OAuth. Start a fresh attempt.
    request.session.clear()
    state = secrets.token_urlsafe(32)
    request.session["google_flow"] = {"flow": flow, "role": role, "state": state}

    try:
        return await oauth.google.authorize_redirect(
            request, settings.GOOGLE_REDIRECT_URI, state=state
        )
    except (OAuthError, httpx.HTTPError) as error:
        request.session.clear()
        raise HTTPException(
            status_code=502, detail="Google sign-in is temporarily unavailable."
        ) from error


@router.get("/callback")
async def google_callback(
    request: Request,
    state: Annotated[str | None, Query(max_length=128)] = None,
):
    attempt = request.session.pop("google_flow", None)
    if not attempt or state != attempt["state"]:
        request.session.clear()
        raise HTTPException(status_code=400, detail="Start Google sign-in again.")

    try:
        token = await oauth.google.authorize_access_token(request)
    except (OAuthError, JoseError, httpx.HTTPError) as error:
        raise HTTPException(
            status_code=400, detail="Google sign-in could not be completed. Please try again."
        ) from error
    finally:
        request.session.clear()

    profile = token.get("userinfo")
    if (
        not profile
        or not profile.get("sub")
        or not profile.get("email")
        or profile.get("email_verified") is not True
    ):
        raise HTTPException(status_code=403, detail="Use a verified Google email address.")

    subject = profile["sub"]
    role = attempt["role"]
    user = await users.find_one({"google_subject": subject})

    if user is None:
        email = normalize_email(profile["email"])
        if await users.find_one({"email": email}):
            raise HTTPException(
                status_code=409,
                detail="This email already has an account. Use its existing sign-in method.",
            )

        if attempt["flow"] == "login":
            path = "/register"
            if role:
                path += f"?{urlencode({'role': role})}"
            return redirect_to_page(path)

        name = (profile.get("name") or "").strip() or email.split("@", 1)[0]
        user = {
            "name": name[:100],
            "email": email,
            "role": role,
            "provider": "google",
            "google_subject": subject,
            "created_at": datetime.now(timezone.utc),
        }
        try:
            result = await users.insert_one(user)
        except DuplicateKeyError as error:
            raise HTTPException(
                status_code=409, detail="An account already exists. Try signing in."
            ) from error

        user["_id"] = result.inserted_id

    if role is not None and user.get("role") != role:
        raise HTTPException(
            status_code=403, detail="Choose the sign-in option for your account role."
        )

    destination = "/create" if user["role"] == "client" else "/dashboard"
    response = redirect_to_page(destination)
    await create_session(user, request, response)
    return response
