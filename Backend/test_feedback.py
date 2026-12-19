from datetime import timezone
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient
from pymongo.errors import DuplicateKeyError, PyMongoError

from app.config import settings
from app.main import app
from app.routes import feedback


URL = "/api/v1/feedback"
ORIGIN = {"Origin": settings.FRONTEND_ORIGIN}
SUBMISSION_ID = "1234567890abcdef1234567890abcdef"


@pytest.fixture
def inbox(monkeypatch):
    inbox = AsyncMock()
    monkeypatch.setattr(feedback, "feedback_collection", inbox)
    return inbox


def test_public_feedback_saves_trimmed_message_and_reuses_submission_id(inbox):
    saved = {}

    async def upsert(query, update, *, upsert):
        assert upsert
        received_at = update["$setOnInsert"]["received_at"]
        assert received_at.tzinfo == timezone.utc
        saved.setdefault(query["_id"], {**query, "received_at": received_at})

    inbox.update_one.side_effect = upsert
    client = TestClient(app)
    payload = {"message": "  The guided brief helped.  ", "submission_id": SUBMISSION_ID}

    first = client.post(URL, json=payload, headers=ORIGIN)
    retry = client.post(URL, json=payload, headers=ORIGIN)

    assert first.status_code == retry.status_code == 200
    assert first.json() == retry.json() == {"ok": True}
    assert list(saved) == [SUBMISSION_ID]
    assert saved[SUBMISSION_ID]["message"] == "The guided brief helped."
    assert client.get(URL).status_code == 405


@pytest.mark.parametrize(("body", "content_type", "origin", "status"), [
    (b"{}", "application/json", "https://example.invalid", 403),
    (b"hello", "text/plain", settings.FRONTEND_ORIGIN, 415),
    (b"{", "application/json", settings.FRONTEND_ORIGIN, 400),
    (b" " * 8193, "application/json", settings.FRONTEND_ORIGIN, 413),
    (b'{"message":"   ","submission_id":"1234567890abcdef1234567890abcdef"}',
     "application/json", settings.FRONTEND_ORIGIN, 422),
])
def test_invalid_feedback_is_never_saved(inbox, body, content_type, origin, status):
    response = TestClient(app).post(URL, content=body, headers={
        "Origin": origin, "Content-Type": content_type,
    })
    assert response.status_code == status
    inbox.update_one.assert_not_awaited()


def test_feedback_handles_duplicate_submission_and_database_failure(inbox):
    client = TestClient(app)
    payload = {"message": "Feedback", "submission_id": SUBMISSION_ID}
    inbox.update_one.side_effect = DuplicateKeyError("Duplicate submission")
    inbox.find_one.return_value = {"_id": SUBMISSION_ID}
    assert client.post(URL, json=payload, headers=ORIGIN).status_code == 200

    inbox.find_one.return_value = None
    assert client.post(URL, json=payload, headers=ORIGIN).status_code == 409

    inbox.update_one.side_effect = PyMongoError("private storage error")
    response = client.post(URL, json=payload, headers=ORIGIN)
    assert response.status_code == 503
    assert "private storage error" not in response.text
