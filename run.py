"""Start Interview Helper: builds the frontend if needed, runs the API, opens the browser.

    python run.py            # normal use
    python run.py --rebuild  # force a frontend rebuild
    python run.py --no-browser
"""

from __future__ import annotations

import shutil
import subprocess
import sys
import threading
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FRONTEND = ROOT / "frontend"
sys.path.insert(0, str(ROOT / "backend"))


def build_frontend(force: bool) -> None:
    if (FRONTEND / "dist" / "index.html").exists() and not force:
        return
    npm = shutil.which("npm")
    if not npm:
        print("! npm not found: install Node.js, or build the frontend manually.")
        return
    if not (FRONTEND / "node_modules").exists():
        print("Installing frontend dependencies…")
        subprocess.run([npm, "install"], cwd=FRONTEND, check=True)
    print("Building frontend…")
    subprocess.run([npm, "run", "build"], cwd=FRONTEND, check=True)


def main() -> None:
    import uvicorn

    from app.config import get_config

    build_frontend("--rebuild" in sys.argv)
    cfg = get_config()
    url = f"http://{cfg.server.host}:{cfg.server.port}"
    if "--no-browser" not in sys.argv:
        threading.Timer(1.5, lambda: webbrowser.open(url)).start()
    print(f"Interview Helper running at {url}  (Ctrl+C to stop)")
    uvicorn.run("app.main:create_app", factory=True, host=cfg.server.host, port=cfg.server.port, log_level="info")


if __name__ == "__main__":
    main()
