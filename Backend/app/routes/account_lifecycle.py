from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from pymongo.errors import PyMongoError

from app.database import briefs_collection, client, database
from app.repositories.brief_repository import professional_drafts
from app.routes.auth import AuthRoute, clear_session_cookie, require_trusted_origin, require_user, sessions, users


router = APIRouter(
    prefix="/auth/account", tags=["Account"], route_class=AuthRoute,
    dependencies=[Depends(require_trusted_origin)],
)
CurrentUser = Annotated[dict, Depends(require_user)]


class AccountDeletion(BaseModel):
    account_id: str
    confirmation: Literal["DELETE"]


@router.post("/delete", status_code=204)
async def delete_account(body: AccountDeletion, user: CurrentUser):
    if user.get("is_guest"):
        raise HTTPException(403, "Sign in to manage your account.")
    owner = user["_id"]
    if body.account_id != str(owner):
        raise HTTPException(409, "Account changed. Reload before continuing.")
    account = {
        "_id": owner,
        "credential_version": user.get("credential_version", {"$exists": False}),
    }
    actor = str(owner)
    invitation_targets = [{"redeemed_by": actor}]
    for field in ("email", "username"):
        if user.get(field):
            invitation_targets.append({field: user[field].casefold()})

    async def remove_account(session):
        owned = {"owner_id": owner}
        if await briefs_collection.find_one(
            {**owned, "workspace.attachments.0": {"$exists": True}}, {"_id": 1}, session=session,
        ):
            raise HTTPException(409, "Remove attachments from projects you own before deleting your account.")

        result = await users.delete_one(account, session=session)
        if not result.deleted_count:
            raise HTTPException(409, "Account changed. Sign in again.")

        await sessions.delete_many({"user_id": owner}, session=session)
        await database["account_profiles"].delete_one({"_id": owner}, session=session)
        await database["project_history"].delete_one({"_id": owner}, session=session)
        await database["direct_messages"].delete_many({"participants": owner}, session=session)
        await professional_drafts.delete_many(owned, session=session)
        await briefs_collection.delete_many(owned, session=session)
        await briefs_collection.update_many(
            {"$or": [
                {"workspace.members": actor},
                {"workspace.invites": {"$elemMatch": {"$or": invitation_targets}}},
            ]},
            {"$pull": {"workspace.members": actor, "workspace.invites": {"$or": invitation_targets}},
             "$inc": {"workspace.seq": 1}},
            session=session,
        )

    try:
        async with client.start_session() as session:
            await session.with_transaction(remove_account)
    except PyMongoError:
        raise HTTPException(503, "Could not delete your account. Please try again.") from None
    return clear_session_cookie()
