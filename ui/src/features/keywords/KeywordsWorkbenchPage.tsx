import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Bot, Database, ExternalLink, Filter, RefreshCw, Search } from "lucide-react";

import { ApiError, collectKeywordDataForSeo, fetchKeywordHandoff, fetchKeywordView, openCodex, updateKeywords, type KeywordViewParams } from "../../api/client";
import type { KeywordDataset, KeywordDecision, KeywordOrigin, KeywordPatch, KeywordRow, KeywordViewResponse } from "../../api/types";
import { confirmAction } from "../../components/ActionButton";
import type { KeywordSection } from "../../components/AppShell";
import { HelpTooltip } from "../../components/HelpTooltip";
import { Drawer } from "../../components/Drawer";
import { ProgressiveLoadingStatus, ProgressiveSkeletonRows, type SkeletonColumn } from "../../components/ProgressiveLoading";
import { StatusPill } from "../../components/StatusPill";
import { TableHover } from "../../components/TableHover";
import { ExpandingSearch, FilterChips, GhostIconButton, GhostPopover, WorkbenchFrame, chrome, type FilterChip } from "../../components/WorkbenchChrome";
import { Pagination, pageLabel } from "../../components/WorkbenchControls";
import { useDebouncedValue, useViewData } from "../../hooks/useWorkbenchData";
import { appHref } from "../../routes";
import styles from "./KeywordsWorkbenchPage.module.css";

type Props = {
  projectId: string;
  refreshKey: number;
  refreshing: boolean;
  initialQuery?: string;
  cluster?: string;
  section?: KeywordSection;
  onSectionChange?: (section: KeywordSection) => void;
  onRefresh: () => Promise<void>;
  onOpenFile: (path: string) => void;
};

type EditableField = keyof KeywordPatch;
type Scope = "" | "queue" | "map";

const sectionDataset: Record<KeywordSection, KeywordDataset> = { pool: "keywords", clusters: "topics", research: "research" };
const datasetLabels: Record<KeywordDataset, string> = { keywords: "query pool", topics: "clusters", research: "research rows" };
const skeletonColumns: Record<KeywordDataset, SkeletonColumn[]> = {
  keywords: ["select", "keyword", "decision", "stage", "owner", "volume", "cpc", "competition", "score", "intent", "impressions", "position", "next"].map((id) => ({ id })),
  topics: ["cluster", "keywords", "targets", "content", "impressions", "flags"].map((id) => ({ id })),
  research: ["keyword", "decision", "research", "updated", "priority", "action"].map((id) => ({ id })),
};
const decisions: KeywordDecision[] = ["unreviewed", "prioritize", "hold", "drop"];
const editableFields: Array<{ id: EditableField; label: string }> = [
  { id: "decision", label: "Decision" },
  { id: "cluster_ref", label: "Cluster" },
  { id: "target_url", label: "Target URL" },
  { id: "target_content_id", label: "Content item" },
  { id: "note", label: "Note" },
];

const stageLabels: Record<string, string> = {
  needs_decision: "Needs decision",
  needs_mapping: "Needs mapping",
  mapped: "Mapped",
  demand_check: "Demand check",
  researched: "Researched",
  handed_off: "Handed off",
  held: "Held",
  dropped: "Dropped",
};

