# Local UI surface

The local UI is optional and local-only: it is an operator convenience over the same project-scoped CLI and project files, not a second backend. A headless session keeps using `./seo --project <id> ...` and reads the same evidence and Markdown files.

## Launching

- Bare `./seo` and `./seo up` are the short form: they pick the active project (the only initialized project when none is given), start or reuse the UI, and open the browser. `./seo serve` is the same for the workspace across projects; `./seo ui` is the long form with all flags.
- Interactive foreground runs (`./seo`, `./seo ui`, `./seo up`, `./seo serve`) launch a fullscreen Alternate Screen Buffer TUI (`seo_workbench/ui_tui.py`) that streams live frontend build and `uvicorn` logs into the viewport and `.runtime/ui/server.log`. Keybinds: `q` / `Ctrl+C` quit (restoring the normal terminal buffer), `o` open browser, `↑`/`↓`/`PgUp`/`PgDn`/`g`/`G` scroll, `f` toggle follow, `l` cycle log filter (`all` / `warn` / `error`), `c` clear view. Pass `--plain` (or set `SEO_WORKBENCH_NO_TUI=1`, or run in a non-TTY shell) for plain foreground log streaming. On Windows the TUI requires a real VT-capable console: legacy conhost or mintty/Git Bash pseudo-terminals automatically fall back to plain streaming logs instead of opening an empty screen. Terminal dimensions come from the visible console window (clamped), never the scrollback buffer height.
- `./seo --project <id> ui --detach` starts in the background (surviving the terminal), waits until `/api/v1/health` answers, prints the URL, and exits; logs go to `.runtime/ui/server.log`. On Windows the detached child runs with a hidden console (`CREATE_NO_WINDOW`), so no empty Windows Terminal window pops up when the uv venv interpreter re-execs its base Python. Both foreground and detached modes build a missing or stale `ui/dist` first unless `--no-build` is passed. Use `./seo stop` from another terminal to stop a running UI server.
- `./seo view --project <id>` prints the Home workspace as JSON — the same data `GET /` returns to non-HTML clients. The browser UI is a JavaScript app, so a terminal client gets structured data rather than a drawn screen; never emulate the UI by scraping the SPA shell.
- `GET /` negotiates: `Accept: text/html` gets the bundle, anything else (curl, agents) gets the JSON workspace, including the project list.
- The build is self-contained: `seo_workbench/frontend_build.py` picks a Node in the supported range (`SEO_WORKBENCH_NODE`, then `.runtime/bin/node`, then `PATH`), downloads Node 24 from nodejs.org with a checksum check into `.runtime/bin` when none is usable, and fetches only the lockfile-pinned `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite`, and `tailwindcss` versions into `.runtime/node/ui-tools` using npm's cache. Never require the operator to run npm, pnpm, or match a Node version by hand.
- A second `ui` invocation reuses an already-answering session and prints its URL instead of binding a second server; a taken port shifts to the next free one.
- `scripts/launch_ui.py` is the cross-platform detacher behind `--detach` (`--foreground` execs the server for supervisors such as launchd or systemd).

## Detection

An active UI writes `.runtime/ui/session.json`. Its `http://localhost:<port>` address opens in any browser without a browser session. The filesystem watcher surfaces new evidence and Markdown files automatically.

## Audit execution path

When the UI starts an audit it invokes the existing project-scoped CLI through a fixed action whitelist. Never add arbitrary command execution, shell strings, or remote binds to that path.

## Credentials

Credential management is limited to fixed local-only provider APIs. Secret values are write-only, never returned by any read path, stored below ignored `.runtime/` paths with private permissions, and never accepted through arbitrary filesystem paths or a generic environment editor.

## Markdown writes

Editor writes are limited to `context/`, `strategy/`, `content/`, `audits/`, and `reports/`, and use revision-based conflict detection so a concurrent agent edit is never overwritten silently. Reports under `reports/` and `content/reports/` also support full-page `.html` files alongside `.md`, rendered in the expanded `Source | Split | Preview` overlay per [`rich-reports.md`](rich-reports.md).

## Pages workspace

- Pages actions are read-time projections of portfolio, content operations, technical issues, and SEO changes. Do not add a generic task database or duplicate domain status.
- Pages has two explicit local rebuild paths: `Refresh analysis` merges existing local evidence, and `Sync sitemap` collects the site sitemap into `audits/pages/sitemap/latest.json` before rebuilding the snapshot. Both read-only paths keep GSC-less pages visible as `Not observed` rather than inventing metrics.
- Grouped technical actions are read-only and drill down by rule and page template; status, owner, and notes are updated on individual issue fingerprints.
- Pages may update existing local ledgers only. Never publish, redirect, recrawl, push notifications, or mutate the site from Pages; those actions stay in the existing workspaces and confirmation paths.

## UI foundation

- Primitives: `ui/src/components/ui/` (shadcn-style components using Tailwind v4 utilities and Radix behavior).
- Theme tokens: `ui/src/styles/global.css`; define palette values in `:root` and expose them through `@theme inline`.
- Shared wrappers: `StatusPill` (`Badge`), `HelpTooltip` (`Tooltip`), `Drawer` (unified Radix Dialog overlay supporting inset right-drawer and centered popup dialog modes, toggled from its header or `Settings`, with pinned header/footer, scroll fades, and nested stack scaling). Use these instead of page-local tone maps, pill CSS, or ad-hoc tooltips.
- Design references: shadcn/ui, Aceternity UI, and Fluid Functionalism; apply them as described in [`ui-design-inspiration.md`](ui-design-inspiration.md).
- Page CSS Modules may coexist with Tailwind and override utilities by cascade order.
- Section `h2` headings are visually hidden; Markdown content headings opt in with `data-content-heading`.
- Commands: `npm run ui:dev`, `npm run ui:build`, `npm run ui:typecheck`, `npm run ui:test` — run them under Node 24 (`PATH="$PWD/.runtime/bin:$PATH"`); they never matter for serving the UI, which `./seo ui` builds itself.

