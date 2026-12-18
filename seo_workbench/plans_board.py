"""Project-scoped strategy plans and task board store (`strategy/plans.json`).

Agents and skills write structured strategy plans and trackable action items
into this single persistent store so competing or complementary plans across
sessions can be compared, assigned, tracked over time, and linked to shipped
`seo-changes` ledger records.
"""

from __future__ import annotations

import hashlib
import json
import re
import uuid
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, TypeVar

from seo_workbench import state
from seo_workbench.locks import project_lock
from seo_workbench.seo_changes import list_changes
from seo_workbench_tools.files import atomic_write_text

SCHEMA_VERSION = "plans-board-v1"
STORE_PATH = "strategy/plans.json"

PLAN_STATUSES = ("proposed", "ongoing", "done", "cancelled", "superseded", "archived")
PLAN_STATUS_ALIASES = {"active": "ongoing", "revoked": "cancelled", "canceled": "cancelled"}
ITEM_STATUSES = ("proposed", "accepted", "in_progress", "blocked", "done")
ITEM_PRIORITIES = ("critical", "high", "medium", "low")
DEFAULT_LEVERAGES = ("OWN", "CLAIM", "EARN", "CORRECT")

MAX_TITLE = 240
MAX_TEXT = 4_000
MAX_LIST = 100
MAX_LEVERAGE = 40
MAX_PLANS = 500
MAX_ITEMS = 2_500

MutationResult = TypeVar("MutationResult")
_SLUG_RE = re.compile(r"[^a-z0-9]+")


class RevisionConflictError(RuntimeError):
    def __init__(self, current_revision: str) -> None:
        self.current_revision = current_revision
        super().__init__(f"Plans board changed in another session (current revision: {current_revision})")


def _now(now: datetime | None = None) -> str:
    return (now or datetime.now(timezone.utc)).astimezone(timezone.utc).isoformat()


def _new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def _revision(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def board_path(project_dir: Path) -> Path:
    return state.safe_project_path(project_dir, STORE_PATH)


def slugify_goal(value: str) -> str:
    slug = _SLUG_RE.sub("-", value.strip().lower()).strip("-")
    return slug[:80] or "general"


def _empty_board() -> dict[str, Any]:
    return {
        "schema_version": SCHEMA_VERSION,
        "updated_at": "",
        "plans": [],
        "items": [],
    }


def _clean_text(value: Any, field: str, limit: int, *, required: bool = False) -> str:
    if value is None:
        cleaned = ""
    elif isinstance(value, str):
        cleaned = value.strip()
    else:
        raise ValueError(f"{field} must be a string")
    if required and not cleaned:
        raise ValueError(f"{field} is required")
    if len(cleaned) > limit:
        raise ValueError(f"{field} must be at most {limit} characters")
    return cleaned


def _clean_string_list(value: Any, field: str, *, limit: int = MAX_LIST, item_limit: int = MAX_TITLE) -> list[str]:
    if value is None:
        return []
    if not isinstance(value, list):
        raise ValueError(f"{field} must be a list")
    cleaned: list[str] = []
    seen: set[str] = set()
    for raw in value:
        if not isinstance(raw, str):
            raise ValueError(f"{field} items must be strings")
        text = raw.strip()
        if not text:
            continue
        if len(text) > item_limit:
            raise ValueError(f"{field} entry exceeds {item_limit} characters")
        key = text.casefold()
        if key not in seen:
            seen.add(key)
            cleaned.append(text)
    if len(cleaned) > limit:
        raise ValueError(f"{field} cannot contain more than {limit} entries")
    return cleaned


def _clean_leverage(value: Any) -> str:
    text = _clean_text(value, "leverage", MAX_LEVERAGE)
    if not text:
        return "OWN"
    upper = text.upper()
    if upper in DEFAULT_LEVERAGES:
        return upper
    return text


def _clean_choice(value: Any, field: str, choices: tuple[str, ...], default: str) -> str:
    if value is None or str(value).strip() == "":
        return default
    cleaned = str(value).strip().lower()
    if cleaned not in choices:
        raise ValueError(f"{field} must be one of: {', '.join(choices)}")
    return cleaned


def _clean_plan_status(value: Any, default: str = "proposed") -> str:
    if value is None or str(value).strip() == "":
        return default
    raw = str(value).strip().lower()
    cleaned = PLAN_STATUS_ALIASES.get(raw, raw)
    if cleaned not in PLAN_STATUSES:
        raise ValueError(f"status must be one of: {', '.join(PLAN_STATUSES)}")
    return cleaned


def _clean_created_at(value: Any, fallback: str) -> str:
    if value is None or str(value).strip() == "":
        return fallback
    text = str(value).strip()
    if len(text) == 10:
        from datetime import date as _date

        try:
            day = _date.fromisoformat(text)
            return datetime(day.year, day.month, day.day, 12, 0, tzinfo=timezone.utc).isoformat()
        except ValueError as exc:
            raise ValueError("created_at must be YYYY-MM-DD or ISO-8601 timestamp") from exc
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValueError("created_at must be YYYY-MM-DD or ISO-8601 timestamp") from exc
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc).isoformat()


