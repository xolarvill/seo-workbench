from __future__ import annotations

import json
import socket
from pathlib import Path

import pytest

from seo_workbench import frontend_build, ui as ui_module


def test_free_port_skips_a_bound_port() -> None:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as held:
        held.bind(("127.0.0.1", 0))
        held.listen(1)
        taken = held.getsockname()[1]
        assert frontend_build.free_port(taken) > taken


def _write_lock(tmp_path: Path, packages: dict[str, str]) -> None:
    (tmp_path / "package-lock.json").write_text(
        json.dumps({"packages": {f"node_modules/{name}": {"version": version} for name, version in packages.items()}}),
        encoding="utf-8",
    )


def test_lock_versions_honors_the_lockfile(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _write_lock(tmp_path, {"vite": "8.1.5", "@vitejs/plugin-react": "6.0.3", "@tailwindcss/vite": "4.3.5", "tailwindcss": "4.3.5"})
    monkeypatch.setattr(frontend_build.state, "ROOT", tmp_path)
    versions = frontend_build._lock_versions()
    assert versions["vite"] == "8.1.5"
    assert versions["tailwindcss"] == "4.3.5"


def test_lock_versions_reports_unresolved_build_packages(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _write_lock(tmp_path, {"vite": "8.1.5"})
    monkeypatch.setattr(frontend_build.state, "ROOT", tmp_path)
    with pytest.raises(frontend_build.FrontendBuildError, match="plugin-react"):
        frontend_build._lock_versions()


def test_ensure_frontend_reuses_a_current_bundle(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    ui_root = tmp_path / "ui"
    (ui_root / "src").mkdir(parents=True)
    (ui_root / "src" / "main.tsx").write_text("export {};\n", encoding="utf-8")
    (ui_root / "dist").mkdir()
    (ui_root / "dist" / "index.html").write_text("<html></html>", encoding="utf-8")
    monkeypatch.setattr(frontend_build, "ui_root", lambda: ui_root)

    def no_build(**_: object) -> None:
        raise AssertionError("a current bundle must not rebuild")

    monkeypatch.setattr(frontend_build, "find_node", no_build)
    result = frontend_build.ensure_frontend()
    assert result["status"] == "current"


def test_active_ui_url_ignores_stale_sessions(tmp_path: Path) -> None:
    session = tmp_path / "session.json"
    port = frontend_build.free_port(45600)
    session.write_text(json.dumps({"base_url": f"http://127.0.0.1:{port}"}), encoding="utf-8")
    assert ui_module._active_ui_url(tmp_path) is None
    session.unlink()
    assert ui_module._active_ui_url(tmp_path) is None


def test_run_ui_reuses_an_active_session(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr(ui_module, "DEFAULT_RUNTIME_DIR", tmp_path)
    monkeypatch.setattr(ui_module, "_active_ui_url", lambda _: "http://localhost:8765")
    opened: list[str] = []
    monkeypatch.setattr(ui_module, "_open_local_url", opened.append)
    assert ui_module.run_ui(port=8765, open_browser=True) == 0
    assert opened == ["http://localhost:8765"]
    assert "already running" in capsys.readouterr().out
