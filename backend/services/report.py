"""Build portable schema 2.0 documents without exposing ORM or session objects."""
import hashlib
import json
import re
from datetime import UTC, datetime

from backend.services.assessment import FIELDS

MAX_DOCUMENT = 4 * 1024**2
MAX_IMAGES = 64 * 1024**2
PUBLIC = """schema_version report_id assessment_id assessment_date revision evidence_version
property_info original_ai inspector_notes status approval limitations audit observations
summary statistics fields defect_register verification_ids recommendations ratings
severities urgencies photos""".split()
PHOTO = "id evidence_id category description notes width height mime size status uploaded_at".split()
PRIVATE = {"password", "password_hash", "token", "session", "cookie", "authorization", "access_token",
           "api_key", "secret_hash", "owner_id", "path", "storage_path", "salt", "thumbnail", "image"}


def clean(value, secrets):
    if isinstance(value, dict):
        return {k: clean(v, secrets) for k, v in value.items() if k.lower() not in PRIVATE}
    if isinstance(value, (list, tuple)):
        return [clean(v, secrets) for v in value]
    if isinstance(value, str):
        for secret in secrets:
            if secret and len(secret) >= 8:
                value = value.replace(secret, "[redacted]")
        return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]", "", value)
    return value


def prepare(source, key, number, historical, context, secrets):
    doc = {k: source[k] for k in PUBLIC}
    if (doc["schema_version"] != "2.0" or doc["assessment_id"] != key
            or not re.fullmatch("[a-f0-9]{32}", doc["report_id"])
            or doc["status"] not in ("AI-generated draft", "Under review", "Reviewed", "Approved", "Outdated")
            or (doc["status"] == "Approved" and not (doc["approval"] or {}).get("timestamp"))):
        raise ValueError("Invalid report")
    if len(doc["fields"]) != len(FIELDS) or {f["component"] for f in doc["fields"]} != set(FIELDS):
        raise ValueError("Incomplete checklist")
    doc["photos"] = [{k: p[k] for k in PHOTO} for p in source["photos"]]
    refs = {p["evidence_id"] for p in doc["photos"]}
    if not 1 <= len(refs) == len(doc["photos"]) <= 10:
        raise ValueError("Invalid photo count")
    for row in doc["observations"] + doc["defect_register"]:
        if set(row["values"]["evidence_ids"]) - refs:
            raise ValueError("Missing evidence")
    for obs in (doc["original_ai"] or {}).get("observations", []):
        if set(obs["evidence_ids"]) - refs:
            raise ValueError("Missing AI evidence")
    location = context.get("location") or {}
    doc["property_info"] = {**doc["property_info"],
                            **{k: location[k] for k in ("city", "state", "postalCode", "country") if location.get(k)}}
    if not doc["property_info"]["address"]:
        doc["property_info"]["address"] = location.get("report_address") or context.get("address", "")
    doc.update(report_version=number, historical=historical)
    doc = clean(doc, secrets)
    fingerprint = hashlib.sha256(json.dumps(doc, sort_keys=True).encode()).hexdigest()
    doc["exported_at"] = datetime.now(UTC).isoformat()
    return doc, fingerprint


def as_json(doc):
    return (json.dumps(doc, ensure_ascii=False, allow_nan=False, indent=2) + "\n").encode("utf-8")
