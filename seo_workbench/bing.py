"""Project-scoped Bing Webmaster Tools credentials and collection."""
from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from seo_workbench import state
from seo_workbench.locks import project_lock
from seo_workbench_tools import bing_probe
from seo_workbench_tools.files import atomic_write_text

ENV_KEY = "SEO_WORKBENCH_BING_API_KEY"
API_KEY_RE = re.compile(r"^\S{8,512}$")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def credential_path(project_dir: Path) -> Path:
    return state.safe_project_path(project_dir, ".runtime/integrations/bing.json")


def _project_url(project_dir: Path) -> str:
    try:
        return str(state.read_json(state.state_path(project_dir)).get("project", {}).get("url") or "").strip()
    except (OSError, ValueError, json.JSONDecodeError):
        return ""


def _private_write(project_dir: Path, payload: dict[str, Any]) -> Path:
    target = credential_path(project_dir)
    for directory in (
        state.safe_project_path(project_dir, ".runtime"),
        state.safe_project_path(project_dir, ".runtime/integrations"),
    ):
        if directory.is_symlink():
            raise ValueError(f"Bing runtime directory cannot be a symlink: {directory}")
        directory.mkdir(parents=True, exist_ok=True, mode=0o700)
        os.chmod(directory, 0o700)
    atomic_write_text(target, json.dumps(payload, ensure_ascii=False, indent=2) + "\n", mode=0o600)
    return target


def validate_api_key(api_key: str) -> str:
    if not isinstance(api_key, str):
        raise ValueError("Bing API key must be a string")
    cleaned = api_key.strip()
    if not API_KEY_RE.fullmatch(cleaned) or any(ord(ch) < 32 or ord(ch) == 127 for ch in cleaned):
        raise ValueError("Bing API key must be 8–512 characters without whitespace or control characters")
    return cleaned


def latest_evidence_summary(project_dir: Path) -> dict[str, Any] | None:
    try:
        latest = state.safe_project_path(project_dir, "audits/bing/latest.json")
    except ValueError:
        return None
    if not latest.is_file() or latest.is_symlink():
        return None
    try:
        data = state.read_json(latest)
        return {
            "status": str(data.get("collection_status") or "unknown"),
            "generated_at": data.get("generated_at"),
            "path": str(latest),
        }
    except (OSError, ValueError, json.JSONDecodeError):
        return {"status": "invalid", "generated_at": None, "path": str(latest)}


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
        return stored, None
    except (OSError, ValueError, TypeError, json.JSONDecodeError):
        return None, "invalid"


def _resolve_api_key(project_dir: Path) -> tuple[str | None, str, dict[str, Any] | None, str | None]:
    stored, err = _read_stored(project_dir)
    env_key = os.environ.get(ENV_KEY, "").strip()
    if env_key:
        if err == "unsafe_path":
            return None, "missing", None, "unsafe_path"
        return env_key, "environment", stored or {}, None
    if err:
        return None, "private_file", None, err
    if stored is None:
        return None, "missing", None, None
    raw_key = stored.get("api_key")
    if not isinstance(raw_key, str) or not raw_key:
        return None, "private_file", stored, "invalid"
    try:
        validate_api_key(raw_key)
    except ValueError:
        return None, "private_file", stored, "invalid"
    return raw_key, "private_file", stored, None


