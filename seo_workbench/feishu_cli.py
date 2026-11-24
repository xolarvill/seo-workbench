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
    parser = sub.add_parser("feishu", help="Project-scoped direct Feishu / Lark app connection and chat binding")
    commands = parser.add_subparsers(dest="feishu_command", required=True)
    for name in ("status", "auth", "chats", "bind", "verify", "test-message", "disconnect"):
        command = commands.add_parser(name)
        command.add_argument("--json", action="store_true", dest="json_output")
        command.set_defaults(func=execute)
        if name == "auth":
            command.add_argument("--app-id", required=True, help="Feishu / Lark app ID (cli_...)")
            command.add_argument(
                "--app-secret-stdin",
                action="store_true",
                help="Read one App Secret line from stdin; never pass secrets as an argument",
            )
            command.add_argument("--domain", choices=("feishu", "lark"), default="feishu")
            command.add_argument("--chat-id", help="Optional oc_... chat ID or ou_... open ID to bind immediately")
            command.add_argument("--skip-verify", action="store_true", help="Store credentials without verifying")
        if name == "bind":
            command.add_argument("--chat-id", required=True, help="Feishu chat ID (oc_...) or user open ID (ou_...)")
            command.add_argument("--name", help="Optional display label for the bound session")
