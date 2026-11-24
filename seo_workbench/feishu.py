"""Project-scoped direct Feishu / Lark Open API integration."""
from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

from seo_workbench import state
from seo_workbench.locks import project_lock
from seo_workbench_tools.files import atomic_write_text

FEISHU_DOMAINS = {
    "feishu": "https://open.feishu.cn",
    "lark": "https://open.larksuite.com",
}
APP_ID_RE = re.compile(r"^cli_[A-Za-z0-9_-]{4,64}$")
SESSION_ID_RE = re.compile(r"^(?:oc|ou)_[A-Za-z0-9_-]{4,128}$")
MAX_RESPONSE_BYTES = 4 * 1024 * 1024


class FeishuAuthError(ValueError):
    pass


class FeishuUnavailableError(ValueError):
    pass


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def credential_path(project_dir: Path) -> Path:
    return state.safe_project_path(project_dir, ".runtime/integrations/feishu.json")


def normalize_domain(domain: str | None) -> str:
    value = (domain or "feishu").strip().lower()
    if value not in FEISHU_DOMAINS:
        raise ValueError("Feishu domain must be 'feishu' or 'lark'")
    return value


def validate_app_id(app_id: str) -> str:
    if not isinstance(app_id, str):
        raise ValueError("Feishu App ID must be a string")
    cleaned = app_id.strip()
    if not APP_ID_RE.fullmatch(cleaned):
        raise ValueError("Feishu App ID must match cli_...")
    return cleaned


def validate_app_secret(app_secret: str) -> str:
    if not isinstance(app_secret, str):
        raise ValueError("Feishu App Secret must be a string")
    cleaned = app_secret.strip()
    if not 8 <= len(cleaned) <= 512 or any(ch.isspace() or ord(ch) < 32 or ord(ch) == 127 for ch in cleaned):
        raise ValueError("Feishu App Secret must be 8–512 characters without whitespace or control characters")
    return cleaned


def infer_receive_id_type(session_id: str) -> str:
    cleaned = session_id.strip()
    if not SESSION_ID_RE.fullmatch(cleaned):
        raise ValueError("Feishu session ID must start with oc_ (chat_id) or ou_ (open_id)")
    return "chat_id" if cleaned.startswith("oc_") else "open_id"


def _scrub_secret(text: str, *secrets: str) -> str:
    cleaned = text
    for secret in secrets:
        if not secret:
            continue
        cleaned = cleaned.replace(secret, "[redacted]")
        encoded = quote(secret, safe="")
        if encoded:
            cleaned = cleaned.replace(encoded, "[redacted]")
    return cleaned


def _private_write(project_dir: Path, payload: dict[str, Any]) -> Path:
    target = credential_path(project_dir)
    for directory in (
        state.safe_project_path(project_dir, ".runtime"),
        state.safe_project_path(project_dir, ".runtime/integrations"),
    ):
        if directory.is_symlink():
            raise ValueError(f"Feishu runtime directory cannot be a symlink: {directory}")
        directory.mkdir(parents=True, exist_ok=True, mode=0o700)
        os.chmod(directory, 0o700)
    atomic_write_text(target, json.dumps(payload, ensure_ascii=False, indent=2) + "\n", mode=0o600)
    return target


