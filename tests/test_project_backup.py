from __future__ import annotations

import json
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from seo_workbench import cli, doctor, project_backup, state
from seo_workbench.ui import create_app


def _init_project(project_dir: Path, name: str = "Brand Store") -> None:
    state.init_state("shopify", name, "https://example.com", project_dir=project_dir)


def _create_bare_remote(path: Path) -> Path:
    path.mkdir(parents=True, exist_ok=True)
    completed = subprocess.run(
        ["git", "init", "--bare", "-b", "main", str(path)],
        capture_output=True,
        text=True,
        check=False,
    )
    if completed.returncode != 0:
        subprocess.run(["git", "init", "--bare", str(path)], capture_output=True, text=True, check=True)
    return path


def _configure_git_identity(project_dir: Path) -> None:
    subprocess.run(["git", "-C", str(project_dir), "config", "user.name", "Test User"], check=True)
    subprocess.run(["git", "-C", str(project_dir), "config", "user.email", "test@example.com"], check=True)


def _seed_sample_files(project_dir: Path) -> None:
    files = {
        "context/brand.md": "# Brand\n",
        "strategy/plan.md": "# Strategy\n",
        "reports/2026_week_50_work_done.md": "# Weekly report\n",
        "reports/evidence/raw-shot.png": b"\x89PNG\r\n\x1a\n",
        "content/blog-pipeline.jsonl": '{"id":"post-1"}\n',
        "content/drafts/post-1/article.md": "# Draft article\n",
        "content/drafts/post-1/assets/hero.jpg": b"\xff\xd8\xff\xe0",
        "content/assets/banner.png": b"\x89PNG\r\n\x1a\n",
        "audits/outcomes/summary.json": '{"ok":true}\n',
        "audits/statistics/latest.json": '{"ok":true}\n',
        "audits/tech-audit/latest.json": '{"ok":true}\n',
        "audits/tech-audit/runs/20260101/dump.json": '{"huge":true}\n',
        "audits/raw/evidence-20260101.json": '{"raw":true}\n',
        "audits/rendered/rendered-20260101.json": '{"rendered":true}\n',
        "audits/gsc/search-analytics/rows.json": '{"rows":[]}\n',
        "audits/crux/latest.json": '{"ok":true}\n',
        "audits/crux/crux-20260101.json": '{"old":true}\n',
        ".runtime/integrations/google.json": '{"secret":"nope"}\n',
        ".env": "API_KEY=secret\n",
        ".env.local": "LOCAL_KEY=secret\n",
    }
    for rel, content in files.items():
        target = project_dir / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(content, bytes):
            target.write_bytes(content)
        else:
            target.write_text(content, encoding="utf-8")


def test_default_project_is_rejected() -> None:
    default_dir = state.ROOT / state.DEFAULT_PROJECT_DIR
    status = project_backup.backup_status(default_dir)
    assert status["applicable"] is False
    assert status["status"] == "not_applicable"
    with pytest.raises(ValueError, match="projects/default"):
        project_backup.init_backup(default_dir)
    with pytest.raises(ValueError, match="reserved project id 'default'"):
        project_backup.clone_project("git@github.com:org/repo.git", "default")


def test_validate_remote_url_rejects_embedded_credentials_and_flags() -> None:
    with pytest.raises(ValueError, match="credentials"):
        project_backup.validate_remote_url("https://user:ghp_token@github.com/org/repo.git")
    with pytest.raises(ValueError, match="credentials"):
        project_backup.validate_remote_url("https://ghp_token@github.com/org/repo.git")
    with pytest.raises(ValueError, match="start with '-'"):
        project_backup.validate_remote_url("--upload-pack=sh")
    assert (
        project_backup.validate_remote_url("git@github.com:company/brand-seo.git")
        == "git@github.com:company/brand-seo.git"
    )
    assert (
        project_backup.validate_remote_url("https://github.com/company/brand-seo.git")
        == "https://github.com/company/brand-seo.git"
    )


def test_security_rules_block_forbidden_includes(tmp_path: Path) -> None:
    project_dir = tmp_path / "projects" / "acme"
    _init_project(project_dir)
    with pytest.raises(ValueError, match="forbidden"):
        project_backup.init_backup(project_dir, extra_includes=[".runtime/integrations/google.json"])
    with pytest.raises(ValueError, match="forbidden"):
        project_backup.init_backup(project_dir, extra_includes=[".env"])


