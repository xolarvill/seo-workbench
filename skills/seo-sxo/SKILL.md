---
name: seo-sxo
description: Diagnose search-intent or page-type mismatches by reading live SERPs backwards when an optimized page stalls.
user-invokable: true
argument-hint: <url> [keyword]
license: MIT
metadata:
  author: AgriciDaniel
  original_author: Florian Schmitz (Pro Hub Challenge)
  version: 1.9.6
  category: seo
---

# Search Experience Optimization (SXO)

Diagnose why an otherwise healthy page stalls in search by reading live SERPs backwards: if Google rewards product or comparison pages and you built a blog post, copy tweaks alone won't break through.

## 1. Evidence & Working Modes

- Reuse Workbench raw/rendered page evidence (`./seo evidence --help` when fresh capture is needed; inspect JS-heavy layouts with rendered DOM). See [Workbench operations](../seo/references/workbench-operations.md).
- For SERP inputs, use available live search, verified providers (confirm callable schema/cost first), or supplied exports—record query, locale, device, and capture date, keeping missing rank/feature dimensions `not_observed`.

## 2. Core Pipeline (Load References On Demand)

1. **Extract target signals**: URL, inferred keyword (from `title` + `H1`), heading layout, schema, media, and CTAs.
2. **Reverse-read SERP & check mismatch**: Classify the target and top organic results via [page-type-taxonomy.md](references/page-type-taxonomy.md) + note featured snippets, PAA, ads, and AI Overviews. Flag dominant SERP consensus vs page type (`Blog` vs `Product`/`Comparison`/`Tool`/`Local`).
3. **Derive user stories**: Translate PAA questions, ad triggers, and related searches into buyer blockers using [user-story-framework.md](references/user-story-framework.md).
4. **Persona friction review & layout plan**: Evaluate weakest buyer personas via [persona-scoring.md](references/persona-scoring.md) and, when layout changes are requested, build current vs target wireframes with [wireframe-templates.md](references/wireframe-templates.md).

## 3. Handoffs & Output

- Delegate E-E-A-T gaps to `seo-content`, markup to `schema`, local packs to `seo-local`, copy/depth rewrites to `page-audit`, and CWV/rendering defects to `technical-audit` / `images`.
- Keep any SXO alignment assessment explicitly separate from technical SEO health. Output **SERP Consensus & Type Verdict**, **User Stories**, **Persona Friction Priorities**, and **Missing Observations**—no synthetic `SXO Score: XX/100` templates.
