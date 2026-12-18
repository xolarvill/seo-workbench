"""Google Search algorithm & external search updates store (`context/search-updates.json`).

Syncs official incidents from the public Google Search Status Dashboard JSON
feed (`status.search.google.com/incidents.json`) and supports optional manual
external search events (SERP layout shifts, competitor events, seasonal peaks).
Used to overlay updates on the Timeline and emit non-blocking confounder
warnings in Statistics and outcome evaluations.
"""

from __future__ import annotations

import hashlib
import json
import re
from copy import deepcopy
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Callable
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from seo_workbench import state
from seo_workbench.locks import project_lock
from seo_workbench_tools.files import atomic_write_text

SCHEMA_VERSION = "search-updates-v1"
STORE_PATH = "context/search-updates.json"
GOOGLE_STATUS_FEED_URL = "https://status.search.google.com/incidents.json"
GOOGLE_STATUS_BASE_URL = "https://status.search.google.com/"

CATEGORIES = (
    "ranking",
    "indexing",
    "crawling",
    "serving",
    "algorithm",
    "serp",
    "competitor",
    "seasonal",
    "other",
)
SOURCES = ("google_status", "manual")
MAX_SUMMARY = 600
MAX_TITLE = 240
MAX_URL = 500
_WHITESPACE_RE = re.compile(r"\s+")


def _now(now: datetime | None = None) -> datetime:
    return (now or datetime.now(timezone.utc)).astimezone(timezone.utc)


def store_path(project_dir: Path) -> Path:
    return state.safe_project_path(project_dir, STORE_PATH)


def _empty_store() -> dict[str, Any]:
    return {
        "schema_version": SCHEMA_VERSION,
        "last_synced_at": "",
        "events": [],
    }


def _parse_day(value: str | date | None, field: str) -> date | None:
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value).strip()
    try:
        return date.fromisoformat(text[:10])
    except ValueError as exc:
        raise ValueError(f"{field} must be YYYY-MM-DD") from exc


def _load(project_dir: Path) -> dict[str, Any]:
    path = store_path(project_dir)
    if not path.exists():
        return _empty_store()
    if path.is_symlink():
        raise ValueError(f"{STORE_PATH} cannot be a symlink")
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError(f"{STORE_PATH} is not valid JSON: {exc}") from exc
    if not isinstance(raw, dict):
        raise ValueError(f"{STORE_PATH} must be a JSON object")
    data = deepcopy(raw)
    data["schema_version"] = SCHEMA_VERSION
    data.setdefault("last_synced_at", "")
    if not isinstance(data.get("events"), list):
        data["events"] = []
    return data


def _write(project_dir: Path, data: dict[str, Any]) -> None:
    path = store_path(project_dir)
    path.parent.mkdir(parents=True, exist_ok=True)
    atomic_write_text(path, json.dumps(data, ensure_ascii=False, indent=2) + "\n")


def _default_fetcher(url: str, timeout: float) -> Any:
    request = Request(url, headers={"User-Agent": "seo-workbench/0.3 (+https://github.com)"})
    try:
        with urlopen(request, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8"))
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"failed to fetch Google Search status feed: {exc}") from exc


def _derive_category(incident: dict[str, Any]) -> str:
    candidates: list[str] = []
    if incident.get("service_name"):
        candidates.append(str(incident["service_name"]))
    for product in incident.get("affected_products") or []:
        if isinstance(product, dict) and product.get("title"):
            candidates.append(str(product["title"]))
    joined = " ".join(candidates).casefold()
    for name in ("ranking", "indexing", "crawling", "serving"):
        if name in joined:
            return name
    return "other"


def _clean_summary(text: Any) -> str:
    cleaned = _WHITESPACE_RE.sub(" ", str(text or "")).strip()
    if len(cleaned) > MAX_SUMMARY:
        return cleaned[: MAX_SUMMARY - 1].rstrip() + "…"
    return cleaned