def _request_json(
    method: str,
    domain: str,
    path: str,
    *,
    token: str | None = None,
    params: dict[str, str] | None = None,
    body: dict[str, Any] | None = None,
    timeout: float = 15,
    opener: Callable[..., Any] | None = None,
    secrets_to_scrub: tuple[str, ...] = (),
) -> tuple[int, dict[str, Any]]:
    base = FEISHU_DOMAINS[normalize_domain(domain)]
    url = f"{base}{path}"
    if params:
        url = f"{url}?{urlencode(params)}"
    headers = {
        "Accept": "application/json",
        "User-Agent": "SEO-Workbench/0.3",
    }
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json; charset=utf-8"
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = Request(url, data=data, headers=headers, method=method)
    active_opener = opener or urlopen
    http_status = 200
    try:
        with active_opener(request, timeout=timeout) as response:
            http_status = int(getattr(response, "status", 200) or 200)
            raw_bytes = response.read(MAX_RESPONSE_BYTES + 1)
        if len(raw_bytes) > MAX_RESPONSE_BYTES:
            raise FeishuUnavailableError("Feishu API response exceeded 4 MB limit")
        raw = raw_bytes.decode("utf-8")
    except HTTPError as exc:
        http_status = int(getattr(exc, "code", 500) or 500)
        try:
            raw = exc.read(65536).decode("utf-8", errors="ignore")
        except Exception:
            raw = ""
        if not raw.strip():
            if http_status in {401, 403}:
                raise FeishuAuthError(f"Feishu API authorization failed with HTTP {http_status}") from None
            raise FeishuUnavailableError(f"Feishu API returned HTTP {http_status}") from None
    except (URLError, TimeoutError) as exc:
        reason = getattr(exc, "reason", exc)
        raise FeishuUnavailableError(
            _scrub_secret(f"Feishu API request failed ({reason.__class__.__name__})", *secrets_to_scrub)
        ) from None
    except UnicodeDecodeError:
        raise FeishuUnavailableError("Feishu API returned undecodable UTF-8 payload") from None

    try:
        payload = json.loads(raw or "{}")
    except json.JSONDecodeError:
        raise FeishuUnavailableError("Feishu API returned invalid JSON") from None
    if not isinstance(payload, dict):
        raise FeishuUnavailableError("Feishu API returned a non-object JSON payload")
    return http_status, payload


def fetch_tenant_access_token(
    app_id: str,
    app_secret: str,
    *,
    domain: str = "feishu",
    timeout: float = 15,
    opener: Callable[..., Any] | None = None,
) -> str:
    """Obtain an in-memory tenant_access_token for an internal Feishu/Lark app."""
    http_status, payload = _request_json(
        "POST",
        domain,
        "/open-apis/auth/v3/tenant_access_token/internal",
        body={"app_id": app_id, "app_secret": app_secret},
        timeout=timeout,
        opener=opener,
        secrets_to_scrub=(app_secret,),
    )
    code = payload.get("code")
    msg = str(payload.get("msg") or "")
    token = str(payload.get("tenant_access_token") or "").strip()
    if http_status in {401, 403} or code in {10003, 10014, 99991663, 20004} or "secret" in msg.lower():
        raise FeishuAuthError("Feishu rejected this App ID or App Secret")
    if code not in (None, 0) or not token:
        detail = _scrub_secret(msg or f"code={code}", app_secret)
        raise FeishuUnavailableError(f"Feishu token request failed ({detail})")
    return token


def fetch_bot_info(
    token: str,
    *,
    domain: str = "feishu",
    timeout: float = 10,
    opener: Callable[..., Any] | None = None,
) -> dict[str, Any] | None:
    """Best-effort bot metadata lookup for display in status ledger."""
    try:
        http_status, payload = _request_json(
            "GET",
            domain,
            "/open-apis/bot/v3/info",
            token=token,
            timeout=timeout,
            opener=opener,
            secrets_to_scrub=(token,),
        )
    except (FeishuAuthError, FeishuUnavailableError):
        return None
    if http_status >= 400 or payload.get("code") not in (None, 0):
        return None
    bot = payload.get("bot")
    if not isinstance(bot, dict):
        return None
    return {
        "app_name": str(bot.get("app_name") or "").strip() or None,
        "open_id": str(bot.get("open_id") or "").strip() or None,
        "activate_status": bot.get("activate_status"),
    }


def fetch_chats(
    token: str,
    *,
    domain: str = "feishu",
    timeout: float = 15,
    opener: Callable[..., Any] | None = None,
) -> tuple[list[dict[str, Any]], str | None]:
    """List group chats that the bot belongs to, degrading gracefully on missing scope."""
    http_status, payload = _request_json(
        "GET",
        domain,
        "/open-apis/im/v1/chats",
        token=token,
        params={"page_size": "50"},
        timeout=timeout,
        opener=opener,
        secrets_to_scrub=(token,),
    )
    code = payload.get("code")
    msg = str(payload.get("msg") or "")
    lower = msg.lower()
    if http_status in {401, 403} or code in {99991668, 99991672} or "permission" in lower or "scope" in lower:
        return [], "Bot lacks im:chat:readonly permission to list chats; paste a Chat ID (oc_...) manually."
    if code not in (None, 0):
        return [], f"Could not list Feishu chats ({msg or f'code={code}'}). Paste a Chat ID (oc_...) manually."
    data = payload.get("data") if isinstance(payload.get("data"), dict) else {}
    raw_items = data.get("items") if isinstance(data.get("items"), list) else []
    chats: list[dict[str, Any]] = []
    for item in raw_items:
        if not isinstance(item, dict):
            continue
        cid = str(item.get("chat_id") or "").strip()
        if not cid:
            continue
        chats.append(
            {
                "chat_id": cid,
                "name": str(item.get("name") or "").strip() or cid,
                "description": str(item.get("description") or "").strip() or None,
                "chat_mode": str(item.get("chat_mode") or "").strip() or None,
            }
        )
    return chats, None


