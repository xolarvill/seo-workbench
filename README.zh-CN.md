<div align="center">

# SEO Workbench

**面向人类与 AI 编程助手的本地优先 SEO 工作台。**

[![CI](https://github.com/xolarvill/seo-workbench/actions/workflows/ci.yml/badge.svg)](https://github.com/xolarvill/seo-workbench/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python 3.11](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)](pyproject.toml)
[![Node.js 24](https://img.shields.io/badge/Node.js-24-339933?logo=node.js&logoColor=white)](package.json)
[![Local-First](https://img.shields.io/badge/Local--First-Agent--Neutral-111827)](#快速开始)

[核心能力](#核心能力) · [快速开始](#快速开始) · [文档导航](#文档导航)

[English](README.md) | 简体中文

</div>

SEO 是一项长期、多线并行的复杂工作。SEO Workbench 把站点审计、关键词库、内容规划和效果追踪都保存在你电脑上的本地文件夹里——你可以在浏览器中可视化管理一切，也可以让 Claude Code、Codex 等 AI 编程助手操作同一份工作区，按周推进 SEO 迭代。

## 核心能力

- **站点与技术健康度** — 自动排查死链、Meta 信息和抓取问题，并识别网站技术栈。
- **用户体验诊断** — 拉取 Lighthouse 检测、Chrome 真实用户速度（CrUX）、Microsoft Clarity 热力图与录屏以及内容可读性检查。
- **搜索数据洞察** — 接入 Google Search Console 和 Bing Webmaster Tools，查看搜索表现、索引状态与关键词查询数据。
- **关键词与内容生产** — 梳理目标关键词、追踪页面表现，并将博客文章从选题、撰稿一路推进到发布。
- **外链建设** — 追踪外链变化、分析竞品外链差距、回收失效的 404 链接并规划外链拓展。
- **AI 搜索与引用优化** — 审计品牌在 ChatGPT、Perplexity 和 Google AI Overviews 中的曝光与引用表现，优化页面以适配 AI 抓取和引用。
- **改动与结果追踪** — 记录每一次上线改动，并在复盘窗口到期后验证点击、转化或收入是否真正提升。
- **每周推进工作流** — 用一份持续更新的周报稳步推进任务，未完成事项会自动结转到下一周。
- **办公工具集成** — 原生支持飞书/Lark，也可随时通过你的 AI 助手接入 Slack、Notion 等团队协作工具。
- **按项目独立 Git 云端备份** — 每个品牌的专属 `README.md`、`AGENTS.md`、skills、docs、报告和精选数据都独立存放在 `projects/<id>/` 下（与主仓库完全隔离），建议定期备份到你的私有或公司 Git 仓库。

## 快速开始

1. **克隆仓库**并在你的 AI 编程助手（Claude Code、Codex 或其他编程助手）中打开项目目录：

```bash
git clone https://github.com/xolarvill/seo-workbench.git
cd seo-workbench
```

2. **直接让助手帮你完成环境安装并开始使用：**

> 帮我安装并配置好 SEO Workbench，为 `https://example.com` 创建一个项目，跑一遍基础审计，打开浏览器可视化工作台，并列出这周的 SEO 优先级事项。

助手会自动读取 [AGENTS.md](AGENTS.md)、[环境配置手册](docs/reference/setup.md) 和 [skills/README.md](skills/README.md) 中的本地工作流，在后台完成依赖安装、建项、跑数与周报维护，并与本地浏览器界面保持实时同步。

## 环境前提

你的 AI 助手会按照[环境配置手册](docs/reference/setup.md)自动完成本地配置（macOS 通过 Homebrew 安装）。如果在其他系统上运行，请先确认已安装以下基础工具：

`Git` · `uv` · `Python 3.11` · `Node.js 24` · `Go 1.25+` · `Chrome 或 Chromium`

## 文档导航

- [工作台理念](docs/reference/workbench-philosophy.md) — 为什么由 AI 助手承担工作，以及 UI 如何让人保持可参与、可判断
- [完整文档索引](docs/README.md) — 教程与参考文档总览
- [Agent 安装与初始化手册](docs/reference/setup.md) — 面向 AI 助手的通用装机与首日上手指南
- [SEO 技能与工作流剧本](skills/README.md) — 按任务组织的可复用 SEO 技能索引
- [技术审计参考](docs/reference/technical-audit.md) — 抓取规则、问题账本与复核机制
- [SEO 迭代闭环](docs/reference/SEO迭代闭环.md) — 周度复盘、改动台账与效果评估
- [Google 集成](docs/reference/google-integrations.md) & [Shopify 集成](docs/reference/shopify-integrations.md) — 连接 Search Console、CrUX 与店铺数据
- [独立工作台架构](docs/reference/independent-workbench.md) — 本地项目目录与工作台运行方式
- [按项目独立 Git 云端备份](docs/reference/project-git-backup.md) — 项目专属文件隔离规范与定期备份到独立 Git 仓库的方法

## 致谢与协议

SEO Workbench 保留并改编了来自 [claude-seo](https://github.com/AgriciDaniel/claude-seo)、[seomachine](https://github.com/TheCraigHewitt/seomachine)、[superseo-skills](https://github.com/inhouseseo/superseo-skills)、[wappalyzergo](https://github.com/projectdiscovery/wappalyzergo)、[Lighthouse](https://github.com/GoogleChrome/lighthouse)、[open-seo](https://github.com/every-app/open-seo) 和 [DataForSEO](https://dataforseo.com/) 的思路与素材。

基于 [MIT License](LICENSE) 开源。
