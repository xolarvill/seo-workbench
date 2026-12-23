---
name: seo-ecommerce
description: Audit product/category SEO, Schema.org Product eligibility, and marketplace visibility using Workbench evidence.
user-invokable: true
argument-hint: <url or keyword>
license: MIT
compatibility: Enhanced with DataForSEO Merchant API (optional)
metadata:
  author: AgriciDaniel
  original_author: Matej Marjanovic (Pro Hub Challenge)
  version: 1.9.6
  category: seo
---

# E-commerce SEO Analysis

Analyze product/category templates, Schema.org `Product` eligibility, and Google Shopping / Amazon marketplace positioning.

## 1. Evidence & Scope

- Start with existing Workbench raw/rendered evidence (`./seo evidence --help` for bounded collection) and supplied marketplace exports.
- Use rendered HTML checks alongside raw HTML when variants, specs, or `Product` JSON-LD are JS-injected. For category/home templates, route template structure checks through `page-audit`.
- Workbench does not bundle a generic Merchant API executor; inspect any connected marketplace provider before requesting live runs. See [Workbench operations](../seo/references/workbench-operations.md).

## 2. Core Analysis Workflows

1. **Product Page SEO & Schema** (works standalone, no paid API needed):
   - Audit title/meta clarity, unique H1, differentiated copy vs. vendor boilerplate, specs table, >=800px Shopping-ready images, breadcrumb/category linking, and `Product`/`Offer` schema parity with visible price/availability.
   - Load [product-page-checklist.md](references/product-page-checklist.md) for the full field checklist and Schema rules.
2. **Marketplace Pricing & Seller Landscape** (when exports/connectors exist):
   - Load [marketplace-endpoints.md](references/marketplace-endpoints.md) for field normalization.
   - Match query, locale, capture date, variant/pack size, shipping, and currency before comparing Google Shopping vs. Amazon prices, review counts, and seller concentration.
3. **Organic ↔ Shopping Keyword Gaps**:
   - Cross-reference Workbench GSC/organic rankings against observed Shopping listings: `Organic Only` (feed/bid opportunity), `Shopping Only` (buying-guide/collection SEO opportunity), `Both` (price/schema parity), `Neither`. Missing marketplace coverage stays unobserved—never inferred as zero.

## 3. Cross-Skill Routing & Output

- Delegate deep schema syntax to [schema](../schema/SKILL.md), image optimization to [images](../images/SKILL.md), description quality to [seo-content](../seo-content/SKILL.md), CWV/LCP to [technical-audit](../technical-audit/SKILL.md), and organic performance to [seo-google](../seo-google/SKILL.md).
- Structure reports in `reports/` as **Confirmed Defects / Marketplace & Gap Opportunities / Missing Inputs**, prioritized `Critical > High > Medium > Low`, without synthetic `XX/100` scores when marketplace/field data is partial. Prefer self-contained HTML for multi-table product/marketplace comparisons per [HTML-first rich reports](../../docs/reference/rich-reports.md).
