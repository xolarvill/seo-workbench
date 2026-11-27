---
name: backlinks
description: "Backlink profile analysis: referring domains, anchor text distribution, suspicious-link review, competitor gap analysis. Uses provider exports and the Workbench DataForSEO collectors. Use when user says backlinks, link profile, referring domains, anchor text, toxic links, link gap, link building, disavow, or backlink audit."
user-invokable: true
argument-hint: "<url>"
license: MIT
compatibility: "Workbench backlink import/status and paid DataForSEO collect/gap; other providers require supplied evidence or a verified connector."
metadata:
  author: AgriciDaniel
  version: "1.9.6"
  category: seo
---

# Backlink Profile Analysis

## Choose the available evidence

Start with existing project snapshots and `./seo --project example-store backlinks status --json`. Check provider, target domain, capture date, row limits and completeness before choosing a comparison. Read [Workbench operations](../seo/references/workbench-operations.md) for current execution boundaries.

Workbench supports importing a provider export and collecting paid DataForSEO snapshots or competitor intersections. Inspect command help before collection:

```bash
./seo backlinks import --help
./seo backlinks collect --help
./seo backlinks gap --help
```

Import accepts `--from-file`, `--source`, optional `--captured-at`, and `--complete`. Mark complete only when the export actually covers the requested provider scope. Paid collection requires `--confirm-paid`; use the user's existing spending authorization and bounded row limits. Other providers, including Moz, Bing and Common Crawl, require an actual supplied dataset or an available connector. See [source selection](../seo/references/free-backlink-sources.md).

## Analysis framework

Choose the sections needed for the request and supported by the input:

1. **Profile overview:** backlinks, referring domains, follow attributes, domain concentration, and snapshot trends (preserve provider scope).
2. **Anchor distribution:** classify branded, URL, generic, exact-match, and partial-match anchors in their source-page context before flagging manipulation.
3. **Referring-domain quality:** inspect topic relevance, editorial placement, and geography where observed, keeping provider rank/spam metrics labeled with provider and scale.
4. **Suspicious-link review:** investigate sitewide placements, link farms, irrelevant mass submissions, and concentrated commercial anchors via [backlink quality](../seo/references/backlink-quality.md). Inspect representative source pages before escalation; never invent authority/toxicity scores or auto-generate disavow actions.
5. **Linked destination pages:** identify link magnets, under-linked relevant destinations, and broken linked URLs (check destination relevance before redirecting).
6. **Competitor gaps:** compare source domains within comparable coverage (shared, competitor-only, target-only) and rank outreach candidates by topic fit and attainable placement.
7. **New/lost links:** treat missing links in partial or JS-dependent captures as unverified rather than confirmed removals; compare complete same-provider snapshots when available.

## Deliverable and checks

Report source scope, key observations, prioritized link opportunities, and a brief note on any uncollected section rather than a synthetic weighted score. For actionable links, retain source URL, destination URL, anchor/rel when available, and next step. Store reports under the project's report convention when requested.
