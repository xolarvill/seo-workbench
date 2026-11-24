"""Bing Webmaster Tools JSON API probe and evidence collector."""
from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, urlopen

from seo_workbench_tools.files import atomic_write_text

BING_API_BASE = "https://ssl.bing.com/webmaster/api.svc/json"
SCHEMA_VERSION = "bing-webmaster-v1"
MAX_RESPONSE_BYTES = 4 * 1024 * 1024
MS_DATE_RE = re.compile(r"/Date\((-?\d+)(?:[+-]\d{4})?\)/")
ISO_DATE_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})")


class BingAuthError(ValueError):
    pass


class BingRateLimitError(ValueError):
    pass


class BingUnavailableError(ValueError):
    pass


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _scrub_key(text: str, api_key: str) -> str:
    if not api_key:
        return text
    cleaned = text.replace(api_key, "[redacted]")
    encoded = quote(api_key, safe="")
    if encoded:
        cleaned = cleaned.replace(encoded, "[redacted]")
    return cleaned


def parse_ms_json_date(raw: Any) -> str | None:
    """Parse Microsoft WCF /Date(ms)/ strings into UTC YYYY-MM-DD."""
    if not isinstance(raw, str):
        return None
    matched = MS_DATE_RE.search(raw)
    if matched:
        millis = int(matched.group(1))
        return datetime.fromtimestamp(millis / 1000.0, tz=timezone.utc).date().isoformat()
    iso = ISO_DATE_RE.match(raw.strip())
    return iso.group(1) if iso else None


def _number(value: Any) -> int | float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return value
    return None


def _bing_get(
    method: str,
    api_key: str,
    *,
    params: dict[str, str] | None = None,
    timeout: float = 15,
    opener: Callable[..., Any] | None = None,
) -> Any:
    query_items = {"apikey": api_key}
    if params:
        query_items.update(params)
    url = f"{BING_API_BASE}/{method}?{urlencode(query_items)}"
    request = Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": "SEO-Workbench/0.3",
        },
        method="GET",
    )
    active_opener = opener or urlopen
    try:
        with active_opener(request, timeout=timeout) as response:
            raw_bytes = response.read(MAX_RESPONSE_BYTES + 1)
        if len(raw_bytes) > MAX_RESPONSE_BYTES:
            raise BingUnavailableError("Bing Webmaster API response exceeded 4 MB limit")
        raw = raw_bytes.decode("utf-8")
    except HTTPError as exc:
        body = ""
        try:
            body = exc.read(4096).decode("utf-8", errors="ignore")
        except Exception:
            body = ""
        lower = body.lower()
        if exc.code in {401, 403} or "invalidapikey" in lower or "notauthorized" in lower:
            raise BingAuthError("Bing Webmaster API rejected this API key") from None
        if exc.code == 429 or "throttle" in lower or "rate" in lower:
            raise BingRateLimitError("Bing Webmaster API rate limit exceeded; retry later") from None
        raise BingUnavailableError(_scrub_key(f"Bing Webmaster API returned HTTP {exc.code}", api_key)) from None
    except (URLError, TimeoutError) as exc:
        reason = getattr(exc, "reason", exc)
        raise BingUnavailableError(
            _scrub_key(f"Bing Webmaster API request failed ({reason.__class__.__name__})", api_key)
        ) from None
    except UnicodeDecodeError:
        raise BingUnavailableError("Bing Webmaster API returned undecodable UTF-8 payload") from None

    try:
        payload = json.loads(raw or "{}")
    except json.JSONDecodeError:
        raise BingUnavailableError("Bing Webmaster API returned invalid JSON") from None

    if isinstance(payload, dict) and payload.get("ErrorCode") is not None:
        code = str(payload.get("ErrorCode") or "")
        message = str(payload.get("Message") or "")
        combined = f"{code} {message}".lower()
        if any(marker in combined for marker in ("invalidapikey", "notauthorized", "unauthorized", "invalid_api_key")):
            raise BingAuthError("Bing Webmaster API rejected this API key")
        if any(marker in combined for marker in ("throttle", "quota", "limit")):
            raise BingRateLimitError("Bing Webmaster API rate limit exceeded; retry later")
        raise BingUnavailableError(_scrub_key(f"Bing Webmaster API error {code or 'unknown'}".strip(), api_key))

    if isinstance(payload, dict) and "d" in payload:
        return payload["d"]
    return payload


