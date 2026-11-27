---
name: analytics-tracking
description: Audit or design GA4 and commerce event tracking, UTMs, and Workbench measurement-regime breakpoints across all traffic channels.
---

# Analytics Tracking & Measurement Regimes

Verify whether missing conversion data reflects real user drop-off or tracking gaps, design clean event plans, and record measurement breakpoints inside Workbench. Reuse project context and existing artifacts first; proceed with explicit assumptions rather than front-loading a questionnaire.

## Workbench GA4 & regime workflow

- Production stats use `./seo --project <id> statistics collect --json` (aligns GA4 and Shopify windows to the finalized GSC end date; standalone GA4 lags 2 complete processing days).
- Always check standard commerce events (`view_item`, `add_to_cart`, `begin_checkout`, `purchase`) across **all channels** before blaming tracking for zero organic conversions.
- When tracking tags, consent banners, key-event definitions, properties, currency, or handle rules change, record the breakpoint immediately:
  `./seo --project <id> statistics regime add --source ga4 --effective-at YYYY-MM-DD --metric key_events --description "..." --json`
- See [Google integrations](../../docs/reference/google-integrations.md) and [statistical operations](../../docs/reference/%E7%BB%9F%E8%AE%A1%E5%AD%A6SEO%E6%93%8D%E4%BD%9C%E6%89%8B%E5%86%8C.md) for exact collection contracts.

## Event & UTM design checks

- Use consistent lowercase `object_action` naming with descriptive properties (`page_location`, `cta_position`, `item_id`), rather than inventing dozens of near-duplicate event names.
- Enforce consistent `utm_source`, `utm_medium`, and `utm_campaign` hygiene on paid, email, and social links; never add UTM parameters to internal site links.
- Verify consent-mode behavior and cross-domain/checkout handoffs when sessions drop to `(direct) / (none)` at checkout.

## Deliverable & references

Return prioritized tracking gaps, event-schema specs, or regime-logging commands with brief caveats on any unverified live tag state. Load from `references/` only when detailed specs are needed:
- [Event library](references/event-library.md)
- [GA4 implementation](references/ga4-implementation.md)
- [GTM implementation](references/gtm-implementation.md)
- [Provider inputs](references/provider-inputs.md)
