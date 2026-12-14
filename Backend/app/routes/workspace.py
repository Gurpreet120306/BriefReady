import asyncio
import hashlib
import json
import os
import secrets
from datetime import timedelta
from typing import Annotated, Literal
from urllib.parse import quote

import httpx

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, ConfigDict
from app.routes.auth import require_user, require_trusted_origin
from app.repositories.brief_repository import initialize
from app.services.analyzer import analyze_request, AnalysisError
from app.workspace import projects, state, key, now, uid, commit, snapshot, reconcile

router = APIRouter(prefix="/workspace", tags=["Project workspace"])
User = Annotated[dict, Depends(require_user)]
trusted = [Depends(require_trusted_origin)]


async def load(pid, user, owner=False):
    if not ObjectId.is_valid(pid):
        raise HTTPException(404)
    access = [{"owner_id": user["_id"]}]
    if not owner:
        access.append({"workspace.members": str(user["_id"])})
    doc = await projects.find_one({"_id": ObjectId(pid), "$or": access})
    if not doc:
        raise HTTPException(404)
    legacy = "workspace" not in doc
    await initialize(doc)
    if legacy:
        await commit(doc)
    return doc


def fresh(w):
    return [s["text"] for s in w["suggestions"] if s["fresh"]]


@router.get("/{pid}")
async def view(pid: str, user: User):
    doc = await load(pid, user)
    w = state(doc)
    return {**{k:v for k,v in w.items() if k not in ("invites","history")},
            "history": [{k:v for k,v in h.items() if k not in ("brief","revision")} for h in w["history"]],
            "brief": {k:v for k,v in doc.items() if k not in ("_id","owner_id","workspace")},
            "owner": str(doc["owner_id"]), "fresh": fresh(w)}


@router.get("/{pid}/history/{index}")
async def history(pid: str, index: int, user: User):
    rows = state(await load(pid, user))["history"]
    if not 0 <= index < len(rows):
        raise HTTPException(404)
    return rows[index]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Sync(Input):
    seq: int
    section: Literal["board","answers","revision"]
    value: dict


@router.put("/{pid}", dependencies=trusted)
async def sync(pid: str, body: Sync, user: User):
    doc = await load(pid, user, True)
    w = state(doc)
    if body.seq != w["seq"]:
        raise HTTPException(409, "Another device changed this project. Reload.")
    value = body.value
    section = body.section
    if section == "revision":
        legacy = value.pop("freshSuggestions", [])
        if "revision" not in w["ui"] and not fresh(w) and isinstance(legacy,list):
            for title in legacy[:12]:
                if isinstance(title,str) and title.strip():
                    w["suggestions"].append(dict(id=uid(), text=title, version=doc["version"],
                        edit=w["seq"], fresh=True, status="available", imported=True))
    raw = json.dumps(value, ensure_ascii=False)
    if len(raw) > 500000:
        raise HTTPException(413)
    if section == "answers":
        rows = []
        try:
            for k, answer in value.items():
                q, topic = json.loads(k)
                if not all(isinstance(x,str) for x in [q,topic,answer]):
                    raise ValueError()
                old = next((r for r in w["answers"] if (r["question"],r["topic"],r["answer"]) == (q,topic,answer)), None)
                rows.append(old or dict(question=q, topic=topic, answer=answer, author=str(user["_id"]), at=now()))
        except (ValueError, TypeError):
            raise HTTPException(422, "Invalid answer.")
        w["answers"] = rows
    w["ui"][section] = raw
    try:
        reconcile(doc)
    except (TypeError, AttributeError, KeyError):
        raise HTTPException(422, "Invalid project data.")
    doc["updated_at"] = now()
    if section in ("revision","answers"):
        snapshot(doc, user["_id"])
        w["history"][-1]["answers"] = w["answers"]
    await commit(doc)
    return {"seq": w["seq"]}


class Ideas(Input):
    seq: int
    brief: str = Field(min_length=1,max_length=20000)
    previous: list[str] = Field(max_length=500)
    count: int = Field(ge=1,le=12)


