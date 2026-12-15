from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import pytest

from seo_workbench import state
from seo_workbench.geo_sheet import (
    DEFAULT_ENGINES,
    DEFAULT_SET_ID,
    DEFAULT_SET_NAME,
    STORE_PATH,
    add_engine,
    add_question,
    add_set,
    delete_engine,
    delete_observation,
    delete_question,
    delete_set,
    reorder_questions,
    reorder_sets,
    save_observation,
    sheet_view,
    update_engine,
    update_grounding,
    update_question,
    update_set,
    validate_geo_sheet,
)


NOW = datetime(2026, 12, 14, 9, 0, tzinfo=timezone.utc)


def _project(tmp_path: Path) -> Path:
    project_dir = tmp_path / "project"
    state.init_state("general", "Neational", "https://neational.com", project_dir=project_dir)
    return project_dir


def test_empty_sheet_exposes_grounding_defaults_and_default_engines(tmp_path: Path) -> None:
    project_dir = _project(tmp_path)

    view = sheet_view(project_dir)
    assert view["collection_status"] == "ok"
    assert view["store_path"] == STORE_PATH
    assert view["grounding"]["brand"] == "Neational"
    assert view["grounding"]["site"] == "https://neational.com"
    assert [engine["id"] for engine in view["engines"]] == [engine["id"] for engine in DEFAULT_ENGINES]
    assert [item["id"] for item in view["sets"]] == [DEFAULT_SET_ID]
    assert [item["name"] for item in view["sets"]] == [DEFAULT_SET_NAME]
    assert view["questions"] == []
    assert view["summary"]["sets"] == 1
    assert view["summary"]["cells"] == 0
    assert not (project_dir / STORE_PATH).exists()

    updated = update_grounding(
        project_dir,
        {
            "market": "US English",
            "audience": "Pet owners",
            "aliases": "Neational\nNeational Pets",
            "disambiguation": ["national"],
            "notes": "Neutral discovery set.",
        },
        now=NOW,
    )
    assert updated["grounding"]["aliases"] == ["Neational", "Neational Pets"]
    assert updated["grounding"]["market"] == "US English"
    assert (project_dir / STORE_PATH).is_file()


