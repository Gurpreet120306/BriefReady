import hashlib
import hmac
import secrets
from datetime import datetime, timezone
from typing import Literal
from urllib.parse import urlencode

import httpx
from authlib.integrations.starlette_client import OAuth, OAuthError
from fastapi import APIRouter, HTTPException, Request
from pymongo.errors import DuplicateKeyError

from app.config import settings
from app.routes.auth import AccountRole, create_session, normalize_email, users
from app.routes.google_auth import redirect_to_page

router = APIRouter(prefix="/auth/facebook", tags=["Authentication"])
graph_url = "https://graph.facebook.com/v25.0/"
oauth = OAuth()
app_secret = settings.FACEBOOK_APP_SECRET
oauth.register(
    name="facebook",
    client_id=settings.FACEBOOK_APP_ID,
    client_secret=app_secret.get_secret_value() if app_secret else "",
    authorize_url="https://www.facebook.com/v25.0/dialog/oauth",
    access_token_url=f"{graph_url}oauth/access_token",
    api_base_url=graph_url,
    client_kwargs={"scope": "email public_profile", "token_endpoint_auth_method": "client_secret_post"},
)


@router.get("/start")
async def facebook_start(
    request: Request, flow: Literal["login", "register"], role: AccountRole | None = None,
):
    if flow == "register" and role is None:
        raise HTTPException(422, "Choose Client or Developer first.")

    request.session.clear()
    state = secrets.token_urlsafe(32)
    request.session["facebook_flow"] = {"state": state, "flow": flow, "role": role}
    try:
        response = await oauth.facebook.authorize_redirect(
            request, settings.FACEBOOK_REDIRECT_URI, state=state
        )
    except (OAuthError, httpx.HTTPError):
        request.session.clear()
        raise HTTPException(502, "Facebook sign-in is temporarily unavailable.") from None
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@router.get("/callback")
async def facebook_callback(request: Request, state: str | None = None):
    attempt = request.session.pop("facebook_flow", None)
    if not attempt or state != attempt["state"]:
        request.session.clear()
        raise HTTPException(400, "Start Facebook sign-in again.")

    try:
        token = await oauth.facebook.authorize_access_token(request)
        access_token = token["access_token"]
        proof = hmac.new(
            app_secret.get_secret_value().encode(), access_token.encode(), hashlib.sha256
        ).hexdigest()
        result = await oauth.facebook.get(
            "me", token=token, params={"fields": "id,name,email", "appsecret_proof": proof}
        )
        result.raise_for_status()
        profile = result.json()
    except (OAuthError, httpx.HTTPError, KeyError, ValueError):
        raise HTTPException(400, "Facebook sign-in could not be completed. Please try again.") from None
    finally:
        request.session.clear()

    subject = profile.get("id")
    if not isinstance(subject, str) or not subject:
        raise HTTPException(400, "Facebook did not return your account ID.")

    user = await users.find_one({"facebook_subject": subject})
    requested_role = attempt["role"]
    if user is None:
        if attempt["flow"] == "login":
            return redirect_to_page("/register")
        email = normalize_email(profile.get("email") or "")
        if not email:
            raise HTTPException(403, "Allow Facebook to share your email, or sign up with email.")
        if await users.find_one({"email": email}, {"_id": 1}):
            raise HTTPException(409, "This email already has an account. Use its existing sign-in method.")

        user = {
            "name": ((profile.get("name") or "").strip() or email.split("@", 1)[0])[:100],
            "email": email,
            "role": requested_role,
            "facebook_subject": subject,
            "provider": "facebook",
            "created_at": datetime.now(timezone.utc),
        }
        try:
            result = await users.insert_one(user)
        except DuplicateKeyError:
            raise HTTPException(409, "This account already exists. Use its existing sign-in method.") from None
        user["_id"] = result.inserted_id

    if requested_role is not None and user.get("role") != requested_role:
        raise HTTPException(403, "This account already has a different role.")

    response = redirect_to_page("/")
    await create_session(user, request, response, reactivate=True)
    return response
