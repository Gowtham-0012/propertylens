"""Project validated photo observations onto a conservative, versioned checklist."""
from collections import Counter
from datetime import UTC, datetime
from typing import Literal, get_args
from uuid import uuid4

from pydantic import Field, model_validator

from backend.services.gemini import Condition, Observation, Strict, Text

GROUPS = {
    "Roof and drainage": ["Roof covering", "Visible roof damage", "Gutters", "Downpipes"],
    "Exterior": ["Exterior walls", "Exterior paint", "Visible foundation areas", "Exterior doors",
                 "Windows", "Exterior stairs"],
    "Interior": ["Interior walls", "Ceiling", "Flooring", "Interior doors", "Interior paint",
                 "Visible stairs and railings"],
    "Kitchen": ["Kitchen cabinets", "Kitchen countertops", "Kitchen sink",
                "Visible kitchen fixtures", "Kitchen surface condition"],
    "Bathroom": ["Bathroom tiles", "Bathroom sink", "Toilet", "Shower or bathtub",
                 "Visible moisture indicators", "Bathroom fixtures"],
    "Electrical": ["Visible electrical panel", "Visible wiring", "Switches and sockets",
                   "Visible electrical components"],
    "Plumbing": ["Visible pipes", "Visible leakage indicators", "Plumbing fixtures", "Visible plumbing"],
    "Additional defects": ["Visible cracks", "Water stains", "Corrosion", "Peeling paint",
                           "Other visible deterioration"],
    "Unspecified location": ["Doors", "Paint and finishes"],
}
FIELDS = {name: group for group, names in GROUPS.items() for name in names}
RATINGS = {
    "Excellent": "Visible finish appears intact with negligible wear.",
    "Good": "Minor wear with no material visible deterioration in the view.",
    "Fair": "Visible wear or localized deterioration warrants attention.",
    "Poor": "Substantial visible deterioration warrants specialist assessment.",
    "Critical — suspected": "Potentially serious visible sign requiring prompt professional review.",
    "Unknown": "Evidence is inadequate, ambiguous or conflicting.",
    "Not visible": "The evidence does not show this component.",
    "Not applicable": "The component is explicitly assessed as outside scope.",
}
UNRATED = {"Unknown", "Not visible", "Not applicable"}
Severity = Observation.model_fields["severity"].annotation
Urgency = Observation.model_fields["urgency"].annotation


def validate_coordinates(value, manual):
    if value:
        lat, lon = map(float, value.split(","))
        if not manual or not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError("Only independent manual coordinates are accepted.")


class Property(Strict):
    property_name: str = Field(default="", max_length=150, exclude_if=lambda value: not value)
    coordinates: str = Field(default="", max_length=50, exclude_if=lambda value: not value)
    address: str = Field(max_length=400)
    location_status: Literal["Manual (unverified)", "Google Maps marker confirmed", "Adjusted marker confirmed", "ArcGIS marker confirmed", "ArcGIS adjusted marker confirmed"]

    @model_validator(mode="after")
    def address_scope(self):
        validate_coordinates(self.coordinates, self.location_status.startswith("Manual"))
        if not self.location_status.startswith("ArcGIS") and self.location_status.startswith("Manual") != bool(self.address.strip()):
            raise ValueError("Provide only a manually entered address for local storage.")
        return self


class Values(Strict):
    component: str
    condition: Condition
    severity: Severity
    urgency: Urgency
    visible_observation: Text
    possible_defect: str = Field(max_length=2000)
    evidence_ids: list[str] = Field(max_length=10)
    recommended_next_action: str = Field(max_length=2000)
    onsite_verification_required: bool
    suspected_defect: bool = False
    verified_on_site: bool = False
    inspector_notes: str = Field(default="", max_length=2000)

    @model_validator(mode="after")
    def valid(self):
        if self.component not in FIELDS or len(set(self.evidence_ids)) != len(self.evidence_ids):
            raise ValueError("Invalid field or duplicate evidence.")
        if self.suspected_defect and (not self.evidence_ids or self.condition in ("Not visible", "Not applicable")):
            raise ValueError("Select evidence for a suspected issue in a visible component.")
        if self.verified_on_site and (not self.inspector_notes.strip() or self.condition in UNRATED or
                                      self.condition.startswith("Critical")):
            raise ValueError("Confirmation requires a rated, non-critical observation and on-site notes.")
        if self.condition not in UNRATED and not self.evidence_ids:
            raise ValueError("A visual rating needs photographic evidence.")
        if self.condition in UNRATED and (self.severity != "Unknown" or self.urgency != "Unknown"):
            raise ValueError("Unrated fields need Unknown severity and urgency.")
        if self.condition.startswith("Critical") or self.severity == "Potentially serious":
            if not self.onsite_verification_required or self.urgency != "Prompt professional review":
                raise ValueError("A serious concern needs prompt on-site professional review.")
        return self


