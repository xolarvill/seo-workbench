"""Tests for the zero-dependency 6-column Sankey & teardown HTML generator."""

from __future__ import annotations

from collections import defaultdict
import json
import math
from pathlib import Path
import re
import subprocess
import sys

from scripts import render_teardown_sankey as rts


ROOT = Path(__file__).resolve().parents[1]


def test_sankey_additive_conservation_across_all_six_columns() -> None:
    rows = []
    # 9 non-brand groups (forces >7 group rollup to Other), >3 keywords in group_0,
    # 9 sections (forces >7 section rollup), 13 pages (forces >10 page rollup).
    for g in range(9):
        for k in range(5 if g == 0 else 2):
            rows.append(
                {
                    "keyword": f"kw_{g}_{k}",
                    "visits": 100 - g * 5 - k,
                    "group": f"Group {g}",
                    "brand": False,
                    "section": f"/sec-{g}",
                    "url": f"https://acme-builder.example/sec-{g}/page-{k}",
                    "rank": 2,
                    "search_volume": 1000,
                }
            )
    rows.append(
        {
            "keyword": "acme brand",
            "visits": 500,
            "group": "Brand",
            "brand": True,
            "section": "/",
            "url": "https://acme-builder.example/",
            "rank": 1,
            "search_volume": 2000,
        }
    )

    model = rts.build_sankey_model({"keywords": rows})
    expected_total = sum(r["visits"] for r in rows)
    assert math.isclose(model["total_visits"], expected_total)
    assert len(model["columns"]) == 6

    for col_idx, nodes in enumerate(model["columns"]):
        assert nodes, f"column {col_idx} should not be empty"
        assert math.isclose(sum(n["visits"] for n in nodes), expected_total)

    node_col = {n["id"]: n["col"] for col in model["columns"] for n in col}
    out_sum: dict[str, float] = defaultdict(float)
    in_sum: dict[str, float] = defaultdict(float)
    pair_sum: dict[tuple[int, int], float] = defaultdict(float)
    for link in model["links"]:
        sc = node_col[link["source"]]
        tc = node_col[link["target"]]
        assert tc == sc + 1
        out_sum[link["source"]] += link["visits"]
        in_sum[link["target"]] += link["visits"]
        pair_sum[(sc, tc)] += link["visits"]

    for col_idx in range(5):
        assert math.isclose(pair_sum[(col_idx, col_idx + 1)], expected_total)

    for col in model["columns"]:
        for n in col:
            if n["col"] > 0:
                assert math.isclose(in_sum[n["id"]], n["visits"])
            if n["col"] < 5:
                assert math.isclose(out_sum[n["id"]], n["visits"])

    # Verify rollups triggered cleanly.
    col2_labels = {n["label"] for n in model["columns"][2]}
    col4_labels = {n["label"] for n in model["columns"][4]}
    col5_labels = {n["label"] for n in model["columns"][5]}
    assert "Other" in col2_labels
    assert "Other sections" in col4_labels
    assert "Other pages" in col5_labels


def test_demo_html_contract_and_offline_isolation() -> None:
    html_out = rts.render_html(rts.demo_payload())

    for header in (
        "TOTAL VISITS",
        "SEARCH SPLIT",
        "KEYWORD GROUPS",
        "TOP KEYWORDS",
        "SITE SECTIONS",
        "TOP PAGES",
    ):
        assert header in html_out

    assert 'id="sankey-svg"' in html_out
    assert '<path class="sk-link"' in html_out
    assert 'id="backlinks-svg"' in html_out
    assert 'aria-label="AI cited source types"' in html_out
    assert "Stage-Calibrated Playbook" in html_out
    assert "What NOT to Copy" in html_out
    assert "const DRILLDOWN =" in html_out

    # Offline guarantee: zero external script/link CDN references.
    assert not re.search(r"<script[^>]+src=", html_out, re.IGNORECASE)
    assert "cdn.jsdelivr" not in html_out
    assert "unpkg.com" not in html_out


def test_xss_and_url_sanitization() -> None:
    payload = {
        "meta": {
            "domain": "evil.example<script>alert(1)</script>",
            "headline": "</script><img src=x onerror=alert(1)>",
            "not_checked": ["<b>raw</b>"],
        },
        "seo": {
            "keywords": [
                {
                    "keyword": "</script><script>alert(2)</script>",
                    "visits": 100,
                    "group": "Tools",
                    "brand": False,
                    "section": "/tools",
                    "url": "javascript:alert(3)",
                    "rank": 1,
                },
                {
                    "keyword": "safe query",
                    "visits": 50,
                    "group": "Tools",
                    "brand": False,
                    "section": "/tools",
                    "url": "https://safe.example/tools/a",
                    "rank": 2,
                },
            ]
        },
    }
    html_out = rts.render_html(payload)
    assert "<script>alert(1)</script>" not in html_out
    assert "<script>alert(2)</script>" not in html_out
    assert "javascript:alert(3)" not in html_out
    assert "https://safe.example/tools/a" in html_out
    assert rts.sanitize_url("javascript:alert(1)") is None
    assert rts.sanitize_url("data:text/html,hi") is None
    assert rts.sanitize_url("https://example.com/ok") == "https://example.com/ok"


def test_partial_mode_graceful_degradation() -> None:
    seo_only = {
        "meta": {
            "domain": "partial.example",
            "mode": "seo",
            "not_checked": ["AEO visibility", "Backlinks"],
        },
        "seo": {
            "keywords": [
                {
                    "keyword": "partial kw",
                    "visits": 120,
                    "group": "Guides",
                    "brand": False,
                    "section": "/guides",
                    "url": "https://partial.example/guides/a",
                    "rank": 4,
                }
            ]
        },
    }
    out_seo = rts.render_html(seo_only)
    assert 'id="sankey-svg"' in out_seo
    assert 'data-tab="backlinks"' not in out_seo
    assert 'data-tab="aeo"' not in out_seo
    assert "Not checked: AEO visibility · Backlinks" in out_seo

    empty_seo = {
        "meta": {"domain": "empty.example", "mode": "aeo"},
        "seo": {"keywords": []},
    }
    out_empty = rts.render_html(empty_seo)
    assert "Keyword-to-page visit rows were not observed" in out_empty


def test_cli_demo_generates_html_file(tmp_path: Path) -> None:
    out_file = tmp_path / "demo-sankey.html"
    proc = subprocess.run(
        [
            sys.executable,
            str(ROOT / "scripts/render_teardown_sankey.py"),
            "--demo",
            "--output",
            str(out_file),
        ],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    res = json.loads(proc.stdout)
    assert res["ok"] is True
    assert out_file.is_file()
    assert out_file.stat().st_size > 5000
