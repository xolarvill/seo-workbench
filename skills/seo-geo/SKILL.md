---
name: seo-geo
description: Diagnose a page's AI-search access, answer usefulness and brand-fact consistency from observed evidence. Use for AI crawler or page-level GEO questions; use ai-prompt-research to discover questions and ai-visibility-audit to audit brand visibility across actual answers.
user-invokable: true
license: MIT
---

# AI search page diagnosis

Establish the page, user job, platform/market and decision served. Reuse project context and eligible raw/rendered observations through [Workbench operations](../seo/references/workbench-operations.md).

## Choose the task

- Question discovery or selecting an observation set: [ai-prompt-research](../ai-prompt-research/SKILL.md).
- Brand recommendations, mentions and cited sources across observed answers: [ai-visibility-audit](../ai-visibility-audit/SKILL.md).
- This page's access, content or factual diagnosis: continue here. For a broad market comparison use [competitive-landscape](../competitive-landscape/SKILL.md).

A direct page review does not require running all three methods.

## Inspect actual access

Use eligible page, `robots.txt`, and rendered evidence, noting status, final URL, date, and access condition. Distinguish training crawlers, search crawlers, and user-triggered retrieval when checking directives; do not treat a missing `llms.txt` as a defect or recommend allowing every crawler blindly. If a fetch was challenged or failed, flag it briefly and focus recommendations on confirmed access or supplied page content.

## Inspect the answer and facts

Read the main content and, when available, the prompt/answer and cited alternatives. Check whether the page answers the user's job with accurate, self-contained facts, useful examples, visible pricing/policies, and supporting sources; inspect headings, internal links, and rendered parity where they affect retrieval.

Use [reader-experience-review](../reader-experience-review/SKILL.md) during authorized drafting—do not enforce a universal answer length, citation percentage, readiness score, or fixed passage formula. Compare dated official product/policy pages for brand-fact conflicts and flag mismatches to the owner.

## Deliver

Give the prioritized page diagnosis, concrete edits, and brief uncertainty/scope note (separating confirmed access/content issues from directional visibility hypotheses). Never invent AI demand or citation numbers.

For comparable answer observations retain [citation research](references/citation-research.md) as the shared evidence format; discovery is owned by ai-prompt-research and interpretation by ai-visibility-audit.

Original claude-seo provenance remains in [source inventory](../../docs/skill-sources.json); the current evidence-led adaptation and selected every-app methods are recorded in [adoptions](../../docs/skill-upstream-adoptions.json).
