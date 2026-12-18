from __future__ import annotations

import json
from datetime import date, datetime, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from seo_workbench import cli, search_updates, state
from seo_workbench.seo_changes import record_change
from seo_workbench.seo_outcomes import evaluate_change
from seo_workbench.ui import create_app
from seo_workbench.validation import validate_project


NOW = datetime(2026, 12, 18, 10, 0, tzinfo=timezone.utc)

SAMPLE_FEED = [
    {
        "id": "inc-dec-core",
        "begin": "2026-11-24T15:02:00+00:00",
        "end": "2026-12-18T10:10:00+00:00",
        "external_desc": "December 2026 core update",
        "service_name": "Ranking",
        "affected_products": [{"title": "Ranking", "id": "r1"}],
        "most_recent_update": {"text": "The rollout is now complete."},
        "uri": "incidents/inc-dec-core",
    },
    {
        "id": "inc-jan-core",
        "begin": "2026-12-16T18:00:00+00:00",
        "external_desc": "January 2027 core update",
        "service_name": "Ranking",
        "affected_products": [{"title": "Ranking", "id": "r1"}],
        "most_recent_update": {"text": "Preannounced core update."},
        "uri": "incidents/inc-jan-core",
    },
]


def _init_project(tmp_path: Path) -> Path:
    project_dir = tmp_path / "projects" / "shop"
    state.init_state("shopify", "Shop", "https://example.com", project_dir=project_dir)
    return project_dir


def test_sync_merges_rotated_history_and_manual_events(tmp_path: Path) -> None:
    project_dir = _init_project(tmp_path)

    first = search_updates.sync_google_updates(project_dir, fetcher=lambda _u, _t: SAMPLE_FEED, now=NOW)
    assert first["synced_count"] == 2
    assert first["total_count"] == 2
    assert first["events"][0]["status"] == "rolling_out"
    assert first["events"][1]["status"] == "completed"

    manual = search_updates.add_search_update(
        project_dir,
        title="AI Overviews expanded for pet queries",
        started_at="2026-11-15",
        ended_at="2026-11-20",
        category="serp",
        now=NOW,
    )
    assert manual["event"]["source"] == "manual"

    # Second sync drops inc-dec-core from Google's rolling feed; local store must retain it and manual event.
    second = search_updates.sync_google_updates(project_dir, fetcher=lambda _u, _t: [SAMPLE_FEED[1]], now=NOW)
    ids = {item["id"] for item in second["events"]}
    assert ids == {"google-inc-dec-core", "google-inc-jan-core", manual["event"]["id"]}
    assert validate_project(project_dir)["ok"] is True

    # Overlap calculation
    overlaps = search_updates.overlapping_updates(
        project_dir,
        start_date="2026-11-10",
        end_date="2026-12-10",
        today=date(2026, 12, 18),
    )
    assert {item["id"] for item in overlaps} == {"google-inc-dec-core", manual["event"]["id"]}
    core_overlap = next(item for item in overlaps if item["id"] == "google-inc-dec-core")
    assert core_overlap["overlap_days"] == 17  # 2026-11-24..2026-12-10 inclusive


def test_evaluate_change_attaches_non_blocking_external_confounders(tmp_path: Path) -> None:
    project_dir = _init_project(tmp_path)
    search_updates.sync_google_updates(project_dir, fetcher=lambda _u, _t: SAMPLE_FEED, now=NOW)

    url = "https://example.com/page"
    change = record_change(
        project_dir,
        urls=[url],
        change_type="content",
        hypothesis="Refresh guide",
        metrics=["clicks"],
        changed_at="2026-11-20",
        review_date="2026-12-10",
        now=NOW,
    )
    gsc_path = project_dir / "audits/gsc/search-analytics/latest.json"
    gsc_path.parent.mkdir(parents=True, exist_ok=True)
    gsc_payload = {
        "collection_status": "ok",
        "property": "https://example.com/",
        "data_state": "final",
        "windows": {
            "previous": {
                "page": {
                    "request": {"startDate": "2026-10-23", "endDate": "2026-11-19"},
                    "rows": [{"keys": [url], "clicks": 10, "impressions": 200, "ctr": 0.05, "position": 8}],
                }
            },
            "current": {
                "page": {
                    "request": {"startDate": "2026-11-21", "endDate": "2026-12-15"},
                    "rows": [{"keys": [url], "clicks": 18, "impressions": 240, "ctr": 0.075, "position": 6}],
                },
                "query_page": {"rows": []},
            },
        },
    }
    gsc_path.write_text(json.dumps(gsc_payload), encoding="utf-8")

    report, _ = evaluate_change(project_dir, change["id"], now=NOW)
    assert report["comparability"]["comparable"] is True
    assert len(report["external_confounders"]) == 1
    assert report["external_confounders"][0]["id"] == "google-inc-dec-core"


def test_updates_cli_and_api_endpoints(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    project_dir = _init_project(tmp_path)
    monkeypatch.setattr(search_updates, "_default_fetcher", lambda _u, _t: SAMPLE_FEED)

    assert cli.main(["--project-dir", str(project_dir), "updates", "sync", "--json"]) == 0
    sync_out = json.loads(capsys.readouterr().out)
    assert sync_out["synced_count"] == 2

    assert cli.main(
        [
            "--project-dir",
            str(project_dir),
            "updates",
            "add",
            "--title",
            "Black Friday peak",
            "--started-at",
            "2026-11-27",
            "--ended-at",
            "2026-11-30",
            "--category",
            "seasonal",
            "--json",
        ]
    ) == 0
    added = json.loads(capsys.readouterr().out)
    assert added["event"]["category"] == "seasonal"

    # Seed GSC so /statistics populates window + overlapping
    gsc_path = project_dir / "audits/gsc/search-analytics/latest.json"
    gsc_path.parent.mkdir(parents=True, exist_ok=True)
    gsc_path.write_text(
        json.dumps(
            {
                "collection_status": "ok",
                "windows": {
                    "previous": {"page": {"request": {"startDate": "2026-11-01", "endDate": "2026-11-20"}}},
                    "current": {"page": {"request": {"startDate": "2026-11-21", "endDate": "2026-12-10"}}},
                },
            }
        ),
        encoding="utf-8",
    )

    app = create_app(projects_root=tmp_path / "projects", runtime_dir=tmp_path / ".runtime/ui", frontend_dir=None, watch_files=False)
    client = TestClient(app)
    with client:
        listed = client.get("/api/v1/projects/shop/search-updates")
        assert listed.status_code == 200
        assert listed.json()["count"] == 3

        stats = client.get("/api/v1/projects/shop/statistics")
        assert stats.status_code == 200
        su = stats.json()["search_updates"]
        assert su["window"] == {"start_date": "2026-11-01", "end_date": "2026-12-10"}
        assert {item["id"] for item in su["overlapping"]} == {"google-inc-dec-core", added["event"]["id"]}

        deleted = client.delete(f"/api/v1/projects/shop/search-updates/{added['event']['id']}")
        assert deleted.status_code == 200
