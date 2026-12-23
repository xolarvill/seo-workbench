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
   - Command: `./seo --project <id> evidence --rendered --crawl-limit 5 --json` and `./seo --project <id> tech-audit run --json` (skip if current eligible `audits/raw/latest.json`, `audits/browser/latest.json`, or `audits/tech-audit/latest.json` already covers the target).
   - Output: Eligible raw/rendered evidence and technology stack snapshot.
2. **Coordinate site-wide four-tier triage**
   - Skill: [site-audit](site-audit/SKILL.md)
   - Triage order: `FATAL` (crawl/index/render blockers on revenue pages) → `REVENUE` (indexed but cannot rank or convert) → `COMPOUNDING` (authority, links, topic coverage, AI visibility) → `FLUFF` (alt text, minor meta length or heading-order nits). Do not open with a synthetic 0–100 score.
3. **Run targeted specialist checks only where findings point**
   - Skills: [technical-audit](technical-audit/SKILL.md) for crawling/indexing/SSR parity, [headless-precheck](headless-precheck/SKILL.md) for raw vs. rendered diffs, [sitemap](sitemap/SKILL.md) for sitemap coverage, and [page-audit](page-audit/SKILL.md) for representative template pages.
4. **Persist tracked issues and action plan**
   - Command: `./seo --project <id> tech-audit issues list --status open --json` (update status/owner via `tech-audit issues status`) and save multi-step remediation plans via `./seo --project <id> plans add --title "..." --goal "..." --skill site-audit --items-json ... --json`.

**Stop / done:** `FATAL` issues are isolated with concrete fixes and verification checks; `REVENUE` blockers sit at the top of the report/ledger; uncollected coverage is separated from confirmed defects.

---

## Organic traffic drop or fluctuation

**When to use:** GSC clicks, impressions, CTR, or rankings dropped or fluctuated across the site, a folder, or key URLs.

1. **Establish a comparable baseline and isolate the largest loss slice**
   - Skill: [gsc-traffic-diagnosis](gsc-traffic-diagnosis/SKILL.md)
   - Command: `./seo --project <id> gsc performance --days 28 --compare --json` (or `./seo --project <id> statistics collect --json` when GA4/Shopify alignment is in scope).
   - Gate: Check finalized status, equal-length windows, and `context/measurement-regimes.jsonl`; note any regime break or incomplete window in one line, then still diagnose the largest observable movers.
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
   - Metadata only: use [metadata-writing](page-audit/references/metadata-writing.md) and `./seo --project <id> metadata update <handle> --seo-title "..." --dry-run --json` when only title/description changes.
4. **Register change for 28-day evaluation**
   - Command: `./seo --project <id> changes add --url <url> --type content --hypothesis "..." --metric clicks --changed-at YYYY-MM-DD --review-date YYYY-MM-DD --json`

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
   - Gates: Verify live competitor pricing/features on the research date; ground switching triggers in buyer evidence; include an honest section where the competitor wins; if the competitor wins head-to-head on every feature trigger, flag that honestly and propose a narrower use-case, workflow, or niche angle rather than stopping cold.
2. **Structure search capture and conversion persuasion**
   - Skills: [seo-competitor-pages](seo-competitor-pages/SKILL.md) (URL structure, comparison markup, hub links) + [copywriting](copywriting/SKILL.md) / [page-cro](page-cro/SKILL.md) (hero positioning, proof, clear next-step CTA).
3. **Route contextual internal links into the new commercial page**
   - Reference: [internal-link-review](topic-cluster-planning/references/internal-link-review.md) (ensure commercial targets receive contextual in-body links from relevant high-traffic posts rather than relying solely on nav/footer links).
4. **Draft replies for ranking or AI-cited discussions (optional)**
   - Skill: [reddit-serp](reddit-serp/SKILL.md) (screen open Reddit threads already ranking for buyer terms and prepare disclosure-first reply drafts for human review).

**Stop / done:** Comparison page copy/spec passes honesty and accuracy checks (or stops cleanly with documented gaps), and contextual inbound link placements are mapped.

---

## AI search visibility and GEO

**When to use:** Optimizing for AEO/GEO (answer-engine direct answers and AI citations), turning AI search into a customer acquisition channel, or diagnosing why a brand is missing from ChatGPT, Perplexity, Gemini, or Google AI Overviews while competitors get cited or recommended. Supports diagnosis-only audits (stop after Step 2 or Step 3), roadmap planning (stop after Step 4), and end-to-end execution.

