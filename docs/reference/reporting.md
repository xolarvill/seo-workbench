# Project Reports, Weekly Archives, and Presentations

## Project reports and decision records

- Store project reports and decision records under `projects/<id>/reports/` as `YYYYMMDD_<category>_<topic>.md` or `YYYYMMDD_<category>_<topic>.html`.
- For visual, table-heavy, or interactive reports (such as outcome sheets or multi-chart reviews), prefer full-page `.html` reports—starting from [`templates/reports/outcome-sheet.html`](../../templates/reports/outcome-sheet.html) or custom HTML—per [`rich-reports.md`](rich-reports.md); existing `.md` reports continue to render automatically in the same viewer.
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
