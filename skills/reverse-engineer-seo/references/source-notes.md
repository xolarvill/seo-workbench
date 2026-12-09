# Source Notes and Adaptation Boundaries

Reviewed date: 2026-12-09 (Asia/Shanghai).

## Upstream Credits

1. **Original baseline:** `every-app/seo-party-skills` (`reverse-engineer-seo`, MIT), pinned provenance recorded in [the adoption ledger](../../../docs/skill-upstream-adoptions.json).
2. **2026-12-09 methodological adaptation:**
   - Post by `@treg_ai` ([X post](https://x.com/treg_ai/status/2128807264320696621), published 2026-12-04), linking to `https://treg.to/rea-seo`.
   - Upstream skill [rea-seo/SKILL.md](https://github.com/superdesigndev/treg/blob/fd21fc24790a7993cdda9cbb68bbb4adb1a3d4f9/src/treg/web/skills/rea-seo/SKILL.md) in `superdesigndev/treg` at pinned commit `fd21fc24790a7993cdda9cbb68bbb4adb1a3d4f9` (blob `af4d2887c3155290d4d84f5231e8cde4f3b309b7`).

## License and Independence Boundary

- `superdesigndev/treg` uses the **tools-registry License** (Apache License 2.0 plus Additional Terms restricting hosted, managed, or commercially distributed services).
- Accordingly, `skills/reverse-engineer-seo/` is an **independent Workbench-native rewrite** inspired by the public teardown workflow design. No upstream prose, prompt templates, or code were copied verbatim, and no `superdesigndev/treg` file is archived under `third_party/skill-history/`.

## Methodological Ideas Adopted

- **Four run modes (`full`, `seo`, `aeo`, `gap`):** Scoping teardowns cleanly across Google SEO, AI answers, or side-by-side comparison with the user's own domain.
- **Stage and growth-timing context:** Identifying when a target started SEO vs. when key sections inflected so earlier-stage sites do not blindly copy mature-brand tactics.
- **Additive layer-by-layer accounting:** Reconciling brand/non-brand splits, 5–8 intent keyword groups (plus an explicit `other` slice), page families, and `sitemap.xml` hit rates (`ranking_urls / published_urls`), flagging 100+ URL templated families with low hit rates.
- **Within-family page anatomy contrast & statistical guards:** Reading both top performers and low/zero-visit pages *inside the same page family*, preventing pooled Simpson's paradox traps, enforcing minimum sample thresholds (`pages >= 30`, `cited sources >= 40`, `brands >= 8`, `months >= 12`), and flagging tactics that coincide with a 6-month traffic drop as **Do Not Copy**.
- **Product-led backlink-loop taxonomy:** Distinguishing embed/badge loops (`Made with` / `Open in`), partner/integration docs, GitHub/open-source, directories/reviews, editorial listicles, and paid-risk patterns.
- **Google-vs-AI citation reconciliation:** Comparing whether pages that win Google also earn AI citations across buyer prompt families, checking AI brand claims against official pricing/feature pages, and delivering a horizon-grouped playbook (**Short term / Mid-term / Long term**) alongside an explicit **What NOT to copy** table and plain operator-friendly language.

## Workbench Adaptations and Exclusions

- **Provider-neutral execution:** Replaced Treg MCP/CLI, Cloro, Jev, Apollo, and email-finder lock-in with Workbench's provider-neutral evidence matrix, graceful `not_observed` fallbacks, and existing local skills ([ai-prompt-research](../../ai-prompt-research/SKILL.md), [ai-visibility-audit](../../ai-visibility-audit/SKILL.md), [seo-geo](../../seo-geo/SKILL.md), [backlinks](../../backlinks/SKILL.md), [seo-dataforseo](../../seo-dataforseo/SKILL.md), [reddit-serp](../../reddit-serp/SKILL.md), and [linkbuilding](../../linkbuilding/SKILL.md)).
- **Deliverable format:** Retained Workbench's standard 5-section Markdown project report ([reporting](../../../docs/reference/reporting.md)) as primary, and added an independent zero-dependency offline SVG Sankey companion (`scripts/render_teardown_sankey.py`, documented in [sankey dashboard](sankey-dashboard.md)) inspired by `rea-seo`'s layered flow dashboard without external CDN or npm dependencies.
- **Workbench boundaries preserved:** Retained Workbench's `llms.txt` non-defect rule, [reader-experience-review](../../reader-experience-review/SKILL.md) as the single prose authority, explicit spend confirmation before paid calls, and strict human-approval boundaries (no account creation, auto-outreach, or auto-posting).
