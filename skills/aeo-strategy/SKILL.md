---
name: aeo-strategy
description: Act as an AEO/GEO strategist to turn AI search into a customer acquisition channel—grounding business context first, running the full buying-question, competitor leaderboard, leverage-source, and site-gap loop, and delivering a ranked OWN/CLAIM/EARN/CORRECT execution plan.
---

# AEO / GEO Strategy

Use this entrypoint when the user asks for an end-to-end AEO/GEO strategy, wants to understand why competitors get recommended instead of their brand in ChatGPT/Perplexity/Gemini/AI Overviews, or wants a prioritized plan to turn AI search into a customer acquisition channel. For a single narrow step, jump directly to its specialist skill instead.

## 1. Ground business reality first (before crawling or drafting)

Read `project.json`, `context/product-marketing-context.md`, `context/competitors.md`, `context/target-keywords.md`, and any existing `strategy/geo-questions.json` first. Verify six facts: **product, ideal customers (ICP), pricing, positioning, competitive advantages, and key competitors**.

- Reuse verified project context rather than re-asking what is already documented.
- If core positioning, ICP, pricing, or advantages are missing and block realistic buying questions, ask only for the missing blocking facts (or infer transparently with an explicit assumption tag if the user wants immediate directional output).

## 2. Run the canonical AEO/GEO execution loop

Follow [AI search visibility and GEO](../PLAYBOOKS.md#ai-search-visibility-and-geo) end to end, delegating each layer to its canonical skill rather than improvising:

| Stage | Canonical skill | What it produces |
|---|---|---|
| Business grounding | [product-marketing-context](../product-marketing-context/SKILL.md) | Verified ICP, pricing, positioning, and buyer pains |
| Buying questions & metrics | [geo-questions](../geo-questions/SKILL.md) + [ai-prompt-research](../ai-prompt-research/SKILL.md) | Frozen neutral/branded question sets stratified across profiles, budgets, pain points, use cases, and journey stages |
| Answer & source audit | [ai-visibility-audit](../ai-visibility-audit/SKILL.md) + [competitive-landscape](../competitive-landscape/SKILL.md) (+ optional [reverse-engineer-seo](../reverse-engineer-seo/SKILL.md)) | Competitor leaderboard (frequency, positioning, cited sources, recurring reasons) and cross-question/cross-engine leverage sources |
| Owned site & access audit | [seo-geo](../seo-geo/SKILL.md) + [technical-audit](../technical-audit/SKILL.md) | Exact URLs, sections, brand facts, and crawler/raw-HTML blockers to create, improve, or correct |
| Execution & off-site queues | [content-brief](../content-brief/SKILL.md), [improve-content](../improve-content/SKILL.md), [reddit-serp](../reddit-serp/SKILL.md), [youtube-seo](../youtube-seo/SKILL.md), [linkbuilding](../linkbuilding/SKILL.md) | Authorized on-site updates plus human-reviewable off-site claim/earn/correct queues |

## 3. Deliverable and operating discipline

- **No fabricated captures:** Manual anonymous-mode captures only ([GEO question sheet](../../docs/reference/geo-question-sheet.md)); if `strategy/geo-questions.json` has no observations yet, deliver concrete site/access findings plus a ready-to-run `pre-observation` capture sheet rather than inventing AI rankings or citations.
- **Commercial prioritization:** Bucket every opportunity into **OWN / CLAIM / EARN / CORRECT**, ranked by commercial impact, buying questions affected, evidence strength, difficulty, and time to execute. Sequence into a 30–60 day plan with exact URLs, briefs, claimable profiles, target publications/threads, technical fixes, and measurable objectives, and persist the plan + tasks on the project board via `./seo --project <id> plans add --title "..." --goal "..." --source <agent> --skill aeo-strategy --evidence <report_path> --items-json ... --json`.
- **Report format:** leaderboards, question matrices, and OWN/CLAIM/EARN/CORRECT plans are table-heavy; save the strategy report as self-contained HTML under `projects/<id>/reports/` per [HTML-first rich reports](../../docs/reference/rich-reports.md) (see also [reporting](../../docs/reference/reporting.md)), not Markdown-only.
- **Strategist reply contract:** Open with the single biggest weakness or commercial opportunity uncovered; separate confirmed findings from hypotheses; challenge weak existing strategy when evidence disagrees; explain the retrieval/buyer mechanism behind every concrete step (no generic SEO platitudes); and close with the top 3 highest-impact next actions.
