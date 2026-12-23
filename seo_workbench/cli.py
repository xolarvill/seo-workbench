from __future__ import annotations

import argparse
import json
import os
import shlex
import signal
import subprocess
import sys
from datetime import date, datetime
from pathlib import Path
from typing import Any

from seo_workbench import dataforseo, state
from seo_workbench.audit_diff import AUDIT_KINDS, create_diff
from seo_workbench.backlinks import (
    backlink_status,
    collect_dataforseo_backlinks,
    collect_dataforseo_gap,
    import_backlink_snapshot,
)
from seo_workbench.business_signals import import_business_signals
from seo_workbench.business_signals_merge import collect_business_signals
from seo_workbench.content_assets import (
    apply_asset_urls,
    describe_asset_candidates,
    download_asset_files_from_feishu,
    upload_asset_files_to_shopify,
    write_asset_candidates_from_feishu,
    write_asset_manifest,
)
from seo_workbench.content_briefs import export_revision_brief, export_writing_brief
from seo_workbench.content_clusters import export_cluster_brief, import_clusters
from seo_workbench.content_drafts import import_draft
from seo_workbench.content_indexing import (
    apply_gsc_index_status,
    list_due_for_indexing,
    mark_index_notifications_sent,
    pending_index_notifications,
    submit_due_for_indexing,
)
from seo_workbench.content_ops import build_content_ops
from seo_workbench.content_pipeline import VALID_CONTENT_STATUSES, set_queue_status, sync_pipeline_status
from seo_workbench.content_portfolio import analyze_content_portfolio
from seo_workbench.pages_sitemap import collect_pages_sitemap
from seo_workbench.content_quality import run_content_qc
from seo_workbench.content_publish import publish_dry_run, publish_item
from seo_workbench.metadata_ops import update_article_summary, update_collection_seo, update_product_seo
from seo_workbench.content_review_digest import generate_review_digest
from seo_workbench.content_review_push import push_review_request
from seo_workbench.content_reports import generate_content_report
from seo_workbench.content_serp import write_serp_competitors
from seo_workbench.crux import collect_from_state as collect_crux_from_state
from seo_workbench.doctor import run_doctor
from seo_workbench.evidence import collect_from_state
from seo_workbench.feishu_notify import send_report_via_feishu_gateway
from seo_workbench.gsc import (
    authenticate as authenticate_gsc,
    bind_property as bind_gsc_property,
    collect_all as collect_gsc,
    collect_inspection as collect_gsc_inspection,
    collect_performance as collect_gsc_performance,
    collect_sitemaps as collect_gsc_sitemaps,
    list_properties as list_gsc_properties,
)
from seo_workbench.keywords import collect_keywords
from seo_workbench.measurement_regimes import SOURCES as MEASUREMENT_SOURCES, list_regimes, record_regime
from seo_workbench.performance import collect_from_state as collect_performance_from_state
from seo_workbench.presentation import (
    DEFAULT_MAX_STATISTICS_AGE_HOURS,
    generate_weekly_presentation,
    presentation_status,
)
from seo_workbench.report_archive import REPORT_CATEGORIES, list_report_archive, scaffold_weekly_report
from seo_workbench.seo_changes import CHANGE_STATUSES, CHANGE_TYPES, list_changes, record_change, update_change_status
from seo_workbench import geo_sheet, plans_board, search_updates
from seo_workbench.seo_outcomes import evaluate_change, evaluate_change_with_fresh_gsc
from seo_workbench.statistics_pipeline import collect_statistics
from seo_workbench.technology import collect_from_state as collect_technology_from_state
from seo_workbench.tech_audit import (
    CrawlConfig,
    DEFAULT_BACKOFF,
    DEFAULT_CONCURRENCY,
    DEFAULT_REQUEST_DELAY,
    DEFAULT_USER_AGENT,
    RULES,
    disable_schedule,
    continue_tech_audit,
    load_schedule,
    mark_schedule_run,
    recrawl_urls,
    run_tech_audit,
    schedule_due,
    set_schedule,
)
from seo_workbench.tech_issues import ISSUE_STATUSES, USER_ISSUE_STATUSES, list_issue_register, update_issue_status
from seo_workbench.validation import validate_project
from seo_workbench_tools import ga4_probe, shopify_orders_probe


def print_json(data: dict) -> None:
    print(json.dumps(data, ensure_ascii=False, indent=2))


def cmd_init(args: argparse.Namespace) -> int:
    platform = None
    if args.framework or args.hosting or args.cms:
        platform = {"framework": args.framework or "", "hosting": args.hosting or "", "cms": args.cms or ""}
    path = state.init_state(
        args.type,
        args.name,
        args.url,
        project_dir=args.project_dir,
        description=args.description or "",
        platform=platform,
        force=args.force,
    )
    print(path)
    return 0


def cmd_projects(args: argparse.Namespace) -> int:
    projects = state.discover_projects()
    if args.json_output:
        print_json({"ok": True, "count": len(projects), "projects": projects})
        return 0
    if not projects:
        print("no projects found")
        return 0
    for project in projects:
        if not project.get("selectable"):
            status = "non-selectable; use --project-dir"
        elif project.get("valid_state"):
            status = "ok"
        else:
            status = "invalid-state"
        print(f"{project['id']}: {project.get('name', '')} [{status}] {project.get('url', '')}")
    return 0


def cmd_view(args: argparse.Namespace) -> int:
    """Print the same project workspace the UI Home screen renders.

    It is served in HTML for browsers and as JSON for terminals/agents; the JSON
    keeps charts and tables as raw data instead of flattening them into prose.
    """
    import json
    from urllib.error import HTTPError
    from urllib.request import urlopen

    from seo_workbench.ui import active_ui_url

    imported_project = getattr(args, "project", None)
    project = getattr(args, "view_project", None) or imported_project
    base = active_ui_url()
    if base:
        if not project:
            projects = [item for item in state.discover_projects() if item.get("valid_state")]
            project = str(projects[0]["id"]) if len(projects) == 1 else None
        if not project:
            print("several projects found; pick one: ./seo view --project <id>")
            return 1
        try:
            with urlopen(f"{base}/api/v1/projects/{project}/workspace", timeout=15) as response:
                payload = json.loads(response.read(16 * 1024 * 1024))
        except HTTPError as exc:
            raise RuntimeError(f"no workspace for project {project!r} (HTTP {exc.code}); check ./seo projects") from exc
    else:
        if not getattr(args, "project_dir", None):
            args.project_dir, implicit = _implicit_single_project()
            project = project or implicit
        project = project or imported_project or args.project_dir.name
        from fastapi.testclient import TestClient

        from seo_workbench.ui import create_app

        with TestClient(create_app(watch_files=False)) as client:
            payload = client.get(f"/api/v1/projects/{project}/workspace").json()
    workspace = payload.get("workspace") or {}
    source = "running UI" if base else "local store"
    if args.json_output:
        print_json({"ok": True, "source": source, "workspace": workspace})
        return 0
    info = workspace.get("project") or {}
    print(f"{info.get('name') or project}  {info.get('url', '')}  ({source})")
    print()
    print(json.dumps(workspace, ensure_ascii=False, indent=2))
    return 0


def cmd_ui(args: argparse.Namespace) -> int:
    if args.project:
        args.project_dir = state.project_dir_from_id(args.project)
    elif args.command in (None, "up") or not getattr(args, "project_dir", None):
        args.project_dir, args.project = _implicit_single_project()
    try:
        from seo_workbench.ui import _open_local_url, run_ui
    except ImportError as exc:
        missing = exc.name or getattr(exc, "name", None)
        if missing and missing != "seo_workbench.ui":
            raise RuntimeError(
                f"UI dependencies are missing in the active environment ({missing}); "
                "follow docs/reference/setup.md, or run: uv sync --frozen --python 3.11 "
                "--extra ui (add --extra rendered --extra technology as needed)"
            ) from exc
        raise RuntimeError("UI support is not installed; follow docs/reference/setup.md") from exc
    if args.detach:
        url = _detach_ui(args)
        if not args.no_open:
            _open_local_url(url)
        print(url, flush=True)
        _print_ui_hints(url, getattr(args, "project", None))
        return 0
    return _serve(args)


def _serve(args: argparse.Namespace) -> int:
    from seo_workbench.ui import run_ui

    return run_ui(
        port=args.port,
        open_browser=not args.no_open,
        initial_project=getattr(args, "project", None),
        build=not args.no_build,
        plain=getattr(args, "plain", False),
    )