def get_user_sites(
    api_key: str,
    *,
    timeout: float = 15,
    opener: Callable[..., Any] | None = None,
) -> list[dict[str, Any]]:
    """Fetch verified/pending sites registered in Bing Webmaster Tools."""
    data = _bing_get("GetUserSites", api_key, timeout=timeout, opener=opener)
    if not isinstance(data, list):
        raise BingUnavailableError("Bing GetUserSites returned an unexpected payload")
    sites: list[dict[str, Any]] = []
    for item in data:
        if not isinstance(item, dict):
            continue
        site_url = str(item.get("Url") or "").strip()
        if not site_url:
            continue
        sites.append({"site_url": site_url, "is_verified": bool(item.get("IsVerified"))})
    return sites


def _apex_host(hostname: str) -> str:
    lowered = hostname.lower().rstrip(".")
    return lowered[4:] if lowered.startswith("www.") else lowered


def site_covers_project_url(site_url: str, project_url: str) -> tuple[bool, int]:
    """Return (covers, match_rank) where higher rank means stronger exact match."""
    site = urlsplit(site_url.strip())
    proj = urlsplit(project_url.strip())
    if site.scheme.lower() not in {"http", "https"} or proj.scheme.lower() not in {"http", "https"}:
        return False, 0
    if not site.hostname or not proj.hostname:
        return False, 0
    site_host = site.hostname.lower().rstrip(".")
    proj_host = proj.hostname.lower().rstrip(".")
    if _apex_host(site_host) != _apex_host(proj_host):
        return False, 0
    site_path = site.path.rstrip("/")
    proj_path = proj.path.rstrip("/")
    if site_path and proj_path != site_path and not proj_path.startswith(site_path + "/"):
        return False, 0
    if site.scheme.lower() == proj.scheme.lower() and site_host == proj_host:
        return True, 3
    if site_host == proj_host:
        return True, 2
    return True, 1


def select_matching_site(sites: list[dict[str, Any]], project_url: str) -> tuple[str | None, str | None]:
    """Return (best_verified_site_url, best_unverified_match_url)."""
    verified_candidates: list[tuple[int, int, str]] = []
    unverified_candidates: list[tuple[int, int, str]] = []
    for site in sites:
        site_url = str(site.get("site_url") or "")
        covers, rank = site_covers_project_url(site_url, project_url)
        if not covers:
            continue
        score = (rank, len(urlsplit(site_url).path.rstrip("/")), site_url)
        if site.get("is_verified"):
            verified_candidates.append(score)
        else:
            unverified_candidates.append(score)
    verified_match = max(verified_candidates)[2] if verified_candidates else None
    if verified_match:
        return verified_match, None
    unverified_match = max(unverified_candidates)[2] if unverified_candidates else None
    return None, unverified_match


def _normalize_rank_row(item: dict[str, Any]) -> dict[str, Any]:
    row: dict[str, Any] = {}
    if date := parse_ms_json_date(item.get("Date")):
        row["date"] = date
    for src, dst in (
        ("Clicks", "clicks"),
        ("Impressions", "impressions"),
        ("AvgClickPosition", "avg_click_position"),
        ("AvgImpressionPosition", "avg_impression_position"),
    ):
        num = _number(item.get(src))
        if num is not None:
            row[dst] = num
    return row


def _normalize_query_row(item: dict[str, Any], *, is_page: bool) -> dict[str, Any]:
    row: dict[str, Any] = {}
    key = "page" if is_page else "query"
    label = item.get("Query") or (item.get("Url") if is_page else None)
    if label is not None:
        row[key] = str(label)
    if date := parse_ms_json_date(item.get("Date")):
        row["date"] = date
    for src, dst in (
        ("Clicks", "clicks"),
        ("Impressions", "impressions"),
        ("AvgClickPosition", "avg_click_position"),
        ("AvgImpressionPosition", "avg_impression_position"),
    ):
        num = _number(item.get(src))
        if num is not None:
            row[dst] = num
    return row


