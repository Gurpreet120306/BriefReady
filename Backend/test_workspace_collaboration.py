import asyncio
import base64
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from bson import ObjectId
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.routes import workspace
from app.workspace import agreed_changes, now, state


def test_collaborators_review_each_others_changes(monkeypatch):
    owner, member = ObjectId(), ObjectId()
    doc = {"_id": ObjectId(), "owner_id": owner, "version": 1, "title": "Project"}
    state(doc)["members"].append(str(member))
    monkeypatch.setattr(workspace, "load", AsyncMock(return_value=doc))
    monkeypatch.setattr(workspace, "commit", AsyncMock())

    asyncio.run(workspace.action(str(doc["_id"]), workspace.Action(
        action="propose", version=1, category="deadline", text="Deliver by May 6.",
    ), {"_id": member}))
    change = state(doc)["changes"][0]
    assert agreed_changes(doc) == []

    review = workspace.Action(action="review", version=1, target=change["id"], verdict="approved")
    with pytest.raises(HTTPException) as error:
        asyncio.run(workspace.action(str(doc["_id"]), review, {"_id": member}))
    assert error.value.status_code == 403

    asyncio.run(workspace.action(str(doc["_id"]), review, {"_id": owner}))
    assert doc["version"] == 2
    assert agreed_changes(doc) == [{"category": "deadline", "text": "Deliver by May 6."}]
    workspace.commit.assert_awaited_with(doc, 1)


def test_join_binds_role_and_preserves_a_shared_baseline(monkeypatch):
    owner, member = ObjectId(), ObjectId()
    doc = {"_id": ObjectId(), "owner_id": owner, "version": 1, "title": "Project", "professional_draft": "Original scope"}
    code = "a" * 30
    invitation = {"hash": workspace.digest(code), "expires": now() + timedelta(hours=1),
                  "redeemed_by": None, "role": "client", "email": "client@example.com"}
    state(doc)["invites"].append(invitation)
    monkeypatch.setattr(workspace, "projects", SimpleNamespace(find_one=AsyncMock(return_value=doc)))
    monkeypatch.setattr(workspace, "initialize", AsyncMock())
    monkeypatch.setattr(workspace, "commit", AsyncMock())

    body = workspace.Join(code=code)
    with pytest.raises(HTTPException) as error:
        asyncio.run(workspace.join(str(doc["_id"]), body, {"_id": member, "role": "developer", "email": "client@example.com"}))
    assert error.value.status_code == 403
    with pytest.raises(HTTPException) as error:
        asyncio.run(workspace.join(str(doc["_id"]), body, {"_id": member, "role": "client", "email": "other@example.com"}))
    assert error.value.status_code == 403
    assert not state(doc)["members"]

    asyncio.run(workspace.join(str(doc["_id"]), body, {"_id": member, "role": "client", "email": "client@example.com"}))
    assert state(doc)["members"] == [str(member)]
    assert state(doc)["shared_brief"]["professional_draft"] == "Original scope"
    assert invitation["redeemed_by"] == str(member)


def test_workspace_members_see_the_shared_brief_instead_of_private_revisions(monkeypatch):
    owner, member = ObjectId(), ObjectId()
    doc = {"_id": ObjectId(), "owner_id": owner, "version": 2, "title": "Project", "professional_draft": "Private edits"}
    w = state(doc)
    w["members"] = [str(member)]
    w["shared_brief"] = {"title": "Project", "professional_draft": "Shared scope"}
    w["ui"]["revision"] = '{"summary":"Private edits"}'
    monkeypatch.setattr(workspace, "load", AsyncMock(return_value=doc))
    monkeypatch.setattr(workspace, "users", SimpleNamespace(find=Mock(return_value=SimpleNamespace(
        to_list=AsyncMock(return_value=[]),
    ))))

    result = asyncio.run(workspace.view(str(doc["_id"]), {"_id": member}))
    assert result["brief"]["professional_draft"] == "Shared scope"
    assert result["brief"]["version"] == 2
    assert "ui" not in result
    assert "invites" not in result


def test_brief_email_uses_a_pdf_attachment_and_reply_address(monkeypatch):
    owner = ObjectId()
    monkeypatch.setattr(workspace, "load", AsyncMock(return_value={"owner_id": owner}))
    monkeypatch.setattr(workspace, "email_delivery_configured", lambda: True)
    monkeypatch.setattr(workspace, "users", SimpleNamespace(update_one=AsyncMock(return_value=SimpleNamespace(matched_count=1))))
    deliver = AsyncMock()
    monkeypatch.setattr(workspace, "deliver_email", deliver)
    monkeypatch.setattr(workspace.settings, "BREVO_SENDER_EMAIL", "briefready@example.com")
    content = base64.b64encode(b"%PDF-1.7\nTest PDF").decode()
    body = workspace.BriefEmail(
        to="client@example.com", recipient_name="Client", sender_name="Developer",
        reply_to="developer@example.com", subject="Review the brief", message="Hello Client,", pdf=content,
    )

    assert asyncio.run(workspace.send_brief_email(str(ObjectId()), body, {"_id": owner})) == {"accepted": True}
    payload = deliver.await_args.args[0]
    assert payload["sender"]["email"] == "briefready@example.com"
    assert payload["replyTo"] == {"email": "developer@example.com", "name": "Developer"}
    assert payload["attachment"] == [{"name": "project-brief.pdf", "content": content}]


def test_workspace_project_list_route_includes_memberships(monkeypatch):
    member, project = ObjectId(), ObjectId()
    cursor = Mock()
    cursor.sort.return_value = cursor
    cursor.skip.return_value = cursor
    cursor.limit.return_value = cursor
    cursor.to_list = AsyncMock(return_value=[{"_id": project, "title": "Shared project"}])
    projects = SimpleNamespace(find=Mock(return_value=cursor))
    monkeypatch.setattr(workspace, "projects", projects)
    app = FastAPI()
    app.include_router(workspace.router, prefix="/api/v1")
    app.dependency_overrides[workspace.require_user] = lambda: {"_id": member}

    with TestClient(app) as client:
        response = client.get("/api/v1/workspace?page=1")
    assert response.status_code == 200
    assert response.json() == {"items": [{"id": str(project), "title": "Shared project"}], "has_more": False}
    assert {"workspace.members": str(member)} in projects.find.call_args.args[0]["$or"]


def test_progress_updates_the_shared_board_and_brief(monkeypatch):
    member = ObjectId()
    doc = {
        "_id": ObjectId(), "owner_id": ObjectId(), "version": 1, "title": "Project",
        "original_request": "Create a signup page.", "created_at": now(),
        "deliverables": [{"title": "Signup page", "status": "needs_clarification", "completed": False}],
    }
    workspace.reconcile(doc)
    target = state(doc)["items"][0]["id"]
    monkeypatch.setattr(workspace, "load", AsyncMock(return_value=doc))
    monkeypatch.setattr(workspace, "commit", AsyncMock())

    result = asyncio.run(workspace.action(str(doc["_id"]), workspace.Action(
        action="progress", target=target, stage="review", version=1,
    ), {"_id": member, "role": "developer"}))
    assert state(doc)["items"][0]["delivery"] == "review"
    assert result["brief"].version == 2
    assert list(result["brief"].delivery_stages.values()) == ["review"]