def cmd_ui_stop(_args: argparse.Namespace) -> int:
    try:
        from seo_workbench.ui import stop_ui
    except ImportError:
        session_path = state.ROOT / ".runtime" / "ui" / "session.json"
        try:
            session = json.loads(session_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            session = {}
        targets = [
            target
            for target in (session.get("pid"), session.get("server_pid"))
            if isinstance(target, int) and not isinstance(target, bool)
        ]
        if not targets:
            print("SEO Workbench UI is not running", flush=True)
            return 1
        sig = signal.SIGTERM if hasattr(signal, "SIGTERM") else signal.SIGINT
        stopped_pid: int | None = None
        for target in targets:
            try:
                os.kill(target, sig)
                stopped_pid = target
                break
            except OSError:
                continue
        session_path.unlink(missing_ok=True)
        if stopped_pid is None:
            print("SEO Workbench UI was not running (removed stale session)", flush=True)
            return 1
        print(f"SEO Workbench UI stopped (pid {stopped_pid})", flush=True)
        return 0

    ok, message = stop_ui()
    print(message, flush=True)
    return 0 if ok else 1


def _implicit_single_project() -> tuple[Path, str | None]:
    """Bare `./seo` opens the only project when there is exactly one; no default scaffold is created."""
    projects = [item for item in state.discover_projects() if item.get("selectable") and item.get("valid_state")]
    if len(projects) == 1:
        project_id = str(projects[0]["id"])
        return state.project_dir_from_id(project_id), project_id
    return state.project_dir_from_id("default"), None


def _print_ui_hints(url: str, project: str | None) -> None:
    """Terminal-first guidance: this shell can read the same workspace without a browser."""
    target = ["--project", project] if project else []
    quoted = " ".join(shlex.quote(part) for part in target)
    print("", flush=True)
    print(f"Browser:      {url}", flush=True)
    print(f"This terminal: ./seo view {quoted}".rstrip(), flush=True)
    print("Background:   ./seo --detach   (stop with ./seo stop)", flush=True)


def _ui_launch_url(args: argparse.Namespace) -> str:
    from seo_workbench import ui as ui_module

    session_url = ui_module.active_ui_url()
    port = args.port
    if session_url and not args.detach:
        port = int(session_url.rsplit(":", 1)[1])
    url = f"http://localhost:{port}"
    if getattr(args, "project", None):
        url += f"/?project={args.project}"
    return url


def _detach_ui(args: argparse.Namespace) -> str:
    command = [sys.executable, str(state.ROOT / "scripts" / "launch_ui.py"), "--port", str(args.port)]
    if getattr(args, "project", None):
        command += ["--project", args.project]
    if getattr(args, "no_build", False):
        command.append("--no-build")
    try:
        result = subprocess.run(command, cwd=str(state.ROOT), stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=120)
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError("UI launcher timed out; see .runtime/ui/server.log") from exc
    if result.returncode != 0:
        raise RuntimeError((result.stderr or result.stdout).strip() or "UI launcher failed")
    return result.stdout.strip()


def cmd_evidence(args: argparse.Namespace) -> int:
    output_dir = args.output_dir or state.safe_project_path(args.project_dir, "audits/raw")
    if args.output_dir is None:
        state.safe_project_path(args.project_dir, "audits/rendered")
        state.safe_project_path(args.project_dir, "audits/technology")
        state.safe_project_path(args.project_dir, "audits/performance")
        state.safe_project_path(args.project_dir, "audits/crux")
        state.safe_project_path(args.project_dir, "audits/gsc")
    path = collect_from_state(
        state.state_path(args.project_dir),
        args.timeout,
        args.sample_limit,
        output_dir,
        rendered=args.rendered,
        technology=args.technology,
        performance=args.performance,
        performance_runs=args.performance_runs,
        performance_form_factor=args.performance_form_factor,
        crux=args.crux,
        gsc=args.gsc,
        crawl_limit=args.crawl_limit,
    )
    report = json.loads(path.read_text(encoding="utf-8"))
    collection_status = report.get("collection_status", "failed")
    ok = collection_status != "failed"
    if args.json_output:
        print_json(
            {
                "ok": ok,
                "path": str(path),
                "collection_status": collection_status,
                "error_count": len(report.get("errors", [])),
                "warning_count": len(report.get("warnings", [])),
                "rendered": args.rendered,
                "technology": args.technology,
                "performance": args.performance,
                "crux": args.crux,
                "gsc": args.gsc,
                "crux_status": report.get("crux_audit", {}).get("collection_status", "not_requested"),
                "gsc_status": report.get("gsc_audit", {}).get("collection_status", "not_requested"),
                "crawl_limit": args.crawl_limit,
                "discovered_count": report.get("discovery", {}).get("discovered_count", 0),
                "possible_spa_shell": report.get("route_sample_audit", {}).get("possible_spa_shell", False),
            }
        )
        return 0 if ok else 1
    print(path)
    return 0 if ok else 1


def cmd_technology(args: argparse.Namespace) -> int:
    output_dir = args.output_dir or state.safe_project_path(args.project_dir, "audits/technology")
    path = collect_technology_from_state(
        state.state_path(args.project_dir),
        args.timeout,
        output_dir,
        allow_private=args.allow_private,
        scan_mode=args.scan_mode,
    )
    report = json.loads(path.read_text(encoding="utf-8"))
    collection_status = report.get("collection_status", "failed")
    ok = collection_status != "failed"
    if args.json_output:
        print_json(
            {
                "ok": ok,
                "path": str(path),
                "collection_status": collection_status,
                "scan_mode": report.get("scan_mode", ""),
                "technology_count": len(
                    {
                        technology.get("name")
                        for page in report.get("pages", [])
                        for technology in page.get("technologies", [])
                        if technology.get("name")
                    }
                ),
                "architecture_summary": report.get("architecture_analysis", {}).get("summary", ""),
            }
        )
        return 0 if ok else 1
    print(path)
    return 0 if ok else 1


def cmd_performance(args: argparse.Namespace) -> int:
    output_dir = args.output_dir or state.safe_project_path(args.project_dir, "audits/performance")
    path = collect_performance_from_state(
        state.state_path(args.project_dir),
        output_dir,
        runs=args.runs,
        form_factor=args.form_factor,
        timeout=args.timeout,
        allow_private=args.allow_private,
    )
    report = json.loads(path.read_text(encoding="utf-8"))
    collection_status = report.get("collection_status", "failed")
    ok = collection_status != "failed"
    if args.json_output:
        print_json(
            {
                "ok": ok,
                "path": str(path),
                "collection_status": collection_status,
                "requested_url": report.get("requested_url") or report.get("url", ""),
                "final_url": report.get("final_url", ""),
                "redirected": report.get("redirected", False),
                "redirect_consistent": report.get("redirect_consistent", True),
                "performance_score": report.get("aggregate", {}).get("performance_score", {}),
                "high_variance": report.get("aggregate", {}).get("high_variance", False),
            }
        )
        return 0 if ok else 1
    print(path)
    return 0 if ok else 1


def cmd_crux(args: argparse.Namespace) -> int:
    output_dir = args.output_dir or state.safe_project_path(args.project_dir, "audits/crux")
    path = collect_crux_from_state(
        state.state_path(args.project_dir),
        output_dir,
        url=args.url,
        form_factors=args.form_factor or ("aggregate", "mobile", "desktop"),
        timeout=args.timeout,
    )
    report = json.loads(path.read_text(encoding="utf-8"))
    status = report.get("collection_status", "failed")
    ok = status != "failed"
    if args.json_output:
        print_json(
            {
                "ok": ok,
                "path": str(path),
                "collection_status": status,
                "requested_url": report.get("requested_url", ""),
                "form_factors": [item.get("form_factor") for item in report.get("queries", [])],
                "summary": report.get("summary", {}),
                "error_count": len(report.get("errors", [])),
                "warning_count": len(report.get("warnings", [])),
            }
        )
        return 0 if ok else 1
    print(path)
    return 0 if ok else 1


def _gsc_result(report: dict, args: argparse.Namespace, *, path: str = "") -> int:
    status = report.get("collection_status", "ok")
    ok = status in {"ok", "partial"}
    if args.json_output:
        print_json({"ok": ok, "path": path, **report})
    elif path:
        print(path)
    else:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if ok else 1


def cmd_gsc_auth(args: argparse.Namespace) -> int:
    report = authenticate_gsc(
        args.profile,
        client_secret=args.client_secret,
        service_account_path=args.service_account,
    )
    return _gsc_result({"collection_status": "ok", **report}, args)


def cmd_gsc_properties(args: argparse.Namespace) -> int:
    return _gsc_result(list_gsc_properties(args.profile, timeout=args.timeout), args)


def cmd_gsc_bind(args: argparse.Namespace) -> int:
    binding = bind_gsc_property(args.project_dir, args.property, profile=args.profile, timeout=args.timeout)
    return _gsc_result({"collection_status": "ok", "binding": binding}, args)


def cmd_gsc_performance(args: argparse.Namespace) -> int:
    report = collect_gsc_performance(
        args.project_dir,
        state.safe_project_path(args.project_dir, "audits/gsc/search-analytics"),
        days=args.days,
        compare=args.compare,
        timeout=args.timeout,
    )
    return _gsc_result(report, args, path=report.get("manifest", {}).get("path", ""))


def cmd_gsc_inspect(args: argparse.Namespace) -> int:
    report = collect_gsc_inspection(
        args.project_dir,
        state.safe_project_path(args.project_dir, "audits/gsc/inspection"),
        urls=args.url,
        limit=args.limit,
        timeout=args.timeout,
    )
    return _gsc_result(report, args, path=report.get("manifest", {}).get("path", ""))


def cmd_gsc_sitemaps(args: argparse.Namespace) -> int:
    report = collect_gsc_sitemaps(
        args.project_dir,
        state.safe_project_path(args.project_dir, "audits/gsc/sitemaps"),
        timeout=args.timeout,
    )
    return _gsc_result(report, args, path=report.get("manifest", {}).get("path", ""))


def cmd_gsc_collect(args: argparse.Namespace) -> int:
    report = collect_gsc(
        args.project_dir,
        state.safe_project_path(args.project_dir, "audits/gsc"),
        days=args.days,
        inspection_limit=args.inspection_limit,
        timeout=args.timeout,
    )
    return _gsc_result(report, args, path=report.get("manifest", {}).get("path", ""))


def cmd_ga4_auth(args: argparse.Namespace) -> int:
    report = ga4_probe.authenticate(
        args.profile,
        client_secret=args.client_secret,
        service_account_path=args.service_account,
    )
    if args.json_output:
        print_json({"ok": True, "profile": report["profile"], "credential_type": report["credential_type"]})
    else:
        print(f"GA4 credentials stored for profile '{report['profile']}'")
    return 0


def cmd_ga4_import(args: argparse.Namespace) -> int:
    payload = json.loads(args.credential.read_text(encoding="utf-8"))
    result = ga4_probe.import_credentials(args.profile, payload)
    if args.json_output:
        print_json({"ok": True, "profile": result["profile"], "credential_type": result["credential_type"]})
    else:
        print(f"GA4 credentials stored for profile '{result['profile']}'")
    return 0


def cmd_ga4_properties(args: argparse.Namespace) -> int:
    result = ga4_probe.list_properties(args.profile, timeout=args.timeout)
    if args.json_output:
        print_json({"ok": True, "profile": result["profile"], "properties": result["properties"]})
    else:
        for item in result["properties"]:
            print(f"{item['property_id']}  {item['display_name']}")
    return 0


def cmd_ga4_bind(args: argparse.Namespace) -> int:
    binding = ga4_probe.bind_property(args.project_dir, args.property, profile=args.profile, timeout=args.timeout)
    if args.json_output:
        print_json({"ok": True, "binding": binding})
    else:
        print(f"GA4 property bound: {binding['property']} ({binding.get('display_name', '')})")
    return 0


def cmd_ga4_collect(args: argparse.Namespace) -> int:
    report = ga4_probe.collect(
        args.project_dir,
        state.safe_project_path(args.project_dir, "audits/ga4"),
        days=args.days,
        timeout=args.timeout,
        end_date=args.end_date,
    )
    ok = report.get("collection_status") == "ok"
    if args.json_output:
        print_json(
            {
                "ok": ok,
                "path": report.get("manifest", {}).get("path", ""),
                "collection_status": report.get("collection_status"),
                "property": report.get("property", ""),
                "property_display_name": report.get("property_display_name", ""),
                "windows": {
                    name: {key: len(rows) for key, rows in group.items() if isinstance(rows, list)}
                    for name, group in report.get("windows", {}).items()
                },
                "error_count": len(report.get("errors", [])),
                "warning_count": len(report.get("warnings", [])),
            }
        )
    else:
        print(report.get("manifest", {}).get("path", ""))
    return 0 if ok else 1


def cmd_shopify_orders_collect(args: argparse.Namespace) -> int:
    report = shopify_orders_probe.collect_orders(
        args.project_dir,
        days=args.days,
        timeout=args.timeout,
        end_date=args.end_date,
    )
    ok = report.get("collection_status") == "ok"
    if args.json_output:
        print_json(
            {
                "ok": ok,
                "path": report.get("manifest", {}).get("path", ""),
                "collection_status": report.get("collection_status"),
                "windows": {name: group.get("orders", 0) for name, group in report.get("windows", {}).items()},
                "error_count": len(report.get("errors", [])),
                "warning_count": len(report.get("warnings", [])),
            }
        )
    else:
        print(report.get("manifest", {}).get("path", ""))
    return 0 if ok else 1


def cmd_business_signals_collect(args: argparse.Namespace) -> int:
    report, path = collect_business_signals(args.project_dir)
    ok = report.get("collection_status") == "ok"
    if args.json_output:
        print_json(
            {
                "ok": ok,
                "path": str(path),
                "collection_status": report.get("collection_status"),
                "windows": {name: len(group.get("rows", [])) for name, group in report.get("windows", {}).items()},
                "warnings": report.get("warnings", []),
            }
        )
    else:
        print(path)
    return 0 if ok else 1


def cmd_statistics_collect(args: argparse.Namespace) -> int:
    report, path = collect_statistics(args.project_dir, days=args.days, timeout=args.timeout)
    ok = report.get("collection_status") != "failed"
    payload = {"ok": ok, "path": str(path), **report}
    if args.json_output:
        print_json(payload)
    else:
        print(path if ok else report.get("errors", ["statistics collection failed"])[0])
    return 0 if ok else 1


def cmd_statistics_regime_add(args: argparse.Namespace) -> int:
    record = record_regime(
        args.project_dir,
        source=args.source,
        effective_at=args.effective_at,
        description=args.description,
        metrics=args.metric,
        breaks_comparability=not args.comparable_across,
    )
    if args.json_output:
        print_json({"ok": True, "regime": record})
    else:
        print(record["id"])
    return 0


def cmd_statistics_regime_list(args: argparse.Namespace) -> int:
    report = list_regimes(args.project_dir)
    if args.json_output:
        print_json({"ok": True, **report})
    else:
        for record in report["regimes"]:
            print(f"{record['effective_at']}  {record['source']}  {record['description']}")
    return 0


def cmd_audit_diff(args: argparse.Namespace) -> int:
    report, path = create_diff(
        args.project_dir,
        kind=args.kind,
        baseline_path=args.baseline_path,
        current_path=args.current_path,
    )
    ok = report["collection_status"] != "failed"
    if args.json_output:
        print_json(
            {
                "ok": ok,
                "path": str(path),
                "collection_status": report["collection_status"],
                "summary": report["summary"],
                "comparability": report.get("comparability"),
                "comparability_summary": report.get("comparability_summary"),
                "comparisons": {
                    kind: {
                        "status": item["status"],
                        "comparable": item["comparable"],
                        "comparability": item.get("comparability"),
                        "comparability_notes": item.get("comparability_notes", []),
                    }
                    for kind, item in report["comparisons"].items()
                },
            }
        )
        return 0 if ok else 1
    print(path)
    return 0 if ok else 1


def cmd_tech_audit_run(args: argparse.Namespace) -> int:
    schedule = load_schedule(args.project_dir) if args.scheduled else {}
    if args.scheduled and not schedule_due(schedule):
        payload = {"ok": True, "status": "not_due", "schedule": schedule}
        if args.json_output:
            print_json(payload)
        else:
            print("technical audit is not due")
        return 0
    if args.notify_role and not args.confirm and not args.scheduled:
        raise ValueError("tech-audit notifications require --confirm")
    notify_role = args.notify_role or (schedule.get("notify_role", "") if args.scheduled else "")
    profile = args.profile or (schedule.get("profile", "") if args.scheduled else "")
    if notify_role and not profile:
        raise ValueError("tech-audit notifications require an explicit --profile")
    if args.refresh_gsc:
        collect_gsc(
            args.project_dir,
            state.safe_project_path(args.project_dir, "audits/gsc"),
            days=args.gsc_days,
            inspection_limit=args.gsc_inspection_limit,
            timeout=args.timeout,
        )
    config = CrawlConfig(
        max_urls=args.max_urls,
        concurrency=args.concurrency,
        request_delay=args.delay,
        retries=args.retries,
        backoff=args.backoff,
        timeout=args.timeout,
        user_agent=args.user_agent,
        include_subdomains=args.include_subdomains,
        load_sitemap=args.load_sitemap,
        sitemap_urls=tuple(args.sitemap or ()),
        max_sitemaps=args.max_sitemaps,
        max_redirects=args.max_redirects,
        high_depth=args.high_depth,
        slow_response_ms=args.slow_ms,
        large_html_bytes=args.large_html_bytes,
        allow_private=args.allow_private,
        rendered=args.rendered,
        render_limit=args.render_limit,
        render_wait_ms=args.render_wait_ms,
    )
    try:
        report, path = run_tech_audit(args.project_dir, config)
        notification = None
        if notify_role and report.get("new_high_impact_actions"):
            notification, notification_path = send_report_via_feishu_gateway(
                args.project_dir,
                Path(report["action_queue_path"]),
                title=f"Technical SEO: {len(report['new_high_impact_actions'])} new high-impact action(s)",
                role=notify_role,
                profile=profile,
                config_path=args.config,
            )
            report["notification_path"] = str(notification_path)
        if args.scheduled or load_schedule(args.project_dir).get("enabled"):
            report["schedule"] = mark_schedule_run(args.project_dir)
    except Exception:
        if args.scheduled:
            mark_schedule_run(args.project_dir)
        raise
    if args.json_output:
        print_json({"ok": report["collection_status"] != "failed", "path": str(path), **report, "notification": notification})
        return 0 if report["collection_status"] != "failed" else 1
    print(path)
    return 0 if report["collection_status"] != "failed" else 1


def cmd_tech_audit_continue(args: argparse.Namespace) -> int:
    report, path = continue_tech_audit(args.project_dir)
    if args.json_output:
        print_json({"ok": report["collection_status"] != "failed", "path": str(path), **report})
        return 0 if report["collection_status"] != "failed" else 1
    print(path)
    return 0 if report["collection_status"] != "failed" else 1


def cmd_tech_audit_recrawl(args: argparse.Namespace) -> int:
    config = CrawlConfig(
        max_urls=len(args.url),
        concurrency=args.concurrency,
        request_delay=args.delay,
        retries=args.retries,
        backoff=args.backoff,
        timeout=args.timeout,
        user_agent=args.user_agent,
        allow_private=args.allow_private,
        load_sitemap=False,
    )
    report, path = recrawl_urls(args.project_dir, args.url, config)
    if args.json_output:
        print_json({"ok": report["collection_status"] != "failed", "path": str(path), **report})
        return 0 if report["collection_status"] != "failed" else 1
    print(path)
    return 0 if report["collection_status"] != "failed" else 1


def cmd_tech_audit_rules(args: argparse.Namespace) -> int:
    payload = {"ok": True, "count": len(RULES), "rules": [{"rule_id": key, **vars(value)} for key, value in RULES.items()]}
    if args.json_output:
        print_json(payload)
    else:
        for rule in payload["rules"]:
            print(f"{rule['rule_id']}: {rule['title']} [{rule['default_severity']}]")
    return 0


def cmd_tech_audit_schedule(args: argparse.Namespace) -> int:
    if args.schedule_action == "set":
        if args.notify_role and not args.profile:
            raise ValueError("tech-audit notification schedules require an explicit --profile")
        payload = set_schedule(args.project_dir, args.every_minutes, notify_role=args.notify_role or "", profile=args.profile)
    elif args.schedule_action == "disable":
        payload = disable_schedule(args.project_dir)
    else:
        payload = load_schedule(args.project_dir)
    if args.json_output:
        print_json({"ok": True, "schedule": payload, "path": str(state.safe_project_path(args.project_dir, ".runtime/tech-audit/schedule.json"))})
    else:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0


def _running_tech_audit_status(project_dir: Path) -> tuple[dict, Path] | None:
    runs: list[Path] = []
    for relative_root in ("audits/tech-audit/runs", "audits/tech-audit/recrawls"):
        root = state.safe_project_path(project_dir, relative_root)
        if root.is_dir():
            runs.extend(root.glob("*/run.json"))
    for path in sorted(runs, key=lambda item: (item.stat().st_mtime, item.parent.name), reverse=True):
        try:
            status = state.read_json(path)
        except (OSError, ValueError, json.JSONDecodeError):
            continue
        if isinstance(status, dict) and status.get("status") == "running":
            return status, path
    return None


def cmd_tech_audit_status(args: argparse.Namespace) -> int:
    latest = state.safe_project_path(args.project_dir, "audits/tech-audit/latest.json")
    payload = {"ok": True, "status": "no_data", "schedule": load_schedule(args.project_dir)}
    if latest.is_file():
        payload.update({"status": "ready", "snapshot": state.read_json(latest), "path": str(latest)})
    if running := _running_tech_audit_status(args.project_dir):
        run, run_path = running
        payload.update({"status": "running", "run": run, "run_path": str(run_path)})
    if args.json_output:
        print_json(payload)
    else:
        if payload["status"] == "running":
            run = payload["run"]
            print(f"running: {run.get('phase', 'starting')} · {run.get('processed_urls', 0)} processed · {run.get('discovered_urls', 0)} discovered · {run.get('error_count', 0)} errors")
        else:
            print(payload["status"])
    return 0


def cmd_tech_audit_diff(args: argparse.Namespace) -> int:
    args.kind = "tech-audit"
    return cmd_audit_diff(args)


def cmd_tech_audit_issues(args: argparse.Namespace) -> int:
    if args.issues_action in {"migration-preview", "confirm"}:
        if args.issues_action == "migration-preview":
            from seo_workbench.tech_issues import preview_identity_migration
            payload = preview_identity_migration(args.project_dir)
        else:
            from seo_workbench.tech_confirmation import confirm_candidates
            payload = confirm_candidates(args.project_dir, limit=args.limit)
        print_json({"ok": True, **payload})
        return 0
    if args.issues_action == "status":
        issue = update_issue_status(
            args.project_dir,
            args.fingerprint,
            args.status,
            owner=args.owner or "",
            note=args.note or "",
        )
        payload = {"ok": True, "issue": issue}
    else:
        payload = {"ok": True, **list_issue_register(args.project_dir, status=args.status or "", owner=args.owner or "")}
    if args.json_output:
        print_json(payload)
        return 0
    if args.issues_action == "status":
        print(f"{payload['issue']['fingerprint']}: {payload['issue']['status']}")
    else:
        for issue in payload["issues"]:
            print(f"{issue['fingerprint']}: {issue['status']} {issue['rule_id']} {issue['url']}")
    return 0


def cmd_validate(args: argparse.Namespace) -> int:
    result = validate_project(args.project_dir)
    if args.json_output:
        print_json(result)
    else:
        print("ok" if result["ok"] else "failed")
        for issue in result["issues"]:
            print(f"{issue['severity']}: {issue['code']}: {issue['message']}")
    return 0 if result["ok"] else 1


def cmd_doctor(args: argparse.Namespace) -> int:
    result = run_doctor(args.project_dir)
    if args.json_output:
        print_json(result)
    else:
        print("ok" if result["ok"] else "attention needed")
        for check in result["checks"]:
            status = "ok" if check["ok"] else check["severity"]
            print(f"{status}: {check['name']} - {check['detail']}")
    return 0 if result["ok"] else 1


def cmd_content_import_draft(args: argparse.Namespace) -> int:
    report, path = import_draft(args.project_dir, args.from_file)
    if args.json_output:
        print_json({"ok": True, "path": str(path), **report})
        return 0
    print(path)
    return 0


def cmd_content_cluster_brief(args: argparse.Namespace) -> int:
    report, path = export_cluster_brief(args.project_dir, max_keywords=args.max_keywords)
    if args.json_output:
        print_json({"ok": True, "path": str(path), **report})
        return 0
    print(path)
    return 0


def cmd_content_import_clusters(args: argparse.Namespace) -> int:
    report, path = import_clusters(args.project_dir, args.from_file)
    if args.json_output:
        print_json({"ok": True, "path": str(path), **report})
        return 0
    print(path)
    return 0


def cmd_content_queue(args: argparse.Namespace) -> int:
    data = state.load_state(args.project_dir)
    items = data.get("contentQueue", [])
    if not isinstance(items, list):
        raise ValueError("state.contentQueue must be a list")
    if args.status:
        items = [item for item in items if isinstance(item, dict) and item.get("status") == args.status]
    payload = {"ok": True, "count": len(items), "items": items}
    if args.json_output:
        print_json(payload)
        return 0
    if not items:
        print("no content queue items")
        return 0
    for item in items:
        print(f"{item.get('id', '')}: {item.get('status', '')} {item.get('title', '')}")
    return 0


def cmd_content_status(args: argparse.Namespace) -> int:
    def mutate(data: dict) -> dict:
        return set_queue_status(data, args.item_id, args.status, note=args.note or "")

    item = state.mutate_state(args.project_dir, mutate)
    pipeline_synced = sync_pipeline_status(args.project_dir, args.item_id, item)
    if args.json_output:
        print_json({"ok": True, "item": item, "pipeline_synced": pipeline_synced})
        return 0
    print(f"{item['id']}: {item['status']}")
    return 0


def cmd_content_portfolio(args: argparse.Namespace) -> int:
    report, path = analyze_content_portfolio(
        args.project_dir,
        gsc_path=args.gsc_json,
        business_path=args.business_json,
    )
    if args.json_output:
        payload = {"ok": True, "path": str(path), **report}
        if getattr(args, "pages_command", None) == "refresh":
            payload = {
                key: payload[key]
                for key in (
                    "ok", "path", "schema_version", "collection_status", "generated_at",
                    "comparability", "count", "counts", "source_status", "mutation_performed",
                )
            }
        print_json(payload)
        return 0
    print(path)
    return 0


def cmd_pages_sitemap(args: argparse.Namespace) -> int:
    report, path = collect_pages_sitemap(
        args.project_dir,
        url=args.url or "",
        from_file=args.from_file,
        max_urls=args.max_urls,
    )
    portfolio_path: Path | None = None
    portfolio_report: dict[str, Any] | None = None
    if args.refresh:
        portfolio_report, portfolio_path = analyze_content_portfolio(args.project_dir)
    if args.json_output:
        payload: dict[str, Any] = {
            "ok": True,
            "path": str(path),
            "schema_version": report.get("schema_version"),
            "collection_status": report.get("collection_status"),
            "generated_at": report.get("generated_at"),
            "source": report.get("source"),
            "count": report.get("count"),
            "sitemaps": report.get("sitemaps"),
            "errors": report.get("errors"),
            "warnings": report.get("warnings"),
            "truncated": report.get("truncated"),
            "mutation_performed": False,
        }
        if portfolio_report is not None:
            payload["portfolio"] = {
                "path": str(portfolio_path),
                "collection_status": portfolio_report.get("collection_status"),
                "count": portfolio_report.get("count"),
                "counts": portfolio_report.get("counts"),
                "source_status": portfolio_report.get("source_status"),
            }
        print_json(payload)
        return 0
    print(path)
    if portfolio_path is not None:
        print(portfolio_path)
    return 0


def cmd_content_qc(args: argparse.Namespace) -> int:
    report, path = run_content_qc(args.project_dir, args.item_id)
    if args.json_output:
        print_json({"ok": True, "path": str(path), **report})
        return 0
    print(path)
    return 0


def cmd_content_publish_dry_run(args: argparse.Namespace) -> int:
    report, path = publish_dry_run(args.project_dir, args.item_id, blog_id=args.blog_id)
    if args.json_output:
        print_json({"ok": True, "path": str(path), **report})
        return 0
    print(path)
    return 0


def cmd_content_publish(args: argparse.Namespace) -> int:
    if not args.confirm:
        raise ValueError("content publish requires --confirm")
    if args.allow_warnings:
        raise ValueError("content publish cannot bypass warnings")
    report, path = publish_item(
        args.project_dir,
        args.item_id,
        blog_id=args.blog_id,
        timeout=args.timeout,
    )
    if args.json_output:
        print_json({"ok": report["collection_status"] == "complete", "path": str(path), **report})
        return 0 if report["collection_status"] == "complete" else 2
    print(path)
    return 0 if report["collection_status"] == "complete" else 2


def cmd_metadata_update(args: argparse.Namespace) -> int:
    if not args.dry_run and not args.confirm:
        raise ValueError("metadata update requires --confirm")
    if args.resource == "collection":
        report, path = update_collection_seo(
            args.project_dir,
            args.handle,
            args.seo_title or "",
            args.seo_description or "",
            args.body or "",
            dry_run=args.dry_run,
            timeout=args.timeout,
        )
    elif args.resource == "article":
        report, path = update_article_summary(
            args.project_dir,
            args.handle,
            args.summary or "",
            dry_run=args.dry_run,
            timeout=args.timeout,
        )
    else:
        report, path = update_product_seo(
            args.project_dir,
            args.handle,
            args.seo_title or "",
            args.seo_description or "",
            dry_run=args.dry_run,
            timeout=args.timeout,
        )
    if args.json_output:
        print_json({"ok": report["collection_status"] in ("complete", "dry-run"), "path": str(path), **report})
        return 0 if report["collection_status"] in ("complete", "dry-run") else 2
    print(path)
    return 0 if report["collection_status"] in ("complete", "dry-run") else 2


def cmd_content_report(args: argparse.Namespace) -> int:
    report_date = datetime.fromisoformat(args.date).date() if args.date else None
    summary, path = generate_content_report(args.project_dir, period=args.period, report_date=report_date)
    if args.json_output:
        print_json({"ok": True, "path": str(path), **summary})
        return 0
    print(path)
    return 0


def cmd_content_review_digest(args: argparse.Namespace) -> int:
    report, path = generate_review_digest(
        args.project_dir,
        item_id=args.item_id,
        profile=args.profile,
        config_path=args.config,
        bot_id=args.bot_id or "",
    )
    if args.json_output:
        print_json({"ok": True, "path": str(path), **report})
        return 0
    print(path)
    return 0


def cmd_content_review_push(args: argparse.Namespace) -> int:
    if not args.confirm:
        raise ValueError("content review-push requires --confirm")
    report, path = push_review_request(
        args.project_dir,
        args.item_id,
        role=args.role,
        profile=args.profile,
        config_path=args.config,
    )
    if args.json_output:
        print_json({"ok": True, "path": str(path), **report})
        return 0
    print(path)
    return 0


def cmd_content_ops(args: argparse.Namespace) -> int:
    report = build_content_ops(args.project_dir)
    if args.json_output:
        print_json({"ok": True, **report})
        return 0
    for action in report["actions"]:
        marker = "due" if action["due"] else "idle"
        print(f"{marker}: {action['id']} ({action['count']}) - {action['command']}")
    return 0


def cmd_content_index_queue(args: argparse.Namespace) -> int:
    report = list_due_for_indexing(args.project_dir)
    if args.json_output:
        print_json({"ok": True, **report})
        return 0
    for url in report["urls"]:
        print(url)
    return 0


def cmd_content_index_submit(args: argparse.Namespace) -> int:
    if not args.confirm:
        raise ValueError("content index-submit requires --confirm")
    report, path = submit_due_for_indexing(
        args.project_dir,
        profile=args.profile,
        limit=args.limit,
        timeout=args.timeout,
    )
    if args.json_output:
        print_json({"ok": report["collection_status"] in {"ok", "partial"}, "path": str(path), **report})
        return 0 if report["collection_status"] in {"ok", "partial"} else 2
    print(path)
    return 0 if report["collection_status"] in {"ok", "partial"} else 2


def cmd_content_index_status(args: argparse.Namespace) -> int:
    if args.notify_role and not args.confirm:
        raise ValueError("content index-status notifications require --confirm")
    if args.notify_role and not args.profile:
        raise ValueError("content index-status notifications require an explicit --profile")
    report, path = apply_gsc_index_status(
        args.project_dir,
        inspection_path=args.inspection_json,
        anomaly_days=args.anomaly_days,
    )
    newly_indexed = pending_index_notifications(args.project_dir, report["changes"])
    if args.notify_role and newly_indexed:
        _summary, report_path = generate_content_report(args.project_dir, period="daily")
        notification, notification_path = send_report_via_feishu_gateway(
            args.project_dir,
            report_path,
            title=f"BLOG indexed: {len(newly_indexed)} new",
            role=args.notify_role,
            profile=args.profile,
            config_path=args.config,
        )
        report["notification_sent"] = True
        report["notification"] = notification
        report["notification_path"] = str(notification_path)
        mark_index_notifications_sent(args.project_dir, [str(change["id"]) for change in newly_indexed])
        state.write_json(path, report)
    elif args.notify_role:
        report["notification_reason"] = "no newly indexed items"
    if args.json_output:
        print_json({"ok": True, "path": str(path), **report})
        return 0
    print(path)
    return 0


def cmd_content_brief(args: argparse.Namespace) -> int:
    report, path = export_writing_brief(args.project_dir, args.item_id)
    if args.json_output:
        print_json({"ok": True, "path": str(path), **report})
        return 0
    print(path)
    return 0


def cmd_content_revise_brief(args: argparse.Namespace) -> int:
    report, path = export_revision_brief(args.project_dir, args.item_id)
    if args.json_output:
        print_json({"ok": True, "path": str(path), **report})
        return 0
    print(path)
    return 0


def cmd_content_serp_competitors(args: argparse.Namespace) -> int:
    report, path = write_serp_competitors(
        args.project_dir,
        args.item_id,
        query=args.query or "",
        max_results=args.max_results,
        timeout=args.timeout,
    )
    if args.json_output:
        print_json({"ok": True, "path": str(path), **report})
        return 0
    print(path)
    return 0


def cmd_content_assets(args: argparse.Namespace) -> int:
    manifest, path = write_asset_manifest(args.project_dir, args.item_id)
    if args.json_output:
        print_json({"ok": True, "path": str(path), **manifest})
        return 0
    print(path)
    return 0


def cmd_content_asset_candidates(args: argparse.Namespace) -> int:
    report, path = write_asset_candidates_from_feishu(
        args.project_dir,
        args.item_id,
        profile=args.profile,
        config_path=args.config,
        limit=args.limit,
    )
    if args.json_output:
        print_json({"ok": report["collection_status"] in {"ok", "partial"}, "path": str(path), **report})
        return 0 if report["collection_status"] in {"ok", "partial"} else 2
    print(path)
    return 0 if report["collection_status"] in {"ok", "partial"} else 2


def cmd_content_describe_candidates(args: argparse.Namespace) -> int:
    if not args.no_writeback and not args.confirm:
        raise ValueError("content describe-candidates writeback requires --confirm")
    report, path = describe_asset_candidates(
        args.project_dir,
        args.item_id,
        profile=args.profile,
        config_path=args.config,
        manifest_path=args.manifest,
        limit=args.limit,
        write_back=not args.no_writeback,
    )
    if args.json_output:
        print_json({"ok": report["collection_status"] in {"ok", "partial"}, "path": str(path), **report})
        return 0 if report["collection_status"] in {"ok", "partial"} else 2
    print(path)
    return 0 if report["collection_status"] in {"ok", "partial"} else 2


def cmd_content_apply_assets(args: argparse.Namespace) -> int:
    report, path = apply_asset_urls(args.project_dir, args.item_id, manifest_path=args.manifest)
    if args.json_output:
        print_json({"ok": True, "path": str(path), **report})
        return 0
    print(path)
    return 0


def cmd_content_download_assets(args: argparse.Namespace) -> int:
    report, path = download_asset_files_from_feishu(
        args.project_dir,
        args.item_id,
        profile=args.profile,
        config_path=args.config,
        manifest_path=args.manifest,
    )
    if args.json_output:
        print_json({"ok": report["collection_status"] in {"ok", "partial"}, "path": str(path), **report})
        return 0 if report["collection_status"] in {"ok", "partial"} else 2
    print(path)
    return 0 if report["collection_status"] in {"ok", "partial"} else 2


def cmd_content_upload_assets(args: argparse.Namespace) -> int:
    report, path = upload_asset_files_to_shopify(
        args.project_dir,
        args.item_id,
        manifest_path=args.manifest,
        timeout=args.timeout,
    )
    if args.json_output:
        print_json({"ok": report["collection_status"] in {"ok", "partial"}, "path": str(path), **report})
        return 0 if report["collection_status"] in {"ok", "partial"} else 2
    print(path)
    return 0 if report["collection_status"] in {"ok", "partial"} else 2


def cmd_content_notify_report(args: argparse.Namespace) -> int:
    if not args.confirm:
        raise ValueError("content notify-report requires --confirm")
    report, path = send_report_via_feishu_gateway(
        args.project_dir,
        args.report_path,
        title=args.title,
        role=args.role,
        profile=args.profile,
        config_path=args.config,
    )
    if args.json_output:
        print_json({"ok": True, "path": str(path), **report})
        return 0
    print(path)
    return 0


def cmd_reports_list(args: argparse.Namespace) -> int:
    payload = list_report_archive(args.project_dir, query=args.q or "", category=args.category or "", year=args.year, month=args.month)
    if args.json_output:
        print_json({"ok": True, **payload})
        return 0
    for week in payload["weekly"]:
        marker = f"{week['checked']}/{week['total']} done" if week["total"] else "empty"
        print(f"{week['path']}: {marker}, {week['carry_over']} carried over")
    for category, reports in payload["categories"].items():
        for report in reports:
            print(f"{report['path']} [{category}]")
    return 0


def cmd_reports_new(args: argparse.Namespace) -> int:
    result = scaffold_weekly_report(
        args.project_dir,
        week=args.week,
        year=args.year,
        carry_over=not args.no_carry_over,
        force=args.force,
    )
    if args.json_output:
        print_json(result)
        return 0
    print(result["path"])
    return 0


def cmd_reports_presentation(args: argparse.Namespace) -> int:
    if args.reports_presentation_command == "status":
        payload = presentation_status(
            args.project_dir,
            year=args.year,
            week=args.week,
            max_statistics_age_hours=args.max_statistics_age_hours,
        )
        if args.json_output:
            print_json(payload)
            return 0
        print(payload["status"])
        return 0

    result, _path = generate_weekly_presentation(
        args.project_dir,
        year=args.year,
        week=args.week,
        max_statistics_age_hours=args.max_statistics_age_hours,
    )
    if args.json_output:
        print_json({"ok": True, **result})
        return 0
    print(result["path"])
    return 0


def cmd_keywords_collect(args: argparse.Namespace) -> int:
    result = collect_keywords(
        args.project_dir,
        google_ads_csv=args.google_ads_csv or [],
        semrush_xlsx=args.semrush_xlsx or [],
        gsc_search_json=args.gsc_search_json or [],
        autocomplete_seeds=args.autocomplete_seed or [],
        competitor_domains=args.competitor_domain or [],
        top_n=args.top_n,
        timeout=args.timeout,
        dry_run=args.dry_run,
    )
    payload = {"ok": True, **result}
    if args.json_output:
        print_json(payload)
        return 0
    print(result["path"])
    return 0


def cmd_changes_add(args: argparse.Namespace) -> int:
    change = record_change(
        args.project_dir,
        urls=args.url,
        change_type=args.change_type,
        hypothesis=args.hypothesis,
        metrics=args.metric,
        changed_at=args.changed_at,
        review_date=args.review_date,
        review_after_days=args.review_after_days,
        status=args.status,
        note=args.note or "",
    )
    if args.json_output:
        print_json({"ok": True, "change": change})
        return 0
    print(change["id"])
    return 0


def cmd_changes_list(args: argparse.Namespace) -> int:
    report = list_changes(args.project_dir, status=args.status or "", due=args.due, as_of=args.as_of)
    if args.json_output:
        print_json({"ok": True, **report})
        return 0
    for change in report["changes"]:
        print(f"{change['id']}: {change['status']} {change['change_type']} review {change['review_date']}")
    return 0


def cmd_changes_status(args: argparse.Namespace) -> int:
    change = update_change_status(args.project_dir, args.change_id, args.status, note=args.note or "")
    if args.json_output:
        print_json({"ok": True, "change": change})
        return 0
    print(f"{change['id']}: {change['status']}")
    return 0


def _load_json_arg(raw: str) -> Any:
    text = raw.strip()
    if text.startswith("@"):
        file_path = Path(text[1:])
        text = file_path.read_text(encoding="utf-8")
    return json.loads(text)


def cmd_plans(args: argparse.Namespace) -> int:
    command = getattr(args, "plans_command", "")
    base_revision = getattr(args, "base_revision", None)
    try:
        if command == "list":
            result = plans_board.list_plans(
                args.project_dir,
                status=args.status or "",
                goal=args.goal or "",
                source=args.source or "",
            )
            if args.json_output:
                print_json(result)
                return 0
            print(f"{result['count']} plans")
            for plan in result["plans"]:
                counts = plan.get("item_counts") or {}
                src = " / ".join(p for p in (plan.get("source_agent"), plan.get("skill")) if p) or "unspecified"
                print(f"  {plan['id']}  [{plan['status']}]  {plan['title']}  (goal: {plan['goal']} · {src} · {counts.get('total', 0)} items)")
            return 0

        if command == "add":
            items = _load_json_arg(args.items_json) if args.items_json else None
            result = plans_board.add_plan(
                args.project_dir,
                title=args.title,
                goal=args.goal,
                source_agent=args.source or "",
                skill=args.skill or "",
                status=args.status or "proposed",
                summary=args.summary or "",
                goal_key=args.goal_key or "",
                evidence_refs=args.evidence or [],
                notes=args.notes or "",
                created_at=getattr(args, "created_at", None),
                items=items,
                base_revision=base_revision,
            )
            if args.json_output:
                print_json(result)
                return 0
            plan = result["plan"]
            print(f"{plan['id']}: {plan['title']} [{plan['status']}] ({len(result['items'])} items)")
            return 0

        if command == "update":
            patch: dict[str, Any] = {}
            for field in ("title", "goal", "goal_key", "source", "skill", "status", "summary", "notes"):
                val = getattr(args, field, None)
                if val is not None:
                    patch["source_agent" if field == "source" else field] = val
            if getattr(args, "evidence", None) is not None:
                patch["evidence_refs"] = args.evidence
            result = plans_board.update_plan(
                args.project_dir,
                args.plan_id,
                patch,
                supersede_siblings=bool(getattr(args, "supersede_siblings", False)),
                actor=getattr(args, "actor", "") or "",
                status_note=getattr(args, "status_note", "") or "",
                base_revision=base_revision,
            )
            if args.json_output:
                print_json(result)
                return 0
            print(f"{result['plan']['id']}: {result['plan']['status']}")
            return 0

        if command == "delete":
            result = plans_board.delete_plan(
                args.project_dir,
                args.plan_id,
                delete_items=not bool(getattr(args, "keep_items", False)),
                base_revision=base_revision,
            )
            if args.json_output:
                print_json(result)
                return 0
            print(f"deleted {result['deleted_plan_id']} ({result['deleted_items']} items)")
            return 0

        if command == "compare":
            plan_ids = [item.strip() for item in (args.ids or "").split(",") if item.strip()] or None
            result = plans_board.compare_plans(args.project_dir, goal=args.goal or "", plan_ids=plan_ids)
            if args.json_output:
                print_json(result)
                return 0
            for group in result["groups"]:
                print(f"Goal: {group['goal']} ({group['goal_key']})")
                for plan in group["plans"]:
                    counts = plan.get("item_counts") or {}
                    print(f"  {plan['id']}  [{plan['status']}]  {plan['title']}  ({plan.get('source_agent') or 'agent'}: {counts.get('total', 0)} items)")
            return 0

        if command == "items":
            subcmd_name = getattr(args, "items_command", "")
            if subcmd_name == "list":
                result = plans_board.list_items(
                    args.project_dir,
                    plan_id=args.plan or "",
                    status=args.status or "",
                    leverage=args.leverage or "",
                    source=args.source or "",
                    priority=args.priority or "",
                    owner=args.owner or "",
                    url=args.url or "",
                    keyword=args.keyword or "",
                    query=args.query or "",
                )
                if args.json_output:
                    print_json(result)
                    return 0
                print(f"{result['count']} items")
                for item in result["items"]:
                    print(f"  {item['id']}  [{item['status']}]  [{item['leverage']}]  ({item['priority']})  {item['title']}")
                return 0

            if subcmd_name == "add":
                result = plans_board.add_item(
                    args.project_dir,
                    plan_id=args.plan,
                    title=args.title,
                    description=args.description or "",
                    leverage=args.leverage or "OWN",
                    status=args.status or "proposed",
                    priority=args.priority or "medium",
                    owner=args.owner or "",
                    urls=args.url or [],
                    keywords=args.keyword or [],
                    change_ids=args.change_id or [],
                    evidence_refs=args.evidence or [],
                    actor=args.actor or "",
                    note=args.note or "",
                    base_revision=base_revision,
                )
                if args.json_output:
                    print_json(result)
                    return 0
                item = result["item"]
                print(f"{item['id']}: {item['title']} [{item['status']}]")
                return 0

            if subcmd_name == "update":
                patch = {}
                for field in ("title", "description", "status", "priority", "leverage", "owner"):
                    val = getattr(args, field, None)
                    if val is not None:
                        patch[field] = val
                if getattr(args, "add_url", None):
                    patch["add_urls"] = args.add_url
                if getattr(args, "add_keyword", None):
                    patch["add_keywords"] = args.add_keyword
                if getattr(args, "add_change_id", None):
                    patch["add_change_ids"] = args.add_change_id
                result = plans_board.update_item(
                    args.project_dir,
                    args.item_id,
                    patch,
                    actor=args.actor or "",
                    note=args.note or "",
                    base_revision=base_revision,
                )
                if args.json_output:
                    print_json(result)
                    return 0
                item = result["item"]
                print(f"{item['id']}: {item['status']}")
                return 0

            if subcmd_name == "delete":
                result = plans_board.delete_item(args.project_dir, args.item_id, base_revision=base_revision)
                if args.json_output:
                    print_json(result)
                    return 0
                print(f"deleted {result['deleted_item_id']}")
                return 0
    except KeyError as exc:
        raise ValueError(exc.args[0] if exc.args else str(exc)) from exc

    raise ValueError(f"unsupported plans subcommand: {command}")


def cmd_updates(args: argparse.Namespace) -> int:
    command = getattr(args, "updates_command", "")
    try:
        if command == "sync":
            result = search_updates.sync_google_updates(args.project_dir, timeout=args.timeout)
            if args.json_output:
                print_json(result)
                return 0
            print(
                f"Synced {result['synced_count']} Google updates ({result['total_count']} stored; "
                f"last_synced_at={result['last_synced_at']})"
            )
            return 0

        if command == "list":
            result = search_updates.list_search_updates(
                args.project_dir,
                category=args.category or "",
                source=args.source or "",
            )
            if args.json_output:
                print_json(result)
                return 0
            print(f"{result['count']} search updates (last_synced_at={result['last_synced_at'] or 'never'})")
            for event in result["events"]:
                span = event["started_at"] + (f" -> {event['ended_at']}" if event.get("ended_at") else " (rolling out)")
                print(f"  {event['id']}  [{event['category']}]  {span}  {event['title']}")
            return 0

        if command == "add":
            result = search_updates.add_search_update(
                args.project_dir,
                title=args.title,
                started_at=args.started_at,
                ended_at=args.ended_at,
                category=args.category,
                url=args.url or "",
                summary=args.summary or "",
            )
            if args.json_output:
                print_json(result)
                return 0
            event = result["event"]
            print(f"{event['id']}: {event['title']} ({event['started_at']})")
            return 0

        if command == "delete":
            result = search_updates.delete_search_update(args.project_dir, args.event_id)
            if args.json_output:
                print_json(result)
                return 0
            print(f"deleted {result['deleted_event_id']}")
            return 0
    except KeyError as exc:
        raise ValueError(exc.args[0] if exc.args else str(exc)) from exc

    raise ValueError(f"unsupported updates subcommand: {command}")


def cmd_geo(args: argparse.Namespace) -> int:
    command = getattr(args, "geo_command", "")
    base_revision = getattr(args, "base_revision", None)
    if command == "show":
        view = geo_sheet.sheet_view(args.project_dir)
        if args.json_output:
            print_json(view)
            return 0
        summary = view["summary"]
        print(
            f"{summary['sets']} sets · {summary['questions']} questions x {summary['engines']} engines "
            f"({summary['observed_cells']}/{summary['cells']} cells observed)"
        )
        questions_by_set: dict[str, list[dict[str, Any]]] = {item["id"]: [] for item in view["sets"]}
        for question in view["questions"]:
            questions_by_set.setdefault(question.get("set_id", ""), []).append(question)
        for question_set in view["sets"]:
            print(f"set {question_set['id']}  {question_set['name']}")
            for question in questions_by_set.get(question_set["id"], []):
                tags = " ".join(tag for tag in (question.get("family") or "", "branded" if question.get("branded") else "") if tag)
                print(f"  {question['id']}  {question['text']}" + (f"  [{tags}]" if tags else ""))
        return 0

    if command == "metrics":
        metrics = geo_sheet.sheet_metrics(
            args.project_dir,
            set_id=args.set_id,
            engine_id=args.engine_id,
        )
        if args.json_output:
            print_json(metrics)
            return 0

        def fmt_rate(entry: dict[str, Any]) -> str:
            if entry["rate"] is None:
                return f"not observed (0/{entry['denominator']})"
            return f"{entry['rate'] * 100:.1f}% ({entry['count']}/{entry['denominator']})"

        neutral = metrics["neutral"]
        print(
            f"Neutral baseline ({neutral['questions']} questions): "
            f"coverage {fmt_rate(neutral['coverage'])} | "
            f"mention {fmt_rate(neutral['mention_rate'])} | "
            f"recommend {fmt_rate(neutral['recommendation_rate'])} | "
            f"cited {fmt_rate(neutral['citation_rate'])} | "
            f"owned-url {fmt_rate(neutral['owned_url_citation_rate'])}"
        )
        branded = metrics["branded"]
        if branded["questions"]:
            print(
                f"Branded checks ({branded['questions']} questions): "
                f"coverage {fmt_rate(branded['coverage'])} | "
                f"mention {fmt_rate(branded['mention_rate'])} | "
                f"cited {fmt_rate(branded['citation_rate'])}"
            )
        if metrics["competitor_ranking"]:
            print("Competitor exposure ranking (neutral answered):")
            for row in metrics["competitor_ranking"]:
                rank_label = f"#{row['rank']}" if row["rank"] is not None else "-"
                rate_label = f"{row['exposure_rate'] * 100:.1f}%" if row["exposure_rate"] is not None else "n/a"
                tag = " [brand]" if row["is_brand"] else f" (missed by brand: {row['missed_by_brand']})"
                print(f"  {rank_label}  {row['name']}: {row['mentions']}/{row['denominator']} ({rate_label}){tag}")
        if metrics["cited_pages"]:
            print("Top cited pages:")
            for page in metrics["cited_pages"][:10]:
                scope = "owned" if page["owned"] else "third-party"
                print(f"  {page['citations']}x  [{scope}]  {page['url']}")
        return 0

    if command == "set":
        action = args.set_command
        if action == "add":
            view = geo_sheet.add_set(
                args.project_dir,
                args.name,
                note=args.note or "",
                goal=args.goal or "",
                base_revision=base_revision,
            )
            payload = {"ok": True, "set": view["sets"][-1], "revision": view["revision"]}
        elif action == "update":
            patch = {}
            for field, value in (("name", args.name), ("note", args.note), ("goal", args.goal)):
                if value is not None:
                    patch[field] = value
            view = geo_sheet.update_set(args.project_dir, args.set_id, patch, base_revision=base_revision)
            payload = {
                "ok": True,
                "set": next(item for item in view["sets"] if item["id"] == args.set_id),
                "revision": view["revision"],
            }
        elif action == "move":
            view = geo_sheet.sheet_view(args.project_dir)
            ids = [item["id"] for item in view["sets"]]
            if args.set_id not in ids:
                raise ValueError(f"set not found: {args.set_id}")
            if args.index < 0 or args.index >= len(ids):
                raise ValueError(f"index must be between 0 and {max(len(ids) - 1, 0)}")
            ids.insert(args.index, ids.pop(ids.index(args.set_id)))
            view = geo_sheet.reorder_sets(args.project_dir, ids, base_revision=base_revision)
            payload = {"ok": True, "order": [item["id"] for item in view["sets"]], "revision": view["revision"]}
        else:
            view = geo_sheet.delete_set(args.project_dir, args.set_id, base_revision=base_revision)
            payload = {"ok": True, "deleted": args.set_id, "revision": view["revision"]}
    elif command == "question":
        action = args.question_command
        if action == "add":
            view = geo_sheet.add_question(
                args.project_dir,
                args.text,
                family=args.family or "",
                branded=args.branded or False,
                note=args.note or "",
                set_id=args.set_id,
                base_revision=base_revision,
            )
            payload = {"ok": True, "question": view["questions"][-1], "revision": view["revision"]}
        elif action == "update":
            patch = {}
            for field, value in (
                ("text", args.text),
                ("family", args.family),
                ("branded", args.branded),
                ("note", args.note),
                ("set_id", args.set_id),
            ):
                if value is not None:
                    patch[field] = value
            view = geo_sheet.update_question(args.project_dir, args.question_id, patch, base_revision=base_revision)
            payload = {
                "ok": True,
                "question": next(item for item in view["questions"] if item["id"] == args.question_id),
                "revision": view["revision"],
            }
        elif action == "remove":
            view = geo_sheet.delete_question(args.project_dir, args.question_id, base_revision=base_revision)
            payload = {"ok": True, "deleted": args.question_id, "revision": view["revision"]}
        else:
            view = geo_sheet.sheet_view(args.project_dir)
            question = next((item for item in view["questions"] if item["id"] == args.question_id), None)
            if question is None:
                raise ValueError(f"question not found: {args.question_id}")
            question_set_id = question.get("set_id")
            ids = [item["id"] for item in view["questions"] if item.get("set_id") == question_set_id]
            set_question = args.set_id or question_set_id
            if set_question != question_set_id:
                raise ValueError(f"question {args.question_id} is not in set: {set_question}")
            if args.index < 0 or args.index >= len(ids):
                raise ValueError(f"index must be between 0 and {max(len(ids) - 1, 0)}")
            ids.insert(args.index, ids.pop(ids.index(args.question_id)))
            view = geo_sheet.reorder_questions(
                args.project_dir, ids, base_revision=base_revision, set_id=question_set_id
            )
            payload = {
                "ok": True,
                "set_id": question_set_id,
                "order": [item["id"] for item in view["questions"] if item.get("set_id") == question_set_id],
                "revision": view["revision"],
            }
    elif command == "engine":
        action = args.engine_command
        if action == "add":
            view = geo_sheet.add_engine(
                args.project_dir,
                args.label,
                url=args.url or "",
                anonymous_default=args.anonymous_default if args.anonymous_default is not None else True,
                note=args.note or "",
                base_revision=base_revision,
            )
            payload = {"ok": True, "engine": view["engines"][-1], "revision": view["revision"]}
        elif action == "update":
            patch = {}
            for field, value in (
                ("label", args.label),
                ("url", args.url),
                ("anonymous_default", args.anonymous_default),
                ("note", args.note),
            ):
                if value is not None:
                    patch[field] = value
            view = geo_sheet.update_engine(args.project_dir, args.engine_id, patch, base_revision=base_revision)
            payload = {
                "ok": True,
                "engine": next(item for item in view["engines"] if item["id"] == args.engine_id),
                "revision": view["revision"],
            }
        else:
            view = geo_sheet.delete_engine(args.project_dir, args.engine_id, base_revision=base_revision)
            payload = {"ok": True, "deleted": args.engine_id, "revision": view["revision"]}
    elif command == "grounding":
        patch = {}
        for field in ("brand", "site", "market", "audience", "notes"):
            value = getattr(args, field)
            if value is not None:
                patch[field] = value
        if args.alias:
            patch["aliases"] = args.alias
        if args.disambiguation:
            patch["disambiguation"] = args.disambiguation
        if args.competitor:
            patch["competitors"] = args.competitor
        view = geo_sheet.update_grounding(args.project_dir, patch, base_revision=base_revision)
        payload = {"ok": True, "grounding": view["grounding"], "revision": view["revision"]}
    elif command == "observe":
        answer = args.answer
        if args.answer_file:
            answer = args.answer_file.read_text(encoding="utf-8")
        payload_input = {"note": args.note or ""}
        if args.status:
            payload_input["status"] = args.status
        if answer is not None:
            payload_input["answer"] = answer
        if args.citation:
            payload_input["citations"] = args.citation
        if args.competitor_mentioned:
            payload_input["competitors_mentioned"] = args.competitor_mentioned
        if args.captured_at:
            payload_input["captured_at"] = args.captured_at
        signals = {}
        for key in geo_sheet.SIGNAL_KEYS:
            value = getattr(args, key)
            if value is not None:
                signals[key] = {"yes": True, "no": False, "unknown": None}[value]
        if signals:
            payload_input["signals"] = signals
        if args.signed_in or args.anonymous or args.capture_note or args.session:
            capture = {
                "session": args.session or "",
                "note": args.capture_note or "",
            }
            if args.signed_in:
                capture["anonymous"] = False
                capture["logged_out"] = False
            elif args.anonymous:
                capture["anonymous"] = True
                capture["logged_out"] = True
            payload_input["capture"] = capture
        view = geo_sheet.save_observation(
            args.project_dir,
            args.question_id,
            args.engine_id,
            payload_input,
            base_revision=base_revision,
        )
        observation = next(
            item
            for item in view["observations"]
            if item["question_id"] == args.question_id and item["engine_id"] == args.engine_id
        )
        payload = {"ok": True, "observation": observation, "revision": view["revision"]}
    else:
        view = geo_sheet.delete_observation(
            args.project_dir,
            args.question_id,
            args.engine_id,
            base_revision=base_revision,
        )
        payload = {"ok": True, "cleared": f"{args.question_id}/{args.engine_id}", "revision": view["revision"]}

    if args.json_output:
        print_json(payload)
        return 0
    print(payload.get("revision", payload.get("ok")))
    return 0


def cmd_changes_evaluate(args: argparse.Namespace) -> int:
    if args.refresh_gsc:
        report, path = evaluate_change_with_fresh_gsc(
            args.project_dir,
            args.change_id,
            business_path=args.business_json,
            timeout=args.timeout,
        )
    else:
        report, path = evaluate_change(
            args.project_dir,
            args.change_id,
            gsc_path=args.gsc_json,
            business_path=args.business_json,
        )
    if args.json_output:
        print_json({"ok": True, "path": str(path), **report})
        return 0
    print(path)
    return 0


def cmd_business_signals_import(args: argparse.Namespace) -> int:
    report, path = import_business_signals(args.project_dir, args.from_file)
    if args.json_output:
        print_json({"ok": True, "path": str(path), **report})
        return 0
    print(path)
    return 0


def cmd_backlinks(args: argparse.Namespace) -> int:
    if args.backlinks_command == "import":
        report, path = import_backlink_snapshot(
            args.project_dir,
            args.from_file,
            source=args.source,
            complete=args.complete,
            captured_at=args.captured_at or "",
        )
        payload = {"ok": True, "path": str(path), **report}
    elif args.backlinks_command == "status":
        payload = {"ok": True, **backlink_status(args.project_dir, source=args.source or "")}
    else:
        try:
            if args.backlinks_command == "collect":
                report, path = collect_dataforseo_backlinks(
                    args.project_dir,
                    confirm_paid=args.confirm_paid,
                    max_links=args.max_links,
                    timeout=args.timeout,
                )
            else:
                report, path = collect_dataforseo_gap(
                    args.project_dir,
                    args.competitor,
                    confirm_paid=args.confirm_paid,
                    limit=args.limit,
                    timeout=args.timeout,
                )
            payload = {"ok": True, "path": str(path), **report}
        except dataforseo.DataForSeoCredentialsError as exc:
            payload = {"ok": False, "collection_status": "needs_credentials", "error": str(exc)}
        except dataforseo.DataForSeoUnavailable as exc:
            payload = {"ok": False, "collection_status": "provider_unavailable", "error": str(exc)}
    if args.json_output:
        print_json(payload)
        return 0 if payload["ok"] else 1
    print(payload.get("path", payload.get("collection_status", "unknown")))
    return 0 if payload["ok"] else 1


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="seo-workbench",
        description="Project-scoped SEO evidence, statistics, technical audit, and content operations CLI.",
    )
    project_group = parser.add_mutually_exclusive_group()
    project_group.add_argument("--project", help="Project id under projects/, for example example-store")
    project_group.add_argument("--project-dir", type=Path, help="Explicit project directory")
    # UI flags on the root parser: bare `./seo [flags]` opens the UI.
    _register_ui_flags(parser)
    sub = parser.add_subparsers(dest="command", required=False)
    from seo_workbench.clarity_cli import register as register_clarity
    from seo_workbench.bing_cli import register as register_bing
    from seo_workbench.feishu_cli import register as register_feishu
    from seo_workbench.project_backup_cli import register as register_project_backup

    register_clarity(sub)
    register_bing(sub)
    register_feishu(sub)
    register_project_backup(sub)

    def subcmd(parent_sub, name: str, summary: str, detail: str | None = None):
        return parent_sub.add_parser(name, help=summary, description=detail or summary)

    projects = subcmd(sub, "projects", "List projects under projects/")
    projects.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    projects.set_defaults(func=cmd_projects)

    init = subcmd(sub, "init", "Initialize a project directory and manifest")
    init.add_argument("type", choices=["shopify", "shopify-headless", "general", "existing"], help="Storefront or project preset type")
    init.add_argument("--name", required=True, help="Human-readable store or project name")
    init.add_argument("--url", required=True, help="Canonical public site URL")
    init.add_argument("--description", help="Short project summary")
    init.add_argument("--framework", help="Frontend framework name")
    init.add_argument("--hosting", help="Hosting platform name")
    init.add_argument("--cms", help="CMS platform name")
    init.add_argument("--force", action="store_true", help="Overwrite an existing project manifest")
    init.set_defaults(func=cmd_init)

    evidence = subcmd(sub, "evidence", "Collect raw, rendered, technology, or performance evidence")
    evidence.add_argument("--timeout", type=float, default=15, help="Per-request HTTP timeout in seconds (default: 15)")
    evidence.add_argument("--sample-limit", type=int, default=50, help="Maximum sampled items per probe (default: 50)")
    evidence.add_argument("--crawl-limit", type=int, default=5, help="Maximum additional same-host routes to crawl (0 for single URL, default: 5)")
    evidence.add_argument("--output-dir", type=Path, help="Override output directory for collected artifacts")
    evidence.add_argument("--rendered", action="store_true", help="Also run Playwright rendered checks")
    evidence.add_argument("--technology", action="store_true", help="Also run technology stack detection")
    evidence.add_argument("--performance", action="store_true", help="Also run Lighthouse performance audit")
    evidence.add_argument("--performance-runs", type=int, default=5, help="Number of sequential Lighthouse runs (default: 5)")
    evidence.add_argument("--performance-form-factor", choices=["mobile", "desktop"], default="mobile", help="Lighthouse form factor (default: mobile)")
    evidence.add_argument("--crux", action="store_true", help="Also collect CrUX field data if configured")
    evidence.add_argument("--gsc", action="store_true", help="Also collect GSC evidence if authorized")
    evidence.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    evidence.set_defaults(func=cmd_evidence)

    technology = subcmd(sub, "technology", "Detect site technologies and runtime architecture signals")
    technology.add_argument("--timeout", type=float, default=20, help="HTTP timeout in seconds (default: 20)")
    technology.add_argument("--scan-mode", choices=("fast", "balanced"), default="balanced", help="Detection depth: fast (headers/raw HTML) or balanced (Wappalyzer + runtime)")
    technology.add_argument("--output-dir", type=Path, help="Override output directory for technology artifacts")
    technology.add_argument("--allow-private", action="store_true", help="Allow private/loopback network targets")
    technology.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    technology.set_defaults(func=cmd_technology)

    performance = subcmd(sub, "performance", "Run sequential Lighthouse performance audits")
    performance.add_argument("--runs", type=int, default=5, help="Number of sequential Lighthouse runs (default: 5)")
    performance.add_argument("--form-factor", choices=["mobile", "desktop"], default="mobile", help="Device form factor to emulate (default: mobile)")
    performance.add_argument("--timeout", type=float, default=45, help="Per-run timeout in seconds (default: 45)")
    performance.add_argument("--output-dir", type=Path, help="Override output directory for performance artifacts")
    performance.add_argument("--allow-private", action="store_true", help="Allow private/loopback network targets")
    performance.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    performance.set_defaults(func=cmd_performance)

    crux = subcmd(sub, "crux", "Collect Chrome UX Report field metrics and 40-week history")
    crux.add_argument("--url", help="Target URL or origin override (defaults to project URL)")
    crux.add_argument(
        "--form-factor",
        action="append",
        choices=["aggregate", "mobile", "desktop", "tablet"],
        help="Form factors to query (repeatable; default queries aggregate, mobile, desktop)",
    )
    crux.add_argument("--timeout", type=float, default=15, help="HTTP timeout in seconds (default: 15)")
    crux.add_argument("--output-dir", type=Path, help="Override output directory for CrUX artifacts")
    crux.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    crux.set_defaults(func=cmd_crux)

    gsc = subcmd(sub, "gsc", "Google Search Console auth, bindings, and read-only collection")
    gsc_sub = gsc.add_subparsers(dest="gsc_command", required=True)

    gsc_auth = subcmd(gsc_sub, "auth", "Authenticate a Search Console OAuth or service-account profile")
    gsc_auth.add_argument("--profile", default="default", help="Credential profile name (default: default)")
    credential = gsc_auth.add_mutually_exclusive_group(required=True)
    credential.add_argument("--client-secret", type=Path, help="Path to Desktop OAuth client-secret JSON")
    credential.add_argument("--service-account", type=Path, help="Path to Google service-account JSON")
    gsc_auth.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    gsc_auth.set_defaults(func=cmd_gsc_auth)

    gsc_properties = subcmd(gsc_sub, "properties", "List accessible Search Console properties")
    gsc_properties.add_argument("--profile", default="default", help="Credential profile name (default: default)")
    gsc_properties.add_argument("--timeout", type=float, default=20, help="HTTP timeout in seconds (default: 20)")
    gsc_properties.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    gsc_properties.set_defaults(func=cmd_gsc_properties)

    gsc_bind = subcmd(gsc_sub, "bind", "Bind an exact Search Console property to this project")
    gsc_bind.add_argument("--profile", default="default", help="Credential profile name (default: default)")
    gsc_bind.add_argument("--property", required=True, help="Search Console property identifier (e.g. sc-domain:example.com)")
    gsc_bind.add_argument("--timeout", type=float, default=20, help="HTTP timeout in seconds (default: 20)")
    gsc_bind.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    gsc_bind.set_defaults(func=cmd_gsc_bind)

    gsc_performance = subcmd(
        gsc_sub,
        "performance",
        "Collect finalized Search Analytics page/query/country/device aggregates",
        "Collect finalized Search Analytics aggregates across page, query, query-page, country, and device dimensions (no CLI regex/country/device filter flags).",
    )
    gsc_performance.add_argument("--days", type=int, default=28, help="Window length in days (default: 28)")
    gsc_performance.add_argument("--compare", action=argparse.BooleanOptionalAction, default=True, help="Include equal-length preceding comparison window (default: true)")
    gsc_performance.add_argument("--timeout", type=float, default=30, help="HTTP timeout in seconds (default: 30)")
    gsc_performance.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    gsc_performance.set_defaults(func=cmd_gsc_performance)

    gsc_inspect = subcmd(gsc_sub, "inspect", "Inspect indexed-version status for representative URLs")
    gsc_inspect.add_argument("--url", action="append", help="Specific same-property URL to inspect (repeatable)")
    gsc_inspect.add_argument("--limit", type=int, default=10, help="Maximum representative URLs to inspect (default: 10)")
    gsc_inspect.add_argument("--timeout", type=float, default=30, help="HTTP timeout in seconds (default: 30)")
    gsc_inspect.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    gsc_inspect.set_defaults(func=cmd_gsc_inspect)

    gsc_sitemaps = subcmd(gsc_sub, "sitemaps", "Collect Search Console sitemap status")
    gsc_sitemaps.add_argument("--timeout", type=float, default=30, help="HTTP timeout in seconds (default: 30)")
    gsc_sitemaps.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    gsc_sitemaps.set_defaults(func=cmd_gsc_sitemaps)

    gsc_collect = subcmd(gsc_sub, "collect", "Collect combined Search Analytics, sitemaps, and URL Inspection")
    gsc_collect.add_argument("--days", type=int, default=28, help="Search Analytics window length in days (default: 28)")
    gsc_collect.add_argument("--inspection-limit", type=int, default=10, help="Maximum URLs for URL Inspection (default: 10)")
    gsc_collect.add_argument("--timeout", type=float, default=30, help="HTTP timeout in seconds (default: 30)")
    gsc_collect.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    gsc_collect.set_defaults(func=cmd_gsc_collect)

    ga4 = subcmd(sub, "ga4", "Google Analytics 4 auth, bindings, and read-only collection")
    ga4_sub = ga4.add_subparsers(dest="ga4_command", required=True)

    ga4_auth = subcmd(ga4_sub, "auth", "Authenticate a GA4 OAuth or service-account profile")
    ga4_auth.add_argument("--profile", default="default", help="Credential profile name (default: default)")
    ga4_credential = ga4_auth.add_mutually_exclusive_group(required=True)
    ga4_credential.add_argument("--client-secret", type=Path, help="Path to Desktop OAuth client-secret JSON")
    ga4_credential.add_argument("--service-account", type=Path, help="Path to Google service-account JSON")
    ga4_auth.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    ga4_auth.set_defaults(func=cmd_ga4_auth)

    ga4_import = subcmd(ga4_sub, "import", "Import a pre-authorized analytics.readonly OAuth token")
    ga4_import.add_argument("--profile", default="default", help="Credential profile name (default: default)")
    ga4_import.add_argument("--credential", type=Path, required=True, help="Path to exported OAuth token JSON")
    ga4_import.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    ga4_import.set_defaults(func=cmd_ga4_import)

    ga4_properties = subcmd(ga4_sub, "properties", "List accessible GA4 properties")
    ga4_properties.add_argument("--profile", default="default", help="Credential profile name (default: default)")
    ga4_properties.add_argument("--timeout", type=float, default=20, help="HTTP timeout in seconds (default: 20)")
    ga4_properties.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    ga4_properties.set_defaults(func=cmd_ga4_properties)

    ga4_bind = subcmd(ga4_sub, "bind", "Bind an exact GA4 numeric property to this project")
    ga4_bind.add_argument("--profile", default="default", help="Credential profile name (default: default)")
    ga4_bind.add_argument("--property", required=True, help="Numeric GA4 property ID")
    ga4_bind.add_argument("--timeout", type=float, default=20, help="HTTP timeout in seconds (default: 20)")
    ga4_bind.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    ga4_bind.set_defaults(func=cmd_ga4_bind)

    ga4_collect = subcmd(ga4_sub, "collect", "Collect read-only GA4 landing-page and channel aggregates")
    ga4_collect.add_argument("--days", type=int, default=28, help="Window length in days (default: 28)")
    ga4_collect.add_argument("--end-date", type=date.fromisoformat, help="Inclusive window end date (YYYY-MM-DD; defaults to 2 days ago)")
    ga4_collect.add_argument("--timeout", type=float, default=30, help="HTTP timeout in seconds (default: 30)")
    ga4_collect.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    ga4_collect.set_defaults(func=cmd_ga4_collect)

    shopify_orders = subcmd(sub, "shopify-orders", "Collect product-level net revenue from Shopify Admin API")
    shopify_orders_sub = shopify_orders.add_subparsers(dest="shopify_orders_command", required=True)

    shopify_orders_collect = subcmd(shopify_orders_sub, "collect", "Collect two aligned windows of product-level net order aggregates")
    shopify_orders_collect.add_argument("--days", type=int, default=28, help="Window length in days (default: 28)")
    shopify_orders_collect.add_argument("--end-date", type=date.fromisoformat, help="Inclusive window end date (YYYY-MM-DD)")
    shopify_orders_collect.add_argument("--timeout", type=float, default=30, help="HTTP timeout in seconds (default: 30)")
    shopify_orders_collect.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    shopify_orders_collect.set_defaults(func=cmd_shopify_orders_collect)

    audit_diff = subcmd(sub, "audit-diff", "Compare comparable audit snapshots to detect regressions")
    audit_diff.add_argument("--kind", choices=["all", *AUDIT_KINDS], default="all", help="Audit kind to diff (default: all)")
    audit_diff.add_argument("--from", type=Path, dest="baseline_path", help="Explicit baseline snapshot path (requires single --kind)")
    audit_diff.add_argument("--to", type=Path, dest="current_path", help="Explicit current snapshot path (requires single --kind)")
    audit_diff.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    audit_diff.set_defaults(func=cmd_audit_diff)

    tech_audit = subcmd(sub, "tech-audit", "Deterministic site crawl, rule evaluation, and issue ledger")
    tech_audit_sub = tech_audit.add_subparsers(dest="tech_audit_command", required=True)

    tech_run = subcmd(tech_audit_sub, "run", "Run a deterministic technical SEO site crawl")
    tech_run.add_argument("--max-urls", type=int, default=1000, help="Maximum URLs to crawl in this run (default: 1000)")
    tech_run.add_argument("--concurrency", type=int, default=DEFAULT_CONCURRENCY, help="Concurrent HTTP requests (default: 2)")
    tech_run.add_argument("--delay", type=float, default=DEFAULT_REQUEST_DELAY, help="Per-request delay in seconds")
    tech_run.add_argument("--retries", type=int, default=2, help="Transport retry count (default: 2)")
    tech_run.add_argument("--backoff", type=float, default=DEFAULT_BACKOFF, help="Retry backoff base in seconds")
    tech_run.add_argument("--timeout", type=float, default=15.0, help="Per-request timeout in seconds (default: 15.0)")
    tech_run.add_argument("--user-agent", default=DEFAULT_USER_AGENT, help="Crawler User-Agent string")
    tech_run.add_argument("--include-subdomains", action="store_true", help="Also crawl same-root subdomains")
    tech_run.add_argument("--load-sitemap", action=argparse.BooleanOptionalAction, default=True, help="Seed discovery from XML sitemaps (default: true)")
    tech_run.add_argument("--sitemap", action="append", default=[], help="Explicit sitemap URL override (repeatable)")
    tech_run.add_argument("--max-sitemaps", type=int, default=20, help="Maximum sitemaps to expand (default: 20)")
    tech_run.add_argument("--max-redirects", type=int, default=10, help="Maximum redirects per request (default: 10)")
    tech_run.add_argument("--high-depth", type=int, default=3, help="Crawl depth threshold for deep-page rule (default: 3)")
    tech_run.add_argument("--slow-ms", type=int, default=1000, help="Response-time threshold in ms for SLOW_RESPONSE (default: 1000)")
    tech_run.add_argument("--large-html-bytes", type=int, default=500000, help="HTML size threshold in bytes (default: 500000)")
    tech_run.add_argument("--allow-private", action="store_true", help="Allow private/loopback network targets")
    tech_run.add_argument("--rendered", action="store_true", help="Also capture Playwright rendered samples")
    tech_run.add_argument("--render-limit", type=int, default=5, help="Maximum pages to render with Playwright (default: 5)")
    tech_run.add_argument("--render-wait-ms", type=int, default=2500, help="Post-load render settle wait in ms (default: 2500)")
    tech_run.add_argument("--refresh-gsc", action="store_true", help="Refresh read-only GSC metrics before prioritizing issues")
    tech_run.add_argument("--gsc-days", type=int, default=28, help="GSC window length in days when --refresh-gsc is set (default: 28)")
    tech_run.add_argument("--gsc-inspection-limit", type=int, default=10, help="Maximum GSC URL Inspection checks (default: 10)")
    tech_run.add_argument("--scheduled", action="store_true", help="Respect configured schedule interval and notify only on new critical/high issues")
    tech_run.add_argument("--notify-role", help="Feishu notification role override")
    tech_run.add_argument("--profile", help="Feishu profile override")
    tech_run.add_argument("--config", type=Path, help="Explicit notification config path")
    tech_run.add_argument("--confirm", action="store_true", help="Confirm sending external notifications when configured")
    tech_run.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    tech_run.set_defaults(func=cmd_tech_audit_run)

    tech_continue = subcmd(tech_audit_sub, "continue", "Continue crawling the remaining queue from the latest run")
    tech_continue.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    tech_continue.set_defaults(func=cmd_tech_audit_continue)

    tech_recrawl = subcmd(tech_audit_sub, "recrawl", "Recrawl specific crawled URLs without updating issue verification")
    tech_recrawl.add_argument("--url", action="append", required=True, help="Crawled same-host/subdomain URL to recrawl (repeatable)")
    tech_recrawl.add_argument("--concurrency", type=int, default=DEFAULT_CONCURRENCY, help="Concurrent HTTP requests")
    tech_recrawl.add_argument("--delay", type=float, default=DEFAULT_REQUEST_DELAY, help="Per-request delay in seconds")
    tech_recrawl.add_argument("--retries", type=int, default=2, help="Transport retry count (default: 2)")
    tech_recrawl.add_argument("--backoff", type=float, default=DEFAULT_BACKOFF, help="Retry backoff base in seconds")
    tech_recrawl.add_argument("--timeout", type=float, default=15.0, help="Per-request timeout in seconds (default: 15.0)")
    tech_recrawl.add_argument("--user-agent", default=DEFAULT_USER_AGENT, help="Crawler User-Agent string")
    tech_recrawl.add_argument("--allow-private", action="store_true", help="Allow private/loopback network targets")
    tech_recrawl.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    tech_recrawl.set_defaults(func=cmd_tech_audit_recrawl)

    tech_rules = subcmd(tech_audit_sub, "rules", "List registered deterministic technical SEO rules")
    tech_rules.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    tech_rules.set_defaults(func=cmd_tech_audit_rules)

    tech_status = subcmd(tech_audit_sub, "status", "Show latest technical audit run status and summary")
    tech_status.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    tech_status.set_defaults(func=cmd_tech_audit_status)

    tech_diff = subcmd(tech_audit_sub, "diff", "Compare two technical audit snapshots")
    tech_diff.add_argument("--from", type=Path, dest="baseline_path", help="Baseline tech-audit snapshot JSON path")
    tech_diff.add_argument("--to", type=Path, dest="current_path", help="Current tech-audit snapshot JSON path")
    tech_diff.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    tech_diff.set_defaults(func=cmd_tech_audit_diff)

    tech_schedule = subcmd(tech_audit_sub, "schedule", "Configure recurring technical audit schedule")
    tech_schedule_sub = tech_schedule.add_subparsers(dest="schedule_action", required=True)
    schedule_set = subcmd(tech_schedule_sub, "set", "Set recurring crawl interval and notification settings")
    schedule_set.add_argument("--every-minutes", type=int, required=True, help="Crawl interval in minutes")
    schedule_set.add_argument("--notify-role", help="Feishu notification role")
    schedule_set.add_argument("--profile", default="", help="Feishu profile name")
    schedule_set.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    schedule_set.set_defaults(func=cmd_tech_audit_schedule)
    schedule_show = subcmd(tech_schedule_sub, "show", "Show current technical audit schedule")
    schedule_show.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    schedule_show.set_defaults(func=cmd_tech_audit_schedule)
    schedule_disable = subcmd(tech_schedule_sub, "disable", "Disable recurring technical audit schedule")
    schedule_disable.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    schedule_disable.set_defaults(func=cmd_tech_audit_schedule)

    tech_issues = subcmd(tech_audit_sub, "issues", "Inspect and manage technical issue ledger entries")
    tech_issues_sub = tech_issues.add_subparsers(dest="issues_action", required=True)
    tech_preview = subcmd(tech_issues_sub, "migration-preview", "Preview legacy issue-identity migration without writing")
    tech_preview.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    tech_preview.set_defaults(func=cmd_tech_audit_issues)
    tech_confirm = subcmd(tech_issues_sub, "confirm", "List candidate issues awaiting confirmation")
    tech_confirm.add_argument("--limit", type=int, default=50, help="Maximum candidate issues to return (default: 50)")
    tech_confirm.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    tech_confirm.set_defaults(func=cmd_tech_audit_issues)
    tech_issues_list = subcmd(tech_issues_sub, "list", "List tracked technical issues")
    tech_issues_list.add_argument("--status", choices=ISSUE_STATUSES, help="Filter by issue workflow status")
    tech_issues_list.add_argument("--owner", help="Filter by assigned owner")
    tech_issues_list.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    tech_issues_list.set_defaults(func=cmd_tech_audit_issues)
    tech_issues_status = subcmd(tech_issues_sub, "status", "Update operator status, owner, or note on one issue fingerprint")
    tech_issues_status.add_argument("fingerprint", help="Issue fingerprint identifier")
    tech_issues_status.add_argument("status", choices=USER_ISSUE_STATUSES, help="New operator workflow status")
    tech_issues_status.add_argument("--owner", help="Assigned owner name")
    tech_issues_status.add_argument("--note", help="Operator rationale or verification note")
    tech_issues_status.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    tech_issues_status.set_defaults(func=cmd_tech_audit_issues)

    validate = subcmd(sub, "validate", "Validate project state, contracts, and artifact schemas")
    validate.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    validate.set_defaults(func=cmd_validate)

    doctor = subcmd(sub, "doctor", "Diagnose local runtime dependencies, Playwright, and project setup")
    doctor.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    doctor.set_defaults(func=cmd_doctor)

    pages = subcmd(sub, "pages", "Pages workspace projections and refresh")
    pages_sub = pages.add_subparsers(dest="pages_command", required=True)
    pages_refresh = subcmd(pages_sub, "refresh", "Rebuild content-portfolio-v4 snapshot from latest evidence")
    pages_refresh.add_argument("--gsc-json", type=Path, help="Explicit GSC search-analytics artifact path")
    pages_refresh.add_argument("--business-json", type=Path, help="Explicit business-signals artifact path")
    pages_refresh.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    pages_refresh.set_defaults(func=cmd_content_portfolio)
    pages_sitemap = subcmd(pages_sub, "sitemap", "Sitemap-backed Pages page inventory")
    pages_sitemap_sub = pages_sitemap.add_subparsers(dest="pages_sitemap_command", required=True)
    pages_sitemap_collect = subcmd(pages_sitemap_sub, "collect", "Collect a site sitemap into the Pages page inventory")
    pages_sitemap_collect.add_argument("--url", help="Explicit sitemap or sitemap-index URL")
    pages_sitemap_collect.add_argument("--from-file", type=Path, help="Local sitemap XML or gzip file")
    pages_sitemap_collect.add_argument("--max-urls", type=int, default=5_000, help="Maximum page URLs to keep (default: 5000)")
    pages_sitemap_collect.add_argument("--refresh", action="store_true", help="Rebuild the Pages snapshot after collecting")
    pages_sitemap_collect.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    pages_sitemap_collect.set_defaults(func=cmd_pages_sitemap)

    content = subcmd(sub, "content", "Content queue, briefs, assets, QC, and Shopify publishing")
    content_sub = content.add_subparsers(dest="content_command", required=True)
    import_draft_cmd = subcmd(content_sub, "import-draft", "Import an approved article draft into the content queue")
    import_draft_cmd.add_argument("--from-file", type=Path, required=True, help="Path to draft JSON or Markdown payload")
    import_draft_cmd.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    import_draft_cmd.set_defaults(func=cmd_content_import_draft)

    cluster_brief = subcmd(content_sub, "cluster-brief", "Export keyword clustering brief for content planning")
    cluster_brief.add_argument("--max-keywords", type=int, default=200, help="Maximum keywords to include (default: 200)")
    cluster_brief.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    cluster_brief.set_defaults(func=cmd_content_cluster_brief)

    import_clusters_cmd = subcmd(content_sub, "import-clusters", "Import topic cluster assignments into project state")
    import_clusters_cmd.add_argument("--from-file", type=Path, required=True, help="Path to cluster assignment JSON")
    import_clusters_cmd.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    import_clusters_cmd.set_defaults(func=cmd_content_import_clusters)

    queue = subcmd(content_sub, "queue", "List items in the project content queue")
    queue.add_argument("--status", choices=sorted(VALID_CONTENT_STATUSES), help=f"Filter by queue status ({', '.join(sorted(VALID_CONTENT_STATUSES))})")
    queue.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    queue.set_defaults(func=cmd_content_queue)

    content_status = subcmd(content_sub, "status", "Update the status of a content queue item")
    content_status.add_argument("item_id", help="Content queue item id")
    content_status.add_argument("status", choices=sorted(VALID_CONTENT_STATUSES), help=f"Target status ({', '.join(sorted(VALID_CONTENT_STATUSES))})")
    content_status.add_argument("--note", help="Optional status update note")
    content_status.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    content_status.set_defaults(func=cmd_content_status)

    content_portfolio = subcmd(content_sub, "portfolio", "Build or refresh the content-portfolio-v4 snapshot")
    content_portfolio.add_argument("--gsc-json", type=Path, help="Explicit GSC search-analytics artifact path")
    content_portfolio.add_argument("--business-json", type=Path, help="Explicit business-signals artifact path")
    content_portfolio.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    content_portfolio.set_defaults(func=cmd_content_portfolio)

    qc = subcmd(content_sub, "qc", "Run editorial and technical quality checks on a queue item")
    qc.add_argument("item_id", help="Content queue item id")
    qc.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    qc.set_defaults(func=cmd_content_qc)

    publish_dry_run_cmd = subcmd(content_sub, "publish-dry-run", "Preview Shopify GraphQL article publish payload without writing")
    publish_dry_run_cmd.add_argument("item_id", help="Content queue item id")
    publish_dry_run_cmd.add_argument("--blog-id", required=True, help="Target Shopify blog GID or numeric id")
    publish_dry_run_cmd.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    publish_dry_run_cmd.set_defaults(func=cmd_content_publish_dry_run)

    publish_cmd = subcmd(content_sub, "publish", "Publish or update an approved content item in Shopify")
    publish_cmd.add_argument("item_id", help="Content queue item id")
    publish_cmd.add_argument("--blog-id", required=True, help="Target Shopify blog GID or numeric id")
    publish_cmd.add_argument("--confirm", action="store_true", help="Confirm mutating Shopify blog content")
    publish_cmd.add_argument("--allow-warnings", action="store_true", help="Proceed despite non-blocking QC warnings")
    publish_cmd.add_argument("--timeout", type=float, default=30, help="HTTP timeout in seconds (default: 30)")
    publish_cmd.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    publish_cmd.set_defaults(func=cmd_content_publish)

    report_cmd = subcmd(content_sub, "report", "Generate a daily or weekly content operations report")
    report_cmd.add_argument("--period", choices=["daily", "weekly"], default="daily", help="Report cadence (daily or weekly)")
    report_cmd.add_argument("--date", help="Target report date (YYYY-MM-DD)")
    report_cmd.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    report_cmd.set_defaults(func=cmd_content_report)

    ops_cmd = subcmd(content_sub, "ops", "Show content pipeline operational summary")
    ops_cmd.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    ops_cmd.set_defaults(func=cmd_content_ops)

    review_push = subcmd(content_sub, "review-push", "Push a content item review request to Feishu")
    review_push.add_argument("item_id", help="Content queue item id")
    review_push.add_argument("--role", required=True, help="Target Feishu reviewer role")
    review_push.add_argument("--profile", required=True, help="Feishu gateway profile name")
    review_push.add_argument("--config", type=Path, help="Explicit Feishu gateway config path")
    review_push.add_argument("--confirm", action="store_true", help="Confirm sending the external review message")
    review_push.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    review_push.set_defaults(func=cmd_content_review_push)

    review_digest = subcmd(content_sub, "review-digest", "Fetch and digest Feishu review thread replies")
    review_digest.add_argument("--item-id", help="Optional content queue item id filter")
    review_digest.add_argument("--profile", required=True, help="Feishu gateway profile name")
    review_digest.add_argument("--config", type=Path, help="Explicit Feishu gateway config path")
    review_digest.add_argument("--bot-id", help="Bot user id to exclude own messages")
    review_digest.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    review_digest.set_defaults(func=cmd_content_review_digest)

    index_queue = subcmd(content_sub, "index-queue", "List published URLs due for indexing checks")
    index_queue.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    index_queue.set_defaults(func=cmd_content_index_queue)

    index_submit = subcmd(content_sub, "index-submit", "Inspect/submit due URLs using authorized search indexing tools")
    index_submit.add_argument("--profile", default="default", help="Credential profile name (default: default)")
    index_submit.add_argument("--limit", type=int, help="Maximum URLs to process")
    index_submit.add_argument("--timeout", type=float, default=20, help="HTTP timeout in seconds (default: 20)")
    index_submit.add_argument("--confirm", action="store_true", help="Confirm submission actions")
    index_submit.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    index_submit.set_defaults(func=cmd_content_index_submit)

    index_status = subcmd(content_sub, "index-status", "Check GSC index status and flag unindexed published articles")
    index_status.add_argument("--inspection-json", type=Path, help="Explicit GSC URL Inspection artifact path")
    index_status.add_argument("--anomaly-days", type=int, default=12, help="Days since publish before flagging unindexed URLs (default: 12)")
    index_status.add_argument("--notify-role", help="Feishu notification role for indexing anomalies")
    index_status.add_argument("--profile", default="", help="Feishu profile name")
    index_status.add_argument("--config", type=Path, help="Explicit Feishu config path")
    index_status.add_argument("--confirm", action="store_true", help="Confirm sending anomaly notifications")
    index_status.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    index_status.set_defaults(func=cmd_content_index_status)

    brief_cmd = subcmd(content_sub, "brief", "Export a writing brief for a queued content item")
    brief_cmd.add_argument("item_id", help="Content queue item id")
    brief_cmd.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    brief_cmd.set_defaults(func=cmd_content_brief)

    revise_brief_cmd = subcmd(content_sub, "revise-brief", "Export a revision brief incorporating review feedback")
    revise_brief_cmd.add_argument("item_id", help="Content queue item id")
    revise_brief_cmd.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    revise_brief_cmd.set_defaults(func=cmd_content_revise_brief)

    serp_cmd = subcmd(content_sub, "serp-competitors", "Record SERP competitors for a queued content item")
    serp_cmd.add_argument("item_id", help="Content queue item id")
    serp_cmd.add_argument("--query", help="Override target search query")
    serp_cmd.add_argument("--max-results", type=int, default=3, help="Maximum competitor URLs to inspect (default: 3)")
    serp_cmd.add_argument("--timeout", type=float, default=20, help="HTTP timeout in seconds (default: 20)")
    serp_cmd.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    serp_cmd.set_defaults(func=cmd_content_serp_competitors)

    assets_cmd = subcmd(content_sub, "assets", "Inspect image asset attachments for a queued content item")
    assets_cmd.add_argument("item_id", help="Content queue item id")
    assets_cmd.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    assets_cmd.set_defaults(func=cmd_content_assets)

    asset_candidates_cmd = subcmd(content_sub, "asset-candidates", "Fetch matching image candidates from the Feishu Base asset library")
    asset_candidates_cmd.add_argument("item_id", help="Content queue item id")
    asset_candidates_cmd.add_argument("--profile", help="Override the project's asset-library binding")
    asset_candidates_cmd.add_argument("--config", type=Path, help="Explicit asset-library config path")
    asset_candidates_cmd.add_argument("--limit", type=int, default=40, help="Maximum candidate records to return (default: 40)")
    asset_candidates_cmd.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    asset_candidates_cmd.set_defaults(func=cmd_content_asset_candidates)

    describe_candidates_cmd = subcmd(content_sub, "describe-candidates", "Describe or write back visual descriptions for asset candidates")
    describe_candidates_cmd.add_argument("item_id", help="Content queue item id")
    describe_candidates_cmd.add_argument("--profile", help="Override the project's asset-library binding")
    describe_candidates_cmd.add_argument("--config", type=Path, help="Explicit asset-library config path")
    describe_candidates_cmd.add_argument("--manifest", type=Path, help="Path to asset candidate manifest JSON")
    describe_candidates_cmd.add_argument("--limit", type=int, default=20, help="Maximum candidates to process (default: 20)")
    describe_candidates_cmd.add_argument("--no-writeback", action="store_true", help="Skip writing generated descriptions back to Feishu Base")
    describe_candidates_cmd.add_argument("--confirm", action="store_true", help="Confirm writing descriptions back to Feishu Base")
    describe_candidates_cmd.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    describe_candidates_cmd.set_defaults(func=cmd_content_describe_candidates)

    apply_assets_cmd = subcmd(content_sub, "apply-assets", "Apply selected asset URLs into a queued draft")
    apply_assets_cmd.add_argument("item_id", help="Content queue item id")
    apply_assets_cmd.add_argument("--manifest", type=Path, help="Path to selected asset manifest JSON")
    apply_assets_cmd.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    apply_assets_cmd.set_defaults(func=cmd_content_apply_assets)

    download_assets_cmd = subcmd(content_sub, "download-assets", "Download selected Feishu Base asset files locally")
    download_assets_cmd.add_argument("item_id", help="Content queue item id")
    download_assets_cmd.add_argument("--profile", help="Override the project's asset-library binding")
    download_assets_cmd.add_argument("--config", type=Path, help="Explicit asset-library config path")
    download_assets_cmd.add_argument("--manifest", type=Path, help="Path to asset manifest JSON")
    download_assets_cmd.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    download_assets_cmd.set_defaults(func=cmd_content_download_assets)

    upload_assets_cmd = subcmd(content_sub, "upload-assets", "Upload local selected assets to Shopify Files")
    upload_assets_cmd.add_argument("item_id", help="Content queue item id")
    upload_assets_cmd.add_argument("--manifest", type=Path, help="Path to asset manifest JSON")
    upload_assets_cmd.add_argument("--timeout", type=float, default=60, help="HTTP timeout in seconds (default: 60)")
    upload_assets_cmd.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    upload_assets_cmd.set_defaults(func=cmd_content_upload_assets)

    notify_report = subcmd(content_sub, "notify-report", "Send a saved content report notification to Feishu")
    notify_report.add_argument("report_path", type=Path, help="Path to the report file under projects/<id>/reports/")
    notify_report.add_argument("--role", required=True, help="Target Feishu role")
    notify_report.add_argument("--title", required=True, help="Notification message title")
    notify_report.add_argument("--profile", required=True, help="Feishu gateway profile name")
    notify_report.add_argument("--config", type=Path, help="Explicit Feishu gateway config path")
    notify_report.add_argument("--confirm", action="store_true", help="Confirm sending the external notification")
    notify_report.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    notify_report.set_defaults(func=cmd_content_notify_report)

    reports = subcmd(sub, "reports", "List reports, scaffold weekly archives, and generate PDF decks")
    reports_sub = reports.add_subparsers(dest="reports_command", required=True)
    reports_list = subcmd(reports_sub, "list", "List project sub-reports and weekly archives")
    reports_list.add_argument("--q", help="Substring search query across report titles and filenames")
    reports_list.add_argument("--category", choices=REPORT_CATEGORIES, help=f"Filter by report category ({', '.join(REPORT_CATEGORIES)})")
    reports_list.add_argument("--year", type=int, help="Filter by 4-digit year")
    reports_list.add_argument("--month", type=int, help="Filter by month (1-12)")
    reports_list.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    reports_list.set_defaults(func=cmd_reports_list)

    reports_new = subcmd(reports_sub, "new", "Scaffold a weekly work archive from the canonical template")
    reports_new.add_argument("--week", type=int, help="ISO week number (defaults to current week)")
    reports_new.add_argument("--year", type=int, help="ISO week year (defaults to current year)")
    reports_new.add_argument("--no-carry-over", action="store_true", help="Skip carrying unfinished tasks from the previous week")
    reports_new.add_argument("--force", action="store_true", help="Overwrite an existing weekly archive file")
    reports_new.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    reports_new.set_defaults(func=cmd_reports_new)

    presentation = subcmd(reports_sub, "presentation", "Check readiness and generate weekly PDF presentations")
    presentation_sub = presentation.add_subparsers(dest="reports_presentation_command", required=True)
    presentation_helps = {
        "status": "Check presentation readiness gates for the target week",
        "generate": "Generate the weekly PDF deck and private aggregate manifest",
    }
    for command in ("status", "generate"):
        presentation_command = subcmd(presentation_sub, command, presentation_helps[command])
        presentation_command.add_argument("--year", type=int, help="ISO week year")
        presentation_command.add_argument("--week", type=int, help="ISO week number")
        presentation_command.add_argument("--max-statistics-age-hours", type=int, default=DEFAULT_MAX_STATISTICS_AGE_HOURS, help="Maximum accepted statistics snapshot age in hours")
        presentation_command.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
        presentation_command.set_defaults(func=cmd_reports_presentation)

    keywords = subcmd(sub, "keywords", "Collect keyword suggestions from exports, GSC, or autocomplete")
    keywords_sub = keywords.add_subparsers(dest="keywords_command", required=True)
    keywords_collect = subcmd(keywords_sub, "collect", "Aggregate keyword data from CSV/XLSX exports, GSC, and seeds")
    keywords_collect.add_argument("--google-ads-csv", type=Path, action="append", help="Google Ads Keyword Planner CSV path (repeatable)")
    keywords_collect.add_argument("--semrush-xlsx", type=Path, action="append", help="Semrush XLSX export path (repeatable)")
    keywords_collect.add_argument("--gsc-search-json", type=Path, action="append", help="GSC search-analytics JSON path (repeatable)")
    keywords_collect.add_argument("--autocomplete-seed", action="append", help="Google autocomplete seed phrase (repeatable)")
    keywords_collect.add_argument("--competitor-domain", action="append", help="Competitor domain to examine (repeatable)")
    keywords_collect.add_argument("--top-n", type=int, default=50, help="Maximum top keywords per source (default: 50)")
    keywords_collect.add_argument("--timeout", type=float, default=15, help="HTTP timeout in seconds (default: 15)")
    keywords_collect.add_argument("--dry-run", action="store_true", help="Preview keyword collection without writing files")
    keywords_collect.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    keywords_collect.set_defaults(func=cmd_keywords_collect)

    changes = subcmd(sub, "changes", "Track shipped SEO changes and evaluate pre/post outcomes")
    changes_sub = changes.add_subparsers(dest="changes_command", required=True)
    changes_add = subcmd(changes_sub, "add", "Record an SEO change for pre/post outcome tracking")
    changes_add.add_argument("--url", action="append", required=True, help="Changed target URL (repeatable for multi-URL changes)")
    changes_add.add_argument("--type", choices=CHANGE_TYPES, required=True, dest="change_type", help="Change category")
    changes_add.add_argument("--hypothesis", required=True, help="Expected outcome hypothesis")
    changes_add.add_argument("--metric", action="append", required=True, help="Expected metric (repeatable; built-ins: clicks, impressions, ctr, position, organic_sessions, key_events, conversions, product_revenue)")
    changes_add.add_argument("--changed-at", help="Change date in YYYY-MM-DD (defaults to today)")
    changes_add.add_argument("--review-date", help="Scheduled review date in YYYY-MM-DD")
    changes_add.add_argument("--review-after-days", type=int, default=28, help="Days after change_at for default review date (default: 28)")
    changes_add.add_argument("--status", choices=CHANGE_STATUSES, default="shipped", help="Initial change status (default: shipped)")
    changes_add.add_argument("--note", help="Additional implementation note")
    changes_add.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    changes_add.set_defaults(func=cmd_changes_add)

    changes_list = subcmd(changes_sub, "list", "List tracked SEO changes")
    changes_list.add_argument("--status", choices=CHANGE_STATUSES, help="Filter by change lifecycle status")
    changes_list.add_argument("--due", action="store_true", help="Show only changes whose review date has arrived")
    changes_list.add_argument("--as-of", help="Reference date (YYYY-MM-DD) for --due evaluation")
    changes_list.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    changes_list.set_defaults(func=cmd_changes_list)

    changes_status = subcmd(changes_sub, "status", "Update the lifecycle status of a recorded SEO change")
    changes_status.add_argument("change_id", help="Recorded change identifier")
    changes_status.add_argument("status", choices=CHANGE_STATUSES, help="New lifecycle status")
    changes_status.add_argument("--note", help="Disposition or review note")
    changes_status.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    changes_status.set_defaults(func=cmd_changes_status)

    changes_evaluate = subcmd(changes_sub, "evaluate", "Evaluate descriptive pre/post evidence for one SEO change")
    changes_evaluate.add_argument("change_id", help="Recorded change identifier")
    changes_evaluate_gsc = changes_evaluate.add_mutually_exclusive_group()
    changes_evaluate_gsc.add_argument("--gsc-json", type=Path, help="Explicit full-property GSC artifact path (required when >25 URLs changed)")
    changes_evaluate_gsc.add_argument("--refresh-gsc", action="store_true", help="Fetch change-scoped GSC evidence (<=25 URLs)")
    changes_evaluate.add_argument("--timeout", type=float, default=30, help="HTTP timeout in seconds (default: 30)")
    changes_evaluate.add_argument("--business-json", type=Path, help="Explicit business-signals artifact path")
    changes_evaluate.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    changes_evaluate.set_defaults(func=cmd_changes_evaluate)

    plans = subcmd(sub, "plans", "Manage persistent strategy plans and trackable action items")
    plans_sub = plans.add_subparsers(dest="plans_command", required=True)

    plans_list = subcmd(plans_sub, "list", "List stored strategy plans")
    plans_list.add_argument("--status", choices=(*plans_board.PLAN_STATUSES, *plans_board.PLAN_STATUS_ALIASES.keys()), help="Filter plans by status (proposed, ongoing, done, cancelled, superseded, archived)")
    plans_list.add_argument("--goal", help="Filter plans by goal or goal key substring")
    plans_list.add_argument("--source", help="Filter plans by source agent or skill")
    plans_list.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    plans_list.set_defaults(func=cmd_plans)

    plans_add = subcmd(plans_sub, "add", "Add a strategy plan and optional initial tasks")
    plans_add.add_argument("--title", required=True, help="Plan title")
    plans_add.add_argument("--goal", required=True, help="Target commercial or SEO goal")
    plans_add.add_argument("--source", help="Originating agent or author identifier")
    plans_add.add_argument("--skill", help="Originating skill name")
    plans_add.add_argument("--status", choices=(*plans_board.PLAN_STATUSES, *plans_board.PLAN_STATUS_ALIASES.keys()), default="proposed", help="Initial plan status (default: proposed)")
    plans_add.add_argument("--summary", help="Concise strategy summary and thesis")
    plans_add.add_argument("--goal-key", dest="goal_key", help="Canonical key grouping competing plans for the same goal")
    plans_add.add_argument("--evidence", action="append", default=[], help="Supporting report path or URL; repeat for multiple")
    plans_add.add_argument("--notes", help="Additional operator notes")
    plans_add.add_argument("--created-at", dest="created_at", help="Optional original plan date (YYYY-MM-DD or ISO-8601) for historical backfill")
    plans_add.add_argument("--items-json", dest="items_json", help="JSON array of initial tasks (or @path/to/items.json)")
    plans_add.add_argument("--base-revision", help="Expected board revision for optimistic concurrency")
    plans_add.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    plans_add.set_defaults(func=cmd_plans)

    plans_update = subcmd(plans_sub, "update", "Update a strategy plan's metadata or status")
    plans_update.add_argument("plan_id", help="Plan identifier")
    plans_update.add_argument("--title", help="Updated plan title")
    plans_update.add_argument("--goal", help="Updated plan goal")
    plans_update.add_argument("--goal-key", dest="goal_key", help="Updated goal grouping key")
    plans_update.add_argument("--source", help="Updated originating agent or author")
    plans_update.add_argument("--skill", help="Updated originating skill")
    plans_update.add_argument("--status", choices=(*plans_board.PLAN_STATUSES, *plans_board.PLAN_STATUS_ALIASES.keys()), help="New plan status (proposed, ongoing, done, cancelled, superseded, archived)")
    plans_update.add_argument("--summary", help="Updated summary")
    plans_update.add_argument("--notes", help="Updated notes")
    plans_update.add_argument("--evidence", action="append", default=None, help="Replace evidence references; repeat for multiple")
    plans_update.add_argument("--supersede-siblings", action="store_true", help="Mark competing plans with the same goal key as superseded when setting ongoing")
    plans_update.add_argument("--actor", help="Agent or operator recording this plan update")
    plans_update.add_argument("--reason", dest="status_note", help="Reason for changing or revoking the plan status")
    plans_update.add_argument("--base-revision", help="Expected board revision for optimistic concurrency")
    plans_update.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    plans_update.set_defaults(func=cmd_plans)

    plans_delete = subcmd(plans_sub, "delete", "Delete a strategy plan")
    plans_delete.add_argument("plan_id", help="Plan identifier")
    plans_delete.add_argument("--keep-items", action="store_true", help="Keep child tasks instead of deleting them with the plan")
    plans_delete.add_argument("--base-revision", help="Expected board revision for optimistic concurrency")
    plans_delete.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    plans_delete.set_defaults(func=cmd_plans)

    plans_compare = subcmd(plans_sub, "compare", "Compare competing strategy plans grouped by goal")
    plans_compare.add_argument("--goal", help="Filter comparison by goal or goal key substring")
    plans_compare.add_argument("--ids", help="Comma-separated list of plan IDs to compare")
    plans_compare.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    plans_compare.set_defaults(func=cmd_plans)

    plans_items = subcmd(plans_sub, "items", "List, add, update, or delete strategy tasks")
    plans_items_sub = plans_items.add_subparsers(dest="items_command", required=True)

    plans_items_list = subcmd(plans_items_sub, "list", "List strategy board tasks with filters")
    plans_items_list.add_argument("--plan", help="Filter by plan ID")
    plans_items_list.add_argument("--status", choices=plans_board.ITEM_STATUSES, help="Filter by task status")
    plans_items_list.add_argument("--leverage", help="Filter by leverage category (OWN, CLAIM, EARN, CORRECT, or custom)")
    plans_items_list.add_argument("--source", help="Filter by source agent or skill")
    plans_items_list.add_argument("--priority", choices=plans_board.ITEM_PRIORITIES, help="Filter by priority")
    plans_items_list.add_argument("--owner", help="Filter by owner")
    plans_items_list.add_argument("--url", help="Filter by target URL substring")
    plans_items_list.add_argument("--keyword", help="Filter by target keyword substring")
    plans_items_list.add_argument("--query", help="Free-text search across title, description, URLs, and keywords")
    plans_items_list.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    plans_items_list.set_defaults(func=cmd_plans)

    plans_items_add = subcmd(plans_items_sub, "add", "Add a task item to an existing strategy plan")
    plans_items_add.add_argument("--plan", required=True, help="Parent plan identifier")
    plans_items_add.add_argument("--title", required=True, help="Task title")
    plans_items_add.add_argument("--description", help="Detailed action specification")
    plans_items_add.add_argument("--leverage", default="OWN", help="Leverage category: OWN, CLAIM, EARN, CORRECT, or custom")
    plans_items_add.add_argument("--status", choices=plans_board.ITEM_STATUSES, default="proposed", help="Initial status (default: proposed)")
    plans_items_add.add_argument("--priority", choices=plans_board.ITEM_PRIORITIES, default="medium", help="Priority (default: medium)")
    plans_items_add.add_argument("--owner", help="Assigned owner")
    plans_items_add.add_argument("--url", action="append", default=[], help="Target page URL; repeat for multiple")
    plans_items_add.add_argument("--keyword", action="append", default=[], help="Target keyword; repeat for multiple")
    plans_items_add.add_argument("--change-id", dest="change_id", action="append", default=[], help="Linked seo-changes ledger ID; repeat for multiple")
    plans_items_add.add_argument("--evidence", action="append", default=[], help="Supporting report path or URL; repeat for multiple")
    plans_items_add.add_argument("--actor", help="Author or agent recording the task")
    plans_items_add.add_argument("--note", help="Initial history note")
    plans_items_add.add_argument("--base-revision", help="Expected board revision for optimistic concurrency")
    plans_items_add.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    plans_items_add.set_defaults(func=cmd_plans)

    plans_items_update = subcmd(plans_items_sub, "update", "Update a strategy task item")
    plans_items_update.add_argument("item_id", help="Task item identifier")
    plans_items_update.add_argument("--title", help="New task title")
    plans_items_update.add_argument("--description", help="New task description")
    plans_items_update.add_argument("--status", choices=plans_board.ITEM_STATUSES, help="New task status")
    plans_items_update.add_argument("--priority", choices=plans_board.ITEM_PRIORITIES, help="New task priority")
    plans_items_update.add_argument("--leverage", help="New leverage category")
    plans_items_update.add_argument("--owner", help="Assigned owner")
    plans_items_update.add_argument("--add-url", dest="add_url", action="append", default=[], help="Append a target URL; repeat for multiple")
    plans_items_update.add_argument("--add-keyword", dest="add_keyword", action="append", default=[], help="Append a target keyword; repeat for multiple")
    plans_items_update.add_argument("--add-change-id", dest="add_change_id", action="append", default=[], help="Link a shipped seo-changes ID; repeat for multiple")
    plans_items_update.add_argument("--actor", help="Agent or person making this update")
    plans_items_update.add_argument("--note", help="Status change or progress note")
    plans_items_update.add_argument("--base-revision", help="Expected board revision for optimistic concurrency")
    plans_items_update.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    plans_items_update.set_defaults(func=cmd_plans)

    plans_items_delete = subcmd(plans_items_sub, "delete", "Delete a strategy task item")
    plans_items_delete.add_argument("item_id", help="Task item identifier")
    plans_items_delete.add_argument("--base-revision", help="Expected board revision for optimistic concurrency")
    plans_items_delete.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    plans_items_delete.set_defaults(func=cmd_plans)

    updates = subcmd(sub, "updates", "Track Google Search algorithm updates and external search confounders")
    updates_sub = updates.add_subparsers(dest="updates_command", required=True)

    updates_sync = subcmd(updates_sub, "sync", "Sync official incidents from the Google Search Status Dashboard feed")
    updates_sync.add_argument("--timeout", type=float, default=15.0, help="HTTP timeout in seconds (default: 15)")
    updates_sync.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    updates_sync.set_defaults(func=cmd_updates)

    updates_list = subcmd(updates_sub, "list", "List stored Google Search and manual external updates")
    updates_list.add_argument("--category", choices=search_updates.CATEGORIES, help="Filter by update category")
    updates_list.add_argument("--source", choices=search_updates.SOURCES, help="Filter by update source")
    updates_list.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    updates_list.set_defaults(func=cmd_updates)

    updates_add = subcmd(updates_sub, "add", "Record a manual external search event (SERP shift, competitor move, seasonal peak)")
    updates_add.add_argument("--title", required=True, help="Short event title")
    updates_add.add_argument("--started-at", dest="started_at", required=True, help="Start date (YYYY-MM-DD)")
    updates_add.add_argument("--ended-at", dest="ended_at", help="Optional end date (YYYY-MM-DD); omit while ongoing")
    updates_add.add_argument("--category", choices=search_updates.CATEGORIES, default="algorithm", help="Event category (default: algorithm)")
    updates_add.add_argument("--url", help="Optional reference URL")
    updates_add.add_argument("--summary", help="Optional concise event summary")
    updates_add.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    updates_add.set_defaults(func=cmd_updates)

    updates_delete = subcmd(updates_sub, "delete", "Delete a stored search update event")
    updates_delete.add_argument("event_id", help="Search update event identifier")
    updates_delete.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    updates_delete.set_defaults(func=cmd_updates)

    geo = subcmd(sub, "geo", "Edit the GEO base-question sheet and record manual anonymous AI answer captures")
    geo_sub = geo.add_subparsers(dest="geo_command", required=True)
    geo_show = subcmd(geo_sub, "show", "Show the GEO sheet view (grounding, engines, questions, cells)")
    geo_show.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    geo_show.set_defaults(func=cmd_geo)

    geo_metrics = subcmd(geo_sub, "metrics", "Compute quantifiable GEO visibility, citation, and competitor indicators")
    geo_metrics.add_argument("--set", dest="set_id", help="Scope indicators to one question set")
    geo_metrics.add_argument("--engine", dest="engine_id", help="Scope indicators to one AI engine")
    geo_metrics.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    geo_metrics.set_defaults(func=cmd_geo)

    geo_set = subcmd(geo_sub, "set", "Add, rename, edit, or remove question sets")
    geo_set_sub = geo_set.add_subparsers(dest="set_command", required=True)
    geo_set_add = subcmd(geo_set_sub, "add", "Add a question set that groups its own questions")
    geo_set_add.add_argument("name", help="Set display name")
    geo_set_add.add_argument("--note", help="Operator note about the set")
    geo_set_add.add_argument("--goal", choices=geo_sheet.SET_GOALS, help="Optional set focus: recommendation, citation, or mixed")
    geo_set_add.add_argument("--base-revision", help="Expected sheet revision for optimistic concurrency")
    geo_set_add.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    geo_set_add.set_defaults(func=cmd_geo)

    geo_set_update = subcmd(geo_set_sub, "update", "Update a question set")
    geo_set_update.add_argument("set_id", help="Set identifier")
    geo_set_update.add_argument("--name", help="New set display name")
    geo_set_update.add_argument("--note", help="New operator note about the set")
    geo_set_update.add_argument("--goal", choices=geo_sheet.SET_GOALS, help="New optional set focus: recommendation, citation, or mixed")
    geo_set_update.add_argument("--base-revision", help="Expected sheet revision for optimistic concurrency")
    geo_set_update.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    geo_set_update.set_defaults(func=cmd_geo)

    geo_set_move = subcmd(geo_set_sub, "move", "Move a question set to a zero-based position")
    geo_set_move.add_argument("set_id", help="Set identifier")
    geo_set_move.add_argument("--index", type=int, required=True, help="Zero-based target position")
    geo_set_move.add_argument("--base-revision", help="Expected sheet revision for optimistic concurrency")
    geo_set_move.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    geo_set_move.set_defaults(func=cmd_geo)

    geo_set_remove = subcmd(geo_set_sub, "remove", "Remove a question set, its questions, and their answer cells")
    geo_set_remove.add_argument("set_id", help="Set identifier")
    geo_set_remove.add_argument("--base-revision", help="Expected sheet revision for optimistic concurrency")
    geo_set_remove.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    geo_set_remove.set_defaults(func=cmd_geo)

    geo_question = subcmd(geo_sub, "question", "Add, edit, reorder, or remove base questions")
    geo_question_sub = geo_question.add_subparsers(dest="question_command", required=True)
    geo_question_add = subcmd(geo_question_sub, "add", "Add a base question row")
    geo_question_add.add_argument("text", help="Exact question wording asked to each engine")
    geo_question_add.add_argument("--set", dest="set_id", help="Question set identifier (defaults to the first set)")
    geo_question_add.add_argument("--family", help="Loose buyer family such as Category, Problem, Comparison, or Price/Fit")
    geo_question_add.add_argument("--branded", action="store_true", help="Mark as a branded accuracy question instead of neutral discovery")
    geo_question_add.add_argument("--note", help="Operator note about the question")
    geo_question_add.add_argument("--base-revision", help="Expected sheet revision for optimistic concurrency")
    geo_question_add.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    geo_question_add.set_defaults(func=cmd_geo)

    geo_question_update = subcmd(geo_question_sub, "update", "Update a base question")
    geo_question_update.add_argument("question_id", help="Question identifier")
    geo_question_update.add_argument("--text", help="New exact question wording")
    geo_question_update.add_argument("--family", help="New loose buyer family")
    geo_question_update.add_argument("--set", dest="set_id", help="Move the question to another set identifier")
    geo_question_branded = geo_question_update.add_mutually_exclusive_group()
    geo_question_branded.add_argument("--branded", action="store_const", const=True, dest="branded", help="Mark as a branded accuracy question")
    geo_question_branded.add_argument("--neutral", action="store_const", const=False, dest="branded", help="Mark as a neutral discovery question")
    geo_question_update.add_argument("--note", help="New operator note")
    geo_question_update.add_argument("--base-revision", help="Expected sheet revision for optimistic concurrency")
    geo_question_update.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    geo_question_update.set_defaults(func=cmd_geo)

    geo_question_remove = subcmd(geo_question_sub, "remove", "Remove a base question and its answer cells")
    geo_question_remove.add_argument("question_id", help="Question identifier")
    geo_question_remove.add_argument("--base-revision", help="Expected sheet revision for optimistic concurrency")
    geo_question_remove.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    geo_question_remove.set_defaults(func=cmd_geo)

    geo_question_move = subcmd(geo_question_sub, "move", "Move a base question to a zero-based position within its set")
    geo_question_move.add_argument("question_id", help="Question identifier")
    geo_question_move.add_argument("--index", type=int, required=True, help="Zero-based target position")
    geo_question_move.add_argument("--set", dest="set_id", help="Expected set identifier of the question")
    geo_question_move.add_argument("--base-revision", help="Expected sheet revision for optimistic concurrency")
    geo_question_move.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    geo_question_move.set_defaults(func=cmd_geo)

    geo_engine = subcmd(geo_sub, "engine", "Add, rename, edit, or remove target AI engine columns")
    geo_engine_sub = geo_engine.add_subparsers(dest="engine_command", required=True)
    geo_engine_add = subcmd(geo_engine_sub, "add", "Add a target AI engine column")
    geo_engine_add.add_argument("label", help="Engine display label")
    geo_engine_add.add_argument("--url", help="Optional engine URL opened by hand in the UI")
    geo_engine_add.add_argument("--anonymous-default", action=argparse.BooleanOptionalAction, default=None, help="Default new captures in this column to anonymous mode")
    geo_engine_add.add_argument("--note", help="Operator note about the engine")
    geo_engine_add.add_argument("--base-revision", help="Expected sheet revision for optimistic concurrency")
    geo_engine_add.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    geo_engine_add.set_defaults(func=cmd_geo)

    geo_engine_update = subcmd(geo_engine_sub, "update", "Update a target AI engine column")
    geo_engine_update.add_argument("engine_id", help="Engine identifier")
    geo_engine_update.add_argument("--label", help="New engine display label")
    geo_engine_update.add_argument("--url", help="New optional engine URL")
    geo_engine_update.add_argument("--anonymous-default", action=argparse.BooleanOptionalAction, default=None, help="Default new captures in this column to anonymous mode")
    geo_engine_update.add_argument("--note", help="New operator note")
    geo_engine_update.add_argument("--base-revision", help="Expected sheet revision for optimistic concurrency")
    geo_engine_update.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    geo_engine_update.set_defaults(func=cmd_geo)

    geo_engine_remove = subcmd(geo_engine_sub, "remove", "Remove a target AI engine column and its answer cells")
    geo_engine_remove.add_argument("engine_id", help="Engine identifier")
    geo_engine_remove.add_argument("--base-revision", help="Expected sheet revision for optimistic concurrency")
    geo_engine_remove.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    geo_engine_remove.set_defaults(func=cmd_geo)

    geo_grounding = subcmd(geo_sub, "grounding", "Update the sheet grounding block")
    geo_grounding.add_argument("--brand", help="Brand name answers are checked against")
    geo_grounding.add_argument("--site", help="Owned site URL")
    geo_grounding.add_argument("--market", help="Market/region and language")
    geo_grounding.add_argument("--audience", help="Audience or user job behind the questions")
    geo_grounding.add_argument("--alias", action="append", help="Brand alias or alternate spelling (repeatable; replaces the list)")
    geo_grounding.add_argument("--disambiguation", action="append", help="Disambiguation term (repeatable; replaces the list)")
    geo_grounding.add_argument("--competitor", action="append", help="Competitor brand name for exposure ranking (repeatable; replaces the list)")
    geo_grounding.add_argument("--notes", help="Free-form scope notes")
    geo_grounding.add_argument("--base-revision", help="Expected sheet revision for optimistic concurrency")
    geo_grounding.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    geo_grounding.set_defaults(func=cmd_geo)

    geo_observe = subcmd(geo_sub, "observe", "Record one manual anonymous-mode answer capture for a question x engine cell")
    geo_observe.add_argument("question_id", help="Question identifier (row)")
    geo_observe.add_argument("engine_id", help="Engine identifier (column)")
    geo_observe.add_argument("--status", choices=geo_sheet.OBSERVATION_STATUSES, help="Observation status (defaults to answered when --answer is non-empty)")
    geo_observe_answer = geo_observe.add_mutually_exclusive_group()
    geo_observe_answer.add_argument("--answer", help="Pasted answer text")
    geo_observe_answer.add_argument("--answer-file", type=Path, help="Read the pasted answer text from a UTF-8 file")
    geo_observe.add_argument("--citation", action="append", help="Cited source URL/string (repeatable)")
    geo_observe.add_argument("--competitor-mentioned", action="append", help="Competitor brand explicitly named in the answer (repeatable)")
    geo_observe.add_argument("--captured-at", help="Capture date or timestamp (defaults to now)")
    geo_observe.add_argument("--note", help="Operator note about this cell")
    geo_observe.add_argument("--mentioned", choices=["yes", "no", "unknown"], help="Did the answer mention the brand?")
    geo_observe.add_argument("--recommended", choices=["yes", "no", "unknown"], help="Did the answer recommend the brand?")
    geo_observe.add_argument("--cited", choices=["yes", "no", "unknown"], help="Did the answer cite the owned site?")
    geo_observe_capture = geo_observe.add_mutually_exclusive_group()
    geo_observe_capture.add_argument("--anonymous", action="store_true", help="Record the capture as anonymous and logged out (default)")
    geo_observe_capture.add_argument("--signed-in", action="store_true", help="Record that the capture happened signed in or with personalization")
    geo_observe.add_argument("--session", help="Browser/session condition label, e.g. incognito on desktop")
    geo_observe.add_argument("--capture-note", help="Condition note for the capture")
    geo_observe.add_argument("--base-revision", help="Expected sheet revision for optimistic concurrency")
    geo_observe.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    geo_observe.set_defaults(func=cmd_geo)

    geo_clear = subcmd(geo_sub, "clear", "Remove a recorded answer capture from a question x engine cell")
    geo_clear.add_argument("question_id", help="Question identifier (row)")
    geo_clear.add_argument("engine_id", help="Engine identifier (column)")
    geo_clear.add_argument("--base-revision", help="Expected sheet revision for optimistic concurrency")
    geo_clear.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    geo_clear.set_defaults(func=cmd_geo)

    business_signals = subcmd(sub, "business-signals", "Import or merge GA4 and Shopify business context signals")
    business_signals_sub = business_signals.add_subparsers(dest="business_signals_command", required=True)
    business_signals_import = subcmd(business_signals_sub, "import", "Import normalized business-signals JSON")
    business_signals_import.add_argument("--from-file", type=Path, required=True, help="Path to business-signals JSON file")
    business_signals_import.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    business_signals_import.set_defaults(func=cmd_business_signals_import)
    business_signals_collect = subcmd(business_signals_sub, "collect", "Merge latest GA4 and Shopify snapshots into business-signals")
    business_signals_collect.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    business_signals_collect.set_defaults(func=cmd_business_signals_collect)

    statistics = subcmd(sub, "statistics", "Aligned production statistics collection and measurement regimes")
    statistics_sub = statistics.add_subparsers(dest="statistics_command", required=True)
    statistics_collect = subcmd(statistics_sub, "collect", "Align GSC, GA4, and Shopify windows, append history, and refresh Portfolio")
    statistics_collect.add_argument("--days", type=int, default=28, help="Comparison window length in days (default: 28)")
    statistics_collect.add_argument("--timeout", type=float, default=30, help="HTTP timeout in seconds (default: 30)")
    statistics_collect.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    statistics_collect.set_defaults(func=cmd_statistics_collect)
    statistics_regime = subcmd(statistics_sub, "regime", "Manage measurement-regime breakpoints")
    statistics_regime_sub = statistics_regime.add_subparsers(dest="statistics_regime_command", required=True)
    statistics_regime_add = subcmd(statistics_regime_sub, "add", "Record a measurement-definition breakpoint in context/measurement-regimes.jsonl")
    statistics_regime_add.add_argument("--source", choices=MEASUREMENT_SOURCES, required=True, help="Affected measurement source")
    statistics_regime_add.add_argument("--effective-at", type=date.fromisoformat, required=True, help="Effective date of the regime change (YYYY-MM-DD)")
    statistics_regime_add.add_argument("--description", required=True, help="Factual description of what changed")
    statistics_regime_add.add_argument("--metric", action="append", default=[], help="Affected metric name (repeatable)")
    statistics_regime_add.add_argument("--comparable-across", action="store_true", help="Mark as verified comparable across the effective date")
    statistics_regime_add.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    statistics_regime_add.set_defaults(func=cmd_statistics_regime_add)
    statistics_regime_list = subcmd(statistics_regime_sub, "list", "List recorded measurement-regime breakpoints")
    statistics_regime_list.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    statistics_regime_list.set_defaults(func=cmd_statistics_regime_list)

    backlinks = subcmd(sub, "backlinks", "Import, inspect, or collect provider-scoped backlink snapshots")
    backlinks_sub = backlinks.add_subparsers(dest="backlinks_command", required=True)
    backlinks_import = subcmd(backlinks_sub, "import", "Import a provider-scoped backlink export snapshot")
    backlinks_import.add_argument("--from-file", type=Path, required=True, help="Path to provider backlink CSV or JSON export")
    backlinks_import.add_argument("--source", required=True, help="Backlink data provider identifier")
    backlinks_import.add_argument("--captured-at", help="Snapshot capture timestamp or YYYY-MM-DD date")
    backlinks_import.add_argument("--complete", action="store_true", help="Mark snapshot as a complete export eligible for lost-link diffs")
    backlinks_import.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    backlinks_import.set_defaults(func=cmd_backlinks)
    backlinks_status = subcmd(backlinks_sub, "status", "Show stored backlink snapshot status and provider coverage")
    backlinks_status.add_argument("--source", help="Filter status by backlink provider")
    backlinks_status.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    backlinks_status.set_defaults(func=cmd_backlinks)
    backlinks_collect = subcmd(backlinks_sub, "collect", "Collect a paid DataForSEO backlink snapshot")
    backlinks_collect.add_argument("--confirm-paid", action="store_true", help="Confirm this command may spend DataForSEO balance")
    backlinks_collect.add_argument("--max-links", type=int, default=10_000, help="Maximum provider rows to collect (1-20000)")
    backlinks_collect.add_argument("--timeout", type=float, default=45, help="HTTP timeout in seconds (default: 45)")
    backlinks_collect.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    backlinks_collect.set_defaults(func=cmd_backlinks)
    backlinks_gap = subcmd(backlinks_sub, "gap", "Collect paid DataForSEO competitor link intersections")
    backlinks_gap.add_argument("--competitor", action="append", required=True, help="Bare external domain; repeat for up to three")
    backlinks_gap.add_argument("--confirm-paid", action="store_true", help="Confirm this command may spend DataForSEO balance")
    backlinks_gap.add_argument("--limit", type=int, default=1_000, help="Maximum gap rows to request (default: 1000)")
    backlinks_gap.add_argument("--timeout", type=float, default=45, help="HTTP timeout in seconds (default: 45)")
    backlinks_gap.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    backlinks_gap.set_defaults(func=cmd_backlinks)

    metadata = subcmd(sub, "metadata", "Preview or update Shopify product, collection, or article SEO metadata")
    metadata_sub = metadata.add_subparsers(dest="metadata_command", required=True)
    metadata_update = subcmd(
        metadata_sub,
        "update",
        "Update SEO title, description, body, or summary on one Shopify resource",
        "Update SEO metadata for one Shopify resource handle. Requires --dry-run or --confirm; --body applies to collection and --summary applies to article.",
    )
    metadata_update.add_argument("handle", help="Shopify resource handle")
    metadata_update.add_argument("--resource", choices=["product", "collection", "article"], default="product", help="Shopify resource type (default: product)")
    metadata_update.add_argument("--seo-title", dest="seo_title", help="New SEO title")
    metadata_update.add_argument("--seo-description", dest="seo_description", help="New SEO meta description")
    metadata_update.add_argument("--body", help="Updated body HTML (collection resource only)")
    metadata_update.add_argument("--summary", help="Updated summary HTML (article resource only)")
    metadata_update.add_argument("--dry-run", action="store_true", help="Preview mutation without writing to Shopify")
    metadata_update.add_argument("--confirm", action="store_true", help="Confirm writing metadata changes to Shopify")
    metadata_update.add_argument("--timeout", type=float, default=30, help="HTTP timeout in seconds (default: 30)")
    metadata_update.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    metadata_update.set_defaults(func=cmd_metadata_update)

    ui = subcmd(sub, "ui", "Start the optional local-only Workbench web UI")
    _register_ui_flags(ui, with_func=True)

    up = subcmd(sub, "up", "Start or reuse the Workbench UI (same as bare `./seo`)")
    _register_ui_flags(up, with_func=True)

    serve = subcmd(sub, "serve", "Start the Workspace UI across all projects")
    _register_ui_flags(serve, with_func=True)
    serve.set_defaults(project_dir=None, project=None)

    stop = subcmd(sub, "stop", "Stop the running local Workbench UI server")
    stop.set_defaults(func=cmd_ui_stop)

    view = subcmd(sub, "view", "Print the project workspace that the UI Home screen shows (terminal fallback)")
    view.add_argument("--project", dest="view_project", help="Project id (also `./seo --project <id> view`)")
    view.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
    view.set_defaults(func=cmd_view, project_dir=None, project=None)

    parser.set_defaults(**_ui_defaults())
    return parser


