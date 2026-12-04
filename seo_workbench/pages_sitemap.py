from __future__ import annotations

import gzip
import json
import xml.etree.ElementTree as ET
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen

from seo_workbench import state
from seo_workbench.tech_audit import link_scope, normalize_url
from seo_workbench_tools.files import atomic_write_text


SCHEMA_VERSION = "pages-sitemap-v1"
LATEST_PATH = "audits/pages/sitemap/latest.json"
HISTORY_DIR = "audits/pages/sitemap"
DEFAULT_MAX_URLS = 5_000
DEFAULT_MAX_SITEMAPS = 20
MAX_SITEMAP_BYTES = 10 * 1024 * 1024
USER_AGENT = "seo-workbench/0.1 (+pages sitemap collector)"

Fetcher = Callable[[str, float], dict[str, Any]]


def collect_pages_sitemap(
    project_dir: Path,
    *,
    url: str = "",
    from_file: Path | None = None,
    max_urls: int = DEFAULT_MAX_URLS,
    timeout: float = 20.0,
    now: datetime | None = None,
    fetcher: Fetcher | None = None,
) -> tuple[dict[str, Any], Path]:
    """Collect a sitemap (or sitemap index) into the project's Pages inventory.

    The collector is read-only against the site. It resolves a sitemap from an
    explicit URL/file, the latest GSC sitemap list, robots.txt, or the project's
    conventional ``/sitemap.xml``. Only URLs on the project's host (or an
    included subdomain) are written to the Pages inventory.
    """
    if url and from_file is not None:
        raise ValueError("pass either --url or --from-file, not both")
    if max_urls < 1:
        raise ValueError("max_urls must be positive")
    project = state.load_state(project_dir)
    project_url = str((project.get("project") or {}).get("url", "")).rstrip("/")
    generated_at = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)

    seeds, source_kind, discovery_errors = _initial_seeds(
        project_dir,
        project_url,
        url=url,
        from_file=from_file,
        timeout=timeout,
        fetcher=fetcher or _fetch_remote,
    )

    queue: deque[dict[str, str]] = deque(seeds)
    seen: set[str] = set()
    sitemaps: list[dict[str, Any]] = []
    entries: dict[str, dict[str, Any]] = {}
    errors: list[str] = list(discovery_errors)
    warnings: list[str] = []
    truncated = False
    scope_base = project_url or _first_remote_seed(seeds) or ""

    while queue and len(seen) < DEFAULT_MAX_SITEMAPS:
        item = queue.popleft()
        kind = item["kind"]
        value = item["value"]
        key = f"{kind}:{value}"
        if key in seen:
            continue
        seen.add(key)
        fetched: dict[str, Any]
        try:
            if kind == "file":
                fetched = _read_local(Path(value))
            else:
                fetched = (fetcher or _fetch_remote)(value, timeout)
        except (OSError, ValueError, HTTPError, URLError, TimeoutError) as exc:
            message = f"{value}: {exc}"
            errors.append(message)
            sitemaps.append({"source": value, "status_code": getattr(exc, "code", None), "type": "unknown", "entry_count": 0, "error": str(exc)})
            continue
        status = fetched.get("status_code")
        body = fetched.get("body") or b""
        base = str(fetched.get("final_url") or value)
        try:
            sitemap_type, parsed = _parse_sitemap(body)
        except (ET.ParseError, ValueError, gzip.BadGzipFile) as exc:
            message = f"{value}: {exc}"
            errors.append(message)
            sitemaps.append({"source": value, "status_code": status, "type": "unknown", "entry_count": 0, "error": str(exc)})
            continue
        record = {
            "source": value,
            "final_url": base,
            "status_code": status,
            "type": sitemap_type,
            "entry_count": len(parsed),
            "lastmod": _lastmod(parsed),
        }
        if fetched.get("truncated"):
            record["truncated"] = True
            warnings.append(f"{value}: sitemap body exceeded {MAX_SITEMAP_BYTES} bytes and was truncated")
        sitemaps.append(record)
        if sitemap_type == "sitemapindex":
            for child in parsed:
                loc = normalize_url(str(child.get("loc") or ""), base)
                if loc and _is_http(loc) and _in_scope(loc, scope_base):
                    queue.append({"kind": "url", "value": loc, "label": loc})
        elif sitemap_type == "urlset":
            for child in parsed:
                target = normalize_url(str(child.get("loc") or ""), base)
                if not target or not _is_http(target) or not _in_scope(target, scope_base):
                    continue
                if target not in entries:
                    entries[target] = {
                        "url": target,
                        "lastmod": str(child.get("lastmod") or ""),
                        "changefreq": str(child.get("changefreq") or ""),
                        "priority": str(child.get("priority") or ""),
                        "sitemap_url": value,
                    }
                if len(entries) >= max_urls:
                    truncated = True
                    break
            if truncated:
                break
    if queue:
        warnings.append("sitemap index exceeded the sitemap limit; remaining child sitemaps were not read")
    if truncated:
        warnings.append(f"page inventory reached the {max_urls}-URL limit")

    ordered = [entries[key] for key in sorted(entries)]
    collection_status = "ok" if ordered and not errors else "partial" if ordered else "not_collected"
    report = {
        "schema_version": SCHEMA_VERSION,
        "collection_status": collection_status,
        "generated_at": generated_at.isoformat(),
        "source": {
            "kind": source_kind,
            "seed_urls": [item["value"] for item in seeds if item["kind"] == "url"],
            "from_file": str(from_file) if from_file is not None else "",
        },
        "count": len(ordered),
        "sitemaps": sitemaps,
        "entries": ordered,
        "errors": errors,
        "warnings": warnings,
        "truncated": truncated,
        "mutation_performed": False,
    }
    output_dir = state.safe_project_path(project_dir, HISTORY_DIR)
    path = output_dir / f"sitemap-{generated_at.strftime('%Y%m%dT%H%M%S%fZ')}.json"
    latest = state.safe_project_path(project_dir, LATEST_PATH)
    report["manifest"] = {"path": str(path), "latest_path": str(latest)}
    _write(path, report)
    _write(latest, report)
    return report, path


