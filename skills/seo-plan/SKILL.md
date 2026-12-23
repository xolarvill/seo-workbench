---
name: seo-plan
description: Build a prioritized site-level SEO roadmap from business goals, current performance, and inventory.
user-invokable: true
argument-hint: '[business-type]'
license: MIT
metadata:
  author: AgriciDaniel
  version: 1.9.6
  category: seo
---

# Strategic SEO Planning

Build a realistic, phased SEO roadmap grounded in business goals, current site evidence, competitive gaps, and existing project inventory. See [Workbench operations](../seo/references/workbench-operations.md).

## 1. Discovery & Competitive Inputs

- **Goals & constraints**: Clarify business model, target audience, KPIs, budget/team capacity, and current organic performance (`new-site mode` skips live crawl/gap steps cleanly when no live URL exists).
- **Competitors**: Inspect top competitors' content architecture, schema, technical baseline, and observable authority signals (mentions, citations, link sources—never invent DA/DR scores). Use [competitive-landscape](../competitive-landscape/SKILL.md) for deep landscape research and [competitor-driven plan](references/competitor-driven-plan.md) to convert research into an ordered SaaS/commercial page roadmap.

## 2. Architecture & Phased Roadmap

Select a starting blueprint from `assets/` (`saas.md`, `local-service.md`, `ecommerce.md`, `publisher.md`, `agency.md`, or `generic.md` fallback), then structure execution cleanly:
- **Foundation (Weeks 1–4)**: Technical crawl/index health, core commercial/service pages, essential schema, GA4/GSC instrumentation.
- **Expansion (Weeks 5–12)**: Priority spoke/comparison content, hub-and-spoke internal links, local citations if applicable.
- **Scale & Authority (Months 4–12)**: Programmatic/data-driven clusters, digital PR/partnerships, GEO citation tuning, continuous `changes` evaluation.

## 3. Deliverables & Evidence Hygiene

Save outputs inside the project workspace (`reports/` or `strategy/`) rather than root uppercase files:
- Roadmap & architecture summary (pillars, URL map, phased milestones, owner/effort dependencies) — since it is table-heavy, write it as self-contained HTML under `reports/YYYYMMDD_ops_<topic>.html` per [HTML-first rich reports](../../docs/reference/rich-reports.md) (template: [outcome sheet](../../templates/reports/outcome-sheet.html)) and persist tasks via `plans add`
- Content backlog & measurable KPI tracking (organic traffic, qualified conversions, indexed coverage, CWV—mark third-party provider estimates as estimates)
