"""Account-owned profile and sidebar data."""
import base64
import binascii
import re
from datetime import date, datetime, timezone
from typing import Annotated, Literal

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.database import database, briefs_collection
from app.routes.auth import Username, profile_birth_date, require_user, require_trusted_origin, users

router = APIRouter(prefix="/account/{account_id}", tags=["Account"])
profiles = database["account_profiles"]
recent = database["project_history"]
writes = [Depends(require_trusted_origin)]


async def current_account(account_id: str, response: Response, user: dict = Depends(require_user)):
    response.headers["Cache-Control"] = "private, no-store"
    if account_id != str(user["_id"]):
        raise HTTPException(403, "Account changed. Reload before continuing.")
    return user["_id"]


Owner = Annotated[ObjectId, Depends(current_account)]


class Profile(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    displayName: str = Field(default="", max_length=80)
    username: str = Field(default="", max_length=40)
    contactEmail: str = Field(default="", max_length=254)
    phone: str = Field(default="", max_length=36)
    whatsapp: str = Field(default="", max_length=36)
    organization: str = Field(default="", max_length=100)
    bio: str = Field(default="", max_length=300)
    dateOfBirth: str = Field(default="", max_length=10)
    photo: str = Field(default="", max_length=500000)

    @field_validator("dateOfBirth")
    @classmethod
    def check_date(cls, value):
        if value:
            day = date.fromisoformat(value)
            if day.isoformat() != value or day > date.today():
                raise ValueError("Invalid birth date")
        return value

    @field_validator("photo")
    @classmethod
    def check_photo(cls, value):
        if not value:
            return value
        match = re.fullmatch(r"data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/]+=*)", value)
        if not match:
            raise ValueError("Invalid image")
        try:
            data = base64.b64decode(match[2], validate=True)
        except binascii.Error as exc:
            raise ValueError("Invalid image encoding") from exc
        valid = {
            "webp": data.startswith(b"RIFF") and data[8:12] == b"WEBP",
            "png": data.startswith(b"\x89PNG\r\n\x1a\n"),
            "jpeg": data.startswith(b"\xff\xd8\xff"),
        }
        if not valid[match[1]]:
            raise ValueError("Invalid image format")
        return value


class ProfileSave(BaseModel):
    version: int = Field(ge=0)
    details: Profile


class UsernameClaim(BaseModel):
    username: Username


@router.post("/username", dependencies=writes)
async def claim_username(owner: Owner, body: UsernameClaim):
    key = body.username.casefold()
    try:
        claimed = await users.find_one_and_update(
            {
                "_id": owner,
                "is_guest": {"$ne": True},
                "username": {"$in": [None, ""]},
                "username_key": {"$in": [None, ""]},
            },
            {"$set": {"username": body.username, "username_key": key}},
            projection={"username": 1},
            return_document=ReturnDocument.AFTER,
        )
    except DuplicateKeyError:
        raise HTTPException(409, "That username is already in use.") from None

    if claimed:
        return {"username": claimed["username"]}

    account = await users.find_one({"_id": owner}, {"username": 1, "username_key": 1})
    if account and account.get("username") and account.get("username_key") == key:
        return {"username": account["username"]}
    raise HTTPException(409, "This account already has a username or cannot claim one.")


def require_full_profile(user: Annotated[dict, Depends(require_user)]):
    if user.get("is_guest"):
        raise HTTPException(403, "Sign in to view and edit your profile.")


@router.get("/profile", dependencies=[Depends(require_full_profile)])
async def get_profile(owner: Owner):
    row = await profiles.find_one({"_id": owner}, {"_id": 0, "version": 1, "details": 1, "updated_at": 1})
    account = await users.find_one(
        {"_id": owner}, {"signup_date_of_birth": 1, "guest_upgraded_at": 1, "username": 1}
    )
    birth_date = profile_birth_date(account or {}, row)
    username = (account or {}).get("username") or ""
    if row is None:
        return {"version": 0, "username": username, "details": {"dateOfBirth": birth_date} if birth_date else None}
    details = {**row["details"], "dateOfBirth": birth_date or "", "username": username}
    return {"version": row["version"], "username": username, "details": details}


@router.post("/profile", dependencies=[*writes, Depends(require_full_profile)])
async def save_profile(owner: Owner, body: ProfileSave):
    values = {"details": body.details.model_dump(exclude={"username"}), "version": body.version + 1}
    record = {**values, "updated_at": datetime.now(timezone.utc)}
    conflict = HTTPException(409, "Your profile changed elsewhere. Copy your edits and reload.")
    if body.version == 0:
        try:
            await profiles.insert_one({"_id": owner, **record})
        except DuplicateKeyError:
            raise conflict
    else:
        result = await profiles.update_one({"_id": owner, "version": body.version}, {"$set": record})
        if not result.matched_count:
            raise conflict
    account = await users.find_one({"_id": owner}, {"username": 1})
    username = (account or {}).get("username") or ""
    return {**values, "username": username, "details": {**values["details"], "username": username}}


class HistoryEdit(BaseModel):
    action: Literal["initialize", "open", "remove"]
    id: str = ""
    previous: list[str] = Field(default_factory=list, max_length=100)
    hidden: list[str] = Field(default_factory=list, max_length=1000)


async def owned(owner, ids):
    query = {"owner_id": owner, "_id": {"$in": ids}}
    return {row["_id"]: row["title"] async for row in briefs_collection.find(query, {"title": 1})}


@router.get("/recent")
async def read_recent(owner: Owner):
    row = await recent.find_one({"_id": owner}, {"ids": 1})
    ids = (row or {}).get("ids", [])
    titles = await owned(owner, ids) if ids else {}
    return {"initialized": row is not None,
            "items": [{"id": str(i), "title": titles[i]} for i in ids if i in titles]}


@router.post("/recent", dependencies=writes)
async def edit_recent(owner: Owner, body: HistoryEdit):
    if body.action == "initialize":
        def unique(values):
            return list(dict.fromkeys(ObjectId(i) for i in values if ObjectId.is_valid(i)))
        ids, hidden = unique(body.previous), unique(body.hidden)
        titles = await owned(owner, ids + hidden) if ids or hidden else {}
        initial = {"ids": [i for i in ids if i in titles and i not in hidden],
                   "hidden": [i for i in hidden if i in titles]}
        await recent.update_one({"_id": owner}, {"$setOnInsert": initial}, upsert=True)
    else:
        if not ObjectId.is_valid(body.id):
            raise HTTPException(422, "Invalid project ID.")
        pid = ObjectId(body.id)
        if body.action == "open":
            if not await owned(owner, [pid]):
                raise HTTPException(404, "Project is no longer available.")
            # A single update moves an existing entry to the front without duplicates.
            await recent.update_one({"_id": owner}, [{"$set": {
                "ids": {"$cond": [
                    {"$in": [pid, {"$ifNull": ["$hidden", []]}]}, "$ids",
                    {"$slice": [{"$concatArrays": [[pid], {"$filter": {
                        "input": {"$ifNull": ["$ids", []]}, "as": "item",
                        "cond": {"$ne": ["$$item", pid]}
                    }}]}, 100]}
                ]},
                "updated_at": "$$NOW"
            }}], upsert=True)
        else:
            await recent.update_one({"_id": owner, "ids": pid}, {
                "$pull": {"ids": pid}, "$addToSet": {"hidden": pid},
                "$currentDate": {"updated_at": True}
            })
    return await read_recent(owner)