## Desktop-only viewport

The local UI is a desktop workbench and intentionally drops small-viewport layouts. Below 1100 px width or 640 px height, `App` renders one line asking the operator to enlarge the window instead of the shell; do not restore page-level mobile navigation, bottom bars, or narrow breakpoints. Intentional responsive behavior is limited to the collapsed sidebar rail and the dock's fixed control sizes.

## Data workbenches

Keywords, Pages, and Link building share `WorkbenchChrome`:

- One full-height frame: a slim dock of ghost controls, one table surface, and a fixed footer. The table owns the remaining viewport with a sticky header; do not stack metric cards or context cards above it.
- Sections of a workstation live in the sidebar's expandable subnavigation (Keywords: Query pool / Clusters / Research; Pages: Actions / Inventory / Links / Issues; Audit: Summary / Schedule). Inside Pages, `Actions` surfaces prioritized decisions sliced by stage and source, `Inventory` holds the three lenses over site URLs (`SEO` / `Crawl` / `Conflicts`), `Links` carries the `Table` / `Tree` / `Map` switch (with graph summary + legend in the fixed footer and bipartite layout for external domains), and `Issues` uses a master-detail rule rail + occurrences register with inline workflow triage. Clicking any URL or row across all four sections opens the unified 360° `PageInspectorDrawer` (`Overview`, `Technical`, `Queries & Links`, `History`). The dock carries the active section title plus scope/lens switcher, expanding search, column picker, and icon popovers for filters, run history, and evidence; do not duplicate the sidebar section switcher as in-page tabs. Link building, which has no sub-sections, uses view tabs (animated indicator). Filters appear as chips only when applied; sort by clicking a column header rather than a separate sort control.
- Where a workbench needs summary counts or stage scopes, keep them in the footer, where they remain visible without consuming table height.
- Keep the compact control ladder: 28 px controls, 12 px labels, 10–11 px mono metadata. Do not add a second toolbar row.
- Reports → Weekly uses a two-tab `WorkbenchChrome` desk (`Weekly` and `Sub-reports`): the `Weekly` tab pairs an archive rail with an aligned two-row follow-up/still-open status strip (showing latest-week follow-ups prominently and collapsing historical overdue items) and an inline structured Weekly editor (with sticky section jump navigation, multi-line inline editing, lossless line-level writeback, revision-safe saves, and a raw-Markdown escape hatch into `MarkdownOverlay`); the `Sub-reports` tab presents a wide single-column library with readable titles and category pills that open in `MarkdownOverlay`. Keep the rail and desk scrolling independently. The visual week title is an `aria-hidden` mirror of the hidden `h2`, because global `body h2` styling keeps section headings screen-reader-only. Do not restate week or record counts in the rail header, section headers, or a footer; the dock tabs carry the summary counts, and sub-report links inside weekly reports open in `MarkdownOverlay`.
- GEO questions (`#/geo`) is a single-surface rows-are-questions × columns-are-AI-engines matrix described in [`geo-question-sheet.md`](geo-question-sheet.md): question sets switch directly from dock tabs with a `Manage question sets` popover for adding, renaming, setting goals (`recommendation`/`citation`/`mixed`), reordering, and deleting groups; a dock `Sheet` / `Metrics` toggle switches between the capture matrix and neutral visibility indicators (KPI strip, competitor × AI target heatmap with suggested competitors, per-engine breakdown, and cited pages/domains); clicking a cell opens a Capture drawer with copy-question, open-target link, status and tri-state signal toggles, collapsible capture conditions, and column-first `Save & next` stepping (also reachable from the footer `Capture next` link); a consolidated `Sheet settings` drawer manages AI targets and grounding (including `competitors`) with revision-safe writes. Unobserved cells stay visibly `Not observed` rather than zero.
- Plans (`#/plans`) is the persistent strategy planning board backed by `strategy/plans.json` and `./seo --project <id> plans list`: three `WorkbenchChrome` tabs switch between **Board** (5-column Kanban across `proposed`, `accepted`, `in_progress`, `blocked`, `done`), **List** (filterable table across leverage, source, priority, URL, and keyword), and **Compare** (side-by-side comparison of competing plans sharing a `goal_key`, with one-click `Accept & supersede others`). Drawers support editing plans/tasks, opening linked local Markdown/HTML evidence reports, inspecting chronological status history, and linking shipped `seo-changes` IDs.
- Pages → Inventory (`SEO` and `Crawl` lenses) includes a persisted `Group languages` dock toggle (`seo-workbench:pages-group-locales`) that performs a view-only grouping of non-English localized pages with independent data under their English canonical row (omitting zero-data localized stubs and keeping parent own metrics separate alongside combined `Σ` totals).
- Timeline (`#/timeline`) and Statistics (`#/statistics`) surface Google Search algorithm/ranking updates and manual external search events from `context/search-updates.json` (`./seo --project <id> updates sync`): Timeline interleaves updates alongside shipped `seo-changes` with a toggle and sync trigger, while Statistics and `changes evaluate` attach non-blocking `external_confounders` overlap warnings for the active GSC comparison window.
