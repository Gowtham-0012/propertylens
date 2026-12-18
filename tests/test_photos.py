import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

import httpx
from PIL import Image
from sqlalchemy import create_engine, event

from backend.main import app
from backend.services import evidence
from backend.services.images import LIMIT, analysis_input


def sample(color=1, kind="PNG", size=(64, 48)):
    output = BytesIO()
    image = Image.new("RGB", size, (color, 45, 90))
    exif = Image.Exif()
    exif[274] = 6
    exif[315] = "private"
    exif[34853] = {1: "N"}
    image.save(output, kind, exif=exif)
    return output.getvalue()


class DraftCase(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        root = Path(folder.name)
        engine = create_engine(f"sqlite:///{root.as_posix()}/test.db")
        event.listen(engine, "connect", evidence.configure)
        self.addCleanup(engine.dispose)
        self.enterContext(patch.multiple(evidence, engine=engine, root=root))
        evidence.initialize()
        self.client = await self.enterAsyncContext(httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"))
        draft = (await self.client.post("/api/assessments")).json()
        self.url = "/api/assessments/" + draft["id"] + "/photos"
        self.auth = {"Authorization": "Bearer " + draft["token"], "X-Photo-Consent": "yes"}

    async def send(self, data, name="test.png", suffix=""):
        return await self.client.post(self.url + suffix, headers=self.auth, files={"file": (name, data)})


class EvidenceTests(DraftCase):
    async def test_processing(self):
        self.enterContext(patch.dict("os.environ", PHOTO_MAX_DIMENSION="2048"))
        for kind, name in [("PNG", "test.png"), ("JPEG", "test.jpeg"), ("WEBP", "test.webp")]:
            data = sample(kind=kind, size=(3200, 1600))
            response = await self.send(data, name)
            self.assertEqual(response.status_code, 201, response.text)
            photo = response.json()
            url = self.url + "/" + photo["id"]
            full = await self.client.get(url, headers=self.auth)
            thumb = await self.client.get(url + "?thumbnail=true", headers=self.auth)
            self.assertIn("no-store", full.headers["cache-control"])
            self.assertEqual(len(full.content), photo["size"])
            print(kind, len(data), len(full.content), len(thumb.content))
            for result, expected in [(full, (1024, 2048)), (thumb, (200, 400))]:
                image = Image.open(BytesIO(result.content))
                self.assertEqual(image.size, expected)
                self.assertFalse(image.getexif())
            if kind == "JPEG":
                self.assertLess(photo["size"], len(data))

    async def test_consent_and_configuration(self):
        denied = await self.client.post(self.url, headers={"Authorization": self.auth["Authorization"]},
                                        files={"file": ("valid.png", sample())})
        self.assertEqual(denied.status_code, 403)
        with patch.dict("os.environ", PHOTO_MAX_DIMENSION="512"):
            response = await self.send(sample(size=(1200, 600)))
            self.assertEqual(response.json()["height"], 512)

    async def test_rejection(self):
        for body, name, status in [(b"fake", "bad.png", 422), (sample()[:-20], "cut.png", 422),
                                   (sample(), "x.exe", 415), (sample(), "x.jpg", 422),
                                   (sample(size=(12001, 1)), "wide.png", 413),
                                   (bytes(LIMIT + 1), "big.png", 413)]:
            result = await self.send(body, name)
            self.assertEqual(result.status_code, status, name)
        self.assertEqual((await self.client.get(self.url, headers=self.auth)).json(), [])

    async def test_annotations_delete_and_access(self):
        photo = (await self.send(sample(), "../../test.png")).json()
        self.assertEqual(photo["name"], "test.png")
        url = self.url + "/" + photo["id"]
        details = dict(category="Roof", description="Tiles", notes="South")
        other = (await self.client.post("/api/assessments")).json()
        foreign = {"Authorization": "Bearer " + other["token"]}
        for method in ("GET", "DELETE", "PATCH"):
            result = await self.client.request(method, url, headers=foreign, json=details)
            self.assertEqual(result.status_code, 403)
        self.assertEqual((await self.client.get(url)).status_code, 403)
        self.assertEqual((await self.client.post(self.url, headers=foreign)).status_code, 403)
        other_url = "/api/assessments/" + other["id"] + "/photos/" + photo["id"]
        self.assertEqual((await self.client.get(other_url, headers=foreign)).status_code, 404)
        result = await self.client.patch(url, headers=self.auth, json=details)
        self.assertEqual(result.json()["notes"], "South")
        with evidence.transaction() as db:
            payload = analysis_input(db.get(evidence.Photo, photo["id"]))
            self.assertEqual(payload["category"], "Roof")
            self.assertNotIn("notes", payload)
        self.assertEqual((await self.client.delete(url, headers=self.auth)).status_code, 204)
        self.assertEqual((await self.client.get(url, headers=self.auth)).status_code, 404)

    async def test_limit_duplicate_atomic_replace_and_expiry(self):
        for i in range(10):
            photo = (await self.send(sample(i))).json()
            self.assertEqual(photo["evidence_id"], f"PHOTO-{i+1:03d}")
        self.assertEqual((await self.send(sample(11))).status_code, 409)
        suffix = "?replace=" + photo["id"]
        self.assertEqual((await self.send(sample(0), suffix=suffix)).status_code, 409)
        url = self.url + "/" + photo["id"]
        self.assertEqual((await self.client.get(url, headers=self.auth)).status_code, 200)
        new = (await self.send(sample(11), suffix=suffix)).json()
        self.assertEqual(new["evidence_id"], "PHOTO-011")
        self.assertEqual((await self.client.get(url, headers=self.auth)).status_code, 404)
        with evidence.transaction() as db:
            db.get(evidence.Draft, photo["assessment_id"]).touched = 0
        self.assertEqual((await self.client.get(self.url, headers=self.auth)).status_code, 403)
        evidence.cleanup()
        with evidence.transaction() as db:
            self.assertIsNone(db.get(evidence.Photo, new["id"]))
