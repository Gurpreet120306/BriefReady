"""Assign account usernames during social signup and sign-in."""
import re
import secrets
from unicodedata import normalize

from fastapi import HTTPException
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.routes.auth import users


def username_base(account_name: str | None) -> str:
    if not isinstance(account_name, str):
        return "member"

    ascii_name = normalize("NFKD", account_name).encode("ascii", "ignore").decode("ascii")
    base = re.sub(r"[^a-z0-9]+", "_", ascii_name.casefold()).strip("_")
    if len(base) < 3 or re.fullmatch(r"guest_[0-9]+", base):
        return "member"
    return base[:30].rstrip("_")


def username_candidates(account_name: str | None):
    base = username_base(account_name)
    yield {"username": base, "username_key": base}
    for attempt in range(1, 12):
        suffix = "_" + (str(attempt + 1) if attempt < 5 else secrets.token_hex(3))
        username = base[:30 - len(suffix)].rstrip("_") + suffix
        yield {"username": username, "username_key": username}


async def create_social_user(user: dict, subject_field: str, account_name: str | None) -> dict:
    identity = {"$or": [{"email": user["email"]}, {subject_field: user[subject_field]}]}
    for fields in username_candidates(account_name):
        candidate = {**user, **fields}
        try:
            result = await users.insert_one(candidate)
        except DuplicateKeyError:
            # A collision with another account's username can be retried.
            if await users.find_one(identity, {"_id": 1}):
                raise HTTPException(409, "An account already exists. Use its existing sign-in method.") from None
            continue

        return {**candidate, "_id": result.inserted_id}

    raise HTTPException(503, "We couldn't assign a username. Try signing up again.")


async def ensure_social_username(user: dict, account_name: str | None) -> dict:
    if user.get("username"):
        return user

    account_id = user["_id"]
    missing_username = {"_id": account_id, "username": {"$in": [None, ""]}}
    for fields in username_candidates(account_name):
        try:
            updated = await users.find_one_and_update(
                missing_username,
                {"$set": fields},
                return_document=ReturnDocument.AFTER,
            )
        except DuplicateKeyError:
            continue

        if updated is not None:
            return updated

        # A concurrent login or username claim may have updated this same account.
        current = await users.find_one({"_id": account_id})
        if current and current.get("username"):
            return current
        raise HTTPException(409, "The account changed during sign-in. Start sign-in again.")

    raise HTTPException(503, "We couldn't assign a username. Try signing in again.")
