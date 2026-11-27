---
name: page-audit
description: Review one page's technical SEO, content quality, competitive position or metadata. Select the relevant scope and reuse adequate existing page and research evidence.
---

# Page Audit

Audit a single URL cleanly by matching depth to the actual request instead of running heavyweight SERP loops on narrow checks.

## 1. Scope Modes (Pick What Fits)

- **Metadata only**: Read [metadata writing](references/metadata-writing.md) and return factual checks + concrete `<title>` / meta description options.
- **Technical/on-page only**: Inspect Workbench raw/rendered HTML, canonical/robots, schema, images, and CrUX using [the single-page checklist](references/claude-seo/single-page-checks.md) + `schema`/`images`—skip competitor SERP research unless requested.
- **Existing article refresh**: Read [existing-page review](references/existing-page-review.md) before deciding rewrite vs refresh.
- **Completed draft assessment**: Read [content assessment](references/content-assessment.md).
- **Full competitive content & page audit**: Follow Section 2 + [seven-dimensions.md](references/seven-dimensions.md). For multi-page/site issues, route to [site-audit](../site-audit/SKILL.md).

## 2. Full Audit Workflow

1. **Read & classify**: Inspect rendered page evidence (`title`, `H1`, headings, schema, internal links, dates, author attribution) and infer primary keyword/intent. If live fetch is unavailable, audit supplied page copy and flag missing rendered signals once cleanly.
2. **Research SERP (if competitive scope)**: Reuse current research or inspect top results via [source verification](../write-content/references/fact-checking.md) for format, depth, E-E-A-T, and missing topics.
3. **Evaluate & extract gaps**: Apply [seven-dimensions.md](references/seven-dimensions.md), consulting only needed bundled refs: `eeat-scoring-rubric-compact.md`, `semantic-entity-checklist.md`, and `content-types-audit-summary.md` (ignore fixed word-count quotas, retired HowTo/FAQ promises, or vendor factor weights in older notes).
4. **Output concrete rewrites**: Weight priorities by GSC impressions/traffic if present (else template prominence + defect severity). Deliver **Content Identity**, **Semantic Gaps**, **Top 5 Quick Wins**, **Strategic Improvements**, and ready-to-paste **Title / Meta / H1 / Opening Rewrites**.
