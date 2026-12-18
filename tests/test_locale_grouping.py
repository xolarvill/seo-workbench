from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

from fastapi.testclient import TestClient

from seo_workbench import state
from seo_workbench.locale_grouping import extract_locale, group_locale_rows, resolve_en_canonical
from seo_workbench.page_workspace import PageWorkspaceQuery, query_page_workspace
from seo_workbench.tech_audit import TechAuditViewQuery, query_tech_audit
from seo_workbench.ui import create_app


NOW = datetime(2026, 12, 18, 8, 0, tzinfo=timezone.utc)


def test_extract_locale_strips_known_locale_prefix_and_ignores_english_slugs() -> None:
    assert extract_locale("https://example.com/fr/pricing") == ("fr", "https://example.com/pricing")
    assert extract_locale("https://example.com/fr") == ("fr", "https://example.com/")
    assert extract_locale("https://example.com/pt-br/blog/guide") == ("pt-br", "https://example.com/blog/guide")
    assert extract_locale("https://example.com/en/pricing") == ("", "https://example.com/en/pricing")
    # Non-locale 2-letter slugs must remain top-level EN paths.
    assert extract_locale("https://example.com/go/offer") == ("", "https://example.com/go/offer")
    assert extract_locale("https://example.com/ai/tools") == ("", "https://example.com/ai/tools")


def test_resolve_en_canonical_prefers_hreflang_when_present() -> None:
    row = {
        "url": "https://example.com/de/produkte/tisch",
        "hreflang": [
            {"hreflang": "de", "href": "https://example.com/de/produkte/tisch"},
            {"hreflang": "en", "href": "https://example.com/products/desk"},
        ],
    }
    assert resolve_en_canonical(row) == ("de", "https://example.com/products/desk")


def test_group_locale_rows_nests_only_variants_with_independent_data() -> None:
    rows = [
        {"url": "https://example.com/pricing", "clicks": 10, "impressions": 200, "ctr": 0.05, "position": 4.0},
        {"url": "https://example.com/fr/pricing", "clicks": 2, "impressions": 50, "ctr": 0.04, "position": 6.0},
        {"url": "https://example.com/de/pricing", "clicks": 0, "impressions": 0, "ctr": 0.0, "position": None},
        {"url": "https://example.com/es/pricing", "clicks": None, "impressions": None},
        {"url": "https://example.com/ja/only-ja", "clicks": 1, "impressions": 15, "ctr": 0.066, "position": 8.0},
    ]

    grouped = group_locale_rows(rows, mode="seo")

    assert [row["url"] for row in grouped] == ["https://example.com/pricing", "https://example.com/ja/only-ja"]
    parent = grouped[0]
    assert parent["clicks"] == 10
    assert parent["impressions"] == 200
    assert [child["url"] for child in parent["locale_children"]] == ["https://example.com/fr/pricing"]
    assert parent["locale_children"][0]["locale"] == "fr"
    assert parent["locale_totals"] == {
        "locale_count": 1,
        "clicks": 12.0,
        "impressions": 250.0,
        "ctr": 0.048,
        "position": 4.4,
        "opportunity_impressions": None,
    }
    assert grouped[1]["locale"] == "ja"
    # Input rows were not mutated in place.
    assert "locale_children" not in rows[0]


