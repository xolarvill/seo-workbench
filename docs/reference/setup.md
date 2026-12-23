# Agent Setup & Onboarding

Universal setup and Day-1 onboarding runbook for AI coding agents operating SEO Workbench.

## 1. Inspect before installing

Check if the project-local CLI already exists before reinstalling dependencies:

```bash
./seo --help
./seo projects --json
./seo doctor --json
```

If `./seo doctor --json` passes (or only optional integrations are unconfigured), skip installation and jump straight to [5. Project onboarding](#5-project-onboarding-day-1-flow). If `.venv/bin/seo-workbench` is missing or `doctor --json` reports broken/missing local runtimes, install only what is missing below.

## 2. System prerequisites

Required host tools:

- `git`
- `uv` (manages Python `3.11`; never install into system Python)
- `Go >= 1.25`
- `Node.js 24 LTS` (`>=24 <25`) with `npm` — optional for the web UI: `./seo ui` resolves or downloads Node 24 into `.runtime/bin` automatically (use this Node for all `npm run` commands; a newer system Node can build a bundle the pinned runtime cannot run)
- `Chrome` or `Chromium` (or install project-local Playwright Chromium in step 3)

Check installed versions first (`git --version`, `uv --version`, `go version`, `node -v`, `npm -v`).

- **macOS (Homebrew)**: If `uv`, `go`, or `node@24` is missing, ask the user before running:
  ```bash
  HOMEBREW_NO_AUTO_UPDATE=1 brew install uv go node@24
  ```
- **Linux / Windows / other**: Report any missing prerequisites clearly and install via the platform's package manager only after user confirmation.

Note: On macOS with keg-only `node@24`, resolve its bin directory (`brew --prefix node@24`) so `Node 24` and `npm` are on `PATH` for the install steps below.

## 3. Project-local runtime installation

### Private runtime directories

Verify `.runtime`, `.runtime/google`, and `.runtime/google/profiles` are real directories (never symlinks), create required subdirectories, restrict permissions, and link the Node 24 executable:

```bash
mkdir -p .runtime/bin .runtime/playwright .runtime/google/profiles
chmod 700 .runtime/google .runtime/google/profiles
ln -sf "$(command -v node)" .runtime/bin/node
```

### Python environment (`uv` + `.venv`)

Use workspace-local `UV_CACHE_DIR` and `UV_PYTHON_INSTALL_DIR` so setup works even when user-profile caches are restricted:

```bash
env UV_CACHE_DIR=.uv-cache UV_PYTHON_INSTALL_DIR=.uv-python uv python install 3.11
env UV_CACHE_DIR=.uv-cache UV_PYTHON_INSTALL_DIR=.uv-python \
  uv sync --frozen --python 3.11 --all-extras --group dev
```

*(Minimum runtime extras without dev tools: `--extra rendered --extra technology --extra ui`. Google auth support and Windows `tzdata` are installed by the base dependency set.)*

### Node dependencies & browser UI

Nothing to do for the browser UI: `./seo ui` builds `ui/dist` from `ui/src` on first start and whenever sources change, resolving Node 24 (or downloading it into `.runtime/bin`) and fetching only the lockfile-pinned Vite/Tailwind build tools into the ignored `.runtime/node/`. Delete `ui/dist` to force a full rebuild; `./seo ui --no-build` serves the existing bundle as-is.

`npm ci` is still required for developer checks and evidence tooling (Lighthouse, Clarity, the Chrome extension), and it must run under Node 24:

```bash
PATH="$PWD/.runtime/bin:$PATH" npm ci
PATH="$PWD/.runtime/bin:$PATH" npm run ui:typecheck
```

### Browser runtime (Playwright Chromium)

Check whether a compatible browser is already resolved:

```bash
env PLAYWRIGHT_BROWSERS_PATH=.runtime/playwright \
  .venv/bin/python -m seo_workbench_tools.browser_runtime --print
```

If that fails, install project-local Playwright Chromium:

```bash
env PLAYWRIGHT_BROWSERS_PATH=.runtime/playwright \
  PLAYWRIGHT_DOWNLOAD_CONNECTION_TIMEOUT=120000 \
  .venv/bin/python -m playwright install chromium
```

### Go technology detector helper

Build the compiled Go binary into `.runtime/bin/technology-detector`:

```bash
(cd seo_workbench_tools/technology_detector && \
  env GOPROXY="${SEO_WORKBENCH_GOPROXY:-https://proxy.golang.org|https://goproxy.cn|direct}" \
  go build -trimpath -o ../../.runtime/bin/technology-detector .)
```

## 4. Runtime self-tests & verification

Run these checks after installation to confirm every runtime component works:

```bash
node seo_workbench_tools/lighthouse_runner.mjs --self-test
node seo_workbench_tools/clarity_self_test.mjs
.runtime/bin/technology-detector -h >/dev/null
env PLAYWRIGHT_BROWSERS_PATH=.runtime/playwright \
  .venv/bin/python -m seo_workbench_tools.browser_runtime --print
env PLAYWRIGHT_BROWSERS_PATH=.runtime/playwright \
  .venv/bin/python -m seo_workbench_tools.rendered_probe --self-test
./seo --help >/dev/null
```

## 5. Project onboarding (Day-1 flow)

1. **Inspect existing projects** with `./seo projects --json`.
2. **Initialize a project** if none exists for the target site. Choose the matching preset (`shopify`, `shopify-headless`, `general`, or `existing`) and a clean `--project <id>` slug:
   ```bash
   ./seo --project <id> init general --name "<Name>" --url "https://example.com"
   ```
3. **Validate the project and environment**:
   ```bash
   ./seo --project <id> validate --json
   ./seo --project <id> doctor --json
   ```
4. **Collect zero-credential Day-1 baseline** (runs immediately with no API keys or OAuth):
   ```bash
   ./seo --project <id> evidence --rendered --technology --json
   ./seo --project <id> performance --json
   ./seo --project <id> tech-audit run --json
   ```
5. **Start the local visual workbench** detached from the terminal and share the printed `http://localhost:<port>/?project=<id>` link. `--detach` survives the shell that started it, reuses a running server, prints the URL on stdout, and logs to `.runtime/ui/server.log`; it never depends on the launching terminal still being attached:
   ```bash
   ./seo --project <id> ui --detach
   ```
   The short form is bare `./seo` (start or reuse the UI for the active project and open it); `./seo view --project <id>` prints the same workspace as JSON for terminals without a browser.
6. **Scaffold the weekly workspace** and summarize top priorities in plain language:
   ```bash
   ./seo --project <id> reports new --json
   ```

## 6. Optional connections (defer until baseline is ready)

Never block Day-1 onboarding on credentials. Once the baseline audit and UI are running, offer relevant optional integrations based on the user's stack:

- Google Search Console, CrUX, and GA4: [google-integrations.md](google-integrations.md)
- Bing Webmaster Tools: [bing-integrations.md](bing-integrations.md)
- Microsoft Clarity: [clarity-integrations.md](clarity-integrations.md)
- Shopify Admin API: [shopify-integrations.md](shopify-integrations.md)
- Feishu / Lark notifications & assets: [feishu-integrations.md](feishu-integrations.md)
- Paid backlink snapshots (DataForSEO BYOK): requires explicit user confirmation before paid runs.
- **Per-project Git cloud backup (recommended)**: Because `projects/<id>/` is gitignored by the main repo, suggest binding an independent private or company Git repository (`./seo --project <id> backup init --remote <url>`) and backing up curated project content regularly (weekly or after major milestones). Keep all brand-specific `README.md`, `AGENTS.md`, `skills/`, and `docs/` inside `projects/<id>/`. See [project-git-backup.md](project-git-backup.md).
