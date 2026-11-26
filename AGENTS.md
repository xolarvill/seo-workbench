# SEO Workbench

Agent-neutral SEO workflow repo. Use local `./seo` CLI (`seo-workbench` console script; `python -m seo_workbench` fallback only) and `skills/` first. CLI commands execute explicit operations (`./seo --help`); there is no stored phase, step, or `next` scheduler.

## Start

- Work from the user's goal, the active project's `AGENTS.md`, decisions, artifacts, and evidence.
- For multi-step or ambiguous tasks, briefly state goal, scope, and acceptance criteria before acting; execute small, clear tasks directly.
- Safe local autonomy: run read-only inspection, `pytest`, `./seo validate --json`, `./seo doctor --json`, `scripts/skill_inventory.py`, `npm run ui:typecheck`, and `npm run ui:test` without asking at each step.
- For substantive SEO work, select skills from [`skills/README.md`](skills/README.md) (or [`skills/PLAYBOOKS.md`](skills/PLAYBOOKS.md) for multi-step flows) and read them before applying the method. Skip SEO skills for pure engineering changes unless SEO semantics change.
- Reuse sufficiently current research, and keep durable decisions, evidence pointers, and gaps in the task artifact.
- Precedence: the user's current instruction > `AGENTS.md` > `docs/` > examples inside `skills/`. Put new domain invariants in `docs/reference/` first; promote here only if they change every action.

## Definition of done

- Done means you re-ran the real path and can show the output—a clean diff or "should work" is not done.
- Collectors and statistics: re-run on a real project and show `collection_status`, gate results, written file, and timestamp.
- Contracts, CLI, state, or skill mappings: run the changed path end to end, show JSON output, affected test summary line, and `./seo --project <id> validate --json` (use `doctor --json` for setup/missing-evidence debugging).
- UI: run `npm run ui:typecheck` and `npm run ui:test`; verify the rendered surface with a clean console when browser access is available.
- Docs and instructions: show the changed text and confirm every referenced path or link resolves.

## Universal boundaries

- **Absence & claims**: `not_observed` is not zero, unindexed, or nonexistent; missing business or uncollected evidence is `insufficient_data`, never zero. Never claim causality or prove absence from partial, incomparable, or uncollected evidence.
- **Secrets & PII**: Keep OAuth clients, tokens, keys, and bindings under ignored `.runtime/` (`0600`, dirs `0700`). Never persist credentials, auth headers, tokens, or visitor/customer/order identifiers in artifacts, logs, or argv.
- **Project isolation & public hygiene**: Isolate stores under `projects/<id>/` (`--project <id>` default, `--project-dir` explicit). Repo-wide architecture, diagnostics, and workflow docs live under root `docs/` and stay free of private store evidence and local session IDs.
- **Authorized scope & legacy recipes**: Skill selection never expands authorized scope; never auto-publish, auto-redirect, auto-post, or mutate external sites without explicit confirmation. Project facts and Workbench rules override conflicting upstream skill recipes or archived scripts.
- **Prose authority**: All reader-facing prose uses [`reader-experience-review`](skills/reader-experience-review/SKILL.md) as the single expression method—never add a competing style policy or extra mandatory prose pass.

## Task routing

Load the reference before substantive work or contract changes in that area; skip full reads for small, self-contained edits.

| Task | Reference | Never |
|---|---|---|
| Keyword, topic, or page ownership | [`docs/reference/keyword-context-maintenance.md`](docs/reference/keyword-context-maintenance.md), `context/target-keywords.md` | Reduce the register to a portal, or silently drop a past target |
| Competitive landscape or comparison | [`skills/competitive-landscape/SKILL.md`](skills/competitive-landscape/SKILL.md), `context/competitors.md` | Invent authority or traffic numbers, or reduce comparison to a weighted score |
| Reader-facing prose | [`skills/reader-experience-review/SKILL.md`](skills/reader-experience-review/SKILL.md) | Add a second style policy or competing mandatory prose pass |
| Technical audit, technology, and audit diff | [`docs/reference/technical-audit.md`](docs/reference/technical-audit.md) | Verify issues or call regressions from partial, incomparable, or stale evidence |
| Performance (Lighthouse, CrUX) | [`docs/reference/google-integrations.md`](docs/reference/google-integrations.md) | Treat lab or crawler metrics as field proof |
| GSC, GA4, statistics, Pages, outcomes | [`docs/reference/google-integrations.md`](docs/reference/google-integrations.md), [`docs/reference/统计学SEO操作手册.md`](docs/reference/统计学SEO操作手册.md), [`docs/reference/SEO迭代闭环.md`](docs/reference/SEO迭代闭环.md) | Smooth across a regime change, read absence as zero, or claim causality |
| Shopify orders and signed crawls | [`docs/reference/shopify-integrations.md`](docs/reference/shopify-integrations.md) | Turn product revenue into channel attribution or forward signatures across redirects |
| Clarity | [`docs/reference/clarity-integrations.md`](docs/reference/clarity-integrations.md) | Share authenticated processes across brands or treat as production statistics |
| Rendered and browser evidence | [`docs/reference/browser-runtime.md`](docs/reference/browser-runtime.md), [`docs/reference/chrome-extension.md`](docs/reference/chrome-extension.md) | Fill raw metadata from partial/challenge HTML or fall back to daily Chrome |
| Project reports, weekly archives, and decks | [`docs/reference/reporting.md`](docs/reference/reporting.md), [`templates/weekly_work_done.md`](templates/weekly_work_done.md), [`docs/reference/统计学SEO操作手册.md`](docs/reference/统计学SEO操作手册.md) | Hand-build a deck, skip readiness gates, or duplicate weekly files |
| UI surfaces | [`docs/reference/ui-local-surface.md`](docs/reference/ui-local-surface.md) | Add page-local tone maps, tooltips, or mutate the site from Pages |
| Skill layout and provenance | [`docs/skill-sources.md`](docs/skill-sources.md), [`docs/history/20261029-skill-layout-migration.md`](docs/history/20261029-skill-layout-migration.md) | Create a second entrypoint or drop source IDs |
| CLI, state, or repository contract | [`docs/reference/independent-workbench.md`](docs/reference/independent-workbench.md), [`README.md`](README.md) | Change a contract without `validate --json` |

## Chat replies

- Lead with the answer, group concisely by theme (decisions, artifact links, verification, remaining gaps), and skip rigid templates or raw collection logs.
- Include a `技能使用` line only when a local skill actually shaped the work (name each skill and what it supplied); omit otherwise and never invent usage.
