from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from bson import ObjectId
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.routes import auth


def test_password_recovery_mail_sink_expiry_and_single_use(monkeypatch):
    account = {"_id": ObjectId(), "email": "qa@example.test", "signup_date_of_birth": "1995-01-01",
               "password_hash": b"old", "credential_version": 1}
    mail = []

    async def capture(email, code, **kwargs):
        mail.append((email, code, kwargs["purpose"]))

    def matches_reset(query):
        reset = account.get("password_reset", {})
        return (reset.get("id") == query.get("password_reset.id")
                and reset.get("expires_at", datetime.min.replace(tzinfo=timezone.utc)) > query["password_reset.expires_at"]["$gt"]
                and reset.get("attempts_left", 0) > 0
                and ("password_reset.digest" not in query or reset["digest"] == query["password_reset.digest"]))

    async def find(query, *_):
        if "password_reset.id" in query:
            return account if matches_reset(query) else None
        return account if query.get("email") == account["email"] else None

    async def issue(query, update, **kwargs):
        account.update(update["$set"])
        return {"email": account["email"]}

    async def consume(query, update):
        if not matches_reset(query):
            return SimpleNamespace(modified_count=0)
        account.update(update.get("$set", {}))
        for field in update.get("$unset", {}):
            account.pop(field, None)
        if "credential_version" in update.get("$inc", {}):
            account["credential_version"] += 1
        return SimpleNamespace(modified_count=1)

    monkeypatch.setattr(auth, "users", SimpleNamespace(find_one=find, find_one_and_update=issue, update_one=consume))
    monkeypatch.setattr(auth, "database", {"account_profiles": SimpleNamespace(find_one=AsyncMock(return_value=None))})
    monkeypatch.setattr(auth, "email_delivery_configured", lambda: True)
    monkeypatch.setattr(auth, "send_signup_code", capture)
    monkeypatch.setattr(auth.settings, "OTP_SECRET", SecretStr("test-otp-secret-" * 4))
    monkeypatch.setattr(auth.settings, "FRONTEND_ORIGIN", "http://testserver")
    app = FastAPI()
    app.include_router(auth.router)

    with TestClient(app, headers={"Origin": "http://testserver"}) as browser:
        endpoint = "/auth/password/reset"
        first = browser.post(endpoint + "/start", json={"identifier": account["email"], "date_of_birth": "1995-01-01"})
        assert first.status_code == 202
        assert len(mail) == 1 and mail[-1][0] == account["email"]
        assert mail[-1][2] == "reset your password"
        attempted = {"challenge_id": first.json()["challenge_id"], "code": mail[-1][1], "password": "Test password 42"}
        account["password_reset"]["expires_at"] = datetime.now(timezone.utc) - timedelta(seconds=1)
        assert browser.post(endpoint + "/complete", json=attempted).status_code == 400
        second = browser.post(endpoint + "/start", json={"identifier": account["email"], "date_of_birth": "1995-01-01"})
        attempted.update(challenge_id=second.json()["challenge_id"], code=mail[-1][1])
        assert browser.post(endpoint + "/complete", json=attempted).status_code == 204
        assert browser.post(endpoint + "/complete", json=attempted).status_code == 400
        assert account["credential_version"] == 2
        assert account["password_hash"] == auth.hash_password(attempted["password"], account["password_salt"])
        assert "demo_password" not in account


def test_genuine_account_cannot_reveal_legacy_demo_password(monkeypatch):
    monkeypatch.setattr(auth.settings, "OTP_SECRET", SecretStr("test-otp-secret-" * 4))
    monkeypatch.setattr(auth.settings, "DEMO_PASSWORD_REVEAL", True)
    account = {"_id": ObjectId(), "name": "Test account", "email": "qa@example.test",
               "password_hash": b"hash", "demo_password": b"legacy"}
    assert not auth.public_user(account).demo_password_reveal
    assert auth.public_user({**account, "demo_account": True}).demo_password_reveal


@pytest.mark.parametrize(("field", "value", "detail"), [
    ("username", "Maya Singh", "Use 3 to 30 letters, numbers, or underscores for your username."),
    ("first_name", "   ", "Enter a first name between 1 and 50 characters."),
    ("date_of_birth", "2999-01-01", "Select a valid date of birth in the past."),
    ("password", "secret", "Use a password between 8 and 128 characters."),
])
def test_signup_validation_names_the_field_without_echoing_input(monkeypatch, field, value, detail):
    monkeypatch.setattr(auth.settings, "FRONTEND_ORIGIN", "http://testserver")
    app = FastAPI()
    app.include_router(auth.router)
    payload = {
        "first_name": "Maya", "last_name": "Singh", "username": "maya_singh",
        "date_of_birth": "1995-01-01", "email": "maya@example.com",
        "password": "Example test password", "role": "client",
    }
    payload[field] = value
    response = TestClient(app).post("/auth/register", json=payload, headers={"Origin": "http://testserver"})
    assert response.status_code == 422
    assert response.json() == {"detail": detail}
