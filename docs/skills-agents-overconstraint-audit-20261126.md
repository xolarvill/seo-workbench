# `AGENTS.md` 与 `skills/` 过度限制、规则冲突及 CLI 漂移全量审查报告

- 日期：2026-11-26（Asia/Shanghai）
- 范围：只读审查，涵盖 [AGENTS.md](../AGENTS.md)、[CLAUDE.md](../CLAUDE.md)、[skills/README.md](../skills/README.md)、[skills/PLAYBOOKS.md](../skills/PLAYBOOKS.md)、全量 69 个 [skills/](../skills/README.md) 入口及其核心参考文档、[docs/reference/](../docs/README.md)、[scripts/skill_inventory.py](../scripts/skill_inventory.py)、[tests/test_skill_layout.py](../tests/test_skill_layout.py) 与 [seo_workbench/cli.py](../seo_workbench/cli.py)。本轮**未改动任何技能、规则或代码文件**，且不包含任何 `projects/` 私有店铺数据。

---

## 1. 背景与评审框架

本轮审查以三篇已完整核读的强模型时代 Agent Harness 实践文章为标尺：

1. **Philipp Schmid（`@_philschmid`, 2026-11-25）— *5 Habits I changed when working with Gemini 4 Neon***：删除容易与用户当前请求冲突的硬性禁令（冲突会迫使强模型耗费思考 token 消解矛盾并误从旧规），改用简洁判断线索；将工具规则只在清晰接口中写一次（删掉系统提示词中的重复规则与误导边界的 few-shot 示例）；精简项目级 `AGENTS.md` 至一屏内、仅保留无法从代码推断的坑（gotchas），并将长技能拆为轻量入口与按需链接文档。
2. **Eric Provencher（`@pvncher`, 2026-09-05）— *Rethinking skills and prompts for GPT-6 Astra***：所有技能的 `name` + `description` 常驻上下文，过长或带“抢镜（pick me）”色彩的描述会被截断或诱发误触发；多分支技能应做渐进式披露（根目录为极简路由）；`AGENTS.md` 每轮都在烧上下文，且为旧模型设置的严厉停手/请示边界会让新模型在安全本地工作流（如跑测试）上过早停手。
3. **Uber Engineering（`@UberEng`, 2026-11-24）— *How Uber Evals 1 Million Agent Skill Invocations a Month***：常驻 `description` 控在 ~100 tokens，正文 `< 500` 行，参考与脚本按需加载；通过 Always-on / Core / Domain 分层治理防止高价值技能被淹没；用“带技能 vs 删词 vs 无技能”的盲评消融实验（Less Is Sometimes More）清理退化或纯教程类技能；用 Code Mode 把确定性工作交给 CLI/脚本，配合确定性 Linter 与 `papercut` 摩擦记录闭环迭代。

---

## 2. 核心结论与量化基线

| 审查维度 | 实测基线 | 主要问题 | 建议方向 |
|---|---|---|---|
| **Track 1：`AGENTS.md` 常驻税** | 115 行 / **23,019 字符**（LF），`## Guardrails` 占 15,097 字符（65.6%）；[CLAUDE.md](../CLAUDE.md) 10 行 / 475 字符 | 大量与 `docs/reference/` 重复的领域细节每轮全量加载；`Task routing` 强制改动前通读多篇文档；缺少安全本地测试的自主运行许可 | 先迁移 **6 组**仅存在于 `AGENTS.md` 的规则到 `docs/reference/`，再精简至 **~50 行 / ~5,300 字符（-77%）** |
| **Track 2：69 条 `description` 触发面** | 合计 **21,867 字符**（均值 317、中位数 311、最长 `seo-dataforseo` 657）；[skills/README.md](../skills/README.md) 达 **30,247 字符** | **25/69** 超过 350 字符；存在 **10 组**关键词重叠触发集群；2 处断链指向不存在的 `seo-audit`；路由表遗漏 `gsc-traffic-diagnosis` | 分为 **Tier 1 (20) / Tier 2 (26) / Tier 3 (23)** 三层；压缩描述至 ~140 字符（Top 10 最差描述可减 **-70.3%**） |
| **Track 3：`SKILL.md` 正文与披露** | 69 个文件共 **12,916 行**；**31 个 >200 行**占 **9,276 行（71.8%）** | `workbench` 原生 14 个均值仅 **44.4 行**，`seomachine` 24 个均值 **289.2 行**（21 个 >200 行）；16 个 Bucket C 通用营销教材共 4,989 行，10 个未被 `PLAYBOOKS.md` 引用 | Bucket A（9 个）拆目录缩为路由；Bucket B（6+2 个）去配额/去打分；Bucket C（16 个）经消融后退役或重写为 Workbench 契约 |
| **Track 4：跨层规则矛盾** | 检出 **21 处**实质冲突（**8 High / 9 Medium / 4 Low**） | “头文件贴免责声明、正文/参考仍保留旧规则”反模式；9+ 技能仍输出 `XX/100`；推荐已退役 `FAQPage`/`HowTo`/线上 `Event`；`technical-audit` 自相矛盾把 Lighthouse 当 CrUX 代理；22 个技能前置 10–20 题问卷 | 分 4 个提交层依次清理补丁免责声明、旧评分/配额、多套写作风格、硬编码文件名与前置问卷 |
| **Track 5：CLI 漂移与评测闭环** | 程序化解析 224 条 `./seo` 调用，检出 **9 处不匹配**；`cli.py` 子命令 `help=` 仅 **5/123（4.1%）**，参数 `help=` **23/377（6.1%）** | 文档中出现 `--type cro`、缺必填 `--start/--end` 或 `handle`、错误路径 `audits/technical/latest.json`、`drift` 漏 `tech-audit`；约 35 个 `--json` 命令无界输出整包报告；`cli.py:1366` 泄露真实店铺 ID | 补齐 `cli.py` `help=`/`choices=` 与有界输出；在 `scripts/skill_inventory.py` 增加 6 项确定性 Linter；建立 3 臂盲评消融与 `.runtime/papercuts.jsonl` |

