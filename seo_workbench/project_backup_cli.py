"""CLI commands for per-project independent Git cloud backup."""

from __future__ import annotations

import json

from seo_workbench import project_backup, state


def _parse_category_overrides(items: list[str] | None) -> dict[str, bool] | None:
    if not items:
        return None
    overrides: dict[str, bool] = {}
    for raw in items:
        if "=" not in raw:
            raise ValueError(f"Invalid --category value {raw!r}; expected name=on or name=off.")
        key, value = raw.split("=", 1)
        key = key.strip()
        value_norm = value.strip().lower()
        if key not in project_backup.CATEGORY_IDS:
            raise ValueError(
                f"Unknown category {key!r}; choose from {', '.join(project_backup.CATEGORY_IDS)}."
            )
        if value_norm in {"on", "true", "1", "yes"}:
            overrides[key] = True
        elif value_norm in {"off", "false", "0", "no"}:
            overrides[key] = False
        else:
            raise ValueError(f"Invalid boolean value {value!r} for category {key!r}; use on/off.")
    return overrides


def execute(args) -> int:
    project = args.project_dir
    action = args.backup_command
    try:
        if action == "status":
            payload: dict[str, object] = project_backup.backup_status(project, include_preview=bool(args.preview))
        elif action == "init":
            payload = project_backup.init_backup(
                project,
                remote_url=args.remote,
                branch=args.branch,
                profile=args.profile,
                categories=_parse_category_overrides(args.category),
                extra_excludes=args.exclude if args.exclude is not None else None,
                extra_includes=args.include if args.include is not None else None,
                max_file_mb=args.max_file_mb,
                max_total_mb=args.max_total_mb,
                object_format=args.object_format,
            )
        elif action == "scope":
            excludes = None
            if args.clear_excludes:
                excludes = list(args.exclude or [])
            elif args.exclude is not None:
                current = project_backup._load_config(project)["scope"]["extra_excludes"]
                excludes = [*current, *args.exclude]
            includes = None
            if args.clear_includes:
                includes = list(args.include or [])
            elif args.include is not None:
                current = project_backup._load_config(project)["scope"]["extra_includes"]
                includes = [*current, *args.include]
            payload = project_backup.update_scope(
                project,
                profile=args.profile,
                categories=_parse_category_overrides(args.category),
                extra_excludes=excludes,
                extra_includes=includes,
                max_file_mb=args.max_file_mb,
                max_total_mb=args.max_total_mb,
                prune_ignored=bool(args.prune_ignored),
            )
            if not args.preview and isinstance(payload.get("backup"), dict):
                payload["backup"].pop("preview", None)
        elif action == "verify":
            payload = project_backup.verify_remote(project)
        elif action == "push":
            payload = project_backup.push_backup(
                project,
                message=args.message,
                push=not bool(args.no_push),
                dry_run=bool(args.dry_run),
                allow_large=bool(args.allow_large),
            )
        elif action == "pull":
            payload = project_backup.pull_backup(project)
        elif action == "clone":
            target_id = args.to_project or getattr(args, "project", None)
            if not target_id:
                raise ValueError(
                    "Specify the destination project id with --to-project <id> "
                    "(for example: ./seo backup clone <remote_url> --to-project my-brand)."
                )
            payload = project_backup.clone_project(
                args.remote_url,
                target_id,
                projects_root=state.PROJECTS_ROOT,
                branch=args.branch,
            )
        else:
            payload = project_backup.disconnect_backup(project)
    except (FileExistsError, FileNotFoundError, RuntimeError, ValueError) as exc:
        payload = {"ok": False, "error": str(exc)}
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 1

    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0 if payload.get("ok", True) else 1


