---
name: featured-snippet-optimizer
description: Restructure an answer section on a top-5 ranking page to match observed featured-snippet formats.
---

# Featured Snippet Optimizer

Capture featured snippets for pages already ranking top 5 (if ranking 6+, improve core relevance and rankings first before snippet tuning). Check first whether an AI Overview has already displaced the snippet on informational queries.

## 1. Workflow

1. **Inspect SERP & snippet holder**: Check if a featured snippet exists, which URL holds it, and its format (`paragraph`, `ordered list`, `unordered list`, or `table`). Consult [aio-vs-snippet-decision.md](references/aio-vs-snippet-decision.md) when both AIO and snippet compete.
2. **Match format to query**:
   - *What is / Who is / When* → concise `40–60 word` direct paragraph definition.
   - *How to* → `3–8` self-contained ordered steps (`action verb + sentence`).
   - *Types / Best X* → clean bullet list (`<ul>`).
   - *X vs Y / Specs* → structured comparison table (`3–6` rows, short cells).
   - Consult [query-format-matching-expanded.md](references/query-format-matching-expanded.md) for ambiguous/hybrid queries.
3. **Audit & rewrite only the target block**: Place an H2/H3 matching the query directly above the answer block, state the direct answer immediately without preamble, include the primary term naturally near the start, and keep surrounding sections untouched.
4. **Apply & wait**: Allow 2–4 weeks for reprocessing before iterating again; schema does not directly win featured snippets (use [structured-data-snippets.md](references/structured-data-snippets.md) only for rich-result eligibility). Route broader page rewrites to [improve-content](../improve-content/SKILL.md).

## 2. Bundled Templates & Source Hygiene

Load templates only when needed: [snippet-format-templates.md](references/snippet-format-templates.md), plus full section guides in `references/content-types/` (`how-to.md`, `faq-page.md`, `comparison.md`). Follow [source verification](../write-content/references/fact-checking.md) for factual claims and observed SERP evidence.