---

## 3. 五轨详细审查发现

### Track 1：`AGENTS.md` 与 `CLAUDE.md` 常驻税审计

#### 1.1 现状与重复盘点
`AGENTS.md` L13 明确要求 *"New invariants go to `docs/` first; promote one here only if it changes every action"*，但 `## Guardrails`（L43–L93）已膨胀到 **15,097 字符（65.6%）**，单行最长达 1,053 字符（L85），大量复述 `docs/reference/` 已有文档（如 `technical-audit.md`、`google-integrations.md`、`统计学SEO操作手册.md`、`SEO迭代闭环.md`、`shopify-integrations.md`、`clarity-integrations.md`、`browser-runtime.md`、`chrome-extension.md`、`ui-local-surface.md`、`UI状态Pill规范.md`、`UI帮助气泡规范.md`、`ui-design-inspiration.md` 与 `templates/weekly_work_done.md`）。

同时，`AGENTS.md` 存在两处强模型时代反作用：
1. **预读税与仪式感**：`## Start` L8 要求动手前先陈述 goal/scope/acceptance criteria，`## Task routing`（L24–L41，3,065 字符）列为 `Read first`，部分条目一次强制读取 3–4 篇参考（合计 12–33 KB），对局部小修改性价比极低。
2. **缺少本地安全动作自主权**：缺少明确的自主授权声明（如跑本地只读检查、pytest、`./seo validate --json`、`npm run ui:typecheck`、`npm run ui:test` 无需逐次请示），且 `L93`（`Each reform layer is committed separately.`）在非重构任务中属于硬性全局禁令，容易与用户指令冲突。

#### 1.2 压缩前后体量对比（预计 -77% 字符）

| 区块 | 改造前（行 / 字符） | 改造后（行 / 字符） | 策略说明 |
|---|---:|---:|---|
| 头部声明 + CLI/无状态机提示 | 3 / 101 | 3 / ~230 | **KEEP**：吸收 L90（无 stored phase/`next`）与 L115（`./seo` 入口提示） |
| `## Start` | 9 / 1,668 | 6 / ~800 | **REWRITE / DEMOTE**：删去 L10（与路由表重复）与 L12（下沉诊断指南），补充本地安全测试自主许可 |
| `## Definition of done` | 8 / 666 | 6 / ~600 | **REWRITE**：放宽 headless/非浏览器场景的 UI 截图刚性要求，合并 `validate --json` / `doctor --json` 触发条件 |
| `## Task routing` | 18 / 3,065 | 18 / ~2,550 | **REWRITE**：保留按需路由表（将 `Read first` 改为按实质改动条件读取），合并 Technical audit 与 Audit diff 行，扩展报告行 |
| `## Guardrails` → `## Universal boundaries` | 51 / 15,097 | 6 / ~700 | **DEMOTE**：仅保留跨领域全局不变量（缺失词汇 `not_observed`/`insufficient_data`、密钥/PII、多店隔离与公私分离、遗留配方覆盖权） |
| `## Reporting` → `## Chat replies` | 7 / 1,515 | 3 / ~260 | **REWRITE / DEMOTE**：仅保留聊天首句先答与 `技能使用` 声明规则；项目报告 5 段式下沉新建 `reporting.md`，周报留在模板 |
| `## Repository shape and commands` | 13 / 894 | 0 / 0 | **DELETE**：目录树可从工作区直接推断且已在 [independent-workbench.md](reference/independent-workbench.md) 记录 |
| 标题与空行 | 6 / ~13 | ~8 / ~160 | — |
| **合计 `AGENTS.md`** | **115 行 / 23,019 字符** | **~50 行 / ~5,300 字符** | **-56% 行数 / -77% 字符（约 1 屏）** |

另：[CLAUDE.md](../CLAUDE.md)（10 行 / 475 字符）可删除 `L10`（`Do not run git pull inside third-party source directories`），该过时项已在 [20261110-agent-instruction-structure.md](history/20261110-agent-instruction-structure.md) 标记待删。

#### 1.3 删减 `AGENTS.md` 前必须先完成的 6 项迁移清单
以下 6 组规则目前**仅存在**于 `AGENTS.md`，删减前必须先迁入对应 `docs/reference/` 归属文档以防契约丢失：
1. **抓取会话与重定向安全（`AGENTS.md` L59）** → 迁入 [technical-audit.md](reference/technical-audit.md) 与 [shopify-integrations.md](reference/shopify-integrations.md)（逐跳严格 HTTPS 同域签名、重定向不转发签名头、持久化 host 冷却、Continue 下重试与发现分离、Lighthouse/CrUX 独立限速）。
2. **技术栈识别契约（`AGENTS.md` L61）** → 在 [technical-audit.md](reference/technical-audit.md) 新增 `## Technology detection`（或写入 `seo_workbench_tools/technology_detector/README.md`：Go 工具 JSON 契约、改版本前更新 fixtures、Wappalyzer 平衡模式 vs `--scan-mode fast`、零检出不等于不存在、`architecture_analysis.evidence_quality`）。
3. **Lighthouse 运行与摘要契约（`AGENTS.md` L64–L65）** → 在 [google-integrations.md](reference/google-integrations.md) 新增 `## Lighthouse`（与 CrUX 共用性能归属：Pinned Node runner + Playwright 浏览器、串行默认 5 次、保留完整 LHR、`network_boundary.guarded_proxy` / `--allow-private`、凭据与 query 值脱敏、`requested_url`/`final_url`/`main_document_url` 一致性、`SLOW_RESPONSE` 仅作诊断）。
4. **有效内链与错误模板出链规则（`AGENTS.md` L79）** → 迁入 [technical-audit.md](reference/technical-audit.md)（有效内链需去重后的合格 HTML 来源含 final-URL 别名、错误模板出链不扩发现也不证明坏链入站、continuation 图重建与策略变更失效）。
5. **项目报告命名与 5 段式结构（`AGENTS.md` L85, L97）** → 新建 `docs/reference/reporting.md` 并在 `Task routing` 指向（`YYYYMMDD_<category>_<topic>.md` 5 类标签、`结论 → 方法与覆盖 → 证据 → 边界 → 后续` 顺序、时区与证据字段）。
6. **散落细节补齐**：`L47`（hreflang 回链资格与旧指纹版本）→ `technical-audit.md`；`L49`（匹配对照组需 >=3 个同类型未改页面）与 `L50`（`provisional` 与 `confidence` 标志）→ [统计学SEO操作手册.md](reference/%E7%BB%9F%E8%AE%A1%E5%AD%A6SEO%E6%93%8D%E4%BD%9C%E6%89%8B%E5%86%8C.md)；`L62`（移动端 UA + 视口）→ [browser-runtime.md](reference/browser-runtime.md)；`L78`（按规则拆显式 source/target 身份字段、candidate 未确认状态、定向复查保留人工决策）→ `technical-audit.md`。

