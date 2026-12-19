from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from bson import ObjectId
from fastapi.testclient import TestClient
from pymongo.errors import PyMongoError

from app.config import settings
from app.main import app
from app.routes import account_lifecycle, auth


ORIGIN = {"Origin": settings.FRONTEND_ORIGIN}
URL = "/api/v1/auth/account"


@pytest.fixture
def account(monkeypatch):
    user = {"_id": ObjectId(), "name": "Account fixture", "role": "client",
            "email": "lifecycle@example.test", "credential_version": 2}
    user["password_salt"] = b"test fixture salt"
    user["password_hash"] = auth.hash_password("Fixture Password 123", user["password_salt"])
    tokens = {auth.session_key(token): {"user_id": user["_id"], "credential_version": 2}
              for token in ("first-device", "second-device")}

    async def update(query, changes):
        assert query["_id"] == user["_id"]
        user.update(changes.get("$set", {}))
        for field in changes.get("$unset", {}):
            user.pop(field, None)
        for field, value in changes.get("$inc", {}).items():
            user[field] = user.get(field, 0) + value
        return SimpleNamespace(matched_count=1)

    async def insert_session(row):
        tokens[row["_id"]] = row

    users = SimpleNamespace(find_one=AsyncMock(side_effect=lambda _: dict(user)),
                            update_one=AsyncMock(side_effect=update), delete_one=AsyncMock())
    sessions = SimpleNamespace(find_one=AsyncMock(side_effect=lambda query: tokens.get(query["_id"])),
                               insert_one=AsyncMock(side_effect=insert_session), delete_many=AsyncMock())
    for module in (auth, account_lifecycle):
        monkeypatch.setattr(module, "users", users)
        monkeypatch.setattr(module, "sessions", sessions)
    return user, users, sessions


def browser(token):
    return TestClient(app, base_url="https://testserver", headers=ORIGIN, cookies={auth.COOKIE_NAME: token})


def test_deactivation_revokes_all_sessions_until_verified_sign_in(account):
    user, users, _ = account
    first = browser("first-device")
    second = browser("second-device")
    assert first.get("/api/v1/auth/me").status_code == 200
    assert second.get("/api/v1/auth/me").status_code == 200

    result = first.post(URL + "/deactivate", json={"account_id": str(user["_id"])})
    assert result.status_code == 204
    assert "Max-Age=0" in result.headers["set-cookie"]
    assert user["credential_version"] == 3
    assert second.get("/api/v1/auth/me").status_code == 401

    signing_in = TestClient(app, base_url="https://testserver", headers=ORIGIN)
    credentials = {"email": user["email"], "password": "Wrong password"}
    assert signing_in.post("/api/v1/auth/login", json=credentials).status_code == 401
    assert "deactivated_at" in user
    credentials["password"] = "Fixture Password 123"
    assert signing_in.post("/api/v1/auth/login", json=credentials).status_code == 200
    assert "deactivated_at" not in user
    assert signing_in.get("/api/v1/auth/me").status_code == 200
    assert second.get("/api/v1/auth/me").status_code == 401
    assert users.update_one.await_count == 2


def test_account_controls_reject_guests_stale_ids_and_missing_confirmation(account):
    user, users, _ = account
    first = browser("first-device")
    assert first.post(URL + "/delete", json={"account_id": str(user["_id"])}).status_code == 422
    assert first.post(URL + "/deactivate", json={"account_id": str(ObjectId())}).status_code == 409
    user.update(is_guest=True, username="guest_23")
    assert first.post(URL + "/deactivate", json={"account_id": str(user["_id"])}).status_code == 403
    users.update_one.assert_not_awaited()
    users.delete_one.assert_not_awaited()


def test_deletion_cleans_up_owned_data_in_one_transaction(monkeypatch, account):
    user, users, sessions = account
    owner = user["_id"]
    projects = AsyncMock()
    projects.find_one.return_value = {"_id": ObjectId()}
    drafts = AsyncMock()
    collections = {name: AsyncMock() for name in ("account_profiles", "project_history", "direct_messages")}
    session = MagicMock()
    session.__aenter__.return_value = session

    async def transaction(callback):
        await callback(session)

    session.with_transaction = AsyncMock(side_effect=transaction)
    monkeypatch.setattr(account_lifecycle, "client", SimpleNamespace(start_session=lambda: session))
    monkeypatch.setattr(account_lifecycle, "briefs_collection", projects)
    monkeypatch.setattr(account_lifecycle, "professional_drafts", drafts)
    monkeypatch.setattr(account_lifecycle, "database", collections)
    first = browser("first-device")
    payload = {"account_id": str(owner), "confirmation": "DELETE"}

    blocked = first.post(URL + "/delete", json=payload)
    assert blocked.status_code == 409
    assert "attachments" in blocked.json()["detail"]
    users.delete_one.assert_not_awaited()
    projects.find_one.return_value = None

    session.with_transaction.side_effect = PyMongoError("Transaction failed")
    assert first.post(URL + "/delete", json=payload).status_code == 503
    assert first.get("/api/v1/auth/me").status_code == 200

    session.with_transaction.side_effect = transaction
    users.delete_one.return_value = SimpleNamespace(deleted_count=1)
    result = first.post(URL + "/delete", json=payload)
    assert result.status_code == 204
    assert "Max-Age=0" in result.headers["set-cookie"]
    users.delete_one.assert_awaited_once()
    sessions.delete_many.assert_awaited_once_with({"user_id": owner}, session=session)
    for name in ("account_profiles", "project_history"):
        collections[name].delete_one.assert_awaited_once_with({"_id": owner}, session=session)
    collections["direct_messages"].delete_many.assert_awaited_once_with({"participants": owner}, session=session)
    projects.delete_many.assert_awaited_once_with({"owner_id": owner}, session=session)
    drafts.delete_many.assert_awaited_once_with({"owner_id": owner}, session=session)
    assert projects.update_many.await_args.args[1]["$pull"]["workspace.members"] == str(owner)
    assert projects.update_many.await_args.kwargs["session"] is session

    users.find_one.side_effect = None
    users.find_one.return_value = None
    assert browser("second-device").get("/api/v1/auth/me").status_code == 401
