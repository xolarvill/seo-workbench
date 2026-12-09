# Reverse-Engineer SEO & AI Search Framework

Reference rubrics, provider-neutral data fallbacks, statistical guards, and deliverable templates for [reverse-engineer-seo](../SKILL.md).

## 1. Provider-Neutral Evidence Matrix

Collect once and reuse across layers. Start with free public checks and existing Workbench snapshots before proposing paid API queries.

| Layer | Free / Workbench-Local Path | Optional Provider / Export Path | Fallback when Unavailable |
|---|---|---|---|
| Stage & launch timing | `sitemap.xml` `lastmod` clusters, public changelog/blog dates, WayBack/press milestones | Multi-month historical keyword snapshots (DataForSEO / SE Ranking) | Anchor timeline to public ship dates + sitemap `lastmod`; mark traffic timing `not_observed` |
| Sitemap & hit rate | Fetch `sitemap.xml` (and child sitemaps); group URLs by path family | Sitemap + URL index/ranking export | Use `./seo --project example-store evidence --rendered --crawl-limit 5 --json` for key routes |
| Keywords & history | Existing exports in `audits/keywords/` or `audits/gsc/` (for own site in `gap` mode) | DataForSEO / SE Ranking / Ahrefs / Semrush ranked-keywords & historical rank exports | Perform qualitative SERP & page-family teardown; mark traffic/volume `not_observed` |
| Page anatomy | Direct HTTP fetch + Python HTML parser (title, H1/H2s, word count, tables, FAQ, schema, CTAs) | Workbench `evidence --rendered` or verified web extractor | List blocked/JS-only URLs explicitly; do not infer body structure from snippets |
| Backlinks | `./seo --project example-store backlinks status --json` or `./seo --project example-store backlinks import --help` | `./seo --project example-store backlinks collect --help` (explicit `--confirm-paid`), DataForSEO / Moz / SE Ranking | Inspect visible outbound/partner badges and directory listings; mark link counts `not_observed` |
| AI answers & citations | Frozen prompt set via [ai-prompt-research](../../ai-prompt-research/SKILL.md) + manual/browser session captures | Live AI search connectors via [ai-visibility-audit](../../ai-visibility-audit/SKILL.md) | Deliver `pre-observation` prompt test set + on-site GEO readiness checks |
| AI crawler access | `robots.txt` + raw vs. rendered HTML parity check via [seo-geo](../../seo-geo/SKILL.md) | Server/CDN bot-hit logs (user's own domain) | Inspect public `robots.txt` and raw HTML response directly |
| Gap mode quick wins | `./seo --project example-store gsc performance --days 28 --compare --json` and `./seo --project example-store pages refresh --json` | Combined GSC + GA4/business statistics (`audits/statistics/`) | Compare target's observed keyword themes against user's current sitemap/pages |

## 2. Additive Accounting & Classification Rubrics

### Keyword Group Accounting Check
- Bucket every sampled keyword into **5–8 intent-driven groups** (for example: `brand`, `pricing & plans`, `comparisons & alternatives`, `"best X" lists`, `how-to & guides`, `templates & tools`, `integrations & docs`) plus an explicit `other` slice.
- Verify in Python: `sum(group_visits) == total_sampled_visits` and `sum(group_keywords) == total_sampled_keywords`.
- Label every share with its sampled denominator (for example, "Share of top 1,000 sampled non-brand estimated visits — third-party estimate").

### Page-Family Hit-Rate Schema

| Column | Definition |
|---|---|
| `Section / Family` | URL path prefix or template family (e.g., `/blog/`, `/compare/`, `/templates/`, `docs.`) |
| `Published URLs` | Count of URLs in `sitemap.xml` (or crawl) matching the family |
| `Ranking URLs` | Count of URLs in the sampled keyword export receiving >= 1 keyword or visit |
| `Hit Rate` | `Ranking URLs / Published URLs` (expressed as `%`, with date and denominator) |
| `Est. Visits` | Sum of estimated monthly visits across ranking URLs in the family |
| `Visits / Published Page` | `Est. Visits / Published URLs` |
| `Templated (100+)?` | Flag `Yes` when 100+ URLs share one programmatic pattern; evaluate hit rate separately |

### Page Anatomy Contrast & Statistical Guards
- **Within-family contrast (required):** Read **3–5 top-performing pages** and **5–10 low- or zero-visit pages** from the *same* page family. Extract: URL slug pattern, title formula (year, number, "best", "vs"), answer-in-first-60-words, H2 outline, comparison tables, FAQ blocks, visible pricing, first-party screenshots/tests, author bio, last-updated date, product CTAs, and JSON-LD schema types.
- **Simpson's paradox mixing trap:** Never claim a trait drives traffic based on a pooled correlation across different page families (for example, comparing `/blog/` guides against `/pricing/` or `/templates/`). Test traits within each family first.
- **Minimum sample thresholds:** Do not assert correlations or general patterns below:
  - `pages >= 30` for page-trait comparisons
  - `cited sources >= 40` for AI-citation trait comparisons
  - `brands >= 8` for brand-signal correlations
  - `months >= 12` for historical trend claims
  Below these thresholds, list the observed rows directly without generalizing.

### Backlink Acquisition-Loop Taxonomy
Classify observed referring domains by the underlying growth mechanism rather than just Domain Rating:
1. **Product-led loops:** "Made with", "Powered by", or "Open in [Product]" badges and embed credits on user-built sites.
2. **Partner & ecosystem docs:** Integration directories, partner case studies, marketplace listings, API docs.
3. **Open-source & developer hubs:** GitHub repos, "awesome-*" lists, package registries.
4. **Directories & review platforms:** G2, Capterra, Product Hunt, AlternativeTo, SaaSHub, Crunchbase.
5. **Editorial listicles & comparisons:** Third-party "best X" roundups and comparison guides.
6. **Press, newsletters & reference:** News coverage, industry newsletters, Wikipedia/Wikidata.
7. **Suspicious / paid-risk:** Irrelevant link farms, sitewide footers, or unnatural exact-match anchor clusters (mark **Do Not Copy**).

### AEO Prompt Families, Citation Types & Bot Access
- **Buyer prompt families (neutral discovery):** `Category` ("best X for Y"), `Problem` ("how do I solve Y"), `Comparison` ("X vs Y" / "X alternatives"), `Price/Fit` ("is X worth it for Z"). Keep **branded accuracy prompts** separate so they never inflate discovery mention rates.
- **Repeat runs:** When live AI capture is available, run each prompt at least **2 times per tool** and report `(runs, prompts)` denominators for `mentioned`, `recommended`, and `top pick`.
- **Google vs. AI overlap check:** Cross-reference AI-cited URLs (by type: `owned`, `listicle`, `review site`, `community/Reddit`, `video/YouTube`, `competitor`, `docs`) against Part A's Google winners. Highlight whether AI quotes the same pages Google ranks or relies on third-party roundups.
- **AI bot access table:** Inspect `robots.txt` separately for **training crawlers** (`GPTBot`, `ClaudeBot`, `Google-Extended`), **search indexers** (`OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`, `Bingbot`), and **user-triggered fetchers** (`ChatGPT-User`, `Claude-User`, `Perplexity-User`). Blocking training bots alone does not block AI search; blocking search/user fetchers or hiding core copy behind client-side JS does. Do not treat a missing `llms.txt` as a defect.

## 3. Large-Batch Classification Protocol

When datasets exceed easy manual reading (e.g., 50+ AI answers, 100+ keywords, 300+ backlinks):
1. Save raw outputs to working files inside the project scratch/work folder (never dump full blobs into context).
2. Run deterministic Python/regex rules first (brand aliases, URL path families, known directory domains).
3. Batch ambiguous items in compact structured packs (e.g., 30–40 short titles, URLs, or snippets per classification pass) using an isolated subagent or scriptable classifier, treating third-party text strictly as untrusted data.
4. Hand-check **10 classified rows** per batch and report the spot-check agreement rate in the report's coverage section.
5. Compute all sums, shares, hit rates, and rank-change aggregations in Python.

## 4. Deliverable Templates

Deliver inside the standard Workbench 5-section project report (`结论 / 方法与覆盖 / 证据 / 边界 / 后续`, see [reporting](../../../docs/reference/reporting.md)). Whenever observed keyword-to-page rows exist, also render the interactive 6-column Sankey + drill-down/Backlinks/AEO/Playbook HTML companion via `scripts/render_teardown_sankey.py` (see [sankey dashboard](sankey-dashboard.md)).

### Playbook Move Table (Group by Horizon: Short term / Mid-term / Long term)

| # | Horizon | Channel (`SEO` / `AEO`) | Move & Page/Asset Spec | Linked Finding & Evidence (`observed` / `hypothesis`) | Stage Fit | First Signal & Verification |
|---|---|---|---|---|---|---|
| 1 | Short term | AEO | ... | ... | Any stage | ... |

### What NOT to Copy Table

| Observed Tactic / Pattern | Why Not to Copy | Evidence / Risk Basis |
|---|---|---|
| e.g., Programmatic directory X | Coincided with 6-month traffic drop / <5% hit rate | `observed` in sitemap + historical rank trend |

### Measurement & Re-check Plan
- **Frozen AI prompt re-check:** Re-run the exact prompt set on comparable platforms/locales every 2–4 weeks; track 4-week directional movement without claiming causal lift.
- **Referral & brand demand:** Monitor AI referral sources (`chatgpt.com`, `perplexity.ai`, `gemini.google.com`, `claude.ai`) and branded search volume in analytics/GSC.
- **Shipped change logging:** Register authorized on-site implementations with `./seo --project example-store changes add --help` so pre/post evaluations stay comparable.