---

### Track 2：69 个 Skill `description` 触发冲突与 3 层分级

#### 2.1 长度分布与元信息碎片化
- 全部 69 个 `SKILL.md` 的 `description` 合计 **21,867 字符**（约 4,000–5,500 tokens；加上 `name` 达 22,817 字符），均值 **316.9 字符**、中位数 **311 字符**、范围 **155–657 字符**。
- 长度分档：**`>350 字符` 25 个（36.2%）**、`200–350 字符` 31 个（44.9%）、`<200 字符` 仅 13 个（18.8%）。
- 最长 Top 10：`seo-dataforseo`（657）、`seo-maps`（587）、`seo-local`（562）、`competitor-alternatives`（509）、`paywall-upgrade-cro`（501）、`page-cro`（500）、`seo-cluster`（481）、`seo-sxo`（477）、`images`（449）、`form-cro`（440）。
- **索引与断链缺陷**：
  - [skills/README.md](../skills/README.md)（175 行 / **30,247 字符**）采用 8 张 4 列表格，消耗上下文超过全部 69 条 frontmatter 之和，且 **遗漏 `gsc-traffic-diagnosis`**（仅出现在 L114 散文中，未入 `Measurement and links` 表）。
  - **2 处断链指向不存在的 `seo-audit`**：[content-strategy/SKILL.md](../skills/content-strategy/SKILL.md) L4、 [programmatic-seo/SKILL.md](../skills/programmatic-seo/SKILL.md) L4（另有一处同错在 `schema/references/implementation/guide.md` L4）。

#### 2.2 10 组重叠触发集群（"Pick Me" Energy）
1. **`seo-dataforseo` 全域吸尘器**：657 字符描述里直接塞入 `"SERP analysis"`、`"keyword research"`、`"backlink profiles"`、`"on-page analysis"`、`"competitor analysis"`、`"AI visibility"`、`"LLM mentions"`、`"image SERP"`，同时撞车 9 个核心/专项技能。
2. **竞品对比 5 路碰撞**：`competitor-alternatives` 与 `seo-competitor-pages` 原文均包含 `"vs page"`、`"competitor comparison"`、`"comparison page"`、`"alternative page"`，`programmatic-seo` 也包含 `"comparison pages"`，且两者 frontmatter 均未区分各自归属。
3. **关键词/主题集群/内容策略 5 路碰撞**：`seo-cluster`、`topic-cluster-planning`、`content-strategy`、`seo-plan`、`keyword-research` 同时抢占 `"topic cluster"`、`"content strategy"`、`"content calendar"` 等触发词。
4. **Local SEO vs Maps 碰撞**：`seo-local` 与 `seo-maps` 均在描述中声称 GBP、NAP、reviews、rankings 与 `LocalBusiness schema`，未写明网站信号 vs 平台/geo-grid 数据的分界。
5. **诊断/内容审计 8 路模糊边界**：`site-audit` / `page-audit` / `technical-audit` / `seo-content` / `eeat-audit` / `seo-sxo` / `semantic-gap-analysis` / `keyword-deep-dive` / `gsc-traffic-diagnosis` 在 `"why isn't my page ranking"`、`"SERP analysis"`、`"E-E-A-T"`、`"schema"`、`"Core Web Vitals"` 上多重撞车。
6. **写作与改写 6 路模糊边界**：`copywriting` 声称 `"improve this copy"` 与 `"rewrite this page"`，未向 `copy-editing`、`improve-content` 或 `reader-experience-review` 让路。
7. **CRO 与定价 8 路负向路由污染**：`page-cro`、`form-cro`、`popup-cro`、`signup-flow-cro`、`onboarding-cro`、`paywall-upgrade-cro`、`pricing-strategy`、`email-sequence` 各写 6–11 个同义词外加 2–4 个 `"For X, see Y"` 反向指引，导致 `"signup"` / `"onboarding"` / `"popup"` / `"pricing"` 在 4–5 个不相关技能里同时命中。
8. **GEO / AI 搜索外溢**：核心三件套（`ai-prompt-research` / `ai-visibility-audit` / `seo-geo`）内部边界清晰，但被 `seo-dataforseo`（`"AI visibility check"` / `"LLM mentions"`）与 `seo-content`（`"AI citation readiness"`）外部抢触发。
9. **外链术语直撞**：`backlinks` 的 `description` 直接写入 `"link building"`，与 `linkbuilding` 正面冲突。
10. **通用顾问人设抢镜 & GA4/图片重叠**：`growth-lead`（`"Your senior growth advisor... No fluff..."`）与 `seo`/`seo-plan`/`marketing-ideas` 抢占泛战略请求；`analytics-tracking` 与 `seo-google` 同时抢占 `"GA4"`；`images` 与 `seo-image-gen`/`seo-dataforseo` 同时抢 `"image SERP"`/`"seo image"`。

