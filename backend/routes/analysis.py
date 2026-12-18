"""Authenticated, single-process background analysis for local PropertyLens."""
from uuid import uuid4

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from pydantic import BaseModel, StrictBool
from sqlalchemy import select

from backend.routes.photos import authorize
from backend.services import gemini
from backend.services.library import completed
from backend.services.evidence import Analysis, Photo, transaction
from backend.services.images import analysis_input

router = APIRouter(tags=["analysis"])
path = "/api/assessments/{assessment_id}/analysis"


class Consent(BaseModel, extra="forbid"):
    consent: StrictBool
    evidence_version: str


@router.get("/api/gemini/status")
def configuration():
    try:
        config = gemini.settings()
    except gemini.AnalysisError as exc:
        return {"configured": False, "model": None, "message": str(exc)}
    return {"configured": bool(config.key), "model": config.model,
            "message": "Configured, live access unverified." if config.key else
                       "Gemini API key missing. Configure GEMINI_API_KEY and restart the backend."}


def current(db, assessment_id):
    job = db.get(Analysis, assessment_id)
    if not job:
        job = Analysis(assessment_id=assessment_id, version=uuid4().hex, status="idle")
        db.add(job)
    return job


def progress(job):
    return {"status": job.status, "evidence_version": job.version, "error": job.error}


@router.get(path)
def status(request: Request, assessment_id: str):
    with transaction() as db:
        authorize(db, request, assessment_id)
        # Bind the consent screen to the same labels and immutable images as the job.
        photos = db.scalars(select(Photo).where(Photo.assessment_id == assessment_id))
        manifest = {p.id: [p.evidence_id, p.category, p.description] for p in photos}
        return {**progress(current(db, assessment_id)), "manifest": manifest}


@router.get(path + "/result", response_model=gemini.Report)
def result(request: Request, assessment_id: str):
    with transaction() as db:
        authorize(db, request, assessment_id)
        job = current(db, assessment_id)
        if job.status != "completed":
            raise HTTPException(409, "No current analysis. Review evidence and analysis status.")
        return gemini.Report.model_validate_json(job.result)


def run(assessment_id, version, config, inputs):
    def transition(state, error=None, report=None):
        with transaction() as db:
            job = db.get(Analysis, assessment_id)
            if not job or job.version != version:
                return False
            job.status = state
            job.error = error
            job.result = report
            if state == "completed":
                completed(db, assessment_id)
            return True

    try:
        response = gemini.analyze(config, inputs, transition)
        if transition("validating"):
            report = gemini.validate(response, inputs, assessment_id, version, config.model)
            transition("completed", report=report.model_dump_json())
    except gemini.AnalysisError as exc:
        transition("failed", error=str(exc))
    except Exception:
        # SDK exceptions can contain sensitive payloads. Never relay them.
        transition("failed", error="Analysis failed. Check Gemini configuration and connectivity.")


@router.post(path, status_code=202)
def start(request: Request, assessment_id: str, body: Consent, tasks: BackgroundTasks):
    with transaction() as db:
        authorize(db, request, assessment_id)
        if not body.consent:
            raise HTTPException(403, "Explicit consent for external Gemini processing is required.")
        job = current(db, assessment_id)
        if body.evidence_version != job.version:
            raise HTTPException(409, "Evidence changed. Return to photographs and review again.")
        if job.status not in ("idle", "failed", "outdated"):
            return progress(job)
        photos = list(db.scalars(select(Photo).where(Photo.assessment_id == assessment_id)
                                 .order_by(Photo.evidence_id)))
        if not photos or any(p.status != "processed" for p in photos):
            raise HTTPException(409, "At least one processed photograph is required.")
        if sum(p.size for p in photos) > 14 * 1024**2:
            raise HTTPException(413, "Optimized photos exceed the 14 MiB analysis limit. Use fewer images.")
        try:
            config = gemini.settings()
        except gemini.AnalysisError as exc:
            raise HTTPException(503, str(exc)) from None
        if not config.key:
            raise HTTPException(503, "Gemini API key missing. Configure the backend and restart.")
        inputs = [analysis_input(p) for p in photos]
        job.status, job.error = "queued", None
        tasks.add_task(run, assessment_id, job.version, config, inputs)
        return progress(job)
