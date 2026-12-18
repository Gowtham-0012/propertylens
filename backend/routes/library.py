"""Owner-scoped workspace and immutable version access."""
import json
import time
from datetime import UTC, date, datetime
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field, model_validator
from backend.services.assessment import validate_coordinates
from sqlalchemy import func, or_, select

from backend.routes.auth import user
from backend.services.evidence import Draft, Photo, Retained, Saved, Version, transaction
from backend.services.library import mark_stale, photos

router = APIRouter(prefix="/api/library", tags=["saved assessments"])


class New(BaseModel, extra="forbid"):
    client_id: UUID


class Location(BaseModel, extra="forbid", strict=True):
    property_name: str = Field(default="", max_length=150, exclude_if=lambda value: not value)
    report_address: str = Field(default="", max_length=400, exclude_if=lambda value: not value)
    arcgis: bool = Field(default=False, exclude_if=lambda value: not value)
    coordinates: str = Field(default="", exclude_if=lambda value: not value, max_length=50)
    manual: bool = True
    confirmed: bool = False
    adjusted: bool = False
    place_id: str = Field(default="", max_length=512)
    city: str = Field(default="", max_length=200)
    state: str = Field(default="", max_length=200)
    postalCode: str = Field(default="", max_length=40)
    country: str = Field(default="", max_length=150)


    @model_validator(mode="after")
    def storage_scope(self):
        if self.arcgis and (self.manual or self.report_address or self.place_id or self.city or self.state or self.postalCode or self.country):
            raise ValueError("ArcGIS metadata cannot be saved.")
        validate_coordinates(self.coordinates, self.manual)
        return self


class Workspace(BaseModel, extra="forbid", strict=True):
    address: str = Field(max_length=400)
    location: Location
    step: int = Field(ge=1, le=5)
    revision: int = Field(ge=1)


class Archive(BaseModel, extra="forbid", strict=True):
    archived: bool


class Removal(BaseModel, extra="forbid", strict=True):
    confirm_id: str


def owned(db, request, key, editing=False):
    account = user(db, request)
    saved = db.get(Saved, key)
    if not saved or saved.owner_id != account.id:
        raise HTTPException(404, "Assessment unavailable.")
    if editing and saved.archived:
        raise HTTPException(409, "Restore this assessment before editing.")
    return saved


def summary(row):
    location = json.loads(row.location)
    return dict(id=row.assessment_id, address=row.address, created=row.created,
                property_name=location.get("property_name", ""),
                report_address=location.get("report_address") or row.address,
                modified=row.modified, archived=row.archived, status=row.state,
                report_id=row.report_id, coverage=row.coverage, defects=row.defects,
                step=row.step, revision=row.revision, versions=row.number)


@router.post("")
def create(request: Request, body: New):
    with transaction() as db:
        account = user(db, request)
        row = db.scalar(select(Saved).where(Saved.owner_id == account.id,
                                             Saved.client_id == str(body.client_id)))
        if not row:
            key, now = uuid4().hex, time.time()
            db.add(Draft(id=key, secret_hash="owned", touched=now))
            db.flush()
            row = Saved(assessment_id=key, owner_id=account.id, client_id=str(body.client_id),
                        created=now, modified=now)
            db.add(row)
            db.flush()
        return summary(row)


