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
    parser = sub.add_parser("bing", help="Project-scoped Bing Webmaster Tools connection and evidence")
    commands = parser.add_subparsers(dest="bing_command", required=True)
    for name in ("status", "auth", "sites", "bind", "verify", "collect", "disconnect"):
        command = commands.add_parser(name)
        command.add_argument("--json", action="store_true", dest="json_output")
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
