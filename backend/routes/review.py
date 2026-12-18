"""Single temporary report per private draft. Mutations require a current revision."""
import json
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import Field, StrictBool
from sqlalchemy import select

from backend.routes.analysis import current
from backend.routes.photos import authorize
from backend.services import assessment as engine
from backend.services.library import record_review
from backend.services.evidence import Account, Saved
from backend.services.evidence import Photo, Review, transaction
from backend.services.gemini import Report, Strict

router = APIRouter(prefix="/api/assessments/{assessment_id}/report", tags=["assessment report"])


class Generate(Strict):
    property_info: engine.Property
    replace_report_id: str | None = None


class Change(Strict):
    report_id: str
    revision: int = Field(ge=1)
    reviewer: str = Field(default="", max_length=100)
    reason: str = Field(default="", max_length=500)


class Decision(Change):
    action: Literal["Accepted", "Modified", "Rejected"]
    values: engine.Values | None = None


class Manual(Change):
    values: engine.Values


class Notes(Change):
    notes: str = Field(max_length=4000)


class Approval(Change):
    approve: StrictBool


def stale(doc, job):
    return (doc["status"] == "Outdated" or doc["evidence_version"] != job.version or
            bool(doc["original_ai"]) != (job.status == "completed"))


def read(db, request, key, editing=False):
    authorize(db, request, key)
    row = db.get(Review, key)
    if not row:
        raise HTTPException(404, "Generate a report first.")
    doc = json.loads(row.document)
    if stale(doc, current(db, key)):
        if editing:
            raise HTTPException(409, "Outdated report. Return to review and regenerate.")
        return row, {"status": "Outdated", "report_id": doc["report_id"]}
    return row, doc


@router.post("")
def generate(request: Request, assessment_id: str, body: Generate):
    with transaction() as db:
        authorize(db, request, assessment_id)
        job = current(db, assessment_id)
        if job.status in ("queued", "analyzing", "validating", "retrying"):
            raise HTTPException(409, "Wait for analysis to finish.")
        info = body.property_info.model_dump()
        saved = db.get(Saved, assessment_id)
        if saved:
            location = json.loads(saved.location)
            manual = location.get("manual", True)
            expected = ("Manual (unverified)" if manual else
                        "ArcGIS adjusted marker confirmed" if location.get("arcgis") and location.get("adjusted") else
                        "ArcGIS marker confirmed" if location.get("arcgis") else
                        "Adjusted marker confirmed" if location.get("adjusted") else
                        "Google Maps marker confirmed")
            if (info["location_status"] != expected or
                    info.get("property_name", "") != location.get("property_name", "") or
                    info.get("coordinates", "") != location.get("coordinates", "") or
                    ((manual or location.get("arcgis")) and info["address"] != saved.address.strip()) or
                    (not manual and not location.get("confirmed"))):
                raise HTTPException(409, "Wait for the property to save before generating a report.")
        row = db.get(Review, assessment_id)
        if row:
            old = json.loads(row.document)
            if not stale(old, job) and old["property_info"] == info:
                return engine.render(old)
            if body.replace_report_id != old["report_id"]:
                old["status"] = "Outdated"
                old["approval"] = None
                row.document = json.dumps(old)
                return {"status": "Outdated", "report_id": old["report_id"]}
        else:
            row = Review(assessment_id=assessment_id)
        photos = [p.metadata_dict() for p in db.scalars(
            select(Photo).where(Photo.assessment_id == assessment_id).order_by(Photo.evidence_id))]
        if not photos or any(p["status"] != "processed" for p in photos):
            raise HTTPException(409, "Add processed photos first.")
        try:
            result = Report.model_validate_json(job.result) if job.status == "completed" else None
            doc = engine.build(assessment_id, job.version, info, photos, result)
        except ValueError:
            raise HTTPException(409, "Analysis and evidence do not match. Review your photos.") from None
        row.document = json.dumps(doc)
        db.add(row)
        return record_review(db, doc, "Report generated")


