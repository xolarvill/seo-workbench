---
name: schema
description: >
  Detect, validate, and generate Schema.org structured data. JSON-LD format
  preferred. Use when user says "schema", "structured data", "rich results",
  "JSON-LD", or "markup".
user-invokable: true
argument-hint: "[url]"
license: MIT
metadata:
  author: AgriciDaniel
  version: "1.9.6"
  category: seo
---

# Schema Markup Analysis & Generation

Detect, validate, and generate Schema.org structured data using current Workbench evidence ([Workbench operations](../seo/references/workbench-operations.md)). Prefer JSON-LD, keep all markup grounded in truthful visible facts, and label any example placeholders clearly.

## 1. Implementation & Validation Rules

- **Detection & parsing**: Inspect raw and rendered HTML for JSON-LD (`application/ld+json`), Microdata, and RDFa. For JS-injected schema, verify rendered output and note potential processing delay.
- **Technical checks**: Valid `@context`/`@type`, expected data types, absolute URLs, ISO 8601 dates, stable `@id` entities across templates/apps, and zero unresolved placeholders.
- **Implementation references**: Consult [implementation patterns](references/implementation/guide.md) for CMS/framework integration and [JSON-LD examples](references/implementation/references/schema-examples.md) (`Organization`, `LocalBusiness`, `Article`, etc.).

## 2. Search Eligibility vs. Vocabulary Validity

Consult [search eligibility](references/search-eligibility.md) and [schema types](../seo/references/schema-types.md) before promising rich results:
- A retired Google feature does **not** make valid Schema.org vocabulary an error or automatic removal task—evaluate actual page content and AI/feed consumers.
- **FAQPage**: FAQ rich results ended globally on `2026-05-07` (including health/gov); do not promise Google FAQ cards or general AI citation boosts.
- **HowTo**: Retired rich result—never prescribe as a SERP card tactic.
- **BreadcrumbList**: Desktop rich feature; mobile non-display alone is not a defect.
- **Event**: Requires a real-world, publicly bookable physical location/component (purely online events do not qualify for Google Event cards).

## 3. Output

Summarize detected markup in project reports (`Vocabulary / Syntax`, `Visible Fact Parity`, `Google Eligibility`, `Observed Display`, `Issues`) alongside verified JSON-LD snippets and any unreachable/unrendered URL gaps.
