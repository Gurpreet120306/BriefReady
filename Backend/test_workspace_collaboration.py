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
from app.routes import briefs
from app.routes.briefs import saved_export_context
from app.repositories import brief_repository
from app.schemas.brief import BriefContent
from app.services.scope_rules import review_new_draft
from app.workspace import agreed_changes, now, state


def test_pottery_intake_persists_answers_and_keeps_skipped_account_decision(monkeypatch):
    import json
    owner = ObjectId()
    original = ("Visitors can see classes and reserve a seat. Staff can cancel classes. Launch soon."
                "\n\nClarifications supplied by the client\n\nBriefReady intake preferences\nAnswer: nontechnical")
    brief = review_new_draft(BriefContent.model_validate({
        "title": "Pottery studio bookings",
        "professional_draft": "Visitors can see classes and reserve a seat. Staff can manage classes.",
        "confirmed_requirements": [
            {"requirement": "Staff can cancel classes", "source_quote": "Staff can cancel classes."},
            {"requirement": "Staff can manage classes", "source_quote": "Staff can cancel classes."},
        ],
        "missing_decisions": [
            {"topic": "Booking payment", "description": "How do visitors pay?"},
        ],
        "client_questions": [
            {"question": "How do visitors pay?", "related_topic": "Booking payment"},
            {"question": "Do visitors need an account?", "related_topic": "Booking access"},
        ],
    }), original)
    assert any(row.quote == "soon" for row in brief.unclear_wording)
    assert "Launch timing" in [row.topic for row in brief.missing_decisions]
    doc = {**brief.model_dump(), "_id": ObjectId(), "owner_id": owner, "version": 1,
           "created_at": now(), "updated_at": now(), "original_request": original}
    state(doc)["shared_brief"] = workspace.shared_baseline(doc)
    monkeypatch.setattr(workspace, "load", AsyncMock(return_value=doc))
    monkeypatch.setattr(workspace, "commit", AsyncMock())
    monkeypatch.setattr(workspace, "users", SimpleNamespace(find=lambda *_: SimpleNamespace(
        to_list=AsyncMock(return_value=[]))))
    update = workspace.ClarificationUpdate(version=1, answers=[
        {"question": "How do visitors pay?", "answer": "In-person payment only."},
        {"question": "What is the target launch date?", "answer": "15 February 2027"},
    ])
    result = asyncio.run(workspace.save_clarifications(str(doc["_id"]), update, {"_id": owner}))
    workspace.commit.assert_awaited_once_with(doc, 1)
    assert result.version == 2 and not result.unclear_wording
    assert [row.topic for row in result.missing_decisions] == ["Visitor accounts"]
    assert [row["decision"]["topic"] for row in state(doc)["resolutions"] if "decision" in row] == ["Booking payment", "Launch timing"]
    shared = asyncio.run(workspace.view(str(doc["_id"]), {"_id": ObjectId()}))
    assert [row["topic"] for row in shared["shared_brief"]["missing_decisions"]] == ["Visitor accounts"]
    assert not shared["shared_brief"]["unclear_wording"]
    for answer in ("In-person payment only.", "15 February 2027"):
        assert answer in json.dumps(shared["answers"])
        assert answer in saved_export_context(result)["clarifications"]
    assert [row.requirement for row in result.confirmed_requirements] == ["Staff can cancel classes"]
    assert "Staff can cancel classes." in result.professional_draft
    assert "manage classes" not in result.professional_draft
    assert asyncio.run(workspace.save_clarifications(str(doc["_id"]), update, {"_id": owner})).version == 2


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


def test_short_invitation_can_be_redeemed_without_a_project_id(monkeypatch):
    owner, member = ObjectId(), ObjectId()
    doc = {"_id": ObjectId(), "owner_id": owner, "version": 1, "title": "Project"}
    projects = SimpleNamespace(find_one=AsyncMock(return_value=doc))
    monkeypatch.setattr(workspace, "projects", projects)
    monkeypatch.setattr(workspace, "load", AsyncMock(return_value=doc))
    monkeypatch.setattr(workspace, "initialize", AsyncMock())
    monkeypatch.setattr(workspace, "commit", AsyncMock())

    result = asyncio.run(workspace.action(str(doc["_id"]), workspace.Action(
        action="invite", version=1, invite_email="developer@example.com",
    ), {"_id": owner, "role": "client"}))
    code = result["code"]
    assert [len(part) for part in code.split("-")] == [3, 3, 3]
    normalized = code.replace("-", "")
    body = workspace.ShortJoin(code=normalized.upper())
    developer = {"_id": member, "role": "developer", "email": "developer@example.com"}

    assert asyncio.run(workspace.join_by_code(body, developer)) == {"project_id": str(doc["_id"])}
    projects.find_one.assert_awaited_once_with({"workspace.invites.hash": workspace.digest(normalized)})
    assert state(doc)["members"] == [str(member)]
    with pytest.raises(HTTPException) as error:
        asyncio.run(workspace.join_by_code(body, {**developer, "_id": ObjectId()}))
    assert error.value.status_code == 404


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
    assert "brief" not in result
    assert doc["version"] == 2
    assert list(workspace.serialize_brief(doc).delivery_stages.values()) == ["review"]


