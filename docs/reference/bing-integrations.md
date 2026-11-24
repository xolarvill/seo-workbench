# Bing Webmaster Tools integration

SEO Workbench integrates with the official Bing Webmaster JSON API (`https://ssl.bing.com/webmaster/api.svc/json`) using project-scoped API keys and explicit verified-site bindings.

## Setup

1. Sign in to [Bing Webmaster Tools](https://www.bing.com/webmasters) and add/verify your site (you can import directly from Google Search Console).
2. Open **Settings → API Access → API Key** and generate or copy your key.
3. Configure via **Connections → Core → Bing Webmaster Tools** or the CLI:

```bash
printf '%s\n' "$BING_API_KEY" | ./seo --project example-store bing auth --api-key-stdin --json
./seo --project example-store bing sites --json
./seo --project example-store bing bind --site https://www.example.com/ --json
./seo --project example-store bing collect --json
```

If an authenticated `GetUserSites` call finds a single verified site matching the project's public `project.json` URL, Workbench automatically binds it (`status=ready`); unverified matches require completing verification in Bing first.

You can also supply `SEO_WORKBENCH_BING_API_KEY` via process environment while persisting only the non-secret site binding in `projects/<id>/.runtime/integrations/bing.json`.

## Evidence and storage

`./seo --project example-store bing collect --json` (or **Collect Bing evidence** in Connections) queries four read-only endpoints for the bound verified site:

- `GetRankAndTrafficStats` → `components.rank_and_traffic`
- `GetQueryStats` → `components.queries`
- `GetPageStats` → `components.pages`
- `GetCrawlStats` → `components.crawl`

Microsoft `/Date(...)/` timestamps are normalized to UTC `YYYY-MM-DD`, missing crawl metrics remain omitted instead of being synthesized as zero, and results are saved as immutable snapshots under `projects/<id>/audits/bing/bing-<timestamp>.json` plus pointer `projects/<id>/audits/bing/latest.json`.

## Security rules

- Credentials are stored only at `projects/<id>/.runtime/integrations/bing.json` with mode `0600` (directories `0700`); symlinks are rejected.
- Credential HTTP routes under `/api/v1/projects/<id>/integrations/bing` are restricted to loopback `127.0.0.1` / `localhost` requests with an 8 KB payload limit.
- API keys are write-only, never returned in status JSON, CLI output, or `audits/bing/` artifacts, and scrubbed from error messages.
- `disconnect` removes `.runtime/integrations/bing.json` while keeping existing private evidence intact.

## Related references

- [Local UI surface](ui-local-surface.md)
- [Google integrations](google-integrations.md)