def test_curated_scope_presets_and_user_gitignore_preserved(tmp_path: Path) -> None:
    project_dir = tmp_path / "projects" / "acme"
    _init_project(project_dir)
    _seed_sample_files(project_dir)
    (project_dir / ".gitignore").write_text("# user rule\nscratch/\n", encoding="utf-8")

    status = project_backup.init_backup(project_dir)
    assert status["initialized"] is True
    assert status["scope"]["profile"] == "curated"
    assert status["safety"]["runtime_ignored"] is True

    gi_text = (project_dir / ".gitignore").read_text(encoding="utf-8")
    assert "scratch/" in gi_text
    assert project_backup.MANAGED_BEGIN in gi_text
    assert project_backup.MANAGED_END in gi_text

    dry = project_backup.push_backup(project_dir, push=False, dry_run=True)
    changed = set(dry["changed_files"])
    # Check using full git ls-files preview since dry_run samples up to 30 paths
    listed = subprocess.run(
        ["git", "-C", str(project_dir), "ls-files", "--others", "--exclude-standard"],
        capture_output=True,
        text=True,
        check=True,
    )
    eligible = set(listed.stdout.splitlines())
    assert changed.issubset(eligible)

    for expected in (
        "project.json",
        ".seo-backup.json",
        "context/brand.md",
        "strategy/plan.md",
        "reports/2026_week_50_work_done.md",
        "content/blog-pipeline.jsonl",
        "content/drafts/post-1/article.md",
        "audits/outcomes/summary.json",
        "audits/statistics/latest.json",
        "audits/tech-audit/latest.json",
        "audits/crux/latest.json",
    ):
        assert expected in eligible, f"expected curated file missing: {expected}"

    for excluded in (
        ".runtime/integrations/google.json",
        ".env",
        ".env.local",
        "reports/evidence/raw-shot.png",
        "content/drafts/post-1/assets/hero.jpg",
        "content/assets/banner.png",
        "audits/tech-audit/runs/20260101/dump.json",
        "audits/raw/evidence-20260101.json",
        "audits/rendered/rendered-20260101.json",
        "audits/gsc/search-analytics/rows.json",
        "audits/crux/crux-20260101.json",
    ):
        assert excluded not in eligible, f"excluded file leaked into curated scope: {excluded}"

    # Preview reports-only without mutating saved config
    ro_preview = project_backup.preview_scope(
        project_dir,
        project_backup.normalize_scope(profile="reports-only"),
    )
    assert ro_preview["eligible_files"] < status["preview"]["eligible_files"]
    assert project_backup._load_config(project_dir)["scope"]["profile"] == "curated"

    # Switch to full scope and confirm raw audits + media become eligible, still excluding .runtime/.env
    updated = project_backup.update_scope(project_dir, profile="full")
    assert updated["backup"]["scope"]["profile"] == "full"
    listed_full = subprocess.run(
        ["git", "-C", str(project_dir), "ls-files", "--others", "--exclude-standard"],
        capture_output=True,
        text=True,
        check=True,
    )
    full_eligible = set(listed_full.stdout.splitlines())
    assert "audits/raw/evidence-20260101.json" in full_eligible
    assert "content/assets/banner.png" in full_eligible
    assert ".runtime/integrations/google.json" not in full_eligible
    assert ".env" not in full_eligible
    assert ".env.local" not in full_eligible


