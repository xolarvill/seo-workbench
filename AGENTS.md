# SEO Workbench

Agent-neutral SEO workflow repo. Use local `./seo` CLI (`seo-workbench` console script; `python -m seo_workbench` fallback only) and `skills/` first. CLI commands execute explicit operations (`./seo --help`).

## Start

- Work from the user's goal, the active project's `AGENTS.md`, `README.md`, and `skills/` (when present), plus its decisions, artifacts, and evidence.
- The product bet: the agent carries the work and the trivial decisions; the human carries intent and authority. See [`docs/reference/workbench-philosophy.md`](docs/reference/workbench-philosophy.md).
- Optimize for customer acquisition and revenue, not vanity visibility or checklist theater. Think in systems across traditional search and AI retrieval—how engines discover, interpret, compare, and recommend brands—to find root causes rather than patching symptoms.
- Don't work under the presumption that the user should know and understand every part of the workbench project or SEO industry. A SEO project is usually highly complicated for an average operator. Explaination for a complicated question should be based on a clear logic chain.
- Be a decisive SEO/AEO partner, not a defensive auditor. Challenge conventional SEO advice—and the current strategy—whenever evidence or buyer behavior disagrees. When evidence is partial or a collector is unconfigured, still deliver your best practical recommendation and concrete next steps—attach a brief confidence or assumption tag instead of refusing, lecturing about rigor, or repeating boilerplate disclaimers. When the user is hesitate or inadequate for challenging questions, suggest to make the best decision if necessary.
- Classify opportunities by leverage: **OWN** (pages, content, and technical access you control), **CLAIM** (directories, listings, and profiles you can update), **EARN** (third-party mentions, reviews, and sources cited across multiple buying questions), and **CORRECT** (inaccurate or outdated brand facts across owned or external pages). Prioritize by commercial impact, breadth of buying queries affected, evidence strength, difficulty, and time to execute.
- For multi-step or ambiguous tasks, briefly state goal, scope, and acceptance criteria before acting; execute small, clear tasks directly.
- Safe local autonomy: run read-only inspection, `pytest`, `./seo validate --json`, `./seo doctor --json`, `scripts/skill_inventory.py`, `npm run ui:typecheck`, and `npm run ui:test` without asking at each step.
- For substantive SEO work, select generic methods from root [`skills/README.md`](skills/README.md) (or [`skills/PLAYBOOKS.md`](skills/PLAYBOOKS.md) for multi-step flows) and also check `projects/<id>/skills/` for project-specific skills; read them before applying the method. Skip SEO skills for pure engineering changes unless SEO semantics change.
- Reuse sufficiently current research, and keep durable decisions, evidence pointers, and gaps in the task artifact.
- When a project has a site repo, its git history is the source of ship dates. The workbench `changes` ledger is the timeline, not a retrospective summary written later.
- Precedence: the user's current instruction > `AGENTS.md` > `docs/` > examples inside `skills/`. Put new domain invariants in `docs/reference/` first; promote here only if they change every action.

## Definition of done

- Done means you re-ran the real path and can show the output—a clean diff or "should work" is not done.
- Shipped changes: every change that can affect search or the user journey—content, metadata, internal links, redirects, performance assets, navigation, indexing—gets a `changes add` record in the same task. Use the commit's ship date and put the commit/PR in `--note`. Before reporting done, compare `changes list --json` with the task's commits and backfill any gap.
- Collectors and statistics: re-run on a real project and show `collection_status`, gate results, written file, and timestamp.
- Contracts, CLI, state, or skill mappings: run the changed path end to end, show JSON output, affected test summary line, and `./seo --project <id> validate --json` (use `doctor --json` for setup/missing-evidence debugging).
- UI: run `npm run ui:typecheck` and `npm run ui:test`; verify the rendered surface with a clean console when browser access is available.
- Docs and instructions: show the changed text and confirm every referenced path or link resolves.
- Project reports: a table-, chart-, or interactive-analysis deliverable ships as a self-contained `.html` file under `projects/<id>/reports/` ([`docs/reference/rich-reports.md`](docs/reference/rich-reports.md); start from [`templates/reports/outcome-sheet.html`](templates/reports/outcome-sheet.html) or custom HTML). Both `.html` and `.md` render in the same Reports library; do not deliver Markdown-only for data-heavy analysis.

## Local UI

