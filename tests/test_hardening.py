import asyncio
import json
import sqlite3
import time
from unittest.mock import patch
from uuid import uuid4

from backend.services import evidence as ev, gemini
from test_photos import DraftCase, sample
from test_analysis import finding, reply


class Hardening(DraftCase):
    async def test_restore(self):
        result = await self.send(sample())
        key = result.json()["id"]
        with ev.transaction() as db:
            original = db.get(ev.Photo, key).image
        ev.engine.dispose()
        # All paths belong to the fixture TemporaryDirectory.
        for source, target in [("test.db", "backup.db"), ("backup.db", "restored.db")]:
            src = sqlite3.connect(ev.root / source)
            dst = sqlite3.connect(ev.root / target)
            try:
                src.backup(dst)
                self.assertEqual(dst.execute("PRAGMA integrity_check").fetchone(), ("ok",))
                self.assertFalse(dst.execute("PRAGMA foreign_key_check").fetchall())
                self.assertEqual(dst.execute("SELECT image FROM photos WHERE id=?", (key,)).fetchone()[0], original)
                self.assertEqual(dst.execute("PRAGMA user_version").fetchone()[0], 2)
            finally:
                src.close()
                dst.close()

    async def test_secure_cookie_rotation_and_cleanup(self):
        credentials = dict(username="rotation", password="synthetic password")
        with patch.dict("os.environ", PROPERTYLENS_ORIGIN="https://example.invalid"):
            res = await self.client.post("/api/auth/register", json=credentials)
            self.assertIn("secure",res.headers["set-cookie"].lower())
        self.client.cookies.clear()
        await self.client.post("/api/auth/login",json=credentials)
        previous = self.client.cookies.get("pl_session")
        await self.client.post("/api/auth/login",json=credentials)
        self.assertNotEqual(previous, self.client.cookies.get("pl_session"))
        with ev.transaction() as db:
            from backend.routes.auth import digest
            self.assertIsNone(db.get(ev.Login,digest(previous)))
            db.get(ev.Login,digest(self.client.cookies.get("pl_session"))).expires=0
        ev.cleanup()
        self.assertEqual((await self.client.get("/api/library")).status_code,401)

    async def test_private_headers_limits_and_untrusted_text(self):
        res = await self.client.get(self.url,headers=self.auth)
        self.assertIn("no-store",res.headers["cache-control"])
        self.assertEqual(res.headers["x-content-type-options"],"nosniff")
        self.assertNotIn("access-control-allow-origin",res.headers)
        res = await self.client.post("/api/auth/login",json={"username":"a"*70000})
        self.assertEqual(res.status_code,413)
        res = await self.client.post("/api/auth/login",json={"password":"private-test"})
        self.assertNotIn("private-test",res.text)
        self.assertEqual((await self.send(b"not an image","bad.png")).status_code,422)

    async def test_concurrent_saves(self):
        await self.client.post("/api/auth/register",json=dict(username="writer",password="temporary password"))
        key = (await self.client.post("/api/library",json=dict(client_id=str(uuid4())))).json()["id"]
        responses = await asyncio.gather(*(self.client.patch("/api/library/"+key,
            json=dict(address=addr,step=1,location={},revision=1)) for addr in ["O'Brien <sample>", "Second address"]))
        self.assertEqual(sorted(r.status_code for r in responses), [200,409])
        res = await self.client.get("/api/library",params={"q":"O'Brien %_"})
        self.assertEqual(res.json()["count"],0)

    async def test_interrupted_analysis(self):
        key = self.url.split("/")[3]
        with ev.transaction() as db:
            db.add(ev.Analysis(assessment_id=key,version="test",status="analyzing"))
        ev.initialize()
        self.assertEqual((await self.client.get("/api/assessments/"+key+"/analysis",headers=self.auth)).json()["status"],"failed")

    def test_unsupported_claim(self):
        data = finding()
        data["summary"]="This property is structurally safe."
        with self.assertRaises(gemini.AnalysisError):
            gemini.validate(reply(json.dumps(data)),[{"evidence_id":"PHOTO-001"}],"test","test","test")
