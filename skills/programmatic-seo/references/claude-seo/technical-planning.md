---
name: seo-programmatic
description: >
  Programmatic SEO planning and analysis for pages generated at scale from data
  sources. Covers template engines, URL patterns, internal linking automation,
  thin content safeguards, and index bloat prevention. Use when user says
  "programmatic SEO", "pages at scale", "dynamic pages", "template pages",
  "generated pages", or "data-driven SEO".
user-invokable: true
argument-hint: "[url or plan]"
license: MIT
metadata:
  author: AgriciDaniel
  version: "1.9.6"
  category: seo
---

## Workbench reference context

Preserved source method for [programmatic-seo](../../SKILL.md). Read relevant sections for the current question; the canonical entrypoint governs scope and Workbench execution. Original slash commands, agent names and scripts describe the source environment.

# Programmatic SEO Analysis & Planning

Build and audit SEO pages generated at scale from structured data sources.
Enforces quality gates to prevent thin content penalties and index bloat.

## Data Source Assessment

Evaluate the data powering programmatic pages:
- **CSV/JSON files**: Row count, column uniqueness, missing values
- **API endpoints**: Response structure, data freshness, rate limits
- **Database queries**: Record count, field completeness, update frequency
- Data quality checks:
  - Each record must have enough unique attributes to generate distinct content
  - Flag duplicate or near-duplicate records (>80% field overlap)
  - Verify data freshness; stale data produces stale pages

## Template Engine Planning

Design templates that produce unique, valuable pages:
- **Variable injection points**: Title, H1, body sections, meta description, schema
- **Content blocks**: Static (shared across pages) vs dynamic (unique per page)
- **Conditional logic**: Show/hide sections based on data availability
- **Supplementary content**: Related items, contextual tips, user-generated content
- Template review checklist:
  - Each page must read as a standalone, valuable resource
  - No "mad-libs" patterns (just swapping city/product names in identical text)
  - Dynamic sections must add genuine information, not just keyword variations

## URL Pattern Strategy

### Common Patterns
- `/tools/[tool-name]`: Tool/product directory pages
- `/[city]/[service]`: Location + service pages
- `/integrations/[platform]`: Integration landing pages
- `/glossary/[term]`: Definition/reference pages
- `/templates/[template-name]`: Downloadable template pages

### URL Rules
- Lowercase, hyphenated slugs derived from data
- Logical hierarchy reflecting site architecture
- No duplicate slugs; enforce uniqueness at generation time
- Keep URLs under 100 characters
- No query parameters for primary content URLs
- Consistent trailing slash usage (match existing site pattern)

## Internal Linking Automation

- **Hub/spoke model**: Category hub pages linking to individual programmatic pages
- **Related items**: Auto-link to 3-5 related pages based on data attributes
- **Breadcrumbs**: Generate BreadcrumbList schema from URL hierarchy
- **Cross-linking**: Link between programmatic pages sharing attributes (same category, same city, same feature)
- **Anchor text**: Use descriptive, varied anchor text. Avoid exact-match keyword repetition
- Link coverage: connect relevant related pages where they help the reader; check real destinations and avoid per-word quotas

## Thin Content & Rollout Safeguards

### Quality & Rollout Risk Checks

| Signal | Threshold / Condition | Practical Guidance |
|--------|-----------------------|--------------------|
| Pages lacking differentiated data | Template swap with low unique substance | Flag thin-content / scaled-abuse risk; add proprietary specs, insights, or conditional sections before indexing |
| Large batch without pilot | 100+ new template pages at once | Advise rolling out a smaller pilot batch (e.g., 20–50 representative pages), checking indexation/engagement for 2–4 weeks, and spot-checking ~5–10% of records before full release |
| Sparse record utility | Page lacks standalone answers or useful data | Judge by whether the page solves an isolated query independently (consolidate or `noindex` empty rows rather than enforcing an arbitrary word-count quota) |

### Scaled Content Abuse: Enforcement Context (2025-2026)

Google's Scaled Content Abuse policy (and 2025 enforcement waves targeting automated low-value template farms) focuses on whether pages exist primarily to manipulate search rather than serve users:

