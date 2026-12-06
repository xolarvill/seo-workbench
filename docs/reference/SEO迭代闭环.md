# SEO 迭代闭环

这套流程把“发现问题、修改、复查、继续经营”连接起来。CLI 和项目文件是事实来源；所有评价都保留数据来源和窗口，不把同时发生的变化写成因果。

## 1. 采集搜索基线

```bash
./seo --project <id> statistics collect --json
```

已配置 GSC、GA4 和 Shopify 时，`statistics collect` 是生产入口：先采集 finalized GSC，再用同一个截止日采集两个业务来源、合并日历史并刷新 Portfolio。Search Analytics 同时保存 query、page、query-page、date-page、device 和 country。query-page 用于识别查询由哪个页面承接以及是否出现多页面信号；date-page 用于置信区间和趋势；country 只作为独立市场切片。只需要 GSC 的诊断运行仍可单独使用 `gsc collect`。

## 2. 记录上线改动

```bash
./seo --project <id> changes add \
  --url https://example.com/page \
  --type content \
  --hypothesis "更完整的选型信息会提升合格自然点击" \
  --metric clicks --metric ctr --metric conversions \
  --changed-at 2026-08-01 --review-date 2026-08-29 --json
```

支持的搜索指标是 `clicks`、`impressions`、`ctr`、`position`；可选业务指标包括 `organic_sessions`、`key_events`、`conversions`、GA4 Organic Search 商业漏斗、`organic_revenue` 以及 Shopify 全渠道 `revenue` / `orders`。`key_events` 是 GA4 属性中已配置为 key event 的事件计数，不等同于购买或外部导入的 `conversions`。变更台账位于 `strategy/seo-changes.jsonl`。

**哪些改动要记**：内容发布/重写、标题/摘要/OG/结构化数据、站内链接与导航、重定向、图片/性能、robots/sitemap/canonical/indexing、GTM/GA4 等测量口径变化，以及会改变用户路径的页面结构改动。纯文档、测试、构建脚本和内部预览工具不记。

**提交即记录**：在站点仓库 commit 后同一任务内写入，`--changed-at` 用 commit 日期，`--note` 保留 commit/PR。不要把记录推迟到复盘；历史缺口按 commit 日期回填，一组 commit 合并成一条时在 note 列出范围。开工复查时先用站点仓库 `git log` 对照台账，确认上一批没有漏记。属性在改动后才建立时，前窗不存在；记为 `reviewed` 并在 note 说明无可比前窗，不要制造假的到期复盘。

## 3. 可选：采集或导入聚合业务信号

GA4 与 Shopify 项目可分别采集只读、页面级聚合数据，再写入同一业务信号产物：

```bash
./seo --project <id> ga4 collect --end-date <GSC-endDate> --json
./seo --project <id> shopify-orders collect --end-date <GSC-endDate> --json
./seo --project <id> business-signals collect --json
```

GA4 提供自然搜索 landing page 的 sessions、key events，以及事件次数口径的 view item → add to cart → begin checkout → purchase 和 purchase revenue。这是 Organic Search landing-page-associated 聚合，不是用户路径或因果归因；标准电商事件的 tracking coverage 从全渠道检查，不能用“自然搜索无 purchase”推断埋点失效。Shopify 提供按 product handle 聚合的折后、退款后商品净额（不含税与运费），不做渠道归因。两边必须使用相同、互不重叠的完整窗口与相同时区，否则拒绝合并；要进入 Pages 的同一比较面，`--end-date` 还必须与最新 GSC 的 `endDate` 完全一致。GA4 未指定截止日时默认保留两个完整处理日。产物只保留页面级聚合值和币种，不保留用户、事件或订单标识符。

生产运行不要手工串联以上三个命令；统一使用：

```bash
./seo --project <id> statistics collect --json
```

该入口还会维护 120 天私有日历史、检查测量口径断点，并只在全部质量闸门通过后刷新 Pages。完整准备、指标方法和恢复规则见 [统计学 SEO 操作手册](统计学SEO操作手册.md)。

CRM 或其他来源继续通过页面级前后窗口 CSV/JSON 导入：

```csv
window,start_date,end_date,url,organic_sessions,conversions,revenue
previous,2026-07-04,2026-07-31,https://example.com/page,100,4,500
current,2026-08-02,2026-08-29,https://example.com/page,140,7,900
```

```bash
./seo --project <id> business-signals import \
  --from-file business-signals.csv --json
```

