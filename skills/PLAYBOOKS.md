# Scenario Playbooks: End-to-End Skill & CLI Workflows

Use these playbooks when a user goal spans discovery, diagnosis, execution, and verification. They chain existing `./seo` CLI operations with canonical local skills so agents do not guess sequences from scratch.

**Operating rules:**
- **Optional recipes, not a state machine:** Skip any step whose valid current evidence or approved decision already exists, and stop once the user's requested scope is met.
- **Evidence rules apply everywhere:** Reuse fresh artifacts under `projects/<id>/`; never treat `not_observed` or uncollected coverage as zero or absence; never auto-publish, auto-redirect, or auto-post without explicit authorization.
- **Single prose authority:** All reader-facing copy uses [reader-experience-review](reader-experience-review/SKILL.md) during drafting and revision.

---

## Site diagnosis and triage

**When to use:** Site or key revenue pages are not ranking, onboarding a new store/project, or diagnosing issues across multiple page templates.

1. **Collect or reuse baseline evidence**
   - Command: `./seo --project <id> evidence --rendered --crawl-limit 5 --json` and `./seo --project <id> tech-audit run --json` (skip if current eligible `audits/raw/latest.json`, `audits/browser/latest.json`, or `audits/technical/latest.json` already covers the target).
   - Output: Eligible raw/rendered evidence and technology stack snapshot.
2. **Coordinate site-wide four-tier triage**
   - Skill: [site-audit](site-audit/SKILL.md)
   - Triage order: `FATAL` (crawl/index/render blockers on revenue pages) → `REVENUE` (indexed but cannot rank or convert) → `COMPOUNDING` (authority, links, topic coverage, AI visibility) → `FLUFF` (alt text, minor meta length or heading-order nits). Do not open with a synthetic 0–100 score.
3. **Run targeted specialist checks only where findings point**
   - Skills: [technical-audit](technical-audit/SKILL.md) for crawling/indexing/SSR parity, [headless-precheck](headless-precheck/SKILL.md) for raw vs. rendered diffs, [sitemap](sitemap/SKILL.md) for sitemap coverage, and [page-audit](page-audit/SKILL.md) for representative template pages.
4. **Persist tracked issues and action plan**
   - Command: `./seo --project <id> tech-audit issues list --status open --json` (update status/owner via `tech-audit issues status`, or log content/page actions in the project report).

**Stop / done:** `FATAL` issues are isolated with concrete fixes and verification checks; `REVENUE` blockers sit at the top of the report/ledger; uncollected coverage is separated from confirmed defects.

---

## Organic traffic drop or fluctuation

**When to use:** GSC clicks, impressions, CTR, or rankings dropped or fluctuated across the site, a folder, or key URLs.

1. **Establish a comparable baseline and isolate the largest loss slice**
   - Skill: [gsc-traffic-diagnosis](gsc-traffic-diagnosis/SKILL.md)
   - Command: `./seo --project <id> gsc performance --days 28 --compare --json` (or `./seo --project <id> statistics collect --json` when GA4/Shopify alignment is in scope).
   - Gate: Check finalized status, equal-length windows, and `context/measurement-regimes.jsonl` before treating any drop as real.
2. **Branch strictly by observed evidence**
   - Snapshot/release regression suspected → [drift](drift/SKILL.md)
   - Crawling, indexing, template, or mobile/rendering anomaly → [technical-audit](technical-audit/SKILL.md)
   - Intent/SERP shift on a specific query → [keyword-deep-dive](keyword-deep-dive/SKILL.md)
   - Page decay or coverage shortfall → [improve-content](improve-content/SKILL.md)
3. **Log implemented fixes for pre/post outcome evaluation**
   - Command: `./seo --project <id> changes add --url <url> --type <type> --hypothesis "..." --metric clicks --changed-at YYYY-MM-DD --review-date YYYY-MM-DD --json`