1. **Ground business reality and build the buying-question baseline (创建与优化基准问题集)**
   - Skills: [product-marketing-context](product-marketing-context/SKILL.md) + [geo-questions](geo-questions/SKILL.md) + [ai-prompt-research](ai-prompt-research/SKILL.md) + [citation research](seo-geo/references/citation-research.md)
   - Method: Ground product, ICP, pricing, positioning, competitive advantages, owned site, and `competitors` watchlist first. Build realistic verbatim buying questions spanning customer profiles, budgets, pain points, use cases, and purchasing stages across the six prompt families (`Brand`, `Category`, `Comparison`, `Best-for`, `How-to`, `Problem`)—sized to the task and manual capture budget (typically 8–15 lean prompts per set, or larger stratified sets when broader coverage is authorized). Separate `--goal recommendation` vs. `--goal citation` sets, keep **neutral** and `--branded` prompts separate, persist via `geo set add` / `geo question add`, freeze observed wording for comparability, and compute rates via `./seo --project <id> geo metrics --json`.
   - Gate: `model_generated`-only prompts remain exploratory hypotheses—never measured search demand or a content brief on their own.
   - Skip condition: Grounded context and a frozen, validated observation set for the same topic and market already exist.
2. **Audit live AI answers, build the competitor leaderboard, and map leverage sources**
   - Skills: [ai-visibility-audit](ai-visibility-audit/SKILL.md) + [competitive-landscape](competitive-landscape/SKILL.md) + optional [reverse-engineer-seo](reverse-engineer-seo/SKILL.md) (`aeo` or `gap` mode when reverse-engineering why a competitor dominates).
   - Method:
     - Capture or review the frozen prompt set unchanged across target AI engines in fresh anonymous sessions (never fabricate AI responses, rankings, or citations).
     - Build a **competitor leaderboard** showing recommendation/mention frequency (`competitor_ranking`), positioning, cited sources, and **recurring reasons** each company is recommended (keep raw rows; never collapse into a 0–100 score).
     - Identify **cross-question, cross-engine leverage sources** (`cited_pages`, `cited_domains`)—third-party articles, directories, reviews, and community threads that repeatedly influence recommendations across multiple buying questions and engines.
     - Reverse-engineer competitors' content, positioning, and third-party distribution to pinpoint what concrete information, proof, or coverage they supply that the brand lacks.
   - Gate: Record exact prompt, platform, consumer/API/dataset source, model/session condition, locale, and date. Separate `mentioned`, `recommended`, `caveat`, `own_site_cited`, and `not_observed` (exclude branded prompts from neutral discovery denominators). Read decisive cited pages and classify recurring sources (`owned`, `directory/profile`, `review/editorial`, `community`, `video`, `competitor`). If no live capture is available, still provide concrete on-site AEO/GEO edits plus a ready-to-run manual prompt test set labeled `pre-observation` (never fabricate citation rates).
   - Diagnosis-only stop: If the request is strictly a visibility baseline or gap audit, stop here (or after Step 3's site audit) with prioritized findings and evidence gaps.
3. **Audit the owned site against observed gaps and diagnose AI access**
   - Skills: [seo-geo](seo-geo/SKILL.md) + [technical-audit](technical-audit/SKILL.md)
   - Method: Audit owned pages directly against Step 2's competitor and citation findings—naming the exact URLs, sections, and facts to create, improve, or correct. Check `robots.txt` directives (distinguishing training crawlers, search crawlers, and user-triggered retrieval), live HTTP/WAF challenges, cited `404` URLs, and raw-HTML rendering of pricing, specs, comparisons, and policies (not JS-only or login-gated). Reconcile inaccurate, outdated, or missing brand facts across owned docs and third-party pages. Do not treat a missing `llms.txt` as a defect, and do not add `FAQPage` markup to chase retired Google FAQ rich results.
4. **Bucket into `OWN / CLAIM / EARN / CORRECT`, rank, and build a time-boxed execution plan**
   - Classify every opportunity from Steps 2–3 by leverage:
     - **OWN**: owned pages, comparison/spec sections, structured facts, and technical access fixes you directly control.
     - **CLAIM**: directories, listings, marketplaces, and brand profiles you can update directly.
     - **EARN**: editorial mentions, reviews, roundups, videos, and community threads—prioritizing placements that influence multiple buying questions.
     - **CORRECT**: inaccurate, outdated, or conflicting brand facts on owned mirrors or third-party pages.
   - Rank every opportunity by **commercial impact**, **number of buying questions affected**, **strength of supporting evidence**, **implementation difficulty**, and **time required to execute**.
   - When strategy or roadmap output is requested, assemble a concrete **time-boxed execution plan** (typically 30–60 days; optionally hand off broader site sequencing to [seo-plan](seo-plan/SKILL.md)) listing exact URLs, content briefs, claimable profiles, target publications/threads, technical fixes, and measurable objectives, and persist it to the Plans board (`./seo --project <id> plans add --title "..." --goal "..." --skill aeo-strategy --evidence <report> --items-json <items.json> --json`).
5. **Execute authorized on-site updates and prepare human-reviewable off-site queues**
   - On-site (`OWN` / owned `CORRECT`, applying [reader-experience-review](reader-experience-review/SKILL.md) to all reader-facing prose):
     - Existing page ranks top 5 with an observable direct-answer or snippet slot → [featured-snippet-optimizer](featured-snippet-optimizer/SKILL.md) (self-contained answer block) + [improve-content](improve-content/SKILL.md)
     - Missing or thin page coverage → [content-brief](content-brief/SKILL.md) (`[CONSENSUS]` baseline + `[PROOF]` verifiable first-party facts; mark missing evidence `[NEEDS PROOF]`) → [write-content](write-content/SKILL.md) or [improve-content](improve-content/SKILL.md) + [schema](schema/SKILL.md) (truthful, visible, supported markup only).
   - Off-site (`CLAIM` / `EARN` / external `CORRECT`, human-review boundary—branch only into source types that actually recurred in Step 2; never auto-post, astroturf, or auto-outreach):
     - Ranking or AI-cited Reddit threads → [reddit-serp](reddit-serp/SKILL.md) (four-gate qualification + disclosure-first reply drafts for human approval).
     - Video or walkthrough citations → [youtube-seo](youtube-seo/SKILL.md) (`00:00` searchable chapters, companion embed summary, verifiable `VideoObject`).
     - Recurring third-party lists, reviews, directories, or inaccurate citations → [linkbuilding](linkbuilding/SKILL.md) + [page prospecting](linkbuilding/references/page-prospecting.md) (prioritized claim, inclusion, or correction targets with contact provenance for manual outreach).
6. **Log shipped changes and run repeatable fresh-session testing**
   - Command: `./seo --project <id> changes add --url <url> --type content --hypothesis "..." --metric clicks --metric impressions --changed-at YYYY-MM-DD --review-date YYYY-MM-DD --json` (use `--type content`, `schema`, `metadata`, or `technical` for shipped on-site edits).
   - Re-check gate: Establish a repeatable testing cadence by re-running the **exact same frozen buying-question set** in fresh anonymous sessions under comparable platform and locale conditions (`./seo --project <id> geo metrics --json`) alongside `./seo --project <id> changes evaluate <change_id> --refresh-gsc --json` and available GA4 qualified-traffic/acquisition metrics. Keep AI recommendation/citation observations separate from GSC/GA4/business outcomes; never treat `not_observed` as zero, combine unlike captures into a trend, or claim causal citation lift.

**Stop / done:** Grounded context and frozen buying-question set, observed visibility/citation baseline with competitor leaderboard and recurring leverage sources, verified site/access diagnosis, ranked `OWN / CLAIM / EARN / CORRECT` backlog (and time-boxed execution plan when requested), authorized on-site updates plus human-reviewable off-site queues, and logged changes with repeatable re-check criteria are recorded with evidence pointers.

---

## Competitor SEO and AI search reverse-engineering

**When to use:** Dissecting how a target domain wins Google Search traffic and AI answer recommendations (`full`, `seo`, `aeo`, or `gap` mode against your own site) to produce a stage-calibrated playbook and explicit Do-Not-Copy guardrails.

1. **Scope mode and collect baseline public + Workbench evidence**
   - Skills/CLI: [reverse-engineer-seo](reverse-engineer-seo/SKILL.md) + `./seo --project <id> backlinks status --json` (and `./seo --project <id> gsc performance --days 28 --compare --json` / `./seo --project <id> pages refresh --json` in `gap` mode).
   - Fetch free public signals first (`sitemap.xml`, `robots.txt`, representative page HTML); reuse supplied exports or authorized connectors via [seo-dataforseo](seo-dataforseo/SKILL.md) and [backlinks](backlinks/SKILL.md) only when needed and confirmed.
2. **Peel Stage context and Google SEO layers (skip in `aeo` mode)**
   - Establish SEO start/inflection timing, trajectory + 6-month drop warning check, brand vs. non-brand split, additive keyword groups, `sitemap.xml` hit rate per page family, within-family winner-vs-loser page anatomy, and backlink acquisition loops (enforcing minimum sample counts and Simpson's paradox guards).
3. **Peel AI search visibility and reconcile with Google winners (skip in `seo` mode)**
   - Skills: [ai-prompt-research](ai-prompt-research/SKILL.md) → [ai-visibility-audit](ai-visibility-audit/SKILL.md) → [seo-geo](seo-geo/SKILL.md).
   - Run grounded buyer prompts across neutral families, verify brand facts against official pages, check `robots.txt` + raw-HTML parity, and test whether AI cites the target's Google winners or third-party roundups.
4. **Deliver horizon-grouped playbook, Sankey companion, Do-Not-Copy guardrails, and hand-offs**
   - Deliver the 5-section project report with Short term / Mid-term / Long term moves, `What NOT to copy`, and comparable measurement re-checks; when keyword-to-page visit rows are observed, generate the self-contained 6-column interactive Sankey HTML dashboard (`scripts/render_teardown_sankey.py`).
   - Hand selected targets to [keyword-research](keyword-research/SKILL.md), multi-competitor comparisons to [competitive-landscape](competitive-landscape/SKILL.md), Reddit/listicle queues (drafts only) to [reddit-serp](reddit-serp/SKILL.md) / [linkbuilding](linkbuilding/SKILL.md), and implementation sequencing to [seo-plan](seo-plan/SKILL.md).

**Stop / done:** Report accounts additively for every sampled layer, separates `observed` from `hypothesis` and `not_observed`, pairs Google winners with AI citation sources, and lists stage-calibrated moves alongside explicit Do-Not-Copy patterns.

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
   - Skills/CLI: [drift](drift/SKILL.md) + `./seo --project <id> changes add --url <url> --type redirect --hypothesis "..." --metric clicks --changed-at YYYY-MM-DD --review-date YYYY-MM-DD --json`

**Stop / done:** Full URL inventory, verified single-hop redirect/`410` map, live HTTP verification results (post-deploy), and change log entry are saved without breaking existing links.

---

## High-traffic, low-conversion diagnosis

**When to use:** A product, collection, or landing page ranks and brings organic clicks, but add-to-cart, leads, or purchases lag.

1. **Inspect aligned search and business funnel evidence**
   - Command: `./seo --project <id> statistics collect --json` (or reuse fresh `audits/content-portfolio/latest.json` and `audits/business-signals/latest.json`).
   - Gate: Check GA4 standard-event tracking coverage (`view_item`, `add_to_cart`, `begin_checkout`, `purchase`) across **all channels** first—zero organic purchases alone never prove broken tracking, and Shopify revenue is product-level all-channel context rather than channel attribution.
2. **Sample optional behavior friction (skip if `not_collected`)**
   - Command: `./seo --project <id> clarity recordings --start YYYY-MM-DD --end YYYY-MM-DD --url <url> --rage-click --dead-click --js-error --json` (check `./seo --project <id> clarity status --json` first). Treat recording findings as exploratory samples, never population error rates.
3. **Branch strictly by observed bottleneck**
   - Search intent or page-type mismatch → [seo-sxo](seo-sxo/SKILL.md) + [keyword-deep-dive](keyword-deep-dive/SKILL.md)
   - Above-the-fold clarity, proof, form/popup, or registration/checkout friction → [page-cro](page-cro/SKILL.md) + [copywriting](copywriting/SKILL.md)
   - Missing standard events across all channels → [analytics-tracking](analytics-tracking/SKILL.md)
4. **Scope experiment (when useful) and log the change**
   - Skill/CLI: [ab-test-setup](ab-test-setup/SKILL.md) (only when a controlled test is warranted) → `./seo --project <id> changes add --url <url> --type other --hypothesis "..." --metric organic_sessions --metric key_events --metric conversions --changed-at YYYY-MM-DD --review-date YYYY-MM-DD --json` (use `content`, `technical`, or `other` as applicable)

**Stop / done:** Primary bottleneck is isolated with evidence (separating tracking, intent, UX friction, and persuasion), prioritized fix or experiment is scoped, and the change is logged for review.

---

## Query cannibalization and consolidation

**When to use:** Pages `Query conflicts` or `consolidate_review` flags multiple URLs competing for the same query cluster.

1. **Pull portfolio conflict signals**
   - Command: `./seo --project <id> pages refresh --json` and inspect URL shares, HHI, and total impressions in `audits/content-portfolio/latest.json`.
2. **Check live SERP dominant page type**
   - Skill: [keyword-deep-dive](keyword-deep-dive/SKILL.md)
3. **Apply the three-way decision tree**
   - **Same-intent overlap or duplicates:** Consolidate the best sections into one primary owner via [improve-content](improve-content/SKILL.md), plan a 1-to-1 single-hop `301` via [domain-migration](domain-migration/SKILL.md), and update single-owner mapping in `context/target-keywords.md` via [project-context](project-context/SKILL.md).
   - **Distinct sub-intents (for example, buying guide vs. commercial product/collection page):** Differentiate each page's angle and route contextual in-body links from the informational page to the commercial owner via [internal-link-review](topic-cluster-planning/references/internal-link-review.md).
   - **Legitimate brand or locale coexistence:** Verify [seo-hreflang](seo-hreflang/SKILL.md) and self-referencing canonicals, and record a do-not-merge decision.
4. **Log authorized changes**
   - Command: `./seo --project <id> changes add --url <url> --type content --hypothesis "..." --metric clicks --changed-at YYYY-MM-DD --review-date YYYY-MM-DD --json` (never auto-merge or auto-redirect without approval).

**Stop / done:** Each flagged query conflict has an explicit consolidate, differentiate, or keep decision tied to SERP evidence and `context/target-keywords.md`.

---

## Statistically gated CTR sprint

**When to use:** Selecting which page-1 URLs genuinely warrant title, meta description, or snippet updates without chasing statistical noise.

1. **Refresh statistical CTR opportunities**
   - Command: `./seo --project <id> statistics collect --json` and prioritize Pages `CTR opportunity` / `improve_snippet` rows that **survive Benjamini-Hochberg FDR** with meaningful `recoverable clicks`. Keep raw p-values and adjusted q-values visible; on smaller sites where few or no rows clear BH-FDR, still propose the top practical snippet/title quick wins clearly tagged `directional (below FDR threshold)` rather than returning an empty sprint.
2. **Verify live SERP layout**
   - Skill: [keyword-deep-dive](keyword-deep-dive/SKILL.md) (distinguish weak snippet appeal from structural SERP suppression such as AI Overviews, Shopping ads, or local packs).
3. **Branch by opportunity type**
   - Observable snippet opportunity → [featured-snippet-optimizer](featured-snippet-optimizer/SKILL.md)
   - Weak title/description click reason → [page-audit](page-audit/SKILL.md) + [metadata-writing](page-audit/references/metadata-writing.md) and `./seo --project <id> metadata update <handle> --seo-title "..." --dry-run --json`
4. **Log authorized metadata or snippet updates**
   - Command: `./seo --project <id> changes add --url <url> --type metadata --hypothesis "..." --metric ctr --metric clicks --changed-at YYYY-MM-DD --review-date YYYY-MM-DD --json`

**Stop / done:** Only SERP-verified pages (prioritizing FDR-qualified rows, with lower-sample candidates tagged `directional`) receive scoped snippet/metadata proposals with dry-run checks and scheduled review dates.

---

## Post-launch outcome review and iteration

**When to use:** Scheduled SEO changes reach their review date and need structured scale, follow-up, rollback, or wait decisions.

1. **List due changes and evaluate comparable windows**
   - Commands: `./seo --project <id> changes list --due --json` → `./seo --project <id> changes evaluate <change_id> --refresh-gsc --json` (supply an explicit full-property GSC artifact when more than 25 URLs changed). Verify `context/measurement-regimes.jsonl` comparability first.
2. **Apply the four-outcome action tree** (verdicts are descriptive pre/post evidence, never causal proof)
   - `winning`: Extract what worked, store verified evidence in `context/proof/` via [project-context](project-context/SKILL.md), and scale repeatable patterns via [seo-plan](seo-plan/SKILL.md) or [programmatic-seo](programmatic-seo/SKILL.md).
   - `no_change`: Check crawl/index/render pickup via [technical-audit](technical-audit/SKILL.md) + [seo-google](seo-google/SKILL.md) (URL Inspection reports indexed-version status, not a live crawl), then reassess intent or internal-link gaps.
   - `regressing`: Separate market or seasonal shifts from change impact via [drift](drift/SKILL.md) + [gsc-traffic-diagnosis](gsc-traffic-diagnosis/SKILL.md) before rolling back or narrowing fixes.
   - `insufficient_data`: Never treat as zero effect or auto-revert; document the cause (unobserved URL, low impressions, or non-comparable window) and extend the review window.
3. **Record the review decision**
   - Command: `./seo --project <id> changes status <change_id> reviewed --note "..." --json`

**Stop / done:** Every due change has a recorded evidence-backed disposition and concrete next step (scale, refine, investigate regression, or wait).
