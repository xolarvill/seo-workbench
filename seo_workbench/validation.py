from __future__ import annotations

from pathlib import Path
import os
from typing import Any

from seo_workbench.content_pipeline import validate_queue_item
from seo_workbench import geo_sheet, plans_board, search_updates, state


VALID_PROJECT_TYPES = {"shopify", "shopify-headless", "general", "existing", ""}
CONTENT_ALLOWED_DIRS = frozenset({"drafts", "reports", "assets", "staging", "uploads"})
STRAY_HEAVY_BINARY_BYTES = 1024 * 1024
STRAY_BINARY_SAMPLE_LIMIT = 10


def _issue(severity: str, code: str, message: str, path: str = "") -> dict[str, str]:
    result = {"severity": severity, "code": code, "message": message}
    if path:
        result["path"] = path
    return result


def validate_manifest(data: dict[str, Any], project_dir: Path) -> list[dict[str, str]]:
    issues: list[dict[str, str]] = []
    project = data.get("project")
    if not isinstance(project, dict):
        issues.append(_issue("error", "project.missing", "project must be an object"))
        project = {}

    project_type = project.get("type", "")
    if project_type not in VALID_PROJECT_TYPES:
        issues.append(_issue("error", "project.type", f"unknown project type: {project_type}"))

    for dirname in state.PROJECT_DIRS:
        try:
            runtime_dir = state.safe_project_path(project_dir, dirname)
        except ValueError as exc:
            issues.append(_issue("error", "project_dir.unsafe", str(exc), str(project_dir / dirname)))
            continue
        if not runtime_dir.exists():
            issues.append(_issue("warning", "project_dir.missing", f"missing runtime directory: {runtime_dir}"))

    content_queue = data.get("contentQueue", [])
    if content_queue is None:
        content_queue = []
    if not isinstance(content_queue, list):
        issues.append(_issue("error", "content_queue.shape", "contentQueue must be a list", "contentQueue"))
    else:
        seen_ids: set[str] = set()
        for index, item in enumerate(content_queue):
            location = f"contentQueue[{index}]"
            if not isinstance(item, dict):
                issues.append(_issue("error", "content_queue.item_shape", f"{location} must be an object", location))
                continue
            for error in validate_queue_item(item, location):
                issues.append(_issue("error", "content_queue.item", error, location))
            item_id = item.get("id")
            if isinstance(item_id, str) and item_id in seen_ids:
                issues.append(_issue("error", "content_queue.duplicate", f"duplicate content queue id: {item_id}", location))
            if isinstance(item_id, str):
                seen_ids.add(item_id)
    return issues


