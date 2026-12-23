#!/usr/bin/env python3
"""Detach the local Workbench UI from any terminal.

Usage: scripts/launch_ui.py [--project ID] [--port N] [--foreground]

Starts ``./seo ui`` in its own session with logs under ``.runtime/ui/``,
waits until the health endpoint answers, prints the URL, then exits. In
``--foreground`` mode it execs the same UI in the current process instead
(useful under a supervisor such as systemd or launchd).
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUNTIME = ROOT / ".runtime" / "ui"


def _seo_command() -> list[str]:
    seo = ROOT / "seo"
    if os.name == "nt":
        python = ROOT / ".venv" / "Scripts" / "python.exe"
        if python.is_file():
            return [str(python), "-m", "seo_workbench"]
        raise SystemExit("run scripts/launch_ui.py with the project .venv: .venv\\Scripts\\python scripts\\launch_ui.py")
    return [str(seo)]


def _health(url: str) -> bool:
    try:
        with urllib.request.urlopen(f"{url}/api/v1/health", timeout=1) as response:
            return json.loads(response.read(8192)).get("ok") is True
    except (OSError, ValueError):
        return False


def _session() -> dict[str, object]:
    try:
        return json.loads((RUNTIME / "session.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _running() -> str | None:
    url = str(_session().get("base_url", ""))
    return url if url and _health(url) else None


def _orphaned() -> bool:
    """A live UI process that no longer answers (or a stale manifest) after our launch failed."""
    pid = _session().get("pid")
    if not isinstance(pid, int) or pid == os.getpid():
        return False
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    return True


def _detached_popen_kwargs() -> dict[str, object]:
    """Spawn flags that keep the background UI alive without opening a console window.

    ``DETACHED_PROCESS`` leaves the process with no console; uv's venv python
    trampoline then re-execs the base interpreter, which makes Windows allocate
    a fresh console for the server (an empty Windows Terminal window). Using
    ``CREATE_NO_WINDOW`` keeps a hidden console attached so children never pop one open.
    """
    child_env = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUTF8": "1"}
    kwargs: dict[str, object] = {"env": child_env}
    if os.name == "posix":
        kwargs["start_new_session"] = True
    else:
        kwargs["creationflags"] = subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP
    return kwargs


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(errors="replace")
        except (AttributeError, ValueError):
            pass
    parser = argparse.ArgumentParser(description="Launch the local SEO Workbench UI")
    parser.add_argument("--project", help="Project id to open first")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-build", action="store_true", help="Serve the existing ui/dist bundle without rebuilding it")
    parser.add_argument("--plain", action="store_true", help="Stream plain logs without the fullscreen TUI")
    parser.add_argument("--foreground", action="store_true", help="Run in this process instead of detaching")
    args = parser.parse_args()

    extra_flags = [
        *(["--no-build"] if args.no_build else []),
        *(["--plain"] if args.plain else []),
    ]
    if args.foreground:
        command = [*_seo_command(), *(["--project", args.project] if args.project else []), "ui", "--no-open", "--port", str(args.port), *extra_flags]
        os.execv(command[0], command)

    command = [*_seo_command(), *(["--project", args.project] if args.project else []), "ui", "--no-open", "--plain", "--port", str(args.port), *(["--no-build"] if args.no_build else [])]

    existing = _running()
    if existing:
        if args.project:
            existing += f"/?project={args.project}"
        print(existing)
        return 0

    RUNTIME.mkdir(parents=True, exist_ok=True)
    previous = RUNTIME / "session.json"
    session_before = (previous.stat().st_mtime_ns, previous.stat().st_size) if previous.is_file() else None
    log = (RUNTIME / "server.log").open("ab")
    process = subprocess.Popen(
        command,
        cwd=ROOT,
        stdin=subprocess.DEVNULL,
        stdout=log,
        stderr=subprocess.STDOUT,
        **_detached_popen_kwargs(),
    )
    log.close()

    # The parent CLI may still have the previous (dead) session on disk; wait for
    # the server we just started to replace it before trusting the health probe.
    deadline = time.monotonic() + 90
    while time.monotonic() < deadline:
        current = previous.stat() if previous.is_file() else None
        url = _running() if current and (current.st_mtime_ns, current.st_size) != session_before else None
        if url:
            if args.project:
                url += f"/?project={args.project}"
            print(url)
            return 0
        if process.poll() is not None:
            break
        time.sleep(0.5)
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
    if _orphaned():
        print("A Workbench UI process is already running but unresponsive; restart it with scripts/launch_ui.py after stopping it.", file=sys.stderr)
        return 1
    tail = (RUNTIME / "server.log").read_text(encoding="utf-8", errors="replace")[-3_000:]
    print(f"UI did not start (pid {process.pid}); server.log:\n{tail}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