def send_post_message(
    token: str,
    *,
    domain: str = "feishu",
    receive_id: str,
    receive_id_type: str,
    title: str,
    lines: list[str],
    idempotency_key: str = "",
    timeout: float = 15,
    opener: Callable[..., Any] | None = None,
) -> dict[str, Any]:
    if len(idempotency_key) > 50:
        raise ValueError("idempotency_key must be at most 50 characters")
    post = {
        "zh_cn": {
            "title": title,
            "content": [[{"tag": "text", "text": line}] for line in lines],
        }
    }
    params = {"receive_id_type": receive_id_type}
    if idempotency_key:
        params["uuid"] = idempotency_key
    body = {
        "receive_id": receive_id,
        "msg_type": "post",
        "content": json.dumps(post, ensure_ascii=False),
    }
    http_status, payload = _request_json(
        "POST",
        domain,
        "/open-apis/im/v1/messages",
        token=token,
        params=params,
        body=body,
        timeout=timeout,
        opener=opener,
        secrets_to_scrub=(token,),
    )
    code = payload.get("code")
    msg = str(payload.get("msg") or "")
    if http_status in {401, 403}:
        raise FeishuAuthError("Feishu rejected this request; verify bot permissions (im:message:send_as_bot)")
    if code not in (None, 0):
        raise FeishuUnavailableError(_scrub_secret(f"Feishu message send failed: {msg or f'code={code}'}", token))
    data = payload.get("data") if isinstance(payload.get("data"), dict) else {}
    message_id = str(data.get("message_id") or payload.get("message_id") or "").strip()
    if not message_id:
        raise FeishuUnavailableError("Feishu message send returned no message_id")
    return {"message_id": message_id}


def _read_stored(project_dir: Path) -> tuple[dict[str, Any] | None, str | None]:
    try:
        path = credential_path(project_dir)
    except ValueError:
        return None, "unsafe_path"
    if path.is_symlink():
        return None, "unsafe_path"
    if not path.is_file():
        return None, None
    try:
        stored = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(stored, dict):
            return None, "invalid"
        validate_app_id(str(stored.get("app_id") or ""))
        validate_app_secret(str(stored.get("app_secret") or ""))
        normalize_domain(str(stored.get("domain") or "feishu"))
        return stored, None
    except (OSError, ValueError, TypeError, json.JSONDecodeError):
        return None, "invalid"


def integration_status(project_dir: Path) -> dict[str, Any]:
    base: dict[str, Any] = {
        "access": "local_only",
        "status": "needs_credentials",
        "configured": False,
        "source": "missing",
        "domain": "feishu",
        "app_id": None,
        "bot_name": None,
        "bot_open_id": None,
        "chat_id": None,
        "receive_id_type": None,
        "chat_name": None,
        "chats_warning": None,
        "verified_at": None,
        "removable": False,
        "secret_visibility": "write_only",
    }
    stored, err = _read_stored(project_dir)
    if err == "unsafe_path":
        return {**base, "status": "unsafe_path"}
    if err == "invalid":
        return {**base, "status": "invalid", "source": "private_file", "removable": True}
    if stored is None:
        return base

    chat_id = str(stored.get("chat_id") or "").strip() or None
    receive_id_type = str(stored.get("receive_id_type") or "").strip() or None
    if chat_id and not receive_id_type:
        try:
            receive_id_type = infer_receive_id_type(chat_id)
        except ValueError:
            chat_id = None
            receive_id_type = None
    status = "ready" if chat_id else "not_bound"
    return {
        **base,
        "status": status,
        "configured": True,
        "source": "private_file",
        "domain": str(stored.get("domain") or "feishu"),
        "app_id": str(stored.get("app_id")),
        "bot_name": stored.get("bot_name"),
        "bot_open_id": stored.get("bot_open_id"),
        "chat_id": chat_id,
        "receive_id_type": receive_id_type,
        "chat_name": stored.get("chat_name"),
        "chats_warning": stored.get("chats_warning"),
        "verified_at": stored.get("verified_at"),
        "removable": True,
    }