#### 2.3 建议的 3 层分级体系（共 69 个技能）
- **Tier 1 — Core Workbench SEO（20 个，常驻主路由层，每条控在 ~140 字符，总计 ~2,800 字符 / -87%）**：`seo`、`project-context`、`site-audit`、`page-audit`、`technical-audit`、`drift`、`gsc-traffic-diagnosis`、`seo-google`、`keyword-research`、`keyword-deep-dive`、`seo-cluster`、`semantic-gap-analysis`、`content-brief`、`write-content`、`improve-content`、`reader-experience-review`、`competitive-landscape`、`schema`、`sitemap`、`seo-plan`。
- **Tier 2 — Specialist SEO & AI-Search（26 个，由精简 1 行索引或 `PLAYBOOKS.md` 按需触发）**：`ai-prompt-research`、`ai-visibility-audit`、`seo-geo`、`headless-precheck`、`domain-migration`、`topic-cluster-planning`、`programmatic-seo`、`seo-content`、`eeat-audit`、`seo-sxo`、`featured-snippet-optimizer`、`seo-competitor-pages`、`reverse-engineer-seo`、`backlinks`、`linkbuilding`、`images`、`seo-image-gen`、`seo-ecommerce`、`seo-hreflang`、`seo-local`、`seo-maps`、`seo-dataforseo`、`reddit-serp`、`youtube-seo`、`expert-interview`、`seo-flow`。
- **Tier 3 — General Marketing, CRO & Growth Domain（23 个，延迟目录 / 显式请求或剧本分支才加载）**：`page-cro`、`form-cro`、`popup-cro`、`signup-flow-cro`、`onboarding-cro`、`paywall-upgrade-cro`、`ab-test-setup`、`analytics-tracking`、`copywriting`、`copy-editing`、`competitor-alternatives`、`content-strategy`、`product-marketing-context`、`email-sequence`、`social-content`、`paid-ads`、`launch-strategy`、`growth-lead`、`pricing-strategy`、`referral-program`、`free-tool-strategy`、`marketing-ideas`、`marketing-psychology`。

#### 2.4 Top 10 最差 `description` 压缩对比（4,984 → 1,480 字符，-70.3%）

| Skill | 改前字符 | 建议改后精简描述（133–158 字符） |
|---|---:|---|
| `seo-dataforseo` | 657 | `Select DataForSEO API operations or interpret DataForSEO exports/MCP outputs. Use only for DataForSEO provider queries, not general SEO audits.` (143c) |
| `seo-maps` | 587 | `Audit map-pack rankings, geo-grid SoLV, GBP API data, reviews, and cross-platform NAP from listing data. On-site local edits belong to seo-local.` (145c) |
| `seo-local` | 562 | `Optimize a local business website: location/service-area pages, on-site NAP, and vertical site signals. Listing/geo-grid data belongs to seo-maps.` (146c) |
| `competitor-alternatives` | 509 | `Frame buyer-focused comparison and alternatives pages (positioning, switching triggers, honest trade-offs). Search URLs/schema belong to seo-competitor-pages.` (158c) |
| `paywall-upgrade-cro` | 501 | `Optimize in-product upgrade screens, feature gates, and trial-limit paywalls after users see value. Public pricing pages belong to page-cro.` (140c) |
| `page-cro` | 500 | `Diagnose conversion friction on a public marketing or landing page (value prop, proof, layout, CTA). Forms, popups, signup, and paywalls have separate skills.` (158c) |
| `seo-cluster` | 481 | `Group an existing keyword list by observed Google SERP overlap to assign single-page ownership and internal links. Use keyword-research first for discovery.` (156c) |
| `seo-sxo` | 477 | `Diagnose search-intent or page-type mismatches by reading live Google SERPs backwards when a well-optimized page still fails to rank.` (133c) |
| `content-strategy` | 358 | `Set editorial themes, content pillars, and publishing priorities aligned with audience and offer. SEO roadmaps belong to seo-plan; audits to site-audit.` (152c) |
| `growth-lead` | 352 | `Prioritize competing cross-channel growth initiatives under budget and resource constraints when deciding what to do next across marketing and sales.` (149c) |

---

### Track 3：长篇 `SKILL.md` 渐进式披露与退役候选

按行数量化可见明显断层：69 个 `SKILL.md` 合计 **12,916 行**，而 **31 个 >200 行的技能占去 9,276 行（71.8%）**；其中 `workbench` 原生 14 个技能平均仅 **44.4 行**（0 个 >200 行），而 `seomachine` 导入的 24 个技能平均 **289.2 行**（21 个 >200 行）。

