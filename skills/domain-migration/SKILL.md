---
name: domain-migration
description: Use when migrating domains, consolidating a subdomain (such as blog.example.com to example.com/blog), rebranding URLs, or restructuring site paths with verified 1-to-1 redirects.
---

# Domain & URL Migration

Plan, map, and verify domain moves, subdomain consolidations, rebrands, and structural URL changes without dropping organic equity or backlinks.

## Scope & Guardrails

- **Read-only planning and verification by default:** Output URL inventories, redirect maps, verification checks, and update checklists. Never auto-deploy server, CDN, DNS, or Shopify redirect rules without explicit authorization.
- **No blanket homepage redirects:** Never bulk-redirect retired or unrelated dead URLs to `/`.
- **Single-hop policy:** Every legacy URL must resolve to its final canonical destination in one redirect hop (`301`/`308`), never through multi-hop chains or redirect loops.

## Step 1: Build the Five-Source URL Inventory

Combine available sources into one deduplicated inventory so retired pages that still carry backlinks or entrances are not missed:

1. **Current XML sitemap(s):** Crawlable canonical routes before the move.
2. **CMS / route inventory:** Product, collection, article, and static/app routes (including locale prefixes if applicable).
3. **Search Console pages:** `audits/gsc/search-analytics/latest.json` (or fresh `./seo --project <id> gsc performance` data) for URLs with clicks or impressions.
4. **Provider-scoped backlink targets:** `audits/backlinks/` exports or snapshots to catch historical URLs with external referring domains.
5. **Analytics landing pages:** GA4 organic/all-channel landing pages (`audits/ga4/` or `audits/business-signals/`).

Keep source provenance attached per URL (clicks, impressions, referring domains, current HTTP status). Record uncollected sources as gaps rather than assuming no legacy URLs exist.

## Step 2: Build the 1-to-1 Single-Hop Redirect Map

For every legacy URL in the union:

- **Equivalent destination exists:** Map 1-to-1 to the final canonical URL with `301` (or framework `308` permanent redirect). Never point to another redirecting URL.
- **Consolidated or merged content:** Map directly to the absorbing canonical section/page and update internal anchors where relevant.
- **Genuinely retired URL (zero clicks, zero external links, no equivalent):** Plan HTTP `410 Gone` rather than pointing to the homepage.
- **Prefix & subdomain rules:** When moving a whole prefix or subdomain (for example `/fr/...` or `blog.example.com/...`), ensure both the bare root (`/old-prefix` -> `/new-prefix` or `/`) and nested paths (`/old-prefix/<path>` -> `/new-prefix/<path>`) match cleanly without empty `Location` headers or trailing-slash loops.

## Step 3: Update Canonical, Sitemap, Internal Links, and Brand Schema

- Update self-referencing `<link rel="canonical">` tags, XML sitemaps (via [sitemap](../sitemap/SKILL.md)), and `robots.txt` `Sitemap:` directives to emit only the new canonical URLs.
- Rewrite internal links across navigation, templates, and high-traffic content directly to the final destination URLs so internal crawl paths do not burn redirect hops.
- On domain/brand renames, check [schema](../schema/SKILL.md) for `Organization` / `Brand` `alternateName` and `sameAs` updates supported by public page facts.

## Step 4: Verify Production Behavior and Log the Migration

Verify representative and high-value URLs (top GSC pages, top backlink targets, bare prefixes, and retired `410` URLs) after authorized deployment:

```bash
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://example.com/legacy-path
curl -sI https://example.com/legacy-path
```

- Confirm **zero multi-hop chains**, **zero unintended soft 404s (200 on missing paths)**, and **zero 5xx responses**.
- Run a bounded post-move check with [technical-audit](../technical-audit/SKILL.md) and compare comparable snapshots with [drift](../drift/SKILL.md).
- Log the migration in the project ledger for pre/post monitoring:
  `./seo --project <id> changes add --url <primary-url> --type technical --hypothesis "..." --metric clicks --changed-at YYYY-MM-DD --review-date YYYY-MM-DD --json`
- **Optional backlink outreach drafts:** For top referring domains still linking to moved URLs, prepare a prioritized update-request list (drafts only—never auto-sent).
