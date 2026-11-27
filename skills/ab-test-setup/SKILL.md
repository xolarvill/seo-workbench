---
name: ab-test-setup
description: Design controlled SEO/CRO experiments and pre/post change evaluations using Workbench changes add/evaluate, hypotheses, and matched controls.
---

# Experiment & Change Evaluation Setup

Design clean single-variable experiments or structured pre/post SEO change evaluations. Reuse `context/product-marketing-context.md`, `audits/content-portfolio/latest.json`, and existing change records first; an improvement request does not require a formal A/B split test when traffic is too low for statistical power.

## Workbench change-tracking & evaluation flow

1. **Formulate a falsifiable hypothesis:** State the target URLs, exact change, expected primary metric, and review window.
2. **Log shipped changes:**
   `./seo --project <id> changes add --url <url> --type content --hypothesis "..." --metric clicks --changed-at YYYY-MM-DD --review-date YYYY-MM-DD --json`
   (Built-in evaluated metrics: `clicks`, `impressions`, `ctr`, `position`, `organic_sessions`, `key_events`, `conversions`, `product_revenue`.)
3. **Evaluate at review date:**
   `./seo --project <id> changes evaluate <change_id> --refresh-gsc --json` (pass `--gsc-json` when >25 URLs changed).
4. **Interpret honestly without stalling:** Report `winning`, `no_change`, `regressing`, or `insufficient_data` per metric alongside matched-control context (requires >=3 comparable unchanged pages with full history). When sample size is too small for a formal split test or high-power verdict, tag results `directional` and propose the smallest safe rollout or follow-up check.

## Controlled split-test checks (high-traffic pages)

- Test one clear change at a time with pre-declared primary and guardrail metrics (e.g., revenue/visit, bounce, or latency).
- Avoid peeking early to declare winners on transient variance; for SEO template experiments, split comparable URLs cleanly rather than cloaking user-agents.

## References (load only when needed)

- [Sample size guide](references/sample-size-guide.md)
- [Test templates](references/test-templates.md)