**Stop / done:** Report states exact affected scope and absolute loss, tested hypotheses with disconfirming checks or remaining gaps, minimal next action, and scheduled review date.

---

## Page-two breakthrough and content refresh

**When to use:** A commercial page or article sits at positions 5–20, suffers low CTR in top positions, or shows declining organic clicks.

1. **Pull prioritized page opportunities**
   - Command: `./seo --project <id> pages refresh --json` (inspect `expand_and_link`, `improve_snippet`, and `refresh` candidates in Pages or via existing `audits/content-portfolio/latest.json`).
   - Skip condition: If the target URL and objective are already chosen, go straight to step 2.
2. **Lock current SERP intent and missing subtopics**
   - Skills: [keyword-deep-dive](keyword-deep-dive/SKILL.md) (check whether the current page type matches the live SERP) + [semantic-gap-analysis](semantic-gap-analysis/SKILL.md) (missing entities, subtopics, or evidence).
3. **Execute scoped refresh and traffic-to-money internal linking**
   - Skills: [improve-content](improve-content/SKILL.md) (keep what works, refresh what slipped, apply [reader-experience-review](reader-experience-review/SKILL.md)) + [internal-link-review](topic-cluster-planning/references/internal-link-review.md) (route contextual in-body links from high-traffic informational pages to commercial targets).
   - Metadata only: use [metadata-writing](page-audit/references/metadata-writing.md) and `./seo --project <id> metadata update --dry-run` when only title/description changes.
4. **Register change for 28-day evaluation**
   - Command: `./seo --project <id> changes add ...`

**Stop / done:** Refreshed draft or scoped diff is delivered with verified facts preserved, contextual internal links specified, and change logged for review.

---

## Proof-backed new content

**When to use:** Creating a new article, guide, or resource page designed to rank in Search and earn AI citations without generic filler.

1. **Cluster queries and lock page ownership**
   - Skills: [keyword-research](keyword-research/SKILL.md) or [seo-cluster](seo-cluster/SKILL.md) (group by observed SERP overlap so one query gets one primary page; avoid cannibalization).
   - Skip condition: Target keyword, intent, and intended URL are already approved in `context/target-keywords.md`.
2. **Verify brand context and first-party proof assets**
   - Skill: [project-context](project-context/SKILL.md)
   - Check `context/brand-voice.md`, `context/target-keywords.md`, and `context/proof/` (when present) for verified product specs, benchmarks, customer outcomes, and explicit limits.
3. **Produce a consensus + proof brief**
   - Skill: [content-brief](content-brief/SKILL.md)
   - Gate: Lock observed SERP intent and content type before outlining; split H2 plans into `[CONSENSUS]` (concise baseline) and `[PROOF]` (unique first-party evidence); mark missing evidence `[NEEDS PROOF]` instead of inventing numbers.
4. **Draft prose and supporting assets**
   - Skills: [write-content](write-content/SKILL.md) (using [reader-experience-review](reader-experience-review/SKILL.md) to strip planning tags and tighten reader clarity) → [schema](schema/SKILL.md) (supported markup only) + [images](images/SKILL.md) / [seo-image-gen](seo-image-gen/SKILL.md); add [youtube-seo](youtube-seo/SKILL.md) when packaging a product demo or video embed.
5. **Hand off to CMS draft when authorized**
   - Command: `./seo --project <id> content import-draft --help` and `./seo --project <id> content publish-dry-run <item_id> --blog-id <blog_id> --json`.

**Stop / done:** Brief or clean article passes factual alignment and reader review; CMS draft import/dry-run succeeds if delivery was requested.

---

## Competitor comparison and commercial routing

**When to use:** Building `/vs` or alternatives pages for bottom-of-funnel evaluators and funneling blog authority toward conversion pages.

