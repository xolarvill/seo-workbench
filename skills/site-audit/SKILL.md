---
name: site-audit
description: Use when diagnosing SEO across a website or multiple page templates, reviewing site-wide evidence, or deciding which specialist checks a full-site audit needs. Use page-audit for a single URL and technical-audit for a technical-only investigation.
---

# Site Audit

Coordinate a site-wide diagnosis from the current project's context, page inventory and available evidence. Read the repository and project AGENTS, then choose the relevant methods from the shared skill index.

## Establish scope and evidence

Identify the project, canonical host, markets, page types, business objective and requested review depth. Locate existing context, decisions, page inventories and current audit pointers before requesting inputs or collecting more data.

Record observation dates, source coverage and collection status. Reuse applicable evidence. A representative sample does not establish full-site coverage, and an unobserved page is not evidence of absence or zero traffic.

## Build the diagnosis

1. Reconcile the supplied inventory with eligible crawl, sitemap, GSC and content observations; keep their coverage distinguishable.
2. Use [technical-audit](../technical-audit/SKILL.md) for technical findings and [sitemap](../sitemap/SKILL.md) for coverage. Use [headless-precheck](../headless-precheck/SKILL.md) where raw/rendered parity matters.
3. Use [page-audit](../page-audit/SKILL.md) for representative pages and [eeat-audit](../eeat-audit/SKILL.md) where credibility or content evidence is the question.
4. Add schema, images, ecommerce, hreflang, local, backlinks or other specialist methods only when the site and task warrant them. The shared index supplies their canonical paths.
5. Prioritize supported findings by affected pages, user/business consequence and evidence quality. Keep technical defects, content opportunities and measurement gaps distinguishable; do not substitute a blended health score for their evidence.

Performance verdicts follow CrUX field evidence. Lighthouse and crawler timings support diagnosis. Statistical comparisons follow the project's comparable-window and measurement-regime rules.

## Prioritize with four-tier triage

Order findings into four actionable tiers rather than opening with a synthetic 0–100 health score, and keep uncollected coverage separate from observed defects:

- **FATAL:** Blocks crawling, indexing, or rendering of a revenue/money page (for example, default-deny `robots.txt` rules blocking search/AI crawlers, accidental `noindex`, catch-all soft 404s, or broken canonicals on money pages). Clear or escalate this tier first before spending effort below it.
- **REVENUE:** Page is indexable, but cannot rank or convert (for example, JS-only pricing or specs invisible in raw HTML, severe search-intent/page-type mismatch, orphan money pages lacking contextual internal links, or broken lead/checkout entry). Prioritize immediately behind `FATAL`.
- **COMPOUNDING:** Authority, topic coverage, contextual internal-link equity, AI search visibility, and backlink gaps. Plan with an owner and a concrete first step.
- **FLUFF:** Missing alt text on non-critical visuals, minor meta length tweaks, heading-order nits, or low-impact schema warnings. Record concisely at the bottom; do not spend work here while `FATAL` or `REVENUE` issues remain open.

## Workbench operations and deliverable

For an evidence review or planning-only request, read existing artifacts. When collection is in scope, choose explicit project-scoped operations using `./seo --help` and command-specific help. This method does not install an upstream executor or assign a default crawl size.

Keep the chosen scope, methods, evidence pointers, findings and uncovered areas in the existing project deliverable, following the project's report conventions. A proposal remains a proposal until the corresponding authorized operation is completed and verified.

## Supporting methods

- [SEO Machine audit framework](references/seo-machine-audit.md): consult for business context, crawl/indexation, content and authority questions relevant to this site.
- [Claude SEO audit coverage](references/claude-seo-audit.md): consult for page-type and specialty coverage. Its original scripts, crawl settings and orchestration are preserved source material.

Source mappings and licenses are recorded in [the provenance reference](../../docs/skill-sources.md).

For an audit that must choose the next investment, read [opportunity selection](references/opportunity-selection.md): compare serious candidates and explain why the leading action beats the strongest alternative.
