"""Snapshot within the caller's write transaction. Never persist credentials."""
import json
import time

from sqlalchemy import select

from backend.services.assessment import render
from backend.services.evidence import Analysis, Photo, Retained, Review, Saved, Version


def photos(db, key):
    return [p.metadata_dict() for p in db.scalars(
        select(Photo).where(Photo.assessment_id == key).order_by(Photo.uploaded_at))]


def snapshot(db, saved, reason, report=None):
    key = saved.assessment_id
    saved.modified = time.time()
    saved.number += 1
    job = db.get(Analysis, key)
    content = dict(address=saved.address, location=json.loads(saved.location),
                   photos=photos(db, key), status=saved.state, report=report,
                   analysis=json.loads(job.result) if job and job.result and not report else None)
    db.add(Version(assessment_id=key, number=saved.number, created=saved.modified,
                   reason=reason, document=json.dumps(content)))


def record_review(db, doc, reason):
    result = render(doc)
    saved = db.get(Saved, doc["assessment_id"])
    if saved:
        saved.report_id = doc["report_id"]
        saved.state = doc["status"]
        saved.coverage = result["statistics"]["coverage"]
        saved.defects = result["statistics"]["defects"]
        snapshot(db, saved, reason, result)
    return result


def mark_stale(db, saved):
    review = db.get(Review, saved.assessment_id)
    job = db.get(Analysis, saved.assessment_id)
    if review:
        old = json.loads(review.document)
        old["status"] = "Outdated"
        old["approval"] = None
        review.document = json.dumps(old)
    if review or (job and job.status == "completed"):
        saved.state = "Outdated"
        saved.coverage = saved.defects = None
    saved.modified = time.time()


def before_photo_change(db, key, removed=None):
    saved = db.get(Saved, key)
    if not saved:
        return
    # Old versions reference immutable photo UUIDs. Keep only one extra copy
    # when a photo leaves the live collection, never one BLOB per review.
    if removed:
        snapshot(db, saved, "Before evidence removal or replacement")
        db.add(Retained(assessment_id=key, photo_id=removed.id, image=removed.image,
                        thumbnail=removed.thumbnail))
    mark_stale(db, saved)


def completed(db, key):
    saved = db.get(Saved, key)
    if saved:
        mark_stale(db, saved)
        if not db.get(Review, key):
            saved.state = "AI-generated draft"
        snapshot(db, saved, "Analysis completed")
