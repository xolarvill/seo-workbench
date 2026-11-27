---
name: seo-content
description: Evaluate page usefulness, supporting evidence, and readability for content-focused reviews.
user-invokable: true
argument-hint: '[url]'
license: MIT
metadata:
  author: AgriciDaniel
  version: 1.9.6
  category: seo
---

# Content Quality & E-E-A-T Analysis

Evaluate page usefulness, E-E-A-T signals, readability, and AI citation readiness using Workbench evidence ([Workbench operations](../seo/references/workbench-operations.md)). Use [reader-led writing and review](../reader-experience-review/SKILL.md) as the single prose decision method—never add competing style rules or force stories into clear technical instructions.

## 1. Who, How, Why & E-E-A-T Evidence

Assess substance before author badges (full rubric in [E-E-A-T framework](../seo/references/eeat-framework.md)):
- **Who / How / Why**: Check whether responsibility fits the page type (brand accountability suits service pages; don't fail a commercial page just for lacking a blog-style author bio), whether claims rely on primary sources/first-hand methods, and whether the reader finishes their task. Never fabricate credentials, tests, quotes, or dates.
- **Signals to review**: Demonstrated **Experience** (real tests, photos, tradeoffs), **Expertise** (accurate depth), **Authoritativeness** (topical context/citations), and **Trustworthiness** (transparent limits, HTTPS, contact info, revision timestamps). Missing personal authorship or AI drafting alone does not prove low quality. Primary reference: [Google helpful content guidance](https://developers.google.com/search/docs/fundamentals/creating-helpful-content).

## 2. Length, Readability & GEO Readiness

- **Word count & keywords**: Judge depth by whether the reader has the facts, conditions, and next steps needed—never enforce word-count floors or keyword-density quotas.
- **Readability & links**: Evaluate clarity in the page's actual language (ignore English readability formulas on Chinese prose); place internal/external links wherever they substantiate claims or guide next steps without count quotas. Confirm orphan claims only with eligible site crawl coverage.
- **AI citation / GEO**: Favor direct answer blocks, clean `H1→H2→H3` structure, comparison tables, and primary attributions via [GEO writing and measurement](../write-content/references/geo-optimization.md). Consult [search eligibility](../schema/references/search-eligibility.md) before prescribing FAQPage (not a default AI citation tactic).

## 3. Outputs, Optional Inputs & Prompts

- Report **Confirmed Content Gaps**, **E-E-A-T & GEO Findings**, **Prioritized Fixes**, and **Coverage Limits** (e.g., paywalled or JS-gated text) without synthetic `Score: XX/100` templates.
- Treat missing keyword volume/intent providers cleanly as unobserved (`page text can still be reviewed directly`). Select prompt workflows from [seo-flow](../seo-flow/SKILL.md) when helpful.
