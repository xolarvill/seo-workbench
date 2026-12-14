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
            json={"base_revision": revision, "market": "US English", "aliases": ["Store Inc"]},
        )
        assert grounded.status_code == 200
        assert grounded.json()["grounding"]["market"] == "US English"
        revision = grounded.json()["revision"]

        created = client.post(
            "/api/v1/projects/store/geo/questions",
            json={"base_revision": revision, "text": "best desk shelf", "family": "Category"},
        )
        assert created.status_code == 201
        sheet = created.json()
        question_id = sheet["questions"][0]["id"]
        revision = sheet["revision"]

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

        reordered = client.put(
            "/api/v1/projects/store/geo/questions/order",
            json={"base_revision": revision, "question_ids": [question_id]},
        )
        assert reordered.status_code == 200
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
