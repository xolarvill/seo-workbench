# HTML-First Rich Reports & Markdown Compatibility

Reports and decision records under `projects/<id>/reports/` support two first-class formats inside the same `Reports → Sub-reports` library and unified `Source | Split | Preview` overlay:

1. **Full-page HTML reports (`YYYYMMDD_<category>_<topic>.html`)**: When a report needs interactive data sheets, custom layouts, multi-chart dashboards, or bespoke visual storytelling, the entire report is a self-contained HTML page. There is no "inserted widget" box—the full viewport *is* the report, with prose, charts, KPIs, and interactive tables arranged freely in one cohesive document.
2. **Markdown reports (`YYYYMMDD_<category>_<topic>.md`)**: Every existing `.md` report (and weekly `YYYY_week_WW_work_done.md` archive) continues to work automatically in the exact same viewer, with unified typography, horizontal-scrolling GFM tables, and native support for fenced `mermaid` diagrams and `chart` declarative SVG charts.

---

## Reusable templates & open-ended flexibility

- **Reusable templates** live under `templates/reports/` using Workbench `:root` CSS tokens and safe light-mode fallbacks so they render identically inside the Workbench overlay and when opened standalone in a browser.
  - **Template #1 — [`templates/reports/outcome-sheet.html`](../../templates/reports/outcome-sheet.html)**: Self-contained outcome evaluation sheet (KPI summary strip, filter pills, live search, sortable columns, outcome status pills, CSV export, optional grouped-bar chart, and prose sections) driven by an inline `<script type="application/json" id="report-data">` block.
- **Open-ended custom HTML**: Agents are never constrained to existing templates. Any novel one-off layout can be written directly as a `YYYYMMDD_<category>_<topic>.html` report; when a custom pattern proves useful across multiple tasks, graduate it into `templates/reports/`.

---

## HTML viewer boundaries

HTML reports render inside `HtmlReportPreview` using `<iframe sandbox="allow-scripts allow-popups allow-downloads">` (**without** `allow-same-origin`):

- **Isolation**: The iframe cannot access the parent Workbench DOM, cookies, localStorage, or backend APIs.
- **Offline CSP**: Enforces `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:;` so external scripts, network beacons, and third-party CDNs are blocked.
- **Theme & font sync**: Injects Workbench `:root` palette and font tokens (`--canvas`, `--surface`, `--surface-soft`, `--ink`, `--ink-muted`, `--muted`, `--primary`, `--success`, `--warning`, `--danger`, `--info`, `--font-ui`, `--font-serif`, `--font-mono`, `--md-font-size`) plus clean default base styles before author styles.
- **Local report links**: Relative links to other project `.md` or `.html` reports bridge via `postMessage` (`seo-workbench-report-link`) so clicking them navigates inside the overlay.

---

## Markdown diagrams, charts, and companion assets

- **Diagrams (` ```mermaid `)**: Rendered via lazy-loaded `mermaid` (`securityLevel: "strict"`) with Workbench theme variables, degrading to an inline warning + raw source on syntax errors.
- **Declarative charts (` ```chart `)**: Accepts `{ "type": "bar" | "horizontal-bar" | "grouped-bar" | "line" | "area" | "slope", "title", "subtitle", "xKey", "series", "data" }` (inline or `src` JSON) and renders native accessible SVG charts.
- **Companion assets**: Project-local `.csv`, `.json`, `.html`, and `.svg` files referenced by reports are served read-only through `GET /api/v1/projects/{project_id}/report-asset`, restricted to editable project roots (`context/`, `strategy/`, `content/`, `audits/`, `reports/`) with symlink, traversal, hidden-path, `X-Content-Type-Options: nosniff`, and HTML/SVG sandbox CSP guards.
