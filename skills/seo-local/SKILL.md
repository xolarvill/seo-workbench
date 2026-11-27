---
name: seo-local
description: 'Optimize a local business website: location pages, on-site NAP, and vertical site signals. Listing data belongs to seo-maps.'
user-invokable: true
argument-hint: '[url]'
license: MIT
metadata:
  author: AgriciDaniel
  version: 1.9.6
  category: seo
---

# Local SEO Website Analysis

Audit local SEO signals visible on the website itself using Workbench evidence ([Workbench operations](../seo/references/workbench-operations.md)). Maps platform listings, geo-grid SoLV, and GBP API profiles belong to [seo-maps](../seo-maps/SKILL.md).

## 1. Core Audit Dimensions

1. **Business Model & Vertical**: Classify Brick-and-Mortar, Service Area Business (SAB), or Hybrid, then match vertical rules via [vertical-and-onpage-checks.md](references/vertical-and-onpage-checks.md) and [local-schema-types](../seo/references/local-schema-types.md).
2. **On-Page Local Intent & Doorway Safeguards**:
   - Title/H1 reflect service + city naturally; dedicated page per core service; click-to-call `tel:` and contact path visible above the fold.
   - Multi-location pages under crawlable `/locations/city/` subdirectories passing the **city-swap test** (genuine local photos, services, projects, FAQs). If launching **30–50+ location pages**, start with a pilot batch and confirm indexing before scaling.
3. **NAP & Citation Consistency**: Compare Name/Address/Phone across visible HTML, JSON-LD `LocalBusiness`, and any supplied GBP/listing record; highlight Bing Places, Apple Business Connect, and local "best-of" citations for AI search visibility.
4. **Local Schema & Reviews**: Recommend exact vertical `LocalBusiness` subtype (never fabricated self-serving reviews or prohibited review-gating). See [local-seo-signals](../seo/references/local-seo-signals.md).

## 2. Related Skills & Output

- Delegate map-pack/GBP profiles to [seo-maps](../seo-maps/SKILL.md), full AI citation visibility to [seo-geo](../seo-geo/SKILL.md), deep JSON-LD validation to [schema](../schema/SKILL.md), and structured local prompts to [seo-flow](../seo-flow/SKILL.md).
- Report confirmed on-site findings, **Quick Wins / Medium Effort / High Impact** actions, and explicitly list unassessed off-site items (live pack rank, geo-grid, GBP Insights) without synthetic `XX/100` scores.