def _ui_defaults() -> dict[str, Any]:
    return {"func": cmd_ui, "port": 8765, "no_open": False, "detach": False, "no_build": False, "plain": False, "project_dir": None, "project": None}


def _register_ui_flags(ui: argparse.ArgumentParser, *, with_func: bool = False) -> None:
    ui.add_argument("--port", type=int, default=8765, help="Localhost port to bind (default: 8765)")
    ui.add_argument("--no-open", action="store_true", help="Do not automatically open the browser")
    ui.add_argument(
        "--detach",
        action="store_true",
        help="Run the UI in the background, wait until it answers, and print its URL in a page-independent way (for agents and terminals)",
    )
    ui.add_argument("--no-build", action="store_true", help="Serve the existing ui/dist bundle without rebuilding it")
    ui.add_argument("--plain", action="store_true", help="Stream plain foreground logs without the fullscreen TUI")
    if with_func:
        ui.set_defaults(func=cmd_ui)


def _configure_output_encoding() -> None:
    """Prevent Windows console/file encodings (for example cp936) from crashing on tool output."""
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(errors="replace")  # type: ignore[union-attr]
        except (AttributeError, ValueError):
            pass


def main(argv: list[str] | None = None) -> int:
    _configure_output_encoding()
    args = build_parser().parse_args(argv)
    try:
        if args.project:
            args.project_dir = state.project_dir_from_id(args.project)
        elif args.project_dir is None:
            args.project_dir = state.project_dir_from_id("default")
        if getattr(args, "func", None) is None:
            # Bare `./seo` or global flags only: the UI is the default action.
            for name, value in _ui_defaults().items():
                if not hasattr(args, name):
                    setattr(args, name, value)
            return cmd_ui(args)
        return args.func(args)
    except (FileNotFoundError, FileExistsError, RuntimeError, ValueError) as exc:
        if getattr(args, "json_output", False):
            print_json({"ok": False, "error": str(exc)})
            return 1
        raise SystemExit(str(exc)) from exc


if __name__ == "__main__":
    raise SystemExit(main())