- **Substantive uniqueness**: Ensure pages differ in actual data, comparisons, examples, or conditional logic rather than swapping city/keyword strings.
- **Sample verification**: Spot-check representative generated pages (~5–10% sample) before full rollout.
- **Progressive rollout**: Release larger sets in measured batches (monitor GSC indexing and impressions before expanding) and warn clearly if launching hundreds of unreviewed pages at once.
- **Standalone value test**: Each page should pass: "Would this page be worth publishing even if no other similar pages existed?"
- **Site reputation abuse**: Publishing thin third-party/affiliate templates under an unrelated high-authority domain triggers manual/algorithmic scrutiny.

### Safe Programmatic Pages (Strong Fit)
✅ Integration pages (real setup docs, API details, screenshots)
✅ Template/tool pages (downloadable assets, usage instructions)
✅ Glossary pages (substantive standalone definitions with examples and related terms)
✅ Product pages (unique specs, reviews, comparison data)
✅ Data-driven pages (unique statistics, charts, analysis per record)

### Penalty Risk (Avoid)
❌ Location pages with only city name swapped in identical text
❌ "Best [tool] for [industry]" without industry-specific value
❌ "[Competitor] alternative" without real comparison data
❌ AI-generated template batches with no unique data source or verification
❌ Pages dominated by repetitive boilerplate lacking user utility

## Canonical Strategy

- Every programmatic page should carry a self-referencing canonical tag matching its final URL
- Parameter variations (sort, filter) canonicalize to the base URL when indexation isn't intended
- Paginated series: keep sequential pages crawlable with self-referencing canonicals (do not rely on `rel=next/prev` as an indexing signal)
- If programmatic pages overlap with manual pages, prefer one canonical owner
- Avoid cross-domain canonicals unless intentionally syndicating

## Sitemap Integration

- Auto-generate sitemap entries for indexable programmatic pages
- Split at 50,000 URLs per sitemap file (protocol limit) and use a sitemap index when needed
- `<lastmod>` reflects actual data update timestamp (not build/generation time)
- Exclude noindexed programmatic pages from sitemap and reference the sitemap in `robots.txt`

## Index Bloat Prevention

- **Noindex low-value variations**: Pages lacking meaningful data or standalone demand
- **Pagination**: Ensure reachable paginated links without indexing redundant sorted/filtered views
- **Faceted navigation**: Canonicalize or block non-valuable parameter permutations from wasting crawl budget on >10k-page sites
- **Thin page consolidation**: Merge sparse records into stronger category/hub pages
- **Regular audits**: Compare intended vs. indexed URLs in GSC

## Output

### Programmatic SEO Assessment

| Category | Status | Key Findings / Limits |
|----------|--------|-----------------------|
| Data Quality | Confirmed Pass / Needs Work / Unobserved | ... |
| Template Differentiation | Confirmed Pass / Needs Work / Unobserved | ... |
| URL & Canonical Strategy | Confirmed Pass / Needs Work / Unobserved | ... |
| Internal Linking | Confirmed Pass / Needs Work / Unobserved | ... |
| Thin Content & Index Risk | Confirmed Pass / Needs Work / Unobserved | ... |

### Prioritized Actions (Critical > High > Medium > Low)
- Data enrichment & deduplication fixes
- Conditional template logic & boilerplate reduction
- Canonical, noindex, and pilot rollout adjustments

## Error Handling

| Scenario | Action |
|----------|--------|
| URL unreachable | Report connection error with status code. Suggest verifying URL accessibility and checking for authentication requirements. |
| No programmatic pages detected | Inform user that no template-generated or data-driven page patterns were found. Suggest checking if pages use client-side rendering or if the URL points to the correct section. |
| Thin content threshold exceeded | Trigger quality gate warning. Report the unique content percentage and flag pages below 40% uniqueness. Require user acknowledgment before proceeding. |
| Quality gate violation | Halt analysis at the HARD STOP threshold (500+ pages without justification or <30% unique content). Present findings and require explicit user approval to continue. |
