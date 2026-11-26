"""CLI commands for project-scoped direct Feishu / Lark integration."""
from __future__ import annotations

import getpass
import json
import sys

from seo_workbench import feishu


def execute(args) -> int:
    project = args.project_dir
    action = args.feishu_command
    try:
        if action == "status":
            payload: dict[str, object] = feishu.integration_status(project)
        elif action == "auth":
            secret = (
                sys.stdin.readline(1024).strip()
                if args.app_secret_stdin
                else getpass.getpass("Feishu App Secret: ")
            )
            payload = feishu.configure(
                project,
                args.app_id,
                secret,
                domain=args.domain,
                chat_id=args.chat_id,
                verify=not args.skip_verify,
            )
        elif action == "chats":
            result = feishu.list_chats(project)
            payload = {"ok": True, **result, "count": len(result["chats"])}
        elif action == "bind":
            payload = feishu.bind_chat(project, args.chat_id, chat_name=args.name or "")
        elif action == "verify":
            payload = feishu.verify_connection(project)
        elif action == "test-message":
            payload = feishu.send_test_message(project)
        else:
            payload = feishu.disconnect(project)
    except ValueError as exc:
        payload = {"ok": False, "error": str(exc)}
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 1

    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0 if payload.get("ok", True) else 1


def register(sub) -> None:
    descriptions = {
        "status": "Show Feishu / Lark direct app credential status and bound chat",
        "auth": "Store Feishu / Lark app id and secret (via stdin)",
        "chats": "List Feishu / Lark chats accessible to the configured app",
        "bind": "Bind one Feishu / Lark chat or user open id to this project",
        "verify": "Verify stored Feishu / Lark app credentials and bound target",
        "test-message": "Send one test message to the bound Feishu / Lark chat",
        "disconnect": "Remove stored Feishu / Lark credentials while keeping existing reports",
    }
    parser = sub.add_parser(
        "feishu",
        help="Project-scoped direct Feishu / Lark app connection and chat binding",
        description="Manage project-scoped direct Feishu / Lark Open API credentials and chat bindings.",
    )
    commands = parser.add_subparsers(dest="feishu_command", required=True)
    for name in ("status", "auth", "chats", "bind", "verify", "test-message", "disconnect"):
        desc = descriptions[name]
        command = commands.add_parser(name, help=desc, description=desc)
        command.add_argument("--json", action="store_true", dest="json_output", help="Print structured JSON output")
        command.set_defaults(func=execute)
        if name == "auth":
            command.add_argument("--app-id", required=True, help="Feishu / Lark app ID (cli_...)")
            command.add_argument(
                "--app-secret-stdin",
                action="store_true",
                help="Read one App Secret line from stdin; never pass secrets as an argument",
            )
            command.add_argument("--domain", choices=("feishu", "lark"), default="feishu", help="Open API tenant domain (feishu or lark)")
            command.add_argument("--chat-id", help="Optional oc_... chat ID or ou_... open ID to bind immediately")
            command.add_argument("--skip-verify", action="store_true", help="Store credentials without verifying")
        if name == "bind":
            command.add_argument("--chat-id", required=True, help="Feishu chat ID (oc_...) or user open ID (ou_...)")
            command.add_argument("--name", help="Optional display label for the bound session")