def _normalize_crawl_row(item: dict[str, Any]) -> dict[str, Any]:
    row: dict[str, Any] = {}
    if date := parse_ms_json_date(item.get("Date")):
        row["date"] = date
    for src, dst in (
        ("CrawledPages", "crawled_pages"),
        ("CrawlErrors", "crawl_errors"),
        ("InIndex", "in_index"),
        ("InLinks", "in_links"),
    ):
        num = _number(item.get(src))
        if num is not None:
            row[dst] = num
    return row


def _safe_audits_bing_dir(project_dir: Path) -> Path:
    audits = project_dir / "audits"
    bing_dir = audits / "bing"
    for directory in (project_dir, audits, bing_dir):
        if directory.is_symlink():
            raise ValueError(f"Bing audit path cannot be a symlink: {directory}")
    audits.mkdir(parents=True, exist_ok=True)
    bing_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.chmod(bing_dir, 0o700)
    return bing_dir


def collect_bing_evidence(
    project_dir: Path,
    *,
    api_key: str,
    site_url: str,
    timeout: float = 20,
    opener: Callable[..., Any] | None = None,
) -> dict[str, Any]:
    """Collect Bing Webmaster rank/traffic, query, page, and crawl stats."""
    generated_at = _now()
    endpoints = (
        ("rank_and_traffic", "GetRankAndTrafficStats", _normalize_rank_row),
        ("queries", "GetQueryStats", lambda item: _normalize_query_row(item, is_page=False)),
        ("pages", "GetPageStats", lambda item: _normalize_query_row(item, is_page=True)),
        ("crawl", "GetCrawlStats", _normalize_crawl_row),
    )
    components: dict[str, dict[str, Any]] = {}
    errors: list[str] = []
    auth_failures = 0

    for key, method, normalizer in endpoints:
        try:
            raw_list = _bing_get(method, api_key, params={"siteUrl": site_url}, timeout=timeout, opener=opener)
            if not isinstance(raw_list, list):
                raise BingUnavailableError(f"Bing {method} returned an unexpected payload")
            rows = [normalizer(item) for item in raw_list if isinstance(item, dict)]
            components[key] = {"status": "ok", "row_count": len(rows), "rows": rows, "error": None}
        except BingAuthError as exc:
            auth_failures += 1
            message = _scrub_key(str(exc), api_key)
            components[key] = {"status": "failed", "row_count": 0, "rows": [], "error": message}
            errors.append(f"{key}: {message}")
        except (BingRateLimitError, BingUnavailableError, ValueError) as exc:
            message = _scrub_key(str(exc), api_key)
            components[key] = {"status": "failed", "row_count": 0, "rows": [], "error": message}
            errors.append(f"{key}: {message}")

    ok_count = sum(1 for item in components.values() if item["status"] == "ok")
    if ok_count == len(endpoints):
        collection_status = "ok"
    elif ok_count > 0:
        collection_status = "partial"
    else:
        collection_status = "failed"

    payload: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "generated_at": generated_at,
        "collection_status": collection_status,
        "site_url": site_url,
        "components": components,
        "errors": errors,
        "warnings": [],
    }
    if auth_failures == len(endpoints):
        payload["reason_code"] = "needs_auth"

    bing_dir = _safe_audits_bing_dir(project_dir)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    immutable = bing_dir / f"bing-{stamp}.json"
    latest = bing_dir / "latest.json"
    serialized = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    atomic_write_text(immutable, serialized, mode=0o600)
    atomic_write_text(latest, serialized, mode=0o600)
    return {
        **payload,
        "ok": collection_status in {"ok", "partial"},
        "manifest": str(immutable),
        "latest_path": str(latest),
    }