1. **Map competitors and verified switching triggers**
   - Skills: [competitive-landscape](competitive-landscape/SKILL.md) → [competitor-alternatives](competitor-alternatives/SKILL.md)
   - Gates: Verify live competitor pricing/features on the research date; ground switching triggers in independent buyer evidence; include an honest section where the competitor wins; trigger the **Stop Rule** if your product loses on every verified trigger.
2. **Structure search capture and conversion persuasion**
   - Skills: [seo-competitor-pages](seo-competitor-pages/SKILL.md) (URL structure, comparison markup, hub links) + [copywriting](copywriting/SKILL.md) / [page-cro](page-cro/SKILL.md) (hero positioning, proof, clear next-step CTA).
3. **Route contextual internal links into the new commercial page**
   - Reference: [internal-link-review](topic-cluster-planning/references/internal-link-review.md) (ensure commercial targets receive contextual in-body links from relevant high-traffic posts rather than relying solely on nav/footer links).
4. **Draft replies for ranking or AI-cited discussions (optional)**
   - Skill: [reddit-serp](reddit-serp/SKILL.md) (screen open Reddit threads already ranking for buyer terms and prepare disclosure-first reply drafts for human review).

**Stop / done:** Comparison page copy/spec passes honesty and accuracy checks (or stops cleanly with documented gaps), and contextual inbound link placements are mapped.

---

## AI search visibility and GEO

**When to use:** Brand is missing from ChatGPT, Perplexity, Gemini, or Google AI Overviews while competitors get cited or recommended.

1. **Map real buyer questions**
   - Skill: [ai-prompt-research](ai-prompt-research/SKILL.md) (derive provenance-labelled buyer prompts by awareness stage from customer language and search data).
2. **Audit live AI answers and cited sources**
   - Skill: [ai-visibility-audit](ai-visibility-audit/SKILL.md) (record dated prompts, observed answers, brand mentions, and cited URLs; never fabricate uncollected citation rates).
3. **Diagnose crawler access and HTML/entity visibility**
   - Skills: [seo-geo](seo-geo/SKILL.md) + [technical-audit](technical-audit/SKILL.md)
   - Priority checks: `robots.txt` not blocking Bingbot or AI search bots (`OAI-SearchBot`, `PerplexityBot`, etc.), commercial pricing/specs rendered in raw HTML (not JS-only or login-gated), and matching numbers across H1, FAQ, tables, and `llms.txt` (if used).
4. **Close citation gaps**
   - Skill: [content-brief](content-brief/SKILL.md) (build or upgrade pages targeting uncovered prompt clusters with citable `[PROOF]` facts).

**Stop / done:** Dated visibility baseline, crawler/HTML access findings, and prioritized content/technical fixes are recorded with evidence pointers.

---

## Domain or URL migration

**When to use:** Moving domains, consolidating a subdomain (such as `blog.` into `/blog`), rebranding, or restructuring site URL paths.

1. **Build the five-source URL inventory and 1-to-1 single-hop redirect map**
   - Skill: [domain-migration](domain-migration/SKILL.md)
   - Inputs: XML sitemap, route/CMS inventory, `audits/gsc/search-analytics/latest.json`, `audits/backlinks/`, and GA4 landing pages.
   - Rules: One-hop `301`/`308` redirects only; `410` for truly retired zero-link/zero-click URLs; never bulk-redirect dead URLs to `/`.
2. **Align canonicals, sitemaps, internal links, and post-move technical checks**
   - Skills: [sitemap](sitemap/SKILL.md) + [technical-audit](technical-audit/SKILL.md) + [schema](schema/SKILL.md) (for rebrand `alternateName` / `sameAs` when applicable).
3. **Compare snapshots and log the migration for outcome review**
   - Skills/CLI: [drift](drift/SKILL.md) + `./seo --project <id> changes add --type technical ...`

**Stop / done:** Full URL inventory, verified single-hop redirect/`410` map, live HTTP verification results (post-deploy), and change log entry are saved without breaking existing links.
