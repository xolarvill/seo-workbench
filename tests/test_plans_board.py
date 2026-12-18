from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from seo_workbench import cli, plans_board, state
from seo_workbench.seo_changes import record_change
from seo_workbench.ui import create_app
from seo_workbench.validation import validate_project


NOW = datetime(2026, 12, 18, 9, 0, tzinfo=timezone.utc)


def _init_project(tmp_path: Path) -> Path:
    project_dir = tmp_path / "projects" / "shop"
    state.init_state("shopify", "Shop", "https://example.com", project_dir=project_dir)
    return project_dir


def test_plans_board_crud_history_filtering_compare_and_revision_lock(tmp_path: Path) -> None:
    project_dir = _init_project(tmp_path)
    change = record_change(
        project_dir,
        urls=["https://example.com/pricing"],
        change_type="content",
        hypothesis="Clarify enterprise pricing table",
        metrics=["clicks"],
        now=NOW,
    )

    p1 = plans_board.add_plan(
        project_dir,
        title="Claude AEO sprint",
        goal="Win commercial comparisons",
        source_agent="claude",
        skill="aeo-strategy",
        summary="Focus on comparison pages and directories",
        evidence_refs=["reports/20261213_seo_growth-sprint-and-launch.md"],
        items=[
            {
                "title": "Add comparison table to /pricing",
                "leverage": "OWN",
                "priority": "high",
                "status": "proposed",
                "owner": "victor",
                "urls": ["https://example.com/pricing"],
                "keywords": ["best widget pricing"],
            },
            {
                "title": "Claim G2 profile",
                "leverage": "CLAIM",
                "priority": "medium",
                "status": "accepted",
            },
        ],
        now=NOW,
    )
    plan1_id = p1["plan"]["id"]
    item1_id = p1["items"][0]["id"]
    rev1 = p1["revision"]

    # Competing plan for the same goal from a different agent
    p2 = plans_board.add_plan(
        project_dir,
        title="Gemini technical-first plan",
        goal="Win commercial comparisons",
        source_agent="gemini",
        skill="technical-audit",
        summary="Fix schema and crawl issues first",
        items=[{"title": "Add Product JSON-LD", "leverage": "CORRECT", "priority": "critical"}],
        base_revision=rev1,
        now=NOW,
    )
    plan2_id = p2["plan"]["id"]

    # Stale revision raises RevisionConflictError
    with pytest.raises(plans_board.RevisionConflictError):
        plans_board.add_item(project_dir, plan_id=plan1_id, title="Stale", base_revision=rev1)

    # Update item status, link change, and verify history log
    updated = plans_board.update_item(
        project_dir,
        item1_id,
        {"status": "done", "add_change_ids": [change["id"]]},
        actor="codex",
        note="Shipped pricing table",
        now=NOW,
    )
    assert updated["item"]["status"] == "done"
    assert updated["item"]["change_ids"] == [change["id"]]
    assert len(updated["item"]["history"]) == 2
    assert updated["item"]["history"][1]["from_status"] == "proposed"
    assert updated["item"]["history"][1]["to_status"] == "done"
    assert updated["item"]["history"][1]["actor"] == "codex"

    # Filter items by leverage, source, url, keyword
    assert plans_board.list_items(project_dir, leverage="CLAIM")["count"] == 1
    assert plans_board.list_items(project_dir, source="claude")["count"] == 2
    assert plans_board.list_items(project_dir, url="/pricing")["count"] == 1
    assert plans_board.list_items(project_dir, keyword="widget")["count"] == 1

    # Compare competing plans and accept plan1 while superseding sibling
    cmp = plans_board.compare_plans(project_dir, goal="commercial")
    assert len(cmp["groups"]) == 1
    assert {p["id"] for p in cmp["groups"][0]["plans"]} == {plan1_id, plan2_id}

    plans_board.update_plan(project_dir, plan1_id, {"status": "ongoing"}, supersede_siblings=True, actor="victor", status_note="Selected over Gemini plan", now=NOW)
    board = plans_board.board_view(project_dir)
    by_id = {p["id"]: p for p in board["plans"]}
    assert by_id[plan1_id]["status"] == "ongoing"
    assert by_id[plan2_id]["status"] == "superseded"
    assert by_id[plan1_id]["history"][-1]["to_status"] == "ongoing"
    assert by_id[plan1_id]["history"][-1]["actor"] == "victor"
    assert by_id[plan1_id]["history"][-1]["note"] == "Selected over Gemini plan"
    assert by_id[plan2_id]["history"][-1]["to_status"] == "superseded"
    assert change["id"] in board["linked_changes"]
    assert validate_project(project_dir)["ok"] is True

    # Cancel / revoke plan with reason and verify CLI + done status
    revoked = plans_board.update_plan(
        project_dir,
        plan1_id,
        {"status": "revoked"},
        actor="victor",
        status_note="Revoked after traffic review",
        now=NOW,
    )
    assert revoked["plan"]["status"] == "cancelled"
    assert revoked["plan"]["history"][-1]["from_status"] == "ongoing"
    assert revoked["plan"]["history"][-1]["to_status"] == "cancelled"
    assert revoked["plan"]["history"][-1]["note"] == "Revoked after traffic review"


