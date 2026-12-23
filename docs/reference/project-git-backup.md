# Per-Project Git Cloud Backup

Each named project under `projects/<id>/` can be managed as its own independent Git repository and backed up to a separate remote repository (for example, a private company GitHub or GitLab repo). Because the main `seo-workbench` repository already ignores `projects/*/` (while tracking `projects/default/`), each brand or client project keeps isolated history, access control, and cloud backup without submodules or repo conflicts.

`projects/default` is the distributable scaffold tracked by the main repository and cannot be initialized, pushed, pulled, or cloned as a separate backup repo.

## Project-Specific Files vs. Workbench Root

Keep generic tool code and reusable workflows in the root `seo-workbench` repository, and keep everything specific to a brand or client inside `projects/<id>/`:

- **Root repository (`seo-workbench`)**: `README.md`, `AGENTS.md`, `seo_workbench/`, `skills/`, `docs/`, `ui/` — generic tool code, shared SEO playbooks, and repo-wide architecture docs only.
- **Project directory (`projects/<id>/`)**: project-specific `README.md`, `AGENTS.md`, `skills/`, `docs/`, helper scripts, `project.json`, `context/`, `strategy/`, `content/`, `reports/`, and `audits/`.

Do **not** place brand-specific `README.md`, `AGENTS.md`, skills, or docs in the workbench root. Putting them under `projects/<id>/` keeps them isolated from the public tool repo and automatically included in the project's `core` Git backup category.

## Recommended Backup Cadence

Because the main `seo-workbench` repository ignores `projects/<id>/`, local project work is **not** backed up when you push the main repo. For ongoing projects:

- Bind a dedicated private or company Git repository early (`./seo --project <id> backup init --remote <url>` or **Connections → Optional → Git Backup**).
- Push curated backups regularly—at least at **weekly wrap-up** and after major strategy, report, or content milestones (`./seo --project <id> backup push`).
- Agents should check `project_git_backup` status in `doctor --json` and remind the operator when backup is unconfigured or unpushed changes accumulate, without silently pushing to a remote.

Never run raw `git init` / `git add .` / `git push` inside `projects/<id>/`; always go through `./seo --project <id> backup --help` (its `init`/`scope`/`push`/`pull` subcommands), which applies the managed scope, security exclusions, and file/total payload ceilings.

## Project Directory Contract (Three Zones)

Every file under `projects/<id>/` belongs to exactly one zone so backups never sweep up intermediate renders:

| Zone | Paths | Contents | Git policy |
| --- | --- | --- | --- |
| 1. Durable Git-tracked state | `project.json`, `AGENTS.md`, `context/`, `strategy/`, `reports/`, `content/drafts/`, `content/reports/`, curated `audits/` | Manifest and brand rules; keywords, competitors, and visual/image guidelines (`context/`); plans and ledgers; final Markdown/HTML reports; text drafts and reports; distilled audit data | `curated` profile on |
| 2. Gitignored media workspace | **`content/staging/`** (canonical, human-browsable) | Raw AI image masters, v1–v8 candidate iterations, pilot renders, HTML review contact sheets, temporary downloads before CDN/WebP conversion | Always ignored by default (not credentials; never under `.runtime/`) |
| 2b. Accepted media | `content/assets/`, plus legacy `content/reviews/`, `content/pilots/`, `content/uploads/`, draft `assets/`/`evidence/`, `reports/evidence/` | Accepted binary media and asset-library delivery manifests; legacy review/pilot folders kept excluded unless media is opted in | Ignored in `curated`/`reports-only`; opt in via `content_media` |
| 3. Local runtime & secrets | `.runtime/` | OAuth bindings (`0600`), credentials, session state, backup timestamps, caches | Hard-blocked in every profile; cannot be overridden |

Keep editorial prose such as `image-guidelines.md` and art direction in `context/`, not inside binary media folders. Lightweight Markdown docs already under `content/assets/*.md` stay tracked for backward compatibility.

Project initialization creates `content/staging/` and seeds a baseline `.gitignore` covering `.runtime/`, `.env*`, `content/staging/`, and the curated media/raw-audit defaults. `./seo backup init` replaces that baseline block with the managed scope block, so opting into `full`/`content_media` later is never blocked by stale baseline rules.

## Files Created Inside Each Project

- `.git/` — independent Git repository pinned to `projects/<id>/` (`GIT_CEILING_DIRECTORIES` prevents commands from ever touching the parent `seo-workbench` repo).
- `.seo-backup.json` — portable, non-secret backup configuration (`branch` and `scope`).
- `.gitignore` — managed rules wrapped between `# BEGIN seo-workbench managed backup scope` and `# END seo-workbench managed backup scope`. Any custom rules you write outside those markers are preserved.
- `.runtime/integrations/git-backup.json` — local operational timestamps (`last_verified_at`, `last_push_at`, `last_pull_at`, `last_error`), written with `0600` permissions and always gitignored.

## Backup Granularity & Presets