def _seed_multilang_project(tmp_path: Path) -> tuple[Path, TestClient]:
    projects_root = tmp_path / "projects"
    project_dir = projects_root / "shop"
    state.init_state("shopify", "Shop", "https://example.com", project_dir=project_dir)

    portfolio = {
        "schema_version": "content-portfolio-v4",
        "collection_status": "ok",
        "generated_at": NOW.isoformat(),
        "items": [
            {
                "row_key": "https://example.com/",
                "title": "Home",
                "url": "https://example.com/",
                "page_type": "home",
                "sources": {"gsc_current": True, "sitemap": True},
                "decision": "defend",
                "metrics": {"current": {"clicks": 4, "impressions": 80, "ctr": 0.05, "position": 5.0}},
            },
            {
                "row_key": "https://example.com/fr",
                "title": "Fr",
                "url": "https://example.com/fr",
                "page_type": "home",
                "sources": {"gsc_current": True},
                "decision": "monitor",
                "metrics": {"current": {"clicks": 1, "impressions": 20, "ctr": 0.05, "position": 7.0}},
            },
            {
                "row_key": "https://example.com/pricing",
                "title": "Pricing",
                "url": "https://example.com/pricing",
                "page_type": "page",
                "sources": {"gsc_current": True, "sitemap": True},
                "decision": "refresh",
                "metrics": {"current": {"clicks": 5, "impressions": 100, "ctr": 0.05, "position": 6.0}},
            },
            {
                "row_key": "https://example.com/de/pricing",
                "title": "De Pricing",
                "url": "https://example.com/de/pricing",
                "page_type": "page",
                "sources": {"gsc_current": True},
                "decision": "refresh",
                "metrics": {"current": {"clicks": 3, "impressions": 150, "ctr": 0.02, "position": 9.0}},
            },
            {
                "row_key": "https://example.com/es/pricing",
                "title": "Es Pricing",
                "url": "https://example.com/es/pricing",
                "page_type": "page",
                "sources": {"sitemap": True},
                "decision": "wait_for_data",
                "metrics": {"current": None},
            },
        ],
    }
    portfolio_path = project_dir / "audits/content-portfolio/latest.json"
    portfolio_path.parent.mkdir(parents=True, exist_ok=True)
    portfolio_path.write_text(json.dumps(portfolio), encoding="utf-8")

    # Minimal tech audit snapshot so Crawl lens grouping can be tested too.
    run_dir = project_dir / "audits/tech-audit/runs/run-1/normalized"
    run_dir.mkdir(parents=True, exist_ok=True)
    inv_rows = [
        {"url": "https://example.com/pricing", "status_code": 200, "title": "Pricing", "indexability": {"status": "indexable", "indexable": True}, "search_performance": {"clicks": 5, "impressions": 100}},
        {"url": "https://example.com/de/pricing", "status_code": 200, "title": "Preise", "indexability": {"status": "indexable", "indexable": True}, "search_performance": {"clicks": 3, "impressions": 150}},
        {"url": "https://example.com/es/pricing", "status_code": 200, "title": "Precios", "indexability": {"status": "indexable", "indexable": True}, "search_performance": {"clicks": 0, "impressions": 0}},
    ]
    (run_dir / "inventory.jsonl").write_text("\n".join(json.dumps(r) for r in inv_rows) + "\n", encoding="utf-8")
    (run_dir / "issues.jsonl").write_text("", encoding="utf-8")
    (run_dir / "link-inventory.jsonl").write_text("", encoding="utf-8")
    snapshot = {
        "schema_version": "tech-audit-v1",
        "collection_status": "ok",
        "generated_at": NOW.isoformat(),
        "run_id": "run-1",
        "seed_url": "https://example.com",
        "summary": {"crawled_pages": 3, "pages": 3},
        "artifacts": {
            "inventory_path": "audits/tech-audit/runs/run-1/normalized/inventory.jsonl",
            "issues_path": "audits/tech-audit/runs/run-1/normalized/issues.jsonl",
            "link_inventory_path": "audits/tech-audit/runs/run-1/normalized/link-inventory.jsonl",
        },
    }
    (project_dir / "audits/tech-audit/latest.json").write_text(json.dumps(snapshot), encoding="utf-8")

    app = create_app(projects_root=projects_root, runtime_dir=tmp_path / ".runtime/ui", frontend_dir=None, watch_files=False)
    return project_dir, TestClient(app)


def test_page_workspace_and_tech_audit_group_locales_via_query_and_api(tmp_path: Path) -> None:
    project_dir, client = _seed_multilang_project(tmp_path)

    flat = query_page_workspace(project_dir, PageWorkspaceQuery(dataset="pages", sort="impressions", direction="desc"))
    assert flat["pagination"]["total"] == 5

    grouped = query_page_workspace(
        project_dir,
        PageWorkspaceQuery(dataset="pages", sort="impressions", direction="desc", group_locales=True),
    )
    assert grouped["pagination"]["total"] == 2
    # Pricing combined impressions (250) > Home combined impressions (100)
    assert [row["url"] for row in grouped["rows"]] == ["https://example.com/pricing", "https://example.com/"]
    pricing = grouped["rows"][0]
    assert pricing["impressions"] == 100
    assert pricing["locale_totals"]["impressions"] == 250.0
    assert pricing["locale_totals"]["clicks"] == 8.0
    assert [child["url"] for child in pricing["locale_children"]] == ["https://example.com/de/pricing"]

    # Crawl lens grouping drops /es/pricing (0 clicks, 0 impressions) and nests /de/pricing under /pricing.
    crawl_grouped = query_tech_audit(project_dir, TechAuditViewQuery(dataset="pages", group_locales=True))
    assert crawl_grouped.total == 1
    assert crawl_grouped.rows[0]["url"] == "https://example.com/pricing"
    assert [c["url"] for c in crawl_grouped.rows[0]["locale_children"]] == ["https://example.com/de/pricing"]
    assert crawl_grouped.rows[0]["locale_totals"]["gsc_impressions"] == 250.0

    with client:
        res_pages = client.get("/api/v1/projects/shop/pages/view?dataset=pages&group_locales=true&sort=impressions&direction=desc")
        assert res_pages.status_code == 200
        assert res_pages.json()["pagination"]["total"] == 2
        res_crawl = client.get("/api/v1/projects/shop/tech-audit/view?dataset=pages&group_locales=true")
        assert res_crawl.status_code == 200
        assert res_crawl.json()["pagination"]["total"] == 1
