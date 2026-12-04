"""Bounded, isolated subprocess transport for the pinned Clarity MCP client."""
from __future__ import annotations

import json
import os
import re
import selectors
import shutil
import signal
import subprocess
import time
import threading
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
SERVER_VERSION = "2.0.1"
SDK_VERSION = "1.32.2"
MAX_OUTPUT = 8 * 1024 * 1024


def node_command() -> tuple[Path | None, str | None]:
    """Return the first usable Node >=24 executable and its reported version string."""
    configured = os.environ.get("SEO_WORKBENCH_NODE", "").strip()
    candidates = [Path(configured).expanduser()] if configured else []
    candidates.append(ROOT / ".runtime/bin/node")
    if system_node := shutil.which("node"):
        candidates.append(Path(system_node))
    seen: set[str] = set()
    for candidate in candidates:
        key = str(candidate)
        if key in seen:
            continue
        seen.add(key)
        if not candidate.is_file() or not os.access(candidate, os.X_OK):
            continue
        try:
            result = subprocess.run([key, "--version"], capture_output=True, timeout=5, text=True, check=False)
        except (OSError, subprocess.TimeoutExpired):
            continue
        version_text = result.stdout.strip()
        match = re.match(r"^v?(\d+)\.(\d+)", version_text)
        if result.returncode == 0 and match and int(match.group(1)) >= 24:
            return candidate, version_text
    return None, None


def runtime_status() -> dict[str, Any]:
    node, node_version = node_command()
    installed = {}
    for name in ("@microsoft/clarity-mcp-server", "@modelcontextprotocol/sdk"):
        try:
            installed[name] = json.loads((ROOT / "node_modules" / name / "package.json").read_text())["version"]
        except (OSError, ValueError, KeyError):
            installed[name] = None
    packages_ok = installed == {
        "@microsoft/clarity-mcp-server": SERVER_VERSION, "@modelcontextprotocol/sdk": SDK_VERSION,
    }
    runtime_ready = node is not None and packages_ok
    runtime_detail = None
    if not runtime_ready:
        if node is None:
            runtime_detail = "Node >=24 runtime unavailable; see docs/reference/setup.md"
        else:
            runtime_detail = "Clarity MCP packages missing or mismatched; see docs/reference/setup.md"
    return {
        "runtime_ready": runtime_ready,
        "server_version": installed["@microsoft/clarity-mcp-server"],
        "sdk_version": installed["@modelcontextprotocol/sdk"],
        "node_version": node_version,
        "runtime_detail": runtime_detail,
    }


def _execute(
    command: list[str],
    request: dict[str, Any],
    *,
    timeout: float = 60,
    env_path: str | None = None,
) -> dict[str, Any]:
    environment = {"PATH": env_path or str(ROOT / ".runtime/bin"), "TZ": "UTC"}
    process = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                               env=environment, cwd=ROOT, start_new_session=True)
    output = bytearray()
    stderr_size = 0
    previous_signal = None
    if threading.current_thread() is threading.main_thread():
        previous_signal = signal.getsignal(signal.SIGTERM)
        def terminate(_signum, _frame):
            raise SystemExit(143)
        signal.signal(signal.SIGTERM, terminate)
    try:
        assert process.stdin and process.stdout and process.stderr
        pending_input = memoryview(json.dumps(request).encode())
        if len(pending_input) > 32768:
            return {"ok": False, "reason_code": "invalid_request"}
        os.set_blocking(process.stdin.fileno(), False)
        with selectors.DefaultSelector() as selector:
            selector.register(process.stdin, selectors.EVENT_WRITE, "stdin")
            selector.register(process.stdout, selectors.EVENT_READ, "stdout")
            selector.register(process.stderr, selectors.EVENT_READ, "stderr")
            deadline = time.monotonic() + timeout
            while selector.get_map():
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    return {"ok": False, "reason_code": "timeout"}
                for key, _ in selector.select(min(remaining, 0.2)):
                    if key.data == "stdin":
                        try:
                            written = os.write(key.fd, pending_input[:4096])
                        except BrokenPipeError:
                            return {"ok": False, "reason_code": "mcp_error"}
                        pending_input = pending_input[written:]
                        if not pending_input:
                            selector.unregister(process.stdin)
                            process.stdin.close()
                        continue
                    chunk = os.read(key.fd, 65536)
                    if not chunk:
                        selector.unregister(key.fileobj)
                    elif key.data == "stdout":
                        output.extend(chunk)
                    else:
                        stderr_size += len(chunk)
                    if len(output) > MAX_OUTPUT or stderr_size > 65536:
                        return {"ok": False, "reason_code": "response_too_large"}
            process.wait(timeout=max(0.01, deadline - time.monotonic()))
        try:
            result = json.loads(output)
            if not isinstance(result, dict) or not isinstance(result.get("ok"), bool):
                raise ValueError()
            if process.returncode and result.get("ok"):
                return {"ok": False, "reason_code": "mcp_error"}
            return result
        except (ValueError, UnicodeError):
            return {"ok": False, "reason_code": "invalid_response"}
    except subprocess.TimeoutExpired:
        return {"ok": False, "reason_code": "timeout"}
    finally:
        if previous_signal is not None:
            signal.signal(signal.SIGTERM, previous_signal)
        # The group belongs to this call only; also catches orphaned grandchildren.
        try:
            os.killpg(process.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        try:
            process.wait(timeout=1)
        except subprocess.TimeoutExpired:
            pass
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        process.wait()
        for stream in (process.stdin, process.stdout, process.stderr):
            if stream:
                stream.close()


def call(tool: str, arguments: dict[str, Any] | None = None, *, token: str = "", timezone: str = "UTC") -> dict[str, Any]:
    node, _ = node_command()
    if not runtime_status()["runtime_ready"] or node is None:
        return {"ok": False, "reason_code": "needs_runtime"}
    return _execute(
        [str(node), str(ROOT / "seo_workbench_tools/clarity_mcp_runner.mjs")],
        {"tool": tool, "arguments": arguments or {}, "token": token, "timezone": timezone},
        env_path=str(node.parent),
    )
