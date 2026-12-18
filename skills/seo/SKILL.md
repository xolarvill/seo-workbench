---
name: seo
description: Use when an SEO request spans several capabilities or its scope needs to be narrowed before selecting a local method. For a specific task, use its direct skill entrypoint.
---

# SEO Method Selection

For multi-step goals, consult [the scenario playbooks](../PLAYBOOKS.md) first; otherwise read [the task index](../README.md), the current project's guidance, and relevant existing artifacts. Select methods from the actual question and available evidence.

| Question | Method |
|---|---|
| Full-site or multi-template diagnosis | [site-audit](../site-audit/SKILL.md) |
| One URL's page/content/technical review | [page-audit](../page-audit/SKILL.md) |
| Technical diagnosis | [technical-audit](../technical-audit/SKILL.md) |
| Discover keyword opportunities before selecting a query | [keyword-research](../keyword-research/SKILL.md) |
| End-to-end AEO/GEO strategy / AI question & answer audits | [aeo-strategy](../aeo-strategy/SKILL.md) (or directly [geo-questions](../geo-questions/SKILL.md) / [ai-prompt-research](../ai-prompt-research/SKILL.md) / [ai-visibility-audit](../ai-visibility-audit/SKILL.md)) |
| Single-site SEO & AI search (AEO/GEO) teardown | [reverse-engineer-seo](../reverse-engineer-seo/SKILL.md) |
| Query opportunity and page ownership | [keyword-deep-dive](../keyword-deep-dive/SKILL.md), [topic-cluster-planning](../topic-cluster-planning/SKILL.md) |
| Writer-ready scope or an article | [content-brief](../content-brief/SKILL.md), [write-content](../write-content/SKILL.md) |
| Structured data | [schema](../schema/SKILL.md) |
| Pages generated from a dataset | [programmatic-seo](../programmatic-seo/SKILL.md) |
| Domain move, rebrand, or URL restructure | [domain-migration](../domain-migration/SKILL.md) |

Use only the relevant methods; a small review does not require the full audit or production pipeline. Continue from current decisions and evidence rather than any stored status.

The Workbench CLI executes explicit operations. Upstream slash commands, agents and scripts are not installed executors. [Adapted orchestration coverage](references/upstream-orchestration.md) preserve source coverage and shared references; read a relevant section only when needed.
