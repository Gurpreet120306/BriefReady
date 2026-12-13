
from typing import Annotated

import httpx

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import ValidationError
from pymongo.errors import PyMongoError

from app.routes.auth import require_trusted_origin, require_user
from app.schemas.brief import (
    BriefRequest,
    BriefResponse,
    BriefContent,
    BriefUpdate,
    ProjectPage
)

from app.services.analyzer import (
    analyze_request,
    AnalysisError
)

from app.services.validator import (
    validate_brief,
    BriefValidationError
)

from app.repositories.brief_repository import (
    create_brief,
    get_brief,
    update_brief,
    delete_brief,
    list_projects
)


router = APIRouter(
    prefix="/briefs",
    tags=["Project Briefs"]
)


CurrentUser = Annotated[dict, Depends(require_user)]


@router.get("", response_model=ProjectPage)
async def list_project_endpoint(
    user: CurrentUser,
    page: Annotated[int, Query(ge=1, le=1_000_000)] = 1,
):
    return await list_projects(user["_id"], page)


# Generate a new brief
@router.post(
    "/generate",
    response_model=BriefResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_trusted_origin)],
)
async def generate_brief_endpoint(
    request: BriefRequest,
    user: CurrentUser
):

    try:

        brief = await analyze_request(
            request.project_request
        )

        saved_brief = await create_brief(
            request.project_request,
            brief,
            user["_id"]
        )

        return saved_brief

    except AnalysisError:
        raise HTTPException(
            status_code=502,
            detail="Unable to generate a valid brief."
        )

    except httpx.HTTPError:
        raise HTTPException(
            status_code=503,
            detail="AI service is temporarily unavailable."
        )

    except PyMongoError:
        raise HTTPException(
            status_code=503,
            detail="Database is temporarily unavailable."
        )


# Retrieve an existing brief
@router.get(
    "/{brief_id}",
    response_model=BriefResponse
)
async def retrieve_brief_endpoint(brief_id: str, user: CurrentUser):

    brief = await get_brief(brief_id, user["_id"])

    if brief is None:
        raise HTTPException(
            status_code=404,
            detail="Brief not found."
        )

    return brief


# Update an existing brief
@router.patch(
    "/{brief_id}",
    response_model=BriefResponse,
    dependencies=[Depends(require_trusted_origin)],
)
async def update_brief_endpoint(
    brief_id: str,
    request: BriefUpdate,
    user: CurrentUser
):

    existing = await get_brief(brief_id, user["_id"])

    if existing is None:
        raise HTTPException(
            status_code=404,
            detail="Brief not found."
        )

    if existing.version != request.version:
        raise HTTPException(
            status_code=409,
            detail="Brief has changed. Reload it first."
        )

    changes = request.model_dump(
        exclude_unset=True,
        exclude={"version"}
    )

    if not changes:
        return existing

    if any(value is None for value in changes.values()):
        raise HTTPException(
            status_code=422,
            detail="Updated fields cannot be null."
        )

    new_status = changes.pop(
        "status",
        existing.status
    )

    content = existing.model_dump(
        include=set(BriefContent.model_fields)
    )

    content.update(changes)

    try:

        updated_content = BriefContent.model_validate(
            content
        )

        validate_brief(
            updated_content,
            existing.original_request,
            is_generation=False
        )

    except (ValidationError, BriefValidationError):
        raise HTTPException(
            status_code=422,
            detail="Invalid brief content or source quotation."
        )

    updated = await update_brief(
        brief_id,
        updated_content,
        new_status,
        request.version,
        user["_id"]
    )

    if updated is None:
        raise HTTPException(
            status_code=409,
            detail="Brief changed or was deleted."
        )

    return updated


# Delete a brief
@router.delete("/{brief_id}", dependencies=[Depends(require_trusted_origin)])
async def delete_brief_endpoint(brief_id: str, user: CurrentUser):

    deleted = await delete_brief(brief_id, user["_id"])

    if not deleted:
        raise HTTPException(
            status_code=404,
            detail="Brief not found."
        )

    return {
        "message": "Brief deleted successfully"
    }
