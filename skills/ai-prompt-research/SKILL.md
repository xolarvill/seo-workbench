---
name: ai-prompt-research
description: Discover, classify and propose AI-search questions for a market or customer task before selecting an observation set. Produces prompt candidates and their provenance, not an AI visibility verdict or automatic tracking.
---

# AI prompt research

Find useful questions to investigate, distinguish their origin and propose a bounded observation set.

Read project audience, product, market, brand aliases, competitors and previous research. Reuse supported facts; an inferred audience is a hypothesis, not a replacement for approved positioning. Start from customer/support language, GSC/site-search queries and community questions when available. PAA and provider question datasets can supply candidates but are not logs of AI users or AI query frequency.

Use the discovery procedure in [citation research](../seo-geo/references/citation-research.md) when model-generated phrasings help, or start from supplied questions. Preserve exact wording, deduplicate across seeds, and group by learning, choosing, doing, and branded intent (keeping branded questions separate from neutral discovery questions).

When provider datasets are available, verify market/language coverage and dates (see [provider selection](../seo-dataforseo/SKILL.md) when needed). Keep dataset answers, API checks, and consumer captures labeled separately.

Rank candidate groups by business/customer fit and observed citation patterns where available; inspect decisive cited pages before summarizing them.

Deliver candidate prompt groups with example phrasings, provenance (`model_generated`, `observed_query`, `customer_language`, `competitor_gap`), market, date, and a proposed frozen neutral + branded observation set (sample size follows the task, not a quota). Model-generated prompts are working hypotheses—note that briefly rather than blocking delivery when search-demand logs are incomplete.

Save research in the existing project task artifact, and hand an approved observation set to [ai-visibility-audit](../ai-visibility-audit/SKILL.md) (or use [keyword-research](../keyword-research/SKILL.md) for Google keywords).

Source: OpenSEO ai-prompt-research, adapted at the fixed revision in [the adoption ledger](../../docs/skill-upstream-adoptions.json); existing citation-research provenance is retained.
