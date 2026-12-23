# Project Reports, Weekly Archives, and Presentations

## Format selection (decide before writing any report)

Reports under `projects/<id>/reports/` have two first-class formats in the same Reports library and `Source | Split | Preview` viewer. Agents must consider both before writing:

| Choose | Format | Use for | Starting point |
| --- | --- | --- | --- |
| **Default for analysis** | `YYYYMMDD_<category>_<topic>.html` | Data tables, comparison matrices, KPI strips, charts, filters, interactive drilldowns, outcome sheets, multi-table audits/teardowns | [`templates/reports/outcome-sheet.html`](../../templates/reports/outcome-sheet.html) or custom self-contained HTML — see [`rich-reports.md`](rich-reports.md) |
| Prose-first record | `YYYYMMDD_<category>_<topic>.md` | Short decision records, narrative-only findings, weekly archives (`YYYY_week_WW_work_done.md`) | Standard five-section Markdown |

Rules of thumb:

- If the report has **three or more tables/charts**, an outcome/comparison matrix, or benefits from filtering/sorting/search, write self-contained `.html`. Do not deliver a Markdown-only report for data-heavy analysis.
- `.html` reports must be offline-safe (inline CSS/JS, no external CDN/scripts), carry the same five sections, and keep evidence pointers and caveats visible in the HTML. Markdown companion assets may use fenced `mermaid` or `chart` blocks.
- Never ask the operator to choose a format they did not ask about: pick HTML for data-heavy work and say which file you wrote.

## Project reports and decision records

- Store project reports and decision records under `projects/<id>/reports/` as `YYYYMMDD_<category>_<topic>.md` or `YYYYMMDD_<category>_<topic>.html`.
- For visual, table-heavy, or interactive reports (such as outcome sheets or multi-chart reviews), use full-page `.html` reports per [`rich-reports.md`](rich-reports.md); existing `.md` reports continue to render automatically in the same viewer.
- Allowed `<category>` values: `tech`, `content`, `ops`, `decision`, `outcome`.
- Record the data time zone, decision rationale, evidence pointers, and follow-up dates in the body. Keep repository-wide diagnostics, architecture decisions, and agent or workflow design under root `docs/`, never inside a store's `reports/` or weekly archive.
- Use five sections in this exact order:
  1. `结论` — Lead with the answer in a few sentences.
  2. `方法与覆盖` — State the scope and method actually used.
  3. `证据` — Attach evidence pointers keeping URL, window, device or form factor, and confidence attached.
  4. `边界` — State explicitly what the evidence cannot support.
  5. `后续` — List follow-ups with dates and owner.
- Use `###` subheadings and tables only where they help readability.

## Weekly archives

- Keep the current week's archive under `projects/<id>/reports/` as `YYYY_week_WW_work_done.md` following [weekly_work_done.md](../../templates/weekly_work_done.md).
- Required top-level sections in exact order: `速览` → `实质工作` → `遗留工作` → `其他`, using `###` only inside `实质工作`.
- Each substantive item opens its own `### N. 标题（MM-DD）` block and links its sub-report and evidence pointer.
- Carry unfinished work from the previous week forward in both `速览` and `遗留工作`, and never duplicate weekly files.

## Presentations

- Team-facing decks live under `projects/<id>/reports/presentations/` as one stable `YYYY_week_WW.pdf` plus a private aggregate manifest.
- Generate decks only through `./seo --project <id> reports presentation generate --json`; never hand-author or re-render the PDF.
- Readiness gate requirements, partial/incomparable caveats, and the Friday 16:00 local UI scheduler behavior are documented in [统计学SEO操作手册.md](统计学SEO操作手册.md).
