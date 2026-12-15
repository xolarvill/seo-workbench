"""GEO base-question sheet store.

The sheet is a loose, project-scoped worksheet:
- sets group related base questions (each question belongs to one set),
- rows are neutral or branded base questions,
- columns are shared target AI engines,
- cells are manual anonymous-mode observations (what the engine answered).

Nothing in this module calls an AI engine. It only stores what an operator
pasted after asking the question in a clean, anonymous session. Unknown JSON
fields are preserved on round-trip so the model can grow without migrations.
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
from seo_workbench_tools.files import atomic_write_text


SCHEMA_VERSION = "geo-sheet-v2"
STORE_PATH = "strategy/geo-questions.json"
GROUNDING_PATH = "docs/reference/geo-question-sheet.md"

OBSERVATION_STATUSES = ("answered", "no_answer", "blocked")
SIGNAL_KEYS = ("mentioned", "recommended", "cited")
SET_FIELDS = ("name", "note")
QUESTION_FIELDS = ("text", "family", "branded", "note", "set_id")
ENGINE_FIELDS = ("label", "url", "anonymous_default", "note")
GROUNDING_FIELDS = ("brand", "site", "market", "audience", "aliases", "disambiguation", "notes")

DEFAULT_SET_ID = "set-base"
DEFAULT_SET_NAME = "Base questions"

MAX_TEXT = 2_000
MAX_ANSWER = 50_000
MAX_NOTE = 4_000
MAX_CITATIONS = 100
MAX_CITATION_LENGTH = 2_000
MAX_LIST_ITEMS = 100
MAX_ENGINES = 24
MAX_QUESTIONS = 500
MAX_SETS = 50

# Friendly starting columns; operators can rename, add, or remove any of them.
DEFAULT_ENGINES: tuple[dict[str, Any], ...] = (
    {"id": "chatgpt", "label": "ChatGPT", "url": "https://chatgpt.com/", "anonymous_default": True, "note": ""},
    {"id": "claude", "label": "Claude", "url": "https://claude.ai/", "anonymous_default": True, "note": ""},
    {"id": "gemini", "label": "Gemini", "url": "https://gemini.google.com/", "anonymous_default": True, "note": ""},
    {"id": "perplexity", "label": "Perplexity", "url": "https://www.perplexity.ai/", "anonymous_default": True, "note": ""},
    {"id": "google-ai-mode", "label": "Google AI Mode", "url": "https://www.google.com/", "anonymous_default": True, "note": ""},
    {"id": "copilot", "label": "Microsoft Copilot", "url": "https://copilot.microsoft.com/", "anonymous_default": True, "note": ""},
)

URL_PATTERN = re.compile(r"^https?://\S+$", re.IGNORECASE)
MutationResult = TypeVar("MutationResult")


def _now(now: datetime | None = None) -> str:
    return (now or datetime.now(timezone.utc)).astimezone(timezone.utc).isoformat()


def _new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def _revision(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def sheet_path(project_dir: Path) -> Path:
    return state.safe_project_path(project_dir, STORE_PATH)


def _manifest_defaults(project_dir: Path) -> dict[str, str]:
    try:
        project = state.load_state(project_dir).get("project", {})
    except (FileNotFoundError, ValueError, json.JSONDecodeError):
        project = {}
    if not isinstance(project, dict):
        project = {}
    return {
        "brand": str(project.get("name") or "").strip(),
        "site": str(project.get("url") or "").strip(),
    }


def _empty_sheet(project_dir: Path) -> dict[str, Any]:
    defaults = _manifest_defaults(project_dir)
    return {
        "schema_version": SCHEMA_VERSION,
        "grounding": {
            "brand": defaults["brand"],
            "site": defaults["site"],
            "market": "",
            "audience": "",
            "aliases": [],
            "disambiguation": [],
            "notes": "",
        },
        "engines": [deepcopy(engine) for engine in DEFAULT_ENGINES],
        "sets": [{"id": DEFAULT_SET_ID, "name": DEFAULT_SET_NAME, "note": ""}],
        "questions": [],
        "observations": [],
        "updated_at": "",
    }


def _normalize_grounding(raw: Any, project_dir: Path) -> dict[str, Any]:
    defaults = _manifest_defaults(project_dir)
    source = raw if isinstance(raw, dict) else {}
    grounding = deepcopy(source)
    grounding.setdefault("brand", defaults["brand"])
    grounding.setdefault("site", defaults["site"])
    grounding.setdefault("market", "")
    grounding.setdefault("audience", "")
    grounding.setdefault("aliases", [])
    grounding.setdefault("disambiguation", [])
    grounding.setdefault("notes", "")
    if not str(grounding.get("brand") or "").strip():
        grounding["brand"] = defaults["brand"]
    if not str(grounding.get("site") or "").strip():
        grounding["site"] = defaults["site"]
    for key in ("aliases", "disambiguation"):
        if not isinstance(grounding.get(key), list):
            grounding[key] = []
    return grounding


def _normalize_sheet(raw: Any, project_dir: Path) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError(f"{STORE_PATH} must be a JSON object")
    data = deepcopy(raw)
    data["schema_version"] = SCHEMA_VERSION
    data["grounding"] = _normalize_grounding(data.get("grounding"), project_dir)
    for key in ("engines", "sets", "questions", "observations"):
        if not isinstance(data.get(key), list):
            data[key] = []
    sets = [item for item in data["sets"] if isinstance(item, dict) and str(item.get("id") or "").strip()]
    if not sets:
        # Legacy v1 sheets (or a malformed/sets-less file) open in a default set.
        sets = [{"id": DEFAULT_SET_ID, "name": DEFAULT_SET_NAME, "note": ""}]
    for item in sets:
        item.setdefault("name", DEFAULT_SET_NAME)
        item.setdefault("note", "")
    data["sets"] = sets
    set_ids = {str(item["id"]) for item in sets}
    default_set_id = str(sets[0]["id"])
    for question in data["questions"]:
        if isinstance(question, dict):
            if str(question.get("set_id") or "") not in set_ids:
                question["set_id"] = default_set_id
    return data


def _default_set_id(data: dict[str, Any]) -> str:
    sets = [item for item in data.get("sets", []) if isinstance(item, dict) and item.get("id")]
    return str(sets[0]["id"]) if sets else DEFAULT_SET_ID


def _load(project_dir: Path) -> tuple[dict[str, Any], bytes]:
    path = sheet_path(project_dir)
    if not path.exists():
        return _empty_sheet(project_dir), b""
    raw_bytes = path.read_bytes()
    try:
        raw = json.loads(raw_bytes.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError(f"{STORE_PATH} is not valid JSON: {exc}") from exc
    return _normalize_sheet(raw, project_dir), raw_bytes


def _write(project_dir: Path, data: dict[str, Any]) -> bytes:
    path = sheet_path(project_dir)
    path.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    atomic_write_text(path, serialized)
    return serialized.encode("utf-8")


class RevisionConflictError(RuntimeError):
    def __init__(self, current_revision: str) -> None:
        self.current_revision = current_revision
        super().__init__(f"GEO sheet changed in another session (current revision: {current_revision})")


def _mutate(
    project_dir: Path,
    base_revision: str | None,
    mutation: Callable[[dict[str, Any]], MutationResult],
    *,
    now: datetime | None = None,
) -> MutationResult:
    with project_lock(project_dir):
        data, raw = _load(project_dir)
        if base_revision is not None and _revision(raw) != base_revision:
            raise RevisionConflictError(_revision(raw))
        result = mutation(data)
        data["schema_version"] = SCHEMA_VERSION
        timestamp = _now(now)
        data["updated_at"] = timestamp
        for engine in data["engines"]:
            if isinstance(engine, dict):
                engine.setdefault("created_at", timestamp)
                engine.setdefault("updated_at", timestamp)
        for question_set in data["sets"]:
            if isinstance(question_set, dict):
                question_set.setdefault("created_at", timestamp)
                question_set.setdefault("updated_at", timestamp)
        _write(project_dir, data)
        return result


def sheet_view(project_dir: Path) -> dict[str, Any]:
    data, raw = _load(project_dir)
    engines = [engine for engine in data["engines"] if isinstance(engine, dict)]
    sets = [item for item in data["sets"] if isinstance(item, dict)]
    questions = [question for question in data["questions"] if isinstance(question, dict)]
    observations = [item for item in data["observations"] if isinstance(item, dict)]
    cells = []
    observation_by_key = {
        (str(item.get("question_id", "")), str(item.get("engine_id", ""))): item
        for item in observations
    }
    counts = {"answered": 0, "no_answer": 0, "blocked": 0, "not_observed": 0}
    for question in questions:
        for engine in engines:
            key = (str(question.get("id", "")), str(engine.get("id", "")))
            observation = observation_by_key.get(key)
            if observation is None:
                status = "not_observed"
            else:
                status = str(observation.get("status") or "answered")
                if status not in OBSERVATION_STATUSES:
                    status = "answered"
            counts[status] = counts.get(status, 0) + 1
            cells.append(
                {
                    "question_id": key[0],
                    "engine_id": key[1],
                    "status": status,
                    "observation": observation,
                }
            )
    total_cells = len(cells)
    observed_cells = total_cells - counts["not_observed"]
    summary = {
        "sets": len(sets),
        "questions": len(questions),
        "engines": len(engines),
        "cells": total_cells,
        "observed_cells": observed_cells,
        "not_observed_cells": counts["not_observed"],
        "answered_cells": counts["answered"],
        "no_answer_cells": counts["no_answer"],
        "blocked_cells": counts["blocked"],
        "coverage": round(observed_cells / total_cells, 4) if total_cells else 0.0,
    }
    return {
        "ok": True,
        "schema_version": SCHEMA_VERSION,
        "collection_status": "ok",
        "store_path": STORE_PATH,
        "grounding_path": GROUNDING_PATH,
        "grounding": data["grounding"],
        "engines": engines,
        "sets": sets,
        "questions": questions,
        "observations": observations,
        "cells": cells,
        "summary": summary,
        "revision": _revision(raw),
    }


def _clean_text(value: Any, field: str, limit: int) -> str:
    if value is None:
        return ""
    if not isinstance(value, str):
        raise ValueError(f"{field} must be a string")
    cleaned = value.strip()
    if len(cleaned) > limit:
        raise ValueError(f"{field} must be at most {limit} characters")
    return cleaned


def _clean_list(value: Any, field: str, *, limit: int = MAX_LIST_ITEMS, item_limit: int = 500) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        items = value.splitlines()
    elif isinstance(value, list):
        items = []
        for entry in value:
            if not isinstance(entry, str):
                raise ValueError(f"{field} must contain only strings")
            items.extend(entry.splitlines())
    else:
        raise ValueError(f"{field} must be a list of strings")
    cleaned: list[str] = []
    for item in items:
        if not isinstance(item, str):
            raise ValueError(f"{field} must contain only strings")
        text = item.strip()
        if text and text not in cleaned:
            if len(text) > item_limit:
                raise ValueError(f"{field} entries must be at most {item_limit} characters")
            cleaned.append(text)
    if len(cleaned) > limit:
        raise ValueError(f"{field} can contain at most {limit} entries")
    return cleaned


def _clean_bool(value: Any, field: str) -> bool:
    if isinstance(value, bool):
        return value
    raise ValueError(f"{field} must be a boolean")


def _clean_url(value: Any, field: str = "url") -> str:
    text = _clean_text(value, field, 500)
    if text and not URL_PATTERN.fullmatch(text):
        raise ValueError(f"{field} must start with http:// or https://")
    return text


def _allowed_patch(patch: dict[str, Any], allowed: tuple[str, ...], entity: str) -> dict[str, Any]:
    unknown = sorted(set(patch) - set(allowed))
    if unknown:
        raise ValueError(f"patch must contain only editable {entity} fields: {', '.join(allowed)}")
    return patch


def update_grounding(
    project_dir: Path,
    patch: dict[str, Any],
    base_revision: str | None = None,
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    _allowed_patch(patch, GROUNDING_FIELDS, "grounding")
    cleaned: dict[str, Any] = {}
    for key, value in patch.items():
        if key in {"aliases", "disambiguation"}:
            cleaned[key] = _clean_list(value, key)
        elif key == "notes":
            cleaned[key] = _clean_text(value, key, MAX_NOTE)
        elif key == "site":
            cleaned[key] = _clean_url(value, key)
        else:
            cleaned[key] = _clean_text(value, key, 200)

    def apply(data: dict[str, Any]) -> None:
        data["grounding"].update(cleaned)

    _mutate(project_dir, base_revision, apply, now=now)
    return sheet_view(project_dir)


def add_question(
    project_dir: Path,
    text: str,
    *,
    family: str = "",
    branded: bool = False,
    note: str = "",
    set_id: str | None = None,
    base_revision: str | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    cleaned_text = _clean_text(text, "text", MAX_TEXT)
    if not cleaned_text:
        raise ValueError("question text is required")
    cleaned_family = _clean_text(family, "family", 80)
    cleaned_note = _clean_text(note, "note", MAX_NOTE)
    if not isinstance(branded, bool):
        raise ValueError("branded must be a boolean")
    requested_set_id = _clean_text(set_id, "set_id", 128) if set_id is not None else ""

    def apply(data: dict[str, Any]) -> None:
        if len(data["questions"]) >= MAX_QUESTIONS:
            raise ValueError(f"a sheet can contain at most {MAX_QUESTIONS} questions")
        target_set_id = requested_set_id or _default_set_id(data)
        if not any(str(item.get("id")) == target_set_id for item in data["sets"]):
            raise ValueError(f"set not found: {target_set_id}")
        timestamp = _now(now)
        data["questions"].append(
            {
                "id": _new_id("q"),
                "text": cleaned_text,
                "family": cleaned_family,
                "branded": branded,
                "note": cleaned_note,
                "set_id": target_set_id,
                "created_at": timestamp,
                "updated_at": timestamp,
            }
        )

    _mutate(project_dir, base_revision, apply, now=now)
    return sheet_view(project_dir)


def update_question(
    project_dir: Path,
    question_id: str,
    patch: dict[str, Any],
    base_revision: str | None = None,
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    _allowed_patch(patch, QUESTION_FIELDS, "question")
    if not patch:
        raise ValueError("patch must contain at least one field")
    cleaned: dict[str, Any] = {}
    for key, value in patch.items():
        if key == "branded":
            cleaned[key] = _clean_bool(value, key)
        elif key == "text":
            text = _clean_text(value, key, MAX_TEXT)
            if not text:
                raise ValueError("question text is required")
            cleaned[key] = text
        elif key == "family":
            cleaned[key] = _clean_text(value, key, 80)
        elif key == "set_id":
            target_set_id = _clean_text(value, key, 128)
            if not target_set_id:
                raise ValueError("set_id cannot be empty")
            cleaned[key] = target_set_id
        else:
            cleaned[key] = _clean_text(value, key, MAX_NOTE)

    def apply(data: dict[str, Any]) -> None:
        question = next((item for item in data["questions"] if item.get("id") == question_id), None)
        if question is None:
            raise ValueError(f"question not found: {question_id}")
        if "set_id" in cleaned and not any(str(item.get("id")) == cleaned["set_id"] for item in data["sets"]):
            raise ValueError(f"set not found: {cleaned['set_id']}")
        question.update(cleaned)
        question["updated_at"] = _now(now)

    _mutate(project_dir, base_revision, apply, now=now)
    return sheet_view(project_dir)


def add_set(
    project_dir: Path,
    name: str,
    *,
    note: str = "",
    base_revision: str | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    cleaned_name = _clean_text(name, "name", 80)
    if not cleaned_name:
        raise ValueError("set name is required")
    cleaned_note = _clean_text(note, "note", MAX_NOTE)

    def apply(data: dict[str, Any]) -> None:
        if len(data["sets"]) >= MAX_SETS:
            raise ValueError(f"a sheet can contain at most {MAX_SETS} sets")
        names = {str(item.get("name", "")).strip().lower() for item in data["sets"]}
        if cleaned_name.lower() in names:
            raise ValueError(f"set already exists: {cleaned_name}")
        existing_ids = {str(item.get("id", "")) for item in data["sets"]}
        set_id = _new_id("set")
        while set_id in existing_ids:  # pragma: no cover - uuid collision guard
            set_id = _new_id("set")
        timestamp = _now(now)
        data["sets"].append(
            {
                "id": set_id,
                "name": cleaned_name,
                "note": cleaned_note,
                "created_at": timestamp,
                "updated_at": timestamp,
            }
        )

    _mutate(project_dir, base_revision, apply, now=now)
    return sheet_view(project_dir)


def update_set(
    project_dir: Path,
    set_id: str,
    patch: dict[str, Any],
    base_revision: str | None = None,
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    _allowed_patch(patch, SET_FIELDS, "set")
    if not patch:
        raise ValueError("patch must contain at least one field")
    cleaned: dict[str, Any] = {}
    for key, value in patch.items():
        if key == "name":
            name = _clean_text(value, key, 80)
            if not name:
                raise ValueError("set name is required")
            cleaned[key] = name
        else:
            cleaned[key] = _clean_text(value, key, MAX_NOTE)

    def apply(data: dict[str, Any]) -> None:
        question_set = next((item for item in data["sets"] if item.get("id") == set_id), None)
        if question_set is None:
            raise ValueError(f"set not found: {set_id}")
        if "name" in cleaned:
            names = {
                str(item.get("name", "")).strip().lower()
                for item in data["sets"]
                if item.get("id") != set_id
            }
            if cleaned["name"].lower() in names:
                raise ValueError(f"set already exists: {cleaned['name']}")
        question_set.update(cleaned)
        question_set["updated_at"] = _now(now)

    _mutate(project_dir, base_revision, apply, now=now)
    return sheet_view(project_dir)


def reorder_sets(
    project_dir: Path,
    set_ids: list[str],
    base_revision: str | None = None,
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    if not isinstance(set_ids, list) or any(not isinstance(item, str) for item in set_ids):
        raise ValueError("set_ids must be a list of strings")

    def apply(data: dict[str, Any]) -> None:
        current_ids = [str(item.get("id", "")) for item in data["sets"]]
        if sorted(set_ids) != sorted(current_ids) or len(set(set_ids)) != len(set_ids):
            raise ValueError("set_ids must list every current set exactly once")
        order = {set_id: index for index, set_id in enumerate(set_ids)}
        data["sets"].sort(key=lambda item: order[str(item.get("id", ""))])

    _mutate(project_dir, base_revision, apply, now=now)
    return sheet_view(project_dir)


def delete_set(
    project_dir: Path,
    set_id: str,
    base_revision: str | None = None,
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    def apply(data: dict[str, Any]) -> None:
        index = next((i for i, item in enumerate(data["sets"]) if item.get("id") == set_id), None)
        if index is None:
            raise ValueError(f"set not found: {set_id}")
        if len(data["sets"]) <= 1:
            raise ValueError("a sheet must keep at least one set")
        default_set_id = _default_set_id(data)
        data["sets"].pop(index)
        removed_question_ids = {
            str(item.get("id"))
            for item in data["questions"]
            if str(item.get("set_id") or default_set_id) == set_id
        }
        data["questions"] = [item for item in data["questions"] if str(item.get("id")) not in removed_question_ids]
        data["observations"] = [
            item for item in data["observations"] if str(item.get("question_id")) not in removed_question_ids
        ]

    _mutate(project_dir, base_revision, apply, now=now)
    return sheet_view(project_dir)


def delete_question(
    project_dir: Path,
    question_id: str,
    base_revision: str | None = None,
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    def apply(data: dict[str, Any]) -> None:
        index = next((i for i, item in enumerate(data["questions"]) if item.get("id") == question_id), None)
        if index is None:
            raise ValueError(f"question not found: {question_id}")
        data["questions"].pop(index)
        data["observations"] = [
            item for item in data["observations"] if item.get("question_id") != question_id
        ]

    _mutate(project_dir, base_revision, apply, now=now)
    return sheet_view(project_dir)


def reorder_questions(
    project_dir: Path,
    question_ids: list[str],
    base_revision: str | None = None,
    *,
    set_id: str | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    if not isinstance(question_ids, list) or any(not isinstance(item, str) for item in question_ids):
        raise ValueError("question_ids must be a list of strings")

    def apply(data: dict[str, Any]) -> None:
        default_set_id = _default_set_id(data)
        if set_id is not None:
            scoped_set_id = set_id
        else:
            first = next((item for item in data["questions"] if item.get("id") == question_ids[0]), None) if question_ids else None
            scoped_set_id = str(first.get("set_id") or default_set_id) if first is not None else default_set_id
        if not any(str(item.get("id")) == scoped_set_id for item in data["sets"]):
            raise ValueError(f"set not found: {scoped_set_id}")
        scoped_indices = [
            index
            for index, item in enumerate(data["questions"])
            if str(item.get("set_id") or default_set_id) == scoped_set_id
        ]
        current_ids = [str(data["questions"][index].get("id", "")) for index in scoped_indices]
        if sorted(question_ids) != sorted(current_ids) or len(set(question_ids)) != len(question_ids):
            raise ValueError("question_ids must list every current question in the set exactly once")
        order = {question_id: order_index for order_index, question_id in enumerate(question_ids)}
        ordered_items = sorted(
            (data["questions"][index] for index in scoped_indices),
            key=lambda item: order[str(item.get("id", ""))],
        )
        for index, item in zip(scoped_indices, ordered_items):
            data["questions"][index] = item

    _mutate(project_dir, base_revision, apply, now=now)
    return sheet_view(project_dir)


def add_engine(
    project_dir: Path,
    label: str,
    *,
    url: str = "",
    anonymous_default: bool = True,
    note: str = "",
    base_revision: str | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    cleaned_label = _clean_text(label, "label", 80)
    if not cleaned_label:
        raise ValueError("engine label is required")
    cleaned_url = _clean_url(url)
    cleaned_note = _clean_text(note, "note", MAX_NOTE)
    if not isinstance(anonymous_default, bool):
        raise ValueError("anonymous_default must be a boolean")

    def apply(data: dict[str, Any]) -> None:
        if len(data["engines"]) >= MAX_ENGINES:
            raise ValueError(f"a sheet can contain at most {MAX_ENGINES} engines")
        existing_ids = {str(item.get("id", "")) for item in data["engines"]}
        labels = {str(item.get("label", "")).strip().lower() for item in data["engines"]}
        if cleaned_label.lower() in labels:
            raise ValueError(f"engine already exists: {cleaned_label}")
        engine_id = _new_id("e")
        while engine_id in existing_ids:  # pragma: no cover - uuid collision guard
            engine_id = _new_id("e")
        timestamp = _now(now)
        data["engines"].append(
            {
                "id": engine_id,
                "label": cleaned_label,
                "url": cleaned_url,
                "anonymous_default": anonymous_default,
                "note": cleaned_note,
                "created_at": timestamp,
                "updated_at": timestamp,
            }
        )

    _mutate(project_dir, base_revision, apply, now=now)
    return sheet_view(project_dir)


def update_engine(
    project_dir: Path,
    engine_id: str,
    patch: dict[str, Any],
    base_revision: str | None = None,
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    _allowed_patch(patch, ENGINE_FIELDS, "engine")
    if not patch:
        raise ValueError("patch must contain at least one field")
    cleaned: dict[str, Any] = {}
    for key, value in patch.items():
        if key == "anonymous_default":
            cleaned[key] = _clean_bool(value, key)
        elif key == "label":
            label = _clean_text(value, key, 80)
            if not label:
                raise ValueError("engine label is required")
            cleaned[key] = label
        elif key == "url":
            cleaned[key] = _clean_url(value)
        else:
            cleaned[key] = _clean_text(value, key, MAX_NOTE)

    def apply(data: dict[str, Any]) -> None:
        engine = next((item for item in data["engines"] if item.get("id") == engine_id), None)
        if engine is None:
            raise ValueError(f"engine not found: {engine_id}")
        if "label" in cleaned:
            labels = {
                str(item.get("label", "")).strip().lower()
                for item in data["engines"]
                if item.get("id") != engine_id
            }
            if cleaned["label"].lower() in labels:
                raise ValueError(f"engine already exists: {cleaned['label']}")
        engine.update(cleaned)
        engine["updated_at"] = _now(now)

    _mutate(project_dir, base_revision, apply, now=now)
    return sheet_view(project_dir)


def delete_engine(
    project_dir: Path,
    engine_id: str,
    base_revision: str | None = None,
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    def apply(data: dict[str, Any]) -> None:
        index = next((i for i, item in enumerate(data["engines"]) if item.get("id") == engine_id), None)
        if index is None:
            raise ValueError(f"engine not found: {engine_id}")
        data["engines"].pop(index)
        data["observations"] = [
            item for item in data["observations"] if item.get("engine_id") != engine_id
        ]

    _mutate(project_dir, base_revision, apply, now=now)
    return sheet_view(project_dir)


def _clean_signals(raw: Any) -> dict[str, bool | None]:
    source = raw if isinstance(raw, dict) else {}
    unknown = sorted(set(source) - set(SIGNAL_KEYS))
    if unknown:
        raise ValueError(f"signals must contain only: {', '.join(SIGNAL_KEYS)}")
    signals: dict[str, bool | None] = {}
    for key in SIGNAL_KEYS:
        value = source.get(key)
        if value is None:
            signals[key] = None
        elif isinstance(value, bool):
            signals[key] = value
        else:
            raise ValueError(f"signal {key} must be true, false, or null")
    return signals


def _clean_capture(raw: Any, *, default_anonymous: bool = True) -> dict[str, Any]:
    source = raw if isinstance(raw, dict) else {}
    allowed = {"anonymous", "logged_out", "note", "session"}
    unknown = sorted(set(source) - allowed)
    if unknown:
        raise ValueError(f"capture must contain only: {', '.join(sorted(allowed))}")
    anonymous = source.get("anonymous", default_anonymous)
    if "logged_out" in source:
        logged_out = source["logged_out"]
    elif "anonymous" in source:
        logged_out = anonymous
    else:
        logged_out = default_anonymous
    if not isinstance(anonymous, bool):
        raise ValueError("capture.anonymous must be a boolean")
    if not isinstance(logged_out, bool):
        raise ValueError("capture.logged_out must be a boolean")
    return {
        "anonymous": anonymous,
        "logged_out": logged_out,
        "session": _clean_text(source.get("session"), "capture.session", 200),
        "note": _clean_text(source.get("note"), "capture.note", 1_000),
    }


def save_observation(
    project_dir: Path,
    question_id: str,
    engine_id: str,
    payload: dict[str, Any],
    base_revision: str | None = None,
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Create or replace the manual capture for one question x engine cell."""
    if not isinstance(payload, dict):
        raise ValueError("observation payload must be an object")
    allowed = {"status", "answer", "citations", "signals", "capture", "captured_at", "note"}
    unknown = sorted(set(payload) - allowed)
    if unknown:
        raise ValueError(f"observation payload must contain only: {', '.join(sorted(allowed))}")

    answer = _clean_text(payload.get("answer"), "answer", MAX_ANSWER)
    status = payload.get("status")
    if status is None or status == "":
        status = "answered" if answer else "no_answer"
    if not isinstance(status, str) or status not in OBSERVATION_STATUSES:
        raise ValueError(f"status must be one of: {', '.join(OBSERVATION_STATUSES)}")
    citations = _clean_list(
        payload.get("citations"),
        "citations",
        limit=MAX_CITATIONS,
        item_limit=MAX_CITATION_LENGTH,
    )
    signals = _clean_signals(payload.get("signals"))
    note = _clean_text(payload.get("note"), "note", MAX_NOTE)
    captured_at = _clean_text(payload.get("captured_at"), "captured_at", 64)
    if not captured_at:
        captured_at = _now(now)
    timestamp = _now(now)

    def apply(data: dict[str, Any]) -> None:
        question = next((item for item in data["questions"] if item.get("id") == question_id), None)
        if question is None:
            raise ValueError(f"question not found: {question_id}")
        engine = next((item for item in data["engines"] if item.get("id") == engine_id), None)
        if engine is None:
            raise ValueError(f"engine not found: {engine_id}")
        default_anonymous = bool(engine.get("anonymous_default", True))
        capture = _clean_capture(payload.get("capture"), default_anonymous=default_anonymous)
        existing = next(
            (
                item
                for item in data["observations"]
                if item.get("question_id") == question_id and item.get("engine_id") == engine_id
            ),
            None,
        )
        record = {
            "id": existing.get("id") if existing else _new_id("o"),
            "question_id": question_id,
            "engine_id": engine_id,
            "status": status,
            "answer": answer,
            "citations": citations,
            "signals": signals,
            "capture": capture,
            "captured_at": captured_at,
            "note": note,
            "created_at": existing.get("created_at") if existing else timestamp,
            "updated_at": timestamp,
        }
        if existing is not None:
            record = {**existing, **record}
            index = data["observations"].index(existing)
            data["observations"][index] = record
        else:
            data["observations"].append(record)

    _mutate(project_dir, base_revision, apply, now=now)
    return sheet_view(project_dir)


