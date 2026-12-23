<div align="center">

# SEO Workbench

**A local-first SEO workspace built for both humans and AI coding agents.**

[![CI](https://github.com/xolarvill/seo-workbench/actions/workflows/ci.yml/badge.svg)](https://github.com/xolarvill/seo-workbench/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python 3.11](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)](pyproject.toml)
[![Node.js 24](https://img.shields.io/badge/Node.js-24-339933?logo=node.js&logoColor=white)](package.json)
[![Local-First](https://img.shields.io/badge/Local--First-Agent--Neutral-111827)](#quick-start)

[What It Does](#what-it-does) · [Quick Start](#quick-start) · [Documentation](#documentation)

English | [简体中文](README.zh-CN.md)

</div>

SEO is a long-term, multi-track job. SEO Workbench keeps your site audits, keywords, content plans, and results in simple local folders on your machine—so you can manage everything visually in your browser, or let an AI coding agent like Claude Code or Codex run the exact same workspace, moving your SEO forward week by week.

## What It Does

- **Site & Technical Health** — Catch broken links, metadata issues, and crawl problems, and inspect your site's tech stack.
- **User Experience Pin Down** — Pull Lighthouse checks, Chrome real-user speed (CrUX), Microsoft Clarity heatmaps/recordings, and readability checks.
- **Search Insights** — Pull search performance, index status, and query data from Google Search Console and Bing Webmaster Tools.
- **Keywords & Content** — Organize target keywords, track pages, and move blog posts from topic to draft to publish.
- **Link Building** — Track backlink profiles, spot competitor link gaps, reclaim broken 404 links, and plan outreach.
- **AI Search & Citation** — Audit how your brand appears in ChatGPT, Perplexity, and AI Overviews, and optimize pages for AI crawlability and citations.
- **Change & Result Tracking** — Log every SEO change you make and check later whether clicks, conversions, or revenue improved.
- **Weekly Workflow** — Stay on track with one living weekly report where unfinished tasks carry forward automatically.
- **Work Integrations** — Connect natively with Feishu/Lark, or plug into Slack, Notion, and other team tools through your agent whenever you're ready.
- **Per-Project Git Cloud Backup** — Keep each brand's own `README.md`, `AGENTS.md`, skills, docs, reports, and curated data inside `projects/<id>/`—completely separate from the main repo—and back them up regularly to your private or company Git repository.

## Quick Start

1. **Clone the repository** and open it in your AI coding agent (Claude Code, Codex, or any coding agent):

```bash
git clone https://github.com/xolarvill/seo-workbench.git
cd seo-workbench
```

2. **Ask your agent to set everything up and get started:**

> Set up SEO Workbench for me, create a project for `https://example.com`, run the first audit, open the visual workbench in my browser, and give me this week's SEO priorities.

Your agent automatically reads [AGENTS.md](AGENTS.md), [the setup runbook](docs/reference/setup.md), and the local playbooks in [skills/README.md](skills/README.md). It handles installation, project creation, audits, and weekly updates behind the scenes—while keeping everything synced with the local browser UI.

## Setup Requirements

Your agent handles the workspace setup automatically using [the agent setup guide](docs/reference/setup.md) (with Homebrew on macOS). On other platforms, make sure these prerequisites are available first:

`Git` · `uv` · `Python 3.11` · `Node.js 24` · `Go 1.25+` · `Chrome or Chromium`

## Documentation

- [Workbench Philosophy](docs/reference/workbench-philosophy.md) — Why the agent carries the work and the UI keeps the human in the loop
- [Full Documentation Index](docs/README.md) — Complete map of tutorials and guides
- [Agent Setup & Onboarding](docs/reference/setup.md) — Universal setup and Day-1 onboarding runbook for agents
- [SEO Skills & Playbooks](skills/README.md) — Task-oriented SEO workflows used by agents
- [Technical Audit Reference](docs/reference/technical-audit.md) — Crawl rules, issue tracking, and verification
- [SEO Iteration Loop](docs/reference/SEO迭代闭环.md) — Weekly review, change tracking, and outcomes
- [Google Integrations](docs/reference/google-integrations.md) & [Shopify Integrations](docs/reference/shopify-integrations.md) — Connecting Search Console, CrUX, and store data
- [Architecture Overview](docs/reference/independent-workbench.md) — How local projects and the workbench fit together
- [Per-Project Git Cloud Backup](docs/reference/project-git-backup.md) — Keeping project-specific files isolated under `projects/<id>/` and backing them up regularly to a separate Git repo

## Credits & License

SEO Workbench preserves and adapts ideas and material from [claude-seo](https://github.com/AgriciDaniel/claude-seo), [seomachine](https://github.com/TheCraigHewitt/seomachine), [superseo-skills](https://github.com/inhouseseo/superseo-skills), [wappalyzergo](https://github.com/projectdiscovery/wappalyzergo), [Lighthouse](https://github.com/GoogleChrome/lighthouse), [open-seo](https://github.com/every-app/open-seo), and [DataForSEO](https://dataforseo.com/).

Licensed under the [MIT License](LICENSE).
