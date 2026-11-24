import sys
import os
import signal
import subprocess
import time

from seo_workbench_tools.clarity_runtime import _execute


def test_timeout_cleans_up_owned_subprocess():
    result = _execute([sys.executable, "-c", "import time; time.sleep(30)"], {}, timeout=0.1)
    assert result == {"ok": False, "reason_code": "timeout"}
    result = _execute([sys.executable, "-c", "import time; time.sleep(30)"], {"token": "x" * 20000}, timeout=0.1)
    assert result == {"ok": False, "reason_code": "timeout"}


def test_invalid_and_oversized_output_are_failures():
    assert _execute([sys.executable, "-c", "print('not json')"], {})["reason_code"] == "invalid_response"
    result = _execute([sys.executable, "-c", "print('x' * (9 * 1024 * 1024))"], {})
    assert result["reason_code"] == "response_too_large"


def test_subprocess_does_not_inherit_secrets(monkeypatch):
    monkeypatch.setenv("OTHER_BRAND_TOKEN", "private")
    script = 'import json,os; print(json.dumps({"ok": "OTHER_BRAND_TOKEN" not in os.environ}))'
    assert _execute([sys.executable, "-c", script], {}) == {"ok": True}


def test_parent_sigterm_cleans_detached_runner(tmp_path):
    marker = tmp_path / "child.pid"
    child = f"import os,time; open({str(marker)!r}, 'w').write(str(os.getpid())); time.sleep(30)"
    parent = f"from seo_workbench_tools.clarity_runtime import _execute; import sys; _execute([sys.executable, '-c', {child!r}], {{}})"
    process = subprocess.Popen([sys.executable, "-c", parent])
    try:
        deadline = time.monotonic() + 5
        while not marker.exists() and time.monotonic() < deadline:
            time.sleep(0.02)
        assert marker.exists()
        child_pid = int(marker.read_text())
        process.send_signal(signal.SIGTERM)
        process.wait(timeout=4)
        try:
            os.kill(child_pid, 0)
        except ProcessLookupError:
            pass
        else:
            raise AssertionError("owned runner survived parent cancellation")
    finally:
        if process.poll() is None:
            process.kill()
            process.wait()


def test_runtime_status_falls_back_to_system_node_and_reports_diagnostic(monkeypatch, tmp_path):
    from pathlib import Path
    import seo_workbench_tools.clarity_runtime as cr

    fake_root = tmp_path / "repo"
    (fake_root / ".runtime/bin").mkdir(parents=True)
    broken_local = fake_root / ".runtime/bin/node"
    broken_local.write_text("#!/bin/sh\nexit 134\n")
    broken_local.chmod(0o755)
    old_sys = tmp_path / "old-node"
    old_sys.write_text("#!/bin/sh\necho v20.11.0\n")
    old_sys.chmod(0o755)
    good_sys = tmp_path / "good-node"
    good_sys.write_text("#!/bin/sh\necho v26.1.0\n")
    good_sys.chmod(0o755)

    for pkg, ver in {"@microsoft/clarity-mcp-server": "2.0.1", "@modelcontextprotocol/sdk": "1.32.2"}.items():
        pkg_dir = fake_root / "node_modules" / pkg
        pkg_dir.mkdir(parents=True)
        (pkg_dir / "package.json").write_text(f'{{"version": "{ver}"}}')

    monkeypatch.setattr(cr, "ROOT", fake_root)
    monkeypatch.delenv("SEO_WORKBENCH_NODE", raising=False)
    monkeypatch.setattr(cr.shutil, "which", lambda _name: str(good_sys))
    status = cr.runtime_status()
    assert status["runtime_ready"] is True
    assert status["node_version"] == "v26.1.0"
    assert status["runtime_detail"] is None

    monkeypatch.setattr(cr.shutil, "which", lambda _name: str(old_sys))
    rejected = cr.runtime_status()
    assert rejected["runtime_ready"] is False
    assert rejected["node_version"] is None
    assert "Node >=24" in (rejected["runtime_detail"] or "")
    assert Path(cr.__file__).is_file()
