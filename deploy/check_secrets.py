"""Run from repository root. Only counts are printed, never matched content."""
from hashlib import sha256
import os
from pathlib import Path
import re
import subprocess
import sys

from dotenv import dotenv_values

portable = Path(".tools/git/cmd/git.exe")
git = str(portable.resolve()) if portable.is_file() else "git"


def read(*args):
    return subprocess.check_output([git, *args], stderr=subprocess.DEVNULL)


def files(*args):
    return [os.fsdecode(p) for p in read("ls-files", "-z", *args).split(b"\0") if p]


patterns = [
    rb"AIza[\w-]{35}", rb"AP[A-Za-z0-9]{2,8}[-_][A-Za-z0-9._-]{50,}",
    rb"eyJ[\w-]{12,}\.[\w-]{10,}\.[\w-]{12,}", rb"(?:AKIA|ASIA)[A-Z0-9]{16}",
    rb"(?:gh[pousr]_|github_pat_|sk-|xox[baprs]-)[\w-]{20,}",
    rb"-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----",
    rb"(?i)https?://[^/\s:@]+:[^/\s@]+@",
    rb"""(?i)(?:api[_-]?key|access[_-]?token|client[_-]?secret|password|secret[_-]?access[_-]?key|authToken)["']?[ \t]*[:=][ \t]*["']?[\w/+.-]{20,}""",
]


# Reviewed placeholders, environment references and test fixtures, exact pattern matches only.
reviewed = {
    "8bcd7e312b57bf91e253954bbd398a92c2bf173c79de269a677af7c393144c8f",  # README.md
    "77c6041c58afa3b26fe02543e41251f59dc95944ba1180f347da782b975851f4",  # frontend/src/services/maps.js
    "26228efbbe937fea5c52476f3049bc33721bf5c8a0f2fd6a48dff13b7e494633",  # tests/test_exports.py
    "99e64430ffd2b97985143a4cfbbf32fb8967d151006e1e90f12947c57e0bcfdb",  # tests/test_exports.py
    "016913a5cd3c47dc04e38e28a7b6888999cf1519ffce028d605468996c6f1d44",  # tests/test_exports.py
    "d89d4349c789a1d8d16fafe3b47733d0a69a9445966b9f18317ad12381c88619",  # tests/test_library.py
    "63504d74b4dc3b14390c2756ed3eff519086841317e547f80cf7b4ec7cd4f2cd",  # tests/test_restart.py
}

def main():
    template = dotenv_values(".env.example", interpolate=False)
    keys = ("GEMINI_API_KEY", "GOOGLE_MAPS_SERVER_API_KEY",
            "VITE_GOOGLE_MAPS_BROWSER_API_KEY", "VITE_ARCGIS_API_KEY")
    if any(template.get(key) != "" for key in keys):
        raise ValueError()
    secrets = set()
    for folder in (Path("."), Path("frontend")):
        for path in folder.glob(".env*"):
            if path.is_file() and path.name != ".env.example":
                config = dotenv_values(path, interpolate=False)
                secrets.update(config.get(key) for key in keys)
    secrets.update(os.getenv(key) for key in keys)
    literals = [v.encode() for v in secrets if v]
    checks = [re.compile(p) for p in patterns]

    def scan(label, blobs):
        total = hits = 0
        for blob in blobs:
            total += 1
            if any(v in blob for v in literals) or any(sha256(m.group()).hexdigest() not in reviewed
                                                       for p in checks for m in p.finditer(blob)):
                hits += 1
        print(f"{label}: {total} checked, {hits} flagged")
        return hits

    candidates = files("--cached", "--others", "--exclude-standard")
    if ".env.example" not in candidates or ".env" in candidates:
        raise ValueError()
    hits = scan("Working tree", (Path(p).read_bytes() for p in candidates if Path(p).is_file()))
    hits += scan("Git index", (read("show", ":" + p) for p in files("--cached")))
    objects = read("rev-list", "--objects", "--all", "--reflog", "--no-object-names").splitlines()
    hits += scan("Reachable history", (read("cat-file", "-p", obj.decode()) for obj in objects))
    return int(bool(hits))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        sys.exit("Incomplete scan. Check Git, dependencies and template exclusions.")
