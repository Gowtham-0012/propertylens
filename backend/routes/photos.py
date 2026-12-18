import asyncio
import secrets
import time
from datetime import UTC, datetime
from hashlib import sha256
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from backend.services.evidence import Draft, Photo, TTL, invalidate, transaction
from backend.routes.library import owned
from backend.services.library import before_photo_change
from backend.services.evidence import Saved
from backend.services.images import LIMIT, prepare

router = APIRouter(prefix="/api/assessments", tags=["evidence"])
# Limit concurrent full-resolution decodes on the local workstation.
upload_slots = asyncio.Semaphore(2)
collection = "/{assessment_id}/photos"
item = collection + "/{photo_id}"


class Details(BaseModel, extra="forbid"):
    category: Literal["Exterior", "Roof", "Exterior walls", "Interior walls", "Living room",
                      "Bedroom", "Kitchen", "Bathroom", "Ceiling", "Flooring", "Doors and windows",
                      "Electrical panel", "Plumbing", "Visible defects", "Other"]
    description: str = Field(max_length=500)
    notes: str = Field(max_length=1500)


def authorize(db, request, assessment_id):
    draft = db.get(Draft, assessment_id)
    if draft and db.get(Saved, assessment_id):
        saved = owned(db, request, assessment_id, request.method != "GET")
        request.state.owner_id = saved.owner_id
        return draft
    header = request.headers.get("authorization", "")
    digest = sha256(header.removeprefix("Bearer ").encode()).hexdigest()
    if (not draft or not header.startswith("Bearer ") or
            not secrets.compare_digest(digest, draft.secret_hash) or
            draft.touched <= time.time() - TTL):
        raise HTTPException(403, "Draft unavailable or expired. Refresh to start again.")
    draft.touched = time.time()
    return draft


def find(db, assessment_id, photo_id):
    photo = db.get(Photo, photo_id)
    if not photo or photo.assessment_id != assessment_id:
        raise HTTPException(404, "Photograph unavailable.")
    return photo


@router.post("", status_code=201)
def create():
    token = secrets.token_urlsafe(32)
    key = uuid4().hex
    with transaction() as db:
        db.add(Draft(id=key, secret_hash=sha256(token.encode()).hexdigest(), touched=time.time()))
    return {"id": key, "token": token}


@router.get(collection)
def listing(request: Request, assessment_id: str):
    with transaction() as db:
        authorize(db, request, assessment_id)
        return [p.metadata_dict() for p in db.scalars(
            select(Photo).where(Photo.assessment_id == assessment_id).order_by(Photo.uploaded_at))]


def store(request, assessment_id, replacement, data, name, mime):
    values = prepare(data, name, mime)
    with transaction() as db:
        draft = authorize(db, request, assessment_id)
        photos = list(db.scalars(select(Photo).where(Photo.assessment_id == assessment_id)))
        if any(p.digest == values["digest"] for p in photos):
            raise HTTPException(409, "Duplicate photograph.")
        if replacement:
            previous = find(db, assessment_id, replacement)
            before_photo_change(db, assessment_id, previous)
            db.delete(previous)
        elif len(photos) >= 10:
            raise HTTPException(409, "Maximum of 10 photographs.")
        if not replacement:
            before_photo_change(db, assessment_id)
        invalidate(db, assessment_id)
        draft.sequence += 1
        photo = Photo(**values, id=uuid4().hex, assessment_id=assessment_id,
                      evidence_id=f"PHOTO-{draft.sequence:03d}",
                      uploaded_at=datetime.now(UTC).isoformat())
        db.add(photo)
        db.flush()
        return photo.metadata_dict()


@router.post(collection, status_code=201)
async def upload(request: Request, assessment_id: str, replace: str | None = None):
    if request.headers.get("x-photo-consent") != "yes":
        raise HTTPException(403, "Confirm permission before uploading.")
    if "transfer-encoding" in request.headers or "content-length" not in request.headers:
        raise HTTPException(411, "Upload length required.")
    if int(request.headers["content-length"]) > LIMIT + 16384:
        raise HTTPException(413, "Maximum file size is 10 MB.")

    def check():
        with transaction() as db:
            authorize(db, request, assessment_id)

    await run_in_threadpool(check)
    async with upload_slots:
        async with request.form(max_files=1, max_fields=0) as form:
            file = form.get("file")
            if not isinstance(file, UploadFile):
                raise HTTPException(400, "Select one file per request.")
            data = await file.read(LIMIT + 1)
            return await run_in_threadpool(store, request, assessment_id, replace,
                                           data, file.filename, file.content_type)


@router.get(item)
def retrieve(request: Request, assessment_id: str, photo_id: str, thumbnail: bool = False):
    with transaction() as db:
        authorize(db, request, assessment_id)
        photo = find(db, assessment_id, photo_id)
        return Response(photo.thumbnail if thumbnail else photo.image, media_type=photo.mime,
                        headers={"Content-Disposition": f'inline; filename="{photo.id}.jpg"'})


@router.patch(item)
def edit(request: Request, assessment_id: str, photo_id: str, details: Details):
    with transaction() as db:
        authorize(db, request, assessment_id)
        photo = find(db, assessment_id, photo_id)
        for field, value in details.model_dump().items():
            setattr(photo, field, value)
        if db.is_modified(photo):
            before_photo_change(db, assessment_id)
            invalidate(db, assessment_id)
        return photo.metadata_dict()


@router.delete(item, status_code=204)
def remove(request: Request, assessment_id: str, photo_id: str):
    with transaction() as db:
        authorize(db, request, assessment_id)
        previous = find(db, assessment_id, photo_id)
        before_photo_change(db, assessment_id, previous)
        db.delete(previous)
        invalidate(db, assessment_id)
