---
name: geo-questions
description: Create and optimize mostly neutral GEO baseline question sets for AI recommendation and citation visibility, and interpret quantifiable visibility, citation, and competitor ranking indicators. Use when designing, refining, or evaluating GEO baseline prompt sets.
---

# GEO Questions

Design, refine, and measure comparable GEO baseline question sets in `projects/<id>/strategy/geo-questions.json` via the `./seo --project <id> geo show --json` / `metrics` / `set` / `question` / `grounding` CLI commands.

## 1. Recommendation Visibility vs. Citation Visibility

Separate the two visibility objectives instead of grading every prompt the same way:

| Set `--goal` | Core question it tests | Best prompt shapes | Primary indicators |
|---|---|---|---|
| `recommendation` | Do AI assistants name and recommend the brand when buyers compare options? | `Category`, `Best-for`, `Comparison`, `Problem`, `Price/Fit` | `neutral.mention_rate`, `neutral.recommendation_rate`, `competitor_ranking` |
| `citation` | Do AI assistants retrieve and link owned pages as supporting sources? | `How-to`, `Spec/Guide`, `Data/Research`, `Troubleshooting`, `Comparison evidence` | `neutral.citation_rate`, `neutral.owned_url_citation_rate`, `cited_pages`, `cited_domains`, `cited_not_mentioned` |
| `mixed` | Only when one baseline intentionally tracks both together | Balanced mix | Split interpretation across both groups |

Prefer separate `recommendation` and `citation` sets when the operator wants crisp denominators for each goal.

**Neutral-first rule:** Keep baseline sets mostly neutral (~80–90% unbranded discovery prompts that do not name the brand). Keep brand-accuracy checks small, explicit, and marked `--branded` so self-referential prompts never inflate neutral exposure rates.

## 2. Mode 1 — Create a Baseline Question Set

1. **Ground from real project evidence first:** Inspect `projects/<id>/project.json`, `context/product-marketing-context.md`, `context/target-keywords.md`, `context/competitors.md`, and available GSC or site content to lock product, ICP, pricing, positioning, and competitive advantages. Never invent search demand or authority metrics; ask only if core brand, market, or ICP positioning is missing.
2. **Set grounding and competitor watchlist early:** Ensure competitor exposure ranking works from the first capture, and add aliases or disambiguation when the brand name is short or ambiguous:
   ```bash
   ./seo --project <id> geo grounding --brand "<brand>" --site "<url>" --market "<market>" --competitor "<comp1>" --competitor "<comp2>" --json
   ```
   (Re-run with `--alias "<alias>"` and `--disambiguation "<context>"` when needed; repeatable flags replace their list.)
3. **Draft a lean, high-signal set (typically 8–15 questions per set, or larger stratified sets when authorized):**
   - Write verbatim, natural buyer or researcher prompts, not keyword fragments.
   - Stratify buying questions across customer profiles, budgets, pain points, use cases, and purchasing stages so the set reflects real commercial demand rather than one narrow angle.
   - Avoid leading phrasing, superlatives aimed at one brand, or near-duplicate wordings that skew denominators.
   - Balance across the prompt families matching the set's `--goal`, and record why each prompt belongs via `--note`.
4. **Persist the set and questions:**
   ```bash
   ./seo --project <id> geo set add "<name>" --goal recommendation --note "<why>" --json
   ./seo --project <id> geo set add "<name>" --goal citation --note "<why>" --json
   ./seo --project <id> geo question add "<exact prompt>" --set <set_id> --family "<family>" --note "<why>" --json
   ./seo --project <id> geo question add "<exact branded prompt>" --set <set_id> --family "Brand" --branded --json
   ```
5. **Confirm & hand off:** Run `./seo --project <id> geo show --json`, summarize the neutral/branded mix and set goal, and point the operator to manual anonymous-mode captures in `docs/reference/geo-question-sheet.md` or the Workbench UI (`#/geo`).

## 3. Mode 2 — Optimize an Existing Question Set

1. **Inspect current sheet and indicators before changing anything:**
   ```bash
   ./seo --project <id> geo show --json
   ./seo --project <id> geo metrics --json
   ```
