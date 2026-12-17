import json
from datetime import datetime, timezone

from bson import ObjectId
from app.workspace import state, snapshot, reconcile, commit, agreed_changes

from app.database import briefs_collection
from app.schemas.brief import BriefContent, BriefResponse, ProjectPage, ProjectSummary

PROJECTS_PER_PAGE = 25
professional_drafts = briefs_collection.database["brief_professional_drafts"]


def serialize_brief(document: dict, professional_draft: str = "") -> BriefResponse:
    document = document.copy()
    document["id"] = str(document.pop("_id"))
    document["agreed_changes"] = agreed_changes(document)
    cards = json.loads(state(document)["ui"].get("board", "{}")).get("cards", {})
    document["delivery_stages"] = {
        key: card["stage"] for key, card in cards.items()
        if isinstance(card, dict) and card.get("stage") in ("todo", "progress", "review", "done")
    }
    document["delivery_ids"] = [item["id"] for item in state(document)["items"]]
    document.pop("owner_id", None)
    document.pop("workspace", None)
    document.setdefault("professional_draft", professional_draft)
    return BriefResponse.model_validate(document)


async def create_project_indexes() -> None:
    await briefs_collection.create_index([
        ("owner_id", 1),
        ("updated_at", -1),
        ("_id", -1),
    ])


async def create_brief(
    original_request: str,
    brief: BriefContent,
    owner_id: ObjectId,
) -> BriefResponse:
    now = datetime.now(timezone.utc)
    brief_id = ObjectId()

    document = {
        **brief.model_dump(exclude={"professional_draft"}),
        "_id": brief_id,
        "original_request": original_request,
        "owner_id": owner_id,
        "status": "draft",
        "version": 1,
        "created_at": now,
        "updated_at": now,
    }

    document["professional_draft"] = brief.professional_draft
    snapshot(document, owner_id)
    reconcile(document)
    await briefs_collection.insert_one(document)
    return serialize_brief(document, brief.professional_draft)


async def list_projects(owner_id: ObjectId, page: int) -> ProjectPage:
    cursor = (
        briefs_collection.find(
            {"owner_id": owner_id},
            {"title": 1, "status": 1, "updated_at": 1},
        )
        .sort([("updated_at", -1), ("_id", -1)])
        .skip((page - 1) * PROJECTS_PER_PAGE)
        .limit(PROJECTS_PER_PAGE + 1)
    )

    documents = await cursor.to_list(length=PROJECTS_PER_PAGE + 1)

    return ProjectPage(
        items=[
            ProjectSummary(
                id=str(document["_id"]),
                title=document["title"],
                status=document["status"],
                updated_at=document["updated_at"],
            )
            for document in documents[:PROJECTS_PER_PAGE]
        ],
        has_more=len(documents) > PROJECTS_PER_PAGE,
    )


async def get_brief(brief_id: str, owner_id: ObjectId) -> BriefResponse | None:
    if not ObjectId.is_valid(brief_id):
        return None

    document = await briefs_collection.find_one({
        "_id": ObjectId(brief_id),
        "owner_id": owner_id,
    })

    if document is None:
        return None
    draft = await professional_drafts.find_one(
        {"_id": document["_id"], "owner_id": owner_id},
        {"text": 1},
    )
    return serialize_brief(document, draft["text"] if draft is not None else "")


async def update_brief(
    brief_id: str,
    changes: BriefContent,
    status: str,
    expected_version: int,
    owner_id: ObjectId,
) -> BriefResponse | None:
    if not ObjectId.is_valid(brief_id):
        return None

    doc = await briefs_collection.find_one({"_id": ObjectId(brief_id), "owner_id": owner_id, "version": expected_version})
    if not doc:
        return None
    await initialize(doc)
    doc.update(changes.model_dump())
    doc.update(status=status, version=expected_version + 1, updated_at=datetime.now(timezone.utc))
    w = state(doc)
    if "revision" in w["ui"]:
        revision = json.loads(w["ui"]["revision"])
        if changes.professional_draft != w["history"][-1]["brief"].get("professional_draft"):
            revision.pop("summary", None)
            w["ui"]["revision"] = json.dumps(revision)
    reconcile(doc)
    snapshot(doc, owner_id)
    await commit(doc, expected_version)
    return serialize_brief(doc)


async def initialize(doc):
    if "professional_draft" not in doc:
        draft = await professional_drafts.find_one({"_id": doc["_id"], "owner_id": doc["owner_id"]})
        doc["professional_draft"] = (draft or {}).get("text", "")
    if not state(doc)["history"]:
        snapshot(doc, doc["owner_id"])
        reconcile(doc)


async def delete_brief(brief_id: str, owner_id: ObjectId) -> bool:
    if not ObjectId.is_valid(brief_id):
        return False

    if await briefs_collection.find_one({"_id":ObjectId(brief_id), "owner_id":owner_id,
                                         "workspace.attachments.0":{"$exists":True}}, {"_id":1}):
        from fastapi import HTTPException
        raise HTTPException(409,"Remove project attachments first.")
    result = await briefs_collection.delete_one({
        "workspace.attachments.0": {"$exists": False},
        "_id": ObjectId(brief_id),
        "owner_id": owner_id,
    })

    if result.deleted_count == 1:
        await professional_drafts.delete_one({"_id": ObjectId(brief_id), "owner_id": owner_id})
    return result.deleted_count == 1
