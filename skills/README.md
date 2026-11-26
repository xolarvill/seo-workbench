# Local skills: choose by task

Start from the user's goal, current project decisions, artifacts and evidence. Find the matching task below, then read that `SKILL.md` before applying its method. A specific request can go straight to its specialist. Use [seo](seo/SKILL.md) when the scope itself needs sorting out.

This is navigation, not an allowlist or a required sequence. Combine methods only where the task benefits; search local modules when these examples do not fit. Inputs below describe useful evidence, not a questionnaire or a reason to block on every missing field. Reuse adequate current artifacts and ask only for essential missing information. Outputs describe possible deliverables; the user's requested scope and format control delivery.

## Start from a scenario (multi-skill playbooks)

For multi-step goals, start from [PLAYBOOKS.md](PLAYBOOKS.md) instead of guessing skill combinations. Each playbook chains local `./seo` CLI commands with canonical skills, handoffs, skip conditions, and stop rules (optional recipes—skip steps when current evidence already exists):

| Scenario | Recommended chain | Playbook |
|---|---|---|
| Site doesn't rank / onboarding triage | `evidence` + `tech-audit` → `site-audit` (4-tier triage) → `technical-audit` / `headless-precheck` / `sitemap` | [Site diagnosis and triage](PLAYBOOKS.md#site-diagnosis-and-triage) |
| Organic traffic drop or fluctuation | `gsc-traffic-diagnosis` → branch to `drift` / `technical-audit` / `keyword-deep-dive` / `improve-content` → `changes add` | [Organic traffic drop or fluctuation](PLAYBOOKS.md#organic-traffic-drop-or-fluctuation) |
| Page 2 breakthrough or decaying page | `pages refresh` → `keyword-deep-dive` + `semantic-gap-analysis` → `improve-content` + `internal-link-review` → `changes add` | [Page-two breakthrough and content refresh](PLAYBOOKS.md#page-two-breakthrough-and-content-refresh) |
| New article built for search & AI citations | `keyword-research` / `seo-cluster` → `project-context` → `content-brief` → `write-content` → `schema` / `images` → `import-draft` | [Proof-backed new content](PLAYBOOKS.md#proof-backed-new-content) |
| `/vs` & alternatives pages + money-page linking | `competitive-landscape` → `competitor-alternatives` + `seo-competitor-pages` → `copywriting` / `page-cro` → `internal-link-review` | [Competitor comparison and commercial routing](PLAYBOOKS.md#competitor-comparison-and-commercial-routing) |
| AEO/GEO optimization or missing from ChatGPT / Perplexity / AI Overviews | `ai-prompt-research` (反推用户问法) → `ai-visibility-audit` / `competitive-landscape` → `seo-geo` + `featured-snippet-optimizer` / `content-brief` → `reddit-serp` / `youtube-seo` / `linkbuilding` → `changes add` | [AI search visibility and GEO](PLAYBOOKS.md#ai-search-visibility-and-geo) |
| Domain move, subdomain consolidation, or URL restructure | `domain-migration` → `sitemap` + `technical-audit` → `drift` + `changes add` | [Domain or URL migration](PLAYBOOKS.md#domain-or-url-migration) |
| High traffic but low conversion | `statistics collect` → `clarity recordings` → `seo-sxo` / `page-cro` / `form-cro` / `analytics-tracking` → `changes add` | [High-traffic, low-conversion diagnosis](PLAYBOOKS.md#high-traffic-low-conversion-diagnosis) |
| Multiple pages competing for the same query | `pages refresh` → `keyword-deep-dive` → `improve-content` + `domain-migration` / `internal-link-review` → `changes add` | [Query cannibalization and consolidation](PLAYBOOKS.md#query-cannibalization-and-consolidation) |
| Low CTR on page 1 (FDR-qualified) | `statistics collect` (FDR gate) → `keyword-deep-dive` → `featured-snippet-optimizer` / `page-audit` → `changes add` | [Statistically gated CTR sprint](PLAYBOOKS.md#statistically-gated-ctr-sprint) |
| Due SEO change review (scale / refine / rollback) | `changes list --due` → `changes evaluate --refresh-gsc` → branch by verdict → `changes status` | [Post-launch outcome review and iteration](PLAYBOOKS.md#post-launch-outcome-review-and-iteration) |

## Find the right task

| What the user needs | Go to |
|---|---|
| Decide priorities, audiences, topics or page ownership | [Context and strategy](#context-and-strategy), [Search research and architecture](#search-research-and-architecture) |
| Write an article, refresh a page, edit a paragraph or prepare a CMS draft | [Writing and editing](#writing-and-editing) |
| Diagnose ranking, content, metadata or credibility | [Page and search experience](#page-and-search-experience) |
| Inspect crawling, rendering, structured data, images or regional SEO | [Technical and specialist SEO](#technical-and-specialist-seo) |
| Explain a traffic change, compare releases, inspect links or check tracking | [Measurement and links](#measurement-and-links) |
| Improve a landing page, form, popup, registration, activation or upgrade | [Conversion and experiments](#conversion-and-experiments) |
| Prepare emails, social posts, ads or a launch | [Distribution and launch](#distribution-and-launch) |
| Choose pricing, referrals, free tools or growth tactics | [Offers and growth](#offers-and-growth) |

For all reader-facing prose, [reader-experience-review](reader-experience-review/SKILL.md) is the single expression method during drafting and revision. Domain skills supply research, offer facts, structure and execution. Voice samples are inputs; editing references are diagnostics. They do not require separate style passes. Use [evidence to prose](reader-experience-review/references/evidence-to-prose.md) to turn evidence into supported claims and reader-useful conditions; keep internal verification notes in the existing task artifact.

## Context and strategy

| Skill and trigger | Useful inputs | Expected output | Combine when useful |
|---|---|---|---|
| [project-context](project-context/SKILL.md): maintain audience, voice and target keyword lifecycle | Existing context, keyword decisions and research | Current/candidate/removed target register with decision links and page assignments | product-marketing-context for offer positioning; [keyword maintenance](../docs/reference/keyword-context-maintenance.md) for update rules |
| [product-marketing-context](product-marketing-context/SKILL.md): clarify positioning, alternatives, customer pains and offer | Product facts, customer language, current positioning | Reusable product-marketing context | project-context for SEO and brand context; reuse shared facts |
| [seo](seo/SKILL.md): a broad SEO request needs scoping or several capabilities | Goal, site/project, existing artifacts | Scoped method selection and evidence needs | Relevant direct specialists; skip this router for a clear task |
| [seo-plan](seo-plan/SKILL.md): build a site-level SEO roadmap | Goals, markets, resources, current performance and site inventory | Prioritized SEO roadmap | site-audit for an unknown baseline; content-strategy for editorial choices |
| [reverse-engineer-seo](reverse-engineer-seo/SKILL.md): explain one site's acquisition patterns | Named site, market, public pages and available ranking/link evidence | Page-family/query-pattern teardown and transferable moves | competitive-landscape for multiple sites; seo-plan for the user's roadmap |
| [competitive-landscape](competitive-landscape/SKILL.md): analyze where a site is behind or ahead of named competitors | Target site, market, named competitors or observed SERP evidence, current project artifacts | Competitor register, observed comparison and evidence gaps | seo-geo for AI citations; backlinks for provider gaps; seo-plan for the roadmap |
| [content-strategy](content-strategy/SKILL.md): decide what to publish and why | Audience, offer, channel goals, content inventory | Content priorities and editorial direction | keyword-deep-dive for a search question; topic-cluster-planning for a topic hub |
| [seo-flow](seo-flow/SKILL.md): use FLOW or select a prompt from that framework | Current question and available evidence | Relevant Find/Leverage/Optimize/Win prompts applied to the task | The corresponding research, link, content or conversion specialist |

## Search research and architecture

| Skill and trigger | Useful inputs | Expected output | Combine when useful |
|---|---|---|---|
| [keyword-research](keyword-research/SKILL.md): discover opportunities from seeds, customers, GSC or competitor gaps | Project context, market and available observations | Candidate shortlist, fit and existing/proposed pages | keyword-deep-dive for one query; seo-cluster for grouping |
| [keyword-deep-dive](keyword-deep-dive/SKILL.md): assess one query's intent, competitors and opportunity | Query, market, current page if any, current SERP evidence | Query research and recommended page scope | seo-sxo for page-type mismatch; content-brief for a writing handoff |
| [topic-cluster-planning](topic-cluster-planning/SKILL.md): plan a hub, spokes and internal links from a seed topic | Topic, site inventory, existing page owners | Topic architecture, page roles and link plan | keyword-deep-dive for disputed intent; seo-cluster for a supplied keyword set |
| [seo-cluster](seo-cluster/SKILL.md): group many keywords using observed SERP overlap | Keyword set and comparable SERP results | Keyword groups, page ownership and link matrix | topic-cluster-planning for editorial hub/spoke decisions |
| [semantic-gap-analysis](semantic-gap-analysis/SKILL.md): identify missing entities, subtopics or relationships on a page | Target query, page and relevant competitor content | Specific coverage gaps and additions | content-brief for a scoped update; improve-content when rewriting is requested |
| [content-brief](content-brief/SKILL.md): scope a new article or a keep/strengthen/add update | Reader task, page/topic, adequate research, business expertise | Writer-ready brief or bounded update scope | expert-interview for essential first-party gaps; write-content or improve-content for execution |
| [programmatic-seo](programmatic-seo/SKILL.md): plan many useful pages from templates and datasets | Dataset, query patterns, site architecture and unique page value | Template, data-quality and rollout plan | seo-cluster for page ownership; technical-audit for crawl/indexing design |

## Writing and editing

| Skill and trigger | Useful inputs | Expected output | Combine when useful |
|---|---|---|---|
| [write-content](write-content/SKILL.md): write an article with title craft, or hand off an approved article as a draft | Brief/research or approved article, project context, requested delivery mode | Article or validated draft/CMS handoff | reader-experience-review during composition; title-craft reference before drafting; draft-handoff reference for import work |
| [improve-content](improve-content/SKILL.md): substantially refresh an existing article | Page text, intended outcome, adequate page/search evidence | Scoped article revision | reader-experience-review for expression; write-content title craft when the title is in scope; content-brief if scope remains undecided |
| [reader-experience-review](reader-experience-review/SKILL.md): compose or review prose, fix confusion, unnecessary disclaimers or imagined opposition | Text or writing task, real reader, relevant facts | Requested prose, local edits or review; clear text may stay unchanged | A domain skill only for a substantive research or business question |
| [copywriting](copywriting/SKILL.md): create or rewrite marketing-page copy, headlines or CTAs | Audience, offer, approved claims, page goal | Requested marketing copy | reader-experience-review for expression; page-cro for page-level conversion diagnosis |
| [copy-editing](copy-editing/SKILL.md): review existing marketing copy's offer, proof, benefits or real objections | Existing copy, offer facts and documented customer concerns | Relevant marketing findings or requested edits | reader-experience-review for expression; copywriting if a new copy structure is needed |
| [expert-interview](expert-interview/SKILL.md): extract knowledge from an available subject expert | Topic, intended use and expert's answers | Attributed first-party knowledge record | content-brief, write-content or improve-content when that knowledge fills a real gap |

A wording-only task starts with reader-experience-review. A substantial article refresh uses improve-content; a marketing offer rewrite uses copywriting. Copy-editing contributes marketing diagnostics within the same expression method. An approved article awaiting import uses write-content's delivery mode; it does not restart research or an interview.

## Page and search experience

| Skill and trigger | Useful inputs | Expected output | Combine when useful |
|---|---|---|---|
| [site-audit](site-audit/SKILL.md): diagnose a whole site or multiple templates | Project scope, page inventory, existing audits and performance evidence | Prioritized site findings and chosen specialist checks | technical-audit, page-audit and relevant specialists for observed issues |
| [page-audit](page-audit/SKILL.md): diagnose one URL's SEO or review only its metadata | Page, target query if relevant, current evidence | Scoped page findings or metadata recommendations | semantic-gap-analysis for coverage; eeat-audit for credibility |
| [seo-content](seo-content/SKILL.md): assess content usefulness, supporting evidence and quality | Page content, intended reader, facts and search context | Content-quality findings and useful changes | eeat-audit for detailed credibility; reader-experience-review for wording |
| [eeat-audit](eeat-audit/SKILL.md): examine experience, expertise and trust evidence | Page, author/organization information, verifiable supporting material | Editorial evidence gaps and concrete improvements | seo-content for broader usefulness; diagnostic scores are not Google scores |
| [seo-sxo](seo-sxo/SKILL.md): check whether the page type and experience match search intent | Query, current SERP, page and user task | Page-type diagnosis and experience recommendations | keyword-deep-dive for query research; page-cro for on-page conversion |
| [featured-snippet-optimizer](featured-snippet-optimizer/SKILL.md): adapt a relevant answer to an observed snippet opportunity | Query, page, current rankings and observed SERP format | Targeted answer-section recommendation | keyword-deep-dive if intent or SERP evidence is missing |
| [competitor-alternatives](competitor-alternatives/SKILL.md): plan a comparison/alternatives page around buyer decisions | Verified product/competitor facts, audience, evaluation criteria | Page format, comparison scope and copy direction | seo-competitor-pages for search implementation; copywriting for final marketing copy |
| [seo-competitor-pages](seo-competitor-pages/SKILL.md): design the SEO structure of comparison/alternatives pages | Competitive query, verified comparison facts, page inventory | Query/page structure, content and markup recommendations | competitor-alternatives for buyer framing; schema for supported markup |
| [ai-prompt-research](ai-prompt-research/SKILL.md): discover and select candidate AI questions / 反推用户问法 | Audience/job, market and observed customer/query language | Provenance-labelled prompt groups and proposed observation set | ai-visibility-audit for actual answer evidence |
| [ai-visibility-audit](ai-visibility-audit/SKILL.md): audit brand recommendations and cited sources | Actual dated answers, prompts, market and capture conditions | Evidence-backed visibility findings and actions | ai-prompt-research only if discovery is needed; seo-geo for page checks |
| [seo-geo](seo-geo/SKILL.md): diagnose page-level AI access and answer usefulness | Page, user job, eligible access/content observations | Specific page diagnosis and changes | ai-visibility-audit for cross-answer visibility; technical-audit for access issues |

Site-audit coordinates multi-page diagnosis; technical-audit handles technical questions; page-audit scopes a single page. Seo-content examines usefulness, eeat-audit examines credibility, and reader-experience-review owns expression. For comparison pages, use competitor-alternatives for the offer/evaluation decision and seo-competitor-pages for search structure; share research rather than creating two competing briefs.

## Technical and specialist SEO

| Skill and trigger | Useful inputs | Expected output | Combine when useful |
|---|---|---|---|
| [technical-audit](technical-audit/SKILL.md): investigate crawling, indexing, rendering or technical SEO | Eligible raw/rendered evidence, crawl scope and relevant field data | Technical findings and bounded recheck plan | headless-precheck for raw/rendered parity; relevant specialist checks |
| [headless-precheck](headless-precheck/SKILL.md): inspect headless raw HTML and rendering parity | Target routes and project-scoped evidence | Raw/rendered risks and evidence gaps | technical-audit for the wider technical diagnosis |
| [schema](schema/SKILL.md): inspect, validate or prepare structured data | Eligible page content, existing markup, requested schema type | Markup findings or supported JSON-LD | seo-ecommerce or seo-local for domain context; current search-eligibility reference |
| [sitemap](sitemap/SKILL.md): inspect or prepare XML sitemap structure | Sitemap files, canonical URL inventory and collection coverage | Sitemap findings or generation plan | technical-audit for crawl/indexing implications |
| [images](images/SKILL.md): inspect alternatives, image delivery, loading or file assets | Page/image evidence, asset purpose and available files | Image-specific findings or requested asset changes | seo-image-gen for new visuals; field data for performance verdicts |
| [seo-image-gen](seo-image-gen/SKILL.md): prepare or create SEO image assets | Placement, dimensions, brand assets and references | Image brief and tool-generated asset when a provider is available | images for alt/delivery checks; current environment's image-tool skill |
| [seo-ecommerce](seo-ecommerce/SKILL.md): inspect product/category SEO or marketplace visibility | Product pages, catalog facts, available marketplace evidence | Ecommerce findings and product/category recommendations | schema for product markup; seo-dataforseo for available marketplace data |
| [seo-hreflang](seo-hreflang/SKILL.md): inspect regional/language alternates | Locale/market map, canonical URLs and observed alternate links | Hreflang findings or implementation proposal | technical-audit and sitemap for coverage questions |
| [seo-local](seo-local/SKILL.md): inspect local-business website signals | Location/service-area facts, pages, NAP and available listing evidence | Local site recommendations | seo-maps for platform/listing evidence; schema for truthful local markup |
| [seo-maps](seo-maps/SKILL.md): investigate listings, map visibility, reviews or geo-grid data | Business identity, locations, verified API/export evidence | Platform-scoped maps/listing analysis | seo-local for website changes; seo-dataforseo for available provider operations |
| [domain-migration](domain-migration/SKILL.md): plan and verify domain moves, subdomain consolidations or URL restructures | Sitemaps, route inventory, GSC pages, backlink exports and GA4 landings | 1-to-1 single-hop redirect/410 map and verification checklist | sitemap and technical-audit for launch readiness; drift for post-move comparison |

## Measurement and links

For a GSC decline or fluctuation, start with [gsc-traffic-diagnosis](gsc-traffic-diagnosis/SKILL.md) to isolate site/directory/page losses and apply query/page regex filters. Use seo-google below for collection rather than inventing filter flags.

| Skill and trigger | Useful inputs | Expected output | Combine when useful |
|---|---|---|---|
| [gsc-traffic-diagnosis](gsc-traffic-diagnosis/SKILL.md): isolate site/directory/page GSC drops or fluctuations | Bound GSC property, 28d comparison window and measurement regimes | Scoped loss slice, regex filters and minimal next diagnostic action | seo-google for collection; drift for snapshot regressions |
| [seo-google](seo-google/SKILL.md): analyze GSC, GA4 or CrUX evidence | Bound project/property, exact windows and existing artifacts | Source-appropriate collection or analysis | drift for comparable audit changes; analytics-tracking for instrumentation questions |
| [seo-dataforseo](seo-dataforseo/SKILL.md): select a DataForSEO operation or use provider evidence | Requested field, target, available connector/export and collection scope | Provider operation selection or scoped data analysis | backlinks, seo-maps or keyword-deep-dive for interpretation |
| [drift](drift/SKILL.md): compare releases or audit snapshots for regressions | Immutable snapshots with matching identities and comparable windows | Audit diff, observed changes and gaps | technical-audit for diagnosis; seo-google for search/business context |
| [analytics-tracking](analytics-tracking/SKILL.md): design or audit events, attribution plumbing or measurement | Goals, event definitions, current instrumentation and coverage | Tracking plan, implementation proposal or tracking findings | ab-test-setup for experiments; seo-google for collected Google evidence |
| [backlinks](backlinks/SKILL.md): inspect link profiles, anchors, competitor gaps or changes | Provider-scoped exports/snapshots, target domain and coverage | Link-profile findings or comparable snapshot analysis | linkbuilding for acquisition strategy; seo-dataforseo for available collection |
| [linkbuilding](linkbuilding/SKILL.md): choose link-acquisition tactics | Site maturity, relevant assets, audience and visible authority signals | Acquisition priorities and tactic plan | backlinks for profile evidence; content-strategy for link-worthy assets |

Data-service skills select available evidence operations; specialist skills interpret the domain question. Current Workbench collectors and artifact contracts govern execution. Optional APIs, paid collection, outreach and site changes require their actual tools and applicable authorization; an index entry does not supply an integration.

## Conversion and experiments

| Skill and trigger | Useful inputs | Expected output | Combine when useful |
|---|---|---|---|
| [page-cro](page-cro/SKILL.md): diagnose a homepage, landing page, pricing page or article's conversion | Page, audience, desired action, funnel/behavior evidence if available | Page-level friction findings and prioritized changes | copywriting for requested copy; relevant flow specialist for a localized issue |
| [form-cro](form-cro/SKILL.md): improve a lead, demo, contact or checkout form | Fields, validation, steps, completion evidence | Form friction findings and proposed changes | popup-cro for the overlay context; signup-flow-cro for account creation |
| [popup-cro](popup-cro/SKILL.md): improve a modal, banner, overlay or slide-in | Offer, trigger, audience, display rules and current UI | Offer/timing/display recommendations and requested copy | form-cro for embedded lead fields; analytics-tracking for event coverage |
| [signup-flow-cro](signup-flow-cro/SKILL.md): improve registration, account creation or trial signup | Signup steps, required fields, errors and dropoff evidence | Registration-friction diagnosis and changes | onboarding-cro for what happens after signup; analytics-tracking for missing events |
| [onboarding-cro](onboarding-cro/SKILL.md): improve activation after signup or time to first value | First-run experience, activation definition and behavior evidence | Activation barriers and onboarding changes | email-sequence for lifecycle messages; ab-test-setup for a testable change |
| [paywall-upgrade-cro](paywall-upgrade-cro/SKILL.md): improve in-product upgrades, feature gates or upsells | Current gate/screen, plan entitlements, usage context and offer | Upgrade-flow findings and proposed changes | pricing-strategy for tier/price decisions; copywriting for requested copy |
| [ab-test-setup](ab-test-setup/SKILL.md): design a controlled test of a concrete hypothesis | Hypothesis, variants, eligible audience, baseline and measurement | Experiment design, metrics and analysis plan | analytics-tracking for instrumentation; the relevant CRO skill for diagnosis |

Choose by the point of friction: page persuasion → page-cro; a lead/checkout form → form-cro; overlay timing → popup-cro; account creation → signup-flow-cro; first value after signup → onboarding-cro; in-product upgrade → paywall-upgrade-cro. Public pricing-page persuasion belongs to page-cro; actual pricing/packaging decisions belong to pricing-strategy. An improvement request alone does not require an A/B test.

## Distribution and launch

| Skill and trigger | Useful inputs | Expected output | Combine when useful |
|---|---|---|---|
| [email-sequence](email-sequence/SKILL.md): create welcome, nurture, reactivation or lifecycle emails | Audience, lifecycle trigger, real offer and campaign goal | Sequence plan or requested emails | onboarding-cro for activation context; reader-experience-review for expression |
| [social-content](social-content/SKILL.md): create or repurpose posts for a named platform | Source material, audience, platform and goal | Platform-appropriate posts or content plan | content-strategy for themes; reader-experience-review for expression |
| [paid-ads](paid-ads/SKILL.md): plan or assess paid campaigns, creative or targeting | Channel, offer, budget, audience and campaign evidence | Campaign/creative plan or performance diagnosis | analytics-tracking for conversion events; page-cro for landing-page friction |
| [launch-strategy](launch-strategy/SKILL.md): plan a product/feature release or go-to-market sequence | Product, audience, launch objective, timing and resources | Launch plan and channel priorities | email-sequence, social-content or paid-ads for selected channel work |
| [reddit-serp](reddit-serp/SKILL.md): qualify ranking or AI-cited Reddit threads and draft replies | Observed buyer query or AI citation, open thread and subreddit rules | Qualified thread queue with disclosure-first draft replies | ai-visibility-audit for cited threads; reader-experience-review for natural phrasing |
| [youtube-seo](youtube-seo/SKILL.md): package demo/tutorial videos with searchable chapters and schema | Video notes or transcript, target query and companion page | Title options, `00:00` chapters, embed summary and `VideoObject` | schema for markup eligibility; social-content for clip distribution |

## Offers and growth

| Skill and trigger | Useful inputs | Expected output | Combine when useful |
|---|---|---|---|
| [growth-lead](growth-lead/SKILL.md): prioritize competing growth opportunities | Business goal, constraints, current results and candidate actions | Reasoned priorities and next decisions | The specialist for the selected action; no advisor layer needed for a clear task |
| [pricing-strategy](pricing-strategy/SKILL.md): decide prices, tiers, packaging or value metrics | Customer segments, product economics, current offers and available research | Pricing/packaging options and validation plan | page-cro for public page presentation; paywall-upgrade-cro for in-product delivery |
| [referral-program](referral-program/SKILL.md): design referrals, affiliates or ambassador incentives | Audience, referral behavior, economics and reward constraints | Program mechanics and measurement plan | analytics-tracking for referral events; email-sequence for participant messaging |
| [free-tool-strategy](free-tool-strategy/SKILL.md): evaluate a calculator, generator or free utility as marketing | Audience task, demand, available data and build resources | Tool concept, acquisition role and feasibility plan | keyword-deep-dive for search demand; page-cro for the tool's conversion path |
| [marketing-ideas](marketing-ideas/SKILL.md): generate relevant tactics when direction is open | Product, audience, objective, budget and constraints | Shortlist of applicable marketing ideas | growth-lead for prioritization; selected channel specialist for execution |
| [marketing-psychology](marketing-psychology/SKILL.md): explain a buyer decision using behavioral models | Actual decision, offer, observed behavior and context | Applicable hypotheses and messaging/design implications | page-cro or pricing-strategy for the concrete decision |

## Resume and execute

Read the existing decision or brief, latest artifact, evidence pointers and remaining gaps. Reuse research when its target, market, date and scope still apply. A stored note or checked list cannot schedule work or prove a method complete. Read only references needed for this task; record the chosen method, material omissions and remaining gaps in the existing task artifact. Keep operational evidence there and deliver reader-facing copy in the requested format.

For collection, credentials or delivery, read [Workbench operations](seo/references/workbench-operations.md) and the relevant command's help. Use the local CLI for explicit operations. Project-specific skills add store facts, assets and delivery formats; discover them inside the current project and follow its `AGENTS.md`.

Specialist references live with their owners: [article editing](copy-editing/references/article-editing.md), [internal links](topic-cluster-planning/references/internal-link-review.md), [metadata options](page-audit/references/metadata-writing.md), [SEO editing](improve-content/references/seo-editing.md) and [conversion reasoning](page-cro/references/conversion-analysis.md).

## Sources and maintenance

All 69 repository-wide entrypoints live at `skills/<capability>/SKILL.md`. Capability groupings above describe work, not upstream ownership. Use [the provenance reference](../docs/skill-sources.md) for upstream versions and local changes, [attribution](../third_party/NOTICE.md) for licenses, [the migration map](../docs/history/20261029-skill-layout-migration.md) for old paths, and [the adaptation map](../docs/skill-method-adaptations.json) for preserved specialist/workflow methods. [Historical originals](../third_party/skill-history/seomachine/README.md) support source comparison.

Source recipes are material for judgment and adaptation. Current project facts, evidence eligibility, bounded collectors, project isolation and user authorization govern execution. Source-era article quotas, generic scores and invented authority estimates are not acceptance gates. Preserve useful methods without restoring archived executors or independent prose authorities.