@router.post("/{pid}/ideas", dependencies=trusted)
async def ideas(pid: str, body: Ideas, user: User):
    doc = await load(pid,user,True)
    w = state(doc)
    if body.seq != w["seq"]:
        raise HTTPException(409, "Reload to see the latest suggestions.")
    count = min(body.count, 12-len(fresh(w)))
    if count <= 0:
        raise HTTPException(409, "All 12 fresh suggestions have been generated.")
    excluded = set(map(key, body.previous + [s["text"] for s in w["suggestions"]]))
    prompt = f"Suggest {count} distinct optional improvements in recommended_ideas. Avoid excluded, existing, future-only or rejected scope. Do not assume approval, costs or delivery dates. Exclude {sorted(excluded)}. Project brief:\n{body.brief}"
    if len(prompt)>20000:
        raise HTTPException(422,"Brief and suggestion history too long.")
    try:
        result = await analyze_request(prompt)
    except AnalysisError:
        raise HTTPException(502,"Suggestion generation failed.")
    except httpx.TimeoutException:
        raise HTTPException(504,"Gemini suggestion generation timed out. Try again.") from None
    except httpx.HTTPStatusError as error:
        if error.response.status_code == 429:
            raise HTTPException(429,"Gemini rate limit reached. Wait and try again.") from None
        raise HTTPException(503,"Gemini could not generate suggestions. Check the backend model and API key.") from None
    except httpx.RequestError:
        raise HTTPException(503,"Backend could not reach Gemini.") from None
    except ValueError:
        raise HTTPException(503,"Check AI_BASE_URL and AI_MODEL in Backend/.env; this app expects Gemini 3.1 Flash-Lite's native endpoint.") from None
    titles = []
    for idea in result.recommended_ideas:
        k = key(idea.title)
        if k and k not in excluded:
            excluded.add(k)
            titles.append(idea.title)
            w["suggestions"].append(dict(id=uid(), text=idea.title, fresh=True, status="available",
                                         version=doc["version"], edit=w["seq"]))
            if len(titles)==count:
                break
    if not titles:
        raise HTTPException(422,"No new ideas returned. Try again.")
    await commit(doc)
    return dict(seq=w["seq"], titles=titles)


class Action(Input):
    action: Literal["invite","remove","comment","propose","review","resolve","dismiss"]
    text: str = Field(default="",max_length=10000)
    target: str = Field(default="",max_length=1000)
    verdict: Literal["approved","rejected"] | None = None
    version: int = Field(ge=1)


def digest(code):
    return hashlib.sha256(code.encode()).hexdigest()


@router.post("/{pid}/actions",dependencies=trusted)
async def action(pid: str, body: Action, user: User):
    op = body.action
    doc = await load(pid,user,op not in ("comment","propose"))
    w = state(doc)
    if doc["version"] != body.version:
        raise HTTPException(409,"Reload this brief.")
    actor = str(user["_id"])
    row = dict(id=uid(), author=actor, version=body.version, edit=w["seq"], at=now(), text=body.text.strip())
    if op in ("comment","propose","resolve") and not row["text"]:
        raise HTTPException(422,"Text required.")
    result = {}
    if op == "invite":
        code = secrets.token_urlsafe(32)
        expiry = now()+timedelta(days=2)
        w["invites"].append(dict(hash=digest(code), expires=expiry, redeemed_by=None))
        result = dict(code=code,expires=expiry)
    elif op == "remove":
        if body.target not in w["members"]:
            raise HTTPException(404)
        w["members"].remove(body.target)
    elif op == "comment":
        w["comments"].append(row)
    elif op == "propose":
        w["changes"].append(dict(**row, proposer=actor, reviewer=None, status="pending"))
    elif op == "review":
        change = next((c for c in w["changes"] if c["id"]==body.target and c["status"]=="pending"),None)
        if not change or not body.verdict or change["version"] != body.version:
            raise HTTPException(409,"Invalid or stale proposal.")
        change.update(reviewer=actor,status=body.verdict,reviewed_at=now())
    elif op == "resolve":
        decision = next((d for d in doc["missing_decisions"] if d["topic"]==body.target),None)
        if not decision:
            raise HTTPException(404)
        w["resolutions"].append(dict(**row, decision=decision, resolved_by=actor))
        doc["missing_decisions"].remove(decision)
        doc["version"] += 1
        doc["updated_at"] = now()
        snapshot(doc,user["_id"])
    else:
        suggestion = next((s for s in w["suggestions"] if s["id"]==body.target),None)
        if not suggestion:
            raise HTTPException(404)
        suggestion["status"]="dismissed"
        board=json.loads(w["ui"].get("board","{}"))
        board.setdefault("dismissed",[]).append(key(suggestion["text"]))
        w["ui"]["board"]=json.dumps(board)
    await commit(doc,body.version)
    return dict(**result,seq=w["seq"])