def test_plans_cli_and_api_end_to_end(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    project_dir = _init_project(tmp_path)
    items_json = json.dumps([{"title": "Refresh guide", "leverage": "OWN", "priority": "high"}])

    rc = cli.main(
        [
            "--project-dir",
            str(project_dir),
            "plans",
            "add",
            "--title",
            "Q1 Refresh",
            "--goal",
            "Grow organic clicks",
            "--source",
            "claude",
            "--created-at",
            "2026-10-24",
            "--status",
            "done",
            "--items-json",
            items_json,
            "--json",
        ]
    )
    assert rc == 0
    created = json.loads(capsys.readouterr().out)
    plan_id = created["plan"]["id"]
    item_id = created["items"][0]["id"]
    assert created["plan"]["status"] == "done"
    assert created["plan"]["created_at"].startswith("2026-10-24")
    assert created["plan"]["history"][0]["to_status"] == "done"

    rc = cli.main(
        [
            "--project-dir",
            str(project_dir),
            "plans",
            "update",
            plan_id,
            "--status",
            "cancelled",
            "--actor",
            "victor",
            "--reason",
            "Superseded by fresh audit",
            "--json",
        ]
    )
    assert rc == 0
    cancelled = json.loads(capsys.readouterr().out)
    assert cancelled["plan"]["status"] == "cancelled"
    assert cancelled["plan"]["history"][-1]["note"] == "Superseded by fresh audit"

    rc = cli.main(
        [
            "--project-dir",
            str(project_dir),
            "plans",
            "items",
            "update",
            item_id,
            "--status",
            "in_progress",
            "--owner",
            "victor",
            "--note",
            "Drafting update",
            "--json",
        ]
    )
    assert rc == 0
    assert json.loads(capsys.readouterr().out)["item"]["status"] == "in_progress"

    app = create_app(projects_root=tmp_path / "projects", runtime_dir=tmp_path / ".runtime/ui", frontend_dir=None, watch_files=False)
    client = TestClient(app)
    with client:
        res = client.get("/api/v1/projects/shop/plans")
        assert res.status_code == 200
        body = res.json()
        assert body["summary"]["plans"] == 1
        assert body["summary"]["items"] == 1
        rev = body["revision"]

        created_item = client.post(
            "/api/v1/projects/shop/plans/items",
            json={"base_revision": rev, "plan_id": plan_id, "title": "Claim directory", "leverage": "CLAIM"},
        )
        assert created_item.status_code == 201
        rev2 = created_item.json()["revision"]

        conflict = client.patch(
            f"/api/v1/projects/shop/plans/{plan_id}",
            json={"base_revision": rev, "status": "ongoing"},
        )
        assert conflict.status_code == 409

        ok_patch = client.patch(
            f"/api/v1/projects/shop/plans/{plan_id}",
            json={"base_revision": rev2, "status": "ongoing", "actor": "victor", "status_note": "Resumed"},
        )
        assert ok_patch.status_code == 200
        assert ok_patch.json()["plan"]["status"] == "ongoing"
        assert ok_patch.json()["plan"]["history"][-1]["note"] == "Resumed"

        removed = client.delete(f"/api/v1/projects/shop/plans/items/{item_id}")
        assert removed.status_code == 200
        assert removed.json()["deleted_item_id"] == item_id