def test_end_to_end_push_clone_pull_prune_and_disconnect(tmp_path: Path) -> None:
    projects_root = tmp_path / "projects"
    remote_dir = _create_bare_remote(tmp_path / "remote.git")
    project_a = projects_root / "brand-a"
    _init_project(project_a, name="Brand A")
    _seed_sample_files(project_a)

    status = project_backup.init_backup(project_a, remote_url=str(remote_dir), branch="main")
    _configure_git_identity(project_a)
    assert status["configured"] is True

    verified = project_backup.verify_remote(project_a)
    assert verified["reachable"] is True

    pushed = project_backup.push_backup(project_a, message="Initial curated backup")
    assert pushed["committed"] is True
    assert pushed["pushed"] is True
    assert pushed["backup"]["changes"]["clean"] is True
    assert pushed["backup"]["timestamps"]["last_push_at"]

    # Clone into a second project directory under the same temp projects_root
    cloned = project_backup.clone_project(str(remote_dir), "brand-b", projects_root=projects_root, branch="main")
    assert cloned["ok"] is True
    assert cloned["validation"]["ok"] is True
    project_b = projects_root / "brand-b"
    assert (project_b / "reports/2026_week_50_work_done.md").is_file()
    assert not (project_b / ".runtime/integrations/google.json").exists()
    assert not (project_b / ".env").exists()

    # Make a change in brand-b and push
    _configure_git_identity(project_b)
    (project_b / "reports/2026_week_51_work_done.md").write_text("# Week 51\n", encoding="utf-8")
    push_b = project_backup.push_backup(project_b, message="Add week 51 report")
    assert push_b["pushed"] is True

    # Pull updates into brand-a
    pulled = project_backup.pull_backup(project_a)
    assert pulled["pulled"] is True
    assert (project_a / "reports/2026_week_51_work_done.md").is_file()

    # Narrow scope to reports-only and prune newly ignored tracked files without deleting them from disk
    pruned = project_backup.update_scope(project_a, profile="reports-only", prune_ignored=True)
    assert "content/blog-pipeline.jsonl" in pruned["pruned_files"]
    assert (project_a / "content/blog-pipeline.jsonl").is_file()

    # Oversized file blocks push
    big = project_a / "reports/huge.bin"
    big.write_bytes(b"0" * (2 * 1024 * 1024))
    project_backup.update_scope(project_a, max_file_mb=1)
    with pytest.raises(ValueError, match="exceed the 1 MB limit"):
        project_backup.push_backup(project_a, push=False)

    # Disconnect removes remote while preserving local files
    disc = project_backup.disconnect_backup(project_a)
    assert disc["backup"]["remote_url"] is None
    assert (project_a / "reports/2026_week_51_work_done.md").is_file()


