from datetime import datetime, timezone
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


class AccountAction(BaseModel):
    account_id: str


class AccountDeletion(AccountAction):
    confirmation: Literal["DELETE"]


def active_account(account_id: str, user: dict) -> dict:
    if user.get("is_guest"):
        raise HTTPException(403, "Sign in to manage your account.")
    if account_id != str(user["_id"]):
        raise HTTPException(409, "Account changed. Reload before continuing.")
    return {
        "_id": user["_id"],
        "deactivated_at": {"$exists": False},
        "credential_version": user.get("credential_version", {"$exists": False}),
    }


@router.post("/deactivate", status_code=204)
async def deactivate_account(body: AccountAction, user: CurrentUser):
    account = active_account(body.account_id, user)
    try:
        result = await users.update_one(account, {
            "$set": {"deactivated_at": datetime.now(timezone.utc)},
            "$unset": {"messages_active_until": "", "password_reset": "", "password_setup": "",
                       "password_change": "", "password_reveal": ""},
            "$inc": {"credential_version": 1},
        })
    except PyMongoError:
        raise HTTPException(503, "Could not deactivate your account. Please try again.") from None
    if not result.matched_count:
        raise HTTPException(409, "Account changed. Sign in again.")
    return clear_session_cookie()


@router.post("/delete", status_code=204)
async def delete_account(body: AccountDeletion, user: CurrentUser):
    account = active_account(body.account_id, user)
    owner = user["_id"]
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