输入必须包含 `previous` 和 `current`，同一窗口内日期必须一致，URL 必须属于当前项目站点。不要导入用户、事件或订单标识符。所有业务产物以 `0600` 保存到 `audits/business-signals/`。

## 4. 到期后评价改动

```bash
./seo --project <id> changes list --due --json
./seo --project <id> changes evaluate <change_id> --refresh-gsc --json
./seo --project <id> changes status <change_id> reviewed --note "reviewed evidence" --json
```

`--refresh-gsc` 只读采集不超过 25 个变更 URL 的页面和 query-page 数据；更大变更集需使用显式的全属性 GSC 产物。前窗口结束于变更前一天，后窗口开始于变更后一天并结束于计划复查日。评价按期望指标独立给出 `winning`、`no_change` 或 `regressing`；某个指标证据不足（页面未观测、展示量不足、统计方向不确定）时该指标单独返回 `insufficient_data`，不再一票否决其他指标。窗口不可比或全部期望指标都无观测时，整体才返回 `insufficient_data`，不会补成 0。结果是描述性前后证据，库存、价格、促销、需求和其他同期变更仍可能参与结果。

Pages 中的单 URL 复盘通过现有后台任务队列执行，不占用 HTTP 请求。多 URL 变更使用 CLI 和显式 GSC 产物复盘。

向用户口头／对话汇报评价结果时，先给一句方向性总结，再将去重后的页面与变更直接按 **正向起量（Positive）**、**负向回落（Negative）**、**持平／样本不足／合成噪声（Flat / Too Early / Noisy）** 与 **未通过阻塞（Failed / Blocked）** 四桶呈现紧凑的前后读数（跨断点或批次重叠用一行说明）；完整逐条表、批次 ID 与台账动作细节留在 outcome 报告中并在末尾附链接。

## 5. 用 Pages 经营全站页面

```bash
./seo --project <id> pages sitemap collect --json
./seo --project <id> pages sitemap collect --from-file sitemap.xml --json
./seo --project <id> pages sitemap collect --refresh --json
./seo --project <id> pages refresh --json
./seo --project <id> ui
```

`pages sitemap collect` 建立独立的 sitemap 页面清单，写入 `audits/pages/sitemap/latest.json`。默认依次使用最新 GSC sitemap 列表、`robots.txt` 的 `Sitemap:` 指令和站点 `/sitemap.xml`；也可以用 `--url` 指定 sitemap 或 sitemap index，或用 `--from-file` 导入本地 XML/gzip。索引会递归读取同站子 sitemap，只保留当前项目 host（及允许的子域）的 URL。`--refresh` 在采集后立即重建 Pages 快照；UI 的 `Sync sitemap` 执行同一组合。

`pages refresh` 将 GSC 前后窗口、最新技术审计、sitemap 清单和已有线上内容 URL 合并为同站页面资产表。sitemap 只证明 URL 被站点声明，不等于已收录，也不证明 GSC 有曝光；只有 sitemap 证据的页面显示 `wait_for_data` 和 `Not observed`，不会补成 0。命令行 JSON 只返回数量、来源状态与产物路径；页面明细通过 Pages 分页查看，避免把整站数据打印到终端。`content portfolio` 保留为调用同一实现的兼容命令。GSC 出现不等于已确认收录，爬虫没发现也不等于页面不存在；缺失证据会标记为 `not_observed`，不会补成 0。

Pages 为空通常有两个原因：从未运行过 `pages refresh`（没有 `audits/content-portfolio/latest.json`），或本地只有 sitemap 而没有 GSC/技术审计/内容队列。前者在 UI 会显示 `No Pages snapshot yet`，运行 `Refresh analysis` 即可；后者先运行 `pages sitemap collect --refresh`，或在 Pages 点击 `Sync sitemap`。来源面板会显示 sitemap 的新鲜度，sitemap 文件比快照新时提示 `needs refresh`。

Pages 默认打开 `Actions → Now`：

- `Now`：到期内容操作、indexing issue、open/planned 技术问题和当前页面机会；
- `Review`：到期 SEO 变更和已修复但等待可比审计验证的技术问题；
- `Watch`：保卫、监测、等数据页面和尚未到复盘日的上线变更。

Pages 在侧边栏展开为 `Pages`、`Links`、`Issues` 三个分区。`Pages` 分区保留 `Actions`、`All pages`、`Query conflicts`、`Crawled URLs` 四个 tab；`All pages` 用于搜索、筛选和查看来源，`Query conflicts` 只显示至少两个不同 URL 且总 impressions 不低于 100 的查询所有权冲突，`Crawled URLs` 是并入的抓取 URL 清单。`Links` 和 `Issues` 直接展示抓取链接与问题清单，读取最新技术审计快照，不触发新的抓取。页面机会继续使用透明规则给出：

