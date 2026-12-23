"""Deterministic local build of the Workbench web bundle.

The bundle is a normal Vite output, but the operator should never need npm,
pnpm, or a global Node version: this module resolves a supported Node runtime,
fetches the locked dependencies into an ignored, cached directory, runs the
pinned local Vite, then removes build-only files from the output.
"""

from __future__ import annotations

import hashlib
import json
import os
import socket
import subprocess
import tarfile
import tempfile
import threading
import urllib.request
import zipfile
from pathlib import Path
from typing import Any, Callable

from seo_workbench import state

NODE_RANGE = ">=24 <25"
BUILD_PACKAGES = ("vite", "@vitejs/plugin-react", "@tailwindcss/vite", "tailwindcss")
BUILD_OUTPUTS = ("index.html", "assets", "seo-workbench-mark.svg")
NODE_DOWNLOADS = {
    "darwin": ("darwin", "tar.gz"),
    "linux": ("linux", "tar.gz"),
    "win32": ("win", "zip"),
}
MAX_DOWNLOAD_BYTES = 256 * 1024 * 1024


class FrontendBuildError(RuntimeError):
    pass


def ui_root() -> Path:
    return state.ROOT / "ui"


def dist_dir() -> Path:
    return ui_root() / "dist"


def _node_version_tuple(text: str) -> tuple[int, int, int] | None:
    try:
        parts = text.strip().lstrip("v").split(".")
        return int(parts[0]), int(parts[1]), int(parts[2])
    except (IndexError, ValueError):
        return None