def _validate_workspace_hygiene(project_dir: Path) -> list[dict[str, str]]:
    """Warn about unmanaged backups, ad-hoc content folders, and stray heavy media."""
    issues: list[dict[str, str]] = []
    if project_dir.is_symlink() or not project_dir.is_dir():
        return issues

    git_path = project_dir / ".git"
    if git_path.exists() or git_path.is_symlink():
        config_path = project_dir / state.BACKUP_CONFIG_FILE
        gitignore_path = project_dir / ".gitignore"
        try:
            gitignore_text = gitignore_path.read_text(encoding="utf-8") if gitignore_path.is_file() else ""
        except OSError:
            gitignore_text = ""
        managed_markers = (
            state.MANAGED_GITIGNORE_BEGIN in gitignore_text and state.MANAGED_GITIGNORE_END in gitignore_text
        )
        if not config_path.is_file() or not managed_markers:
            issues.append(
                _issue(
                    "warning",
                    "project.backup_unmanaged",
                    "project has an unmanaged .git/ repository (missing .seo-backup.json or managed .gitignore markers); "
                    f"use ./seo --project {project_dir.name} backup instead of raw git init/add",
                    ".git",
                )
            )

    content_dir = project_dir / "content"
    if content_dir.is_dir() and not content_dir.is_symlink():
        try:
            children = sorted(content_dir.iterdir(), key=lambda item: item.name)
        except OSError:
            children = []
        for child in children:
            if child.is_dir() and not child.is_symlink() and child.name not in CONTENT_ALLOWED_DIRS:
                issues.append(
                    _issue(
                        "warning",
                        "content.adhoc_folder",
                        f"unexpected folder under content/: content/{child.name}/; "
                        "put intermediate media in content/staging/, accepted assets in content/assets/, "
                        "and editorial guidelines in context/",
                        f"content/{child.name}",
                    )
                )

    heavy: list[str] = []
    for current, dirnames, filenames in os.walk(project_dir, followlinks=False):
        current_path = Path(current)
        dirnames[:] = [
            name
            for name in dirnames
            if name not in {".git", ".runtime"} and not (current_path / name).is_symlink()
        ]
        for name in filenames:
            full = current_path / name
            if full.is_symlink():
                continue
            rel = full.relative_to(project_dir).as_posix()
            if rel.startswith(("content/staging/", "content/assets/")):
                continue
            if name.rsplit(".", 1)[-1].lower() not in state.BASELINE_MEDIA_EXTENSIONS:
                continue
            try:
                size = full.stat().st_size
            except OSError:
                continue
            if size >= STRAY_HEAVY_BINARY_BYTES:
                heavy.append(rel)
    if heavy:
        heavy.sort()
        sample = ", ".join(heavy[:STRAY_BINARY_SAMPLE_LIMIT])
        more = "" if len(heavy) <= STRAY_BINARY_SAMPLE_LIMIT else f" (+{len(heavy) - STRAY_BINARY_SAMPLE_LIMIT} more)"
        issues.append(
            _issue(
                "warning",
                "content.stray_heavy_binary",
                f"{len(heavy)} heavy binary file(s) (>= {STRAY_HEAVY_BINARY_BYTES // (1024 * 1024)} MB) outside "
                f"content/staging/ or content/assets/: {sample}{more}; move intermediate media to content/staging/",
                heavy[0],
            )
        )
    return issues


def validate_project(project_dir: Path) -> dict[str, Any]:
    issues: list[dict[str, str]] = []
    path = state.state_path(project_dir)
    try:
        data = state.load_state(project_dir)
    except FileNotFoundError:
        issues.append(_issue("error", "project.not_found", f"{path} not found; run init first", str(path)))
        return {"ok": False, "issues": issues}
    except Exception as exc:
        issues.append(_issue("error", "project.invalid_json", str(exc), str(path)))
        return {"ok": False, "issues": issues}

    issues.extend(validate_manifest(data, project_dir))
    issues.extend(_validate_workspace_hygiene(project_dir))
    geo_path = state.safe_project_path(project_dir, geo_sheet.STORE_PATH)
    if geo_path.exists():
        try:
            geo_data = state.read_json(geo_path)
        except (OSError, ValueError) as exc:
            issues.append(_issue("error", "geo_sheet.invalid_json", str(exc), geo_sheet.STORE_PATH))
        else:
            for problem in geo_sheet.validate_geo_sheet(geo_data):
                issues.append(_issue("error", "geo_sheet.invalid", problem, geo_sheet.STORE_PATH))
    plans_path = state.safe_project_path(project_dir, plans_board.STORE_PATH)
    if plans_path.exists():
        try:
            plans_data = state.read_json(plans_path)
        except (OSError, ValueError) as exc:
            issues.append(_issue("error", "plans_board.invalid_json", str(exc), plans_board.STORE_PATH))
        else:
            for problem in plans_board.validate_plans_board(plans_data):
                issues.append(_issue("error", "plans_board.invalid", problem, plans_board.STORE_PATH))
    updates_path = state.safe_project_path(project_dir, search_updates.STORE_PATH)
    if updates_path.exists():
        try:
            updates_data = state.read_json(updates_path)
        except (OSError, ValueError) as exc:
            issues.append(_issue("error", "search_updates.invalid_json", str(exc), search_updates.STORE_PATH))
        else:
            for problem in search_updates.validate_search_updates(updates_data):
                issues.append(_issue("error", "search_updates.invalid", problem, search_updates.STORE_PATH))
    return {"ok": not any(issue["severity"] == "error" for issue in issues), "issues": issues}