def now():
    return datetime.now(UTC).isoformat()


def component(name, category=None):
    if name == "Other visible defects":
        return "Other visible deterioration"
    if name == "Doors" and category in ("Exterior", "Interior"):
        return category + " doors"
    return name


def check_refs(values, photos):
    if set(values["evidence_ids"]) - {p["evidence_id"] for p in photos}:
        raise ValueError("Unknown evidence reference.")


def entry(key, values, source, originals=None):
    return dict(id=key, source=source, original_ids=originals or [], values=values,
                review_status="Pending" if source == "AI" else "Recorded")


def build(key, version, property_info, photos, result=None):
    rows = []
    seen = {}
    if result:
        if (result.assessment_id != key or result.evidence_version != version or
                result.photo_count != len(photos)):
            raise ValueError("Analysis does not match current photos.")
        for obs in result.observations:
            raw = obs.model_dump(exclude={"observation_id"})
            raw["evidence_ids"] = sorted(raw["evidence_ids"])
            fingerprint = tuple((k, str(v).strip().casefold()) for k, v in raw.items())
            if fingerprint in seen:
                seen[fingerprint]["original_ids"].append(obs.observation_id)
                continue
            data = {k: v for k, v in raw.items() if k in Values.model_fields}
            data["component"] = component(obs.component, obs.category)
            values = Values.model_validate(data).model_dump()
            check_refs(values, photos)
            row = entry(obs.observation_id, values, "AI", [obs.observation_id])
            seen[fingerprint] = row
            rows.append(row)
    return dict(schema_version="2.0", report_id=uuid4().hex, assessment_id=key,
                evidence_version=version, assessment_date=now(), revision=1,
                property_info=property_info, photos=photos, observations=rows,
                original_ai=result.model_dump(mode="json") if result else None,
                status="AI-generated draft" if result else "Under review",
                inspector_notes="", audit=[], approval=None,
                limitations=(result.coverage_limitations if result else []) + [
                    "Only supplied views are assessed. Hidden conditions and causes are unverified.",
                    "Confidence is uncalibrated. Approval is not a licensed inspection or safety certification."])


def render(doc):
    ai = doc["original_ai"] or {}
    originals = {o["observation_id"]: o for o in ai.get("observations", [])}
    unseen = {component(c) for c in ai.get("not_visible", [])}
    fields, defects, verify, recommendations = [], [], [], []
    active = [r for r in doc["observations"] if r["review_status"] != "Rejected"]
    for name, group in FIELDS.items():
        rows = [r for r in active if r["values"]["component"] == name]
        ratings = {r["values"]["condition"] for r in rows}
        conflict = len(ratings) > 1
        rating = next(iter(ratings)) if len(ratings) == 1 else (
            "Not visible" if not rows and name in unseen else "Unknown")
        fields.append(dict(category=group, component=name, condition=rating, conflict=conflict,
                           observation_ids=[r["id"] for r in rows]))
        for row in rows:
            v = row["values"]
            if v["onsite_verification_required"] or conflict:
                verify.append(row["id"])
            if v["recommended_next_action"]:
                recommendations.append(dict(id=row["id"], text=v["recommended_next_action"]))
            if v["suspected_defect"] or v["severity"] not in ("None observed", "Unknown") or v["condition"] in ("Poor", "Critical — suspected"):
                defects.append(dict(**row, defect_id="DEF-" + row["id"], category=group,
                                    confidence=originals.get(row["id"], {}).get("confidence"),
                                    verification_required=row["id"] in verify,
                                    designation="Inspector confirmed visible sign" if v["verified_on_site"]
                                    else "Suspected" if row["source"] == "AI" or v["suspected_defect"] or
                                    v["condition"].startswith("Critical") else "Human-reported"))
    counts = Counter(f["condition"] for f in fields)
    applicable = len(fields) - counts["Not applicable"]
    sufficient = sum(counts[r] for r in RATINGS if r not in UNRATED)
    stats = dict(total=len(fields), applicable=applicable, sufficient=sufficient,
                 unknown=counts["Unknown"], not_visible=counts["Not visible"],
                 not_applicable=counts["Not applicable"], defects=len(defects),
                 verification_required=len(verify), conflicts=sum(f["conflict"] for f in fields),
                 coverage=round(100 * sufficient / applicable, 1) if applicable else None,
                 distribution={r: counts[r] for r in RATINGS})
    summary = (f"{sufficient} of {applicable} applicable fields have a visual rating. "
               f"{len(defects)} potential issues recorded. {len(verify)} observations need verification.")
    if defects:
        summary += " Flagged components include " + ", ".join(dict.fromkeys(
            d["values"]["component"] for d in defects)) + "."
    return dict(**doc, summary=summary, statistics=stats, fields=fields, defect_register=defects,
                verification_ids=verify, recommendations=recommendations, ratings=RATINGS,
                severities=get_args(Severity), urgencies=get_args(Urgency))