def _node_version(path: Path) -> tuple[int, int, int] | None:
    try:
        result = subprocess.run(
            [str(path), "-v"], capture_output=True, text=True, timeout=10, check=False
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return _node_version_tuple(result.stdout) if result.returncode == 0 else None


def find_node() -> Path | None:
    """First usable Node in range: explicit override, linked .runtime/bin/node, then PATH."""
    candidates: list[Path] = []
    override = os.environ.get("SEO_WORKBENCH_NODE", "").strip()
    if override:
        if " " in override and os.name == "nt":
            override = override.split()[-1].strip('"')
        candidates.append(Path(override))
    candidates.append(state.ROOT / ".runtime" / "bin" / "node")
    for name in ("node", "nodejs"):
        found = _which(name)
        if found:
            candidates.append(found)
    for candidate in candidates:
        version = _node_version(candidate)
        if version and (24, 0, 0) <= version < (25, 0, 0):
            return candidate
    return None


def _which(name: str) -> Path | None:
    import shutil

    found = shutil.which(name)
    return Path(found) if found else None


def _platform_name() -> str:
    import platform

    system = platform.system().lower()
    os_name = {"darwin": "darwin", "linux": "linux", "windows": "win32"}.get(system)
    if os_name is None or os_name not in NODE_DOWNLOADS:
        raise FrontendBuildError(f"no managed Node runtime for platform {system}")
    return os_name


def _node_download_base() -> str:
    import platform

    os_name, _ = NODE_DOWNLOADS[_platform_name()]
    arch = {"x86_64": "x64", "amd64": "x64", "arm64": "arm64"}.get(platform.machine().lower())
    if not arch:
        raise FrontendBuildError(f"no managed Node runtime for architecture {platform.machine()}")
    return f"https://nodejs.org/dist/latest-v24.x/node-v24.x-{os_name}-{arch}"


def install_node(target_dir: Path, *, log: Callable[[str], None] = print) -> Path | None:
    """Download the latest Node 24 into ``.runtime/bin``; return the node executable, or None when unavailable."""
    try:
        base = _node_download_base()
    except FrontendBuildError:
        return None
    os_name, suffix = NODE_DOWNLOADS[_platform_name()]
    filename = f"{base.rsplit('/', 1)[-1]}.{suffix}"
    log(f"Downloading Node 24 from {base}.{suffix}")
    try:
        with urllib.request.urlopen(f"{base}/SHASUMS256.txt", timeout=30) as response:
            sums = _read_limited(response, 1024 * 1024).decode("utf-8")
        match = next((line.split() for line in sums.splitlines() if line.split()[-1:] == [filename]), None)
        if not match:
            raise FrontendBuildError("Node checksum manifest did not list the download")
        with urllib.request.urlopen(f"{base}.{suffix}", timeout=120) as response:
            archive = _read_limited(response, MAX_DOWNLOAD_BYTES)
    except (OSError, ValueError) as exc:
        raise FrontendBuildError(f"could not download a Node runtime: {exc}") from exc
    if hashlib.sha256(archive).hexdigest() != match[0]:
        raise FrontendBuildError("Node archive checksum mismatch")

    target_dir.mkdir(parents=True, exist_ok=True)
    target_dir.chmod(0o700)
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / f"node.{suffix}"
        path.write_bytes(archive)
        if suffix == "zip":
            with zipfile.ZipFile(path) as bundle:
                names = [name for name in bundle.namelist() if name.endswith("node.exe")]
                if not names:
                    raise FrontendBuildError("Node archive did not contain node.exe")
                extracted = Path(temp) / "node.exe"
                extracted.write_bytes(bundle.read(names[0]))
                return Path(os.replace(extracted, target_dir / "node.exe"))
        with tarfile.open(path, "r:gz") as bundle:
            member = next((item for item in bundle.getmembers() if item.isfile() and item.name.endswith("/bin/node")), None)
            if member is None:
                raise FrontendBuildError("Node archive did not contain bin/node")
            extracted = Path(temp) / "node"
            extracted.write_bytes(bundle.extractfile(member).read())
            extracted.chmod(0o755)
            return Path(os.replace(extracted, target_dir / "node"))


def _read_limited(response: Any, limit: int) -> bytes:
    data = response.read(limit + 1)
    if len(data) > limit:
        raise FrontendBuildError("download exceeded the safety limit")
    return data


def _npm_env(node: Path, cache_dir: Path) -> dict[str, str]:
    env = {key: value for key, value in os.environ.items() if not key.startswith("npm_")}
    env["PATH"] = os.pathsep.join([str(node.parent), env.get("PATH", "")])
    env["npm_config_cache"] = str(cache_dir)
    env["npm_config_update_notifier"] = "false"
    env["npm_config_fund"] = "false"
    env["npm_config_audit"] = "false"
    env["npm_config_progress"] = "false"
    env["npm_config_loglevel"] = "error"
    if os.name != "nt":
        # npm runs build scripts through a shell; prepend the verified node dir there too.
        env["PATH"] = os.pathsep.join([str(node.parent), env["PATH"]])
    return env


def _npm_cli(node: Path) -> list[str]:
    npm_cli = node.parent.parent / "lib" / "node_modules" / "npm" / "bin" / "npm-cli.js"
    if npm_cli.is_file():
        return [str(node), str(npm_cli)]
    npm = _which("npm")
    if not npm:
        raise FrontendBuildError("npm was not found; install Node from nodejs.org and retry")
    return [str(npm)]


def _lock_versions() -> dict[str, str]:
    data = json.loads((state.ROOT / "package-lock.json").read_text(encoding="utf-8"))
    packages = data.get("packages") or {}
    versions: dict[str, str] = {}
    for name in BUILD_PACKAGES:
        version = (packages.get(f"node_modules/{name}") or {}).get("version")
        if not version:
            raise FrontendBuildError(f"package-lock.json has no resolved version for {name}")
        versions[name] = str(version)
    return versions


def _npm_install(node: Path, tools_dir: Path, *, refresh: bool = False) -> None:
    """Fetch only the pinned build tools into .runtime/node/ui-tools, reusing the npm cache."""
    versions = _lock_versions()
    lock_hash = hashlib.sha256(
        json.dumps(sorted(versions.items())).encode("utf-8")
    ).hexdigest()[:16]
    stamp = tools_dir / ".lockhash"
    if not refresh and (tools_dir / "node_modules" / "vite" / "package.json").is_file() and stamp.is_file() and stamp.read_text(encoding="utf-8").strip() == lock_hash:
        return
    tools_dir.mkdir(parents=True, exist_ok=True)
    cache_dir = state.ROOT / ".runtime" / "node" / "cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    stamp.unlink(missing_ok=True)
    command = [
        *_npm_cli(node),
        "install",
        "--prefix",
        str(tools_dir),
        "--omit=dev",
        "--no-package-lock",
        "--no-audit",
        "--no-fund",
        "--loglevel=error",
        "--no-save",
    ]
    command.extend(f"{name}@{version}" for name, version in versions.items())
    result = subprocess.run(
        command,
        cwd=state.ROOT,
        env=_npm_env(node, cache_dir),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if result.returncode != 0:
        raise FrontendBuildError(f"fetching build tools failed:\n{(result.stderr or result.stdout).strip()[-2_000:]}")
    stamp.write_text(lock_hash + "\n", encoding="utf-8")


def _write_vite_config(tools_dir: Path) -> Path:
    """A self-contained config so the project's package.json never drives dependency resolution."""
    repo = json.dumps(str(state.ROOT))
    path = tools_dir / "vite.config.mjs"
    path.write_text(
        "import react from '@vitejs/plugin-react';\n"
        "import tailwindcss from '@tailwindcss/vite';\n"
        f"const root = {repo} + '/ui';\n"
        "export default {\n"
        "  root,\n"
        "  plugins: [react(), tailwindcss()],\n"
        "  resolve: { alias: { '@': root + '/src' } },\n"
        "  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false },\n"
        "};\n",
        encoding="utf-8",
    )
    return path


def _drain_build_output(
    process: subprocess.Popen[str],
    output_lines: list[str],
    log: Callable[[str], None],
) -> None:
    if process.stdout is None:
        return
    try:
        for raw in iter(process.stdout.readline, ""):
            line = raw.rstrip("\r\n")
            output_lines.append(line)
            if line:
                log(line)
    except ValueError:
        pass
    finally:
        try:
            process.stdout.close()
        except OSError:
            pass


def frontend_needs_build() -> bool:
    """Return True when ui/dist is missing or older than ui/ sources."""
    index = dist_dir() / "index.html"
    return not index.is_file() or _sources_newer_than(index)


def ensure_frontend(
    *,
    force: bool = False,
    log: Callable[[str], None] = print,
    cancel_event: threading.Event | None = None,
) -> dict[str, Any]:
    """Make sure ui/dist serves the current sources; build it when missing or stale."""
    index = dist_dir() / "index.html"
    if not force and index.is_file() and not _sources_newer_than(index):
        return {"ok": True, "status": "current", "path": str(index)}

    node = find_node()
    if node is None and not force:
        node = install_node(state.ROOT / ".runtime" / "bin", log=log)
    if node is None:
        raise FrontendBuildError(
            "SEO Workbench needs Node " + NODE_RANGE + " to rebuild the web UI; "
            "no supported Node was found on PATH or in .runtime/bin and no runtime could be downloaded"
        )

    tools_dir = state.ROOT / ".runtime" / "node" / "ui-tools"
    try:
        _npm_install(node, tools_dir, refresh=force)
        modules = tools_dir / "node_modules"
        vite = modules / "vite" / "bin" / "vite.js"
        config = _write_vite_config(tools_dir)
        version = _node_version(node) or (0, 0, 0)
        log(f"Building ui/dist with Node {'.'.join(map(str, version))}")
        process = subprocess.Popen(
            [str(node), str(vite), "build", "--config", str(config)],
            cwd=ui_root(),
            env=_npm_env(node, state.ROOT / ".runtime" / "node" / "cache"),
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
        )
        output_lines: list[str] = []
        reader = threading.Thread(
            target=_drain_build_output,
            args=(process, output_lines, log),
            daemon=True,
        )
        reader.start()
        while process.poll() is None:
            if cancel_event is not None and cancel_event.is_set():
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=2)
                reader.join(timeout=1)
                raise FrontendBuildError("web UI build cancelled")
            reader.join(timeout=0.05)
        reader.join(timeout=2)
        if cancel_event is not None and cancel_event.is_set():
            raise FrontendBuildError("web UI build cancelled")
        if process.returncode != 0:
            raise FrontendBuildError(f"vite build failed:\n{chr(10).join(output_lines).strip()[-4_000:]}")
        _prune_dist()
    finally:
        _record_build(ok=(dist_dir() / "index.html").is_file() and not _sources_newer_than(dist_dir() / "index.html"))
    built_at = _timestamp()
    return {"ok": True, "status": "built", "path": str(index), "built_at": built_at}


def _sources_newer_than(index: Path) -> bool:
    if not index.is_file():
        return True
    root = ui_root()
    candidates = [path for path in (root / "src").rglob("*") if path.is_file()]
    for extra in (root / "index.html", root / "vite.config.ts"):
        if extra.is_file():
            candidates.append(extra)
    if not candidates:
        return True
    try:
        newest = max(path.stat().st_mtime for path in candidates)
    except OSError:
        return True
    return newest > index.stat().st_mtime


def _record_build(*, ok: bool) -> None:
    import time

    ui_dir = ui_root()
    manifest = ui_dir / ".build-manifest.json"
    try:
        manifest.write_text(json.dumps({"built_at": _timestamp(), "ok": ok}, indent=2) + "\n", encoding="utf-8")
        if ok:
            stamp = time.time()
            for target in (dist_dir() / "index.html", state.ROOT / ".runtime" / "node" / "ui-tools"):
                if target.exists():
                    os.utime(target, (stamp, stamp))
    except OSError:
        pass


def _prune_dist() -> None:
    """Serve only bundle files; drop any local dev server artifacts."""
    import shutil

    for entry in dist_dir().iterdir():
        if entry.name in BUILD_OUTPUTS:
            continue
        if entry.is_dir() and not entry.is_symlink():
            shutil.rmtree(entry)
        else:
            entry.unlink(missing_ok=True)


def browser_open_command(url: str) -> list[str] | None:
    """Platform-native command that opens a URL in the user's default browser."""
    import sys

    if sys.platform == "darwin":
        return ["open", url]
    if os.name == "nt":
        return ["cmd", "/c", "start", "", url]
    return ["xdg-open", url]


def free_port(start: int) -> int:
    """First bindable loopback port at or after ``start`` (used when the default is taken)."""
    for port in range(start, min(start + 100, 65536)):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                probe.bind(("127.0.0.1", port))
            except OSError:
                continue
            return port
    raise FrontendBuildError(f"no free localhost port near {start}")


def _timestamp() -> str:
    from datetime import datetime, timezone

    return datetime.now(timezone.utc).isoformat()
