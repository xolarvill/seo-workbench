---
name: seo-competitor-pages
description: Design SEO URLs, hub links, and eligible schema for comparison/alternatives pages. Buyer framing belongs to competitor-alternatives.
user-invokable: true
argument-hint: '[url or generate] [competitor]'
license: MIT
metadata:
  author: AgriciDaniel
  original_author: Matej Marjanovic (Pro Hub Challenge)
  version: 1.9.6
  category: seo
---

# SEO Structure for Comparison & Alternatives Pages

Design crawlable URLs, hub internal links, feature matrices, and eligible Schema.org markup for `"X vs Y"`, `"Alternatives to X"`, and `"Best [Category]"` pages. Delegate positioning, switching triggers, and buyer persuasion framing to [competitor-alternatives](../competitor-alternatives/SKILL.md).

## 1. Page Formats, Titles & Architecture

- **Formats**: `[A] vs [B]` (head-to-head), `[Product] Alternatives` (switcher listicle), `Best [Category] [Year]` (criteria-based roundup), and multi-product comparison matrix.
- **On-page SEO**: Match search intent cleanly in URLs (`/compare/a-vs-b/`, `/alternatives/competitor/`), `<title>`, and H1; include a quick verdict summary above the fold, feature matrix with check dates, pricing nuances, and cross-links between related comparisons and product pages (`Home > Comparisons > [Page]`).

## 2. Verifiable Schema & Fairness Guardrails

- Validate visible facts before emitting JSON-LD via [schema](../schema/SKILL.md):
  - `Product` or `SoftwareApplication` for product comparisons (never fabricate `AggregateRating`—only mark up genuine visible ratings).
  - `ItemList` for ranked category/alternative roundups (`ListItem` positions matching page order).
- **Fact hygiene**: Label pricing/feature checks with `"as of [date]"`, mark missing competitor fields `"Not publicly confirmed"` rather than guessing, clearly disclose your own brand affiliation, and judge depth by buyer decision completeness rather than rigid word-count floors.