def test_question_and_engine_editing_round_trips_and_keeps_unknown_fields(tmp_path: Path) -> None:
    project_dir = _project(tmp_path)
    created = add_question(
        project_dir,
        "best calming supplements for car rides",
        family="Problem",
        branded=False,
        note="Neutral discovery",
        now=NOW,
    )
    question = created["questions"][0]
    assert question["text"] == "best calming supplements for car rides"
    assert question["family"] == "Problem"

    with pytest.raises(ValueError, match="only editable question fields"):
        update_question(project_dir, question["id"], {"id": "hijack"})

    edited = update_question(
        project_dir,
        question["id"],
        {"text": "how do I calm a dog in the car", "family": "Problem", "note": "Owner phrasing"},
        base_revision=created["revision"],
        now=NOW,
    )
    assert edited["questions"][0]["text"] == "how do I calm a dog in the car"

    added = add_engine(
        project_dir,
        "Grok",
        url="https://grok.com/",
        note="Added by operator",
        base_revision=edited["revision"],
        now=NOW,
    )
    grok = added["engines"][-1]
    assert grok["label"] == "Grok"
    assert grok["anonymous_default"] is True

    renamed = update_engine(
        project_dir,
        grok["id"],
        {"label": "Grok (X)", "anonymous_default": False},
        base_revision=added["revision"],
        now=NOW,
    )
    assert renamed["engines"][-1]["label"] == "Grok (X)"
    assert renamed["engines"][-1]["anonymous_default"] is False

    with pytest.raises(ValueError, match="already exists"):
        add_engine(project_dir, "Grok (X)")

    # Unknown fields written by another tool survive a normal mutation.
    path = project_dir / STORE_PATH
    raw = json.loads(path.read_text(encoding="utf-8"))
    raw["questions"][0]["future_field"] = {"keep": True}
    path.write_text(json.dumps(raw, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    preserved = update_question(project_dir, question["id"], {"note": "still here"}, now=NOW)
    assert preserved["questions"][0]["future_field"] == {"keep": True}


def test_sets_group_questions_with_shared_engines_and_reorder_per_set(tmp_path: Path) -> None:
    project_dir = _project(tmp_path)
    first = add_question(project_dir, "neutral question", now=NOW)
    base_question = first["questions"][0]
    assert base_question["set_id"] == DEFAULT_SET_ID

    with_sets = add_set(project_dir, "Branded checks", note="Accuracy set", base_revision=first["revision"], now=NOW)
    branded_set = next(item for item in with_sets["sets"] if item["name"] == "Branded checks")
    assert with_sets["summary"]["sets"] == 2
    assert with_sets["summary"]["engines"] == len(DEFAULT_ENGINES)

    with pytest.raises(ValueError, match="already exists"):
        add_set(project_dir, "branded checks")

    second_base = add_question(project_dir, "another neutral question", base_revision=with_sets["revision"], now=NOW)
    branded = add_question(
        project_dir,
        "does Neational make calming chews",
        branded=True,
        set_id=branded_set["id"],
        base_revision=second_base["revision"],
        now=NOW,
    )
    branded_question = next(item for item in branded["questions"] if item["set_id"] == branded_set["id"])
    assert branded_question["text"] == "does Neational make calming chews"

    with pytest.raises(ValueError, match="set not found"):
        add_question(project_dir, "orphan", set_id="set-missing")

    # Reorder stays scoped to one set and leaves other sets untouched.
    base_ids = [item["id"] for item in branded["questions"] if item["set_id"] == DEFAULT_SET_ID]
    reordered = reorder_questions(project_dir, list(reversed(base_ids)), set_id=DEFAULT_SET_ID, now=NOW)
    reordered_base_ids = [item["id"] for item in reordered["questions"] if item["set_id"] == DEFAULT_SET_ID]
    assert reordered_base_ids == list(reversed(base_ids))
    assert [item["id"] for item in reordered["questions"] if item["set_id"] == branded_set["id"]] == [branded_question["id"]]

    # The set is inferred from the question ids when set_id is omitted.
    inferred = reorder_questions(project_dir, base_ids, now=NOW)
    assert [item["id"] for item in inferred["questions"] if item["set_id"] == DEFAULT_SET_ID] == base_ids

    with pytest.raises(ValueError, match="every current question"):
        reorder_questions(project_dir, [base_ids[0], branded_question["id"]])

    # Moving a question between sets keeps its observations.
    engine_id = reordered["engines"][0]["id"]
    save_observation(project_dir, branded_question["id"], engine_id, {"answer": "Yes."}, now=NOW)
    moved = update_question(
        project_dir,
        branded_question["id"],
        {"set_id": DEFAULT_SET_ID},
        base_revision=sheet_view(project_dir)["revision"],
        now=NOW,
    )
    assert next(item for item in moved["questions"] if item["id"] == branded_question["id"])["set_id"] == DEFAULT_SET_ID
    assert moved["observations"][0]["question_id"] == branded_question["id"]

    renamed = update_set(project_dir, branded_set["id"], {"name": "Brand accuracy"}, base_revision=moved["revision"], now=NOW)
    assert next(item for item in renamed["sets"] if item["id"] == branded_set["id"])["name"] == "Brand accuracy"

    # Sets can be reordered without changing question membership or per-set order.
    set_order = [branded_set["id"], DEFAULT_SET_ID]
    reordered_sets = reorder_sets(project_dir, set_order, base_revision=renamed["revision"], now=NOW)
    assert [item["id"] for item in reordered_sets["sets"]] == set_order
    assert [item["id"] for item in reordered_sets["questions"] if item["set_id"] == DEFAULT_SET_ID] == [*base_ids, branded_question["id"]]
    with pytest.raises(ValueError, match="every current set"):
        reorder_sets(project_dir, [DEFAULT_SET_ID])

    with pytest.raises(ValueError, match="every current question"):
        reorder_questions(project_dir, [base_ids[0]], set_id=branded_set["id"])

    # Deleting a set removes its questions and their observations, but never the last set.
    emptied = update_question(
        project_dir,
        base_ids[0],
        {"set_id": branded_set["id"]},
        base_revision=reordered_sets["revision"],
        now=NOW,
    )
    deleted = delete_set(project_dir, branded_set["id"], base_revision=emptied["revision"], now=NOW)
    assert [item["id"] for item in deleted["sets"]] == [DEFAULT_SET_ID]
    assert all(item["set_id"] == DEFAULT_SET_ID for item in deleted["questions"])
    assert base_ids[0] not in [item["id"] for item in deleted["questions"]]
    assert [item["question_id"] for item in deleted["observations"]] == [branded_question["id"]]

    with pytest.raises(ValueError, match="at least one set"):
        delete_set(project_dir, DEFAULT_SET_ID)
    with pytest.raises(ValueError, match="set not found"):
        update_set(project_dir, "set-missing", {"name": "x"})


def test_v1_sheet_without_sets_migrates_into_default_set(tmp_path: Path) -> None:
    project_dir = _project(tmp_path)
    add_question(project_dir, "question one", now=NOW)
    path = project_dir / STORE_PATH
    raw = json.loads(path.read_text(encoding="utf-8"))
    raw["schema_version"] = "geo-sheet-v1"
    raw.pop("sets")
    for question in raw["questions"]:
        question.pop("set_id")
    path.write_text(json.dumps(raw), encoding="utf-8")

    # Legacy files still validate as-is.
    assert validate_geo_sheet(json.loads(path.read_text(encoding="utf-8"))) == []

    view = sheet_view(project_dir)
    assert view["schema_version"] == "geo-sheet-v2"
    assert [item["id"] for item in view["sets"]] == [DEFAULT_SET_ID]
    assert view["questions"][0]["set_id"] == DEFAULT_SET_ID


def test_question_reorder_and_delete_remove_observations(tmp_path: Path) -> None:
    project_dir = _project(tmp_path)
    first = add_question(project_dir, "question one", now=NOW)
    second = add_question(project_dir, "question two", now=NOW)
    ids = [item["id"] for item in second["questions"]]
    reordered = reorder_questions(project_dir, list(reversed(ids)), now=NOW)
    assert [item["id"] for item in reordered["questions"]] == list(reversed(ids))

    with pytest.raises(ValueError, match="every current question"):
        reorder_questions(project_dir, [first["questions"][0]["id"]])

    engine_id = reordered["engines"][0]["id"]
    saved = save_observation(
        project_dir,
        ids[0],
        engine_id,
        {"answer": "It depends on the dog.", "citations": ["https://example.com/a"]},
        now=NOW,
    )
    assert saved["summary"]["answered_cells"] == 1

    deleted = delete_question(project_dir, ids[0], now=NOW)
    assert [item["id"] for item in deleted["questions"]] == [ids[1]]
    assert deleted["observations"] == []

    deleted_engine = delete_engine(project_dir, engine_id, now=NOW)
    assert engine_id not in [item["id"] for item in deleted_engine["engines"]]


def test_observation_defaults_anonymous_capture_and_validates_payload(tmp_path: Path) -> None:
    project_dir = _project(tmp_path)
    sheet = add_question(project_dir, "what is the best cat carrier", now=NOW)
    question_id = sheet["questions"][0]["id"]
    engine_id = sheet["engines"][0]["id"]

    saved = save_observation(
        project_dir,
        question_id,
        engine_id,
        {
            "answer": "Look for ventilation and a secure latch.",
            "citations": ["https://example.com/carrier-guide\nhttps://example.com/carrier-guide", "https://example.org/review"],
            "captured_at": "2026-12-14",
        },
        base_revision=sheet["revision"],
        now=NOW,
    )
    observation = saved["observations"][0]
    assert observation["status"] == "answered"
    assert observation["citations"] == ["https://example.com/carrier-guide", "https://example.org/review"]
    assert observation["capture"]["anonymous"] is True
    assert observation["capture"]["logged_out"] is True
    assert observation["signals"] == {"mentioned": None, "recommended": None, "cited": None}
    assert observation["captured_at"] == "2026-12-14"
    assert saved["summary"]["cells"] == 6
    assert saved["summary"]["observed_cells"] == 1
    assert saved["summary"]["not_observed_cells"] == 5
    assert saved["cells"][0]["status"] == "answered"
    assert saved["cells"][1]["status"] == "not_observed"

    # Upsert reuses the record id and updates signals/capture.
    updated = save_observation(
        project_dir,
        question_id,
        engine_id,
        {
            "answer": "",
            "status": "blocked",
            "signals": {"mentioned": False, "recommended": None, "cited": None},
            "capture": {"anonymous": False, "logged_out": False, "note": "asked while signed in"},
            "note": "login wall",
        },
        now=NOW,
    )
    assert len(updated["observations"]) == 1
    assert updated["observations"][0]["id"] == observation["id"]
    assert updated["observations"][0]["status"] == "blocked"
    assert updated["observations"][0]["capture"]["anonymous"] is False
    assert updated["summary"]["blocked_cells"] == 1

    with pytest.raises(ValueError, match="status must be one of"):
        save_observation(project_dir, question_id, engine_id, {"status": "maybe"})
    with pytest.raises(ValueError, match="question not found"):
        save_observation(project_dir, "q-missing", engine_id, {"answer": "x"})
    with pytest.raises(ValueError, match="signals must contain only"):
        save_observation(project_dir, question_id, engine_id, {"signals": {"rank": 1}})

    cleared = delete_observation(project_dir, question_id, engine_id, now=NOW)
    assert cleared["observations"] == []
    assert cleared["summary"]["observed_cells"] == 0
    with pytest.raises(ValueError, match="observation not found"):
        delete_observation(project_dir, question_id, engine_id)


def test_revision_conflict_stops_stale_writes(tmp_path: Path) -> None:
    project_dir = _project(tmp_path)
    first = add_question(project_dir, "question one", now=NOW)
    add_question(project_dir, "question two", base_revision=first["revision"], now=NOW)
    with pytest.raises(RuntimeError):
        update_question(
            project_dir,
            first["questions"][0]["id"],
            {"text": "stale edit"},
            base_revision=first["revision"],
        )


def test_validate_geo_sheet_reports_references_and_shape(tmp_path: Path) -> None:
    project_dir = _project(tmp_path)
    sheet = add_question(project_dir, "question one", now=NOW)
    assert validate_geo_sheet(json.loads((project_dir / STORE_PATH).read_text(encoding="utf-8"))) == []

    broken = json.loads((project_dir / STORE_PATH).read_text(encoding="utf-8"))
    broken["observations"].append(
        {
            "id": "o-x",
            "question_id": "q-missing",
            "engine_id": sheet["engines"][0]["id"],
            "status": "answered",
        }
    )
    issues = validate_geo_sheet(broken)
    assert any("unknown question" in issue for issue in issues)
    assert validate_geo_sheet([]) == ["geo-questions.json must be a JSON object"]


def test_geo_cli_edits_sheet_and_captures_answers(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    from seo_workbench.cli import main

    project_dir = _project(tmp_path)
    base = ["--project-dir", str(project_dir), "geo"]

    assert main([*base, "grounding", "--market", "US English", "--alias", "Neational", "--json"]) == 0
    grounding = json.loads(capsys.readouterr().out)
    assert grounding["grounding"]["market"] == "US English"
    assert grounding["grounding"]["aliases"] == ["Neational"]

    assert main([*base, "question", "add", "best calming chews for dogs", "--family", "Category", "--json"]) == 0
    added = json.loads(capsys.readouterr().out)
    question_id = added["question"]["id"]

    assert main([*base, "engine", "add", "Grok", "--url", "https://grok.com/", "--json"]) == 0
    engine = json.loads(capsys.readouterr().out)["engine"]
    assert engine["label"] == "Grok"

    answer_file = tmp_path / "answer.txt"
    answer_file.write_text("It depends on the dog and your vet's advice.", encoding="utf-8")
    assert main(
        [
            *base,
            "observe",
            question_id,
            engine["id"],
            "--answer-file",
            str(answer_file),
            "--citation",
            "https://example.com/a",
            "--citation",
            "https://example.com/b",
            "--mentioned",
            "no",
            "--captured-at",
            "2026-12-14",
            "--capture-note",
            "incognito desktop",
            "--json",
        ]
    ) == 0
    observed = json.loads(capsys.readouterr().out)["observation"]
    assert observed["status"] == "answered"
    assert observed["citations"] == ["https://example.com/a", "https://example.com/b"]
    assert observed["signals"]["mentioned"] is False
    assert observed["capture"]["anonymous"] is True
    assert observed["capture"]["note"] == "incognito desktop"

    assert main([*base, "set", "add", "Branded checks", "--note", "Accuracy set", "--json"]) == 0
    branded_set = json.loads(capsys.readouterr().out)["set"]
    assert branded_set["name"] == "Branded checks"

    assert main([*base, "question", "add", "does Neational make calming chews", "--set", branded_set["id"], "--branded", "--json"]) == 0
    branded_question = json.loads(capsys.readouterr().out)["question"]
    assert branded_question["set_id"] == branded_set["id"]

    assert main([*base, "set", "update", branded_set["id"], "--name", "Brand accuracy", "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["set"]["name"] == "Brand accuracy"

    assert main([*base, "set", "move", branded_set["id"], "--index", "0", "--json"]) == 0
    moved_sets = json.loads(capsys.readouterr().out)
    assert moved_sets["order"] == [branded_set["id"], DEFAULT_SET_ID]

    assert main([*base, "question", "update", branded_question["id"], "--set", DEFAULT_SET_ID, "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["question"]["set_id"] == DEFAULT_SET_ID

    assert main([*base, "set", "remove", branded_set["id"], "--json"]) == 0
    removed_set = json.loads(capsys.readouterr().out)
    assert removed_set["deleted"] == branded_set["id"]
    assert branded_question["id"] in [item["id"] for item in sheet_view(project_dir)["questions"]]

    assert main([*base, "show", "--json"]) == 0
    view = json.loads(capsys.readouterr().out)
    assert view["summary"]["observed_cells"] == 1
    assert view["summary"]["sets"] == 1
    assert view["questions"][0]["text"] == "best calming chews for dogs"

    assert main([*base, "show"]) == 0
    human = capsys.readouterr().out
    assert "1 sets" in human
    assert DEFAULT_SET_NAME in human

    assert main([*base, "clear", question_id, engine["id"], "--json"]) == 0
    cleared = json.loads(capsys.readouterr().out)
    assert cleared["cleared"] == f"{question_id}/{engine['id']}"

    assert main(["--project-dir", str(project_dir), "validate", "--json"]) == 0
    validation = json.loads(capsys.readouterr().out)
    assert validation["ok"] is True

    stale_revision = "0" * 64
    assert main([*base, "question", "add", "stale question", "--base-revision", stale_revision, "--json"]) == 1
    conflict = json.loads(capsys.readouterr().out)
    assert conflict["ok"] is False
    assert "revision" in conflict["error"].lower()


def test_validate_project_flags_broken_geo_sheet(tmp_path: Path) -> None:
    from seo_workbench.validation import validate_project

    project_dir = _project(tmp_path)
    add_question(project_dir, "question one", now=NOW)
    path = project_dir / STORE_PATH
    data = json.loads(path.read_text(encoding="utf-8"))
    data["observations"] = [{"id": "o-x", "question_id": "q-gone", "engine_id": "chatgpt", "status": "answered"}]
    path.write_text(json.dumps(data), encoding="utf-8")

    result = validate_project(project_dir)
    assert result["ok"] is False
    assert any(issue["code"] == "geo_sheet.invalid" for issue in result["issues"])
