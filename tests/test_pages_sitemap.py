from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path

from seo_workbench import state
from seo_workbench.cli import main
from seo_workbench.content_portfolio import analyze_content_portfolio
from seo_workbench.pages_sitemap import collect_pages_sitemap

NOW = datetime(2026, 12, 4, 12, 0, tzinfo=timezone.utc)
HOME = "https://example.com/"
BLOGS = "https://example.com/blogs"


def _project(tmp_path: Path) -> Path:
    state.init_state("general", "Example", "https://example.com", project_dir=tmp_path / "project")
    return tmp_path / "project"


def _urlset(*urls: tuple[str, str]) -> bytes:
    nodes = "".join(
        f"<url><loc>{url}</loc>{f'<lastmod>{lastmod}</lastmod>' if lastmod else ''}</url>"
        for url, lastmod in urls
    )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        f"{nodes}</urlset>"
    ).encode()


def test_pages_sitemap_from_file_seeds_the_page_inventory(tmp_path: Path) -> None:
    project_dir = _project(tmp_path)
    sitemap_file = tmp_path / "sitemap.xml"
    sitemap_file.write_bytes(
        _urlset(
            (HOME, "2026-11-30"),
            (BLOGS, ""),
            ("https://external.example/page", ""),
        )
    )

    report, path = collect_pages_sitemap(project_dir, from_file=sitemap_file, now=NOW)

    assert report["schema_version"] == "pages-sitemap-v1"
    assert report["collection_status"] == "ok"
    assert report["count"] == 2
    assert report["source"]["kind"] == "file"
    assert [entry["url"] for entry in report["entries"]] == [HOME, BLOGS]
    assert report["entries"][0]["lastmod"] == "2026-11-30"
    assert report["mutation_performed"] is False
    if os.name != "nt":
        assert path.stat().st_mode & 0o777 == 0o600
    assert (project_dir / "audits/pages/sitemap/latest.json").is_file()

    portfolio, _ = analyze_content_portfolio(project_dir, now=NOW)
    rows = {item["url"]: item for item in portfolio["items"]}

    assert portfolio["collection_status"] == "partial"
    assert portfolio["source_status"]["sitemap"]["status"] == "ok"
    assert Path(portfolio["source"]["sitemap_path"]) == project_dir / "audits/pages/sitemap/latest.json"
    assert set(rows) == {HOME, BLOGS}
    assert rows[HOME]["sources"] == {
        "gsc_current": False,
        "gsc_previous": False,
        "technical": False,
        "content": False,
        "sitemap": True,
        "business": False,
    }
    assert rows[HOME]["metrics"]["current"] is None
    assert rows[HOME]["decision"] == "wait_for_data"
    assert rows[HOME]["signals"] == ["gsc_not_observed"]
    assert rows[HOME]["sitemap"] == {"lastmod": "2026-11-30", "sitemap_url": str(sitemap_file)}


def test_pages_sitemap_follows_index_children_and_keeps_site_scope(tmp_path: Path) -> None:
    project_dir = _project(tmp_path)
    requested: list[str] = []

    def fetcher(url: str, _timeout: float) -> dict:
        requested.append(url)
        if url == "https://example.com/sitemap-index.xml":
            body = (
                '<?xml version="1.0" encoding="UTF-8"?>'
                '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
                "<sitemap><loc>https://example.com/sitemap-0.xml</loc></sitemap>"
                "<sitemap><loc>https://other.example/sitemap.xml</loc></sitemap>"
                "</sitemapindex>"
            ).encode()
            return {"status_code": 200, "final_url": url, "body": body, "truncated": False}
        if url == "https://example.com/sitemap-0.xml":
            return {
                "status_code": 200,
                "final_url": url,
                "body": _urlset((HOME, ""), (BLOGS, ""), ("https://external.example/page", "")),
                "truncated": False,
            }
        raise AssertionError(f"unexpected sitemap fetch: {url}")

    report, _ = collect_pages_sitemap(
        project_dir,
        url="https://example.com/sitemap-index.xml",
        fetcher=fetcher,
        now=NOW,
    )

    assert requested == ["https://example.com/sitemap-index.xml", "https://example.com/sitemap-0.xml"]
    assert report["count"] == 2
    assert [entry["url"] for entry in report["entries"]] == [HOME, BLOGS]
    assert [item["type"] for item in report["sitemaps"]] == ["sitemapindex", "urlset"]


def test_pages_sitemap_invalid_xml_is_reported_without_writing_entries(tmp_path: Path) -> None:
    project_dir = _project(tmp_path)
    sitemap_file = tmp_path / "broken.xml"
    sitemap_file.write_text("<urlset><url>", encoding="utf-8")

    report, _ = collect_pages_sitemap(project_dir, from_file=sitemap_file, now=NOW)

    assert report["collection_status"] == "not_collected"
    assert report["count"] == 0
    assert report["errors"]


def test_pages_sitemap_cli_collects_and_refreshes_in_one_step(tmp_path: Path, capsys) -> None:
    project_dir = _project(tmp_path)
    sitemap_file = tmp_path / "sitemap.xml"
    sitemap_file.write_bytes(_urlset((HOME, ""), (BLOGS, "")))

    assert main(
        [
            "--project-dir",
            str(project_dir),
            "pages",
            "sitemap",
            "collect",
            "--from-file",
            str(sitemap_file),
            "--refresh",
            "--json",
        ]
    ) == 0

    payload = json.loads(capsys.readouterr().out)
    assert payload["ok"] is True
    assert payload["count"] == 2
    assert payload["portfolio"]["count"] == 2
    assert payload["portfolio"]["source_status"]["sitemap"]["status"] == "ok"
    assert (project_dir / "audits/content-portfolio/latest.json").is_file()