2. **Synthesize new evidence and ideas:** Review new operator hypotheses, ICP/product shifts, recent GSC queries, competitor blind spots (`missed_by_brand`, `up_for_grabs`), and captured answers (e.g., prompts that yield generic dictionary answers, duplicate intent across two rows, or mix source-seeking queries into a recommendation set).
3. **Apply strong editorial judgment to refine the structure:**
   - Split an overloaded `mixed` set into focused `recommendation` vs. `citation` sets with `./seo --project <id> geo set update <set_id> --goal mixed --note "<why>" --json` or a new set.
   - Add missing high-intent prompts (`Category`, `Best-for`, `How-to`, `Spec/Guide`) or update `grounding.competitors`.
   - Tighten vague questions, reclassify mislabeled `--branded` / `--neutral` questions (`geo question update`), or prune redundant rows (`./seo --project <id> geo question remove <question_id> --json`).
4. **Enforce the comparability rule:** If a question already has captured cells (`observed_cells > 0`), **never silently rewrite its wording in place**. Either create a versioned successor set (`./seo --project <id> geo set add "<name> (v2)" --goal citation --note "<what changed>" --json`) or add the revised prompt as a new row, annotate with `./seo --project <id> geo question update <question_id> --note "<why>" --json`, and retire/remove the stale row explicitly so before/after trends remain honest.

## 4. Quantifiable Indicator System & Boundaries

Compute structured indicators at project, set, or AI target scope:

```bash
./seo --project <id> geo metrics --json
./seo --project <id> geo metrics --set <set_id> --json
./seo --project <id> geo metrics --engine <engine_id> --json
```

Read **`neutral`** metrics first and keep **`branded`** checks strictly separate:

- **Coverage (`neutral.coverage`):** `observed_cells / cells`. Always report coverage alongside visibility rates so partial captures are not over-interpreted.
- **Mention / Exposure Rate (`neutral.mention_rate`, `neutral.text_mention_rate`):** Share of assessed neutral answered cells where the brand is named in text or cited via owned URL (`text_mention_rate` tracks text-only mention).
- **Recommendation Rate (`neutral.recommendation_rate`):** Share of assessed neutral answered cells where the AI explicitly recommends the brand.
- **Citation Rate & Cited Pages (`neutral.citation_rate`, `neutral.owned_url_citation_rate`, `cited_pages`, `cited_domains`):** Share of assessed neutral answered cells linking an owned page, plus exact cited URLs, host rollups, and **`cited_not_mentioned`** gaps (owned URL cited without naming the brand).
- **Competitor Exposure Ranking (`competitor_ranking`, `neutral.up_for_grabs`):** Ranked share of neutral answered cells naming the brand or a tracked competitor (`grounding.competitors`), including per-engine counts, **`missed_by_brand`** (competitor appeared while brand did not), and **`up_for_grabs`** (neutral answered cells where neither brand nor competitor appeared).

### Evidence & execution boundaries

- **Manual anonymous-mode captures only:** Never auto-query, scrape, or automate consumer AI chat UIs from this workflow.
- **Never treat `not_observed` or `rate: null` (`denominator == 0`) as `0%`:** Unobserved cells are missing evidence, not zero visibility.
- **No fabricated metrics:** Never invent search volume, traffic, or authority numbers when rationalizing prompts.

## Related references and handoffs

- End-to-end AEO/GEO strategy orchestration: `skills/aeo-strategy/SKILL.md`
- Schema, optimistic concurrency (`revision`), and full CLI/API contract: `docs/reference/geo-question-sheet.md`
- Deep buyer-language extraction across query logs and community threads: `skills/ai-prompt-research/SKILL.md`
- Qualitative diagnosis of captured AI answers and recommendations: `skills/ai-visibility-audit/SKILL.md`
- Page-level crawler access, raw-HTML answer utility, and brand facts: `skills/seo-geo/SKILL.md`
- Broader competitor research before locking `grounding.competitors`: `skills/competitive-landscape/SKILL.md`