def integration_status(project_dir: Path) -> dict[str, Any]:
    latest = latest_evidence_summary(project_dir)
    base: dict[str, Any] = {
        "access": "local_only",
        "status": "needs_credentials",
        "configured": False,
        "source": "missing",
        "site_url": None,
        "site_verified": False,
        "sites": [],
        "sites_count": 0,
        "unverified_match": None,
        "verified_at": None,
        "removable": False,
        "secret_visibility": "write_only",
        "latest_evidence": latest,
    }
    api_key, source, stored, err = _resolve_api_key(project_dir)
    if err == "unsafe_path":
        return {**base, "status": "unsafe_path"}
    if err == "invalid":
        return {**base, "status": "invalid", "source": "private_file", "removable": True}
    if not api_key or stored is None:
        return base

    sites = stored.get("sites") if isinstance(stored.get("sites"), list) else []
    normalized_sites = [
        {"site_url": str(item.get("site_url") or ""), "is_verified": bool(item.get("is_verified"))}
        for item in sites
        if isinstance(item, dict) and item.get("site_url")
    ]
    site_url = str(stored.get("site_url") or "").strip() or None
    site_verified = bool(stored.get("site_verified")) if site_url else False
    unverified_match = stored.get("unverified_match")
    status = "ready" if site_url and site_verified else "not_bound"
    return {
        **base,
        "status": status,
        "configured": True,
        "source": source,
        "site_url": site_url,
        "site_verified": site_verified,
        "sites": normalized_sites,
        "sites_count": len(normalized_sites),
        "unverified_match": str(unverified_match) if unverified_match else None,
        "verified_at": stored.get("verified_at"),
        "removable": source == "private_file",
    }


def _find_site(sites: list[dict[str, Any]], target_url: str) -> dict[str, Any] | None:
    target = target_url.strip().rstrip("/")
    for site in sites:
        if str(site.get("site_url") or "").strip().rstrip("/") == target:
            return site
    return None


def configure(
    project_dir: Path,
    api_key: str,
    *,
    site_url: str | None = None,
    verify: bool = True,
    opener: Callable[..., Any] | None = None,
) -> dict[str, Any]:
    cleaned_key = validate_api_key(api_key)
    project_url = _project_url(project_dir)
    sites: list[dict[str, Any]] = []
    verified_at: str | None = None
    bound_site: str | None = None
    site_verified = False
    unverified_match: str | None = None

    if verify:
        sites = bing_probe.get_user_sites(cleaned_key, opener=opener)
        verified_at = _now()
        if site_url:
            matched = _find_site(sites, site_url)
            if not matched:
                raise ValueError("Requested Bing site is not in your Bing Webmaster account")
            if not matched.get("is_verified"):
                raise ValueError(f"Bing site is not verified yet: {matched['site_url']}")
            bound_site = matched["site_url"]
            site_verified = True
        elif project_url:
            bound_site, unverified_match = bing_probe.select_matching_site(sites, project_url)
            site_verified = bool(bound_site)
    elif site_url:
        bound_site = site_url.strip()
        site_verified = True

    with project_lock(project_dir):
        _private_write(
            project_dir,
            {
                "schema_version": "bing-connection-v1",
                "api_key": cleaned_key,
                "site_url": bound_site,
                "site_verified": site_verified,
                "sites": sites,
                "unverified_match": unverified_match,
                "verified_at": verified_at,
                "updated_at": _now(),
            },
        )
    return integration_status(project_dir)


def _persist_binding_state(
    project_dir: Path,
    *,
    source: str,
    stored: dict[str, Any],
    sites: list[dict[str, Any]],
    site_url: str | None,
    site_verified: bool,
    unverified_match: str | None,
    verified_at: str,
) -> None:
    payload = {
        **stored,
        "schema_version": "bing-connection-v1",
        "site_url": site_url,
        "site_verified": site_verified,
        "sites": sites,
        "unverified_match": unverified_match,
        "verified_at": verified_at,
        "updated_at": _now(),
    }
    if source == "environment":
        payload.pop("api_key", None)
    with project_lock(project_dir):
        _private_write(project_dir, payload)


def list_sites(project_dir: Path, *, opener: Callable[..., Any] | None = None) -> list[dict[str, Any]]:
    api_key, source, stored, err = _resolve_api_key(project_dir)
    if err or not api_key or stored is None:
        raise ValueError("Bing API key is not configured for this project")
    sites = bing_probe.get_user_sites(api_key, opener=opener)
    current_site = str(stored.get("site_url") or "").strip() or None
    matched_current = _find_site(sites, current_site) if current_site else None
    site_verified = bool(matched_current and matched_current.get("is_verified"))
    if not current_site and (project_url := _project_url(project_dir)):
        auto_site, unverified_match = bing_probe.select_matching_site(sites, project_url)
        current_site = auto_site
        site_verified = bool(auto_site)
    else:
        unverified_match = stored.get("unverified_match")
        if current_site and matched_current:
            current_site = matched_current["site_url"]
            unverified_match = None
    _persist_binding_state(
        project_dir,
        source=source,
        stored=stored,
        sites=sites,
        site_url=current_site,
        site_verified=site_verified,
        unverified_match=unverified_match,
        verified_at=_now(),
    )
    return sites