def register(sub) -> None:
    descriptions = {
        "status": "Show per-project Git backup status, scope, pending changes, and sync timestamps",
        "init": "Initialize an independent Git repository and managed backup scope inside this project",
        "scope": "Update backup granularity preset, categories, custom patterns, and file/total size limits",
        "verify": "Verify connectivity to the configured remote Git backup repository",
        "push": "Stage, commit, and push eligible project files to the configured remote repository",
        "pull": "Fetch and fast-forward pull updates from the configured remote repository",
        "clone": "Clone an existing project backup repository into projects/<id>/",
        "disconnect": "Remove the configured remote URL while keeping local files and Git history",
    }
    parser = sub.add_parser(
        "backup",
        help="Manage per-project independent Git cloud backup",
        description=(
            "Initialize, configure granularity, verify, push, pull, clone, and disconnect an "
            "independent Git repository inside projects/<id>/."
        ),
    )
    commands = parser.add_subparsers(dest="backup_command", required=True)
    for name in ("status", "init", "scope", "verify", "push", "pull", "clone", "disconnect"):
        desc = descriptions[name]
        command = commands.add_parser(name, help=desc, description=desc)
        command.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
        command.set_defaults(func=execute)
        if name == "status":
            command.add_argument(
                "--preview",
                action="store_true",
                help="Include exact eligible/ignored file counts, bytes, and oversized file warnings",
            )
        elif name == "init":
            command.add_argument("--remote", help="Remote Git repository URL (SSH or credential-free HTTPS)")
            command.add_argument(
                "--branch",
                default=project_backup.DEFAULT_BRANCH,
                help=f"Default backup branch name (default: {project_backup.DEFAULT_BRANCH})",
            )
            command.add_argument(
                "--profile",
                choices=project_backup.VALID_PROFILES,
                help="Backup granularity preset (default: curated)",
            )
            command.add_argument(
                "--category",
                action="append",
                help="Override a backup category using name=on or name=off (repeatable)",
            )
            command.add_argument(
                "--exclude",
                action="append",
                help="Additional gitignore exclude pattern (repeatable)",
            )
            command.add_argument(
                "--include",
                action="append",
                help="Additional gitignore include pattern (repeatable; cannot include .runtime/ or .env)",
            )
            command.add_argument(
                "--max-file-mb",
                type=int,
                default=project_backup.DEFAULT_MAX_FILE_MB,
                help=f"Maximum single-file size in MB before blocking push (default: {project_backup.DEFAULT_MAX_FILE_MB})",
            )
            command.add_argument(
                "--max-total-mb",
                type=int,
                default=project_backup.DEFAULT_MAX_TOTAL_MB,
                help=f"Maximum total staged payload in MB before blocking push (default: {project_backup.DEFAULT_MAX_TOTAL_MB})",
            )
            command.add_argument(
                "--object-format",
                choices=project_backup.VALID_OBJECT_FORMATS,
                default="auto",
                help="Git hash algorithm for newly initialized repositories (auto detects from remote, default: auto)",
            )
        elif name == "scope":
            command.add_argument(
                "--profile",
                choices=project_backup.VALID_PROFILES,
                help="Switch to a backup granularity preset (curated, reports-only, full, custom)",
            )
            command.add_argument(
                "--category",
                action="append",
                help="Override a backup category using name=on or name=off (repeatable)",
            )
            command.add_argument(
                "--exclude",
                action="append",
                help="Add an extra gitignore exclude pattern (repeatable)",
            )
            command.add_argument(
                "--include",
                action="append",
                help="Add an extra gitignore include pattern (repeatable; cannot include .runtime/ or .env)",
            )
            command.add_argument(
                "--clear-excludes",
                action="store_true",
                help="Clear existing custom exclude patterns before applying any --exclude values",
            )
            command.add_argument(
                "--clear-includes",
                action="store_true",
                help="Clear existing custom include patterns before applying any --include values",
            )
            command.add_argument(
                "--max-file-mb",
                type=int,
                help="Maximum single-file size in MB before blocking push (1-500)",
            )
            command.add_argument(
                "--max-total-mb",
                type=int,
                help="Maximum total staged payload in MB before blocking push (1-2000)",
            )
            command.add_argument(
                "--prune-ignored",
                action="store_true",
                help="Untrack already-tracked files that are now ignored (keeps local files on disk)",
            )
            command.add_argument(
                "--preview",
                action="store_true",
                help="Include eligible/ignored file breakdown after updating scope",
            )
        elif name == "push":
            command.add_argument(
                "-m",
                "--message",
                help="Optional custom Git commit message for this backup",
            )
            command.add_argument(
                "--no-push",
                action="store_true",
                help="Commit eligible changes locally without pushing to the remote repository",
            )
            command.add_argument(
                "--dry-run",
                action="store_true",
                help="Show which files would be committed/pushed without modifying Git history",
            )
            command.add_argument(
                "--allow-large",
                action="store_true",
                help="Allow committing files that exceed max_file_mb or total payload exceeding max_total_mb",
            )
        elif name == "clone":
            command.add_argument("remote_url", help="Remote Git backup repository URL to clone")
            command.add_argument(
                "--to-project",
                help="Destination project id under projects/ (alternative to global --project <id>)",
            )
            command.add_argument("--branch", help="Optional branch name to check out when cloning")