@router.get("")
def retrieve(request: Request, assessment_id: str):
    with transaction() as db:
        _, doc = read(db, request, assessment_id)
        return doc if doc["status"] == "Outdated" else engine.render(doc)


@router.get("/statistics")
def statistics(request: Request, assessment_id: str):
    with transaction() as db:
        _, doc = read(db, request, assessment_id, editing=True)
        return engine.render(doc)["statistics"]


def require(condition, detail):
    if not condition:
        raise HTTPException(409, detail)


def mutate(request, key, body, action, target=None):
    with transaction() as db:
        row, doc = read(db, request, key, editing=True)
        require(body.report_id == doc["report_id"] and body.revision == doc["revision"],
                "This report changed. Reload it before saving.")
        rows = doc["observations"]
        if isinstance(body, (Manual, Decision)) and body.values:
            values = body.values.model_dump()
            try:
                engine.check_refs(values, doc["photos"])
            except ValueError:
                raise HTTPException(422, "Unknown evidence reference.") from None
        before = doc["status"]
        after = "Under review"
        previous = None
        if isinstance(body, Manual):
            require(len(rows) < 200, "Observation limit reached.")
            target = f"MAN-{len(rows)+1:03d}"
            require(not any(r["values"] == values and r["review_status"] != "Rejected" for r in rows),
                    "This observation already exists.")
            rows.append(engine.entry(target, values, "Human"))
        elif isinstance(body, Decision):
            item = next((r for r in rows if r["id"] == target), None)
            require(item, "Unknown observation.")
            previous = item.copy()
            require((action == "Modified") == bool(body.values), "Only modifications take field values.")
            if action in ("Modified", "Rejected"):
                require(body.reason.strip(), "Give a reason for this decision.")
            if action == "Modified":
                require(not any(r is not item and r["values"] == values and r["review_status"] != "Rejected"
                                for r in rows), "This observation already exists.")
                item["values"] = values
            if action == "Accepted":
                require(item["review_status"] == "Pending", "Only pending AI findings can be accepted.")
            item["review_status"] = action
        elif isinstance(body, Notes):
            previous = doc["inspector_notes"]
            doc["inspector_notes"] = body.notes
        elif action == "Reviewed":
            require(not any(r["review_status"] == "Pending" for r in rows),
                    "Decide each pending AI observation first.")
            require(not engine.render(doc)["statistics"]["conflicts"], "Resolve conflicting conditions first.")
            after = "Reviewed"
        elif isinstance(body, Approval):
            if not body.approve:
                raise HTTPException(422, "Explicit approval required.")
            require(before == "Reviewed", "Mark the report reviewed before approval.")
            after = "Approved"
        doc["revision"] += 1
        doc["status"] = after
        owner_id = getattr(request.state, "owner_id", None)
        reviewer = db.get(Account, owner_id).username if owner_id else body.reviewer.strip() or None
        event = dict(timestamp=engine.now(), reviewer=reviewer, authenticated=bool(owner_id),
                     reason=body.reason, action=action, target=target, previous_status=before,
                     previous=previous, revision=doc["revision"],
                     changes=body.model_dump(exclude={"report_id", "revision", "reviewer", "reason"}))
        doc["audit"].append(event)
        doc["approval"] = event if after == "Approved" else None
        row.document = json.dumps(doc)
        return record_review(db, doc, action)


@router.post("/observations")
def add(request: Request, assessment_id: str, body: Manual):
    return mutate(request, assessment_id, body, "Recorded")


@router.patch("/observations/{observation_id}")
def edit(request: Request, assessment_id: str, observation_id: str, body: Decision):
    return mutate(request, assessment_id, body, body.action, observation_id)


@router.patch("/notes")
def notes(request: Request, assessment_id: str, body: Notes):
    return mutate(request, assessment_id, body, "Notes saved")


@router.post("/review")
def review(request: Request, assessment_id: str, body: Change):
    return mutate(request, assessment_id, body, "Reviewed")


@router.post("/approve")
def approve(request: Request, assessment_id: str, body: Approval):
    return mutate(request, assessment_id, body, "Approved")