def is_ready(project_dir: Path) -> bool:
    return integration_status(project_dir)["status"] == "ready"


def configure(
    project_dir: Path,
    app_id: str,
    app_secret: str,
    *,
    domain: str = "feishu",
    chat_id: str | None = None,
    chat_name: str | None = None,
    verify: bool = True,
    opener: Callable[..., Any] | None = None,
) -> dict[str, Any]:
    cleaned_domain = normalize_domain(domain)
    cleaned_id = validate_app_id(app_id)
    cleaned_secret = validate_app_secret(app_secret)

    existing, err = _read_stored(project_dir)
    if err == "unsafe_path":
        raise ValueError("Feishu credential path cannot be a symlink")

    resolved_chat_id = (chat_id or "").strip() or None
    resolved_receive_type: str | None = None
    resolved_chat_name = (chat_name or "").strip() or None
    if resolved_chat_id:
        resolved_receive_type = infer_receive_id_type(resolved_chat_id)
    elif existing:
        existing_chat = str(existing.get("chat_id") or "").strip() or None
        existing_type = str(existing.get("receive_id_type") or "").strip() or None
        # Keep group chat binding (oc_...) across rotations; open_id (ou_...) is app-scoped.
        if existing_chat and (existing.get("app_id") == cleaned_id or existing_type == "chat_id"):
            resolved_chat_id = existing_chat
            resolved_receive_type = existing_type or infer_receive_id_type(existing_chat)
            resolved_chat_name = resolved_chat_name or existing.get("chat_name")

    bot_info: dict[str, Any] | None = None
    chats: list[dict[str, Any]] = []
    chats_warning: str | None = None
    verified_at: str | None = None
    if verify:
        token = fetch_tenant_access_token(cleaned_id, cleaned_secret, domain=cleaned_domain, opener=opener)
        verified_at = _now()
        bot_info = fetch_bot_info(token, domain=cleaned_domain, opener=opener)
        chats, chats_warning = fetch_chats(token, domain=cleaned_domain, opener=opener)
        if resolved_chat_id and not resolved_chat_name:
            matched_chat = next((c for c in chats if c["chat_id"] == resolved_chat_id), None)
            if matched_chat:
                resolved_chat_name = matched_chat["name"]

    with project_lock(project_dir):
        _private_write(
            project_dir,
            {
                "schema_version": "feishu-direct-v1",
                "domain": cleaned_domain,
                "app_id": cleaned_id,
                "app_secret": cleaned_secret,
                "bot_name": bot_info.get("app_name") if bot_info else None,
                "bot_open_id": bot_info.get("open_id") if bot_info else None,
                "chat_id": resolved_chat_id,
                "receive_id_type": resolved_receive_type,
                "chat_name": resolved_chat_name,
                "chats_warning": chats_warning,
                "verified_at": verified_at,
                "updated_at": _now(),
            },
        )
    return integration_status(project_dir)


def _require_stored(project_dir: Path) -> dict[str, Any]:
    stored, err = _read_stored(project_dir)
    if err == "unsafe_path":
        raise ValueError("Feishu credential path cannot be a symlink")
    if err == "invalid" or stored is None:
        raise ValueError("Feishu is not configured for this project")
    return stored


