"""Local Windows launcher. Only start services on free ports."""
from http.client import HTTPConnection, HTTPException
import json
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import time

HOST = "127.0.0.1"
API, UI = 8011, 5181


def ready(port, health=False):
    conn = HTTPConnection(HOST, port, timeout=1)
    try:
        conn.request("GET", "/api/health" if health else "/")
        response = conn.getresponse()
        if response.status != 200:
            return False
        body = response.read(32768)
        if health:
            return json.loads(body) == {"service": "PropertyLens", "status": "ok"}
        return b"<title>PropertyLens " in body and b"/src/main.jsx" in body
    except (OSError, HTTPException, ValueError):
        return False
    finally:
        conn.close()


def available(port):
    with socket.socket() as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        try:
            sock.bind((HOST, port))
            return True
        except OSError:
            return False


def main():
    missing = []
    for port, name in [(API, "backend"), (UI, "frontend")]:
        if ready(port, port == API):
            print(f"Reusing PropertyLens {name}.")
        elif available(port):
            missing.append(port)
        else:
            sys.exit(f"Port {port} is occupied or unavailable. Cannot verify PropertyLens {name}. "
                     "Check the application using this port. No processes were stopped.")

    if UI in missing:
        node = shutil.which("node.exe") or Path.home() / "Downloads/node.exe"
        vite = Path("frontend/node_modules/vite/bin/vite.js")
        if not Path(node).is_file() or not vite.is_file():
            sys.exit("Node.js or frontend dependencies missing. Check Node.js and frontend/node_modules.")
    processes = {}
    for port in missing:
        command = ([sys.executable, "-m", "uvicorn", "backend.main:app", "--host", HOST, "--port", str(API)]
                   if port == API else [node, vite.resolve()])
        print(f"Starting PropertyLens on port {port}...")
        try:
            processes[port] = subprocess.Popen(command, cwd="." if port == API else "frontend",
                                               creationflags=subprocess.CREATE_NEW_CONSOLE)
        except OSError as exc:
            sys.exit(f"Cannot start port {port}: {exc}")

    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        if ready(API, True) and ready(UI) and ready(UI, True):
            print("PropertyLens is ready.")
            return
        for port, proc in processes.items():
            if proc.poll() is not None:
                sys.exit(f"PropertyLens exited during startup on port {port}. Check the server installation and port.")
        time.sleep(0.5)
    sys.exit("PropertyLens was not ready after 60 seconds. Check the API, frontend and Vite proxy.")


if __name__ == "__main__":
    main()