def _normalize_incident(incident: dict[str, Any]) -> dict[str, Any] | None:
    incident_id = str(incident.get("id") or "").strip()
    title = _WHITESPACE_RE.sub(" ", str(incident.get("external_desc") or "")).strip()
    begin_raw = str(incident.get("begin") or "").strip()
    if not incident_id or not title or not begin_raw:
        return None
    started_day = _parse_day(begin_raw, "begin")
    if started_day is None:
        return None
    end_raw = str(incident.get("end") or "").strip() or None
    ended_day = _parse_day(end_raw, "end") if end_raw else None
    recent = incident.get("most_recent_update")
    summary = _clean_summary(recent.get("text") if isinstance(recent, dict) else "")
    uri = str(incident.get("uri") or "").lstrip("/")
    url = f"{GOOGLE_STATUS_BASE_URL}{uri}" if uri else GOOGLE_STATUS_BASE_URL
    return {
        "id": f"google-{incident_id}",
        "source": "google_status",
        "title": title[:MAX_TITLE],
        "category": _derive_category(incident),
        "started_at": started_day.isoformat(),
        "started_at_iso": begin_raw,
        "ended_at": ended_day.isoformat() if ended_day else None,
        "ended_at_iso": end_raw,
        "status": "completed" if ended_day is not None else "rolling_out",
        "url": url,
        "summary": summary,
    }


