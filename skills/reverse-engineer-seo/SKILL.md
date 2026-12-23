---
name: reverse-engineer-seo
description: Teardown a site's Google SEO and AI search (AEO/GEO) acquisition—historical traffic trajectory, keyword-to-page layers, page anatomy, backlink loops, AI citations, and a stage-calibrated playbook.
---

# Reverse-engineer a site's SEO and AI search

Peel a target domain's Google Search and AI answer presence layer by layer, explain what actually drives acquisition, and deliver a stage-calibrated playbook. A named target domain is enough; the user's own site is optional unless running in `gap` mode.

Read the active project's market, goals, and existing research first. See [teardown framework](references/teardown-framework.md) for evidence fallbacks, additive accounting tables, statistical guards, and deliverable templates, [sankey dashboard](references/sankey-dashboard.md) for the interactive HTML flow companion, and [source notes](references/source-notes.md) for upstream credit and boundaries.

## Run modes

| Mode | When to use | Scope covered |
|---|---|---|
| `full` (default) | "Reverse-engineer X's SEO", full acquisition teardown | Stage context + Google SEO + AI search (AEO/GEO) + Playbook |
| `seo` | "How does X get Google traffic?" | Stage context + Google SEO + Playbook |
| `aeo` | "Why does AI recommend X?" / AI citation teardown | AI search (AEO/GEO) + Playbook |
| `gap` | User provides their own domain or active project | Full teardown plus "You vs. Target" gap rows at every layer |

## Operating and evidence rules

- **Provider-neutral evidence hierarchy:** Start with free public evidence (`sitemap.xml`, `robots.txt`, representative raw HTML) and existing Workbench artifacts (`./seo --project example-store backlinks status --json`, `./seo --project example-store gsc performance --days 28 --compare --json`, `./seo --project example-store pages refresh --json`, `./seo --project example-store evidence --rendered --crawl-limit 5 --json`). Use supplied CSV/JSON exports or authorized connectors via [provider selection](../seo-dataforseo/SKILL.md) and [backlinks](../backlinks/SKILL.md); paid calls require explicit confirmation. When provider exports are absent, deliver a qualitative teardown with explicit `not_observed` gaps instead of inventing metrics.
- **Plain language and honest labels:** Write for an operator, not an acronym glossary—avoid unexplained `ETV`, `RD`, `KD`, `pos`, or `rho` in deliverables. State what every number counts and its denominator, label third-party traffic/volume figures as estimates once per table, and distinguish `observed` (linked to a source or page), `hypothesis` (state basis), and `not_observed` (never zero).
- **Additive accounting in code:** Compute sums, shares, hit rates, and comparisons in Python/scripts on saved tables rather than eyeballing. Every layer must reconcile to its sampled denominator (include an explicit `other` slice instead of dropping rows).
- **Correlation ≠ cause and 6-month drop warning:** Never recommend copying a tactic that coincides with a major traffic drop in the last 6 months—flag it as a warning. Enforce minimum sample counts (`pages >= 30`, `cited sources >= 40`, `brands >= 8`, `months >= 12`) before stating pattern correlations, and check within each page family first to avoid pooled Simpson's paradox traps.
- **Batch hygiene and human-approval boundary:** For large sets (50+ AI answers, 100+ URLs or backlinks), save raw exports to working files, classify deterministically first (optionally batch-classifying ambiguous rows and spot-checking 10 rows), and report only summarized tables. Never create accounts, copy competitor prose, auto-outreach, or auto-post.

## Stage and timing context

Before judging tactics, determine **when** the target started investing in SEO and **when** key sections inflected (using historical ranking snapshots, `sitemap.xml` `lastmod` clusters, and public growth milestones when available). Separate early-stage traction moves from mature-brand moats so a smaller site does not blindly copy late-stage plays that depend on existing brand demand or authority.

## Part A — Google SEO (layer by layer)

1. **Trajectory and concentration:** Record estimated monthly visits, 12-month direction, any 6-month drop warning, and top 1/3/10 page traffic concentration. Record provider, market, observation date, and limits.
2. **Brand vs. non-brand split:** Separate branded queries (brand name, misspellings, legacy names, `brand + login/pricing`) from non-brand queries with explicit sampled denominators.
3. **Additive keyword groups:** Bucket sampled keywords into 5–8 intent-based groups plus `other` (reconciling to 100% of the sampled denominator). Flag rank 4–20 near-wins; in `gap` mode, highlight keywords where the target ranks top 10 and the user is outside top 20.
4. **Page families and sitemap hit rate:** Map keyword groups to URL path families (`/blog/`, `/compare/`, `/templates/`, `/integrations/`, docs, pricing). Pair ranking URL counts against published URLs from `sitemap.xml` (`hit rate = ranking_urls / published_urls`, plus visits per page), and flag templated/programmatic families of 100+ URLs with low hit rates.
5. **Winners vs. low-visit page anatomy contrast:** Read 3–5 top-performing pages AND 5–10 low/zero-visit pages *from the same page family*. Extract the page formula (URL pattern, title formula, opening answer, H2 structure, tables, FAQ, pricing/proof, CTAs, schema) and test which traits separate winners from losers inside the family rather than across mixed templates.
6. **Recent momentum and pruning:** Identify newly launched sections, gaining vs. losing pages (from rank-change fields or multi-month snapshots), pruning patterns (keyword count falling while visits hold/rise), and concurrent off-SEO pushes.
7. **Backlink acquisition loops and linked assets:** Classify observed linking domains by acquisition mechanism—product-led badges (`Made with` / `Powered by`), partner/integration pages, GitHub/open-source, press/newsletters/wiki, directories/review sites, editorial listicles, and suspicious/paid-risk—and map top linked destination pages.

