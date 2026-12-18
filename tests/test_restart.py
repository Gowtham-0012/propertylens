"""Exercise a real process boundary against a private disposable SQLite file."""
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from contextlib import contextmanager
from uuid import uuid4

import httpx

from test_photos import sample


@contextmanager
def server(directory, port):
    env = dict(os.environ, PROPERTYLENS_DATA_DIR=directory, LOCALAPPDATA=directory, GEMINI_API_KEY="", GOOGLE_MAPS_SERVER_API_KEY="")
    with subprocess.Popen([sys.executable, "-m", "uvicorn", "backend.main:app", "--host",
                           "127.0.0.1", "--port", str(port), "--no-access-log"],
                          env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as proc:
        try:
            with httpx.Client(base_url=f"http://127.0.0.1:{port}", trust_env=False) as client:
                for _ in range(300):
                    if proc.poll() is not None:
                        raise RuntimeError("Isolated test server failed to start")
                    try:
                        if client.get("/api/health").status_code == 200:
                            break
                    except httpx.ConnectError:
                        pass
                    time.sleep(.1)
                else:
                    raise RuntimeError("Startup timed out")
                yield client
        finally:
            if proc.poll() is None:
                proc.terminate()
            proc.wait(timeout=10)


class RestartTest(unittest.TestCase):
    def test_process_restart(self):
        credentials = {"username": "localtest", "password": "only-a-disposable-test"}
        with tempfile.TemporaryDirectory() as temp:
            with socket.socket() as sock:
                sock.bind(("127.0.0.1", 0))
                port = sock.getsockname()[1]
            with server(temp, port) as client:
                client.post("/api/auth/register", json=credentials).raise_for_status()
                key = client.post("/api/library", json={"client_id": str(uuid4())}).json()["id"]
                path = "/api/library/" + key
                client.patch(path, json=dict(address="Restart Street", location={}, step=2, revision=1)).raise_for_status()
                photos = "/api/assessments/" + key + "/photos"
                photo = client.post(photos, files={"file": ("restart.png", sample())},
                                    headers={"X-Photo-Consent": "yes"}).json()
                image = photos + "/" + photo["id"]
                content = client.get(image).raise_for_status().content
                report = "/api/assessments/" + key + "/report"
                doc = client.post(report, json={"property_info": {"address": "Restart Street",
                                  "location_status": "Manual (unverified)"}}).json()
                for suffix in ["/review", "/approve"]:
                    body = dict(report_id=doc["report_id"], revision=doc["revision"])
                    if suffix == "/approve":
                        body["approve"] = True
                    doc = client.post(report + suffix, json=body).raise_for_status().json()
            with server(temp, port) as client:
                self.assertEqual(client.get(path).status_code, 401)
                client.post("/api/auth/login", json=credentials).raise_for_status()
                self.assertEqual(client.get(path).json()["address"], "Restart Street")
                self.assertEqual(client.get(path).json()["step"], 2)
                self.assertEqual(client.get(image).content, content)
                history = client.get("/api/library").raise_for_status().json()
                self.assertEqual([entry["id"] for entry in history["items"]], [key])
                self.assertEqual(history["items"][0]["status"], "Approved")
                recovered = client.get(report).json()
                self.assertEqual(recovered["approval"], doc["approval"])
                self.assertEqual(recovered["status"], "Approved")
