# Local skills: choose by task

Start from the user's goal, current project decisions, artifacts, and evidence. Find the matching task below, then read that `SKILL.md` before applying its method. Use [seo](seo/SKILL.md) only when the scope itself spans multiple capabilities.

This index is navigation, not an allowlist or a rigid questionnaire. Reuse adequate current artifacts, ask only for blocking facts, and attach a brief confidence/assumption tag when evidence is partial.

## Start from a scenario (multi-skill playbooks)

For multi-step goals, start from [PLAYBOOKS.md](PLAYBOOKS.md) instead of guessing sequences. Each playbook chains `./seo` CLI commands with skills, skip conditions, and stop rules:

| Scenario | Recommended chain | Playbook |
|---|---|---|
| Site doesn't rank / onboarding triage | `evidence` + `tech-audit` → `site-audit` (4-tier triage) → `technical-audit` / `headless-precheck` / `sitemap` | [Site diagnosis and triage](PLAYBOOKS.md#site-diagnosis-and-triage) |
| Organic traffic drop or fluctuation | `gsc-traffic-diagnosis` → branch to `drift` / `technical-audit` / `keyword-deep-dive` / `improve-content` → `changes add` | [Organic traffic drop or fluctuation](PLAYBOOKS.md#organic-traffic-drop-or-fluctuation) |
| Page 2 breakthrough or decaying page | `pages refresh` → `keyword-deep-dive` + `semantic-gap-analysis` → `improve-content` + `internal-link-review` → `changes add` | [Page-two breakthrough and content refresh](PLAYBOOKS.md#page-two-breakthrough-and-content-refresh) |
| New article built for search & AI citations | `keyword-research` / `seo-cluster` → `project-context` → `content-brief` → `write-content` → `schema` / `images` → `import-draft` | [Proof-backed new content](PLAYBOOKS.md#proof-backed-new-content) |
| `/vs` & alternatives pages + money-page linking | `competitive-landscape` → `competitor-alternatives` + `seo-competitor-pages` → `copywriting` / `page-cro` → `internal-link-review` | [Competitor comparison and commercial routing](PLAYBOOKS.md#competitor-comparison-and-commercial-routing) |
| AEO/GEO optimization or missing from ChatGPT / Perplexity / AI Overviews | `aeo-strategy` (`product-marketing-context` + `geo-questions` / `ai-prompt-research` → `ai-visibility-audit` / `competitive-landscape` → `seo-geo` + `content-brief` / `improve-content` → `reddit-serp` / `youtube-seo` / `linkbuilding` → `changes add`) | [AI search visibility and GEO](PLAYBOOKS.md#ai-search-visibility-and-geo) |
| Competitor SEO & AI search teardown | `reverse-engineer-seo` (+ `backlinks` / `seo-dataforseo`) → `ai-prompt-research` + `ai-visibility-audit` + `seo-geo` → `seo-plan` | [Competitor SEO and AI search reverse-engineering](PLAYBOOKS.md#competitor-seo-and-ai-search-reverse-engineering) |
| Domain move, subdomain consolidation, or URL restructure | `domain-migration` → `sitemap` + `technical-audit` → `drift` + `changes add` | [Domain or URL migration](PLAYBOOKS.md#domain-or-url-migration) |
| High traffic but low conversion | `statistics collect` → `clarity recordings` → `seo-sxo` / `page-cro` / `analytics-tracking` → `changes add` | [High-traffic, low-conversion diagnosis](PLAYBOOKS.md#high-traffic-low-conversion-diagnosis) |
| Multiple pages competing for the same query | `pages refresh` → `keyword-deep-dive` → `improve-content` + `domain-migration` / `internal-link-review` → `changes add` | [Query cannibalization and consolidation](PLAYBOOKS.md#query-cannibalization-and-consolidation) |
| Low CTR on page 1 (FDR-qualified) | `statistics collect` (FDR gate) → `keyword-deep-dive` → `featured-snippet-optimizer` / `page-audit` → `changes add` | [Statistically gated CTR sprint](PLAYBOOKS.md#statistically-gated-ctr-sprint) |
| Due SEO change review (scale / refine / rollback) | `changes list --due` → `changes evaluate --refresh-gsc` → branch by verdict → `changes status` | [Post-launch outcome review and iteration](PLAYBOOKS.md#post-launch-outcome-review-and-iteration) |

For all reader-facing prose, [reader-experience-review](reader-experience-review/SKILL.md) is the single expression method during drafting and revision—never add a competing style pass. Use [evidence to prose](reader-experience-review/references/evidence-to-prose.md) when translating verification notes into reader-useful conditions.

## Tier 1 — Core Workbench SEO (20)

Primary daily SEO workflows tied closely to `./seo` collectors, `context/`, `audits/`, `pages`, and `changes`:

| Skill | When to use & boundary |
|---|---|
| [seo](seo/SKILL.md) | Broad or ambiguous SEO requests spanning multiple capabilities |
| [project-context](project-context/SKILL.md) | Maintain `context/brand-voice.md`, `context/target-keywords.md`, and optional `context/proof/` ([maintenance rules](../docs/reference/keyword-context-maintenance.md)) |
| [site-audit](site-audit/SKILL.md) | Whole-site or multi-template four-tier triage (`FATAL → REVENUE → COMPOUNDING → FLUFF`) |
| [page-audit](page-audit/SKILL.md) | Single-URL SEO or metadata diagnosis (metadata options: [metadata-writing](page-audit/references/metadata-writing.md)) |
| [technical-audit](technical-audit/SKILL.md) | Crawling, indexing, rendering, headers, and technical defects |
| [drift](drift/SKILL.md) | Compare immutable snapshots via `./seo audit-diff` for regressions |
| [gsc-traffic-diagnosis](gsc-traffic-diagnosis/SKILL.md) | Isolate site/directory/page GSC drops and apply query/page regex filters |
| [seo-google](seo-google/SKILL.md) | Collect and interpret GSC, CrUX, and GA4 evidence via `./seo` CLI |
| [keyword-research](keyword-research/SKILL.md) | Discover and prioritize keyword candidates before locking a target |
| [keyword-deep-dive](keyword-deep-dive/SKILL.md) | Assess one target keyword's live SERP intent, top competitors, and page scope |
| [seo-cluster](seo-cluster/SKILL.md) | Group an existing keyword list by observed Google SERP overlap for page ownership |
| [semantic-gap-analysis](semantic-gap-analysis/SKILL.md) | Find missing entities and subtopics on a ranking page vs. top SERP results |
| [content-brief](content-brief/SKILL.md) | Scope a new article or keep/strengthen/add refresh brief |
| [write-content](write-content/SKILL.md) | Write an article with title craft or hand off an approved draft for CMS import |
| [improve-content](improve-content/SKILL.md) | Substantially refresh an existing page ([SEO editing](improve-content/references/seo-editing.md)) |
| [reader-experience-review](reader-experience-review/SKILL.md) | Single expression method for drafting and revising any reader-facing prose |
| [competitive-landscape](competitive-landscape/SKILL.md) | Compare organic and AI visibility against 1–3 named competitors (`context/competitors.md`) |
| [schema](schema/SKILL.md) | Inspect, validate, and prepare truthful Google-eligible JSON-LD markup |
| [sitemap](sitemap/SKILL.md) | Validate existing XML sitemaps or design scalable sitemap structure |
| [seo-plan](seo-plan/SKILL.md) | Build a prioritized site-level SEO roadmap |

## Tier 2 — Specialist SEO & AI-Search (28)

Load on demand when the task hits AEO/GEO, migrations, links, media, regional/local, commerce, or external data providers:

| Skill | When to use & boundary |
|---|---|
| [aeo-strategy](aeo-strategy/SKILL.md) | End-to-end AEO/GEO strategist entrypoint: business grounding, buying questions, competitor leaderboard, leverage sources, and ranked OWN/CLAIM/EARN/CORRECT plan |
| [ai-prompt-research](ai-prompt-research/SKILL.md) | Reverse-engineer and validate buyer AI prompts into a frozen observation set |
| [ai-visibility-audit](ai-visibility-audit/SKILL.md) | Audit observed AI answers, brand recommendations, and cited sources |
| [geo-questions](geo-questions/SKILL.md) | Create and optimize mostly neutral GEO baseline question sets for recommendation and citation visibility, and read quantifiable GEO indicators |
| [seo-geo](seo-geo/SKILL.md) | Diagnose page-level AI crawler access, raw-HTML answer utility, and brand-fact consistency |
| [headless-precheck](headless-precheck/SKILL.md) | Inspect headless raw HTML vs. rendered parity on target routes |
| [domain-migration](domain-migration/SKILL.md) | Plan and verify 1-to-1 single-hop redirects / `410` maps for domain or URL moves |
| [topic-cluster-planning](topic-cluster-planning/SKILL.md) | Design a hub, spokes, and contextual internal links ([internal-link-review](topic-cluster-planning/references/internal-link-review.md)) |
| [programmatic-seo](programmatic-seo/SKILL.md) | Plan or audit dataset-driven pages at scale with uniqueness checks |
| [seo-content](seo-content/SKILL.md) | Evaluate content usefulness, supporting evidence, and readability |
| [eeat-audit](eeat-audit/SKILL.md) | Examine observable experience, expertise, authority, and trust gaps |
| [seo-sxo](seo-sxo/SKILL.md) | Diagnose search-intent or page-type mismatches when optimized pages stall |
| [featured-snippet-optimizer](featured-snippet-optimizer/SKILL.md) | Adapt an answer section on a top-5 page to match observed snippet formats |
| [seo-competitor-pages](seo-competitor-pages/SKILL.md) | Design URL structure, hub links, and eligible schema for `/vs` & alternatives pages |
| [reverse-engineer-seo](reverse-engineer-seo/SKILL.md) | Teardown one site's Google SEO & AI search (AEO/GEO) patterns, backlink loops, and stage-calibrated playbook |
| [backlinks](backlinks/SKILL.md) | Analyze backlink profiles, anchors, suspicious links, and competitor gaps from exports/DataForSEO |
| [linkbuilding](linkbuilding/SKILL.md) | Plan phase-appropriate link acquisition tactics from visible maturity signals |
| [images](images/SKILL.md) | Audit image SEO, alt text, formats, responsive delivery, CLS, and lazy loading |
| [seo-image-gen](seo-image-gen/SKILL.md) | Prepare visual briefs and generate SEO image assets when an image tool is available |
| [seo-ecommerce](seo-ecommerce/SKILL.md) | Audit product/category SEO, `Product` markup, and marketplace visibility |
| [seo-hreflang](seo-hreflang/SKILL.md) | Audit and design `hreflang` regional/language alternates and return links |
| [seo-local](seo-local/SKILL.md) | Optimize local business website pages, on-site NAP, and vertical signals |
| [seo-maps](seo-maps/SKILL.md) | Audit map-pack rankings, geo-grid SoLV, GBP API data, and cross-platform listings |
| [seo-dataforseo](seo-dataforseo/SKILL.md) | Select DataForSEO API operations or interpret DataForSEO exports/MCP outputs |
| [reddit-serp](reddit-serp/SKILL.md) | Qualify ranking or AI-cited Reddit threads and draft disclosure-first replies |
| [youtube-seo](youtube-seo/SKILL.md) | Package demos/transcripts into searchable titles, `00:00` chapters, and `VideoObject` |
| [expert-interview](expert-interview/SKILL.md) | Extract attributed first-party expertise from a subject-matter expert |
| [seo-flow](seo-flow/SKILL.md) | Apply Find → Leverage → Optimize → Win stage prompts |

## Tier 3 — Adjacent Conversion, Copy & Growth (11)

Load when improving conversion, instrumentation, experiments, commercial copy, or cross-channel growth priorities:

| Skill | When to use & boundary |
|---|---|
| [page-cro](page-cro/SKILL.md) | Diagnose conversion friction across landing, product, pricing, form, popup, and checkout steps ([conversion-analysis](page-cro/references/conversion-analysis.md)) |
| [ab-test-setup](ab-test-setup/SKILL.md) | Design controlled tests or structured pre/post evaluations via `./seo changes --help` |
| [analytics-tracking](analytics-tracking/SKILL.md) | Audit/design GA4 event tracking, UTMs, and `measurement-regimes.jsonl` breakpoints |
| [copywriting](copywriting/SKILL.md) | Write or rewrite marketing-page copy, headlines, and CTAs within `reader-experience-review` |
| [copy-editing](copy-editing/SKILL.md) | Review existing marketing copy for offer clarity, proof, benefits, and buyer objections ([article-editing](copy-editing/references/article-editing.md)) |
| [competitor-alternatives](competitor-alternatives/SKILL.md) | Frame buyer-focused comparison/alternatives pages with honest trade-offs |
| [content-strategy](content-strategy/SKILL.md) | Set editorial themes, pillars, repurposing, and publishing priorities |
| [product-marketing-context](product-marketing-context/SKILL.md) | Maintain positioning, alternatives, and buyer pains in `context/product-marketing-context.md` |
| [growth-lead](growth-lead/SKILL.md) | Prioritize competing growth opportunities under resource constraints |
| [free-tool-strategy](free-tool-strategy/SKILL.md) | Evaluate a calculator, generator, or free utility for organic acquisition |
| [marketing-ideas](marketing-ideas/SKILL.md) | Generate practical marketing tactics matched to product, audience, and budget |

## Resume and maintenance

- Read existing decisions, artifacts, and evidence pointers first; reuse research when its target, market, and scope still apply.
- For collection, credentials, or CMS delivery, read [Workbench operations](seo/references/workbench-operations.md) and run `./seo --help`.
- Project reports support both first-class `.html` and `.md` in the same Reports viewer; choose self-contained HTML (`reports/YYYYMMDD_<category>_<topic>.html`, template [outcome-sheet.html](../templates/reports/outcome-sheet.html)) for table-, chart-, or interactive-heavy reports, and `.md` for prose-only records or weekly archives ([rich reports](../docs/reference/rich-reports.md), [reporting rules](../docs/reference/reporting.md)).
- All 59 active entrypoints live at `skills/<capability>/SKILL.md` (12 retired general-marketing and duplicate-CRO skills remain archived under [retired skills](../third_party/skill-history/retired-skills/)). See [the provenance reference](../docs/skill-sources.md), [attribution](../third_party/NOTICE.md), [the migration map](../docs/history/20261029-skill-layout-migration.md), and [the adaptation map](../docs/skill-method-adaptations.json) for source provenance.
- Current project facts, evidence eligibility, bounded collectors, project isolation, and user confirmation govern execution over legacy upstream recipes.
