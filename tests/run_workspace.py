"""Exercise the prebuilt UI with isolated data and no startup migrations."""
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import threading
import time

from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
import uvicorn


def main():
    root = Path(__file__).resolve().parents[1]
    sys.path.insert(0, str(root))
    dist = root / "frontend" / "dist"
    if not (dist / "index.html").is_file():
        sys.exit("Build the frontend first.")

    with tempfile.TemporaryDirectory() as temp:
        os.environ.update(
            PROPERTYLENS_DATA_DIR=temp, LOCALAPPDATA=temp, PROPERTYLENS_ORIGIN="",
            GEMINI_API_KEY="", GOOGLE_MAPS_SERVER_API_KEY="", VITE_ARCGIS_API_KEY="",
        )
        from backend.main import app
        from backend.services import evidence

        if evidence.root != Path(temp).resolve() or any(evidence.root.iterdir()):
            sys.exit("Expected a fresh temporary workspace.")
        evidence.Base.metadata.create_all(evidence.engine)
        for folder in ("assets", "fonts"):
            app.mount("/" + folder, StaticFiles(directory=dist / folder))

        @app.get("/{route:path}")
        def index(route: str):
            return FileResponse(dist / "index.html")

        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            server = uvicorn.Server(uvicorn.Config(app, lifespan="off", log_level="error"))
            thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
            thread.start()
            try:
                for _ in range(200):
                    if server.started:
                        break
                    time.sleep(0.05)
                if not server.started:
                    sys.exit("Temporary server failed to start.")
                subprocess.run(
                    ["node", "tests/workspace.cjs"], check=True, cwd=root, timeout=300,
                    env={**os.environ, "PL_TEST_PORT": str(sock.getsockname()[1])},
                )
            finally:
                server.should_exit = True
                thread.join(10)
                evidence.engine.dispose()


if __name__ == "__main__":
    main()
