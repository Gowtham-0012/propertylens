"""All provider traffic is mocked. Never use real keys or real photographs here."""
import json
import os
from typing import get_args
from unittest.mock import patch

import httpx
from fastapi import BackgroundTasks
from google.genai import errors, types

from backend.services import gemini
from test_photos import DraftCase, sample


def finding():
    return dict(summary="Limited view.", coverage_limitations=["One angle."],
                general_recommendations=["Check on site."],
                not_visible=list(get_args(gemini.Component))[1:],
                observations=[dict(category="Exterior", component="Roof covering", condition="Unknown",
                                   visible_observation="Edge only.", possible_defect="Unclear.",
                                   severity="Unknown", urgency="Unknown", evidence_ids=["PHOTO-001"],
                                   evidence_explanation="Upper edge.", confidence="Low",
                                   onsite_verification_required=True, recommended_next_action="Inspect.",
                                   limitations="Partial view.")])


def reply(data=None, finish="STOP"):
    return types.GenerateContentResponse.model_validate({
        "modelVersion": "gemini-test", "usageMetadata": {"totalTokenCount": 55},
        "candidates": [{"finishReason": finish, "content": {
            "role": "model", "parts": [{"text": json.dumps(finding()) if data is None else data}]}}]})


class AnalysisTests(DraftCase):
    async def asyncSetUp(self):
        await super().asyncSetUp()
        self.enterContext(patch.dict(os.environ, GEMINI_API_KEY="synthetic-test-key",
                                     GEMINI_MODEL=gemini.DEFAULT_MODEL, GEMINI_MAX_RETRIES="1"))
        self.enterContext(patch("socket.socket.connect", side_effect=AssertionError("Network disabled")))
        self.path = self.url.removesuffix("/photos") + "/analysis"
        self.photo = (await self.send(sample(), "private-name.png")).json()
        self.body = dict(consent=True, evidence_version=(await self.status())["evidence_version"])

    async def status(self):
        return (await self.client.get(self.path, headers=self.auth)).json()

    async def start(self):
        return await self.client.post(self.path, headers=self.auth, json=self.body)

    async def result(self):
        return await self.client.get(self.path + "/result", headers=self.auth)

    async def test_sdk_request_and_cached_result(self):
        await self.send(sample(2))
        await self.client.patch(self.url + "/" + self.photo["id"], headers=self.auth,
                                json=dict(category="Roof", description="Roof edge", notes="private-note"))
        self.body["evidence_version"] = (await self.status())["evidence_version"]
        captured = []

        def transport(client, request, **kwargs):
            captured.append(json.loads(request.content))
            return httpx.Response(200, request=request,
                                  json=reply().model_dump(mode="json", by_alias=True, exclude_none=True))

        with patch.object(httpx.Client, "send", transport):
            self.assertEqual((await self.start()).status_code, 202)
            self.assertEqual((await self.status())["status"], "completed", await self.status())
            await self.start()
        self.assertEqual(len(captured), 1)
        payload = captured[0]
        self.assertNotIn("private-", json.dumps(payload))
        self.assertIn("responseJsonSchema", payload["generationConfig"])
        self.assertNotIn("maxItems", json.dumps(payload["generationConfig"]["responseJsonSchema"]))
        self.assertIn("maxItems", json.dumps(gemini.Findings.model_json_schema()))
        parts = payload["contents"][0]["parts"]
        self.assertEqual(len(parts), 4)
        self.assertEqual(json.loads(parts[0]["text"])["description"], "Roof edge")
        for idx in (0, 2):
            self.assertEqual(json.loads(parts[idx]["text"])["evidence_id"], f"PHOTO-00{idx//2+1}")
            self.assertTrue(parts[idx+1]["inlineData"]["data"])
        result = (await self.result()).json()
        self.assertEqual(result["photo_count"], 2)
        self.assertEqual(result["observations"][0]["condition"], "Unknown")
        self.assertEqual(result["total_tokens"], 55)
        self.assertEqual(result["assessment_id"], self.photo["assessment_id"])

    async def test_config_consent_access_and_empty(self):
        status = await self.client.get("/api/gemini/status")
        self.assertNotIn("synthetic-test-key", status.text)
        other = (await self.client.post("/api/assessments")).json()
        headers = {"Authorization": "Bearer " + other["token"]}
        for suffix in ("", "/result"):
            self.assertEqual((await self.client.get(self.path + suffix, headers=headers)).status_code, 403)
        self.assertEqual((await self.client.post(self.path, headers=headers, json=self.body)).status_code, 403)
        self.body["consent"] = False
        self.assertEqual((await self.start()).status_code, 403)
        self.body["consent"] = True
        with patch.dict(os.environ, GEMINI_API_KEY=""):
            self.assertFalse((await self.client.get("/api/gemini/status")).json()["configured"])
            self.assertEqual((await self.start()).status_code, 503)
        await self.client.delete(self.url + "/" + self.photo["id"], headers=self.auth)
        self.body["evidence_version"] = (await self.status())["evidence_version"]
        self.assertEqual((await self.start()).status_code, 409)

    async def test_invalid_output(self):
        responses = [reply(""), reply("{"), reply("{}"), reply(finish="SAFETY"),
                     types.GenerateContentResponse()]
        for field, value in [("evidence_ids", ["PHOTO-999"]), ("condition", "Perfect"),
                             ("confidence", 0.99), ("urgency", "Soon")]:
            data = finding()
            data["observations"][0][field] = value
            responses.append(reply(json.dumps(data)))
        for response in responses:
            with patch.object(gemini, "generate", return_value=response):
                await self.start()
                self.assertEqual((await self.status())["status"], "failed")
                self.assertEqual((await self.result()).status_code, 409)

    async def test_duplicate_and_late_completion(self):
        with patch.object(BackgroundTasks, "add_task") as enqueue:
            await self.start()
            await self.start()
            enqueue.assert_called_once()
            worker, *args = enqueue.call_args.args
        await self.send(sample(2))
        with patch.object(gemini, "generate") as generate:
            worker(*args)
            generate.assert_not_called()
        self.assertEqual((await self.status())["status"], "outdated")
        self.assertEqual((await self.start()).status_code, 409)

    async def test_mutations_discard_result(self):
        photo = self.photo
        for action in ["edit", "replace", "delete"]:
            self.body["evidence_version"] = (await self.status())["evidence_version"]
            response = reply(json.dumps(finding()).replace("PHOTO-001", photo["evidence_id"]))
            with patch.object(gemini, "generate", return_value=response):
                await self.start()
                self.assertEqual((await self.result()).status_code, 200)
            url = self.url + "/" + photo["id"]
            if action == "edit":
                await self.client.patch(url, headers=self.auth,
                                        json=dict(category="Other", description="New", notes=""))
            elif action == "replace":
                photo = (await self.send(sample(3), suffix="?replace=" + photo["id"])).json()
                self.photo = photo
            else:
                await self.client.delete(url, headers=self.auth)
            self.assertEqual((await self.status())["status"], "outdated")
            self.assertEqual((await self.result()).status_code, 409)

    async def test_inflight_edit_and_explicit_reconsent(self):
        version = self.body["evidence_version"]
        with patch.object(BackgroundTasks, "add_task") as enqueue:
            await self.start()
            worker, *args = enqueue.call_args.args
        await self.client.patch(self.url + "/" + self.photo["id"], headers=self.auth,
                                json=dict(category="Roof", description="Changed", notes="private"))
        with patch.object(gemini, "analyze", return_value=reply()):
            worker(*args)
        status = await self.status()
        self.assertEqual(status["manifest"][self.photo["id"]], ["PHOTO-001", "Roof", "Changed"])
        self.assertNotEqual(status["evidence_version"], version)
        self.assertEqual(status["status"], "outdated")
        self.assertEqual((await self.result()).status_code, 409)
        self.assertEqual((await self.start()).status_code, 409)

    async def test_provider_failures(self):
        for error, attempts in [(errors.APIError(code, {"error": {"message": "private"}}), 1)
                                for code in [400, 401, 403, 404, 429]] + [(errors.APIError(500, {}), 2), (errors.APIError(503, {}), 2),
                                    (httpx.ReadTimeout("private"), 2), (httpx.ConnectError("private"), 2)]:
            with patch.object(gemini, "generate", side_effect=error) as generate, patch.object(gemini.time, "sleep"):
                await self.start()
                status = await self.status()
                self.assertEqual(status["status"], "failed")
                self.assertNotIn("private", status["error"])
                self.assertEqual(generate.call_count, attempts)
