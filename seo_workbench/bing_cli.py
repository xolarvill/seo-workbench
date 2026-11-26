"""CLI commands for project-scoped Bing Webmaster Tools connections and evidence."""
from __future__ import annotations

import getpass
import json
import sys

from seo_workbench import bing


def execute(args) -> int:
    project = args.project_dir
    action = args.bing_command
    try:
        if action == "status":
            payload: dict[str, object] = bing.integration_status(project)
        elif action == "auth":
            api_key = (
                sys.stdin.readline(1024).strip()
                if args.api_key_stdin
                else getpass.getpass("Bing Webmaster API key: ")
            )
            payload = bing.configure(project, api_key, site_url=args.site, verify=not args.skip_verify)
        elif action == "sites":
            sites = bing.list_sites(project)
            payload = {"ok": True, "sites": sites, "count": len(sites)}
        elif action == "bind":
            payload = bing.bind_site(project, args.site)
        elif action == "verify":
            payload = bing.verify_connection(project)
        elif action == "disconnect":
            payload = bing.disconnect(project)
        else:
            payload = bing.collect(project)
    except ValueError as exc:
        payload = {"ok": False, "error": str(exc)}
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 1

    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0 if payload.get("ok", True) else 1


def register(sub) -> None:
    descriptions = {
        "status": "Show Bing Webmaster credential status and bound site",
        "auth": "Store Bing Webmaster API key (via stdin) and optionally bind a site",
        "sites": "List verified sites accessible by the stored Bing API key",
        "bind": "Bind one verified Bing site URL to this project",
        "verify": "Verify stored Bing credentials and bound site access",
        "collect": "Collect read-only rank/traffic, query, page, and crawl stats from Bing",
        "disconnect": "Remove stored Bing credentials while keeping existing audits",
    }
    parser = sub.add_parser(
        "bing",
        help="Project-scoped Bing Webmaster Tools connection and evidence",
        description="Manage Bing Webmaster Tools credentials, verified-site bindings, and read-only collection.",
    )
    commands = parser.add_subparsers(dest="bing_command", required=True)
    for name in ("status", "auth", "sites", "bind", "verify", "collect", "disconnect"):
        desc = descriptions[name]
        command = commands.add_parser(name, help=desc, description=desc)
        command.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
        command.set_defaults(func=execute)
        if name == "auth":
            command.add_argument(
                "--api-key-stdin",
                action="store_true",
                help="Read one API key line from stdin; never pass an API key as an argument",
            )
            command.add_argument("--site", help="Optional exact verified Bing site URL to bind immediately")
            command.add_argument("--skip-verify", action="store_true", help="Store key without calling GetUserSites")
        if name == "bind":
            command.add_argument("--site", required=True, help="Verified Bing site URL to bind")