## Part B — AI search (AEO/GEO)

Compose with [ai-prompt-research](../ai-prompt-research/SKILL.md), [ai-visibility-audit](../ai-visibility-audit/SKILL.md), and [seo-geo](../seo-geo/SKILL.md):

1. **Grounded buyer prompts:** Build prompts across 4 buyer families (`Category`, `Problem`, `Comparison`, `Price/Fit`), keeping neutral discovery prompts separate from branded accuracy checks. When live capture is available, run at least twice per AI tool and report exact run counts and denominators.
2. **Share of voice and recommendation order:** Report mentioned rate, recommended rate, and top-pick frequency per AI tool against 3–5 rivals. Note that external AI referral visits are `not_observed` without the target's analytics.
3. **Cited sources vs. Google winners:** Group cited URLs by source type (`owned`, third-party "best X" listicles, review sites, Reddit/forums, YouTube, rivals, docs). Explicitly compare against Part A: **do the pages ranking in Google match the pages AI cites?**
4. **Quoted-page anatomy, fact accuracy, and AI access:** Inspect top quoted owned and third-party pages for shared structural traits; check AI brand claims against official pricing/feature pages; verify `robots.txt` directives (separating training bots from search and user-retrieval bots) and raw-HTML parity without JavaScript. Do not treat a missing `llms.txt` as a defect.

## Part C — Stage-calibrated playbook, Do-Not-Copy, and measurement

- **Horizon-grouped playbook (6–10 moves):** Organize transferable actions into **Short term**, **Mid-term**, and **Long term**. Each move includes its `SEO`/`AEO` tag, linked observed finding, stage fit (`any stage`, `early best bet`, `growing+`, `mature brand only`), evidence label (`observed` vs. `hypothesis`), first signal it works, and concrete execution spec.
- **What NOT to copy:** Explicitly list tactics tied to a recent traffic drop, brand-only advantages, low-hit-rate programmatic bloat, and risky/paid link patterns.
- **Optional human-reviewable off-site queues:** Hand off ranking/cited Reddit discussions to [reddit-serp](../reddit-serp/SKILL.md) and third-party listicle/outreach candidates to [linkbuilding](../linkbuilding/SKILL.md)—drafts only, never auto-send or auto-post.
- **Gap mode quick wins & measurement:** When the user's project has GSC, check rank 4–20 and CTR-drop queries (`./seo --project example-store gsc performance --days 28 --compare --json`). Define a re-check schedule for frozen AI prompts, AI referral analytics, crawler logs, and log any shipped site changes via `./seo --project example-store changes add --help`.

## Delivery and hand-offs

Deliver the teardown in the standard Workbench 5-section project report (`结论 / 方法与覆盖 / 证据 / 边界 / 后续`, see [reporting](../../docs/reference/reporting.md)) using plain-language tables and exact verified URLs. Because teardowns are table-heavy, default to a self-contained HTML report (`projects/<id>/reports/YYYYMMDD_content_teardown.html`) per [HTML-first rich reports](../../docs/reference/rich-reports.md); a Markdown companion is optional. Whenever observed keyword-to-page visit rows are available, also generate the self-contained 6-column interactive Sankey HTML dashboard via `.venv/bin/python scripts/render_teardown_sankey.py` (see [sankey dashboard](references/sankey-dashboard.md)); when keyword data is `not_observed`, skip the Sankey rather than fabricating flows. Hand chosen keywords to [keyword-research](../keyword-research/SKILL.md), multi-competitor comparisons to [competitive-landscape](../competitive-landscape/SKILL.md), AEO/GEO execution to [ai-visibility-audit](../ai-visibility-audit/SKILL.md) and [seo-geo](../seo-geo/SKILL.md), backlink deep-dives to [backlinks](../backlinks/SKILL.md), and roadmap sequencing to [seo-plan](../seo-plan/SKILL.md).

Original `every-app` provenance remains recorded in [the adoption ledger](../../docs/skill-upstream-adoptions.json).