def test_cli_backup_commands_and_doctor_check(tmp_path: Path, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch) -> None:
    projects_root = tmp_path / "projects"
    remote_dir = _create_bare_remote(tmp_path / "cli-remote.git")
    project_dir = projects_root / "cli-brand"
    _init_project(project_dir, name="CLI Brand")
    _seed_sample_files(project_dir)

    assert cli.main(["--project-dir", str(project_dir), "backup", "status", "--preview", "--json"]) == 0
    out = json.loads(capsys.readouterr().out)
    assert out["status"] == "not_configured"
    assert out["preview"]["eligible_files"] > 0

    assert (
        cli.main(
            [
                "--project-dir",
                str(project_dir),
                "backup",
                "init",
                "--remote",
                str(remote_dir),
                "--profile",
                "curated",
                "--json",
            ]
        )
        == 0
    )
    init_out = json.loads(capsys.readouterr().out)
    assert init_out["configured"] is True
    _configure_git_identity(project_dir)

    assert cli.main(["--project-dir", str(project_dir), "backup", "verify", "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["reachable"] is True

    assert cli.main(["--project-dir", str(project_dir), "backup", "push", "--dry-run", "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["dry_run"] is True

    assert cli.main(["--project-dir", str(project_dir), "backup", "push", "-m", "CLI backup", "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["pushed"] is True

    report = doctor.run_doctor(project_dir)
    backup_check = next(item for item in report["checks"] if item["name"] == "project_git_backup")
    assert backup_check["ok"] is True
    assert "curated" in backup_check["detail"]

    monkeypatch.setattr(state, "PROJECTS_ROOT", projects_root)
    assert cli.main(["backup", "clone", str(remote_dir), "--to-project", "cli-clone", "--json"]) == 0
    clone_out = json.loads(capsys.readouterr().out)
    assert clone_out["ok"] is True
    assert (projects_root / "cli-clone" / "project.json").is_file()


def test_ui_api_routes_for_git_backup(tmp_path: Path) -> None:
    projects_root = tmp_path / "projects"
    remote_dir = _create_bare_remote(tmp_path / "ui-remote.git")
    project_dir = projects_root / "ui-brand"
    _init_project(project_dir, name="UI Brand")
    _seed_sample_files(project_dir)

    app = create_app(projects_root=projects_root, runtime_dir=tmp_path / "runtime", watch_files=False)
    client = TestClient(app, base_url="http://127.0.0.1:8765")

    res = client.get("/api/v1/projects/ui-brand/integrations/git-backup?preview=true")
    assert res.status_code == 200
    assert res.json()["integration"]["status"] == "not_configured"
    assert res.json()["integration"]["preview"]["eligible_files"] > 0

    cfg = client.put(
        "/api/v1/projects/ui-brand/integrations/git-backup/config",
        json={"remote_url": str(remote_dir), "branch": "main", "profile": "curated"},
    )
    assert cfg.status_code == 200
    assert cfg.json()["integration"]["configured"] is True
    _configure_git_identity(project_dir)

    preview = client.post(
        "/api/v1/projects/ui-brand/integrations/git-backup/scope/preview",
        json={"profile": "reports-only"},
    )
    assert preview.status_code == 200
    assert preview.json()["preview"]["scope"]["profile"] == "reports-only"

    scope = client.put(
        "/api/v1/projects/ui-brand/integrations/git-backup/scope",
        json={"profile": "curated", "extra_excludes": ["reports/tmp/"]},
    )
    assert scope.status_code == 200
    assert "reports/tmp/" in scope.json()["integration"]["scope"]["extra_excludes"]

    verify = client.post("/api/v1/projects/ui-brand/integrations/git-backup/verify", json={})
    assert verify.status_code == 200
    assert verify.json()["reachable"] is True

    push = client.post(
        "/api/v1/projects/ui-brand/integrations/git-backup/push",
        json={"message": "UI backup commit", "push": True},
    )
    assert push.status_code == 200
    assert push.json()["committed"] is True
    assert push.json()["pushed"] is True

    pull = client.post("/api/v1/projects/ui-brand/integrations/git-backup/pull", json={})
    assert pull.status_code == 200
    assert pull.json()["pulled"] is True

    disc = client.delete("/api/v1/projects/ui-brand/integrations/git-backup/remote")
    assert disc.status_code == 200
    assert disc.json()["integration"]["remote_url"] is None


def test_sha256_object_format_explicit_and_auto_detect(tmp_path: Path) -> None:
    remote_dir = tmp_path / "sha256-remote.git"
    remote_dir.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["git", "init", "--bare", "--object-format=sha256", "-b", "main", str(remote_dir)],
        capture_output=True,
        text=True,
        check=True,
    )

    explicit_dir = tmp_path / "projects" / "explicit-sha256"
    _init_project(explicit_dir, name="Explicit SHA256")
    _seed_sample_files(explicit_dir)
    st_explicit = project_backup.init_backup(
        explicit_dir,
        remote_url=str(remote_dir),
        branch="main",
        object_format="sha256",
    )
    assert st_explicit["object_format"] == "sha256"
    _configure_git_identity(explicit_dir)
    pushed = project_backup.push_backup(explicit_dir, message="Initial sha256 backup")
    assert pushed["pushed"] is True

    auto_dir = tmp_path / "projects" / "auto-sha256"
    _init_project(auto_dir, name="Auto SHA256")
    _seed_sample_files(auto_dir)
    st_auto = project_backup.init_backup(
        auto_dir,
        remote_url=str(remote_dir),
        branch="main",
        object_format="auto",
    )
    assert st_auto["object_format"] == "sha256"



def test_managed_gitignore_excludes_staging_legacy_reviews_and_content_media(tmp_path: Path) -> None:
    project_dir = tmp_path / "projects" / "media-brand"
    _init_project(project_dir)

    curated_rules = project_backup.render_managed_gitignore(project_backup.normalize_scope(profile="curated"))
    assert "content/staging/" in curated_rules
    assert "content/reviews/" in curated_rules
    assert "content/pilots/" in curated_rules
    assert "content/**/*.png" in curated_rules
    assert "!content/assets/*.md" in curated_rules

    files = {
        "content/staging/hero-v3.png": b"\x89PNG\r\n\x1a\n",
        "content/staging/nested/draft.png": b"\x89PNG\r\n\x1a\n",
        "content/reviews/review-sheet.png": b"\x89PNG\r\n\x1a\n",
        "content/pilots/pilot-render.png": b"\x89PNG\r\n\x1a\n",
        "content/assets/banner.png": b"\x89PNG\r\n\x1a\n",
        "content/assets/image-guidelines.md": "# Guidelines\n",
        "content/stray-photo.jpg": b"\xff\xd8\xff\xe0",
        "content/drafts/post-1/article.md": "# Article\n",
        "context/image-guidelines.md": "# Guidelines\n",
    }
    for rel, content in files.items():
        target = project_dir / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(content, bytes):
            target.write_bytes(content)
        else:
            target.write_text(content, encoding="utf-8")

    project_backup.init_backup(project_dir, profile="curated")
    listed = subprocess.run(
        ["git", "-C", str(project_dir), "ls-files", "--others", "--exclude-standard"],
        capture_output=True,
        text=True,
        check=True,
    )
    eligible = set(listed.stdout.splitlines())

    for excluded in (
        "content/staging/hero-v3.png",
        "content/staging/nested/draft.png",
        "content/reviews/review-sheet.png",
        "content/pilots/pilot-render.png",
        "content/assets/banner.png",
        "content/stray-photo.jpg",
    ):
        assert excluded not in eligible, f"excluded media leaked into curated scope: {excluded}"

    for included in (
        "content/assets/image-guidelines.md",
        "content/drafts/post-1/article.md",
        "context/image-guidelines.md",
    ):
        assert included in eligible, f"expected curated file missing: {included}"

    # Opting into full/content_media later does not inherit baseline ignores,
    # while content/staging stays excluded in every profile.
    project_backup.update_scope(project_dir, profile="full")
    listed_full = subprocess.run(
        ["git", "-C", str(project_dir), "ls-files", "--others", "--exclude-standard"],
        capture_output=True,
        text=True,
        check=True,
    )
    full_eligible = set(listed_full.stdout.splitlines())
    assert "content/assets/banner.png" in full_eligible
    assert "content/reviews/review-sheet.png" in full_eligible
    assert "content/staging/hero-v3.png" not in full_eligible
    assert "content/staging/nested/draft.png" not in full_eligible


def test_push_enforces_max_total_mb_and_reports_payload_summary(tmp_path: Path) -> None:
    project_dir = tmp_path / "projects" / "payload-brand"
    _init_project(project_dir)
    status = project_backup.init_backup(project_dir, max_total_mb=1)
    assert status["scope"]["max_total_mb"] == 1
    _configure_git_identity(project_dir)

    chunk = "a" * (600 * 1024)
    for name in ("reports/part-one.md", "reports/part-two.md"):
        path = project_dir / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(chunk, encoding="utf-8")

    with pytest.raises(ValueError, match="total payload"):
        project_backup.push_backup(project_dir, push=False)

    pushed = project_backup.push_backup(project_dir, push=False, allow_large=True)
    assert pushed["committed"] is True
    payload = pushed["payload"]
    assert payload["file_count"] >= 2
    assert payload["total_bytes"] > 1024 * 1024
    assert payload["max_total_mb"] == 1
    assert any(item["path"] == "reports" and item["files"] >= 2 for item in payload["directories"])

    default_scope = project_backup.normalize_scope(profile="curated")
    assert default_scope["max_total_mb"] == project_backup.DEFAULT_MAX_TOTAL_MB == 25


def test_validate_warns_on_unmanaged_git_adhoc_content_and_stray_binaries(tmp_path: Path) -> None:
    project_dir = tmp_path / "projects" / "hygiene-brand"
    _init_project(project_dir)
    (project_dir / ".git").mkdir()
    (project_dir / "content/reviews").mkdir(parents=True)
    (project_dir / "content/reviews/candidate.png").write_bytes(b"\x89PNG" + b"0" * (2 * 1024 * 1024))
    (project_dir / "content/staging").mkdir(parents=True, exist_ok=True)
    (project_dir / "content/staging/pilot.png").write_bytes(b"\x89PNG" + b"0" * (2 * 1024 * 1024))

    result = project_backup.validate_project(project_dir)
    assert result["ok"] is True
    by_code = {issue["code"]: issue for issue in result["issues"]}
    assert by_code["project.backup_unmanaged"]["severity"] == "warning"
    assert by_code["content.adhoc_folder"]["path"] == "content/reviews"
    stray = by_code["content.stray_heavy_binary"]
    assert stray["severity"] == "warning"
    assert stray["path"] == "content/reviews/candidate.png"
    assert "content/staging/pilot.png" not in stray["message"]

    # Initializing the managed backup clears the unmanaged-repository warning.
    (project_dir / ".git").rmdir()
    project_backup.init_backup(project_dir)
    after = project_backup.validate_project(project_dir)
    assert "project.backup_unmanaged" not in {issue["code"] for issue in after["issues"]}
