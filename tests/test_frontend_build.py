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


def test_should_use_tui_matrix(monkeypatch: pytest.MonkeyPatch) -> None:
    import importlib.util

    monkeypatch.delenv("SEO_WORKBENCH_NO_TUI", raising=False)
    monkeypatch.setattr(ui_module.sys.stdin, "isatty", lambda: True)
    monkeypatch.setattr(ui_module.sys.stdout, "isatty", lambda: True)
    monkeypatch.setattr(importlib.util, "find_spec", lambda name: object() if name == "rich" else None)

    assert ui_module._should_use_tui(plain=False) is True
    assert ui_module._should_use_tui(plain=True) is False

    monkeypatch.setenv("SEO_WORKBENCH_NO_TUI", "1")
    assert ui_module._should_use_tui(plain=False) is False
    monkeypatch.delenv("SEO_WORKBENCH_NO_TUI", raising=False)

    monkeypatch.setattr(ui_module.sys.stdout, "isatty", lambda: False)
    assert ui_module._should_use_tui(plain=False) is False
    monkeypatch.setattr(ui_module.sys.stdout, "isatty", lambda: True)

    monkeypatch.setattr(importlib.util, "find_spec", lambda name: None)
    assert ui_module._should_use_tui(plain=False) is False


def test_clear_session_only_removes_own_pid(tmp_path: Path) -> None:
    session = tmp_path / "session.json"
    session.write_text('{"pid": 42}', encoding="utf-8")

    ui_module._clear_session(tmp_path, 99)
    assert session.is_file()

    ui_module._clear_session(tmp_path, 42)
    assert not session.exists()


def test_stop_ui_falls_back_to_server_pid_and_handles_missing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    ok, msg = ui_module.stop_ui(tmp_path)
    assert ok is False
    assert "not running" in msg

    session = tmp_path / "session.json"
    session.write_text('{"pid": 1111, "server_pid": 2222}\n', encoding="utf-8")
    killed: list[tuple[int, int]] = []

    def fake_kill(pid: int, sig: int) -> None:
        killed.append((pid, sig))
        if pid == 1111:
            raise ProcessLookupError()

    monkeypatch.setattr(ui_module.os, "kill", fake_kill)

    ok, msg = ui_module.stop_ui(tmp_path)
    assert ok is True
    assert "2222" in msg
    assert [pid for pid, _ in killed] == [1111, 2222]
    assert not session.exists()


def test_cli_detach_does_not_call_serve_and_parses_plain_and_stop(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    from seo_workbench import cli

    parser = cli.build_parser()
    assert parser.parse_args(["--plain"]).plain is True
    assert parser.parse_args(["ui", "--plain"]).plain is True
    assert parser.parse_args(["up", "--plain"]).plain is True
    assert parser.parse_args(["serve", "--plain"]).plain is True
    assert parser.parse_args(["stop"]).func is cli.cmd_ui_stop

    detach_calls: list[list[str]] = []
    serve_called: list[bool] = []
    opened: list[str] = []

    def fake_run(command, **_kwargs):
        detach_calls.append(list(command))

        class Result:
            returncode = 0
            stdout = "http://localhost:8765/?project=default\n"
            stderr = ""

        return Result()

    monkeypatch.setattr(cli.subprocess, "run", fake_run)
    monkeypatch.setattr(cli, "_serve", lambda _args: serve_called.append(True) or 0)
    monkeypatch.setattr(ui_module, "_open_local_url", opened.append)

    args = parser.parse_args(["--project", "default", "ui", "--detach", "--no-build", "--no-open"])
    assert cli.cmd_ui(args) == 0
    assert serve_called == []
    assert opened == []
    assert "--no-build" in detach_calls[0]
    assert "http://localhost:8765/?project=default" in capsys.readouterr().out


def test_backend_is_stale_checks_python_sources(tmp_path: Path) -> None:
    import os

    pkg = tmp_path / "seo_workbench"
    pkg.mkdir()
    src = pkg / "ui.py"
    src.write_text("# ui\n", encoding="utf-8")

    assert ui_module._backend_is_stale(None, root=tmp_path) is False
    os.utime(src, (1000, 1000))
    assert ui_module._backend_is_stale(2000.0, root=tmp_path) is False
    os.utime(src, (3000, 3000))
    assert ui_module._backend_is_stale(2000.0, root=tmp_path) is True


def test_run_ui_tui_takes_over_detached_server_and_attaches_to_tui_server(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from seo_workbench import ui_tui

    monkeypatch.setattr(ui_module, "DEFAULT_RUNTIME_DIR", tmp_path)
    monkeypatch.setattr(ui_module, "_should_use_tui", lambda plain=False: True)
    monkeypatch.setattr(ui_module, "_active_ui_url", lambda _: "http://localhost:8765")
    monkeypatch.setattr(ui_module, "_backend_is_stale", lambda *_args, **_kwargs: False)
    monkeypatch.setattr(frontend_build, "frontend_needs_build", lambda: False)
    monkeypatch.setattr(frontend_build, "free_port", lambda start: start)

    session = tmp_path / "session.json"

    # Case 1: detached server running -> stop_ui(wait=True) and launch run_tui
    session.write_text(
        json.dumps({"pid": 111, "base_url": "http://localhost:8765", "started_at": 1000.0, "mode": "detached"}),
        encoding="utf-8",
    )
    stopped: list[bool] = []
    ran_tui: list[str] = []
    monkeypatch.setattr(ui_module, "stop_ui", lambda _dir, wait=False: stopped.append(wait) or (True, "stopped"))
    monkeypatch.setattr(ui_tui, "run_tui", lambda **kw: ran_tui.append(kw["url"]) or 0)

    assert ui_module.run_ui(port=8765, open_browser=False, initial_project="hexcal") == 0
    assert stopped == [True]
    assert ran_tui == ["http://localhost:8765/?project=hexcal"]

    # Case 2: fresh mode=tui server already running -> attach without stopping
    session.write_text(
        json.dumps(
            {"pid": 222, "server_pid": 333, "base_url": "http://localhost:8765", "started_at": 1000.0, "mode": "tui"}
        ),
        encoding="utf-8",
    )
    stopped.clear()
    attached: list[tuple[str, int | None]] = []
    monkeypatch.setattr(
        ui_tui,
        "run_attached_tui",
        lambda **kw: attached.append((kw["url"], kw["server_pid"])) or 0,
    )

    assert ui_module.run_ui(port=8765, open_browser=False, initial_project="hexcal") == 0
    assert stopped == []
    assert attached == [("http://localhost:8765/?project=hexcal", 333)]