def list_chats(project_dir: Path, *, opener: Callable[..., Any] | None = None) -> dict[str, Any]:
    stored = _require_stored(project_dir)
    token = fetch_tenant_access_token(
        stored["app_id"],
        stored["app_secret"],
        domain=stored.get("domain") or "feishu",
        opener=opener,
    )
    chats, warning = fetch_chats(token, domain=stored.get("domain") or "feishu", opener=opener)
    with project_lock(project_dir):
        current, _ = _read_stored(project_dir)
        if current is not None:
            current["chats_warning"] = warning
            if current.get("chat_id") and not current.get("chat_name"):
                matched = next((c for c in chats if c["chat_id"] == current["chat_id"]), None)
                if matched:
                    current["chat_name"] = matched["name"]
            current["updated_at"] = _now()
            _private_write(project_dir, current)
    return {"chats": chats, "warning": warning}


def bind_chat(project_dir: Path, chat_id: str, *, chat_name: str = "") -> dict[str, Any]:
    cleaned_chat = chat_id.strip()
    receive_type = infer_receive_id_type(cleaned_chat)
    cleaned_name = chat_name.strip() or None
    with project_lock(project_dir):
        stored = _require_stored(project_dir)
        stored["chat_id"] = cleaned_chat
        stored["receive_id_type"] = receive_type
        stored["chat_name"] = cleaned_name
        stored["updated_at"] = _now()
        _private_write(project_dir, stored)
    return integration_status(project_dir)


def unbind_chat(project_dir: Path) -> dict[str, Any]:
    with project_lock(project_dir):
        stored = _require_stored(project_dir)
        stored["chat_id"] = None
        stored["receive_id_type"] = None
        stored["chat_name"] = None
        stored["updated_at"] = _now()
        _private_write(project_dir, stored)
    return integration_status(project_dir)


def verify_connection(project_dir: Path, *, opener: Callable[..., Any] | None = None) -> dict[str, Any]:
    stored = _require_stored(project_dir)
    domain = stored.get("domain") or "feishu"
    token = fetch_tenant_access_token(stored["app_id"], stored["app_secret"], domain=domain, opener=opener)
    bot_info = fetch_bot_info(token, domain=domain, opener=opener)
    with project_lock(project_dir):
        current = _require_stored(project_dir)
        if bot_info:
            current["bot_name"] = bot_info.get("app_name")
            current["bot_open_id"] = bot_info.get("open_id")
        current["verified_at"] = _now()
        current["updated_at"] = _now()
        _private_write(project_dir, current)
    return integration_status(project_dir)


def send_post(
    project_dir: Path,
    *,
    title: str,
    lines: list[str],
    idempotency_key: str = "",
    receive_id: str | None = None,
    receive_id_type: str | None = None,
    opener: Callable[..., Any] | None = None,
) -> dict[str, Any]:
    stored = _require_stored(project_dir)
    target_id = (receive_id or stored.get("chat_id") or "").strip()
    if not target_id:
        raise ValueError("Feishu session ID is not bound for this project")
    target_type = receive_id_type or stored.get("receive_id_type") or infer_receive_id_type(target_id)
    domain = stored.get("domain") or "feishu"
    token = fetch_tenant_access_token(stored["app_id"], stored["app_secret"], domain=domain, opener=opener)
    return send_post_message(
        token,
        domain=domain,
        receive_id=target_id,
        receive_id_type=target_type,
        title=title,
        lines=lines,
        idempotency_key=idempotency_key,
        opener=opener,
    )


def send_test_message(project_dir: Path, *, opener: Callable[..., Any] | None = None) -> dict[str, Any]:
    stored = _require_stored(project_dir)
    chat_id = str(stored.get("chat_id") or "").strip()
    if not chat_id:
        raise ValueError("Bind a Feishu session ID (oc_... or ou_...) before sending a test message")
    project_name = str(state.read_json(state.state_path(project_dir)).get("project", {}).get("name") or project_dir.name)
    response = send_post(
        project_dir,
        title="SEO Workbench Feishu connection test",
        lines=[
            f"Project: {project_name}",
            f"App ID: {stored['app_id']}",
            "Status: Direct Feishu Open API connection verified.",
        ],
        opener=opener,
    )
    return {"ok": True, "message_id": response["message_id"], "chat_id": chat_id}


def disconnect(project_dir: Path) -> dict[str, Any]:
    path = credential_path(project_dir)
    if path.is_symlink():
        raise ValueError(f"Feishu credential path cannot be a symlink: {path}")
    with project_lock(project_dir):
        path.unlink(missing_ok=True)
    return integration_status(project_dir)