@router.post("/{pid}/join",dependencies=trusted)
async def join(pid: str, body: dict[str,str], user: User):
    if not ObjectId.is_valid(pid):
        raise HTTPException(404)
    match = {"hash":digest(body.get("code","")), "expires":{"$gt":now()}, "redeemed_by":None}
    actor = str(user["_id"])
    result = await projects.update_one({"_id":ObjectId(pid),"owner_id":{"$ne":user["_id"]},
        "workspace.invites":{"$elemMatch":match}},
        {"$set":{"workspace.invites.$.redeemed_by":actor,"workspace.invites.$.redeemed_at":now()},
         "$addToSet":{"workspace.members":actor},"$inc":{"workspace.seq":1}})
    if not result.modified_count:
        raise HTTPException(404,"Invalid or expired invitation.")
    return {"joined":True}

async def storage(method, path, **kwargs):
    bucket = os.getenv("BRIEFREADY_PRIVATE_BUCKET")
    if not bucket:
        raise HTTPException(503,"Private bucket is not configured.")
    def call():
        import boto3
        client = boto3.client("s3")
        result = getattr(client,method)(Bucket=bucket,Key=path,**kwargs)
        if method=="get_object":
            return result["Body"].read()
    return await asyncio.to_thread(call)


@router.post("/{pid}/files",dependencies=trusted)
async def upload(pid: str, name: str, request: Request, user: User):
    doc = await load(pid,user,True)
    if not 1 <= len(name.strip()) <= 255:
        raise HTTPException(422)
    data=bytearray()
    async for chunk in request.stream():
        if len(data)+len(chunk)>10*1024*1024:
            raise HTTPException(413)
        data.extend(chunk)
    fid=uid()
    path=f"projects/{pid}/{fid}"
    row=dict(id=fid,project_id=pid,name=name,type=request.headers.get("content-type","application/octet-stream"),
             size=len(data),uploader=str(user["_id"]),key=path,at=now())
    await storage("put_object",path,Body=bytes(data),ServerSideEncryption="AES256")
    state(doc)["attachments"].append(row)
    try:
        await commit(doc)
    except HTTPException:
        await storage("delete_object",path)
        raise
    return row


@router.get("/{pid}/files/{fid}")
async def download(pid: str,fid: str,user: User):
    doc=await load(pid,user)
    row=next((r for r in state(doc)["attachments"] if r["id"]==fid),None)
    if not row:
        raise HTTPException(404)
    return Response(await storage("get_object",row["key"]),media_type="application/octet-stream",
        headers={"Content-Disposition":"attachment; filename*=UTF-8''"+quote(row["name"],safe=""),
                 "Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"})


@router.delete("/{pid}/files/{fid}",dependencies=trusted)
async def remove_file(pid: str,fid: str,user: User):
    doc=await load(pid,user,True)
    rows=state(doc)["attachments"]
    row=next((r for r in rows if r["id"]==fid),None)
    if not row:
        raise HTTPException(404)
    await storage("delete_object",row["key"])
    rows.remove(row)
    await commit(doc)
    return {"deleted":True}