@router.get("")
def listing(request: Request, q: str = Query("", max_length=400),
            status: str = Query("", max_length=40), archived: bool = False,
            start: date | None = None, end: date | None = None,
            sort: Literal["recent", "oldest", "address", "newest"] = "recent",
            page: int = Query(1, ge=1, le=100000), size: int = Query(8, ge=1, le=50)):
    with transaction() as db:
        account = user(db, request)
        owner = Saved.owner_id == account.id
        counts = {"total": 0, "archived": 0}
        for state, hidden, count in db.execute(select(Saved.state, Saved.archived, func.count())
                                               .where(owner).group_by(Saved.state, Saved.archived)):
            counts["total"] += count
            label = "archived" if hidden else state
            counts[label] = counts.get(label, 0) + count
        filters = [owner, Saved.archived == archived]
        if q.strip():
            filters.append(or_(*(col.icontains(q.strip(), autoescape=True) for col in
                                 (Saved.address, Saved.assessment_id, Saved.report_id,
                                    func.json_extract(Saved.location, "$.property_name"),
                                    func.json_extract(Saved.location, "$.report_address")))))
        if status:
            filters.append(Saved.state == status)
        if start:
            filters.append(Saved.created >= datetime.combine(start, datetime.min.time(), UTC).timestamp())
        if end:
            filters.append(Saved.created < datetime.combine(end, datetime.min.time(), UTC).timestamp() + 86400)
        order = {"recent": Saved.modified.desc(), "oldest": Saved.created,
                 "newest": Saved.created.desc(), "address": Saved.address}[sort]
        count = db.scalar(select(func.count()).select_from(Saved).where(*filters))
        images = select(func.count()).select_from(Photo).where(
            Photo.assessment_id == Saved.assessment_id).scalar_subquery()
        rows = db.execute(select(Saved, images).where(*filters).order_by(order, Saved.assessment_id)
                          .limit(size).offset((page - 1) * size))
        return dict(count=count, stats=counts, items=[dict(**summary(r), photo_count=n) for r, n in rows])


@router.get("/{key}")
def resume(request: Request, key: str):
    with transaction() as db:
        saved = owned(db, request, key)
        return dict(**summary(saved), location=json.loads(saved.location), photos=photos(db, key))


@router.patch("/{key}")
def update(request: Request, key: str, body: Workspace):
    with transaction() as db:
        row = owned(db, request, key, True)
        changed = row.address != body.address or json.loads(row.location) != body.location.model_dump()
        if not changed and row.step == body.step:
            return summary(row)
        if row.revision != body.revision:
            raise HTTPException(409, "Newer changes exist. Reload before continuing.")
        if changed:
            if row.address or row.number:
                mark_stale(db, row)
            row.address = body.address
            row.location = body.location.model_dump_json()
        if body.step > 1 and ((body.location.manual and not body.address.strip()) or
                              (not body.location.manual and not body.location.confirmed)):
            raise HTTPException(422, "Confirm a location before continuing.")
        row.step = body.step
        row.modified = time.time()
        row.revision += 1
        return summary(row)


@router.patch("/{key}/archive")
def archive(request: Request, key: str, body: Archive):
    with transaction() as db:
        row = owned(db, request, key)
        row.archived = body.archived
        row.modified = time.time()
        return summary(row)


@router.delete("/{key}", status_code=204)
def remove(request: Request, key: str, body: Removal):
    with transaction() as db:
        owned(db, request, key)
        if body.confirm_id != key:
            raise HTTPException(409, "Confirm the assessment ID.")
        db.delete(db.get(Draft, key))


@router.get("/{key}/versions")
def versions(request: Request, key: str):
    with transaction() as db:
        owned(db, request, key)
        return [dict(r) for r in db.execute(select(Version.number, Version.created, Version.reason)
                .where(Version.assessment_id == key).order_by(Version.number.desc())).mappings()]


def version(db, request, key, number):
    owned(db, request, key)
    item = db.get(Version, (key, number))
    if not item:
        raise HTTPException(404, "Version unavailable.")
    return json.loads(item.document)


@router.get("/{key}/versions/{number}")
def details(request: Request, key: str, number: int):
    with transaction() as db:
        return version(db, request, key, number)


@router.get("/{key}/versions/{number}/photos/{photo_id}")
def evidence(request: Request, key: str, number: int, photo_id: str, thumbnail: bool = False):
    with transaction() as db:
        item = version(db, request, key, number)
        if photo_id not in {p["id"] for p in item["photos"]}:
            raise HTTPException(404, "Image unavailable.")
        picture = db.scalar(select(Photo).where(Photo.id == photo_id, Photo.assessment_id == key))
        picture = picture or db.get(Retained, (key, photo_id))
        if not picture:
            raise HTTPException(404, "Image unavailable.")
        return Response(picture.thumbnail if thumbnail else picture.image, media_type="image/jpeg")