def test_approval_pins_saved_revision_and_retries_without_duplicate(monkeypatch):
    owner, reviewer, other = ObjectId(), ObjectId(), ObjectId()
    doc = {"_id": ObjectId(), "owner_id": owner, "version": 3, "title": "Brief", "professional_draft": "Saved scope"}
    state(doc)["members"].extend([str(reviewer), str(other)])
    monkeypatch.setattr(workspace, "load", AsyncMock(return_value=doc))
    monkeypatch.setattr(workspace, "commit", AsyncMock())
    monkeypatch.setattr(workspace, "users", SimpleNamespace(find_one=AsyncMock(return_value={"name": "Reviewer"})))
    request = workspace.Action(action="approval_request", version=3, target=str(reviewer), text="Please check scope.")
    first = asyncio.run(workspace.action(str(doc["_id"]), request, {"_id": owner}))
    assert asyncio.run(workspace.action(str(doc["_id"]), request, {"_id": owner})) == first
    assert len(state(doc)["comments"]) == 1
    message = workspace.approval_payload(state(doc)["comments"][0]["text"])
    assert message["version"] == 3 and message["snapshot"] == "Saved scope"
    decision = workspace.Action(action="comment", version=3, text=workspace.APPROVAL_PREFIX +
        '{"kind":"decision","requestId":"' + first["message_id"] + '","status":"approved","feedback":""}')
    with pytest.raises(HTTPException) as failure:
        asyncio.run(workspace.action(str(doc["_id"]), decision, {"_id": other}))
    assert failure.value.status_code == 403
    asyncio.run(workspace.action(str(doc["_id"]), decision, {"_id": reviewer}))
    asyncio.run(workspace.action(str(doc["_id"]), decision, {"_id": reviewer}))
    assert len(state(doc)["comments"]) == 2


def test_client_and_developer_can_exchange_project_messages(monkeypatch):
    client, developer = ObjectId(), ObjectId()
    project = ObjectId()
    doc = {"_id": project, "owner_id": client, "version": 1, "title": "Brief"}
    state(doc)["members"].append(str(developer))
    monkeypatch.setattr(workspace, "load", AsyncMock(return_value=doc))
    monkeypatch.setattr(workspace, "commit", AsyncMock())
    monkeypatch.setattr(workspace, "users", SimpleNamespace(find=lambda *_: SimpleNamespace(
        to_list=AsyncMock(return_value=[{"_id": client, "role": "client"}, {"_id": developer, "role": "developer"}]),
    )))

    question = workspace.Action(action="comment", version=1, text="Is the signup page ready?")
    reply = workspace.Action(action="comment", version=1, text="It is ready for your review.")
    asyncio.run(workspace.action(str(project), question, {"_id": client, "role": "client"}))
    asyncio.run(workspace.action(str(project), reply, {"_id": developer, "role": "developer"}))
    for actor in (client, developer):
        result = asyncio.run(workspace.view(str(project), {"_id": actor}))
        assert [(message["author"], message["text"]) for message in result["comments"]] == [
            (str(client), question.text), (str(developer), reply.text),
        ]