def _sort_events(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(
        events,
        key=lambda item: (str(item.get("started_at") or ""), str(item.get("id") or "")),
        reverse=True,
    )


def sync_google_updates(
    project_dir: Path,
    *,
    fetcher: Callable[[str, float], Any] | None = None,
    timeout: float = 15.0,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Fetch Google Search Status incidents and merge into `context/search-updates.json`."""
    payload = (fetcher or _default_fetcher)(GOOGLE_STATUS_FEED_URL, timeout)
    if not isinstance(payload, list):
        raise ValueError("Google Search status feed must return a JSON array")

    incoming: list[dict[str, Any]] = []
    for raw_incident in payload:
        if not isinstance(raw_incident, dict):
            continue
        normalized = _normalize_incident(raw_incident)
        if normalized is not None:
            incoming.append(normalized)

    timestamp = _now(now).isoformat()
    with project_lock(project_dir):
        data = _load(project_dir)
        by_id: dict[str, dict[str, Any]] = {}
        for event in data["events"]:
            if isinstance(event, dict) and event.get("id"):
                by_id[str(event["id"])] = event
        for event in incoming:
            existing = by_id.get(event["id"])
            merged = {**(existing or {}), **event, "synced_at": timestamp}
            by_id[event["id"]] = merged
        ordered = _sort_events(list(by_id.values()))
        data["events"] = ordered
        data["last_synced_at"] = timestamp
        _write(project_dir, data)

    return {
        "ok": True,
        "schema_version": SCHEMA_VERSION,
        "collection_status": "ok",
        "synced_count": len(incoming),
        "total_count": len(ordered),
        "last_synced_at": timestamp,
        "events": ordered,
    }


def add_search_update(
    project_dir: Path,
    *,
    title: str,
    started_at: str | date,
    ended_at: str | date | None = None,
    category: str = "algorithm",
    url: str = "",
    summary: str = "",
    now: datetime | None = None,
) -> dict[str, Any]:
    clean_title = _WHITESPACE_RE.sub(" ", str(title or "")).strip()
    if not clean_title:
        raise ValueError("title is required")
    if len(clean_title) > MAX_TITLE:
        raise ValueError(f"title must be at most {MAX_TITLE} characters")
    clean_category = str(category or "algorithm").strip().lower()
    if clean_category not in CATEGORIES:
        raise ValueError(f"category must be one of: {', '.join(CATEGORIES)}")
    start_day = _parse_day(started_at, "started-at")
    if start_day is None:
        raise ValueError("started-at is required")
    end_day = _parse_day(ended_at, "ended-at")
    if end_day is not None and end_day < start_day:
        raise ValueError("ended-at cannot be before started-at")
    clean_url = str(url or "").strip()
    if len(clean_url) > MAX_URL:
        raise ValueError(f"url must be at most {MAX_URL} characters")
    clean_summary = _clean_summary(summary)

    timestamp = _now(now).isoformat()
    identity = json.dumps([start_day.isoformat(), clean_category, clean_title], ensure_ascii=False)
    event_id = f"ext-{start_day.strftime('%Y%m%d')}-{hashlib.sha256(identity.encode()).hexdigest()[:8]}"
    event = {
        "id": event_id,
        "source": "manual",
        "title": clean_title,
        "category": clean_category,
        "started_at": start_day.isoformat(),
        "ended_at": end_day.isoformat() if end_day else None,
        "status": "completed" if end_day else "rolling_out",
        "url": clean_url,
        "summary": clean_summary,
        "created_at": timestamp,
    }
    with project_lock(project_dir):
        data = _load(project_dir)
        if any(isinstance(item, dict) and item.get("id") == event_id for item in data["events"]):
            raise ValueError(f"search update already exists: {event_id}")
        data["events"] = _sort_events([*data["events"], event])
        _write(project_dir, data)
    return {"ok": True, "event": event}


def delete_search_update(project_dir: Path, event_id: str) -> dict[str, Any]:
    with project_lock(project_dir):
        data = _load(project_dir)
        before = len(data["events"])
        data["events"] = [
            item for item in data["events"] if not (isinstance(item, dict) and item.get("id") == event_id)
        ]
        if len(data["events"]) == before:
            raise KeyError(f"search update not found: {event_id}")
        _write(project_dir, data)
    return {"ok": True, "deleted_event_id": event_id}


def list_search_updates(
    project_dir: Path,
    *,
    category: str = "",
    source: str = "",
) -> dict[str, Any]:
    data = _load(project_dir)
    events = [deepcopy(item) for item in data["events"] if isinstance(item, dict)]
    if category:
        clean_cat = category.strip().lower()
        if clean_cat not in CATEGORIES:
            raise ValueError(f"category must be one of: {', '.join(CATEGORIES)}")
        events = [item for item in events if str(item.get("category") or "").lower() == clean_cat]
    if source:
        clean_src = source.strip().lower()
        if clean_src not in SOURCES:
            raise ValueError(f"source must be one of: {', '.join(SOURCES)}")
        events = [item for item in events if str(item.get("source") or "").lower() == clean_src]
    events = _sort_events(events)
    return {
        "ok": True,
        "schema_version": SCHEMA_VERSION,
        "collection_status": "ok" if data["events"] or data.get("last_synced_at") else "not_collected",
        "store_path": STORE_PATH,
        "last_synced_at": data.get("last_synced_at", ""),
        "count": len(events),
        "events": events,
    }


def overlapping_updates(
    project_dir: Path,
    *,
    start_date: str | date,
    end_date: str | date,
    categories: set[str] | None = None,
    today: date | None = None,
) -> list[dict[str, Any]]:
    """Return events overlapping `[start_date, end_date]` with `overlap_days` (non-blocking)."""
    if not start_date or not end_date:
        return []
    start = _parse_day(start_date, "start_date")
    end = _parse_day(end_date, "end_date")
    if start is None or end is None or start > end:
        return []
    fallback_end = today or datetime.now(timezone.utc).date()
    data = _load(project_dir)
    matches: list[dict[str, Any]] = []
    for event in data["events"]:
        if not isinstance(event, dict):
            continue
        if categories and str(event.get("category") or "").lower() not in categories:
            continue
        try:
            ev_start = _parse_day(event.get("started_at"), "started_at")
            ev_end = _parse_day(event.get("ended_at"), "ended_at") or fallback_end
        except ValueError:
            continue
        if ev_start is None:
            continue
        if ev_end < ev_start:
            ev_end = ev_start
        overlap_start = max(start, ev_start)
        overlap_end = min(end, ev_end)
        if overlap_start <= overlap_end:
            matches.append(
                {
                    "id": event.get("id", ""),
                    "source": event.get("source", ""),
                    "title": event.get("title", ""),
                    "category": event.get("category", "other"),
                    "status": event.get("status", "completed"),
                    "started_at": ev_start.isoformat(),
                    "ended_at": event.get("ended_at"),
                    "overlap_days": (overlap_end - overlap_start).days + 1,
                    "url": event.get("url", ""),
                }
            )
    matches.sort(key=lambda item: (str(item.get("started_at") or ""), str(item.get("id") or "")), reverse=True)
    return matches


def validate_search_updates(data: Any) -> list[str]:
    """Return structural validation problems for `context/search-updates.json`."""
    issues: list[str] = []
    if not isinstance(data, dict):
        return [f"{STORE_PATH} must be a JSON object"]
    events = data.get("events", [])
    if not isinstance(events, list):
        return ["events must be a list"]
    seen: set[str] = set()
    for index, event in enumerate(events):
        if not isinstance(event, dict) or not str(event.get("id") or "").strip():
            issues.append(f"events[{index}] is missing an id")
            continue
        eid = str(event["id"])
        if eid in seen:
            issues.append(f"duplicate search update id: {eid}")
        seen.add(eid)
        if not str(event.get("title") or "").strip():
            issues.append(f"events[{index}] is missing a title")
        try:
            start = _parse_day(event.get("started_at"), "started_at")
            end = _parse_day(event.get("ended_at"), "ended_at")
            if start is None:
                issues.append(f"events[{index}] is missing started_at")
            elif end is not None and end < start:
                issues.append(f"events[{index}] ended_at is before started_at")
        except ValueError as exc:
            issues.append(f"events[{index}] {exc}")
    return issues