- `refresh`：点击出现明确衰减；
- `consolidate_review`：一个查询出现多个承接页面，需人工判断区分、合并或重定向；
- `improve_snippet`：首页位置但 CTR 明显偏低；
- `expand_and_link`：处于可突破位置，建议补足意图和内部链接；
- `defend` / `monitor`：保持或继续观察；
- `wait_for_data`：窗口不可比、内容太新或展示不足。

顶部来源状态会比较 Portfolio 与当前 GSC、技术审计文件的新鲜度；源证据更新后显示 `needs refresh`，但不会在读取页面时隐式重算。详情抽屉将前后窗口、绝对/相对变化、Top Queries、查询冲突 URL、技术可索引性与内容/变更历史分开呈现。没有观测到的窗口或字段继续显示 `Not observed`。

Pages 中可记录 SEO 变更、更新内容状态、指派技术问题，并在评价结果后人工确认复盘。这些操作只写现有本地台账；任务分组是实时投影，不另建任务库。发布、飞书推送、重爬、重定向和站点修改仍进入 Content 或 Audit 工作区并保留原确认。结果保存在 `audits/content-portfolio/`。同页筛选深链、项目切换和 SSE 领域更新会刷新当前投影；API 校验失败会显示服务端的具体原因，而不是通用错误码。

## 6. 关闭技术问题

```bash
./seo --project <id> tech-audit issues list --status open --json
./seo --project <id> tech-audit issues status <fingerprint> planned --owner seo --note "scheduled" --json
./seo --project <id> tech-audit issues status <fingerprint> fixed --owner seo --note "deployed" --json
./seo --project <id> tech-audit run --json
```

人工不能直接设置 `verified`。只有完整且配置可比的后续审计确认问题不再出现，系统才写入已验证；接受风险使用 `accepted` 并必须附决策说明。

## 7. 保存站外证据

外链 CSV/JSON 至少包含 `source_url` 和 `target_url`，可选 `anchor`、`follow`、`rel`、`status`、`first_seen`、`last_seen`：

```csv
source_url,target_url,anchor,follow,status
https://publisher.example/article,https://example.com/page,Product guide,true,active
```

```bash
./seo --project <id> backlinks import \
  --from-file backlinks.csv --source semrush --complete --json
./seo --project <id> backlinks status --source semrush --json
```

`--complete` 只应在导出确实代表该来源的完整快照时使用。只有同一来源的前后两份快照都完整，缺失链接才会被确认成 `lost`；否则只是 `missing_unconfirmed`。已知 404/410 目标来自最新技术审计并保留审计时间。Workbench 不推断 authority/toxicity 分数，不自动生成 disavow。

已配置项目私有 DataForSEO BYOK 凭证时，可显式确认付费后采集：

```bash
./seo --project <id> backlinks collect --confirm-paid --json
./seo --project <id> backlinks gap --competitor competitor-a.com \
  --competitor competitor-b.com --confirm-paid --json
```

`collect` 保留 provider 总量、实际采集量、请求次数与费用；达到 `--max-links` 上限时标记为截断，不得用于确认丢失。`gap` 最多比较 3 个竞争域名，仅在 anchor 与已有 keyword-to-page 映射完全一致时建议站内目标；其余保持 `not_mapped`，不自动外联。

## 产物与边界

- 私有 GSC、业务、结果和外链 JSON 使用 `0600`；稳定 `latest.json` 指向当前证据，时间戳文件保留历史。
- `audits/backlinks-report.md` 和存在基线后的 `audits/backlinks-recheck.md` 满足工作流交付入口，只包含聚合摘要和私有证据路径。
- 内容建议、变更评价和外链差异都不自动改站。发布、合并、重定向、接受风险和 disavow 仍需人工决策。

## 周期检查的首次验收

用户要求周期检查时，先按同一报告口径真实执行一次只读 check-in，列明来源、窗口、覆盖、过期与未接入项，再配置实际可用的调度环境。周期执行不绕过 finalized GSC、measurement regime、statistics 或演示文稿 readiness gate；缺失值不补零。脚本、技能和本地 UI 的存在不证明有云端常驻运行，未验证的宿主菜单和套餐不写成安装步骤。
