---
name: seo-dataforseo
description: Select DataForSEO API operations or interpret DataForSEO exports/MCP outputs when provider queries are needed.
user-invokable: true
argument-hint: '[command] [query]'
license: MIT
compatibility: Workbench paid backlinks collect/gap, or verified DataForSEO connector/export for other API families
metadata:
  author: AgriciDaniel
  version: 1.9.6
  category: seo
---

# DataForSEO Evidence & API Selection

## 1. Local Workbench Collectors First

Workbench bundles paid DataForSEO collectors for backlinks only. Inspect current flags before any authorized collection and pass `--project` + `--confirm-paid`:

```bash
./seo backlinks collect --help
./seo backlinks gap --help
```

Reuse existing provider snapshots, Workbench technical/evidence/Lighthouse collectors, and supplied CSV/JSON exports before proposing fresh API spend. See [Workbench operations](../seo/references/workbench-operations.md) and [backlinks](../backlinks/SKILL.md).

## 2. Other API Families (Discovery & Cost Control)

The endpoint list in this skill is a **capability map**, not guaranteed installed tools:
- Verify whether a live DataForSEO MCP/connector is active and read its actual callable schema before calling it.
- Set market (`location_code`), language (`language_code`), device, dates, and bounded row/depth limits from project context.
- Read [cost-tiers.md](references/cost-tiers.md) for planning estimates, [api-families.md](references/api-families.md) for SERP/keyword/domain/on-page/AI endpoint details, and [tool-catalog.md](references/tool-catalog.md) for the broader endpoint catalog.
- Never extrapolate spend authorization from an estimate; confirm paid scope unless the user already approved it.

## 3. Applying & Reporting Outputs

- **Evidence provenance**: Record endpoint, query scope, market/language/device, capture date, pagination/completeness, and provider-reported cost.
- **Keep estimates labeled**: Traffic and keyword difficulty remain provider estimates; scraped AI responses reflect only their sampled queries/models.
- **Unavailable connectors/quotas**: Never invent missing scores or zero out failures—report the uncollected scope cleanly and continue with available Workbench or supplied evidence.
