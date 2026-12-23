"""Per-project independent Git cloud backup management.

Each named project under ``projects/<id>/`` can maintain its own isolated Git
repository, managed ``.gitignore`` scope, and portable ``.seo-backup.json``
manifest without touching the parent ``seo-workbench`` repository.

``projects/default`` is tracked by the main repository and is excluded from
backup initialization, push, pull, and clone mutations.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from seo_workbench import state
from seo_workbench.locks import project_lock
from seo_workbench.validation import validate_project
from seo_workbench_tools.files import atomic_write_text

BACKUP_CONFIG_FILE = state.BACKUP_CONFIG_FILE
RUNTIME_META_PATH = ".runtime/integrations/git-backup.json"
MANAGED_BEGIN = state.MANAGED_GITIGNORE_BEGIN
MANAGED_END = state.MANAGED_GITIGNORE_END
DEFAULT_BRANCH = "main"
DEFAULT_REMOTE = "origin"
DEFAULT_MAX_FILE_MB = 50
MIN_MAX_FILE_MB = 1
MAX_MAX_FILE_MB = 500
DEFAULT_MAX_TOTAL_MB = 25
MIN_MAX_TOTAL_MB = 1
MAX_MAX_TOTAL_MB = 2000
MEDIA_EXTENSIONS: tuple[str, ...] = state.BASELINE_MEDIA_EXTENSIONS
VALID_OBJECT_FORMATS: tuple[str, ...] = ("auto", "sha1", "sha256")
MAX_SAMPLE_PATHS = 30
MAX_OVERSIZED_REPORT = 50
SCHEMA_VERSION = "1.0"

CATEGORIES: tuple[dict[str, Any], ...] = (
    {
        "id": "core",
        "label": "Core project context",
        "description": "project.json, README.md, AGENTS.md, skills/, docs/, context/, strategy/, .gitignore, and .seo-backup.json.",
        "locked": True,
    },
    {
        "id": "reports",
        "label": "Reports & presentations",
        "description": "reports/ (weekly reports, HTML/MD reports, presentations; excludes reports/evidence/ unless media is enabled).",
        "locked": False,
    },
    {
        "id": "content_text",
        "label": "Content text & pipeline",
        "description": "content/blog-pipeline.jsonl, content/reports/, and text/markdown/HTML drafts (excludes heavy assets/originals).",
        "locked": False,
    },
    {
        "id": "curated_audits",
        "label": "Curated audits & metrics",
        "description": "Outcomes, statistics, keywords, pages, backlinks, metadata, publish, content-qc, gtm, audit markdowns, and latest*.json snapshots.",
        "locked": False,
    },
    {
        "id": "content_media",
        "label": "Media & binary assets",
        "description": "content/assets/, content/uploads/, draft assets/evidence folders, reports/evidence/, and draft binary/archive files.",
        "locked": False,
    },
    {
        "id": "raw_audits",
        "label": "Raw crawl & full audit dumps",
        "description": "audits/raw/, audits/rendered/, audits/browser/, audits/runs/, audits/content-portfolio/, audits/gsc/, and full timestamped histories.",
        "locked": False,
    },
)
CATEGORY_IDS: tuple[str, ...] = tuple(item["id"] for item in CATEGORIES)

PRESETS: dict[str, dict[str, bool]] = {
    "curated": {
        "core": True,
        "reports": True,
        "content_text": True,
        "curated_audits": True,
        "content_media": False,
        "raw_audits": False,
    },
    "reports-only": {
        "core": True,
        "reports": True,
        "content_text": False,
        "curated_audits": False,
        "content_media": False,
        "raw_audits": False,
    },
    "full": {
        "core": True,
        "reports": True,
        "content_text": True,
        "curated_audits": True,
        "content_media": True,
        "raw_audits": True,
    },
}
VALID_PROFILES: tuple[str, ...] = ("curated", "reports-only", "full", "custom")

_HARD_SAFETY_EXCLUSIONS: tuple[str, ...] = (
    ".runtime/",
    "**/.runtime/",
    ".env",
    ".env.*",
)
_NOISE_EXCLUSIONS: tuple[str, ...] = (
    ".DS_Store",
    "**/.DS_Store",
    "Thumbs.db",
    "*.tmp",
    "*.swp",
)
_BRANCH_PATTERN = re.compile(r"^[A-Za-z0-9._/-]{1,128}$")
_SCP_REMOTE_PATTERN = re.compile(r"^[A-Za-z0-9._-]+@[A-Za-z0-9._-]+:[A-Za-z0-9._~/@:-]+$")
_CURATED_LATEST_DIRS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("audits/tech-audit", ("latest.json", "latest-recrawl.json")),
    ("audits/crux", ("latest.json",)),
    ("audits/technology", ("latest.json",)),
    ("audits/performance", ("latest.json",)),
    ("audits/diffs", ("latest.json",)),
    ("audits/ga4", ("latest.json",)),
    ("audits/business-signals", ("latest.json",)),
    ("audits/shopify-orders", ("latest.json",)),
    ("audits/clarity", ("latest.json",)),
)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _derive_profile(categories: dict[str, bool]) -> str:
    for name, preset in PRESETS.items():
        if all(bool(categories.get(cid)) == bool(preset[cid]) for cid in CATEGORY_IDS):
            return name
    return "custom"


def _is_forbidden_path(rel_path: str) -> bool:
    normalized = rel_path.replace("\\", "/").lstrip("./")
    if not normalized:
        return False
    parts = [part for part in normalized.split("/") if part]
    if ".runtime" in parts:
        return True
    filename = parts[-1]
    if filename == ".env" or filename.startswith(".env."):
        return True
    return False


def _is_forbidden_pattern(pattern: str) -> bool:
    cleaned = pattern.strip().lstrip("!").replace("\\", "/").strip("/")
    if not cleaned:
        return False
    parts = [part for part in cleaned.split("/") if part]
    if ".runtime" in parts:
        return True
    if any(part == ".env" or part.startswith(".env.") for part in parts):
        return True
    return False


def _assert_no_forbidden_paths(paths: list[str], *, context: str = "backup") -> None:
    forbidden = sorted({path for path in paths if _is_forbidden_path(path)})
    if forbidden:
        sample = ", ".join(forbidden[:10])
        raise ValueError(
            f"Refusing {context}: forbidden runtime or environment file(s) detected: {sample}"
        )


def is_default_project(project_dir: Path) -> bool:
    target = project_dir.resolve(strict=False)
    default_abs = (state.ROOT / state.DEFAULT_PROJECT_DIR).resolve(strict=False)
    return target == default_abs


def _require_non_default_project(project_dir: Path) -> None:
    if is_default_project(project_dir):
        raise ValueError(
            "projects/default is tracked by the main seo-workbench repository; "
            "use a named project under projects/<id>/ for independent Git backup."
        )


def _require_project_dir(project_dir: Path) -> None:
    if project_dir.is_symlink():
        raise ValueError(f"project directory cannot be a symlink: {project_dir}")
    if not project_dir.is_dir():
        raise FileNotFoundError(f"project directory not found: {project_dir}")


def validate_remote_url(url: str) -> str:
    value = str(url or "").strip()
    if not value:
        raise ValueError("Remote repository URL is required.")
    if "\n" in value or "\r" in value or "\x00" in value:
        raise ValueError("Remote repository URL cannot contain control characters.")
    if value.startswith("-"):
        raise ValueError("Remote repository URL cannot start with '-'.")
    if any(ch.isspace() for ch in value) and not Path(value).exists():
        raise ValueError("Remote repository URL cannot contain whitespace.")

    lowered = value.lower()
    if lowered.startswith(("http://", "https://")):
        parts = urlsplit(value)
        if not parts.netloc:
            raise ValueError(f"Invalid HTTP(S) remote URL: {value}")
        if parts.username is not None or parts.password is not None:
            raise ValueError(
                "Do not embed credentials or tokens in the remote URL; "
                "configure SSH keys or a Git credential helper instead."
            )
        if not parts.path or parts.path == "/":
            raise ValueError(f"Remote repository URL must include a repository path: {value}")
        return value
    if lowered.startswith("ssh://"):
        parts = urlsplit(value)
        if not parts.hostname:
            raise ValueError(f"Invalid SSH remote URL: {value}")
        if parts.password is not None:
            raise ValueError("Do not embed passwords in SSH remote URLs.")
        return value
    if lowered.startswith("file://"):
        parts = urlsplit(value)
        if not parts.path:
            raise ValueError(f"Invalid file:// remote URL: {value}")
        return value
    if _SCP_REMOTE_PATTERN.fullmatch(value):
        return value
    candidate = Path(value).expanduser()
    if candidate.exists():
        return str(candidate.resolve())
    raise ValueError(
        "Unsupported remote URL. Use SSH (git@host:org/repo.git or ssh://...), "
        "HTTPS without embedded credentials, file://..., or an existing local bare repository path."
    )


def validate_branch_name(branch: str) -> str:
    value = str(branch or "").strip()
    if not value:
        raise ValueError("Branch name is required.")
    if value.startswith("-") or value.startswith("/") or value.endswith("/"):
        raise ValueError(f"Invalid branch name: {value}")
    if ".." in value or "//" in value or value.endswith(".lock") or "@{" in value:
        raise ValueError(f"Invalid branch name: {value}")
    if not _BRANCH_PATTERN.fullmatch(value):
        raise ValueError(f"Invalid branch name: {value}")
    return value


def _sanitize_patterns(patterns: list[str] | None, *, kind: str) -> list[str]:
    if not patterns:
        return []
    result: list[str] = []
    seen: set[str] = set()
    for raw in patterns:
        item = str(raw).replace("\r", "").replace("\n", "").strip()
        if not item or item.startswith("#"):
            continue
        if kind == "include":
            if item.startswith("!"):
                item = item[1:].strip()
            if not item:
                continue
            if _is_forbidden_pattern(item):
                raise ValueError(
                    f"Cannot include forbidden runtime or environment pattern: {item}"
                )
            normalized = item
        else:
            normalized = item
        if normalized not in seen:
            seen.add(normalized)
            result.append(normalized)
    return result


def normalize_scope(
    *,
    profile: str | None = None,
    categories: dict[str, bool] | None = None,
    extra_excludes: list[str] | None = None,
    extra_includes: list[str] | None = None,
    max_file_mb: int | None = None,
    max_total_mb: int | None = None,
    base: dict[str, Any] | None = None,
) -> dict[str, Any]:
    base_scope = base if isinstance(base, dict) else {}
    current_categories = dict(PRESETS["curated"])
    if isinstance(base_scope.get("categories"), dict):
        for cid in CATEGORY_IDS:
            if cid in base_scope["categories"]:
                current_categories[cid] = bool(base_scope["categories"][cid])

    if profile is not None:
        if profile not in VALID_PROFILES:
            raise ValueError(
                f"Unknown backup profile: {profile!r}. Choose from {', '.join(VALID_PROFILES)}."
            )
        if profile in PRESETS:
            current_categories = dict(PRESETS[profile])

    if categories is not None:
        unknown = [key for key in categories if key not in CATEGORY_IDS]
        if unknown:
            raise ValueError(
                f"Unknown backup category: {', '.join(sorted(unknown))}. "
                f"Choose from {', '.join(CATEGORY_IDS)}."
            )
        for key, value in categories.items():
            current_categories[key] = bool(value)

    current_categories["core"] = True
    derived_profile = _derive_profile(current_categories)
    if profile == "custom" and derived_profile != "custom":
        final_profile = "custom"
    else:
        final_profile = derived_profile

    excludes_raw = extra_excludes if extra_excludes is not None else list(base_scope.get("extra_excludes") or [])
    includes_raw = extra_includes if extra_includes is not None else list(base_scope.get("extra_includes") or [])
    excludes = _sanitize_patterns(excludes_raw, kind="exclude")
    includes = _sanitize_patterns(includes_raw, kind="include")

    limit_raw = max_file_mb if max_file_mb is not None else base_scope.get("max_file_mb", DEFAULT_MAX_FILE_MB)
    try:
        limit = int(limit_raw)
    except (TypeError, ValueError) as exc:
        raise ValueError("max_file_mb must be an integer.") from exc
    if limit < MIN_MAX_FILE_MB or limit > MAX_MAX_FILE_MB:
        raise ValueError(f"max_file_mb must be between {MIN_MAX_FILE_MB} and {MAX_MAX_FILE_MB}.")

    total_raw = max_total_mb if max_total_mb is not None else base_scope.get("max_total_mb", DEFAULT_MAX_TOTAL_MB)
    try:
        total_limit = int(total_raw)
    except (TypeError, ValueError) as exc:
        raise ValueError("max_total_mb must be an integer.") from exc
    if total_limit < MIN_MAX_TOTAL_MB or total_limit > MAX_MAX_TOTAL_MB:
        raise ValueError(f"max_total_mb must be between {MIN_MAX_TOTAL_MB} and {MAX_MAX_TOTAL_MB}.")

    return {
        "profile": final_profile,
        "categories": current_categories,
        "extra_excludes": excludes,
        "extra_includes": includes,
        "max_file_mb": limit,
        "max_total_mb": total_limit,
    }


def _default_config() -> dict[str, Any]:
    return {
        "schema_version": SCHEMA_VERSION,
        "branch": DEFAULT_BRANCH,
        "scope": normalize_scope(profile="curated"),
    }


def _load_config(project_dir: Path) -> dict[str, Any]:
    path = state.safe_project_path(project_dir, BACKUP_CONFIG_FILE)
    if not path.is_file():
        return _default_config()
    try:
        raw = state.read_json(path)
    except (OSError, ValueError):
        return _default_config()
    if not isinstance(raw, dict):
        return _default_config()
    branch_raw = str(raw.get("branch") or DEFAULT_BRANCH)
    try:
        branch = validate_branch_name(branch_raw)
    except ValueError:
        branch = DEFAULT_BRANCH
    scope_raw = raw.get("scope") if isinstance(raw.get("scope"), dict) else {}
    try:
        scope = normalize_scope(base=scope_raw)
    except ValueError:
        scope = normalize_scope(profile="curated")
    return {
        "schema_version": SCHEMA_VERSION,
        "branch": branch,
        "scope": scope,
    }


def _save_config(project_dir: Path, config: dict[str, Any]) -> None:
    path = state.safe_project_path(project_dir, BACKUP_CONFIG_FILE)
    state.write_json(path, config)


def _load_runtime_meta(project_dir: Path) -> dict[str, Any]:
    path = state.safe_project_path(project_dir, RUNTIME_META_PATH)
    if not path.is_file():
        return {}
    try:
        raw = state.read_json(path)
    except (OSError, ValueError):
        return {}
    return raw if isinstance(raw, dict) else {}


def _save_runtime_meta(project_dir: Path, updates: dict[str, Any]) -> None:
    path = state.safe_project_path(project_dir, RUNTIME_META_PATH)
    current = _load_runtime_meta(project_dir)
    current.update(updates)
    runtime_dir = state.safe_project_path(project_dir, ".runtime")
    integrations_dir = state.safe_project_path(project_dir, ".runtime/integrations")
    runtime_dir.mkdir(parents=True, exist_ok=True)
    runtime_dir.chmod(0o700)
    integrations_dir.mkdir(parents=True, exist_ok=True)
    integrations_dir.chmod(0o700)
    atomic_write_text(path, json.dumps(current, ensure_ascii=False, indent=2) + "\n", mode=0o600)


def _clear_runtime_meta(project_dir: Path) -> None:
    path = state.safe_project_path(project_dir, RUNTIME_META_PATH)
    if path.exists():
        path.unlink()


def render_managed_gitignore(scope: dict[str, Any]) -> str:
    categories = scope["categories"]
    lines: list[str] = [
        MANAGED_BEGIN,
        f"# Profile: {scope['profile']} (edit via ./seo backup scope or the Web UI)",
        "",
        "# Mandatory security exclusions (credentials and runtime state)",
        *_HARD_SAFETY_EXCLUSIONS,
        "",
        "# OS and temporary files",
        *_NOISE_EXCLUSIONS,
    ]

    reports = bool(categories.get("reports"))
    content_text = bool(categories.get("content_text"))
    content_media = bool(categories.get("content_media"))
    curated_audits = bool(categories.get("curated_audits"))
    raw_audits = bool(categories.get("raw_audits"))

    lines.append("")
    lines.append("# Category rules")
    # Step-by-step intermediate media (raw AI image masters, pilots, review
    # sheets, temporary downloads) is a human-browsable local workspace and is
    # never swept into Git, even under the full profile. Extra includes placed
    # later can opt individual paths back in because the parent directory stays
    # traversable.
    lines.append("content/staging/*")
    if not reports:
        lines.append("reports/")
    elif not content_media:
        lines.append("reports/evidence/")

    if not content_text and not content_media:
        lines.append("content/")
    elif content_text and not content_media:
        lines.extend(
            [
                "content/assets/*",
                "!content/assets/*.md",
                "content/uploads/",
                "content/reviews/",
                "content/pilots/",
                "content/drafts/**/assets/",
                "content/drafts/**/evidence/",
                *(f"content/**/*.{ext}" for ext in MEDIA_EXTENSIONS),
            ]
        )
    elif not content_text and content_media:
        lines.extend(
            [
                "content/*.jsonl",
                "content/reports/",
                "content/drafts/**/*.md",
                "content/drafts/**/*.html",
                "content/drafts/**/*.txt",
            ]
        )

    if not curated_audits and not raw_audits:
        lines.append("audits/")
    elif curated_audits and not raw_audits:
        lines.extend(
            [
                "audits/raw/",
                "audits/rendered/",
                "audits/browser/",
                "audits/runs/",
                "audits/content-portfolio/",
                "audits/gsc/",
            ]
        )
        for dirname, keeps in _CURATED_LATEST_DIRS:
            lines.append(f"{dirname}/*")
            for keep in keeps:
                lines.append(f"!{dirname}/{keep}")
    elif not curated_audits and raw_audits:
        lines.extend(
            [
                "audits/*.md",
                "audits/outcomes/",
                "audits/statistics/",
                "audits/keywords/",
                "audits/pages/",
                "audits/backlinks/",
                "audits/content-qc/",
                "audits/publish/",
                "audits/metadata/",
                "audits/gtm/",
            ]
        )

    extra_excludes = scope.get("extra_excludes") or []
    if extra_excludes:
        lines.append("")
        lines.append("# Custom excludes")
        lines.extend(extra_excludes)

    extra_includes = scope.get("extra_includes") or []
    if extra_includes:
        lines.append("")
        lines.append("# Custom includes")
        lines.extend(f"!{pattern}" for pattern in extra_includes)

    lines.extend(
        [
            "",
            "# Non-overridable security boundary",
            *_HARD_SAFETY_EXCLUSIONS,
            MANAGED_END,
        ]
    )
    return "\n".join(lines) + "\n"


def _strip_baseline_block(text: str) -> str:
    start = text.find(state.BASELINE_GITIGNORE_BEGIN)
    if start == -1:
        return text
    end = text.find(state.BASELINE_GITIGNORE_END, start)
    if end == -1:
        return text
    end_after = end + len(state.BASELINE_GITIGNORE_END)
    if end_after < len(text) and text[end_after] == "\n":
        end_after += 1
    before = text[:start].rstrip("\n")
    after = text[end_after:].lstrip("\n")
    if before and after:
        return before + "\n\n" + after
    return before or after


def _extract_user_gitignore_parts(existing: str) -> tuple[str, str]:
    existing = _strip_baseline_block(existing)
    start = existing.find(MANAGED_BEGIN)
    if start == -1:
        return existing, ""
    end = existing.find(MANAGED_END, start)
    if end == -1:
        return existing[:start], ""
    end_after = end + len(MANAGED_END)
    if end_after < len(existing) and existing[end_after] == "\n":
        end_after += 1
    return existing[:start], existing[end_after:]


def _write_managed_gitignore(project_dir: Path, scope: dict[str, Any]) -> Path:
    gitignore_path = state.safe_project_path(project_dir, ".gitignore")
    existing = gitignore_path.read_text(encoding="utf-8") if gitignore_path.is_file() else ""
    before, after = _extract_user_gitignore_parts(existing)
    managed = render_managed_gitignore(scope)
    parts: list[str] = []
    if before.strip():
        parts.append(before.rstrip("\n") + "\n\n")
    parts.append(managed)
    if after.strip():
        parts.append("\n" + after.lstrip("\n"))
    atomic_write_text(gitignore_path, "".join(parts))
    return gitignore_path


def _ensure_safety_gitignore(project_dir: Path, scope: dict[str, Any]) -> None:
    gitignore_path = state.safe_project_path(project_dir, ".gitignore")
    if not gitignore_path.is_file():
        _write_managed_gitignore(project_dir, scope)
        return
    content = gitignore_path.read_text(encoding="utf-8")
    if MANAGED_BEGIN not in content or MANAGED_END not in content:
        _write_managed_gitignore(project_dir, scope)


def _git_available() -> bool:
    return shutil.which("git") is not None


def _run_git(
    project_dir: Path,
    args: list[str],
    *,
    require_repo: bool = True,
    timeout: float = 30.0,
    env_overrides: dict[str, str] | None = None,
    cwd: Path | None = None,
) -> subprocess.CompletedProcess[str]:
    git_bin = shutil.which("git")
    if not git_bin:
        raise RuntimeError("Git executable was not found on PATH.")
    if require_repo and not (project_dir / ".git").exists():
        raise RuntimeError(f"Git backup is not initialized for {project_dir}.")

    env = os.environ.copy()
    env["GIT_CEILING_DIRECTORIES"] = str(project_dir.parent.resolve(strict=False))
    env["GIT_TERMINAL_PROMPT"] = "0"
    if require_repo:
        env["GIT_DIR"] = str((project_dir / ".git").resolve(strict=False))
        env["GIT_WORK_TREE"] = str(project_dir.resolve(strict=False))
    if env_overrides:
        env.update(env_overrides)

    try:
        return subprocess.run(
            [git_bin, *args],
            cwd=str((cwd or project_dir).resolve(strict=False)),
            env=env,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError(f"Git command timed out after {int(timeout)}s: git {' '.join(args[:2])}") from exc


def _git_error_text(completed: subprocess.CompletedProcess[str], fallback: str) -> str:
    text = (completed.stderr or completed.stdout or "").strip()
    return text or fallback


def _get_object_format(project_dir: Path) -> str | None:
    if not (project_dir / ".git").exists():
        return None
    completed = _run_git(project_dir, ["rev-parse", "--show-object-format"], timeout=10)
    if completed.returncode == 0:
        fmt = completed.stdout.strip().lower()
        if fmt in {"sha1", "sha256"}:
            return fmt
    return None


def _detect_remote_object_format(project_dir: Path, remote_url: str) -> str | None:
    """Detect whether a remote repository uses sha1 or sha256 (best-effort)."""
    try:
        completed = _run_git(
            project_dir,
            ["ls-remote", remote_url],
            require_repo=False,
            timeout=10,
            env_overrides={"GIT_TRACE_PACKET": "1"},
        )
    except RuntimeError:
        return None
    if completed.returncode != 0:
        return None
    if "object-format=sha256" in (completed.stderr or ""):
        return "sha256"
    for line in (completed.stdout or "").splitlines():
        parts = line.split("\t", 1)
        if parts and len(parts[0].strip()) == 64:
            return "sha256"
    return "sha1"


def _get_remote_url(project_dir: Path) -> str | None:
    if not (project_dir / ".git").exists():
        return None
    completed = _run_git(project_dir, ["remote", "get-url", DEFAULT_REMOTE], timeout=10)
    if completed.returncode != 0:
        return None
    url = completed.stdout.strip()
    return url or None


def _get_current_branch(project_dir: Path, fallback: str) -> str:
    if not (project_dir / ".git").exists():
        return fallback
    completed = _run_git(project_dir, ["symbolic-ref", "--short", "-q", "HEAD"], timeout=10)
    if completed.returncode == 0 and completed.stdout.strip():
        return completed.stdout.strip()
    return fallback


def _parse_porcelain_z(raw: str) -> list[dict[str, str]]:
    if not raw:
        return []
    tokens = raw.split("\x00")
    entries: list[dict[str, str]] = []
    idx = 0
    while idx < len(tokens):
        token = tokens[idx]
        idx += 1
        if not token or len(token) < 4:
            continue
        x_code = token[0]
        y_code = token[1]
        path = token[3:]
        if x_code in {"R", "C"} and idx < len(tokens):
            # Rename/copy entries carry the source path as the next NUL token.
            idx += 1
        entries.append({"x": x_code, "y": y_code, "path": path})
    return entries


def _read_changes(project_dir: Path) -> dict[str, Any]:
    completed = _run_git(project_dir, ["status", "--porcelain=v1", "-z", "-uall"], timeout=20)
    if completed.returncode != 0:
        return {"clean": True, "staged": 0, "modified": 0, "untracked": 0, "total": 0, "sample": [], "_entries": []}
    entries = _parse_porcelain_z(completed.stdout)
    staged = 0
    modified = 0
    untracked = 0
    sample: list[str] = []
    for entry in entries:
        x_code = entry["x"]
        y_code = entry["y"]
        if x_code == "?" and y_code == "?":
            untracked += 1
        else:
            if x_code != " ":
                staged += 1
            if y_code != " ":
                modified += 1
        if len(sample) < MAX_SAMPLE_PATHS:
            sample.append(entry["path"])
    total = len(entries)
    return {
        "clean": total == 0,
        "staged": staged,
        "modified": modified,
        "untracked": untracked,
        "total": total,
        "sample": sample,
        "_entries": entries,
    }


def _read_sync(project_dir: Path) -> dict[str, Any]:
    head_commit: str | None = None
    head_subject: str | None = None
    head_committed_at: str | None = None
    log = _run_git(project_dir, ["log", "-1", "--format=%h%x1f%s%x1f%cI"], timeout=10)
    if log.returncode == 0 and log.stdout.strip():
        parts = log.stdout.strip().split("\x1f", 2)
        if len(parts) == 3:
            head_commit, head_subject, head_committed_at = parts[0], parts[1], parts[2]

    has_upstream = False
    ahead = 0
    behind = 0
    upstream = _run_git(
        project_dir,
        ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"],
        timeout=10,
    )
    if upstream.returncode == 0 and upstream.stdout.strip():
        fields = upstream.stdout.strip().split()
        if len(fields) == 2:
            try:
                ahead = int(fields[0])
                behind = int(fields[1])
                has_upstream = True
            except ValueError:
                pass

    return {
        "ahead": ahead,
        "behind": behind,
        "has_upstream": has_upstream,
        "head_commit": head_commit,
        "head_subject": head_subject,
        "head_committed_at": head_committed_at,
    }


def _read_safety(project_dir: Path) -> dict[str, Any]:
    tracked_completed = _run_git(project_dir, ["ls-files", "-z"], timeout=15)
    tracked_paths = [p for p in tracked_completed.stdout.split("\x00") if p] if tracked_completed.returncode == 0 else []
    forbidden_tracked = sorted({p for p in tracked_paths if _is_forbidden_path(p)})

    ignored_tracked_completed = _run_git(project_dir, ["ls-files", "-c", "-i", "--exclude-standard", "-z"], timeout=15)
    tracked_ignored = (
        [p for p in ignored_tracked_completed.stdout.split("\x00") if p]
        if ignored_tracked_completed.returncode == 0
        else []
    )

    check_runtime = _run_git(project_dir, ["check-ignore", "-q", ".runtime/probe"], timeout=10)
    runtime_ignored = check_runtime.returncode == 0

    return {
        "runtime_ignored": runtime_ignored,
        "forbidden_tracked": forbidden_tracked[:MAX_SAMPLE_PATHS],
        "tracked_ignored_count": len(tracked_ignored),
        "tracked_ignored_sample": tracked_ignored[:MAX_SAMPLE_PATHS],
    }


def _classify_path(rel_path: str) -> str:
    norm = rel_path.replace("\\", "/")
    if norm.startswith("reports/evidence/"):
        return "content_media"
    if norm.startswith("reports/"):
        return "reports"
    if norm.startswith("content/staging/"):
        return "content_media"
    if norm.startswith(("content/assets/", "content/uploads/", "content/reviews/", "content/pilots/")):
        if norm.startswith("content/assets/") and norm.lower().endswith(".md"):
            return "content_text"
        return "content_media"
    if norm.startswith("content/drafts/"):
        parts = norm.split("/")
        if "assets" in parts or "evidence" in parts:
            return "content_media"
        if norm.rsplit(".", 1)[-1].lower() in MEDIA_EXTENSIONS:
            return "content_media"
        return "content_text"
    if norm.startswith("content/"):
        if norm.rsplit(".", 1)[-1].lower() in MEDIA_EXTENSIONS:
            return "content_media"
        return "content_text"
    if norm.startswith("audits/"):
        if norm.startswith(
            ("audits/raw/", "audits/rendered/", "audits/browser/", "audits/runs/", "audits/content-portfolio/", "audits/gsc/")
        ):
            return "raw_audits"
        for dirname, keeps in _CURATED_LATEST_DIRS:
            prefix = f"{dirname}/"
            if norm.startswith(prefix):
                rest = norm[len(prefix) :]
                if rest in keeps:
                    return "curated_audits"
                return "raw_audits"
        return "curated_audits"
    return "core"


def _walk_project_files(project_dir: Path) -> dict[str, int]:
    files: dict[str, int] = {}
    root = project_dir.resolve(strict=False)
    for current, dirnames, filenames in os.walk(root, followlinks=False):
        dirnames[:] = [d for d in dirnames if d != ".git" and not (Path(current) / d).is_symlink()]
        current_path = Path(current)
        for name in filenames:
            full = current_path / name
            if full.is_symlink():
                continue
            try:
                size = full.stat().st_size
            except OSError:
                continue
            rel = full.relative_to(root).as_posix()
            files[rel] = size
    return files


def _find_oversized_files(project_dir: Path, rel_paths: list[str], max_file_mb: int) -> list[dict[str, Any]]:
    threshold = max_file_mb * 1024 * 1024
    oversized: list[dict[str, Any]] = []
    seen: set[str] = set()
    for rel in rel_paths:
        if rel in seen:
            continue
        seen.add(rel)
        try:
            full = state.safe_project_path(project_dir, rel)
        except ValueError:
            continue
        if not full.is_file() or full.is_symlink():
            continue
        try:
            size = full.stat().st_size
        except OSError:
            continue
        if size > threshold:
            oversized.append(
                {
                    "path": rel,
                    "size_bytes": size,
                    "size_mb": round(size / (1024 * 1024), 2),
                }
            )
    oversized.sort(key=lambda item: item["size_bytes"], reverse=True)
    return oversized[:MAX_OVERSIZED_REPORT]


def _summarize_payload(project_dir: Path, rel_paths: list[str]) -> dict[str, Any]:
    """Directory size/count breakdown for the files about to be committed."""
    total_bytes = 0
    file_count = 0
    buckets: dict[str, dict[str, Any]] = {}
    seen: set[str] = set()
    for rel in rel_paths:
        if rel in seen:
            continue
        seen.add(rel)
        try:
            full = state.safe_project_path(project_dir, rel)
        except ValueError:
            continue
        if not full.is_file() or full.is_symlink():
            continue
        try:
            size = full.stat().st_size
        except OSError:
            continue
        file_count += 1
        total_bytes += size
        directory = rel.split("/", 1)[0] if "/" in rel else "(root)"
        bucket = buckets.setdefault(directory, {"path": directory, "files": 0, "bytes": 0})
        bucket["files"] += 1
        bucket["bytes"] += size
    breakdown = sorted(buckets.values(), key=lambda item: item["bytes"], reverse=True)
    for bucket in breakdown:
        bucket["size_mb"] = round(bucket["bytes"] / (1024 * 1024), 2)
    return {
        "file_count": file_count,
        "total_bytes": total_bytes,
        "total_mb": round(total_bytes / (1024 * 1024), 2),
        "directories": breakdown,
    }


def _total_payload_error(payload: dict[str, Any], limit_mb: int) -> str:
    return (
        f"Backup blocked: total payload {payload['total_mb']} MB across {payload['file_count']} file(s) "
        f"exceeds the {limit_mb} MB max_total_mb limit. Exclude heavy files in backup scope, "
        "route intermediate media to content/staging/, or pass --allow-large."
    )


def _eligible_files_with_candidate_scope(project_dir: Path, scope: dict[str, Any]) -> set[str]:
    gitignore_path = state.safe_project_path(project_dir, ".gitignore")
    existing = gitignore_path.read_text(encoding="utf-8") if gitignore_path.is_file() else ""
    before, after = _extract_user_gitignore_parts(existing)
    candidate_rules = "\n".join(
        part for part in (before.strip("\n"), render_managed_gitignore(scope).strip("\n"), after.strip("\n")) if part
    ) + "\n"

    with tempfile.TemporaryDirectory(prefix="seo-backup-preview-") as tmp_dir:
        tmp_path = Path(tmp_dir)
        git_init = _run_git(
            project_dir,
            ["init", "-q"],
            require_repo=False,
            timeout=15,
            env_overrides={"GIT_DIR": str(tmp_path), "GIT_WORK_TREE": str(project_dir.resolve(strict=False))},
            cwd=tmp_path,
        )
        if git_init.returncode != 0:
            raise RuntimeError(_git_error_text(git_init, "Unable to evaluate backup scope preview."))
        exclude_file = tmp_path / "candidate.exclude"
        exclude_file.write_text(candidate_rules, encoding="utf-8")
        listed = _run_git(
            project_dir,
            ["ls-files", "--others", "-z", "--exclude=.git", f"--exclude-from={exclude_file}"],
            require_repo=False,
            timeout=30,
            env_overrides={"GIT_DIR": str(tmp_path), "GIT_WORK_TREE": str(project_dir.resolve(strict=False))},
            cwd=project_dir,
        )
        if listed.returncode != 0:
            raise RuntimeError(_git_error_text(listed, "Unable to list files for backup scope preview."))
        return {p for p in listed.stdout.split("\x00") if p and not _is_forbidden_path(p)}


def preview_scope(project_dir: Path, scope: dict[str, Any] | None = None) -> dict[str, Any]:
    _require_project_dir(project_dir)
    config = _load_config(project_dir)
    effective_scope = normalize_scope(base=scope) if scope is not None else config["scope"]
    all_files = _walk_project_files(project_dir)

    if scope is None and (project_dir / ".git").exists() and _git_available():
        completed = _run_git(
            project_dir,
            ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
            timeout=30,
        )
        if completed.returncode == 0:
            eligible = {p for p in completed.stdout.split("\x00") if p and p in all_files and not _is_forbidden_path(p)}
        else:
            eligible = _eligible_files_with_candidate_scope(project_dir, effective_scope)
    elif _git_available():
        eligible = {p for p in _eligible_files_with_candidate_scope(project_dir, effective_scope) if p in all_files}
    else:
        eligible = set()

    breakdown: dict[str, dict[str, Any]] = {
        item["id"]: {
            "id": item["id"],
            "label": item["label"],
            "enabled": bool(effective_scope["categories"].get(item["id"])),
            "eligible_files": 0,
            "eligible_bytes": 0,
            "ignored_files": 0,
            "ignored_bytes": 0,
        }
        for item in CATEGORIES
    }
    eligible_bytes = 0
    ignored_files = 0
    ignored_bytes = 0
    for rel, size in all_files.items():
        bucket = breakdown[_classify_path(rel)]
        if rel in eligible:
            eligible_bytes += size
            bucket["eligible_files"] += 1
            bucket["eligible_bytes"] += size
        else:
            ignored_files += 1
            ignored_bytes += size
            bucket["ignored_files"] += 1
            bucket["ignored_bytes"] += size

    oversized = _find_oversized_files(project_dir, sorted(eligible), int(effective_scope["max_file_mb"]))
    return {
        "scope": effective_scope,
        "eligible_files": len(eligible),
        "eligible_bytes": eligible_bytes,
        "ignored_files": ignored_files,
        "ignored_bytes": ignored_bytes,
        "oversized_files": oversized,
        "category_breakdown": list(breakdown.values()),
    }


def backup_status(project_dir: Path, *, include_preview: bool = False) -> dict[str, Any]:
    applicable = not is_default_project(project_dir)
    git_ok = _git_available()
    initialized = applicable and project_dir.is_dir() and (project_dir / ".git").exists()
    config = _load_config(project_dir) if project_dir.is_dir() else _default_config()
    meta = _load_runtime_meta(project_dir) if applicable and project_dir.is_dir() else {}

    remote_url: str | None = None
    object_format: str | None = None
    branch = config["branch"]
    changes = {"clean": True, "staged": 0, "modified": 0, "untracked": 0, "total": 0, "sample": []}
    sync = {
        "ahead": 0,
        "behind": 0,
        "has_upstream": False,
        "head_commit": None,
        "head_subject": None,
        "head_committed_at": None,
    }
    safety = {
        "runtime_ignored": True,
        "forbidden_tracked": [],
        "tracked_ignored_count": 0,
        "tracked_ignored_sample": [],
    }

    if initialized and git_ok:
        remote_url = _get_remote_url(project_dir)
        object_format = _get_object_format(project_dir)
        branch = _get_current_branch(project_dir, config["branch"])
        raw_changes = _read_changes(project_dir)
        raw_changes.pop("_entries", None)
        changes = raw_changes
        sync = _read_sync(project_dir)
        safety = _read_safety(project_dir)

    configured = bool(initialized and remote_url)
    if not applicable:
        status = "not_applicable"
    elif not git_ok:
        status = "git_missing"
    elif not initialized:
        status = "not_configured"
    elif safety["forbidden_tracked"] or not safety["runtime_ignored"] or safety["tracked_ignored_count"] > 0:
        status = "warning"
    elif not configured:
        status = "local_only"
    elif not changes["clean"] or sync["ahead"] > 0 or sync["behind"] > 0:
        status = "needs_sync"
    else:
        status = "ready"

    payload: dict[str, Any] = {
        "access": "local_only",
        "applicable": applicable,
        "status": status,
        "git_available": git_ok,
        "initialized": initialized,
        "configured": configured,
        "remote_name": DEFAULT_REMOTE,
        "remote_url": remote_url,
        "object_format": object_format,
        "branch": branch,
        "scope": config["scope"],
        "categories": list(CATEGORIES),
        "presets": list(VALID_PROFILES),
        "changes": changes,
        "sync": sync,
        "safety": safety,
        "timestamps": {
            "last_verified_at": meta.get("last_verified_at"),
            "last_push_at": meta.get("last_push_at"),
            "last_pull_at": meta.get("last_pull_at"),
            "last_error": meta.get("last_error"),
        },
        "security": {
            "forced_exclusions": list(_HARD_SAFETY_EXCLUSIONS),
            "credential_storage": "external_git_config",
        },
    }
    if include_preview and applicable and project_dir.is_dir():
        payload["preview"] = preview_scope(project_dir)
    return payload


def _init_git_repo(project_dir: Path, branch: str, object_format: str | None = None) -> None:
    args = ["init", "-b", branch]
    if object_format in {"sha1", "sha256"}:
        args.append(f"--object-format={object_format}")
    completed = _run_git(
        project_dir,
        args,
        require_repo=False,
        timeout=20,
    )
    if completed.returncode != 0:
        fallback_args = ["init"]
        if object_format in {"sha1", "sha256"}:
            fallback_args.append(f"--object-format={object_format}")
        fallback = _run_git(project_dir, fallback_args, require_repo=False, timeout=20)
        if fallback.returncode != 0:
            raise RuntimeError(_git_error_text(fallback, "Failed to initialize Git repository."))
        _run_git(project_dir, ["symbolic-ref", "HEAD", f"refs/heads/{branch}"], require_repo=True, timeout=10)


def _set_remote(project_dir: Path, remote_url: str) -> None:
    existing = _get_remote_url(project_dir)
    if existing is None:
        completed = _run_git(project_dir, ["remote", "add", DEFAULT_REMOTE, remote_url], timeout=10)
    else:
        completed = _run_git(project_dir, ["remote", "set-url", DEFAULT_REMOTE, remote_url], timeout=10)
    if completed.returncode != 0:
        raise RuntimeError(_git_error_text(completed, f"Failed to configure remote {DEFAULT_REMOTE}."))


def init_backup(
    project_dir: Path,
    *,
    remote_url: str | None = None,
    branch: str = DEFAULT_BRANCH,
    profile: str | None = None,
    categories: dict[str, bool] | None = None,
    extra_excludes: list[str] | None = None,
    extra_includes: list[str] | None = None,
    max_file_mb: int | None = None,
    max_total_mb: int | None = None,
    object_format: str = "auto",
) -> dict[str, Any]:
    _require_non_default_project(project_dir)
    _require_project_dir(project_dir)
    if object_format not in VALID_OBJECT_FORMATS:
        raise ValueError(
            f"Unsupported object_format: {object_format!r}. Choose from {', '.join(VALID_OBJECT_FORMATS)}."
        )
    valid_branch = validate_branch_name(branch)
    valid_remote = validate_remote_url(remote_url) if remote_url is not None and remote_url.strip() else None

    with project_lock(project_dir):
        existing_cfg = _load_config(project_dir)
        has_scope_input = any(
            item is not None for item in (profile, categories, extra_excludes, extra_includes, max_file_mb, max_total_mb)
        )
        scope = normalize_scope(
            profile=profile if profile is not None else (None if (project_dir / BACKUP_CONFIG_FILE).is_file() else "curated"),
            categories=categories,
            extra_excludes=extra_excludes,
            extra_includes=extra_includes,
            max_file_mb=max_file_mb,
            max_total_mb=max_total_mb,
            base=existing_cfg["scope"] if has_scope_input or (project_dir / BACKUP_CONFIG_FILE).is_file() else None,
        )
        if not (project_dir / ".git").exists():
            resolved_format: str | None
            if object_format == "auto":
                resolved_format = (
                    _detect_remote_object_format(project_dir, valid_remote)
                    if valid_remote is not None
                    else None
                )
            else:
                resolved_format = object_format
            _init_git_repo(project_dir, valid_branch, object_format=resolved_format)
        else:
            head_check = _run_git(project_dir, ["rev-parse", "--verify", "HEAD"], timeout=10)
            if head_check.returncode != 0:
                _run_git(
                    project_dir,
                    ["symbolic-ref", "HEAD", f"refs/heads/{valid_branch}"],
                    timeout=10,
                )
        if valid_remote is not None:
            _set_remote(project_dir, valid_remote)
        config = {"schema_version": SCHEMA_VERSION, "branch": valid_branch, "scope": scope}
        _save_config(project_dir, config)
        _write_managed_gitignore(project_dir, scope)
    return backup_status(project_dir, include_preview=True)


def update_scope(
    project_dir: Path,
    *,
    profile: str | None = None,
    categories: dict[str, bool] | None = None,
    extra_excludes: list[str] | None = None,
    extra_includes: list[str] | None = None,
    max_file_mb: int | None = None,
    max_total_mb: int | None = None,
    prune_ignored: bool = False,
) -> dict[str, Any]:
    _require_non_default_project(project_dir)
    _require_project_dir(project_dir)

    pruned_files: list[str] = []
    with project_lock(project_dir):
        config = _load_config(project_dir)
        scope = normalize_scope(
            profile=profile,
            categories=categories,
            extra_excludes=extra_excludes,
            extra_includes=extra_includes,
            max_file_mb=max_file_mb,
            max_total_mb=max_total_mb,
            base=config["scope"],
        )
        config["scope"] = scope
        _save_config(project_dir, config)
        _write_managed_gitignore(project_dir, scope)

        if prune_ignored and (project_dir / ".git").exists():
            listed = _run_git(project_dir, ["ls-files", "-c", "-i", "--exclude-standard", "-z"], timeout=20)
            if listed.returncode == 0:
                ignored_tracked = [p for p in listed.stdout.split("\x00") if p]
                for offset in range(0, len(ignored_tracked), 200):
                    batch = ignored_tracked[offset : offset + 200]
                    rm = _run_git(project_dir, ["rm", "--cached", "--", *batch], timeout=30)
                    if rm.returncode != 0:
                        raise RuntimeError(_git_error_text(rm, "Failed to untrack ignored files."))
                pruned_files = ignored_tracked

    return {
        "ok": True,
        "pruned_files": pruned_files,
        "backup": backup_status(project_dir, include_preview=True),
    }


def verify_remote(project_dir: Path) -> dict[str, Any]:
    _require_non_default_project(project_dir)
    _require_project_dir(project_dir)
    remote_url = _get_remote_url(project_dir)
    if not remote_url:
        raise ValueError("No remote repository configured. Run backup init --remote <url> first.")

    completed = _run_git(project_dir, ["ls-remote", "--heads", DEFAULT_REMOTE], timeout=20)
    if completed.returncode != 0:
        detail = _git_error_text(completed, "Failed to reach remote repository.")
        _save_runtime_meta(project_dir, {"last_error": detail})
        raise RuntimeError(detail)

    branches: list[str] = []
    for line in completed.stdout.splitlines():
        parts = line.split("\t")
        if len(parts) == 2 and parts[1].startswith("refs/heads/"):
            branches.append(parts[1][len("refs/heads/") :])

    _save_runtime_meta(project_dir, {"last_verified_at": _now_iso(), "last_error": None})
    return {
        "ok": True,
        "reachable": True,
        "remote_url": remote_url,
        "remote_branches": branches,
        "backup": backup_status(project_dir),
    }


def push_backup(
    project_dir: Path,
    *,
    message: str | None = None,
    push: bool = True,
    dry_run: bool = False,
    allow_large: bool = False,
) -> dict[str, Any]:
    _require_non_default_project(project_dir)
    _require_project_dir(project_dir)
    if not (project_dir / ".git").exists():
        raise ValueError("Git backup is not initialized for this project. Run backup init first.")

    with project_lock(project_dir):
        config = _load_config(project_dir)
        scope = config["scope"]
        _ensure_safety_gitignore(project_dir, scope)
        remote_url = _get_remote_url(project_dir)
        branch = _get_current_branch(project_dir, config["branch"])

        if push and not dry_run and not remote_url:
            raise ValueError(
                "No remote repository configured. Set a remote URL or use --no-push to commit locally."
            )

        tracked_res = _run_git(project_dir, ["ls-files", "-z"], timeout=20)
        tracked_paths = [p for p in tracked_res.stdout.split("\x00") if p] if tracked_res.returncode == 0 else []
        _assert_no_forbidden_paths(tracked_paths, context="backup (already tracked)")

        changes = _read_changes(project_dir)
        entries: list[dict[str, str]] = changes.pop("_entries")
        candidate_paths = [entry["path"] for entry in entries]
        _assert_no_forbidden_paths(candidate_paths, context="backup")

        non_deleted = [
            entry["path"]
            for entry in entries
            if entry["x"] != "D" and entry["y"] != "D"
        ]
        oversized = _find_oversized_files(project_dir, non_deleted, int(scope["max_file_mb"]))
        if oversized and not allow_large:
            preview = ", ".join(f"{item['path']} ({item['size_mb']} MB)" for item in oversized[:5])
            raise ValueError(
                f"Backup blocked: {len(oversized)} file(s) exceed the {scope['max_file_mb']} MB limit: {preview}. "
                "Exclude them in backup scope or pass --allow-large."
            )
        payload_summary = _summarize_payload(project_dir, non_deleted)
        max_total_mb = int(scope.get("max_total_mb", DEFAULT_MAX_TOTAL_MB))
        payload_summary["max_total_mb"] = max_total_mb
        if payload_summary["total_bytes"] > max_total_mb * 1024 * 1024 and not allow_large:
            raise ValueError(_total_payload_error(payload_summary, max_total_mb))

        if dry_run:
            return {
                "ok": True,
                "dry_run": True,
                "would_commit": bool(candidate_paths),
                "changed_files": candidate_paths[:MAX_SAMPLE_PATHS],
                "changed_count": len(candidate_paths),
                "oversized_files": oversized,
                "payload": payload_summary,
                "would_push": bool(push and remote_url),
                "backup": backup_status(project_dir),
            }

        committed = False
        commit_sha: str | None = None
        commit_message = (message or "").strip()
        staged_payload = payload_summary
        if candidate_paths:
            add_res = _run_git(project_dir, ["add", "-A"], timeout=60)
            if add_res.returncode != 0:
                raise RuntimeError(_git_error_text(add_res, "Failed to stage project backup files."))

            staged_res = _run_git(project_dir, ["diff", "--cached", "--name-only", "-z"], timeout=20)
            staged_paths = [p for p in staged_res.stdout.split("\x00") if p] if staged_res.returncode == 0 else []
            try:
                _assert_no_forbidden_paths(staged_paths, context="staged backup")
                if not allow_large:
                    staged_oversized = _find_oversized_files(project_dir, staged_paths, int(scope["max_file_mb"]))
                    if staged_oversized:
                        preview = ", ".join(
                            f"{item['path']} ({item['size_mb']} MB)" for item in staged_oversized[:5]
                        )
                        raise ValueError(
                            f"Backup blocked: staged file(s) exceed {scope['max_file_mb']} MB: {preview}."
                        )
                    staged_payload = _summarize_payload(project_dir, staged_paths)
                    if staged_payload["total_bytes"] > max_total_mb * 1024 * 1024:
                        raise ValueError(_total_payload_error({**staged_payload, "max_total_mb": max_total_mb}, max_total_mb))
                else:
                    staged_payload = _summarize_payload(project_dir, staged_paths)
                staged_payload["max_total_mb"] = max_total_mb
            except ValueError:
                _run_git(project_dir, ["reset", "-q"], timeout=20)
                raise

            if staged_paths:
                if not commit_message:
                    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
                    commit_message = f"backup({project_dir.name}): {stamp} ({len(staged_paths)} files)"
                commit_res = _run_git(project_dir, ["commit", "-m", commit_message], timeout=60)
                if commit_res.returncode != 0:
                    raise RuntimeError(_git_error_text(commit_res, "Failed to create backup commit."))
                committed = True
                sha_res = _run_git(project_dir, ["rev-parse", "--short", "HEAD"], timeout=10)
                if sha_res.returncode == 0:
                    commit_sha = sha_res.stdout.strip() or None

        pushed = False
        if push and remote_url:
            push_res = _run_git(project_dir, ["push", "-u", DEFAULT_REMOTE, branch], timeout=60)
            if push_res.returncode != 0:
                detail = _git_error_text(push_res, "Failed to push backup to remote repository.")
                _save_runtime_meta(project_dir, {"last_error": detail})
                raise RuntimeError(detail)
            pushed = True
            _save_runtime_meta(project_dir, {"last_push_at": _now_iso(), "last_error": None})

        return {
            "ok": True,
            "committed": committed,
            "pushed": pushed,
            "commit": commit_sha,
            "message": commit_message if committed else None,
            "changed_count": len(candidate_paths),
            "payload": staged_payload if candidate_paths else payload_summary,
            "backup": backup_status(project_dir),
        }


def pull_backup(project_dir: Path) -> dict[str, Any]:
    _require_non_default_project(project_dir)
    _require_project_dir(project_dir)
    if not (project_dir / ".git").exists():
        raise ValueError("Git backup is not initialized for this project.")
    remote_url = _get_remote_url(project_dir)
    if not remote_url:
        raise ValueError("No remote repository configured.")

    with project_lock(project_dir):
        config = _load_config(project_dir)
        branch = _get_current_branch(project_dir, config["branch"])
        status_res = _run_git(project_dir, ["status", "--porcelain=v1", "-z", "-uno"], timeout=20)
        dirty_tracked = _parse_porcelain_z(status_res.stdout) if status_res.returncode == 0 else []
        if dirty_tracked:
            sample = ", ".join(item["path"] for item in dirty_tracked[:5])
            raise ValueError(
                f"Cannot pull while tracked files have uncommitted changes ({sample}). "
                "Commit or push your local backup first."
            )

        fetch_res = _run_git(project_dir, ["fetch", DEFAULT_REMOTE], timeout=60)
        if fetch_res.returncode != 0:
            detail = _git_error_text(fetch_res, "Failed to fetch updates from remote repository.")
            _save_runtime_meta(project_dir, {"last_error": detail})
            raise RuntimeError(detail)

        pull_res = _run_git(project_dir, ["pull", "--ff-only", DEFAULT_REMOTE, branch], timeout=60)
        if pull_res.returncode != 0:
            detail = _git_error_text(
                pull_res,
                "Failed to fast-forward local project from remote repository. Resolve divergence manually.",
            )
            _save_runtime_meta(project_dir, {"last_error": detail})
            raise RuntimeError(detail)

        for dirname in state.PROJECT_DIRS:
            state.safe_project_path(project_dir, dirname).mkdir(parents=True, exist_ok=True)
        _save_runtime_meta(project_dir, {"last_pull_at": _now_iso(), "last_error": None})

    return {
        "ok": True,
        "pulled": True,
        "backup": backup_status(project_dir),
    }


def clone_project(
    remote_url: str,
    project_id: str,
    *,
    projects_root: Path = state.PROJECTS_ROOT,
    branch: str | None = None,
) -> dict[str, Any]:
    if project_id == "default":
        raise ValueError("Cannot clone into reserved project id 'default'.")
    project_dir = state.project_dir_from_id(project_id, projects_root)
    valid_remote = validate_remote_url(remote_url)
    valid_branch = validate_branch_name(branch) if branch else None

    if project_dir.exists() and any(project_dir.iterdir()):
        raise FileExistsError(f"Target project directory already exists and is not empty: {project_dir}")

    projects_root.mkdir(parents=True, exist_ok=True)
    args = ["clone"]
    if valid_branch:
        args.extend(["--branch", valid_branch])
    args.extend([valid_remote, str(project_dir.resolve(strict=False))])

    completed = _run_git(
        project_dir,
        args,
        require_repo=False,
        timeout=120,
        cwd=projects_root,
    )
    if completed.returncode != 0:
        raise RuntimeError(_git_error_text(completed, "Failed to clone project backup repository."))

    config_path = state.safe_project_path(project_dir, BACKUP_CONFIG_FILE)
    if not config_path.is_file():
        config = _default_config()
        if valid_branch:
            config["branch"] = valid_branch
        _save_config(project_dir, config)
    else:
        config = _load_config(project_dir)

    _ensure_safety_gitignore(project_dir, config["scope"])
    for dirname in state.PROJECT_DIRS:
        state.safe_project_path(project_dir, dirname).mkdir(parents=True, exist_ok=True)
    _save_runtime_meta(project_dir, {"last_pull_at": _now_iso(), "last_error": None})

    validation = validate_project(project_dir)
    return {
        "ok": True,
        "project_id": project_id,
        "project_dir": str(project_dir),
        "validation": validation,
        "backup": backup_status(project_dir),
    }


def disconnect_backup(project_dir: Path) -> dict[str, Any]:
    _require_non_default_project(project_dir)
    _require_project_dir(project_dir)
    with project_lock(project_dir):
        if (project_dir / ".git").exists() and _get_remote_url(project_dir) is not None:
            completed = _run_git(project_dir, ["remote", "remove", DEFAULT_REMOTE], timeout=10)
            if completed.returncode != 0:
                raise RuntimeError(_git_error_text(completed, "Failed to remove remote configuration."))
        _clear_runtime_meta(project_dir)
    return {
        "ok": True,
        "backup": backup_status(project_dir),
    }
