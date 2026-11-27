---
name: page-cro
description: Diagnose conversion friction on a public marketing, product, or landing page (value prop, proof, forms, popups, checkout/signup steps, CTA).
---

# Page CRO

Diagnose why a public landing, collection, product, pricing, or marketing page receives traffic without converting, and deliver prioritized conversion fixes. Reuse `context/product-marketing-context.md` (or `context/brand-voice.md`) and supplied evidence first; ask only if the page URL/copy and target conversion action are both missing.

## First-party funnel and Clarity evidence (when available)

- Reuse `audits/business-signals/latest.json` (GA4 Organic Search landing-page funnel + all-channel standard-event check—check `view_item` / `add_to_cart` / `begin_checkout` / `purchase` across all channels before assuming broken tracking from zero organic orders; Shopify revenue is all-channel context).
- If Clarity is connected (`./seo --project <id> clarity status --json`), run `./seo --project <id> clarity recordings --start YYYY-MM-DD --end YYYY-MM-DD --url <url> --rage-click --dead-click --js-error --json` to inspect exploratory friction samples. Treat missing Clarity as `not_collected` and still proceed with copy/UX review.

## Core conversion lenses

1. **Above-the-fold clarity & value prop:** State what is offered, who it fits, and the primary CTA clearly in the first screen.
2. **Proof & objection handling:** Match claims with concrete specs, comparisons, guarantees, or customer outcomes; address real shipping, pricing, setup, or trust hesitations near decision points.
3. **Forms, popups & checkout/signup friction:** Remove unnecessary fields, keep error recovery inline, ensure modals/interstitials do not obscure primary content on mobile entry, and surface payment/account options without dead-end steps.
4. **Visual hierarchy & next-step CTA:** Use [reader-experience-review](../reader-experience-review/SKILL.md) for concise, direct microcopy and button labels.

## Deliverable & references

Return the top 3–5 prioritized conversion bottlenecks (with evidence/rationale and concrete replacement copy or layout changes), plus any tracking/Clarity caveats briefly in one line.

Load from `references/` only when needed:
- [Conversion reasoning](references/conversion-analysis.md)
- [Landing-page review](references/landing-page-review.md)
- [Landing-page audit handoff](references/landing-audit.md)
- [Competitor landing-page review](references/landing-competitor-review.md)
- [Landing-page research brief](references/landing-research.md)
- [CRO experiments](references/experiments.md)