const tabHelp: Record<KeywordDataset, { label: string; text: ReactNode }> = {
  keywords: { label: "Query pool", text: <><strong>Operational query decisions over observed search demand.</strong><ul><li>Rows combine GSC observed queries, saved keyword-pool decisions, and content target keywords; market columns require DataForSEO.</li><li>Decision queue: rows that need your judgment now (saved decisions, ownership conflicts, or high priority).</li><li>All: every observed GSC query, read-only — evidence, not to-dos.</li><li>Strategic targets live in context/target-keywords.md and are not auto-imported here.</li></ul></> },
  topics: { label: "Clusters", text: <><strong>Query families, not a visual map: one row per cluster of related queries.</strong><ul><li>Each row groups observed queries and saved decisions, then shows their target URLs and content items.</li><li>Multiple URLs ranking for the same query = ownership conflict (cannibalization).</li><li>Unassigned / missing content = possible candidate gap.</li><li>Use this to spot grouping and ownership problems; use Pages for per-URL coverage.</li></ul></> },
  research: { label: "Research", text: <><strong>Deep-dive outputs for researched keywords.</strong><ul><li>Artifacts: strategy/keyword-dives/*.md (SERP top 10, intent, competitors, 90-day plan).</li><li>Research precedes the content brief (handoff to Content workbench).</li></ul></> },
};

const sourceMeta: Record<string, { label: string; help: ReactNode }> = {
  keyword_pool: { label: "Saved decisions", help: <>strategy/keyword-pool.jsonl — operator decisions, clusters and target URLs. A collected query is not an approved target.</> },
  gsc: { label: "GSC queries", help: <>Search Console queries with impressions in the current window. This is observed demand on this site, not market search volume.</> },
  dataforseo: { label: "Market data", help: <>DataForSEO volume, CPC, competition and live SERP. Not collected means unknown, not zero.</> },
  portfolio: { label: "Page ownership", help: <>Pages top-query evidence used to attach observed owner URLs and flag query conflicts.</> },
  research: { label: "Research dives", help: <>strategy/keyword-dives/*.md, matched by their Primary keyword line.</> },
};

function sourceCount(name: string, item: { count: number; collection_status?: string }) {
  const count = item.count ?? 0;
  const noun = name === "gsc" ? "queries" : name === "research" ? "files" : name === "portfolio" ? "pages" : "rows";
  const status = item.collection_status && item.collection_status !== "ok" ? ` · ${item.collection_status.replaceAll("_", " ")}` : "";
  return `${count} ${noun}${status}`;
}

const columnHelp: Record<string, { label: string; text: ReactNode }> = {
  decision: { label: "Decision", text: <><strong>Is this query worth investing in?</strong><ul><li>Prioritize: move forward</li><li>Hold: park</li><li>Drop: abandon.</li><li>Notice: do not create a competing page for a query that already has an owner.</li></ul></> },
  stage: { label: "Stage", text: <><strong>Keyword-side pipeline position (steps 1-4 of the article pipeline).</strong><ul><li>needs decision → mapped → demand check → researched → handed off.</li><li>Content-side steps (brief, production, publish) live in the Content workbench.</li></ul></> },
  owner: { label: "Owner", text: <><strong>Which page owns this query family (observed from GSC).</strong><ul><li>The owner is the page that should rank for this family — one page per family.</li><li>A candidate is a query family with no intended owner.</li><li>Multiple URLs ranking for one query = conflict (cannibalization). Resolve it in <a href="#/owners">Owners</a>.</li><li>gap = no observed owner yet.</li></ul></> },
  volume: { label: "Volume", text: <><strong>Monthly search volume (market side).</strong><ul><li>DataForSEO measurement preferred; falls back to source hints when not collected.</li></ul></> },
  cpc: { label: "CPC", text: "Cost per click (DataForSEO or source hint)" },
  competition: { label: "Competition", text: "Competition (DataForSEO). High competition ≠ not worth it — differentiation decides." },
  score: { label: "Score", text: "Workbench strategic priority score: source trust × volume/difficulty/CPC/intent weighting." },
  intent: { label: "Intent", text: "Query intent: informational / commercial / transactional / navigational — drives content format and conversion path." },
  impressions: { label: "GSC impressions", text: "Observed GSC impressions for this family on the site. Different source from market volume (DataForSEO)." },
  position: { label: "Position", text: "Observed average GSC position." },
  next: { label: "Next step", text: <><strong>The single next action for this row, derived from its pipeline state.</strong><ul><li>Collect data: DataForSEO demand evidence.</li><li>Deep dive: agent research handoff.</li><li>Brief: hand off to the Content workbench (brief production lives there).</li></ul></> },
  cluster: { label: "Cluster", text: "Query family: a group of related queries (from content-pipeline cluster definitions)." },
  targets: { label: "Targets", text: "Assigned target URLs for this family (observed or intended owner)." },
  content: { label: "Content", text: "Linked content item (content pipeline)." },
  flags: { label: "Flags", text: <><strong>Gap and conflict markers.</strong><ul><li>unassigned / missing content: candidate gaps.</li><li>ownership conflict: multiple URLs ranking for one query (cannibalization).</li></ul></> },
  updated: { label: "Updated", text: "Deep-dive file last-updated time." },
  priority: { label: "Priority", text: "Workbench strategic priority score (same as Score)." },
  action: { label: "Action", text: "Open existing research or trigger a new agent deep dive." },
};

function Th({ activeSort, children, direction, help, onSort, sortKey }: {
  activeSort?: string;
  children: ReactNode;
  direction?: "asc" | "desc";
  help?: { label: string; text: ReactNode };
  onSort?: (key: string) => void;
  sortKey?: string;
}) {
  const active = Boolean(sortKey && activeSort === sortKey);
  return (
    <th className={help ? styles.tooltipHeader : undefined} aria-sort={sortKey ? active ? (direction === "asc" ? "ascending" : "descending") : "none" : undefined}>
      <span className={styles.columnHeading}>
        {sortKey ? <button type="button" className={chrome.sortButton} onClick={() => onSort?.(sortKey)}>{children}{active ? direction === "asc" ? <ArrowUp aria-hidden="true" size={11} /> : <ArrowDown aria-hidden="true" size={11} /> : null}</button> : children}
        {help ? <HelpTooltip label={help.label}>{help.text}</HelpTooltip> : null}
      </span>
    </th>
  );
}

function number(value: number | undefined, digits = 0) {
  return value === undefined || value === null ? "—" : value.toLocaleString(undefined, { maximumFractionDigits: digits });
}

function currency(value: number | undefined | null) {
  return value === undefined || value === null ? "—" : `$${number(value, 2)}`;
}

function marketVolume(row: KeywordRow) {
  return row.market?.search_volume ?? (row.source === "semrush_manual" || row.source === "ads" ? row.volume_hint : undefined);
}

function marketCpc(row: KeywordRow) {
  return row.market?.cpc ?? (row.source === "semrush_manual" || row.source === "ads" ? row.cpc_hint : undefined);
}

function marketIntent(row: KeywordRow) {
  return row.market?.intent || row.intent || "—";
}

function targetPageHref(url: string) {
  return appHref("pages", { q: url });
}

function keywordHref(keyword: string) {
  return appHref("keywords", { q: keyword }, "pool");
}

function valueForField(data: KeywordViewResponse, field: EditableField, value: string, setValue: (value: string) => void) {
  if (field === "decision") return <select aria-label="Batch decision" value={value} onChange={(event) => setValue(event.target.value)}>{decisions.map((item) => <option key={item} value={item}>{item}</option>)}</select>;
  if (field === "cluster_ref") return <select aria-label="Batch cluster" value={value} onChange={(event) => setValue(event.target.value)}><option value="">Clear cluster</option>{data.options.clusters.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select>;
  if (field === "target_content_id") return <select aria-label="Batch content item" value={value} onChange={(event) => setValue(event.target.value)}><option value="">Clear content item</option>{data.options.content_items.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select>;
  return <input aria-label={`Batch ${field.replaceAll("_", " ")}`} value={value} onChange={(event) => setValue(event.target.value)} placeholder={field === "target_url" ? "/collections/example" : "Operator note"} />;
}

function ownerCell(row: KeywordRow) {
  const observed = row.owner_urls || [];
  const intended = row.target_url || (row.target_content_id ? `content:${row.target_content_id}` : "");
  if (observed.length > 1) {
    return <span className={styles.ownerCell}>{observed.slice(0, 3).map((url) => <a key={url} href={targetPageHref(url)} onClick={(event) => event.stopPropagation()}>{url}</a>)}<StatusPill value="conflict" context="status" tone="danger" />{row.observed_queries?.[0]?.query ? <a href={appHref("owners", { q: row.observed_queries[0].query })} onClick={(event) => event.stopPropagation()}>Resolve in Owners →</a> : null}</span>;
  }
  if (observed.length === 1) {
    return <span className={styles.ownerCell}>{intended ? <a href={targetPageHref(observed[0])} onClick={(event) => event.stopPropagation()}>{observed[0]}</a> : <a href={targetPageHref(observed[0])} onClick={(event) => event.stopPropagation()}>{observed[0]}</a>}</span>;
  }
  if (intended) {
    return <span className={styles.ownerCell}>{intended.startsWith("content:") ? <a href={appHref("content", { item: intended.slice(8) })} onClick={(event) => event.stopPropagation()}>{intended}</a> : <a href={targetPageHref(intended)} onClick={(event) => event.stopPropagation()}>{intended}</a>}</span>;
  }
  return <span className={styles.ownerGap}>gap — no owner</span>;
}

function nextStepCell(row: KeywordRow, onCollectMarket: (row: KeywordRow) => Promise<void>, onHandoff: (row: KeywordRow) => Promise<void>) {
  const stage = row.stage || "needs_decision";
  if (stage === "mapped") return <button type="button" className={styles.textButton} onClick={(event) => { event.stopPropagation(); void onCollectMarket(row); }}>Collect data</button>;
  if (stage === "demand_check") return <button type="button" className={styles.textButton} onClick={(event) => { event.stopPropagation(); void onHandoff(row); }}>Deep dive</button>;
  if (stage === "researched") return <a href="#/content" onClick={(event) => event.stopPropagation()}>Brief →</a>;
  if (stage === "handed_off") return row.content?.id ? <a href={appHref("content", { item: row.content.id })} onClick={(event) => event.stopPropagation()}>{row.content.status || "in content"} →</a> : <span className={styles.muted}>in content</span>;
  if (stage === "needs_decision") return <span className={styles.muted}>Decide</span>;
  if (stage === "needs_mapping") return <span className={styles.muted}>Assign target</span>;
  return <span className={styles.muted}>—</span>;
}

function Stepper({ row }: { row: KeywordRow }) {
  const decided = row.decision !== "unreviewed" && Boolean(row.decision);
  const mapped = Boolean(row.cluster_ref || row.target_url || row.target_content_id);
  const demand = Boolean(row.market);
  const researched = Boolean(row.research_path);
  const content = row.content;
  const steps: Array<{ done: boolean; label: string }> = [
    { done: decided, label: "1 · Decide" },
    { done: mapped, label: "2 · Map" },
    { done: demand, label: "3 · Demand" },
    { done: researched, label: "4 · Deep dive" },
  ];
  return <section className={styles.stepperSection}>
    <h3>Pipeline<HelpTooltip label="Pipeline position">Keyword-side steps 1-4; the brief handoff at step 5 and everything after lives in the Content workbench (brief production will be a content sub-tab).</HelpTooltip></h3>
    <div className={styles.stepper}>
      {steps.map((step) => <span key={step.label} className={step.done ? styles.stepDone : undefined}>{step.done ? "✔" : "○"} {step.label}</span>)}
    </div>
    <p className={styles.handoff}>⇣ Step 5 · handoff: <strong>brief</strong> → Content workbench {content ? null : "(create the brief there)"}</p>
    <div className={styles.contentSide}>
      <span className={styles.contentSideLabel}>Steps 5-8 · content side</span>
      {content ? <><StatusPill value={content.status || "planned"} context="status" />{content.live_url ? <a href={content.live_url} rel="noreferrer" target="_blank">live url <ExternalLink size={11} /></a> : content.id ? <a href={appHref("content", { item: content.id })}>open item</a> : null}</> : <span className={styles.muted}>Not handed off yet.</span>}
    </div>
  </section>;
}

function KeywordDrawer({ row, data, busy, onClose, onSave, onHandoff, onCollectMarket }: { row: KeywordRow; data: KeywordViewResponse; busy: boolean; onClose: () => void; onSave: (patch: KeywordPatch) => Promise<void>; onHandoff: (row: KeywordRow) => Promise<void>; onCollectMarket: (row: KeywordRow) => Promise<void> }) {
  const [decision, setDecision] = useState<KeywordDecision>(row.decision || "unreviewed");
  const [cluster, setCluster] = useState(row.cluster_ref || "");
  const [targetUrl, setTargetUrl] = useState(row.target_url || "");
  const [contentId, setContentId] = useState(row.target_content_id || "");
  const [note, setNote] = useState(row.note || "");
  const dataForSeoAvailable = Boolean(data.sources.dataforseo);

  return <Drawer size="lg" label="Keyword details" closeLabel="Close keyword details" eyebrow={row.source || "keyword"} title={row.keyword} onClose={onClose}>
      <div className={styles.drawerPills}><StatusPill value={row.decision || "unreviewed"} context="status" /><StatusPill value={row.stage || "needs_decision"} context="status" />{row.managed === false ? <StatusPill value="Query candidate" context="evidence" /> : null}{row.mapping_conflict ? <StatusPill value="ownership conflict" context="status" tone="danger" /> : null}</div>
      <Stepper row={row} />
      <section><h3>Strategy and ownership<HelpTooltip label="Strategy and ownership">Decisions and assignment: Decision, Cluster, Target URL, Content item — the owner contract for this query.</HelpTooltip></h3><div className={styles.editForm}>
        <label><span>Decision</span><select value={decision} onChange={(event) => setDecision(event.target.value as KeywordDecision)}>{decisions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        <label><span>Cluster</span><select value={cluster} onChange={(event) => setCluster(event.target.value)}><option value="">Unassigned</option>{data.options.clusters.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <label><span>Target URL</span><input value={targetUrl} onChange={(event) => setTargetUrl(event.target.value)} placeholder="/collections/example" /></label>
        <label><span>Content item</span><select value={contentId} onChange={(event) => setContentId(event.target.value)}><option value="">Unassigned</option>{data.options.content_items.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <label className={styles.wide}><span>Note</span><textarea value={note} onChange={(event) => setNote(event.target.value)} /></label>
        <div className={styles.drawerActions}><div className={styles.actionWithHelp}><button type="button" disabled={busy} onClick={() => void onHandoff(row)}><Bot size={15} />{row.research_path ? "Open research" : "Agent deep dive"}</button><HelpTooltip label="Agent deep dive"><><strong>Hand research to the agent (Codex).</strong><ul><li>Runs skills/keyword-deep-dive and writes strategy/keyword-dives/*.md.</li><li>Covers SERP top 10, intent, competitors, 90-day plan.</li></ul></></HelpTooltip></div><button type="button" disabled={busy} onClick={() => void onSave({ decision, cluster_ref: cluster, target_url: targetUrl, target_content_id: contentId, note })}>Save keyword</button></div>
      </div></section>
      <section><h3>Query evidence<HelpTooltip label="Query evidence">On-site GSC evidence: impressions, clicks, position, and which URLs rank (observed owners).</HelpTooltip></h3><dl className={styles.detailList}>
        <div><dt>Priority</dt><dd>{number(row.priority_score, 1)}</dd></div><div><dt>Intent</dt><dd>{row.intent || "Not observed"}</dd></div>
        <div><dt>Exact query</dt><dd>{row.gsc?.query || "Not observed"}</dd></div><div><dt>Exact impressions</dt><dd>{number(row.gsc?.impressions)}</dd></div>
        <div><dt>Cluster queries</dt><dd>{row.observed_queries?.length || "Not observed"}</dd></div><div><dt>Cluster impressions</dt><dd>{number(row.cluster_gsc?.impressions)}</dd></div>
        <div><dt>Cluster clicks</dt><dd>{number(row.cluster_gsc?.clicks, 1)}</dd></div><div><dt>Cluster position</dt><dd>{number(row.cluster_gsc?.position, 1)}</dd></div>
        <div><dt>Research</dt><dd>{row.research_path ? <button type="button" className={styles.textButton} onClick={() => void onHandoff(row)}>{row.research_path}</button> : "Not collected"}</dd></div>
      </dl>{row.observed_queries?.length ? <div className={styles.queryEvidence}><table><thead><tr><th>Observed query</th><th>Clicks</th><th>Impressions</th><th>Position</th><th>Ranking URLs</th></tr></thead><tbody>{row.observed_queries.map((item) => <tr key={item.query}><td>{item.raw_queries?.join(", ") || item.query}</td><td>{number(item.clicks, 1)}</td><td>{number(item.impressions)}</td><td>{number(item.position, 1)}</td><td>{item.owner_urls.length ? item.owner_urls.map((url) => <a key={url} href={targetPageHref(url)}>{url}</a>) : "Not observed"}</td></tr>)}</tbody></table></div> : null}</section>
      <section><div className={styles.sectionHeading}><div><h3>Market and SERP evidence<HelpTooltip label="Market and SERP evidence">DataForSEO market data: demand size, 12-month trend, SERP shape, and ranking pages.</HelpTooltip></h3><p>DataForSEO · United States · English</p></div><div className={styles.actionWithHelp}><button type="button" disabled={busy || !dataForSeoAvailable} onClick={() => void onCollectMarket(row)}><RefreshCw size={14} />{!dataForSeoAvailable ? "Available after restart" : row.market ? "Refresh paid data" : "Collect paid data"}</button><HelpTooltip label="Collect paid data"><><strong>Collect market evidence via DataForSEO.</strong><ul><li>volume / CPC / competition / 12-month trend / live SERP.</li><li>Billed per request (~$0.014 per keyword); artifacts land in audits/keywords/dataforseo/.</li></ul></></HelpTooltip></div></div>
        <dl className={styles.marketMetrics}>
          <div><dt>Volume</dt><dd>{number(marketVolume(row))}</dd></div><div><dt>CPC</dt><dd>{currency(marketCpc(row))}</dd></div><div><dt>Competition</dt><dd>{number(row.market?.competition ?? undefined, 2)}</dd></div><div><dt>Score</dt><dd>{number(row.priority_score, 1)}</dd></div><div><dt>Intent</dt><dd>{marketIntent(row)}</dd></div>
        </dl>
        {row.market?.monthly_searches?.length ? <div className={styles.trend} aria-label="12 month search volume trend">{[...row.market.monthly_searches].sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month)).map((item) => { const peak = Math.max(...row.market!.monthly_searches!.map((point) => point.search_volume), 1); return <div key={`${item.year}-${item.month}`}><span style={{ height: `${Math.max(4, item.search_volume / peak * 100)}%` }} /><small>{new Date(item.year, item.month - 1).toLocaleString(undefined, { month: "short" })}</small><b>{number(item.search_volume)}</b></div>; })}</div> : <p className={styles.noEvidence}>Trend not collected.</p>}
        {row.market?.serp?.results?.length ? <div className={styles.serpResults}><div><strong>SERP analysis</strong><span>{number(row.market.serp.se_results_count ?? undefined)} results · {row.market.serp.item_types?.length || 0} feature types</span></div><ol>{row.market.serp.results.map((item) => <li key={`${item.rank}-${item.url}`}><span>{item.rank}</span><div><a href={item.url || undefined} target="_blank" rel="noreferrer">{item.title || item.url}</a><small>{item.domain}</small><p>{item.description}</p></div></li>)}</ol></div> : <p className={styles.noEvidence}>SERP analysis not collected.</p>}
        {row.market ? <p className={styles.evidenceMeta}>Collected {new Date(row.market.collected_at).toLocaleString()} · request cost ${number(row.market.cost_usd, 4)}</p> : null}
      </section>
      <p className={styles.boundary}>This workspace records local decisions only. It does not publish, redirect, crawl, or submit indexing requests.</p>
    </Drawer>;
}

const originKindLabel: Record<KeywordOrigin["kind"], string> = { plan: "plan", pool: "keyword pool", note: "pool note", observed: "observed" };

function originSourceText(origin: KeywordOrigin | undefined) {
  if (!origin) return "Not observed";
  if (origin.kind === "observed") return "No saved family — grouped from GSC queries";
  const ref = origin.label ? ` family “${origin.label}”` : "";
  if (origin.kind === "plan") return `Named by the cluster plan (${origin.path})${ref}`;
  if (origin.kind === "note") return `Named by a keyword pool note${origin.keyword ? ` on “${origin.keyword}”` : ""} (${origin.path})`;
  return `Named by the keyword pool record${origin.keyword ? ` “${origin.keyword}”` : ""} (${origin.path})`;
}

function OriginNotice({ cluster, origins, window, onOpenFile }: { cluster: string; origins: Record<string, KeywordOrigin>; window?: KeywordViewResponse["evidence_window"]; onOpenFile: (path: string) => void }) {
  const origin = origins[cluster];
  return <div className={styles.originNotice}>
    <span><strong>Origin:</strong> {originSourceText(origin)}{origin?.path ? <> · <button type="button" className={styles.textButton} onClick={() => onOpenFile(origin.path)}>{origin.path}</button></> : null}</span>
    <span><strong>Pages from:</strong> {window?.start && window?.end ? `GSC ${window.start} → ${window.end}` : "GSC, window not recorded"} · {window?.path || "audits/gsc/search-analytics/latest.json"}</span>
  </div>;
}

export function KeywordsWorkbenchPage({ projectId, refreshKey, refreshing, initialQuery = "", cluster = "", section, onSectionChange, onRefresh, onOpenFile }: Props) {
  const [localSection, setLocalSection] = useState<KeywordSection>("pool");
  const activeSection = section ?? localSection;
  const dataset = sectionDataset[activeSection];
  const [scope, setScope] = useState<Scope>("queue");
  // Opening the pool lands on All while the queue is empty (the only page with rows), unless the user picked a scope.
  const [scopeChosen, setScopeChosen] = useState(false);
  // Queue counts belong to one dataset; a pool summary kept during a tab switch would misroute the empty queue to All.
  const [queueCounts, setQueueCounts] = useState<{ dataset: string; queue: number; all: number } | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [decision, setDecision] = useState("");
  const [stage, setStage] = useState("");
  const [intent, setIntent] = useState("");
  const [source, setSource] = useState("");
  const [mapping, setMapping] = useState("");
  const [sort, setSort] = useState("priority_score");
  const [direction, setDirection] = useState<"asc" | "desc">("desc");
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [message, setMessage] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detail, setDetail] = useState<KeywordRow | null>(null);
  const [batchField, setBatchField] = useState<EditableField>("decision");
  const [batchValue, setBatchValue] = useState("prioritize");
  const [busy, setBusy] = useState(false);
  const [localRefresh, setLocalRefresh] = useState(0);
  const debouncedQuery = useDebouncedValue(query);

  useEffect(() => {
    setQuery(initialQuery);
    setDecision("");
    setOffset(0);
  }, [projectId, initialQuery]);

  useEffect(() => {
    setOffset(0);
    setSelected(new Set());
    setDetail(null);
    setDecision("");
    setMapping("");
    // A switch to another keyword tab lands on whichever scope has rows, once that tab's counts arrive.
    setScope("queue");
    setScopeChosen(false);
    setSort(dataset === "topics" ? "impressions" : dataset === "research" ? "research_updated_at" : "priority_score");
    setDirection("desc");
  }, [dataset]);

  const counts = queueCounts?.dataset === dataset ? queueCounts : null;
  const queueTotal = counts?.queue ?? null;
  const mapTotal = counts?.all ?? null;
  const effectiveScope: Scope = dataset !== "keywords" ? "" : counts?.queue === 0 && !scopeChosen ? "map" : scope;
  const params = useMemo<KeywordViewParams>(() => ({ dataset, q: debouncedQuery, decision, stage, intent, source, mapping, scope: effectiveScope, sort, direction, limit: pageSize, offset, cluster }), [dataset, debouncedQuery, decision, stage, intent, source, mapping, effectiveScope, sort, direction, pageSize, offset, cluster]);
  const { data, error, loading, setError } = useViewData(projectId, params, `${refreshKey}:${localRefresh}`, fetchKeywordView);
  useEffect(() => {
    if (data?.dataset !== "keywords") return;
    const summary = data.summary;
    if (Number.isFinite(summary?.queue) && Number.isFinite(summary?.total)) setQueueCounts({ dataset: data.dataset, queue: summary!.queue as number, all: (summary!.total as number) - (summary!.queue as number) });
  }, [data]);

  const changeSection = (next: KeywordSection) => {
    if (next === activeSection) return;
    if (onSectionChange) onSectionChange(next);
    else setLocalSection(next);
  };
  const changeScope = (next: Scope) => {
    setScope(next); setScopeChosen(true); setOffset(0); setSelected(new Set()); setDetail(null); setDecision(""); setMapping(""); setStage(""); setSort("priority_score"); setDirection("desc");
  };
  const toggle = (keyword: string) => setSelected((current) => { const next = new Set(current); next.has(keyword) ? next.delete(keyword) : next.add(keyword); return next; });
  const pageKeywords = data?.rows.map((row) => row.keyword).filter((value): value is string => Boolean(value)) || [];
  const pageSelected = pageKeywords.length > 0 && pageKeywords.every((keyword) => selected.has(keyword));
  const selectPage = () => setSelected((current) => { const next = new Set(current); pageSelected ? pageKeywords.forEach((item) => next.delete(item)) : pageKeywords.forEach((item) => next.add(item)); return next; });

  const selectAllFiltered = async () => {
    if (!data) return;
    if (data.pagination.total > 1_000) { setError("The filtered result exceeds the 1,000-keyword batch limit. Narrow the filters first."); return; }
    try {
      const all = await fetchKeywordView(projectId, { ...params, limit: 1_000, offset: 0 });
      setSelected(new Set(all.rows.map((row) => row.keyword).filter((value): value is string => Boolean(value))));
      setMessage(`Selected all ${all.pagination.total} filtered keywords.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };

  const save = async (keywords: string[], patch: KeywordPatch) => {
    if (!data || !keywords.length) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      const result = await updateKeywords(projectId, keywords, patch, data.revision);
      setMessage(`${result.updated} keyword${result.updated === 1 ? "" : "s"} updated.`);
      setSelected(new Set()); setDetail(null); setLocalRefresh((value) => value + 1);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) {
        setError("The keyword pool changed in another session. The view was reloaded; review and apply the edit again.");
        setLocalRefresh((value) => value + 1);
      } else setError(reason instanceof Error ? reason.message : String(reason));
    } finally { setBusy(false); }
  };

  const handoff = async (row: KeywordRow) => {
    if (!row.keyword) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      const result = await fetchKeywordHandoff(projectId, row.keyword);
      if (result.existing_path) { onOpenFile(result.existing_path); return; }
      if (!result.prompt) throw new Error("Agent handoff prompt is unavailable.");
      await navigator.clipboard.writeText(result.prompt);
      await openCodex();
      setMessage(`Agent request copied. Expected output: ${result.output_path}`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  };

  const collectMarket = async (row: KeywordRow) => {
    if (!row.keyword || !confirmAction(`Collect paid DataForSEO keyword and live SERP evidence for “${row.keyword}”?`)) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      const result = await collectKeywordDataForSeo(projectId, row.keyword);
      setMessage(`DataForSEO evidence collected for ${result.keyword}. Request cost: $${number(result.cost_usd, 4)}.`);
      setDetail(null); setLocalRefresh((value) => value + 1);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  };

  const refreshStatistics = async () => {
    setError(null);
    try { await onRefresh(); setMessage("Statistics collection started. Keyword metrics will update from the existing evidence path."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };

  const summary = data?.summary;
  const queueStages = summary?.queue_stages || {};
  const funnel = summary ? [
    { label: "Decide", count: queueStages.needs_decision ?? 0, hint: "awaiting decision", stage: "needs_decision" },
    { label: "Map", count: queueStages.needs_mapping ?? 0, hint: "assign owner", stage: "needs_mapping" },
    { label: "Demand", count: (queueStages.mapped ?? 0) + (queueStages.demand_check ?? 0), hint: "market evidence", stage: "mapped,demand_check" },
    { label: "Research", count: queueStages.researched ?? 0, hint: "deep dives ready", stage: "researched" },
  ] : [];
  const funnelClick = (stageValue: string) => {
    if (activeSection !== "pool") {
      changeSection("pool");
    }
    setScope("queue"); setScopeChosen(true);
    setDecision(""); setMapping(""); setStage(stageValue); setOffset(0);
  };
  const activeFilters = [decision, stage, intent, source, mapping].filter(Boolean).length;
  const clearFilters = () => { setDecision(""); setStage(""); setIntent(""); setSource(""); setMapping(""); setOffset(0); };
  const sortBy = (key: string) => {
    if (sort === key) setDirection((value) => value === "asc" ? "desc" : "asc");
    else { setSort(key); setDirection(key === "keyword" ? "asc" : "desc"); }
    setOffset(0);
  };
  const filterChips: FilterChip[] = [
    decision ? { key: "decision", label: "Decision", value: decision, onRemove: () => { setDecision(""); setOffset(0); } } : null,
    stage ? { key: "stage", label: "Stage", value: stageLabels[stage] || stage, onRemove: () => { setStage(""); setOffset(0); } } : null,
    intent ? { key: "intent", label: "Intent", value: intent, onRemove: () => { setIntent(""); setOffset(0); } } : null,
    source ? { key: "source", label: "Source", value: source, onRemove: () => { setSource(""); setOffset(0); } } : null,
    mapping ? { key: "mapping", label: "Mapping", value: mapping, onRemove: () => { setMapping(""); setOffset(0); } } : null,
  ].filter((item): item is FilterChip => Boolean(item));
  const inQueue = effectiveScope !== "map";
  const sourceEntries = Object.entries(data?.sources || {});
  const poolNotice = dataset === "keywords" && data ? (
    <p className={styles.poolNotice}>
      <strong>How this pool is built:</strong> {data.sources.keyword_pool?.count ?? 0} saved decisions · {data.sources.gsc?.count ?? 0} GSC queries · {data.sources.dataforseo?.count ?? 0} market rows · {data.sources.research?.count ?? 0} research files.{" "}
      {data.sources.dataforseo?.collection_status !== "ok" ? "Market data is not collected, so blank volume/CPC is unknown rather than zero." : "Market data is collected for the rows shown."}{" "}
      Strategic targets are maintained in <button type="button" className={styles.textButton} onClick={() => onOpenFile("context/target-keywords.md")}>context/target-keywords.md</button> and are not imported into this pool.
    </p>
  ) : null;
  const viewNotice = dataset === "topics" && data ? (
    <p className={styles.poolNotice}>
      <strong>Query families, not a visual map:</strong> {data.pagination.total} cluster{data.pagination.total === 1 ? "" : "s"} group observed queries and saved decisions. Flags mark ownership, target, or content conflicts. Resolve ownership in <a href="#/owners">Page owners</a>; for per-URL coverage, use <a href="#/pages">Pages</a>.
    </p>
  ) : dataset === "research" && data ? (
    <p className={styles.poolNotice}>
      <strong>Research artifacts:</strong> rows are keywords with a dive in strategy/keyword-dives/ or a prioritize decision. “Not collected” means no dive exists yet, not that demand is zero.
    </p>
  ) : null;
  const originNotice = dataset === "topics" && cluster && data ? <OriginNotice cluster={cluster} origins={data.cluster_origins || {}} window={data.evidence_window} onOpenFile={onOpenFile} /> : null;
  return <section className={styles.page} aria-labelledby="keywords-heading" aria-busy={loading}>
    <h1 id="keywords-heading" className="srOnly">Keywords</h1>
    <ProgressiveLoadingStatus loading={loading && !error} complete={Boolean(data && !loading)} label={datasetLabels[dataset]} total={data?.pagination.total} notice={message || undefined} />
    <WorkbenchFrame
      busy={loading}
      chips={filterChips.length ? <FilterChips chips={filterChips} onClear={clearFilters} /> : null}
      above={<>{poolNotice}{originNotice}{viewNotice}{inQueue && dataset === "keywords" && selected.size ? <div className={styles.batchBar}><strong>{selected.size} selected</strong><button type="button" onClick={() => void selectAllFiltered()}>Select all {data?.pagination.total || 0} filtered</button><label><span>Field</span><select value={batchField} onChange={(event) => { const field = event.target.value as EditableField; setBatchField(field); setBatchValue(field === "decision" ? "prioritize" : ""); }}>{editableFields.map((field) => <option key={field.id} value={field.id}>{field.label}</option>)}</select></label>{data ? valueForField(data, batchField, batchValue, setBatchValue) : null}<button type="button" disabled={busy} onClick={() => void save(Array.from(selected), { [batchField]: batchValue } as KeywordPatch)}>Apply</button><button type="button" onClick={() => setSelected(new Set())}>Clear</button></div> : null}{error ? <p className={styles.error} role="alert">{error}</p> : null}</>}
      bar={<>
        <div className={chrome.left}>
          <span className={chrome.barTitle}>{tabHelp[dataset].label}</span>
          <HelpTooltip label={tabHelp[dataset].label}>{tabHelp[dataset].text}</HelpTooltip>
          {dataset === "keywords" ? <><span className={chrome.divider} /><div className={chrome.scope} aria-label="Keyword workspace scope">
            <button type="button" className={chrome.scopeButton} data-active={effectiveScope === "queue" ? "true" : undefined} aria-pressed={effectiveScope === "queue"} onClick={() => changeScope("queue")}>Decision queue<b>{queueTotal ?? "—"}</b></button>
            <button type="button" className={chrome.scopeButton} data-active={effectiveScope === "map" ? "true" : undefined} aria-pressed={effectiveScope === "map"} onClick={() => changeScope("map")}>All<b>{mapTotal ?? "—"}</b></button>
          </div><HelpTooltip label="Keyword scope" align="right"><><strong>Two scopes over the same evidence.</strong><ul><li>Decision queue: only rows that need your judgment now.</li><li>All: every observed GSC query, read-only.</li></ul>{summary && (summary.decisions.hold || summary.decisions.drop) ? <p>Decided: <strong>{summary.decisions.hold || 0} held</strong> · <strong>{summary.decisions.drop || 0} dropped</strong> — find them in All.</p> : null}</></HelpTooltip></> : null}
        </div>
        <div className={chrome.right}>
          <ExpandingSearch label="Search keywords" value={query} onChange={(value) => { setQuery(value); setOffset(0); }} placeholder="Keyword or note" />
          {dataset !== "topics" ? <GhostPopover label="Toggle filters" badge={activeFilters || undefined} align="end" trigger={<Filter aria-hidden="true" size={15} />} panelClassName={chrome.filtersPanel}>
            <div className={chrome.fields}>
              <label className={chrome.field}><span>Decision</span><select value={decision} onChange={(event) => { setDecision(event.target.value); setOffset(0); }}><option value="">All</option>{data?.facets.decision?.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
              <label className={chrome.field}><span>Stage</span><select value={stage} onChange={(event) => { setStage(event.target.value); setOffset(0); }}><option value="">All</option>{data?.facets.stage?.map((item) => <option key={item} value={item}>{stageLabels[item] || item}</option>)}</select></label>
              <label className={chrome.field}><span>Intent</span><select value={intent} onChange={(event) => { setIntent(event.target.value); setOffset(0); }}><option value="">All</option>{data?.facets.intent?.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
              <label className={chrome.field}><span>Source</span><select value={source} onChange={(event) => { setSource(event.target.value); setOffset(0); }}><option value="">All</option>{data?.facets.source?.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
              <label className={chrome.field}><span>Mapping</span><select value={mapping} onChange={(event) => { setMapping(event.target.value); setOffset(0); }}><option value="">All</option><option value="mapped">Mapped</option><option value="unmapped">Unmapped</option></select></label>
            </div>
            <div className={chrome.popoverActions}><span>{activeFilters ? `${activeFilters} applied` : "No filters"}</span>{activeFilters ? <button type="button" className={chrome.textAction} onClick={clearFilters}>Clear all</button> : null}</div>
          </GhostPopover> : null}
          <GhostPopover label="Keyword evidence sources" align="end" trigger={<Database aria-hidden="true" size={15} />} panelClassName={chrome.evidencePanel}>
            <div className={chrome.evidenceList}>
              {sourceEntries.length ? sourceEntries.map(([name, item]) => {
                const meta = sourceMeta[name];
                return <div key={name}><span>{meta?.label || name.replaceAll("_", " ")}{meta ? <HelpTooltip label={`${meta.label} source`}>{meta.help}</HelpTooltip> : null}</span><b>{sourceCount(name, item)}{item.generated_at ? ` · ${new Date(item.generated_at).toLocaleDateString()}` : ""}</b></div>;
              }) : <div><span>No sources observed</span><b>—</b></div>}
            </div>
            <p className={chrome.popoverNote}>Refresh rebuilds metrics from existing evidence only; missing evidence stays unknown. Strategic targets live in the project's context/target-keywords.md register.</p>
          </GhostPopover>
          <GhostIconButton label={refreshing ? "Collecting keyword statistics" : "Refresh keyword statistics"} disabled={refreshing} onClick={() => void refreshStatistics()}><RefreshCw aria-hidden="true" size={15} className={refreshing ? styles.spinning : undefined} /></GhostIconButton>
        </div>
      </>}
      footer={<>
        <div className={chrome.footerLeft} role="group" aria-label="Keyword pipeline summary">
          {funnel.map((item) => <button key={item.label} type="button" className={chrome.metric} data-active={stage === item.stage ? "true" : undefined} onClick={() => funnelClick(item.stage)}>{item.label}<b>{item.count ?? "—"}</b></button>)}
          <span className={chrome.metricSeparator}>·</span>
          <a className={chrome.metric} href="#/content">In content<b>{summary?.stages.handed_off ?? "—"}</b><ExternalLink aria-hidden="true" size={9} /></a>
          {summary && (summary.decisions.hold || summary.decisions.drop) ? <><span className={chrome.metricSeparator}>·</span><span className={chrome.metric}>{summary.decisions.hold || 0} held · {summary.decisions.drop || 0} dropped</span></> : null}
          <span className={chrome.metricSeparator}>·</span>
          <span className={chrome.metric}>{data ? pageLabel(offset, pageSize, data.pagination.total) : "—"}</span>
        </div>
        <Pagination compact showLabel={false} offset={offset} limit={pageSize} total={data?.pagination.total || 0} loading={loading} onOffsetChange={setOffset} onLimitChange={(value) => { setPageSize(value); setOffset(0); }} />
      </>}
    >
      <TableHover><div className={styles.tableScroll} aria-busy={loading}><table>
        <thead><tr>{dataset === "keywords" ? <>{inQueue ? <th><input type="checkbox" aria-label="Select current page" checked={pageSelected} onChange={selectPage} /></th> : null}<Th sortKey="keyword" activeSort={sort} direction={direction} onSort={sortBy}>Keyword</Th><Th help={columnHelp.decision}>Decision</Th><Th help={columnHelp.stage}>Stage</Th><Th help={columnHelp.owner}>Owner</Th><Th sortKey="volume" activeSort={sort} direction={direction} onSort={sortBy} help={columnHelp.volume}>Volume</Th><Th sortKey="cpc" activeSort={sort} direction={direction} onSort={sortBy} help={columnHelp.cpc}>CPC</Th><Th sortKey="competition" activeSort={sort} direction={direction} onSort={sortBy} help={columnHelp.competition}>Comp.</Th><Th sortKey="priority_score" activeSort={sort} direction={direction} onSort={sortBy} help={columnHelp.score}>Score</Th><Th help={columnHelp.intent}>Intent</Th><Th sortKey="impressions" activeSort={sort} direction={direction} onSort={sortBy} help={columnHelp.impressions}>GSC imp.</Th><Th sortKey="position" activeSort={sort} direction={direction} onSort={sortBy} help={columnHelp.position}>Position</Th><Th help={columnHelp.next}>Next step</Th></> : dataset === "topics" ? <><Th help={columnHelp.cluster}>Cluster</Th><Th>Keyword and queries</Th><Th help={columnHelp.targets}>Targets</Th><Th help={columnHelp.content}>Content</Th><Th sortKey="impressions" activeSort={sort} direction={direction} onSort={sortBy} help={columnHelp.impressions}>GSC imp.</Th><Th help={columnHelp.flags}>Flags</Th></> : <><Th sortKey="keyword" activeSort={sort} direction={direction} onSort={sortBy}>Keyword</Th><Th help={columnHelp.decision}>Decision</Th><Th help={columnHelp.research}>Research</Th><Th sortKey="research_updated_at" activeSort={sort} direction={direction} onSort={sortBy} help={columnHelp.updated}>Updated</Th><Th sortKey="priority_score" activeSort={sort} direction={direction} onSort={sortBy} help={columnHelp.priority}>Priority</Th><Th help={columnHelp.action}>Action</Th></>}</tr></thead>
        <tbody>{loading && !data ? <ProgressiveSkeletonRows columns={skeletonColumns[dataset]} /> : data?.rows.map((row) => dataset === "keywords" ? <tr key={row.row_key} onClick={() => setDetail(row)}>{inQueue ? <td onClick={(event) => event.stopPropagation()}><input type="checkbox" aria-label={`Select ${row.keyword}`} checked={selected.has(row.keyword || "")} onChange={() => row.keyword && toggle(row.keyword)} /></td> : null}<td><button className={styles.keywordButton} type="button">{row.keyword}</button>{row.managed === false ? <small>Query candidate{row.gsc?.query && row.gsc.query !== row.keyword ? ` · ${row.gsc.query}` : ""}</small> : row.market ? <small>DataForSEO · {new Date(row.market.collected_at).toLocaleDateString()}</small> : null}</td><td><StatusPill value={row.decision || "unreviewed"} context="status" /></td><td><StatusPill value={row.stage || "needs_decision"} context="status" /></td><td>{ownerCell(row)}</td><td className={styles.numeric}>{number(marketVolume(row))}</td><td className={styles.numeric}>{currency(marketCpc(row))}</td><td className={styles.numeric}>{number(row.market?.competition ?? undefined, 2)}</td><td className={styles.numeric}>{number(row.priority_score, 1)}</td><td>{marketIntent(row)}</td><td className={styles.numeric}>{number(row.gsc?.impressions)}</td><td className={styles.numeric}>{number(row.gsc?.position, 1)}</td><td>{nextStepCell(row, collectMarket, handoff)}</td></tr> : dataset === "topics" ? <tr key={row.row_key}><td>{row.cluster_ref || "Unassigned"}</td><td><strong>{row.representative_keyword || row.keywords?.[0] || "Unassigned"}</strong><small>{row.keyword_count || 0} keywords · {row.query_count || 0} observed queries</small><small>{row.keywords?.join(", ")}</small></td><td>{row.target_urls?.length ? row.target_urls.map((url) => <a key={url} href={targetPageHref(url)}>{url}</a>) : "No targets"}</td><td>{row.target_content_ids?.length ? row.target_content_ids.map((id) => <a key={id} href={appHref("content", { item: id })}>{id}</a>) : row.missing_content ? <StatusPill value="missing content" context="status" tone="danger" /> : "—"}</td><td className={styles.numeric}>{number(row.impressions)}</td><td><span className={styles.flags}>{row.unassigned ? <StatusPill value="unassigned" context="status" tone="warning" /> : null}{row.missing_content ? <StatusPill value="missing content" context="status" tone="warning" /> : null}{row.ownership_conflict ? <StatusPill value="ownership conflict" context="status" tone="danger" /> : null}{row.target_conflict ? <StatusPill value="target conflict" context="status" tone="danger" /> : null}{row.content_conflict ? <StatusPill value="content conflict" context="status" tone="danger" /> : null}</span></td></tr> : <tr key={row.row_key}><td>{row.keyword ? <a href={keywordHref(row.keyword)}>{row.keyword}</a> : "—"}</td><td><StatusPill value={row.decision || "unreviewed"} context="status" /></td><td>{row.research_path ? <button type="button" className={styles.textButton} onClick={() => void handoff(row)}>{row.research_path}</button> : "Not collected"}</td><td>{row.research_updated_at ? new Date(row.research_updated_at).toLocaleDateString() : "—"}</td><td className={styles.numeric}>{number(row.priority_score, 1)}</td><td><button type="button" className={styles.textButton} onClick={() => void handoff(row)}>{row.research_path ? "Open" : "Deep dive"}</button></td></tr>)}</tbody></table>{!loading && !data?.rows.length ? <div className={styles.empty}><Search size={22} /><strong>{dataset === "keywords" && inQueue && !activeFilters ? "Decision queue is clear." : "No keywords match this view."}</strong><span>{dataset === "keywords" && activeFilters ? "Clear a filter or broaden the search; the decision queue is not the limit here." : dataset === "keywords" && inQueue ? `No query currently needs a decision. ${data?.summary.total ?? 0} observed queries are in All.` : dataset === "keywords" ? "Nothing has been observed from GSC or saved to the pool for this project yet." : "Broaden the filters or collect the missing evidence."}</span>{dataset === "keywords" && inQueue && data?.summary.total ? <button type="button" className={styles.textButton} onClick={() => changeScope("map")}>View all {data.summary.total} observed queries</button> : null}</div> : null}</div></TableHover>
    </WorkbenchFrame>
    {detail && data ? <KeywordDrawer row={detail} data={data} busy={busy} onClose={() => setDetail(null)} onSave={(patch) => save([detail.keyword || ""], patch)} onHandoff={handoff} onCollectMarket={collectMarket} /> : null}
  </section>;
}