def _normalize_board(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError(f"{STORE_PATH} must be a JSON object")
    data = deepcopy(raw)
    data["schema_version"] = SCHEMA_VERSION
    data.setdefault("updated_at", "")
    for key in ("plans", "items"):
        if not isinstance(data.get(key), list):
            data[key] = []
    for plan in data["plans"]:
        if isinstance(plan, dict):
            raw_status = str(plan.get("status") or "proposed").strip().lower()
            if raw_status in PLAN_STATUS_ALIASES:
                plan["status"] = PLAN_STATUS_ALIASES[raw_status]
            if not isinstance(plan.get("history"), list):
                plan["history"] = []
    return data


def _load(project_dir: Path) -> tuple[dict[str, Any], bytes]:
    path = board_path(project_dir)
    if not path.exists():
        return _empty_board(), b""
    if path.is_symlink():
        raise ValueError(f"{STORE_PATH} cannot be a symlink")
    raw_bytes = path.read_bytes()
    try:
        raw = json.loads(raw_bytes.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError(f"{STORE_PATH} is not valid JSON: {exc}") from exc
    return _normalize_board(raw), raw_bytes


def _write(project_dir: Path, data: dict[str, Any]) -> bytes:
    path = board_path(project_dir)
    path.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    atomic_write_text(path, serialized)
    return path.read_bytes()


def _mutate(
    project_dir: Path,
    base_revision: str | None,
    mutation: Callable[[dict[str, Any], str], MutationResult],
    *,
    now: datetime | None = None,
) -> tuple[MutationResult, str]:
    with project_lock(project_dir):
        data, raw = _load(project_dir)
        if base_revision is not None and _revision(raw) != base_revision:
            raise RevisionConflictError(_revision(raw))
        timestamp = _now(now)
        result = mutation(data, timestamp)
        data["schema_version"] = SCHEMA_VERSION
        data["updated_at"] = timestamp
        written = _write(project_dir, data)
        return result, _revision(written)


def _build_item(
    plan_id: str,
    raw: dict[str, Any],
    timestamp: str,
    *,
    default_actor: str = "",
) -> dict[str, Any]:
    title = _clean_text(raw.get("title"), "title", MAX_TITLE, required=True)
    description = _clean_text(raw.get("description"), "description", MAX_TEXT)
    leverage = _clean_leverage(raw.get("leverage"))
    status = _clean_choice(raw.get("status"), "status", ITEM_STATUSES, "proposed")
    priority = _clean_choice(raw.get("priority"), "priority", ITEM_PRIORITIES, "medium")
    owner = _clean_text(raw.get("owner"), "owner", MAX_TITLE)
    urls = _clean_string_list(raw.get("urls"), "urls", item_limit=1_000)
    keywords = _clean_string_list(raw.get("keywords"), "keywords", item_limit=MAX_TITLE)
    change_ids = _clean_string_list(raw.get("change_ids"), "change_ids", item_limit=120)
    evidence_refs = _clean_string_list(raw.get("evidence_refs"), "evidence_refs", item_limit=1_000)
    actor = _clean_text(raw.get("actor"), "actor", MAX_TITLE) or default_actor
    item_id = _clean_text(raw.get("id"), "id", 80) or _new_id("tsk")
    return {
        "id": item_id,
        "plan_id": plan_id,
        "title": title,
        "description": description,
        "leverage": leverage,
        "status": status,
        "priority": priority,
        "owner": owner,
        "urls": urls,
        "keywords": keywords,
        "change_ids": change_ids,
        "evidence_refs": evidence_refs,
        "created_at": timestamp,
        "updated_at": timestamp,
        "history": [
            {
                "at": timestamp,
                "from_status": None,
                "to_status": status,
                "actor": actor,
                "note": _clean_text(raw.get("note"), "note", MAX_TEXT) or "Created task",
            }
        ],
    }


def validate_plans_board(data: Any) -> list[str]:
    """Return structural/reference errors for a stored plans board (empty when valid)."""
    issues: list[str] = []
    if not isinstance(data, dict):
        return [f"{STORE_PATH} must be a JSON object"]
    plans = data.get("plans", [])
    items = data.get("items", [])
    if not isinstance(plans, list):
        issues.append("plans must be a list")
        plans = []
    if not isinstance(items, list):
        issues.append("items must be a list")
        items = []

    plan_ids: set[str] = set()
    for index, plan in enumerate(plans):
        if not isinstance(plan, dict) or not str(plan.get("id") or "").strip():
            issues.append(f"plans[{index}] is missing an id")
            continue
        pid = str(plan["id"])
        if pid in plan_ids:
            issues.append(f"duplicate plan id: {pid}")
        plan_ids.add(pid)
        if not str(plan.get("title") or "").strip():
            issues.append(f"plans[{index}] is missing a title")
        if not str(plan.get("goal") or "").strip():
            issues.append(f"plans[{index}] is missing a goal")
        status = _clean_plan_status(plan.get("status") or "proposed")
        if status not in PLAN_STATUSES:
            issues.append(f"plans[{index}] has invalid status: {status}")

    item_ids: set[str] = set()
    for index, item in enumerate(items):
        if not isinstance(item, dict) or not str(item.get("id") or "").strip():
            issues.append(f"items[{index}] is missing an id")
            continue
        iid = str(item["id"])
        if iid in item_ids:
            issues.append(f"duplicate item id: {iid}")
        item_ids.add(iid)
        if not str(item.get("title") or "").strip():
            issues.append(f"items[{index}] is missing a title")
        pid = str(item.get("plan_id") or "")
        if pid not in plan_ids:
            issues.append(f"items[{index}] references unknown plan_id: {pid}")
        status = str(item.get("status") or "proposed")
        if status not in ITEM_STATUSES:
            issues.append(f"items[{index}] has invalid status: {status}")
        priority = str(item.get("priority") or "medium")
        if priority not in ITEM_PRIORITIES:
            issues.append(f"items[{index}] has invalid priority: {priority}")
    return issues


def board_view(project_dir: Path) -> dict[str, Any]:
    data, raw = _load(project_dir)
    plans = [deepcopy(plan) for plan in data["plans"] if isinstance(plan, dict)]
    items = [deepcopy(item) for item in data["items"] if isinstance(item, dict)]

    plan_by_id = {str(plan.get("id", "")): plan for plan in plans}
    counts_by_plan: dict[str, dict[str, int]] = {}
    status_counts = {status: 0 for status in ITEM_STATUSES}
    leverage_counts: dict[str, int] = {}

    for item in items:
        pid = str(item.get("plan_id", ""))
        status = str(item.get("status") or "proposed")
        leverage = str(item.get("leverage") or "OWN")
        status_counts[status] = status_counts.get(status, 0) + 1
        leverage_counts[leverage] = leverage_counts.get(leverage, 0) + 1
        bucket = counts_by_plan.setdefault(pid, {s: 0 for s in ITEM_STATUSES})
        bucket[status] = bucket.get(status, 0) + 1
        bucket["total"] = bucket.get("total", 0) + 1
        parent = plan_by_id.get(pid)
        if parent is not None:
            item.setdefault("plan_title", parent.get("title", ""))
            item.setdefault("source_agent", parent.get("source_agent", ""))
            item.setdefault("skill", parent.get("skill", ""))

    for plan in plans:
        pid = str(plan.get("id", ""))
        plan["item_counts"] = counts_by_plan.get(pid, {**{s: 0 for s in ITEM_STATUSES}, "total": 0})

    linked_changes: dict[str, dict[str, Any]] = {}
    try:
        for change in list_changes(project_dir).get("changes", []):
            cid = str(change.get("id", ""))
            if cid:
                linked_changes[cid] = {
                    "id": cid,
                    "status": change.get("status", ""),
                    "changed_at": change.get("changed_at", ""),
                    "hypothesis": change.get("hypothesis", ""),
                    "change_type": change.get("change_type", ""),
                }
    except (OSError, ValueError):
        linked_changes = {}

    plans.sort(key=lambda p: (str(p.get("updated_at") or ""), str(p.get("id") or "")), reverse=True)
    plan_status_counts = {s: 0 for s in PLAN_STATUSES}
    for p in plans:
        st = str(p.get("status") or "proposed")
        plan_status_counts[st] = plan_status_counts.get(st, 0) + 1
    ongoing_count = plan_status_counts.get("ongoing", 0)
    return {
        "ok": True,
        "schema_version": SCHEMA_VERSION,
        "collection_status": "ok",
        "store_path": STORE_PATH,
        "revision": _revision(raw),
        "updated_at": data.get("updated_at", ""),
        "plans": plans,
        "items": items,
        "linked_changes": linked_changes,
        "summary": {
            "plans": len(plans),
            "active_plans": ongoing_count,
            "ongoing_plans": ongoing_count,
            "done_plans": plan_status_counts.get("done", 0),
            "cancelled_plans": plan_status_counts.get("cancelled", 0),
            "by_plan_status": plan_status_counts,
            "items": len(items),
            "by_status": status_counts,
            "by_leverage": leverage_counts,
        },
    }


def add_plan(
    project_dir: Path,
    *,
    title: str,
    goal: str,
    source_agent: str = "",
    skill: str = "",
    status: str = "proposed",
    summary: str = "",
    goal_key: str = "",
    evidence_refs: list[str] | None = None,
    notes: str = "",
    created_at: str | None = None,
    items: list[dict[str, Any]] | None = None,
    base_revision: str | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    clean_title = _clean_text(title, "title", MAX_TITLE, required=True)
    clean_goal = _clean_text(goal, "goal", MAX_TITLE, required=True)
    clean_source = _clean_text(source_agent, "source_agent", MAX_TITLE)
    clean_skill = _clean_text(skill, "skill", MAX_TITLE)
    clean_status = _clean_plan_status(status, "proposed")
    clean_summary = _clean_text(summary, "summary", MAX_TEXT)
    clean_goal_key = slugify_goal(_clean_text(goal_key, "goal_key", 120) or clean_goal)
    clean_evidence = _clean_string_list(evidence_refs, "evidence_refs", item_limit=1_000)
    clean_notes = _clean_text(notes, "notes", MAX_TEXT)

    def mutate(data: dict[str, Any], timestamp: str) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        if len(data["plans"]) >= MAX_PLANS:
            raise ValueError(f"cannot exceed {MAX_PLANS} plans")
        plan_created_at = _clean_created_at(created_at, timestamp)
        actor = clean_source or clean_skill
        plan = {
            "id": _new_id("pln"),
            "title": clean_title,
            "goal": clean_goal,
            "goal_key": clean_goal_key,
            "source_agent": clean_source,
            "skill": clean_skill,
            "status": clean_status,
            "summary": clean_summary,
            "evidence_refs": clean_evidence,
            "notes": clean_notes,
            "created_at": plan_created_at,
            "updated_at": timestamp,
            "history": [
                {
                    "at": plan_created_at,
                    "from_status": None,
                    "to_status": clean_status,
                    "actor": actor,
                    "note": "Created plan",
                }
            ],
        }
        created_items: list[dict[str, Any]] = []
        if items is not None:
            if not isinstance(items, list):
                raise ValueError("items must be a list")
            if len(data["items"]) + len(items) > MAX_ITEMS:
                raise ValueError(f"cannot exceed {MAX_ITEMS} items")
            for raw_item in items:
                if not isinstance(raw_item, dict):
                    raise ValueError("each item must be an object")
                created_items.append(
                    _build_item(plan["id"], raw_item, plan_created_at, default_actor=actor)
                )
        data["plans"].append(plan)
        data["items"].extend(created_items)
        return plan, created_items

    (plan, created_items), revision = _mutate(project_dir, base_revision, mutate, now=now)
    return {"ok": True, "plan": plan, "items": created_items, "revision": revision}


def update_plan(
    project_dir: Path,
    plan_id: str,
    patch: dict[str, Any],
    *,
    supersede_siblings: bool = False,
    actor: str = "",
    status_note: str = "",
    base_revision: str | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    clean_actor = _clean_text(actor, "actor", MAX_TITLE)
    clean_note = _clean_text(status_note, "status_note", MAX_TEXT)

    def mutate(data: dict[str, Any], timestamp: str) -> dict[str, Any]:
        plan = next((p for p in data["plans"] if isinstance(p, dict) and p.get("id") == plan_id), None)
        if plan is None:
            raise KeyError(f"plan not found: {plan_id}")
        previous_status = _clean_plan_status(plan.get("status") or "proposed")
        if "title" in patch and patch["title"] is not None:
            plan["title"] = _clean_text(patch["title"], "title", MAX_TITLE, required=True)
        if "goal" in patch and patch["goal"] is not None:
            plan["goal"] = _clean_text(patch["goal"], "goal", MAX_TITLE, required=True)
            if "goal_key" not in patch:
                plan["goal_key"] = slugify_goal(plan["goal"])
        if "goal_key" in patch and patch["goal_key"] is not None:
            plan["goal_key"] = slugify_goal(_clean_text(patch["goal_key"], "goal_key", 120) or str(plan.get("goal", "")))
        if "source_agent" in patch and patch["source_agent"] is not None:
            plan["source_agent"] = _clean_text(patch["source_agent"], "source_agent", MAX_TITLE)
        if "skill" in patch and patch["skill"] is not None:
            plan["skill"] = _clean_text(patch["skill"], "skill", MAX_TITLE)
        if "status" in patch and patch["status"] is not None:
            plan["status"] = _clean_plan_status(patch["status"], previous_status)
        if "summary" in patch and patch["summary"] is not None:
            plan["summary"] = _clean_text(patch["summary"], "summary", MAX_TEXT)
        if "notes" in patch and patch["notes"] is not None:
            plan["notes"] = _clean_text(patch["notes"], "notes", MAX_TEXT)
        if "evidence_refs" in patch and patch["evidence_refs"] is not None:
            plan["evidence_refs"] = _clean_string_list(patch["evidence_refs"], "evidence_refs", item_limit=1_000)

        new_status = _clean_plan_status(plan.get("status") or previous_status)
        if new_status != previous_status or clean_note:
            plan.setdefault("history", []).append(
                {
                    "at": timestamp,
                    "from_status": previous_status,
                    "to_status": new_status,
                    "actor": clean_actor,
                    "note": clean_note or f"Status changed from {previous_status} to {new_status}",
                }
            )
        plan["updated_at"] = timestamp

        if supersede_siblings and new_status == "ongoing":
            goal_key = str(plan.get("goal_key") or "")
            for sibling in data["plans"]:
                if (
                    isinstance(sibling, dict)
                    and sibling.get("id") != plan_id
                    and str(sibling.get("goal_key") or "") == goal_key
                    and sibling.get("status") in {"proposed", "ongoing"}
                ):
                    prev_sib = str(sibling.get("status") or "proposed")
                    sibling["status"] = "superseded"
                    sibling["updated_at"] = timestamp
                    sibling.setdefault("history", []).append(
                        {
                            "at": timestamp,
                            "from_status": prev_sib,
                            "to_status": "superseded",
                            "actor": clean_actor,
                            "note": f"Superseded by {plan_id}",
                        }
                    )
        return deepcopy(plan)

    plan, revision = _mutate(project_dir, base_revision, mutate, now=now)
    return {"ok": True, "plan": plan, "revision": revision}


def delete_plan(
    project_dir: Path,
    plan_id: str,
    *,
    delete_items: bool = True,
    base_revision: str | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    def mutate(data: dict[str, Any], _timestamp: str) -> dict[str, Any]:
        before = len(data["plans"])
        data["plans"] = [p for p in data["plans"] if not (isinstance(p, dict) and p.get("id") == plan_id)]
        if len(data["plans"]) == before:
            raise KeyError(f"plan not found: {plan_id}")
        removed_items = 0
        if delete_items:
            before_items = len(data["items"])
            data["items"] = [i for i in data["items"] if not (isinstance(i, dict) and i.get("plan_id") == plan_id)]
            removed_items = before_items - len(data["items"])
        return {"deleted_plan_id": plan_id, "deleted_items": removed_items}

    result, revision = _mutate(project_dir, base_revision, mutate, now=now)
    return {"ok": True, **result, "revision": revision}


def add_item(
    project_dir: Path,
    *,
    plan_id: str,
    title: str,
    description: str = "",
    leverage: str = "OWN",
    status: str = "proposed",
    priority: str = "medium",
    owner: str = "",
    urls: list[str] | None = None,
    keywords: list[str] | None = None,
    change_ids: list[str] | None = None,
    evidence_refs: list[str] | None = None,
    actor: str = "",
    note: str = "",
    base_revision: str | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    raw_item = {
        "title": title,
        "description": description,
        "leverage": leverage,
        "status": status,
        "priority": priority,
        "owner": owner,
        "urls": urls or [],
        "keywords": keywords or [],
        "change_ids": change_ids or [],
        "evidence_refs": evidence_refs or [],
        "actor": actor,
        "note": note,
    }

    def mutate(data: dict[str, Any], timestamp: str) -> dict[str, Any]:
        plan = next((p for p in data["plans"] if isinstance(p, dict) and p.get("id") == plan_id), None)
        if plan is None:
            raise KeyError(f"plan not found: {plan_id}")
        if len(data["items"]) >= MAX_ITEMS:
            raise ValueError(f"cannot exceed {MAX_ITEMS} items")
        item = _build_item(
            plan_id,
            raw_item,
            timestamp,
            default_actor=str(plan.get("source_agent") or plan.get("skill") or ""),
        )
        data["items"].append(item)
        plan["updated_at"] = timestamp
        return deepcopy(item)

    item, revision = _mutate(project_dir, base_revision, mutate, now=now)
    return {"ok": True, "item": item, "revision": revision}


def update_item(
    project_dir: Path,
    item_id: str,
    patch: dict[str, Any],
    *,
    actor: str = "",
    note: str = "",
    base_revision: str | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    clean_actor = _clean_text(actor, "actor", MAX_TITLE)
    clean_note = _clean_text(note, "note", MAX_TEXT)

    def mutate(data: dict[str, Any], timestamp: str) -> dict[str, Any]:
        item = next((i for i in data["items"] if isinstance(i, dict) and i.get("id") == item_id), None)
        if item is None:
            raise KeyError(f"item not found: {item_id}")

        previous_status = str(item.get("status") or "proposed")
        if "plan_id" in patch and patch["plan_id"] is not None:
            target_pid = _clean_text(patch["plan_id"], "plan_id", 80, required=True)
            if not any(isinstance(p, dict) and p.get("id") == target_pid for p in data["plans"]):
                raise KeyError(f"plan not found: {target_pid}")
            item["plan_id"] = target_pid
        if "title" in patch and patch["title"] is not None:
            item["title"] = _clean_text(patch["title"], "title", MAX_TITLE, required=True)
        if "description" in patch and patch["description"] is not None:
            item["description"] = _clean_text(patch["description"], "description", MAX_TEXT)
        if "leverage" in patch and patch["leverage"] is not None:
            item["leverage"] = _clean_leverage(patch["leverage"])
        if "status" in patch and patch["status"] is not None:
            item["status"] = _clean_choice(patch["status"], "status", ITEM_STATUSES, previous_status)
        if "priority" in patch and patch["priority"] is not None:
            item["priority"] = _clean_choice(patch["priority"], "priority", ITEM_PRIORITIES, "medium")
        if "owner" in patch and patch["owner"] is not None:
            item["owner"] = _clean_text(patch["owner"], "owner", MAX_TITLE)
        if "urls" in patch and patch["urls"] is not None:
            item["urls"] = _clean_string_list(patch["urls"], "urls", item_limit=1_000)
        if "add_urls" in patch and patch["add_urls"]:
            item["urls"] = _clean_string_list([*(item.get("urls") or []), *patch["add_urls"]], "urls", item_limit=1_000)
        if "keywords" in patch and patch["keywords"] is not None:
            item["keywords"] = _clean_string_list(patch["keywords"], "keywords", item_limit=MAX_TITLE)
        if "add_keywords" in patch and patch["add_keywords"]:
            item["keywords"] = _clean_string_list(
                [*(item.get("keywords") or []), *patch["add_keywords"]], "keywords", item_limit=MAX_TITLE
            )
        if "change_ids" in patch and patch["change_ids"] is not None:
            item["change_ids"] = _clean_string_list(patch["change_ids"], "change_ids", item_limit=120)
        if "add_change_ids" in patch and patch["add_change_ids"]:
            item["change_ids"] = _clean_string_list(
                [*(item.get("change_ids") or []), *patch["add_change_ids"]], "change_ids", item_limit=120
            )
        if "evidence_refs" in patch and patch["evidence_refs"] is not None:
            item["evidence_refs"] = _clean_string_list(patch["evidence_refs"], "evidence_refs", item_limit=1_000)

        new_status = str(item.get("status") or previous_status)
        if new_status != previous_status or clean_note:
            item.setdefault("history", []).append(
                {
                    "at": timestamp,
                    "from_status": previous_status,
                    "to_status": new_status,
                    "actor": clean_actor,
                    "note": clean_note or f"Status changed from {previous_status} to {new_status}",
                }
            )
        item["updated_at"] = timestamp
        return deepcopy(item)

    item, revision = _mutate(project_dir, base_revision, mutate, now=now)
    return {"ok": True, "item": item, "revision": revision}


def delete_item(
    project_dir: Path,
    item_id: str,
    *,
    base_revision: str | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    def mutate(data: dict[str, Any], _timestamp: str) -> dict[str, Any]:
        before = len(data["items"])
        data["items"] = [i for i in data["items"] if not (isinstance(i, dict) and i.get("id") == item_id)]
        if len(data["items"]) == before:
            raise KeyError(f"item not found: {item_id}")
        return {"deleted_item_id": item_id}

    result, revision = _mutate(project_dir, base_revision, mutate, now=now)
    return {"ok": True, **result, "revision": revision}


def list_plans(
    project_dir: Path,
    *,
    status: str = "",
    goal: str = "",
    source: str = "",
) -> dict[str, Any]:
    view = board_view(project_dir)
    plans = view["plans"]
    if status:
        clean = _clean_plan_status(status, status)
        plans = [p for p in plans if p.get("status") == clean]
    if goal.strip():
        needle = goal.strip().casefold()
        plans = [
            p
            for p in plans
            if needle in str(p.get("goal") or "").casefold() or needle in str(p.get("goal_key") or "").casefold()
        ]
    if source.strip():
        needle = source.strip().casefold()
        plans = [
            p
            for p in plans
            if needle in str(p.get("source_agent") or "").casefold()
            or needle in str(p.get("skill") or "").casefold()
        ]
    return {
        "ok": True,
        "schema_version": SCHEMA_VERSION,
        "revision": view["revision"],
        "count": len(plans),
        "plans": plans,
    }


def list_items(
    project_dir: Path,
    *,
    plan_id: str = "",
    status: str = "",
    leverage: str = "",
    source: str = "",
    priority: str = "",
    owner: str = "",
    url: str = "",
    keyword: str = "",
    query: str = "",
) -> dict[str, Any]:
    view = board_view(project_dir)
    items = view["items"]
    if plan_id:
        items = [i for i in items if i.get("plan_id") == plan_id]
    if status:
        clean = _clean_choice(status, "status", ITEM_STATUSES, status)
        items = [i for i in items if i.get("status") == clean]
    if leverage.strip():
        needle = leverage.strip().casefold()
        items = [i for i in items if str(i.get("leverage") or "").casefold() == needle]
    if source.strip():
        needle = source.strip().casefold()
        items = [
            i
            for i in items
            if needle in str(i.get("source_agent") or "").casefold()
            or needle in str(i.get("skill") or "").casefold()
        ]
    if priority:
        clean_pri = _clean_choice(priority, "priority", ITEM_PRIORITIES, priority)
        items = [i for i in items if i.get("priority") == clean_pri]
    if owner.strip():
        needle = owner.strip().casefold()
        items = [i for i in items if needle in str(i.get("owner") or "").casefold()]
    if url.strip():
        needle = url.strip().casefold()
        items = [i for i in items if any(needle in str(u).casefold() for u in i.get("urls") or [])]
    if keyword.strip():
        needle = keyword.strip().casefold()
        items = [i for i in items if any(needle in str(k).casefold() for k in i.get("keywords") or [])]
    if query.strip():
        needle = query.strip().casefold()
        items = [
            i
            for i in items
            if needle
            in " ".join(
                [
                    str(i.get("id") or ""),
                    str(i.get("title") or ""),
                    str(i.get("description") or ""),
                    str(i.get("plan_title") or ""),
                    str(i.get("source_agent") or ""),
                    str(i.get("owner") or ""),
                    *(str(u) for u in i.get("urls") or []),
                    *(str(k) for k in i.get("keywords") or []),
                ]
            ).casefold()
        ]
    priority_rank = {name: idx for idx, name in enumerate(ITEM_PRIORITIES)}
    items.sort(key=lambda i: (priority_rank.get(str(i.get("priority") or "medium"), 9), str(i.get("updated_at") or "")))
    return {
        "ok": True,
        "schema_version": SCHEMA_VERSION,
        "revision": view["revision"],
        "count": len(items),
        "items": items,
    }


def compare_plans(
    project_dir: Path,
    *,
    goal: str = "",
    plan_ids: list[str] | None = None,
) -> dict[str, Any]:
    view = board_view(project_dir)
    plans = view["plans"]
    if plan_ids:
        wanted = set(plan_ids)
        plans = [p for p in plans if p.get("id") in wanted]
    if goal.strip():
        needle = goal.strip().casefold()
        plans = [
            p
            for p in plans
            if needle in str(p.get("goal") or "").casefold() or needle in str(p.get("goal_key") or "").casefold()
        ]
    items_by_plan: dict[str, list[dict[str, Any]]] = {}
    for item in view["items"]:
        items_by_plan.setdefault(str(item.get("plan_id", "")), []).append(item)

    groups: dict[str, dict[str, Any]] = {}
    for plan in plans:
        key = str(plan.get("goal_key") or slugify_goal(str(plan.get("goal") or "")))
        group = groups.setdefault(
            key,
            {"goal_key": key, "goal": plan.get("goal", ""), "plans": []},
        )
        plan_items = items_by_plan.get(str(plan.get("id", "")), [])
        leverages: dict[str, int] = {}
        for item in plan_items:
            lev = str(item.get("leverage") or "OWN")
            leverages[lev] = leverages.get(lev, 0) + 1
        group["plans"].append(
            {
                **plan,
                "leverages": leverages,
                "items": plan_items,
            }
        )

    return {
        "ok": True,
        "schema_version": SCHEMA_VERSION,
        "revision": view["revision"],
        "groups": list(groups.values()),
    }
