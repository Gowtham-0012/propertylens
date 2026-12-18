import json
from unittest.mock import patch

from backend.services import assessment, gemini
from test_analysis import finding, reply
from test_photos import DraftCase, sample


class ReviewTests(DraftCase):
    async def asyncSetUp(self):
        await super().asyncSetUp()
        self.photo = (await self.send(sample())).json()
        self.base = self.url.removesuffix("/photos")
        self.path = self.base + "/report"
        self.info = dict(property_info=dict(address="Synthetic Lane", location_status="Manual (unverified)"))
        self.doc = None

    async def generate(self, changes=None):
        if changes is not None:
            data = finding()
            template = data["observations"][0]
            data["observations"] = [{**template, **change} for change in changes]
            if not changes:
                data["not_visible"].append("Roof covering")
            status = (await self.client.get(self.base + "/analysis", headers=self.auth)).json()
            with patch.dict("os.environ", GEMINI_API_KEY="fixture"), patch.object(
                    gemini, "generate", return_value=reply(json.dumps(data))):
                result = await self.client.post(self.base + "/analysis", headers=self.auth,
                                                json=dict(consent=True, evidence_version=status["evidence_version"]))
                self.assertEqual(result.status_code, 202)
        result = await self.client.post(self.path, headers=self.auth, json=self.info)
        self.assertEqual(result.status_code, 200, result.text)
        self.doc = result.json()
        return self.doc

    async def change(self, suffix, expected=200, **values):
        body = dict(report_id=self.doc["report_id"], revision=self.doc["revision"], reviewer="T1")
        body.update(values)
        method = "PATCH" if suffix == "/notes" or suffix.startswith("/observations/") else "POST"
        result = await self.client.request(method, self.path + suffix, headers=self.auth, json=body)
        self.assertEqual(result.status_code, expected, result.text)
        if expected == 200:
            self.doc = result.json()
        return result

    def manual(self):
        return dict(component="Kitchen sink", condition="Fair", severity="Minor", urgency="Routine",
                    visible_observation="Surface mark", possible_defect="Scratch",
                    evidence_ids=["PHOTO-001"], recommended_next_action="Inspect",
                    onsite_verification_required=True)

    async def test_complete_mapping_and_absence(self):
        self.assertEqual(len(assessment.FIELDS), 42)
        for component in gemini.get_args(gemini.Component):
            self.assertIn(assessment.component(component), assessment.FIELDS)
        doc = await self.generate([])
        stats = doc["statistics"]
        self.assertEqual((stats["not_visible"], stats["unknown"], stats["sufficient"]), (16, 26, 0))
        self.assertEqual(stats["coverage"], 0)
        self.assertEqual(doc["defect_register"], [])

    async def test_conflicts_duplicates_and_review(self):
        good = dict(condition="Good", severity="None observed", urgency="Routine")
        poor = dict(condition="Poor", severity="Major", urgency="Soon")
        doc = await self.generate([good, good, poor])
        self.assertEqual(len(doc["observations"]), 2)
        self.assertEqual(len(doc["observations"][0]["original_ids"]), 2)
        self.assertEqual(doc["fields"][0]["condition"], "Unknown")
        self.assertEqual(doc["statistics"]["conflicts"], 1)
        self.assertEqual(doc["statistics"]["defects"], 1)
        await self.change("/review", 409)
        await self.change("/observations/OBS-001", action="Accepted")
        await self.change("/observations/OBS-003", action="Accepted")
        await self.change("/review", 409)
        await self.change("/observations/OBS-003", action="Rejected", reason="Different surface")
        self.assertEqual(self.doc["statistics"]["defects"], 0)
        self.assertEqual(self.doc["fields"][0]["condition"], "Good")
        await self.change("/review")
        self.assertEqual(self.doc["status"], "Reviewed")

    async def test_preservation_and_notes(self):
        doc = await self.generate([{}])
        self.assertEqual(doc["statistics"]["unknown"], 27)
        original = doc["original_ai"]
        await self.change("/observations/OBS-001", action="Modified", reason="Reviewed photo",
                          values={**self.manual(), "component": "Roof covering"})
        await self.change("/notes", notes="Needs attention")
        saved = (await self.client.get(self.path, headers=self.auth)).json()
        self.assertEqual(saved["original_ai"], original)
        self.assertEqual(saved["audit"][0]["previous"]["values"]["condition"], "Unknown")
        self.assertEqual(saved["audit"][0]["reviewer"], "T1")
        self.assertEqual(saved["inspector_notes"], "Needs attention")
        self.assertNotIn(self.auth["Authorization"].split()[1], json.dumps(saved))
        self.assertEqual(saved["report_id"], (await self.generate())["report_id"])

    async def test_manual_coverage_and_invalid_references(self):
        await self.generate()
        for ids in [[], ["PHOTO-099"], ["PHOTO-001"] * 2]:
            await self.change("/observations", 422, values={**self.manual(), "evidence_ids": ids})
        await self.change("/observations", values=self.manual())
        await self.change("/observations", 409, values=self.manual())
        await self.change("/observations", values={**self.manual(), "condition": "Not applicable",
                          "component": "Exterior stairs", "severity": "Unknown", "urgency": "Unknown",
                          "onsite_verification_required": False, "evidence_ids": []})
        stats = (await self.client.get(self.path + "/statistics", headers=self.auth)).json()
        self.assertEqual(stats["applicable"], 41)
        self.assertEqual(stats["coverage"], round(100 / 41, 1))
        self.assertEqual(sum(stats["distribution"].values()), 42)
        self.assertEqual(stats["verification_required"], 1)
        self.assertEqual(stats["distribution"]["Fair"], 1)

    async def test_approval_and_stale_revision(self):
        await self.generate()
        await self.change("/approve", 409, approve=True)
        await self.change("/review")
        await self.change("/approve", 422, approve=False)
        await self.change("/approve", approve=True)
        self.assertEqual(self.doc["status"], "Approved")
        await self.change("/notes", 409, notes="Old", revision=1)
        await self.change("/notes", notes="New")
        self.assertIsNone(self.doc["approval"])
        self.assertEqual(self.doc["status"], "Under review")

    async def test_outdated_after_mutations(self):
        doc = await self.generate([{}])
        await self.client.patch(self.url + "/" + self.photo["id"], headers=self.auth,
                                json=dict(category="Roof", notes="", description="Changed"))
        self.assertEqual((await self.client.get(self.path, headers=self.auth)).json()["status"], "Outdated")
        await self.change("/review", 409)
        self.info["replace_report_id"] = doc["report_id"]
        new = await self.generate()
        self.assertNotEqual(new["report_id"], doc["report_id"])
        self.assertIsNone(new["original_ai"])
        await self.client.delete(self.url + "/" + self.photo["id"], headers=self.auth)
        self.assertEqual((await self.client.get(self.path, headers=self.auth)).json()["status"], "Outdated")

    async def test_confirmation_and_suspected_register(self):
        await self.generate()
        values = {**self.manual(), "suspected_defect": True, "severity": "Unknown"}
        await self.change("/observations", values=values)
        self.assertEqual(self.doc["defect_register"][0]["designation"], "Suspected")
        values["verified_on_site"] = True
        await self.change("/observations/MAN-001", 422, action="Modified", reason="Visit", values=values)
        values["inspector_notes"] = "Checked surface directly"
        await self.change("/observations/MAN-001", action="Modified", reason="Visit", values=values)
        self.assertEqual(self.doc["defect_register"][0]["designation"], "Inspector confirmed visible sign")

    async def test_address_change_invalidates_approval(self):
        await self.generate()
        await self.change("/review")
        await self.change("/approve", approve=True)
        self.info["property_info"]["address"] = "Different address"
        self.assertEqual((await self.generate())["status"], "Outdated")
        self.assertEqual((await self.client.get(self.path, headers=self.auth)).json()["status"], "Outdated")

    async def test_foreign_token(self):
        await self.generate()
        other = (await self.client.post("/api/assessments")).json()
        self.auth = {"Authorization": "Bearer " + other["token"]}
        self.assertEqual((await self.client.get(self.path, headers=self.auth)).status_code, 403)
        self.assertEqual((await self.client.post(self.path, headers=self.auth, json=self.info)).status_code, 403)
        await self.change("/review", 403)
        await self.change("/notes", 403, notes="Denied")