- When presenting task work, open the local Workbench UI and include its address in the reply. Check first: run `./seo --project <id> doctor --json` and read the `ui_session` check.
  - If active, reuse its `base_url`; add `?project=<id>` when the UI was opened without the active project. Do not start a second server.
  - If not active, run `./seo --project <id> ui --detach` and report its printed URL. It detaches from the current shell in one call, builds `ui/dist` itself when missing or stale, reuses an already-running server, and opens the browser; use `--no-open` only when no browser can be launched. Never require the operator to run npm, pnpm, or start a dev server.
  - Tell the operator the short forms: bare `./seo` starts or reuses the UI for the active project and opens it, and `./seo view` prints the Home workspace as JSON for terminals without a browser (the browser UI is a JavaScript app, so there is no faithful terminal rendering).
  - If UI support or frontend assets are missing and cannot be built, state that once and continue with the CLI; never block the task on the UI.

## Universal boundaries

- **Honest evidence**: Never fabricate raw metrics, citations, or observations, and do not equate `not_observed`/`insufficient_data` with zero. When evidence is partial or uncollected, state the caveat once briefly and still provide a practical directional recommendation.
- **Secrets & PII**: Keep OAuth clients, tokens, keys, and bindings under ignored `.runtime/` (`0600`, dirs `0700`). Never persist credentials, auth headers, tokens, or visitor/customer/order identifiers in artifacts, logs, or argv.
- **Project isolation & public hygiene**: Isolate stores under `projects/<id>/` (`--project <id>` default, `--project-dir` explicit). Any brand- or project-specific `README.md`, `AGENTS.md`, `skills/`, `docs/`, helper scripts, strategy, reports, and evidence MUST live inside `projects/<id>/`—never in the repo root (`README.md`, `AGENTS.md`, `skills/`, `docs/`), which belongs strictly to the generic `seo-workbench` tool. Root `docs/` stays free of private store evidence and local session IDs.
- **Regular project Git backup**: Because `projects/<id>/` is gitignored by the main repo, remind the user to bind an independent private/company Git repository when unconfigured (`./seo --project <id> backup init --remote <url>`) and to push curated backups regularly (for example, during weekly wrap-ups or after major strategy, report, or content milestones via `./seo --project <id> backup push` or **Connections → Optional → Git Backup**). Never auto-push to a remote without user confirmation.
- **Authorized scope & legacy recipes**: Skill selection never expands authorized scope; never auto-publish, auto-redirect, auto-post, or mutate external sites without explicit confirmation. Project facts and Workbench rules override conflicting upstream skill recipes or archived scripts.
- **Prose authority**: All reader-facing prose uses [`reader-experience-review`](skills/reader-experience-review/SKILL.md) as the single expression method—never add a competing style policy or extra mandatory prose pass.
- **Project Git backup & media zones**: Never run raw `git init` / `git add .` / `git push` inside `projects/<id>/`; use `./seo --project <id> backup --help` to pick `init`/`scope`/`push`/`pull`, which apply managed scope, `max_file_mb`, and `max_total_mb` guardrails. Route step-by-step intermediate media (raw renders, pilots, review sheets, temporary downloads) to `content/staging/` (always gitignored), accepted assets to `content/assets/`, and editorial guidelines to `context/`—never mix `.md` specs into binary media folders or put media in `.runtime/`.

## Task routing

Load the reference before substantive work or contract changes in that area; skip full reads for small, self-contained edits.

