import json
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, StringConstraints, ValidationError
from pymongo.errors import DuplicateKeyError, PyMongoError

from app.database import database
from app.routes.auth import require_trusted_origin


router = APIRouter(tags=["feedback"])
feedback_collection = database["feedback"]


class FeedbackSubmission(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
    submission_id: Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{32}$")]


@router.post("/feedback", dependencies=[Depends(require_trusted_origin)])
async def submit_feedback(request: Request):
    content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if content_type != "application/json":
        raise HTTPException(415, "Send feedback as JSON.")

    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > 8192:
            raise HTTPException(413, "The feedback is too long.")
        body.extend(chunk)

    try:
        data = json.loads(body)
    except (ValueError, RecursionError):
        raise HTTPException(400, "The feedback could not be read.") from None
    try:
        submission = FeedbackSubmission.model_validate(data)
        # Reject escaped lone surrogates before passing the text to MongoDB.
        submission.message.encode("utf-8")
    except (ValidationError, UnicodeEncodeError):
        raise HTTPException(422, "Enter feedback between 1 and 1,000 characters.") from None

    try:
        await feedback_collection.update_one(
            {"_id": submission.submission_id, "message": submission.message},
            {"$setOnInsert": {"received_at": datetime.now(timezone.utc)}},
            upsert=True,
        )
    except DuplicateKeyError:
        # A concurrent identical request may have inserted this submission first.
        try:
            existing = await feedback_collection.find_one(
                {"_id": submission.submission_id, "message": submission.message}, {"_id": 1}
            )
        except PyMongoError:
            raise HTTPException(503, "Feedback couldn’t be saved. Please try again.") from None
        if existing is None:
            raise HTTPException(409, "This feedback submission has already been used.") from None
    except PyMongoError:
        raise HTTPException(503, "Feedback couldn’t be saved. Please try again.") from None
    return {"ok": True}
