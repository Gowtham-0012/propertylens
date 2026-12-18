import time
from unittest.mock import patch
from uuid import uuid4

from sqlalchemy import func, select, text

from backend.routes.auth import attempts
from backend.services import evidence as ev, gemini
from test_analysis import reply
from test_photos import DraftCase, sample


class LibraryTests(DraftCase):
    async def asyncSetUp(self):
        await super().asyncSetUp()
        attempts.clear()
        self.guest = self.url
        self.credentials = {"username": "inspector", "password": "synthetic-only-password"}
        result = await self.client.post("/api/auth/register", json=self.credentials)
        self.assertEqual(result.status_code, 201, result.text)
        self.client_id = str(uuid4())
        row = await self.new(self.client_id)
        self.key = row["id"]
        self.path = "/api/library/" + self.key
        self.base = "/api/assessments/" + self.key
        self.url = self.base + "/photos"
        self.report = self.base + "/report"
        self.info = {"property_info": {"address": "North Street", "location_status": "Manual (unverified)"}}
        self.workspace = dict(address="North Street", step=2, revision=1, location={"manual": True})
        self.assertEqual((await self.client.patch(self.path, json=self.workspace)).status_code, 200)

    async def new(self, key):
        response = await self.client.post("/api/library", json=dict(client_id=key))
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    async def prepare(self):
        photo = await self.send(sample())
        self.assertEqual(photo.status_code, 201, photo.text)
        self.photo = photo.json()
        state = (await self.client.get(self.base + "/analysis")).json()
        with patch.dict("os.environ", GEMINI_API_KEY="test-only"), patch.object(gemini, "generate", return_value=reply()):
            response = await self.client.post(self.base + "/analysis", json=dict(
                consent=True, evidence_version=state["evidence_version"]))
        self.assertEqual(response.status_code, 202)
        result = await self.client.post(self.report, json=self.info)
        self.assertEqual(result.status_code, 200, result.text)
        self.doc = result.json()

    async def decide(self, suffix, **kw):
        body = dict(report_id=self.doc["report_id"], revision=self.doc["revision"], reviewer="Impersonator")
        method = "POST" if suffix in ["/review", "/approve"] else "PATCH"
        result = await self.client.request(method, self.report + suffix, json={**body, **kw})
        self.assertEqual(result.status_code, 200, result.text)
        self.doc = result.json()

    async def test_account_session_security(self):
        with ev.transaction() as db:
            account = db.scalar(select(ev.Account))
            login = db.scalar(select(ev.Login))
            self.assertNotEqual(account.password_hash, self.credentials["password"])
            self.assertNotEqual(login.id, self.client.cookies.get("pl_session"))
            login.expires = 0
        self.assertEqual((await self.client.get(self.path)).status_code, 401)
        bad = {**self.credentials, "password": "incorrect-secret"}
        self.assertEqual((await self.client.post("/api/auth/login", json=bad)).status_code, 401)
        login = await self.client.post("/api/auth/login", json=self.credentials)
        self.assertIn("httponly", login.headers["set-cookie"].lower())
        self.assertEqual((await self.client.get("/api/auth/me")).json()["username"], "inspector")
        self.assertEqual((await self.client.post("/api/auth/logout", headers={"origin":"https://other.invalid"})).status_code,403)
        await self.client.post("/api/auth/logout")
        self.assertEqual((await self.client.get("/api/library")).status_code, 401)
        for _ in range(8):
            response = await self.client.post("/api/auth/login", json=bad)
        self.assertEqual(response.status_code, 429)

    async def test_no_credential_echo_and_location_validation(self):
        rejected = await self.client.post("/api/auth/register", json={"username":"abc", "password":"short-test"})
        self.assertEqual(rejected.status_code, 422)
        self.assertNotIn("short-test", rejected.text)
        bad = {**self.workspace, "location": {"manual": False}, "revision": 2}
        self.assertEqual((await self.client.patch(self.path, json=bad)).status_code, 422)
        self.assertEqual((await self.client.get(self.path)).json()["revision"], 2)
        good = {**bad, "location": {"manual": False, "confirmed": True, "place_id":"synthetic"}}
        self.assertEqual((await self.client.patch(self.path, json=good)).status_code, 200)
        self.assertEqual((await self.client.get(self.path)).json()["location"]["place_id"], "synthetic")

    async def test_local_proxy_and_foreign_origin(self):
        for origin, expected in [("http://127.0.0.1:5181",422), ("http://localhost:5181",422),
                                 ("https://other.invalid",403), ("http://localhost:9001",403)]:
            response = await self.client.post("/api/auth/login", json={},
                                              headers={"host":"127.0.0.1:8011","origin":origin})
            self.assertEqual(response.status_code, expected)

    async def test_owner_isolation(self):
        await self.prepare()
        await self.client.post("/api/auth/register", json={**self.credentials, "username":"second"})
        self.assertEqual((await self.client.get("/api/library")).json()["count"], 0)
        for path in [self.path, self.path + "/versions", self.path + "/versions/1",
                     self.path + "/versions/1/photos/" + self.photo["id"], self.report,
                     self.url, self.url + "/" + self.photo["id"], self.base + "/analysis/result"]:
            response = await self.client.get(path, headers=self.auth)
            self.assertEqual(response.status_code, 404, path)
        self.assertEqual((await self.client.patch(self.path, json=self.workspace)).status_code, 404)
        self.assertEqual((await self.client.patch(self.path+"/archive", json={"archived":True})).status_code,404)
        self.assertEqual((await self.client.request("DELETE",self.path,json={"confirm_id":self.key})).status_code,404)

    async def test_history_filters_and_idempotency(self):
        self.assertEqual((await self.new(self.client_id))["id"], self.key)
        self.assertEqual((await self.client.patch(self.path,json=self.workspace)).json()["revision"], 2)
        self.assertEqual((await self.client.patch(self.path,json={**self.workspace,"address":"Old"})).status_code,409)
        await self.new(str(uuid4()))
        for query, total in [("q=nOrth",1), ("q="+self.key,1), ("q=%25",0), ("status=Draft",2),
                             ("start=2099-01-01",0), ("end=2000-01-01",0)]:
            self.assertEqual((await self.client.get("/api/library?"+query)).json()["count"], total)
        page = (await self.client.get("/api/library?size=1&page=2&sort=address")).json()
        self.assertEqual(page["items"][0]["address"], "North Street")

    async def test_migration_reopen_and_rollback(self):
        with ev.engine.begin() as connection:
            # Reproduce additive migration on the disposable test database.
            connection.exec_driver_sql("DROP TABLE retained_evidence")
            connection.exec_driver_sql("PRAGMA user_version=1")
        ev.initialize()
        ev.initialize()
        with self.assertRaises(RuntimeError):
            with ev.transaction() as db:
                db.get(ev.Saved, self.key).address = "Must roll back"
                db.flush()
                raise RuntimeError("Injected failure")
        ev.engine.dispose()
        ev.initialize()
        with ev.transaction() as db:
            self.assertEqual(db.scalar(text("PRAGMA user_version")), 2)
            self.assertEqual(db.scalar(select(func.count()).select_from(ev.Retained)), 0)
        self.assertEqual((await self.client.get(self.path)).json()["address"], "North Street")

    async def test_saved_retention_and_archive(self):
        await self.prepare()
        with ev.transaction() as db:
            for d in db.scalars(select(ev.Draft)):
                d.touched = 0
        ev.cleanup()
        self.assertEqual((await self.client.get(self.guest,headers=self.auth)).status_code,403)
        photo = self.url + "/" + self.photo["id"]
        self.assertEqual((await self.client.get(photo)).status_code,200)
        await self.client.patch(self.path+"/archive",json={"archived":True})
        self.assertEqual((await self.client.delete(photo)).status_code,409)
        self.assertEqual((await self.client.get("/api/library")).json()["count"],0)
        archived = (await self.client.get("/api/library?archived=true")).json()
        self.assertEqual(archived["items"][0]["status"],"AI-generated draft")
        await self.client.patch(self.path+"/archive",json={"archived":False})
        self.assertEqual((await self.client.get("/api/library")).json()["count"],1)

    async def test_approval_snapshots_replacement_and_deletion(self):
        await self.prepare()
        await self.decide("/observations/OBS-001",action="Accepted")
        await self.decide("/review")
        await self.decide("/approve",approve=True)
        ev.engine.dispose()
        ev.initialize()
        doc = (await self.client.get(self.report)).json()
        self.assertEqual(doc["approval"]["reviewer"], "inspector")
        self.assertEqual(doc["status"], "Approved")
        history = self.path + "/versions"
        latest = (await self.client.get(history)).json()[0]
        link = history + "/" + str(latest["number"])
        await self.decide("/notes",notes="Amendment")
        old = (await self.client.get(link)).json()
        self.assertEqual(old["report"]["status"], "Approved")
        self.assertEqual(self.doc["status"], "Under review")
        self.assertEqual(old["report"]["original_ai"], doc["original_ai"])
        photo = self.photo["id"]
        content = (await self.client.get(self.url + "/" + photo)).content
        self.assertEqual((await self.send(sample(2),suffix="?replace="+photo)).status_code,201)
        self.assertEqual((await self.client.get(self.path)).json()["status"], "Outdated")
        self.assertEqual((await self.client.get(link+"/photos/"+photo)).content,content)
        self.assertEqual((await self.client.request("DELETE",self.path,json={"confirm_id":"wrong"})).status_code,409)
        self.assertEqual((await self.client.request("DELETE",self.path,json={"confirm_id":self.key})).status_code,204)
        with ev.transaction() as db:
            for model in [ev.Review,ev.Analysis,ev.Version,ev.Retained,ev.Photo,ev.Saved]:
                self.assertEqual(db.scalar(select(func.count()).select_from(model)),0)

    async def test_signed_out_start_and_save_are_denied(self):
        await self.client.post("/api/auth/logout")
        result = await self.client.post("/api/library", json={"client_id": str(uuid4())})
        self.assertEqual(result.status_code, 401)
        result = await self.client.patch(self.path, json=dict(address="Test", location={}, step=5, revision=1))
        self.assertEqual(result.status_code, 401)

    async def test_export_save_is_idempotent_across_login(self):
        current = (await self.client.get(self.path)).json()
        body = dict(self.workspace, step=5, revision=current["revision"])
        saved = (await self.client.patch(self.path, json=body)).raise_for_status().json()
        repeated = (await self.client.patch(self.path, json=body)).raise_for_status().json()
        self.assertEqual(saved, repeated)
        await self.client.post("/api/auth/logout")
        (await self.client.post("/api/auth/login", json=self.credentials)).raise_for_status()
        history = (await self.client.get("/api/library")).json()
        self.assertEqual(history["count"], 1)
        self.assertEqual(history["items"][0]["id"], self.key)
        self.assertEqual(history["items"][0]["step"], 5)