#### 3.1 31 个 >200 行技能三类分桶
1. **Bucket A — 高 Workbench 价值，需渐进式披露拆薄（9 个，根目录应收敛至 ~45–75 行契约与路由）**：
   - `images`（348L：保留 `without_lazy_loading` 与 CrUX 规则，把 `<picture>`/`srcset` 与 `sudo apt install` 等模板移出）
   - `seo-dataforseo`（320L：已有 `references/tool-catalog.md` 却内联重复 268 行未安装的 MCP 伪命令行）
   - `seo-ecommerce`（302L：保留 `./seo evidence` 与 Shopping/Amazon 对比契约，删去通用 35 项清单与 `XX/100` 评分表）
   - `competitor-alternatives`（270L：保留高价值 `Hard Quality Gates` 与 Stop Rule，4 种页面骨架已有 `references/`，勿再内联重复）
   - `seo-maps`（262L：已有 6 个共享参考，删去重复步骤流与 `XX/100` 评分）
   - `seo-hreflang`（257L：保留回链/ISO 陷阱与不可用 HTML 护栏，删去标签模板与 3 个已有参考的摘要复述）
   - `product-marketing-context`（248L：把 170 行空模板移入 `references/`，删去 SaaS 代码库 `package.json` 假设）
   - `programmatic-seo`（243L：保留双模式与唯一性门禁，把 180 行通用剧本表缩回参考）
   - `page-cro`（201L：把末尾埋在 L197–L201 的 GA4/Shopify/Clarity 真实集成提升为 ~60 行主路由，消融前 175 行 CRO 基础教程）
2. **Bucket B — 过度死板配方 / 硬性配额（6 个 >200 行 + 2 个 <200 行代表）**：
   - `copy-editing`（398L：7 轮扫查 + 45 项勾选题，连自己 L38 都要加补丁推翻自己）
   - `seo-local`（317L：6 维加权百分比评分、硬编码 `LOCAL-SEO-ANALYSIS-{domain}.md` 与 30/50 页硬停门禁）
   - `page-audit`（303L：Steps → Phase 0 → Phase 1A/B/C → `/70` 打分 → Top 5/5 固定配额，且 L17 声称无 GSC/crawl）
   - `seo-sxo`（250L：强制 3–5 user stories、4–7 personas、`0–100 SXO Gap Score`）
   - `seo-cluster`（240L：强制扩词 30–50、Pillar 2500–4000 词、Spoke 1200–1800 词、每篇 >=3 入站内链）
   - `seo-competitor-pages`（220L：强制 >=1500 词、硬编码 `COMPARISON-PAGE.md`，与 `competitor-alternatives` 严重重叠，**强合并/退役候选**）
   - 另两个典型 <200 行样本：`featured-snippet-optimizer`（159L：把 40–60 词/3–8 步写死为规则且内联重复模板）与 `linkbuilding`（125L：硬编码 DR 区间、锚文本比例与月度发链配额）。
3. **Bucket C — 低差异化 / 消融与退役候选（16 个，全部来自 `seomachine`，共 4,989 行，其中 10 个未被 `PLAYBOOKS.md` 引用）**：
   - **纯通用知识、零 Workbench 差异化（建议消融验证后退役归档，11 个）**：`marketing-psychology`（458L，全库最长）、`launch-strategy`（355L）、`paid-ads`（308L，且 L9 虚假声称可直接访问广告账户）、`email-sequence`（301L）、`social-content`（291L，搜索相关社媒已由 `reddit-serp` 45L 与 `youtube-seo` 38L 精准覆盖）、`referral-program`（250L）、`pricing-strategy`（231L）、`paywall-upgrade-cro`（229L）、`onboarding-cro`（223L）、以及高度重复的 `popup-cro`（456L）/ `form-cro`（432L）/ `signup-flow-cro`（362L，三者共 1,250 行，若需保留特定电商品类留存提示，可折叠几行差异点进 `page-cro`）。
   - **需重写或降级为精简 Workbench 契约（5 个）**：`analytics-tracking`（303L：重写为 ~50 行 Workbench GA4/Shopify/measurement-regimes 校验契约）、`ab-test-setup`（269L：重写为 ~50 行对接 `changes add/evaluate`、FDR 与匹配对照组的契约）、`copywriting`（256L：缩为 ~45 行落地页结构参考路由，表达权交还 `reader-experience-review`）、`content-strategy`（373L：缩为 ~40 行或并入 `seo-plan`）。

#### 3.2 本仓库内部正例标杆
本仓库原生及已完成重构的技能已经验证了上述标准的可行性（22–79 行、无废话、契约精准）：
- [ai-prompt-research/SKILL.md](../skills/ai-prompt-research/SKILL.md)（22L）、[seo/SKILL.md](../skills/seo/SKILL.md)（26L + 14 refs）、[seo-geo/SKILL.md](../skills/seo-geo/SKILL.md)（40L）、[competitive-landscape/SKILL.md](../skills/competitive-landscape/SKILL.md)（46L）、[site-audit/SKILL.md](../skills/site-audit/SKILL.md)（48L，四级分诊替代 0–100 分）、[seo-google/SKILL.md](../skills/seo-google/SKILL.md)（56L 根目录路由 + 1,017L 参考文件，18:1 渐进式披露比例）、[gsc-traffic-diagnosis/SKILL.md](../skills/gsc-traffic-diagnosis/SKILL.md)（58L）、[reader-experience-review/SKILL.md](../skills/reader-experience-review/SKILL.md)（79L）。

---

### Track 4：跨层规则冲突清单（21 处：8 High / 9 Medium / 4 Low）

> 系统性根因：多篇技能（`write-content`、`improve-content`、`page-audit`、`technical-audit`、`copy-editing`）采用“头尾加免责声明让模型忽略下文旧规则”的打补丁方式，导致强模型在运行时不得不仲裁同一文件夹内的互相矛盾指令。

