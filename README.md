<div align="center">

# SEO Workbench

**A local-first SEO workspace built for both humans and AI coding agents.**

[![CI](https://github.com/xolarvill/seo-workbench/actions/workflows/ci.yml/badge.svg)](https://github.com/xolarvill/seo-workbench/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python 3.11](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)](pyproject.toml)
[![Node.js 24](https://img.shields.io/badge/Node.js-24-339933?logo=node.js&logoColor=white)](package.json)
[![Local-First](https://img.shields.io/badge/Local--First-Agent--Neutral-111827)](#quick-start)

[What It Does](#what-it-does) · [Quick Start](#quick-start) · [Documentation](#documentation)

</div>

Keep your site audits, keywords, content plans, and SEO results in simple local folders on your machine. Manage everything visually in your browser, or let an AI coding agent like Claude Code or Codex run the exact same workspace—moving your SEO forward week by week.

## What It Does

- **Site & Technical Health** — Catch broken links, metadata issues, and crawl problems, and inspect your site's tech stack.
- **Speed & Search Insights** — Pull Lighthouse checks, Chrome real-user speed (CrUX), Google Search Console, and Bing Webmaster data.
- **Keywords & Content** — Organize target keywords, track pages, and move blog posts from topic to draft to publish.
- **Change & Result Tracking** — Log every SEO change you make and check later whether clicks, conversions, or revenue improved.
- **Weekly Workflow** — Stay on track with one living weekly report where unfinished tasks carry forward automatically.
- **Optional Connections** — Plug in Google Search Console, CrUX, Bing, Microsoft Clarity, Shopify, Feishu/Lark, or DataForSEO whenever you're ready.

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

- [Full Documentation Index](docs/README.md) — Complete map of tutorials and guides
- [Agent Setup & Onboarding](docs/reference/setup.md) — Universal setup and Day-1 onboarding runbook for agents
- [SEO Skills & Playbooks](skills/README.md) — Task-oriented SEO workflows used by agents
- [Technical Audit Reference](docs/reference/technical-audit.md) — Crawl rules, issue tracking, and verification
- [SEO Iteration Loop](docs/reference/SEO迭代闭环.md) — Weekly review, change tracking, and outcomes
- [Google Integrations](docs/reference/google-integrations.md) & [Shopify Integrations](docs/reference/shopify-integrations.md) — Connecting Search Console, CrUX, and store data
- [Architecture Overview](docs/reference/independent-workbench.md) — How local projects and the workbench fit together

## Credits & License

SEO Workbench preserves and adapts ideas and material from [claude-seo](https://github.com/AgriciDaniel/claude-seo), [seomachine](https://github.com/TheCraigHewitt/seomachine), [superseo-skills](https://github.com/inhouseseo/superseo-skills), [wappalyzergo](https://github.com/projectdiscovery/wappalyzergo), [Lighthouse](https://github.com/GoogleChrome/lighthouse), [open-seo](https://github.com/every-app/open-seo), and [DataForSEO](https://dataforseo.com/).

Licensed under the [MIT License](LICENSE).