def delete_observation(
    project_dir: Path,
    question_id: str,
    engine_id: str,
    base_revision: str | None = None,
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    def apply(data: dict[str, Any]) -> None:
        before = len(data["observations"])
        data["observations"] = [
            item
            for item in data["observations"]
            if not (item.get("question_id") == question_id and item.get("engine_id") == engine_id)
        ]
        if len(data["observations"]) == before:
            raise ValueError(f"observation not found: {question_id} / {engine_id}")

    _mutate(project_dir, base_revision, apply, now=now)
    return sheet_view(project_dir)


def validate_geo_sheet(data: Any) -> list[str]:
    """Return structural/reference problems for a stored sheet (empty when valid)."""
    issues: list[str] = []
    if not isinstance(data, dict):
        return ["geo-questions.json must be a JSON object"]
    engines = data.get("engines", [])
    raw_sets = data.get("sets")
    questions = data.get("questions", [])
    observations = data.get("observations", [])
    if not isinstance(engines, list):
        issues.append("engines must be a list")
        engines = []
    # Legacy v1 files have no sets key; skip set checks for them.
    has_sets = raw_sets is not None
    if not has_sets:
        raw_sets = []
    if not isinstance(raw_sets, list):
        issues.append("sets must be a list")
        raw_sets = []
    elif has_sets and not raw_sets:
        issues.append("sets must contain at least one set")
    if not isinstance(questions, list):
        issues.append("questions must be a list")
        questions = []
    if not isinstance(observations, list):
        issues.append("observations must be a list")
        observations = []
    set_ids: set[str] = set()
    set_names: set[str] = set()
    for index, question_set in enumerate(raw_sets):
        if not isinstance(question_set, dict) or not str(question_set.get("id") or "").strip():
            issues.append(f"sets[{index}] is missing an id")
            continue
        set_name = str(question_set.get("name") or "").strip()
        if not set_name:
            issues.append(f"sets[{index}] is missing a name")
        elif set_name.lower() in set_names:
            issues.append(f"duplicate set name: {set_name}")
        set_names.add(set_name.lower())
        set_id = str(question_set["id"])
        if set_id in set_ids:
            issues.append(f"duplicate set id: {set_id}")
        set_ids.add(set_id)
    engine_ids: set[str] = set()
    for index, engine in enumerate(engines):
        if not isinstance(engine, dict) or not str(engine.get("id") or "").strip():
            issues.append(f"engines[{index}] is missing an id")
            continue
        if not str(engine.get("label") or "").strip():
            issues.append(f"engines[{index}] is missing a label")
        engine_id = str(engine["id"])
        if engine_id in engine_ids:
            issues.append(f"duplicate engine id: {engine_id}")
        engine_ids.add(engine_id)
    question_ids: set[str] = set()
    for index, question in enumerate(questions):
        if not isinstance(question, dict) or not str(question.get("id") or "").strip():
            issues.append(f"questions[{index}] is missing an id")
            continue
        if not str(question.get("text") or "").strip():
            issues.append(f"questions[{index}] is missing text")
        if has_sets:
            question_set_id = str(question.get("set_id") or "")
            if not question_set_id:
                issues.append(f"questions[{index}] is missing set_id")
            elif question_set_id not in set_ids:
                issues.append(f"questions[{index}] references unknown set: {question_set_id}")
        question_id = str(question["id"])
        if question_id in question_ids:
            issues.append(f"duplicate question id: {question_id}")
        question_ids.add(question_id)
    seen_cells: set[tuple[str, str]] = set()
    for index, observation in enumerate(observations):
        if not isinstance(observation, dict):
            issues.append(f"observations[{index}] must be an object")
            continue
        question_id = str(observation.get("question_id") or "")
        engine_id = str(observation.get("engine_id") or "")
        if question_id not in question_ids:
            issues.append(f"observations[{index}] references unknown question: {question_id or '(missing)'}")
        if engine_id not in engine_ids:
            issues.append(f"observations[{index}] references unknown engine: {engine_id or '(missing)'}")
        if observation.get("status") not in OBSERVATION_STATUSES:
            issues.append(f"observations[{index}] has invalid status: {observation.get('status')!r}")
        key = (question_id, engine_id)
        if key in seen_cells:
            issues.append(f"duplicate observation for cell: {question_id} / {engine_id}")
        seen_cells.add(key)
    return issues
