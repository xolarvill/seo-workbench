---
name: seo-hreflang
description: Audit and design hreflang annotations, ISO language/region codes, and return-link parity.
user-invokable: true
argument-hint: '[url]'
license: MIT
metadata:
  author: AgriciDaniel
  version: 1.9.6
  category: seo
---

# Hreflang & International SEO

Validate or design `hreflang` across HTML, HTTP headers, and XML sitemaps, and check localization parity using Workbench page evidence. See [Workbench operations](../seo/references/workbench-operations.md).

## 1. Core Technical Validation Checks

1. **Self-referencing & canonical parity**: Every localized URL must link to itself, match its self-referencing `rel="canonical"` exact URL (protocol, host, trailing slash), and never emit `hreflang` on non-canonical pages.
2. **Bidirectional return links**: If A points to B, B must link back to A across the full language mesh; missing return tags can invalidate the pair.
3. **`x-default` fallback**: Designate one fallback/selector URL per alternate set with return links from all variants.
4. **Valid ISO codes (`language-REGION`)**:
   - Language: ISO 639-1 (`en`, `ja`, `fr` — never `eng` or `jp`; qualify Chinese variants such as `zh-Hans`/`zh-Hant`).
   - Region (optional): ISO 3166-1 Alpha-2 (`en-GB`, `pt-BR` — never `en-uk` or `es-LA`).
5. **Cross-domain & protocol consistency**: Avoid mixed `http`/`https` or conflicting dual HTML+sitemap annotations unless kept strictly in sync.

## 2. Implementation, Cultural & Content Parity References

Load references only when the task needs them:
- [implementation-methods.md](references/implementation-methods.md) — HTML, HTTP `Link` header, and `xmlns:xhtml` XML sitemap templates.
- [cultural-profiles.md](references/cultural-profiles.md) — DACH, Francophone, Hispanic, Japanese CTA/trust expectations (use Default checklist for uncovered locales).
- [locale-formats.md](references/locale-formats.md) — Number, date, currency, address, and phone formatting rules.
- [content-parity.md](references/content-parity.md) — Multi-locale coverage, structure, title/meta/schema parity, stale translations, and untranslated brand/legal markers (treat language length differences as rough signals, not pass/fail quotas).

## 3. Output

Summarize tested URLs/locales, **Critical/High/Medium/Low** defects (`Self-Ref`, `Return Parity`, `Canonical Alignment`, `ISO Codes`, `Locale Parity`), corrected tags/sitemap snippets, and uncollected URLs clearly kept distinct from valid passes.