| 编号 | 严重度 | 冲突双方（精确位置） | 冲突实质 | 解决建议 |
|---|---|---|---|---|
| **H1** | High | [PLAYBOOKS.md](../skills/PLAYBOOKS.md#L173) vs [seo_changes.py](../seo_workbench/seo_changes.py#L17-L26) | 剧本写出 `--type cro`，代码 `CHANGE_TYPES` 无 `cro`，直接报 argparse 错 | 改为 `--type other` / `content`（或评估扩展 `CHANGE_TYPES`） |
| **H2** | High | [AGENTS.md](../AGENTS.md#L29) / `#L80` vs [linkbuilding/SKILL.md](../skills/linkbuilding/SKILL.md#L29-L95) & `link-velocity-redflags.md` | 违背禁止捏造 DR/流量估算与禁止生成 disavow 的规则；假定 WHOIS/Wayback/Ahrefs/Similarweb；写死月度发链配额 | 重写为基于项目背景与 `backlinks` 导出的定性阶段判断；删去 DR 区间、配额与 disavow 指令 |
| **H3** | High | `AGENTS.md` / [site-audit](../skills/site-audit/SKILL.md#L22) vs 9+ 个带 `XX/100` 评分技能 | `technical-audit:121`、`seo-ecommerce:281`、`seo-sxo:216`、`seo-local:258`、`seo-maps:226`、`seo-hreflang:211`、`seo-content:151`、`page-audit:249`（/70）、`eeat-audit:135`（/40）仍输出合成评分与加权百分比 | 删除各输出模板中的 `XX/100` 与加权分，统一为证据分级（`FATAL → FLUFF`）与覆盖缺口 |
| **H4** | High | [schema/SKILL.md](../skills/schema/SKILL.md#L53-L57) & [geo-optimization.md](../skills/write-content/references/geo-optimization.md#L25) vs 多处旧 Schema 推荐 | `competitor-alternatives:235`、`schema/references/implementation/guide.md:56-89`、`seo-sxo:59`、`intent-matching.md:18` 及 `content-types/` 模板仍推荐已退役的 `FAQPage`/`HowTo`/线上 `Event` 富结果 | 从上述文件与模板清理退役结构化数据建议，统一指向 `schema/references/search-eligibility.md` |
| **H5** | High | `AGENTS.md` L32/L65 & [technical-audit/SKILL.md](../skills/technical-audit/SKILL.md#L159-L160) vs 同文件 `L170` & `seo-dataforseo:234` | `technical-audit:170` 同一文件内直接写出 `"Suggest using Lighthouse lab data as a proxy"`；`seo-dataforseo:234` 未区分实验室与字段 CWV | 改写 `L170` 为保持字段 CWV 为 `no_data`、Lighthouse 仅作独立实验室诊断 |
| **H6** | High | `AGENTS.md` L30 & [reader-experience-review](../skills/reader-experience-review/SKILL.md#L12-L61) vs `copy-editing`/`copywriting`/`email-sequence`/`social-content` | `copy-editing` 保留 7 轮扫查、45 项勾选题与词汇替换表；`email-sequence/references/copy-guidelines.md` 强制第一人称与“读起来像人”；`seo-machine-audit.md:360` 与 12 个 `## Anti-AI Focus` 检测破折号与 AI 腔 | 删除独立润色扫查清单与词汇替换表，对齐 `reader-experience-review` 唯一表达权威 |
| **H7** | High | `skills/README.md` L175 / [write-content](../skills/write-content/SKILL.md#L68) / `seo-geo:30` vs `featured-snippet-optimizer` / `seo-cluster` / `seo-competitor-pages` / `seo-ecommerce` | 硬性规定 40–60 词、3–8 步、Pillar 2500–4000 词、Spoke 1200–1800 词、>=1500 词、>=200 词、>=3 入站内链与 DE/JA 字数比 | 将 40–60 词改为 SERP 截断经验提示而非硬规则，删去其余固定字数与内链下限配额 |
| **H8** | High | [competitor-alternatives](../skills/competitor-alternatives/SKILL.md#L66-L75) vs [seo-competitor-pages](../skills/seo-competitor-pages/SKILL.md#L23-L201) | 两者覆盖相同页面格式，但前者强制 5 项诚实门禁与 Stop Rule + YAML 输出，后者无 Stop Rule、强制 1500 词 + 含自评星级 Schema + `COMPARISON-PAGE.md` | 严格落实 `README.md:94` 分工：前者管买家定位与 Stop Rule，后者收敛为 URL/内链/合规 Schema 结构 |
| **M1** | Medium | `seo-geo:24,30` & `PLAYBOOKS.md` vs `seo-local:242` | `seo-local` 要求用 `seo-geo` 做 `"citability scoring, llms.txt check"`，两者皆被 `seo-geo` 明确否决 | 改为匹配 `seo-geo` 真实边界（爬虫放行、原 HTML 核心商业事实可见性、品牌事实一致性） |
| **M2** | Medium | `AGENTS.md` L47 & `seo-maps:206` vs `seo-hreflang`/`sitemap`/`seo-local` | 未检查目标 HTML 是否有效抓取即判 Critical 缺失回链；以 5 路由抽样抓取代替完整站点判定 sitemap 缺失；`seo-local:187` 建议自建 `aggregateRating` | 补齐响应合格性/覆盖边界门禁，并与 `seo-maps` 对齐禁用自评星级标记 |
| **M3** | Medium | `technical-audit:41` vs `programmatic-seo/references/claude-seo/technical-planning.md:127,144` | 后者仍推荐已失效的 `rel=next/prev` 与统一 canonical 回首页第 1 页 | 对齐自指 canonical + 可抓取分页链接 |
| **M4** | Medium | `AGENTS.md` L3/L91 vs 10+ 技能外部工具假设 | 多处指令直接写 `"Google the keyword"`、假设 180+ 次 `WebSearch`、`Ahrefs`/`Screaming Frog`、`sudo apt install`、`paid-ads:9` 声称拥有广告账号直连权限 | 替换为基于可用工具/导出/人工输入且记录缺口，移除虚假权限人设 |
| **M5** | Medium | `skills/README.md` L5 & `AGENTS.md` L8 vs 22 个前置问卷技能 & `HARD STOP` | 22 个 `seomachine` 技能前置 10–20 题访谈；`sitemap`/`seo-local`/`technical-planning` 仍含旧 `HARD STOP` | 改为先复用项目上下文、基于显式假设一次交付，仅在破坏性/发布动作前设审批 |
| **M6** | Medium | `project-context` / `competitive-landscape` vs `product-marketing-context` | 两边同时争夺 `Brand Voice` 与 `Competitors` 文件生成权，且后者假定单仓库 `package.json` 自动生成 | 统一由 `project-context` 管品牌语气、`competitive-landscape` 管竞品，`product-marketing-context` 仅引用链接 |
| **M7** | Medium | `skills/README.md` L94 vs `page-audit` / `seo-content` / `eeat-audit` / `seo-sxo` | 4 个单页审计技能用 4 套互斥分数重复审计 E-E-A-T、可读性与相关性 | 去分值化并由 `page-audit` 明确转派 |
| **M8** | Medium | `topic-cluster-planning:69,75` vs `content-strategy:93` / `seo-cluster:123-142` | 发布顺序（按用户价值与就绪度 vs 死板先 Hub 后 Spoke）与固定内链数矛盾 | 对齐为依赖与用户价值驱动发布、不设固定内链数 |
| **M9** | Medium | `AGENTS.md` L85,L97 vs 6 个技能硬编码大写文件名 | `LOCAL-SEO-ANALYSIS-{domain}.md`、`MAPS-ANALYSIS-{domain}.md`、`SCHEMA-REPORT.md`、`VALIDATION-REPORT.md`、`STRUCTURE.md`、`COMPARISON-PAGE.md`、`SEO-STRATEGY.md` 等 11 个文件名与 `YYYYMMDD_<category>_<topic>.md` 规范冲突 | 全部替换为 Workbench 报告/策略目录契约 |
| **L1** | Low | `skills/README.md` vs 3 处 `seo-audit` 断链 | `content-strategy:4`、`programmatic-seo:4`、`schema/.../guide.md:4` 引用不存在的 `seo-audit` | 改为 `site-audit`（并区分 `write-content` 与 `copywriting`） |
| **L2** | Low | `seo-plan` 与 `topic-cluster-planning` 内部自相矛盾 | `seo-plan:33` 禁用估算 DA 但 `L107` KPI 表仍有 `Domain Authority`；`topic-cluster-planning:69` 禁固定外链数但 `L105` 写 `3-5` 个 | 删除 `Domain Authority` KPI 行，软化外链数量提示 |
| **L3** | Low | `keyword-deep-dive:41` / `geo-optimization.md` vs 多处未校准厂商数字 | `42.9% vs 39.8%` CTR、`18-day rule`、`>3s 流失 53%`、每 150/300–400 词强制分段、12 个月/30 天固定刷新周期被当成通用法则 | 标注为历史参考或删去硬性分段/刷新阈值 |
| **L4** | Low | `write-content:136` / `improve-content:101` / `page-audit:291` | 对参考文档打“可忽略过时规则”补丁声明，但底层 `references/` 仍保留这些规则 | 彻底清理底层参考文档（见 H4/H6/H7），移除冲突根源 |

---

### Track 5：CLI 漂移校验、自文档化、Uber 式 Linter 与消融闭环

#### 5.1 程序化 CLI 校验检出的 9 处实测不匹配

| 严重度 | 位置 | 文档写法 | 实际代码契约 |
|---|---|---|---|
| **Broken CLI** | `skills/PLAYBOOKS.md:173` | `./seo ... changes add ... --type cro` | `seo_changes.py:17-26` `CHANGE_TYPES` 不含 `cro`，argparse 直接报错 |
| **Broken CLI** | `skills/PLAYBOOKS.md:166` & `skills/page-cro/SKILL.md:201` | `./seo ... clarity recordings --url <url> --rage-click --dead-click --js-error --json` | `clarity_cli.py:61-63` 强制 `--start` 与 `--end`（`required=True`），直接报错 |
| **Broken CLI** | `skills/PLAYBOOKS.md:62` & `:208` | `./seo --project <id> metadata update --dry-run` | `cli.py:1976` 位置参数 `handle` 必填，且至少需 1 个字段参数 |
| **Wrong Path** | `skills/PLAYBOOKS.md:17` | `audits/technical/latest.json` | `cli.py:698` 实际路径为 `audits/tech-audit/latest.json` |
| **Stale Scope** | `skills/drift/SKILL.md:8,22-28,57-61` | `argument-hint` 与正文只列 5 种 audit | `audit_diff.py:15` `AUDIT_KINDS` 共有 **6 种**（漏掉 `tech-audit`），且有 `all` |
| **Incomplete** | `skills/PLAYBOOKS.md:64,152,192` | `./seo ... changes add ...` | 省略必填 `--url`/`--type`/`--hypothesis`/`--metric`，迫使重试 `--help` |
| **Contradiction** | `skills/technical-audit/SKILL.md:121-137,170` | `XX/100` 评分 + Lighthouse 作字段代理 | 与 `AGENTS.md:30` 及 `PLAYBOOKS.md:21` 正面冲突 |
| **Repo Hygiene** | `seo_workbench/cli.py:1366` | `--project` 帮助示例含一个真实店铺 ID（而非 `example-store`） | 违反 `AGENTS.md:84` 公共仓库卫生规则 |
| **Partial List** | `AGENTS.md:52` | 列举 6 个 `audits/*/latest.json` | 漏掉活跃指针 `technology`、`tech-audit`、`ga4`、`clarity`、`business-signals`、`content-portfolio` |

#### 5.2 CLI 自文档化缺口（导致 Markdown 技能被迫重复解释参数）
通过反射 `seo_workbench.cli.build_parser()` 实测：
- **Parser `description=` 覆盖率：0 / 124（0%）**
- **子命令 `help=` 覆盖率：5 / 123（4.1%）**（仅 `clarity`/`bing`/`feishu`/`backlinks collect`/`backlinks gap` 有帮助文本）
- **选项参数 `help=` 覆盖率：23 / 377（6.1%）**（`changes add`、`metadata update`、`tech-audit run` 打印裸 `--flag VALUE` 无语义说明）
- **缺少 `choices=` 枚举**：`content queue --status`、`content status`、`reports list --category`、`changes add --metric`（静默接受拼写错误如 `click`，到评估时才失败）、`tech-audit issues list --status`（手写元组而非复用 `ISSUE_STATUSES`）。
- **无界 JSON 输出**：约 35 个命令直接将完整 `report` 打印到 stdout（如 `tech-audit run --json`、`tech-audit issues list --json` 无 `--limit`），容易把大 JSON 塞爆上下文；应效仿 `pages refresh` / `clarity`，默认输出紧凑摘要 + `path`（或支持 `--limit`）。

#### 5.3 建议新增的 6 项确定性 Linter（可集成进 [skill_inventory.py](../scripts/skill_inventory.py) 与 `tests/`）
1. **CLI 实解析校验**：提取所有 Markdown 中的 `./seo ...` 命令，在进程内直接喂给 `build_parser().parse_args(...)` 校验子命令、选项与枚举合法性（0 LLM 成本，毫秒级）。
2. **`audits/` 路径白名单校验**：校验文本中出现的 `audits/<kind>/...` 是否属于 `seo_workbench` 导出的合法目录集合。
3. **Frontmatter 预算与一致性检查**：`description` >300 字符告警、>500 字符失败；`argument-hint` 若镜像 CLI 枚举需与代码一致。
4. **Root `SKILL.md` 行数预算**：根文件上限 ≤350 行（告警 >300 行），倒逼超长参考表下沉 `references/`。
5. **全库活跃技能陈旧模式扫描**：将 [test_skill_methods.py](../tests/test_skill_methods.py#L42) 的扫描从受适配子集扩大到全部 `skills/**/*.md`（禁用词：遗留斜杠命令、`~/.cache/claude-seo`、`.claude/`、`python *.py`、`Score: XX/100` 标题、私有店铺 ID）。
6. **CLI 自文档化门禁（`tests/test_cli_contract.py`）**：断言所有子命令与参数均有非空 `help=`，有限集合参数均声明 `choices=`。

#### 5.4 低成本消融实验与 Papercut 摩擦闭环
- **3 臂盲评消融方案**：复用并扩充已有 [skill-acceptance-cases.json](fixtures/skill-acceptance-cases.json)（补充 6–8 个 CLI/实操 SEO 用例，覆盖 GSC 诊断、`audit-diff`、`technical-audit`、`page-cro`+`clarity`、`backlinks`、`changes add`），每个用例在独立上下文运行 3 臂对比：**Arm A（`no_skill`：仅 `AGENTS.md` + CLI `--help`）** vs **Arm B（`current_skill`）** vs **Arm C（`trimmed_skill`）**，输出脱敏匿名包存至 `.runtime/ablation/`，先过确定性脚本检查（CLI 参数合法性、禁宣称项），再做盲评打分。若瘦身版不低于原版则合并瘦身；若 `no_skill` 与 `current_skill` 无差异则退役技能。
- **Papercut 摩擦记录**：代理在实战中遇到参数漂移、无界 stdout、技能矛盾或帮助模糊时，随手追加 1 行 JSON 到被 `.gitignore` 忽略的 `.runtime/papercuts.jsonl`（字段：`ts`、`kind`、`surface`、`symptom`、`workaround_cost`、`proposed_fix`、`status`），每周做一次 10 分钟分诊，优先转化为 **CLI/Linter 代码修复**（Uber Code Mode），而非继续往 `AGENTS.md` 贴文字补丁。

---

## 4. 分阶段落地路线图（按分层提交原则）

1. **Phase 0（P0 — 立即修错，高确定性低风险）**：
   - 修复 `PLAYBOOKS.md`（`--type cro`、`clarity recordings` 缺参、`metadata update` 缺 `handle`、`audits/technical` 路径）、`page-cro:201`、`drift` 的 `tech-audit`、`seo_workbench/cli.py:1366` 示例店铺 ID；
   - 修复最高危自相矛盾：`technical-audit:170`（Lighthouse 代理）、`schema/references/implementation/guide.md` 与 `competitor-alternatives` 退役 Schema 建议、`paid-ads:9` 虚假直连人设、2+1 处 `seo-audit` 断链与 `skills/README.md` 表格补入 `gsc-traffic-diagnosis`。
2. **Phase 1（P1 — 接口先行：CLI 自文档化 + 确定性 Linter）**：
   - 补齐 `seo_workbench/cli.py` 全部 `help=`/`description=`/`choices=` 与大 JSON 输出收敛；
   - 在 `scripts/skill_inventory.py` 与 `tests/` 落地 CLI 实解析校验、`audits/` 路径校验、预算与陈旧模式 lint。
3. **Phase 2（P2 — `AGENTS.md` 瘦身 -77%）**：
   - 先完成第 1.3 节的 6 项 `docs/reference/` 迁移（含新建 `docs/reference/reporting.md`）；
   - 将 `AGENTS.md` 压缩至 ~50 行 / ~5,300 字符（补入本地只读与测试自主运行许可），清理 `CLAUDE.md:10`。
4. **Phase 3（P3 — Skill 体系分层瘦身与消融验证）**：
   - 按 3 层架构统一缩短 69 条 `description` 与分层索引 [skills/README.md](../skills/README.md)；
   - 先对 `seo-dataforseo` 与 `page-cro` 等高频样本跑 3 臂盲评消融验证，随后分批完成 Bucket A 拆分层、Bucket B 去评分/去配额/去前置问卷、Bucket C 16 个通用营销教材退役或契约化重写，并启用 `.runtime/papercuts.jsonl`。
