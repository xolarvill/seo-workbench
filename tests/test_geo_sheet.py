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
    sheet_metrics,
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


def test_geo_metrics_indicators_competitor_ranking_and_cited_pages(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    from seo_workbench.cli import main

    project_dir = _project(tmp_path)
    empty = sheet_metrics(project_dir)
    assert empty["schema_version"] == "geo-metrics-v1"
    assert empty["neutral"]["coverage"]["rate"] is None
    assert empty["neutral"]["mention_rate"]["rate"] is None
    assert empty["competitor_ranking"] == [{"rank": None, "name": "Neational", "is_brand": True, "mentions": 0, "denominator": 0, "exposure_rate": None, "missed_by_brand": 0, "engines": {e["id"]: 0 for e in empty["by_engine"]}}]
    assert empty["cited_pages"] == []

    update_grounding(
        project_dir,
        {
            "aliases": ["Neational Pets"],
            "competitors": ["Zesty Paws", "VetriScience"],
        },
        now=NOW,
    )
    cit_set = add_set(project_dir, "Citation guides", goal="citation", now=NOW)
    cit_set_id = next(item["id"] for item in cit_set["sets"] if item["name"] == "Citation guides")
    with pytest.raises(ValueError, match="goal must be one of"):
        add_set(project_dir, "Invalid", goal="bogus")

    q1 = add_question(project_dir, "best calming chews for dogs", family="Category", now=NOW)["questions"][0]["id"]
    q2 = add_question(project_dir, "how does l-theanine calm dogs", set_id=cit_set_id, now=NOW)["questions"][1]["id"]
    q3 = add_question(project_dir, "is Neational safe for puppies", branded=True, now=NOW)["questions"][2]["id"]

    # q1 / chatgpt: competitor + brand recommended, owned + third-party cited
    save_observation(
        project_dir,
        q1,
        "chatgpt",
        {
            "status": "answered",
            "answer": "Top picks include Neational Pets and Zesty Paws for daily calming.",
            "citations": ["https://www.neational.com/guides/calming", "https://wirecutter.example/dogs"],
            "signals": {"mentioned": True, "recommended": True, "cited": True},
        },
        now=NOW,
    )
    # q1 / claude: competitor Zesty Paws only (missed by brand); also tests word-boundary so "Neational" doesn't match "international"
    save_observation(
        project_dir,
        q1,
        "claude",
        {
            "status": "answered",
            "answer": "Zesty Paws and VetriScience are popular international options.",
            "citations": ["https://wirecutter.example/dogs"],
            "signals": {"mentioned": False, "recommended": False, "cited": False},
        },
        now=NOW,
    )
    # q2 / chatgpt: owned page cited without naming brand in prose (cited_not_mentioned)
    save_observation(
        project_dir,
        q2,
        "chatgpt",
        {
            "status": "answered",
            "answer": "L-theanine supports alpha-wave relaxation within 45 minutes.",
            "citations": ["https://neational.com/science/l-theanine"],
            "signals": {"mentioned": False, "recommended": False, "cited": True},
        },
        now=NOW,
    )
    # q2 / claude: up_for_grabs (no vendor recommended or mentioned)
    save_observation(
        project_dir,
        q2,
        "claude",
        {
            "status": "answered",
            "answer": "Consult your veterinarian about dosing by body weight.",
            "citations": [],
            "signals": {"mentioned": None, "recommended": None, "cited": None},
        },
        now=NOW,
    )
    # q3 / chatgpt (branded): must stay excluded from neutral denominators & competitor ranking
    save_observation(
        project_dir,
        q3,
        "chatgpt",
        {
            "status": "answered",
            "answer": "Neational is formulated for adult and puppy doses.",
            "citations": ["https://neational.com/guides/calming"],
            "signals": {"mentioned": True, "recommended": True, "cited": True},
        },
        now=NOW,
    )
    # q3 / claude (blocked): non-answered observation
    save_observation(
        project_dir,
        q3,
        "claude",
        {
            "status": "blocked",
            "answer": "",
            "capture": {"anonymous": False, "logged_out": False},
        },
        now=NOW,
    )

    m = sheet_metrics(project_dir)
    neutral = m["neutral"]
    assert neutral["questions"] == 2
    assert neutral["answered_cells"] == 4
    assert neutral["mention_rate"] == {"count": 1, "denominator": 3, "rate": 0.3333}
    assert neutral["text_mention_rate"] == {"count": 1, "denominator": 4, "rate": 0.25}
    assert neutral["recommendation_rate"] == {"count": 1, "denominator": 3, "rate": 0.3333}
    assert neutral["citation_rate"] == {"count": 2, "denominator": 3, "rate": 0.6667}
    assert neutral["owned_url_citation_rate"] == {"count": 2, "denominator": 4, "rate": 0.5}
    assert neutral["cited_not_mentioned"] == 1
    assert neutral["up_for_grabs"] == 2

    branded = m["branded"]
    assert branded["questions"] == 1
    assert branded["answered_cells"] == 1
    assert branded["blocked_cells"] == 1
    assert branded["signed_in_cells"] == 1
    assert branded["mention_rate"] == {"count": 1, "denominator": 1, "rate": 1.0}

    ranking = m["competitor_ranking"]
    assert [(r["rank"], r["name"], r["mentions"], r["missed_by_brand"]) for r in ranking] == [
        (1, "Zesty Paws", 2, 1),
        (2, "Neational", 1, 0),
        (2, "VetriScience", 1, 1),
    ]
    assert ranking[0]["exposure_rate"] == 0.5

    assert m["cited_pages"][0]["url"] == "https://wirecutter.example/dogs"
    assert m["cited_pages"][0]["citations"] == 2
    assert m["cited_pages"][0]["owned"] is False
    owned_pages = [item for item in m["cited_pages"] if item["owned"]]
    assert len(owned_pages) == 3
    assert m["cited_domains"][0]["host"] == "neational.com"
    assert m["cited_domains"][0]["owned"] is True
    assert m["cited_domains"][0]["citations"] == 3
    assert m["cited_domains"][0]["pages"] == 3

    # Scoped metrics and unknown scope validation.
    scoped = sheet_metrics(project_dir, set_id=cit_set_id, engine_id="chatgpt")
    assert scoped["neutral"]["questions"] == 1
    assert scoped["neutral"]["answered_cells"] == 1
    assert scoped["neutral"]["cited_not_mentioned"] == 1
    with pytest.raises(ValueError, match="set not found"):
        sheet_metrics(project_dir, set_id="set-missing")
    with pytest.raises(ValueError, match="engine not found"):
        sheet_metrics(project_dir, engine_id="engine-missing")

    # CLI grounding --competitor, set --goal, and geo metrics --json / human output.
    base = ["--project-dir", str(project_dir), "geo"]
    assert main([*base, "grounding", "--competitor", "Zesty Paws", "--competitor", "Honest Paws", "--json"]) == 0
    g_out = json.loads(capsys.readouterr().out)
    assert g_out["grounding"]["competitors"] == ["Zesty Paws", "Honest Paws"]

    assert main([*base, "set", "add", "Rec checks", "--goal", "recommendation", "--json"]) == 0
    rec_set = json.loads(capsys.readouterr().out)["set"]
    assert rec_set["goal"] == "recommendation"

    assert main([*base, "metrics", "--json"]) == 0
    cli_json = json.loads(capsys.readouterr().out)
    assert cli_json["schema_version"] == "geo-metrics-v1"
    assert [r["name"] for r in cli_json["competitor_ranking"]] == ["Zesty Paws", "Neational", "Honest Paws"]

    assert main([*base, "metrics"]) == 0
    human_out = capsys.readouterr().out
    assert "Neutral baseline (2 questions)" in human_out
    assert "Competitor exposure ranking" in human_out
    assert "Top cited pages:" in human_out


def test_observation_competitors_mentioned_persists_and_ranks(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    from seo_workbench.cli import main

    project_dir = _project(tmp_path)
    update_grounding(project_dir, {"competitors": ["VIVO", "Ergotron"]}, now=NOW)
    sheet = add_question(project_dir, "best monitor arm for standing desk", now=NOW)
    qid = sheet["questions"][0]["id"]

    saved = save_observation(
        project_dir,
        qid,
        "chatgpt",
        {
            "status": "answered",
            "answer": "",
            "competitors_mentioned": ["VIVO", "Mount-It"],
            "signals": {"mentioned": False, "recommended": False, "cited": None},
            "note": "not_mentioned | Competitors: VIVO, Mount-It",
        },
        now=NOW,
    )
    assert saved["observations"][0]["competitors_mentioned"] == ["VIVO", "Mount-It"]

    # Omitting competitors_mentioned on a subsequent save preserves existing values.
    updated = save_observation(
        project_dir,
        qid,
        "chatgpt",
        {
            "status": "answered",
            "answer": "",
            "signals": {"mentioned": False, "recommended": False, "cited": False},
            "note": "updated citation flag",
        },
        now=NOW,
    )
    assert updated["observations"][0]["competitors_mentioned"] == ["VIVO", "Mount-It"]

    m = sheet_metrics(project_dir)
    assert m["neutral"]["up_for_grabs"] == 0
    vivo_row = next(row for row in m["competitor_ranking"] if row["name"] == "VIVO")
    assert vivo_row["mentions"] == 1
    assert vivo_row["missed_by_brand"] == 1

    # CLI --competitor-mentioned works end to end.
    base = ["--project-dir", str(project_dir), "geo"]
    assert main(
        [
            *base,
            "observe",
            qid,
            "gemini",
            "--status",
            "answered",
            "--mentioned",
            "no",
            "--recommended",
            "no",
            "--competitor-mentioned",
            "Ergotron",
            "--json",
        ]
    ) == 0
    cli_obs = json.loads(capsys.readouterr().out)["observation"]
    assert cli_obs["competitors_mentioned"] == ["Ergotron"]

