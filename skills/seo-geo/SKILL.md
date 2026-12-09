---
name: seo-geo
description: Diagnose a page's AI crawler access, raw-HTML answer usefulness, and brand-fact consistency.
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

Use eligible page, `robots.txt`, and rendered evidence, noting status, final URL, date, and access condition. Distinguish training crawlers, search crawlers, and user-triggered retrieval when checking directives, and verify beyond `robots.txt` for live HTTP status, `X-Robots-Tag`, CDN/WAF bot challenges, cited `404` URLs needing redirects, and plain-text pricing/specs without JavaScript. Do not treat a missing `llms.txt` as a defect or recommend allowing every crawler blindly. If a fetch was challenged or failed, flag it briefly and focus recommendations on confirmed access or supplied page content.

## Inspect the answer and facts

Read the main content and, when available, the prompt/answer and cited alternatives. Check whether the page answers the user's job with accurate, self-contained facts, useful examples, visible pricing/policies, and supporting sources; ensure pages cited without naming the brand state the brand clearly in the opening answer, and inspect headings, internal links, and rendered parity where they affect retrieval. For developer tools or APIs (optional), verify both *discovery* and *execution*—whether a coding agent can install and run current syntax from public docs and compatibility tables alone.

Use [reader-experience-review](../reader-experience-review/SKILL.md) during authorized drafting—do not enforce a universal answer length, citation percentage, readiness score, or fixed passage formula. Compare dated official product/policy pages for brand-fact conflicts and flag mismatches to the owner.

## Deliver

Give the prioritized page diagnosis, concrete edits, and brief uncertainty/scope note (separating confirmed access/content issues from directional visibility hypotheses). Never invent AI demand or citation numbers.

For comparable answer observations retain [citation research](references/citation-research.md) as the shared evidence format; discovery is owned by ai-prompt-research and interpretation by ai-visibility-audit.

Original claude-seo provenance remains in [source inventory](../../docs/skill-sources.json); the current evidence-led adaptation and selected every-app methods are recorded in [adoptions](../../docs/skill-upstream-adoptions.json).
