from datetime import datetime, timezone

from bson import ObjectId
from pymongo import ReturnDocument

from app.database import briefs_collection
from app.schemas.brief import BriefContent, BriefResponse, ProjectPage, ProjectSummary

PROJECTS_PER_PAGE = 25
professional_drafts = briefs_collection.database["brief_professional_drafts"]


def serialize_brief(document: dict, professional_draft: str = "") -> BriefResponse:
    document = document.copy()
    document["id"] = str(document.pop("_id"))
    document.pop("owner_id", None)
    document["professional_draft"] = professional_draft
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

    # Keep the stored brief readable by versions without professional drafts.
    if brief.professional_draft:
        await professional_drafts.insert_one({
            "_id": brief_id,
            "owner_id": owner_id,
            "text": brief.professional_draft,
        })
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

    document = await briefs_collection.find_one_and_update(
        {
            "_id": ObjectId(brief_id),
            "owner_id": owner_id,
            "version": expected_version,
        },
        {
            "$set": {
                **changes.model_dump(exclude={"professional_draft"}),
                "status": status,
                "updated_at": datetime.now(timezone.utc),
            },
            "$inc": {"version": 1},
        },
        return_document=ReturnDocument.AFTER,
    )

    return serialize_brief(document, changes.professional_draft) if document is not None else None


async def delete_brief(brief_id: str, owner_id: ObjectId) -> bool:
    if not ObjectId.is_valid(brief_id):
        return False

    result = await briefs_collection.delete_one({
        "_id": ObjectId(brief_id),
        "owner_id": owner_id,
    })

    if result.deleted_count == 1:
        await professional_drafts.delete_one({"_id": ObjectId(brief_id), "owner_id": owner_id})
    return result.deleted_count == 1
