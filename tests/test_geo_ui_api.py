from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from seo_workbench import state
from seo_workbench.ui import create_app


def _client(tmp_path: Path) -> tuple[TestClient, Path]:
    projects_root = tmp_path / "projects"
    project_dir = projects_root / "store"
    state.init_state("general", "Store", "https://example.com", project_dir=project_dir)
    app = create_app(
        projects_root=projects_root,
        runtime_dir=tmp_path / ".runtime/ui",
        frontend_dir=None,
        watch_files=False,
    )
    return TestClient(app), project_dir


def test_geo_api_sheet_editing_and_revision_conflict(tmp_path: Path) -> None:
    client, project_dir = _client(tmp_path)
    with client:
        view = client.get("/api/v1/projects/store/geo").json()
        assert view["grounding"]["brand"] == "Store"
        revision = view["revision"]

        grounded = client.put(
            "/api/v1/projects/store/geo/grounding",
            json={"base_revision": revision, "market": "US English", "aliases": ["Store Inc"], "competitors": ["Rival Co"]},
        )
        assert grounded.status_code == 200
        assert grounded.json()["grounding"]["market"] == "US English"
        assert grounded.json()["grounding"]["competitors"] == ["Rival Co"]
        revision = grounded.json()["revision"]

        created = client.post(
            "/api/v1/projects/store/geo/questions",
            json={"base_revision": revision, "text": "best desk shelf", "family": "Category"},
        )
        assert created.status_code == 201
        sheet = created.json()
        question_id = sheet["questions"][0]["id"]
        assert sheet["questions"][0]["set_id"] == sheet["sets"][0]["id"]
        revision = sheet["revision"]

        created_set = client.post(
            "/api/v1/projects/store/geo/sets",
            json={"base_revision": revision, "name": "Branded checks", "note": "Accuracy", "goal": "recommendation"},
        )
        assert created_set.status_code == 201
        sheet = created_set.json()
        base_set_id = sheet["sets"][0]["id"]
        set_id = next(item["id"] for item in sheet["sets"] if item["name"] == "Branded checks")
        assert next(item["goal"] for item in sheet["sets"] if item["id"] == set_id) == "recommendation"
        assert sheet["summary"]["sets"] == 2
        revision = sheet["revision"]

        reordered_sets = client.put(
            "/api/v1/projects/store/geo/sets/order",
            json={"base_revision": revision, "set_ids": [set_id, base_set_id]},
        )
        assert reordered_sets.status_code == 200
        assert [item["id"] for item in reordered_sets.json()["sets"]] == [set_id, base_set_id]
        revision = reordered_sets.json()["revision"]

        branded_question = client.post(
            "/api/v1/projects/store/geo/questions",
            json={"base_revision": revision, "text": "does Store sell shelves", "branded": True, "set_id": set_id},
        )
        assert branded_question.status_code == 201
        sheet = branded_question.json()
        second_question_id = next(item["id"] for item in sheet["questions"] if item["set_id"] == set_id)
        revision = sheet["revision"]

        renamed_set = client.patch(
            f"/api/v1/projects/store/geo/sets/{set_id}",
            json={"base_revision": revision, "name": "Brand accuracy"},
        )
        assert renamed_set.status_code == 200
        assert next(item["name"] for item in renamed_set.json()["sets"] if item["id"] == set_id) == "Brand accuracy"
        revision = renamed_set.json()["revision"]

        moved = client.patch(
            f"/api/v1/projects/store/geo/questions/{second_question_id}",
            json={"base_revision": revision, "set_id": base_set_id},
        )
        assert moved.status_code == 200
        assert next(item["set_id"] for item in moved.json()["questions"] if item["id"] == second_question_id) == base_set_id
        revision = moved.json()["revision"]

        removed_set = client.delete(
            f"/api/v1/projects/store/geo/sets/{set_id}",
            params={"base_revision": revision},
        )
        assert removed_set.status_code == 200
        assert [item["id"] for item in removed_set.json()["sets"]] == [base_set_id]
        revision = removed_set.json()["revision"]

        last_set = client.delete(
            f"/api/v1/projects/store/geo/sets/{base_set_id}",
            params={"base_revision": revision},
        )
        assert last_set.status_code == 400

        stale = client.post(
            "/api/v1/projects/store/geo/questions",
            json={"base_revision": view["revision"], "text": "stale write"},
        )
        assert stale.status_code == 409
        assert stale.json()["detail"]["code"] == "revision_conflict"

        engine_id = sheet["engines"][0]["id"]
        captured = client.put(
            "/api/v1/projects/store/geo/observations",
            json={
                "base_revision": revision,
                "question_id": question_id,
                "engine_id": engine_id,
                "answer": "A sturdy shelf works well.",
                "citations": ["https://example.org/shelf"],
                "signals": {"mentioned": True, "recommended": True, "cited": False},
                "capture": {"anonymous": True, "logged_out": True, "session": "incognito desktop"},
                "captured_at": "2026-12-14",
            },
        )
        assert captured.status_code == 200
        sheet = captured.json()
        assert sheet["summary"]["observed_cells"] == 1
        assert sheet["observations"][0]["signals"]["recommended"] is True
        revision = sheet["revision"]

        metrics_resp = client.get("/api/v1/projects/store/geo/metrics")
        assert metrics_resp.status_code == 200
        metrics = metrics_resp.json()
        assert metrics["schema_version"] == "geo-metrics-v1"
        assert metrics["neutral"]["recommendation_rate"]["rate"] == 1.0
        assert metrics["cited_pages"][0]["url"] == "https://example.org/shelf"
        assert [row["name"] for row in metrics["competitor_ranking"]] == ["Store", "Rival Co"]
        assert client.get("/api/v1/projects/store/geo/metrics", params={"set_id": "set-missing"}).status_code == 404

        reordered = client.put(
            "/api/v1/projects/store/geo/questions/order",
            json={"base_revision": revision, "question_ids": [question_id, second_question_id], "set_id": base_set_id},
        )
        assert reordered.status_code == 200
        assert [item["id"] for item in reordered.json()["questions"]] == [question_id, second_question_id]
        revision = reordered.json()["revision"]

        patched = client.patch(
            f"/api/v1/projects/store/geo/questions/{question_id}",
            json={"base_revision": revision, "text": "best small desk shelf", "branded": True},
        )
        assert patched.status_code == 200
        assert patched.json()["questions"][0]["branded"] is True
        revision = patched.json()["revision"]

        cleared = client.delete(
            f"/api/v1/projects/store/geo/observations/{question_id}/{engine_id}",
            params={"base_revision": revision},
        )
        assert cleared.status_code == 200
        assert cleared.json()["observations"] == []
        revision = cleared.json()["revision"]

        missing = client.delete(
            "/api/v1/projects/store/geo/questions/q-missing",
            params={"base_revision": revision},
        )
        assert missing.status_code == 404
        assert (project_dir / "strategy/geo-questions.json").is_file()
