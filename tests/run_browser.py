"""Run the production SPA and API together on a disposable loopback socket."""
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import uvicorn
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))


def run():
    os.environ.update(PROPERTYLENS_DATA_DIR=temp, GEMINI_API_KEY="test-only", GOOGLE_MAPS_SERVER_API_KEY="",
                      LOCALAPPDATA=temp, GEMINI_MODEL="gemini-test")
    from backend.main import app
    from backend.services import evidence, gemini
    from test_analysis import reply

    widths = os.environ.setdefault('PL_WIDTHS', '320,375,390,768,1024,1366,1920').split(',')
    attempts = 0

    def fixture(*args):
        nonlocal attempts
        attempts += 1
        time.sleep(0.7)
        if attempts % 2:
            raise gemini.AnalysisError("Test timeout")
        return reply()

    gemini.generate = fixture
    dist = root / "frontend/dist"
    app.mount("/assets", StaticFiles(directory=dist / "assets"))

    @app.get("/{route:path}")
    def index(route: str):
        return FileResponse(dist / "index.html")

    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        server = uvicorn.Server(uvicorn.Config(app, log_level="warning"))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            for _ in range(100):
                if server.started:
                    break
                time.sleep(.1)
            assert server.started
            audit = "--audit" in sys.argv
            subprocess.run(["node", "tests/audit.cjs" if audit else "tests/browser.cjs", str(sock.getsockname()[1])],
                           cwd=root, check=True, timeout=520)
            assert attempts == (0 if audit else 2 * (len(widths) + int("1366" in widths)))
        finally:
            server.should_exit = True
            thread.join(10)
            evidence.engine.dispose()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as temp:
        run()
