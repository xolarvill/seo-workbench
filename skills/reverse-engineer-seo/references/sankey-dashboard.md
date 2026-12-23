# Interactive 6-Column Sankey Dashboard

Companion offline HTML generator for [reverse-engineer-seo](../SKILL.md). Produces a self-contained single-file dashboard (inline SVG + vanilla JS, zero external CDN or npm dependencies) alongside the standard 5-section project report (HTML-first per [rich reports](../../../docs/reference/rich-reports.md); Markdown companion optional).

## When to Generate

- **Generate automatically** on `full`, `seo`, or `gap` teardowns whenever observed keyword-to-page visit data is available.
- **Skip cleanly** when no keyword export is available (for example, qualitative teardowns or `aeo`-only runs without search traffic data); mark the Sankey flow as `not_observed` in the report instead of inventing synthetic numbers.

## CLI Usage

```bash
.venv/bin/python scripts/render_teardown_sankey.py \
  --input projects/<id>/reports/teardown-data.json \
  --output projects/<id>/reports/YYYYMMDD_content_teardown.html
```

To verify the renderer standalone using built-in synthetic data:

```bash
.venv/bin/python scripts/render_teardown_sankey.py --demo --output /tmp/demo-teardown.html
```

## Input JSON Schema

All top-level sections except `meta` are optional; the renderer hides tabs without data and lists `meta.not_checked` in the footer.

```json
{
  "meta": {
    "domain": "target.example",
    "date": "2026-12-09",
    "market": "US / en",
    "mode": "full",
    "headline": "One-sentence summary of the primary observed driver.",
    "estimate_note": "Third-party search volume and visit figures are estimates.",
    "not_checked": ["Perplexity repeat runs"]
  },
  "seo": {
    "summary": {
      "total_visits": 10000,
      "brand_visits": 3200,
      "non_brand_visits": 6800,
      "ranked_keywords": 250,
      "period_label": "Estimated monthly visits"
    },
    "keywords": [
      {
        "keyword": "example query",
        "visits": 420,
        "group": "Templates & tools",
        "brand": false,
        "section": "/templates",
        "url": "https://target.example/templates/example",
        "rank": 2,
        "search_volume": 1900
      }
    ],
    "sections": [
      {
        "section": "/templates",
        "published_urls": 42,
        "ranking_urls": 28,
        "visits": 4100,
        "templated_100plus": false
      }
    ]
  },
  "backlinks": {
    "referring_domains": 1240,
    "total_links": 8900,
    "nofollow_share": "34%",
    "source_types": [
      {
        "type": "Built-with badge",
        "domains": 540,
        "links": 4200,
        "example_url": "https://site.example/powered-by",
        "top_domains": [{"domain": "site.example", "links": 120}]
      }
    ],
    "by_page": [
      {
        "url": "https://target.example/",
        "domains": 780,
        "links": 5400,
        "sources": [{"domain": "site.example", "links": 120}]
      }
    ]
  },
  "aeo": {
    "runs_per_tool": 2,
    "prompt_count": 12,
    "brands": [
      {"name": "Target", "mentioned": 8, "recommended": 6, "top_pick": 4, "avg_rank": "2.1", "is_target": true}
    ],
    "cited_sources": [
      {"type": "Target own pages", "count": 9, "share": "25%", "is_owned": true}
    ],
    "google_vs_ai": [
      {"query_or_topic": "best tools", "google_winner_url": "https://target.example/blog/best", "ai_cited_url": "https://review.example/best", "match": false}
    ],
    "access_checks": [
      {"bot_or_check": "OAI-SearchBot", "status": "Allowed", "detail": "Permitted in robots.txt"}
    ]
  },
  "playbook": {
    "moves": [
      {
        "horizon": "Short term",
        "channel": "AEO",
        "move": "Add comparison table and visible pricing block",
        "fixes": "AI cites third-party summaries for pricing queries",
        "based_on": "Google vs AI mismatch",
        "evidence_status": "observed",
        "stage_fit": "Any stage",
        "first_signal": "Own URL cited on repeat runs"
      }
    ],
    "do_not_copy": [
      {"tactic": "Thin programmatic directory", "why": "Low hit rate", "basis": "observed in sitemap table"}
    ]
  }
}
```

## Guardrails

- **Additive conservation:** The renderer sums `seo.keywords` directly in Python across all 6 columns (`Google visits → Search split → Keyword groups → Top keywords → Site sections → Top pages`) and raises an error if layers do not reconcile.
- **Observed URLs only:** Only include `http://` / `https://` URLs verified in observed data; invalid schemes are stripped automatically.
- **No fabricated numbers:** Never populate `seo.keywords` with placeholder traffic estimates to force a Sankey when real keyword data is unavailable.
