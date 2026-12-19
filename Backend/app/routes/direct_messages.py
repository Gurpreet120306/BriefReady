"""Private conversations between BriefReady clients and developers."""
from datetime import datetime, timedelta, timezone
from typing import Annotated
from uuid import UUID

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, StringConstraints
from pymongo.errors import DuplicateKeyError

from app.database import database
from app.routes.auth import require_trusted_origin, require_user, users


router = APIRouter(prefix="/messages", tags=["Direct messages"])
messages = database["direct_messages"]
User = Annotated[dict, Depends(require_user)]
trusted = [Depends(require_trusted_origin)]
account_fields = {"name": 1, "username": 1, "role": 1, "is_guest": 1, "messages_active_until": 1}
available_account = {"is_guest": {"$ne": True}, "deactivated_at": {"$exists": False}}
page_size = 30


async def create_message_indexes():
    await messages.create_index([("participants", 1), ("sent_at", -1), ("_id", -1)])
    await messages.create_index([("pair", 1), ("sent_at", -1), ("_id", -1)])


def allowed_roles(user: dict) -> str:
    if user.get("is_guest") or user.get("role") not in ("client", "developer"):
        raise HTTPException(403, "Sign in with a client or developer account to use direct messages.")
    return "developer" if user["role"] == "client" else "client"


def public_account(user: dict) -> dict:
    active_until = user.get("messages_active_until")
    return {
        "id": str(user["_id"]), "name": user.get("name") or user.get("username") or "BriefReady member",
        "username": user.get("username") or "", "role": user.get("role"),
        "online": bool(active_until and active_until > datetime.now(timezone.utc)),
    }


def public_message(row: dict) -> dict:
    return {
        "id": row["_id"], "sender_id": str(row["sender_id"]),
        "text": row["text"], "sent_at": row["sent_at"],
    }


def pair_key(first: ObjectId, second: ObjectId) -> str:
    return ":".join(sorted((str(first), str(second))))


async def other_account(user: dict, peer_id: str) -> dict:
    role = allowed_roles(user)
    if not ObjectId.is_valid(peer_id):
        raise HTTPException(404, "Account unavailable.")
    peer = await users.find_one(
        {"_id": ObjectId(peer_id), "role": role, **available_account}, account_fields,
    )
    if not peer:
        raise HTTPException(404, "Account unavailable.")
    return peer


@router.post("/presence", dependencies=trusted)
async def mark_presence(user: User):
    allowed_roles(user)
    now = datetime.now(timezone.utc)
    await users.update_one(
        {"_id": user["_id"], "$or": [
            {"messages_active_until": {"$exists": False}},
            {"messages_active_until": {"$lte": now + timedelta(seconds=55)}},
        ]},
        {"$set": {"messages_active_until": now + timedelta(seconds=75)}},
    )
    return {"ok": True}


@router.get("/recipient")
async def find_recipient(user: User, response: Response, username: Annotated[str, Query(min_length=3, max_length=40)]):
    role = allowed_roles(user)
    response.headers["Cache-Control"] = "private, no-store"
    key = username.strip().removeprefix("@").casefold()
    peer = await users.find_one(
        {"username_key": key, "role": role, **available_account}, account_fields,
    )
    if not peer:
        raise HTTPException(404, f"No {role} account found with that username.")
    return public_account(peer)


@router.get("")
async def inbox(user: User, response: Response, page: Annotated[int, Query(ge=1)] = 1):
    role = allowed_roles(user)
    response.headers["Cache-Control"] = "private, no-store"
    actor = user["_id"]
    pipeline = [
        {"$match": {"participants": actor}},
        {"$sort": {"sent_at": -1, "_id": -1}},
        {"$group": {"_id": "$pair", "row": {"$first": "$$ROOT"}}},
        {"$sort": {"row.sent_at": -1, "row._id": -1}},
        {"$skip": (page - 1) * page_size},
        {"$limit": page_size + 1},
    ]
    cursor = await messages.aggregate(pipeline)
    rows = [entry["row"] async for entry in cursor]
    peers = [next(member for member in row["participants"] if member != actor) for row in rows[:page_size]]
    accounts = {
        account["_id"]: account async for account in users.find(
            {"_id": {"$in": peers}, "role": role, **available_account}, account_fields,
        )
    }
    return {
        "items": [
            {"peer": public_account(accounts[peer]), "latest": public_message(row)}
            for peer, row in zip(peers, rows) if peer in accounts
        ],
        "has_more": len(rows) > page_size,
    }


@router.get("/{peer_id}")
async def thread(
    peer_id: str, user: User, response: Response,
    before: Annotated[str | None, Query(max_length=61)] = None,
):
    peer = await other_account(user, peer_id)
    response.headers["Cache-Control"] = "private, no-store"
    pair = pair_key(user["_id"], peer["_id"])
    query: dict = {"pair": pair}
    if before:
        boundary = await messages.find_one({"pair": pair, "_id": before}, {"sent_at": 1})
        if not boundary:
            raise HTTPException(404, "Message unavailable.")
        query["$or"] = [
            {"sent_at": {"$lt": boundary["sent_at"]}},
            {"sent_at": boundary["sent_at"], "_id": {"$lt": before}},
        ]

    rows = await messages.find(query).sort([("sent_at", -1), ("_id", -1)]).limit(page_size + 1).to_list(page_size + 1)
    return {
        "items": [public_message(row) for row in reversed(rows[:page_size])],
        "has_more": len(rows) > page_size,
        "peer": public_account(peer),
    }


class MessageInput(BaseModel):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
    request_id: UUID


@router.post("/{peer_id}", dependencies=trusted, status_code=201)
async def send_message(peer_id: str, body: MessageInput, user: User):
    peer = await other_account(user, peer_id)
    actor = user["_id"]
    pair = pair_key(actor, peer["_id"])
    message_id = f"{actor}:{body.request_id}"
    row = {
        "_id": message_id, "sender_id": actor, "participants": [actor, peer["_id"]],
        "pair": pair, "text": body.text, "sent_at": datetime.now(timezone.utc),
    }
    try:
        await messages.insert_one(row)
    except DuplicateKeyError:
        existing = await messages.find_one({"_id": message_id, "pair": pair, "text": body.text})
        if existing is None:
            raise HTTPException(409, "This message request was already used.") from None
        row = existing
    return public_message(row)
