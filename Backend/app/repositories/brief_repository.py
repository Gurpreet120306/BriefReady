
from datetime import datetime, timezone

from bson import ObjectId
from pymongo import ReturnDocument

from app.database import briefs_collection
from app.schemas.brief import BriefContent, BriefResponse


def serialize_brief(document: dict) -> BriefResponse:

    document = document.copy()

    document["id"] = str(document.pop("_id"))

    return BriefResponse.model_validate(document)


# CREATE
async def create_brief(
    original_request: str,
    brief: BriefContent
) -> BriefResponse:

    now = datetime.now(timezone.utc)

    document = {
        **brief.model_dump(),
        "original_request": original_request,
        "status": "draft",
        "version": 1,
        "created_at": now,
        "updated_at": now
    }

    result = await briefs_collection.insert_one(document)

    document["_id"] = result.inserted_id

    return serialize_brief(document)


# READ
async def get_brief(brief_id: str) -> BriefResponse | None:

    if not ObjectId.is_valid(brief_id):
        return None

    document = await briefs_collection.find_one({
        "_id": ObjectId(brief_id)
    })

    if document is None:
        return None

    return serialize_brief(document)


# UPDATE
async def update_brief(
    brief_id: str,
    changes: BriefContent,
    status: str,
    expected_version: int
) -> BriefResponse | None:

    if not ObjectId.is_valid(brief_id):
        return None

    update_data = {
        **changes.model_dump(),
        "status": status,
        "updated_at": datetime.now(timezone.utc)
    }

    document = await briefs_collection.find_one_and_update(
        {
            "_id": ObjectId(brief_id),
            "version": expected_version
        },
        {
            "$set": update_data,
            "$inc": {"version": 1}
        },
        return_document=ReturnDocument.AFTER
    )

    if document is None:
        return None

    return serialize_brief(document)


# DELETE
async def delete_brief(brief_id: str) -> bool:

    if not ObjectId.is_valid(brief_id):
        return False

    result = await briefs_collection.delete_one({
        "_id": ObjectId(brief_id)
    })

    return result.deleted_count == 1