The default preset is **`curated`**, which backs up reports, strategy, content text/pipeline, and distilled audit data while excluding multi-GB raw crawl runs, rendered HTML dumps, full GSC exports, and heavy media assets.

| Preset | Core context | Reports | Content text & pipeline | Curated audits & metrics | Media & binary assets | Raw crawl & full dumps |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| `curated` (default) | Always on | On | On | On | Off | Off |
| `reports-only` | Always on | On | Off | Off | Off | Off |
| `full` | Always on | On | On | On | On | On |
| `custom` | Always on | User | User | User | User | User |

Categories:

- **`core`** (locked on): `project.json`, `README.md`, `AGENTS.md`, `skills/`, `docs/`, `context/`, `strategy/`, `.gitignore`, `.seo-backup.json`.
- **`reports`**: `reports/` (excludes `reports/evidence/` unless `content_media` is enabled).
- **`content_text`**: `content/blog-pipeline.jsonl`, `content/reports/`, and text/markdown/HTML drafts in `content/drafts/`.
- **`curated_audits`**: `audits/outcomes/`, `audits/statistics/`, `audits/keywords/`, `audits/pages/`, `audits/backlinks/`, `audits/metadata/`, `audits/publish/`, `audits/content-qc/`, `audits/gtm/`, audit markdown reports, and `latest*.json` snapshots inside `tech-audit`, `crux`, `technology`, `performance`, `diffs`, `ga4`, `business-signals`, `shopify-orders`, and `clarity`.
- **`content_media`**: `content/assets/`, `content/uploads/`, `content/reviews/`, `content/pilots/`, `content/drafts/**/assets/`, `content/drafts/**/evidence/`, `reports/evidence/`, and binary/archive files (`png`, `jpg`, `jpeg`, `webp`, `gif`, `bmp`, `tif`, `tiff`, `psd`, `mp4`, `mov`, `zip`) anywhere under `content/`. `content/staging/` stays ignored in every profile; `content/assets/*.md` remains tracked when `content_media` is off. Only opt individual staging paths back in with an explicit `extra_includes` rule.
- **`raw_audits`**: `audits/raw/`, `audits/rendered/`, `audits/browser/`, `audits/runs/`, `audits/content-portfolio/`, `audits/gsc/`, and full timestamped history inside the curated-latest audit directories.

You can also add custom `extra_excludes` / `extra_includes` patterns, `max_file_mb` (default `50` MB, range `1..500`), and `max_total_mb` (total staged/push payload ceiling, default `25` MB, range `1..2000`).

## Security Boundaries

- `.runtime/`, `**/.runtime/`, `.env`, and `.env.*` are unconditionally ignored at both the top and bottom of the managed `.gitignore` block and hard-blocked during staging and commit. Custom include rules cannot override them.
- Remote URLs containing embedded credentials (`https://user:token@...`) are rejected. Use SSH keys (`git@github.com:org/repo.git`) or your system Git credential helper.
- Pushes refuse to commit files exceeding `max_file_mb` or a total staged payload exceeding `max_total_mb` unless `--allow-large` is explicitly passed. Both `backup push --dry-run --json` and a real push report a `payload` summary with file count, total MB, and per-top-directory breakdown before committing/pushing.
- `./seo validate --json` emits warnings (not errors) for unmanaged `projects/<id>/.git/` repositories missing `.seo-backup.json` or managed `.gitignore` markers, ad-hoc folders under `content/` outside `drafts/`, `reports/`, `assets/`, `staging/`, `uploads/`, and heavy binaries (>= 1 MB media/archive files) stored outside `content/staging/` or `content/assets/`.
- Local operational timestamps live in `.runtime/` and never enter Git history.

## CLI Workflow

Initialize a project backup repo and connect a company remote:

```bash
./seo --project my-brand backup init --remote git@github.com:company/my-brand-seo.git
```

Check status and preview exact eligible/ignored file counts and sizes:

```bash
./seo --project my-brand backup status --preview --json
```

Switch preset, toggle a category, or add custom patterns:

```bash
./seo --project my-brand backup scope --profile reports-only --preview
./seo --project my-brand backup scope --category curated_audits=on --exclude "reports/tmp/" --prune-ignored
./seo --project my-brand backup scope --max-file-mb 25 --max-total-mb 25
```

Verify connectivity, dry-run, commit & push, and pull fast-forward updates:

```bash
./seo --project my-brand backup verify --json
./seo --project my-brand backup push --dry-run --json
./seo --project my-brand backup push -m "Weekly report backup"
./seo --project my-brand backup pull
```

Restore onto a new machine:

```bash
./seo backup clone git@github.com:company/my-brand-seo.git --to-project my-brand
```

Remove the remote URL while preserving local files and Git history:

```bash
./seo --project my-brand backup disconnect
```

## Local Web UI

Open **Connections → Optional → Git Backup** to connect a remote repository, verify connectivity, switch granularity presets or individual categories, preview file counts and sizes live, untrack newly ignored files (without deleting local copies), and trigger **Backup & push** or **Pull updates**.

All endpoints are strictly local-only under `/api/v1/projects/{project_id}/integrations/git-backup`.