def test_non_owner_cannot_read_edit_or_export_the_private_brief(monkeypatch):
    outsider = ObjectId()
    project = str(ObjectId())
    private_brief = AsyncMock(return_value=None)
    monkeypatch.setattr(briefs, "get_brief", private_brief)
    monkeypatch.setattr(briefs, "generate_ai_response", AsyncMock(side_effect=AssertionError("Unauthorized export reached AI")))
    monkeypatch.setattr(briefs, "update_brief", AsyncMock(side_effect=AssertionError("Unauthorized write reached storage")))
    from app.config import settings
    monkeypatch.setattr(settings, "FRONTEND_ORIGIN", "http://testserver")
    app = FastAPI()
    app.include_router(briefs.router)
    app.dependency_overrides[briefs.require_user] = lambda: {"_id": outsider}
    with TestClient(app, headers={"Origin": "http://testserver"}) as browser:
        path = f"/briefs/{project}"
        assert browser.get(path).status_code == 404
        assert browser.patch(path, json={"version": 1, "title": "Unauthorized"}).status_code == 404
        source = {"version": 1, "summary": "Fake", "original": "Fake", "clarifications": ""}
        for endpoint in ("build-document", "srs"):
            assert browser.post(f"{path}/{endpoint}", json=source).status_code == 404
    assert all(call.args == (project, outsider) for call in private_brief.await_args_list)


@pytest.mark.parametrize("legacy", [False, True])
def test_brief_read_uses_legacy_storage_only_when_needed(monkeypatch, legacy):
    project, owner = ObjectId(), ObjectId()
    document = {**BriefContent(title="Test brief", professional_draft="Saved draft.").model_dump(),
                "_id": project, "owner_id": owner, "original_request": "Build a site.",
                "created_at": now(), "updated_at": now(), "version": 1}
    if legacy:
        document.pop("professional_draft")
    briefs_collection = SimpleNamespace(find_one=AsyncMock(return_value=document))
    drafts = SimpleNamespace(find_one=AsyncMock(return_value={"text": "Legacy draft."}))
    monkeypatch.setattr(brief_repository, "briefs_collection", briefs_collection)
    monkeypatch.setattr(brief_repository, "professional_drafts", drafts)

    result = asyncio.run(brief_repository.get_brief(str(project), owner))
    briefs_collection.find_one.assert_awaited_once_with({"_id": project, "owner_id": owner})
    assert result.professional_draft == ("Legacy draft." if legacy else "Saved draft.")
    if legacy:
        drafts.find_one.assert_awaited_once_with({"_id": project, "owner_id": owner}, {"text": 1})
    else:
        drafts.find_one.assert_not_awaited()


def test_guest_can_create_and_view_own_brief_but_cannot_change_checklist(monkeypatch):
    from app.config import settings

    guest = {"_id": ObjectId(), "is_guest": True, "role": "client"}
    documents = {}

    async def insert(document):
        documents[document["_id"]] = document

    async def find(query):
        document = documents.get(query["_id"])
        return document if document and document["owner_id"] == query["owner_id"] else None

    monkeypatch.setattr(brief_repository, "briefs_collection", SimpleNamespace(insert_one=insert, find_one=find))
    monkeypatch.setattr(brief_repository, "professional_drafts", SimpleNamespace(find_one=AsyncMock(return_value=None)))
    monkeypatch.setattr(briefs, "analyze_request", AsyncMock(return_value=BriefContent(title="Guest test project")))
    update = AsyncMock()
    workspace_load = AsyncMock()
    monkeypatch.setattr(briefs, "update_brief", update)
    monkeypatch.setattr(workspace, "load", workspace_load)
    monkeypatch.setattr(settings, "FRONTEND_ORIGIN", "http://testserver")

    app = FastAPI()
    app.include_router(briefs.router)
    app.include_router(workspace.router)
    app.dependency_overrides[briefs.require_user] = lambda: guest
    with TestClient(app, headers={"Origin": "http://testserver"}) as browser:
        created = browser.post("/briefs/generate", json={"project_request": "Make a community signup page.", "mode": "direct"})
        assert created.status_code == 201
        project = created.json()
        brief_path = f"/briefs/{project['id']}"
        workspace_path = f"/workspace/{project['id']}"
        assert browser.get(brief_path).json() == project

        for checklist_fields in (
            {"deliverables": []},
            {"confirmed_requirements": []},
            {"removed_deliverable_id": str(ObjectId())},
            {"title": "Edited title", "deliverables": []},
        ):
            assert browser.patch(brief_path, json={"version": 1, **checklist_fields}).status_code == 403
        assert browser.put(workspace_path, json={"seq": 0, "section": "board", "value": {}}).status_code == 403
        assert browser.post(f"{workspace_path}/actions", json={
            "version": 1, "action": "progress", "stage": "progress",
        }).status_code == 403
        update.assert_not_awaited()
        workspace_load.assert_not_awaited()
        assert browser.get(brief_path).json() == project

        app.dependency_overrides[briefs.require_user] = lambda: {**guest, "_id": ObjectId()}
        assert browser.get(brief_path).status_code == 404
