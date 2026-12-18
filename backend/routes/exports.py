"""Read authorized evidence in one transaction. Render after releasing the DB."""
import json
import os
from threading import BoundedSemaphore
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, Response
from sqlalchemy import func, select

from backend.routes.auth import COOKIE
from backend.routes.library import owned
from backend.routes.photos import authorize
from backend.services import assessment, report
from backend.services.evidence import Analysis, Photo, Retained, Review, Saved, Version, root, transaction
from backend.services.pdf import make_pdf

router = APIRouter(tags=["report exports"])
Format = Literal["pdf", "json", "preview"]
slots = BoundedSemaphore(2)


def checked(data):
    if len(data) > report.MAX_DOCUMENT:
        raise HTTPException(413, "Report exceeds the export size limit.")
    return json.loads(data)


def archived_document(db, key, number):
    size = db.scalar(select(func.length(Version.document)).where(
        Version.assessment_id == key, Version.number == number))
    if not size:
        raise HTTPException(404, "Report version unavailable.")
    if size > report.MAX_DOCUMENT:
        raise HTTPException(413, "Version exceeds the export size limit.")
    return checked(db.get(Version, (key, number)).document)


def select_document(db, request, key, number):
    if number is not None:
        owned(db, request, key)
        history = archived_document(db, key, number)
        doc = history.get("report")
        if not doc:
            raise HTTPException(409, "This evidence snapshot has no assessment report.")
        return doc, number, history

    authorize(db, request, key)
    review = db.get(Review, key)
    if not review:
        raise HTTPException(409, "Open Review assessment to generate a report first.")
    raw = checked(review.document)
    saved = db.get(Saved, key)
    job = db.get(Analysis, key)
    outdated = (raw["status"] == "Outdated" or not job or raw["evidence_version"] != job.version
                or bool(raw["original_ai"]) != (job.status == "completed"))
    context = {}
    if saved:
        # Library sequence numbers also include non-report snapshots. Find the
        # version matching this working revision, even after a photo replacement.
        for index in range(saved.number, 0, -1):
            context = archived_document(db, key, index)
            match = context.get("report")
            if (match and match["report_id"] == raw["report_id"] and match["revision"] == raw["revision"]):
                doc, number = match, index
                break
        else:
            raise HTTPException(409, "Matching saved report version unavailable.")
    else:
        doc, number = assessment.render(raw), raw["revision"]
    if outdated:
        doc = {**doc, "status": "Outdated", "approval": None}
    return doc, number, context


def snapshot(request, key, number, output):
    with transaction() as db:
        source, sequence, context = select_document(db, request, key, number)
        secrets = [os.getenv(name) for name in ("GEMINI_API_KEY", "GOOGLE_MAPS_SERVER_API_KEY",
                                               "VITE_GOOGLE_MAPS_BROWSER_API_KEY", "VITE_ARCGIS_API_KEY")]
        secrets.extend([request.cookies.get(COOKIE), request.headers.get("authorization", "").removeprefix("Bearer "),
                        str(root), root.as_posix()])
        doc, tag = report.prepare(source, key, sequence, number is not None, context, secrets)
        images = {}
        total = 0
        ids = [p["id"] for p in doc["photos"]]
        current_photos = {photo.id: photo for photo in db.scalars(select(Photo).where(
            Photo.assessment_id == key, Photo.id.in_(ids)))}
        for p in doc["photos"]:
            photo = current_photos.get(p["id"])
            if photo and (photo.assessment_id != key or photo.evidence_id != p["evidence_id"]):
                raise HTTPException(409, "Evidence mismatch.")
            if not photo:
                photo = db.get(Retained, (key, p["id"]))
            if not photo:
                raise HTTPException(409, "Original evidence is unavailable. Review the current photographs.")
            if output == "pdf":
                total += len(photo.image)
                if total > report.MAX_IMAGES:
                    raise HTTPException(413, "Evidence exceeds the PDF size limit.")
                images[p["evidence_id"]] = photo.image
        return doc, tag, images


def download(request, key, number, output, expected):
    if not slots.acquire(blocking=False):
        raise HTTPException(429, "Exports are busy. Retry shortly.")
    try:
        doc, tag, images = snapshot(request, key, number, output)
        if expected and tag != expected:
            raise HTTPException(409, "The report changed. Refresh the preview before downloading.")
        if output == "preview":
            return {k: doc[k] for k in ("report_id", "report_version", "status", "assessment_date",
                    "property_info", "summary", "statistics", "historical", "approval")} | {
                        "snapshot": tag, "photo_count": len(doc["photos"])}
        filename = f"PropertyLens_{doc['report_id']}_v{doc['report_version']}.{output}"
        payload = make_pdf(doc, images) if output == "pdf" else report.as_json(doc)
        return Response(payload, media_type="application/pdf" if output == "pdf" else "application/json; charset=utf-8",
                        headers={"Content-Disposition": f'attachment; filename="{filename}"'})
    except HTTPException:
        raise
    except Exception:
        # Sensitive input must not appear in the exception log.
        raise HTTPException(422, "Unable to render this report. Check its size and evidence.") from None
    finally:
        slots.release()


@router.get("/api/assessments/{key}/report/export/{output}")
def current(request: Request, key: str, output: Format, expected: str | None = None):
    return download(request, key, None, output, expected)


@router.get("/api/library/{key}/versions/{number}/export/{output}")
def historical(request: Request, key: str, number: int, output: Format, expected: str | None = None):
    return download(request, key, number, output, expected)