def bind_site(project_dir: Path, site_url: str, *, opener: Callable[..., Any] | None = None) -> dict[str, Any]:
    target = site_url.strip()
    if not target:
        raise ValueError("Bing site URL is required")
    api_key, source, stored, err = _resolve_api_key(project_dir)
    if err or not api_key or stored is None:
        raise ValueError("Bing API key is not configured for this project")
    sites = bing_probe.get_user_sites(api_key, opener=opener)
    matched = _find_site(sites, target)
    if not matched:
        raise ValueError("Selected Bing site is not accessible with this API key")
    if not matched.get("is_verified"):
        raise ValueError(f"Selected Bing site is not verified yet: {matched['site_url']}")
    _persist_binding_state(
        project_dir,
        source=source,
        stored=stored,
        sites=sites,
        site_url=matched["site_url"],
        site_verified=True,
        unverified_match=None,
        verified_at=_now(),
    )
    return integration_status(project_dir)


def verify_connection(project_dir: Path, *, opener: Callable[..., Any] | None = None) -> dict[str, Any]:
    api_key, source, stored, err = _resolve_api_key(project_dir)
    if err or not api_key or stored is None:
        raise ValueError("Bing API key is not configured for this project")
    sites = bing_probe.get_user_sites(api_key, opener=opener)
    current_site = str(stored.get("site_url") or "").strip() or None
    matched = _find_site(sites, current_site) if current_site else None
    site_verified = bool(matched and matched.get("is_verified"))
    unverified_match: str | None = None
    if not current_site and (project_url := _project_url(project_dir)):
        current_site, unverified_match = bing_probe.select_matching_site(sites, project_url)
        site_verified = bool(current_site)
    elif matched:
        current_site = matched["site_url"]
    _persist_binding_state(
        project_dir,
        source=source,
        stored=stored,
        sites=sites,
        site_url=current_site,
        site_verified=site_verified,
        unverified_match=unverified_match,
        verified_at=_now(),
    )
    return integration_status(project_dir)


def disconnect(project_dir: Path) -> dict[str, Any]:
    path = credential_path(project_dir)
    if path.is_symlink():
        raise ValueError(f"Bing credential path cannot be a symlink: {path}")
    with project_lock(project_dir):
        path.unlink(missing_ok=True)
    return integration_status(project_dir)


def collect(project_dir: Path, *, opener: Callable[..., Any] | None = None) -> dict[str, Any]:
    api_key, _, stored, err = _resolve_api_key(project_dir)
    if err == "unsafe_path":
        return {
            "schema_version": bing_probe.SCHEMA_VERSION,
            "ok": False,
            "collection_status": "failed",
            "reason_code": "unsafe_path",
            "errors": ["Bing credential path cannot be a symlink"],
            "warnings": [],
        }
    if err == "invalid":
        return {
            "schema_version": bing_probe.SCHEMA_VERSION,
            "ok": False,
            "collection_status": "needs_auth",
            "reason_code": "invalid",
            "errors": ["Bing credentials are invalid; reconfigure with ./seo bing auth"],
            "warnings": [],
        }
    if not api_key or stored is None:
        return {
            "schema_version": bing_probe.SCHEMA_VERSION,
            "ok": False,
            "collection_status": "needs_config",
            "reason_code": "needs_config",
            "errors": ["Bing API key is not configured"],
            "warnings": [],
        }
    site_url = str(stored.get("site_url") or "").strip()
    if not site_url or not stored.get("site_verified"):
        return {
            "schema_version": bing_probe.SCHEMA_VERSION,
            "ok": False,
            "collection_status": "needs_auth",
            "reason_code": "not_bound",
            "errors": ["Bing Webmaster site is not bound or not verified"],
            "warnings": [],
        }
    return bing_probe.collect_bing_evidence(project_dir, api_key=api_key, site_url=site_url, opener=opener)