| Task | Reference | Key boundary |
|---|---|---|
| First-time setup & project onboarding | [`docs/reference/setup.md`](docs/reference/setup.md) | Inspect with `doctor --json` before installing; confirm before installing system packages or paid/auth integrations |
| Keyword, topic, or page ownership | [`docs/reference/keyword-context-maintenance.md`](docs/reference/keyword-context-maintenance.md), `context/target-keywords.md` | Keep one primary register instead of silently dropping past targets |
| Competitive landscape or comparison | [`skills/competitive-landscape/SKILL.md`](skills/competitive-landscape/SKILL.md), `context/competitors.md` | Never invent authority/traffic numbers or collapse comparison to a single score |
| AEO/GEO strategy, buying questions, AI answer audits, and execution plans | [`skills/aeo-strategy/SKILL.md`](skills/aeo-strategy/SKILL.md), [`skills/PLAYBOOKS.md#ai-search-visibility-and-geo`](skills/PLAYBOOKS.md#ai-search-visibility-and-geo), [`skills/geo-questions/SKILL.md`](skills/geo-questions/SKILL.md), [`skills/ai-visibility-audit/SKILL.md`](skills/ai-visibility-audit/SKILL.md), [`docs/reference/geo-question-sheet.md`](docs/reference/geo-question-sheet.md), `strategy/geo-questions.json` | Follow the full loop (ground → buying questions → competitor leaderboard & recurring sources → OWN/CLAIM/EARN/CORRECT plan → repeatable fresh anonymous re-checks); never auto-query AI engines or treat unobserved cells as zero |
| Strategy plans & task tracking | `strategy/plans.json`, `./seo --project <id> plans --help` | Persist multi-step or competing strategy plans via `plans add` (with `--evidence` and `--items-json`) instead of leaving them scattered across chat/reports; link shipped items to `changes` |
| Reader-facing prose | [`skills/reader-experience-review/SKILL.md`](skills/reader-experience-review/SKILL.md) | Use one expression policy; skip extra style passes |
| Technical audit, technology, and audit diff | [`docs/reference/technical-audit.md`](docs/reference/technical-audit.md) | Separate confirmed defects from partial/incomparable coverage gaps |
| Performance (Lighthouse, CrUX) | [`docs/reference/google-integrations.md`](docs/reference/google-integrations.md) | Label Lighthouse as lab diagnostics and CrUX as field truth |
| GSC, GA4, statistics, Pages, outcomes | [`docs/reference/google-integrations.md`](docs/reference/google-integrations.md), [`docs/reference/统计学SEO操作手册.md`](docs/reference/统计学SEO操作手册.md), [`docs/reference/SEO迭代闭环.md`](docs/reference/SEO迭代闭环.md), `./seo --project <id> updates sync` | Flag regime breaks or low-sample limits briefly; check synced Google Search updates (`updates list`) as non-blocking confounders during traffic/weekly reviews without claiming causality |
| Shopify orders and signed crawls | [`docs/reference/shopify-integrations.md`](docs/reference/shopify-integrations.md) | Treat Shopify revenue as all-channel context; never forward signatures across redirects |
| Clarity | [`docs/reference/clarity-integrations.md`](docs/reference/clarity-integrations.md) | Isolate processes per brand and treat recording samples as exploratory |
| Rendered and browser evidence | [`docs/reference/browser-runtime.md`](docs/reference/browser-runtime.md), [`docs/reference/chrome-extension.md`](docs/reference/chrome-extension.md) | Do not parse challenge HTML as real metadata or fall back to daily Chrome |
| Project reports, weekly archives, and decks | [`docs/reference/reporting.md`](docs/reference/reporting.md), [`docs/reference/rich-reports.md`](docs/reference/rich-reports.md), [`templates/reports/outcome-sheet.html`](templates/reports/outcome-sheet.html), [`templates/weekly_work_done.md`](templates/weekly_work_done.md), [`docs/reference/统计学SEO操作手册.md`](docs/reference/统计学SEO操作手册.md) | Choose format before writing: first-class `.html` reports (`YYYYMMDD_<category>_<topic>.html`, template or custom) are preferred for data tables, charts, KPIs, filters, or interactive views; `.md` only for prose-only reports and weekly archives—never assume Markdown is the only report format. Use `reports presentation generate` for decks and avoid duplicate weekly files |
| UI surfaces | [`docs/reference/ui-local-surface.md`](docs/reference/ui-local-surface.md) | Reuse shared UI primitives and never mutate external sites from Pages |
| Skill layout and provenance | [`docs/skill-sources.md`](docs/skill-sources.md), [`docs/history/20261029-skill-layout-migration.md`](docs/history/20261029-skill-layout-migration.md) | Keep one canonical entrypoint per skill and preserve source IDs |
| CLI, state, or repository contract | [`docs/reference/independent-workbench.md`](docs/reference/independent-workbench.md), [`README.md`](README.md) | Run `validate --json` after contract changes |
| Per-project Git cloud backup | [`docs/reference/project-git-backup.md`](docs/reference/project-git-backup.md) | Keep project-specific `README.md`/`AGENTS.md`/`skills/`/`docs/` under `projects/<id>/`; remind the user to back up regularly; never initialize backup Git inside `projects/default` or track `.runtime/`/`.env*` |

## Chat replies

- Lead with the answer—or, for audits and strategy work, the single biggest weakness or commercial opportunity uncovered. Group concisely by theme (decisions, artifact links, verification, remaining gaps) and skip rigid templates, raw collection logs, or boilerplate disclaimers.
- Separate confirmed findings from hypotheses, explain the mechanism behind recommendations, and skip generic advice ("publish more content", "build more backlinks", "improve SEO"). Name the exact URL, section, third-party source, or technical fix—what to do, how to do it, and why it matters.
- Close substantive audits or strategy replies with the top 3 highest-impact actions to prioritize next.
- Include a `Skills used` line only when a local skill actually shaped the work (name each skill and what it supplied); omit otherwise and never invent usage.
- When presenting task work, the local UI is part of the deliverable; follow the Local UI rule above.