def load_pages_sitemap(
    project_dir: Path,
    project_url: str,
) -> tuple[dict[str, dict[str, Any]], dict[str, Any], Path]:
    """Load the latest sitemap inventory, filtered to the project's site scope."""
    path = state.safe_project_path(project_dir, LATEST_PATH)
    if not path.is_file():
        return {}, {}, path
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}, {"collection_status": "invalid"}, path
    if not isinstance(payload, dict):
        return {}, {"collection_status": "invalid"}, path
    entries: dict[str, dict[str, Any]] = {}
    scope_base = project_url or _first_entry(payload)
    for item in payload.get("entries") or []:
        if not isinstance(item, dict):
            continue
        url = normalize_url(str(item.get("url") or ""))
        if url and _in_scope(url, scope_base):
            entries[url] = item
    return entries, payload, path


def _initial_seeds(
    project_dir: Path,
    project_url: str,
    *,
    url: str,
    from_file: Path | None,
    timeout: float,
    fetcher: Fetcher,
) -> tuple[list[dict[str, str]], str, list[str]]:
    if from_file is not None:
        if not from_file.is_file():
            raise FileNotFoundError(f"sitemap file not found: {from_file}")
        return [{"kind": "file", "value": str(from_file), "label": str(from_file)}], "file", []
    if url:
        return [{"kind": "url", "value": url, "label": url}], "url", []

    gsc_path = state.safe_project_path(project_dir, "audits/gsc/sitemaps/latest.json")
    if gsc_path.is_file():
        try:
            gsc = json.loads(gsc_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            gsc = {}
        seeds = [
            {"kind": "url", "value": str(item.get("path") or "").strip(), "label": str(item.get("path") or "").strip()}
            for item in (gsc.get("sitemaps") or []) if isinstance(item, dict) and str(item.get("path") or "").strip()
        ]
        if seeds:
            return seeds, "gsc", []

    if project_url:
        robots_url = urljoin(project_url + "/", "robots.txt")
        try:
            fetched = fetcher(robots_url, timeout)
            text = (fetched.get("body") or b"").decode("utf-8", "replace")
            seeds = [
                {"kind": "url", "value": loc, "label": loc}
                for loc in _robots_sitemaps(text)
                if _is_http(loc)
            ]
            if seeds:
                return seeds, "robots", []
        except (OSError, ValueError, HTTPError, URLError, TimeoutError) as exc:
            return (
                [{"kind": "url", "value": urljoin(project_url + "/", "sitemap.xml"), "label": ""}],
                "project",
                [f"robots.txt discovery failed: {exc}"],
            )
        fallback = urljoin(project_url + "/", "sitemap.xml")
        return [{"kind": "url", "value": fallback, "label": fallback}], "project", []
    return [], "none", ["no project URL or sitemap source is available"]


def _robots_sitemaps(text: str) -> list[str]:
    result = []
    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if ":" not in line:
            continue
        key, value = (part.strip() for part in line.split(":", 1))
        if key.lower() == "sitemap" and value:
            result.append(value)
    return list(dict.fromkeys(result))


def _fetch_remote(url: str, timeout: float) -> dict[str, Any]:
    if not _is_http(url):
        raise ValueError("sitemap URL must use http or https")
    request = Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/xml,text/xml,*/*;q=0.8"})
    with urlopen(request, timeout=timeout) as response:
        body = response.read(MAX_SITEMAP_BYTES + 1)
        return {
            "status_code": getattr(response, "status", 200),
            "final_url": response.geturl(),
            "headers": dict(response.headers.items()),
            "body": body[:MAX_SITEMAP_BYTES],
            "truncated": len(body) > MAX_SITEMAP_BYTES,
        }


def _read_local(path: Path) -> dict[str, Any]:
    body = path.read_bytes()
    return {
        "status_code": 200,
        "final_url": str(path),
        "headers": {},
        "body": body[:MAX_SITEMAP_BYTES],
        "truncated": len(body) > MAX_SITEMAP_BYTES,
    }


def _parse_sitemap(body: bytes) -> tuple[str, list[dict[str, str]]]:
    if not body:
        raise ValueError("empty sitemap body")
    if body[:2] == b"\x1f\x8b":
        body = gzip.decompress(body)
    if b"<!doctype" in body.lower() or b"<!entity" in body.lower():
        raise ValueError("sitemap DTD is not allowed")
    root = ET.fromstring(body)
    root_name = _local(root.tag)
    if root_name not in {"urlset", "sitemapindex"}:
        raise ValueError(f"unsupported sitemap root: {root_name}")
    node_name = "url" if root_name == "urlset" else "sitemap"
    parsed: list[dict[str, str]] = []
    for node in list(root):
        if _local(node.tag) != node_name:
            continue
        values = {_local(child.tag): (child.text or "").strip() for child in list(node)}
        if values.get("loc"):
            parsed.append(
                {
                    "loc": values.get("loc", ""),
                    "lastmod": values.get("lastmod", ""),
                    "changefreq": values.get("changefreq", ""),
                    "priority": values.get("priority", ""),
                }
            )
    return root_name, parsed


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].lower()


def _is_http(url: str) -> bool:
    return urlsplit(url).scheme in {"http", "https"}


def _in_scope(url: str, scope_base: str) -> bool:
    if not scope_base:
        return False
    return link_scope(url, scope_base)[1] in {"same_host", "subdomain"}


def _first_remote_seed(seeds: list[dict[str, str]]) -> str:
    for item in seeds:
        if item["kind"] == "url" and _is_http(item["value"]):
            return item["value"]
    return ""


def _first_entry(report: dict[str, Any]) -> str:
    for item in report.get("entries") or []:
        if isinstance(item, dict) and item.get("url"):
            return normalize_url(str(item["url"]))
    return ""


def _lastmod(parsed: list[dict[str, str]]) -> str:
    values = sorted(item.get("lastmod", "") for item in parsed if item.get("lastmod"))
    return values[-1] if values else ""


def _write(path: Path, report: dict[str, Any]) -> None:
    atomic_write_text(path, json.dumps(report, ensure_ascii=False, indent=2) + "\n", mode=0o600)
