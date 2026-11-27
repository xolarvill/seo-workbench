---
name: seo-maps
description: Audit map-pack rankings, geo-grid SoLV, GBP API data, reviews, and cross-platform NAP from listing data.
user-invokable: true
argument-hint: '[command] [url|keyword|location]'
license: MIT
metadata:
  author: AgriciDaniel
  version: 1.9.6
  category: seo
---

# Maps & Local Profile Intelligence

Assess how a business appears across Google Maps, Bing Places, Apple Maps, and OpenStreetMap using supplied exports, public observations, or verified APIs. Website-level local SEO belongs to [seo-local](../seo-local/SKILL.md).

## 1. Evidence Tiers & Cost Scope

Workbench does not bundle Maps platform executors. Start from existing project artifacts and supplied exports (`Tier 0`), then use connected DataForSEO (`Tier 1`) or Google Maps Platform (`Tier 2`) connectors if available:
- Verify the exact callable operation, account scope, keyword/grid size, and cost estimate before any paid scan; separate estimated vs. billed charges.
- Keep missing provider fields `not_observed` (for geo-grids, preserve point-level not-found/errors separately from rank 21). See [Workbench operations](../seo/references/workbench-operations.md).

## 2. Analysis Modes & References

Load only the references needed for the active request:

| Mode | Core Focus & Reference |
|---|---|
| Geo-grid rank scan | Haversine grid + SoLV `(top_3 / points) * 100` → [maps-geo-grid](../seo/references/maps-geo-grid.md), [maps-api-endpoints](../seo/references/maps-api-endpoints.md) |
| GBP profile audit | 25-field weighted checklist (Tier 1 API or Tier 0 page/profile hints) → [maps-gbp-checklist](../seo/references/maps-gbp-checklist.md) |
| Bounded comparison | Nearby competitor GBP & small grid parity → [bounded-profile-comparison.md](references/bounded-profile-comparison.md) |
| Review intelligence | Velocity, recency (watch 3-week gaps), owner responses, spam-pattern flags → [local-seo-signals](../seo/references/local-seo-signals.md) |
| Competitor radius & NAP | Overpass/OSM lookup, cross-platform NAP parity (`Google/Bing/Apple/OSM`) → [maps-free-apis](../seo/references/maps-free-apis.md) |
| LocalBusiness schema | Verified subtype JSON-LD (`@id`, `address`, `geo`, visible third-party ratings only) → [local-schema-types](../seo/references/local-schema-types.md) |

## 3. Output & Cross-Skill Routing

- Route website NAP/service pages to [seo-local](../seo-local/SKILL.md), broader AI citation audits to [seo-geo](../seo-geo/SKILL.md), and schema validation to [schema](../schema/SKILL.md).
- Report capability tier (`Tier 0/1/2`), confirmed GBP/NAP/review findings, prioritized actions (`Critical > High > Medium > Low`), and explicit unassessed fields—never output synthetic `Maps Health Score: XX/100` scores from partial Tier 0 guesses.
