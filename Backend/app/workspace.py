import json
from copy import deepcopy
from datetime import datetime, timezone
from bson import BSON, ObjectId
from fastapi import HTTPException
from app.database import briefs_collection as projects


def now():
    return datetime.now(timezone.utc)


def uid():
    return str(ObjectId())


def key(title):
    return " ".join(title.lower().split())


def state(doc):
    return doc.setdefault("workspace", {
        "seq": 0, "history": [], "ui": {}, "items": [], "answers": [],
        "suggestions": [], "members": [], "invites": [], "comments": [],
        "changes": [], "attachments": [], "resolutions": [],
    })


def agreed_changes(doc):
    return [
        {"category": row.get("category", "scope"), "text": row["text"]}
        for row in state(doc)["changes"] if row.get("status") == "approved"
    ]


def saved_clarifications(doc):
    return [
        {**{field: row.get(field, "") for field in ("question", "answer", "topic")}, "resolved": row.get("resolved")}
        for row in state(doc)["answers"] if row.get("answer", "").strip()
    ]


def shared_baseline(doc):
    return {
        field: deepcopy(doc.get(field, default))
        for field, default in (
            ("title", ""), ("professional_draft", ""), ("confirmed_requirements", []),
            ("client_questions", []), ("missing_decisions", []), ("unclear_wording", []),
            ("deliverables", []), ("original_request", ""), ("version", 1),
        )
    }


def snapshot(doc, author):
    w = state(doc)
    w["history"].append({
        "version": doc["version"], "edit": w["seq"], "author": str(author),
        "at": now(), "brief": {k: v for k, v in doc.items()
                              if k not in ("_id", "owner_id", "workspace")},
        "revision": w["ui"].get("revision", "{}"),
    })


def reconcile(doc):
    w = state(doc)
    board = json.loads(w["ui"].get("board", "{}"))
    rev = json.loads(w["ui"].get("revision", "{}"))
    old = w["items"].copy()
    items = []
    counts = {}
    titles = [d["title"] for d in doc["deliverables"]]
    for i, d in enumerate(doc["deliverables"]):
        title = d["title"]
        index = counts.get(title, 0)
        counts[title] = index + 1
        card = board.get("cards", {}).get(json.dumps([title, index], ensure_ascii=False, separators=(",", ":")), {})
        match = next((x for x in old if x["title"] == title), None)
        if not match and len(titles) == len(w["items"]):
            candidate = w["items"][i]
            if candidate in old and candidate["title"] not in titles:
                match = candidate
        if match:
            old.remove(match)
        stage = card.get("stage")
        item = dict(id=match["id"] if match else uid(), title=title,
                    scope="confirmed" if d["status"] == "confirmed" else "suggested",
                    delivery="done" if d.get("completed") else stage if stage in ("progress", "review") else "todo",
                    subtasks=card.get("subtasks", []), priority=d.get("priority"))
        if match and "review_feedback" in match:
            item["review_feedback"] = match["review_feedback"]
        item["updated_at"] = match["updated_at"] if match and all(match.get(k) == v for k,v in item.items()) else now()
        items.append(item)
    w["items"] = items
    for idea in doc.get("recommended_ideas", []):
        if not any(key(s["text"]) == key(idea["title"]) for s in w["suggestions"]):
            w["suggestions"].append(dict(id=uid(), text=idea["title"], version=doc["version"], edit=w["seq"], fresh=False))
    for s in w["suggestions"]:
        k = key(s["text"])
        if k in map(key, titles) or "Add:" + k in rev.get("appliedSuggestions", []):
            s["status"] = "applied"
        elif k in board.get("dismissed", []):
            s["status"] = "dismissed"
        else:
            s.setdefault("status", "available")


async def commit(doc, expected=None):
    w = state(doc)
    seq = w["seq"]
    w["seq"] += 1
    if len(BSON.encode(doc)) > 15_000_000:
        raise HTTPException(413, "Project history needs archiving.")
    result = await projects.replace_one({
        "_id": doc["_id"], "owner_id": doc["owner_id"],
        "version": expected or doc["version"],
        "workspace.seq": seq if seq else {"$in": [None, 0]},
    }, doc)
    if not result.matched_count:
        raise HTTPException(409, "Project changed. Reload before continuing.")

