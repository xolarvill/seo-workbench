import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Database, Filter, Globe, ListChecks, Play, RefreshCw, Search } from "lucide-react";

import { createSeoChange, deleteTechAuditRun, evaluateSeoChange, fetchPageDetail, fetchPageView, updateContentStatus, updateSeoChangeStatus, updateTechnicalIssueStatus, type PageViewParams } from "../../api/client";
import type { PageSection } from "../../components/AppShell";
import { confirmAction } from "../../components/ActionButton";
import { HelpTooltip } from "../../components/HelpTooltip";
import { Drawer } from "../../components/Drawer";
import { ProgressiveLoadingStatus, ProgressiveSkeletonRows, type SkeletonColumn } from "../../components/ProgressiveLoading";
import { StatusPill } from "../../components/StatusPill";
import { ExpandingSearch, FilterChips, GhostIconButton, GhostPopover, WorkbenchFrame, WorkbenchTabs, chrome, type FilterChip, type WorkbenchTab } from "../../components/WorkbenchChrome";
import { ColumnPicker, Pagination, pageLabel, useStoredColumns } from "../../components/WorkbenchControls";
import type { Job, PageDataset, PageDetailResponse, PageViewColumn, PageViewRow, SeoChangeCreate, TechAuditDataset } from "../../api/types";
import { useDebouncedValue, useTechAudit, useViewData } from "../../hooks/useWorkbenchData";
import { appHref } from "../../routes";
import { TechnicalAuditViewer } from "../technical-audit/TechnicalAuditViewer";
import styles from "./PagesWorkbenchPage.module.css";

type Props = {
  projectId: string;
  refreshKey: number;
  refreshing: boolean;
  syncingSitemap?: boolean;
  initialGroup?: string;
  initialSource?: string;
  initialQuery?: string;
  section?: PageSection;
  initialTab?: string;
  initialCrawlKey?: string | null;
  initialCrawlRuleId?: string | null;
  initialCrawlTemplate?: string | null;
  jobs?: Job[];
  onRunFullCrawl?: () => Promise<void>;
  onContinueCrawl?: () => Promise<void>;
  onRecrawl?: (urls: string[]) => Promise<void>;
  onRefresh: () => Promise<void>;
  onSyncSitemap?: () => Promise<void>;
  onUpdated: () => void;
};

const contentStatuses = ["planned", "ready_to_write", "drafting", "review", "revision_requested", "approved", "scheduled", "submitted_for_indexing", "indexed", "indexing_issue"];
const changeTypes: SeoChangeCreate["change_type"][] = ["content", "internal_links", "metadata", "performance", "redirect", "schema", "technical", "other"];

type PageTab = PageDataset | "crawl";

const pageTabs: Array<{ id: PageTab; label: string }> = [
  { id: "actions", label: "Actions" },
  { id: "pages", label: "All pages" },
  { id: "query_conflicts", label: "Query conflicts" },
  { id: "crawl", label: "Crawled URLs" },
];

const tabHelp: Record<PageTab, { label: string; text: string }> = {
  actions: { label: "Actions", text: "Pages that need a decision now, ranked by urgency. Each row explains why it needs attention and records the action you take." },
  pages: { label: "All pages", text: "Every observed page merged from GSC, GA4, the technical crawl, sitemap, and content evidence. Not observed means a source did not provide a value." },
  query_conflicts: { label: "Query conflicts", text: "Queries with multiple competing URLs. Review them for search-intent ownership and possible cannibalization; this is a review queue, not a penalty." },
  crawl: { label: "Crawled URLs", text: "Raw crawl URL inventory with crawl status, headings, links, and response metrics. Crawl coverage is bounded; a partial run cannot prove absence." },
};

const sectionHelp: Record<PageSection, { label: string; text: string }> = {
  pages: { label: "Pages", text: "Page decisions and the URL evidence behind them. Crawled URLs is the crawl inventory merged into this workspace; link and issue evidence have their own sections." },
  links: { label: "Links", text: "Link inventory from the latest crawl, with table, internal tree, and bubble-map views." },
  issues: { label: "Issues", text: "Deterministic crawl issue register. A partial or mismatched run cannot prove absence." },
};

function pageTabFromInitial(value?: string): PageTab {
  return value === "crawl" || value === "pages" || value === "query_conflicts" ? value : "actions";
}

const defaultSort: Record<PageDataset, string> = {
  actions: "urgency",
  pages: "impressions",
  query_conflicts: "total_impressions",
};

const skeletonColumns: Record<PageDataset, SkeletonColumn[]> = {
  actions: [{ id: "page", label: "Page", width: "44%" }, { id: "stage", label: "Stage", width: "18%" }, { id: "source", label: "Source", width: "18%" }, { id: "status", label: "Status", width: "24%" }],
  pages: [{ id: "url", label: "URL", width: "48%" }, { id: "type", label: "Type", width: "18%" }, { id: "clicks", label: "Clicks", width: "18%" }, { id: "position", label: "Position", width: "24%" }],
  query_conflicts: [{ id: "query", label: "Query", width: "44%" }, { id: "owners", label: "Owners", width: "18%" }, { id: "impressions", label: "Impressions", width: "22%" }, { id: "share", label: "Primary share", width: "24%" }],
};

const stageMeta = {
  now: { label: "First Priority: NOW", description: "Needs action" },
  review: { label: "Second Priority: REVIEW", description: "Validate outcomes" },
  watch: { label: "Third Priority: WATCH", description: "Keep stable" },
} as const;

const NOT_OBSERVED_HELP = "Not observed means this evidence source did not provide a value. It does not prove that the page is missing or not indexed.";
const sourceHelp: Record<string, string> = {
  portfolio: "Combines the latest GSC pages, technical audit inventory, sitemap, and live content URLs into one local page view. It is not a live crawl.",
  gsc: "Read-only Google Search Console evidence, including page/query performance and indexing samples.",
  technical: "The latest deterministic crawl and SEO issue inventory. Partial means the audit did not complete cleanly.",
  sitemap: "Page URLs collected from the site's sitemap (or a local sitemap file). Absence from the sitemap does not prove a page is missing or not indexed.",
  ga4: "Read-only Google Analytics 4 landing-page sessions, engaged sessions, and key events split by acquisition channel.",
  business: "Merged business signals: GA4 organic/engaged sessions and key events plus all-channel Shopify product revenue/orders, keyed by URL.",
  statistics_history: "Private date-by-page history used for uncertainty, trend, engagement, and GSC-to-GA4 consistency checks.",
};
const columnHelp: Record<string, { label: string; text: string }> = {
  status: { label: "Status", text: "Open means the issue or action is identified and still needs a decision, fix, or verification. It is not the page's HTTP status." },
  url: { label: "URL", text: "The affected page address. Not observed means the available evidence did not provide a URL; it does not prove the page is missing or not indexed." },
  opportunity_impressions: { label: "Position 4–20", text: "Observed GSC query-page impressions whose aggregate average position is 4–20. This is an opportunity signal, not a click forecast." },
  commercial_quadrant: { label: "Value × opportunity", text: "Combines all-channel Shopify product value with observed search opportunity. It is prioritization context, not SEO revenue attribution." },
  recoverable_clicks: { label: "CTR opportunity", text: "Estimated clicks below the site's leave-page-out CTR benchmark after Benjamini–Hochberg false-discovery control. It is an internal diagnostic, not a forecast." },
  evidence_strength: { label: "Evidence", text: "Strength of the daily comparison based on complete window coverage and observed click/impression volume." },
  cross_source_status: { label: "GSC ↔ GA4", text: "Robust shift check for the GA4 organic-sessions-to-GSC-clicks relationship. A warning can indicate tracking or consent changes, not an SEO result." },
  primary_owner_share: { label: "Primary share", text: "The leading URL's share of observed impressions for this exact query." },
};

function stringify(value: unknown, max = 120): string {
  if (value === null || value === undefined || value === "") return "Not observed";
  if (typeof value === "object") {
    if (Array.isArray(value)) return value.map((item) => stringify(item, max)).join(", ") || "None";
    const record = value as Record<string, unknown>;
    return stringify(record.status ?? record.value ?? JSON.stringify(record), max);
  }
  const result = String(value);
  return result.length > max ? `${result.slice(0, max - 1)}…` : result;
}

function cellValue(row: PageViewRow, column: PageViewColumn) {
  const value = row[column.id];
  if (value === null || value === undefined || value === "") return <span className={styles.notObserved} title={NOT_OBSERVED_HELP}>Not observed</span>;
  if (column.id === "urgency") return <StatusPill value={value} context="urgency" />;
  if (column.id === "status" || column.id === "decision") return <StatusPill value={value} context="status" />;
  if (column.id === "source_status") return <StatusPill value={value} context="evidence" />;
  if (column.id === "ctr" && typeof value === "number") return `${(value * 100).toFixed(2)}%`;
  if (column.id === "primary_owner_share" && typeof value === "number") return `${(value * 100).toFixed(1)}%`;
  if (column.id === "position" && typeof value === "number") return value.toFixed(1);
  if (column.id === "query") return <a href={appHref("keywords", { q: String(value) }, "pool")} onClick={(event) => event.stopPropagation()}>{String(value)}</a>;
  if (["commercial_quadrant", "click_driver", "cross_source_status"].includes(column.id)) return String(value).replaceAll("_", " ");
  return stringify(value);
}

function DetailList({ items }: { items: Array<[string, unknown]> }) {
  return <dl className={styles.detailList}>{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{stringify(value, 280)}</dd></div>)}</dl>;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function asRecords(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.map(asRecord).filter((item): item is Record<string, unknown> => Boolean(item)) : [];
}

function metricValue(metric: string, value: unknown): string {
  if (typeof value !== "number") return "Not observed";
  if (metric === "ctr") return `${(value * 100).toFixed(2)}%`;
  return value.toLocaleString(undefined, { maximumFractionDigits: metric === "position" ? 1 : 2 });
}

function metricDelta(metric: string, value: unknown): string {
  const delta = asRecord(value);
  const absolute = delta?.absolute;
  if (typeof absolute !== "number") return "Not comparable";
  const sign = absolute > 0 ? "+" : "";
  const absoluteLabel = metric === "ctr" ? `${sign}${(absolute * 100).toFixed(2)} pp` : `${sign}${metricValue(metric, absolute)}`;
  return typeof delta?.relative === "number" ? `${absoluteLabel} (${delta.relative > 0 ? "+" : ""}${(delta.relative * 100).toFixed(1)}%)` : absoluteLabel;
}

function SearchPerformance({ page }: { page: PageViewRow }) {
  const metrics = asRecord(page.metrics);
  const previous = asRecord(metrics?.previous);
  const current = asRecord(metrics?.current);
  const delta = asRecord(metrics?.delta);
  const currency = String(page.business_currency || "currency not reported");
  const rows = [["clicks", "Clicks"], ["impressions", "Impressions"], ["ctr", "CTR"], ["position", "Position"], ["organic_sessions", "Organic sessions"], ["engaged_sessions", "Engaged sessions"], ["key_events", "GA4 key events"], ["conversions", "Conversions"], ["revenue", `Product revenue (${currency})`], ["orders", "Product orders (all channel)"]].filter(([metric]) => previous?.[metric] !== undefined || current?.[metric] !== undefined);
  return <table className={styles.evidenceTable} aria-label="Search and business performance comparison"><thead><tr><th>Metric</th><th>Previous</th><th>Current</th><th>Change</th></tr></thead><tbody>{rows.map(([metric, label]) => <tr key={metric}><th>{label}</th><td>{metricValue(metric, previous?.[metric])}</td><td>{metricValue(metric, current?.[metric])}</td><td>{metricDelta(metric, delta?.[metric])}</td></tr>)}</tbody></table>;
}

function StatisticalEvidence({ page }: { page: PageViewRow }) {
  const statistics = asRecord(page.statistics);
  const decomposition = asRecord(statistics?.click_change_decomposition);
  const queryPortfolio = asRecord(statistics?.query_portfolio);
  const currentQueries = asRecord(queryPortfolio?.current);
  const ranking = asRecord(statistics?.ranking_opportunity);
  const rankShares = asRecord(ranking?.current_impression_share);
  const commercial = asRecord(statistics?.commercial_value);
  const confidence = asRecord(statistics?.search_change_confidence);
  const clickChange = asRecord(confidence?.click_change);
  const trend = asRecord(statistics?.search_trend);
  const ctrBenchmark = asRecord(statistics?.ctr_benchmark);
  const engagement = asRecord(statistics?.organic_engagement);
  const currentEngagement = asRecord(engagement?.current);
  const currentEngagementRate = asRecord(currentEngagement?.engagement_rate);
  const crossSource = asRecord(statistics?.cross_source_consistency);
  const technicalEffects = asRecords(statistics?.technical_issue_effects);
  const drivers = asRecords(decomposition?.top_drivers);
  if (!statistics || (!decomposition && !queryPortfolio && !ranking && !commercial)) return <p className={styles.sectionEmpty}>No statistical projection is available for this page.</p>;
  return <div className={styles.queryEvidence}>
    <DetailList items={[
      ["Observed click change", decomposition?.observed_click_change],
      ["Exposure effect", decomposition?.exposure_effect],
      ["CTR effect", decomposition?.ctr_effect],
      ["Observed queries", currentQueries?.observed_query_count],
      ["Effective queries", currentQueries?.effective_queries],
      ["New / stable / lost", queryPortfolio ? `${stringify(queryPortfolio.new_queries)} / ${stringify(queryPortfolio.stable_queries)} / ${stringify(queryPortfolio.lost_queries)}` : null],
      ["Position 4–20 impressions", ranking?.positions_4_20_impressions],
      ["Top 3 impression share", typeof rankShares?.top_3 === "number" ? `${(rankShares.top_3 * 100).toFixed(1)}%` : null],
      ["Commercial quadrant", commercial?.quadrant ? String(commercial.quadrant).replaceAll("_", " ") : null],
      ["Product revenue share", typeof commercial?.revenue_share === "number" ? `${(commercial.revenue_share * 100).toFixed(1)}%` : null],
      ["Evidence strength", confidence?.evidence_grade],
      ["Click change 95% interval", Array.isArray(clickChange?.ci95) ? clickChange.ci95.join(" → ") : null],
      ["Probability of increase", typeof clickChange?.probability_increase === "number" ? `${(clickChange.probability_increase * 100).toFixed(1)}%` : null],
      ["8-week click trend", trend?.direction],
      ["Latest robust anomaly", trend?.latest_anomaly === true ? "Yes" : trend?.status === "ok" ? "No" : null],
      ["CTR benchmark", ctrBenchmark?.classification],
      ["CTR opportunity clicks", ctrBenchmark?.recoverable_clicks],
      ["CTR benchmark q-value", ctrBenchmark?.q_value],
      ["Organic engagement rate", typeof currentEngagementRate?.estimate === "number" ? `${(currentEngagementRate.estimate * 100).toFixed(1)}%` : null],
      ["GSC ↔ GA4 consistency", crossSource?.status],
      ["Verified technical effects", technicalEffects.length ? technicalEffects.map((effect) => `${stringify(effect.rule_id)}: ${stringify(effect.classification)}`).join(" · ") : null],
    ]} />
    {drivers.length ? <table className={styles.evidenceTable} aria-label="Observed click change drivers"><thead><tr><th>Query</th><th>Click change</th><th>Exposure</th><th>CTR</th></tr></thead><tbody>{drivers.slice(0, 5).map((driver) => <tr key={`${String(driver.query)}:${String(driver.url)}`}><th>{stringify(driver.query, 70)}</th><td>{metricValue("clicks", driver.click_change)}</td><td>{metricValue("clicks", driver.exposure_effect)}</td><td>{metricValue("clicks", driver.ctr_effect)}</td></tr>)}</tbody></table> : null}
    <p className={styles.sectionEmpty}>Query statistics cover observed GSC query-page rows only. Product value is all-channel context, not SEO attribution.</p>
  </div>;
}

function urlLabel(value: unknown): string {
  try {
    const url = new URL(String(value));
    return `${url.hostname}${url.pathname}`;
  } catch {
    return stringify(value);
  }
}

function QueryOwnership({ page, row }: { page: PageViewRow; row: PageViewRow }) {
  const queries = asRecords(page.top_queries);
  const conflicts = asRecords(page.multiple_page_queries);
  const directOwners = asRecords(row.owners);
  return <div className={styles.queryEvidence}>
    {queries.length ? <table className={styles.evidenceTable} aria-label="Top query performance"><thead><tr><th>Query</th><th>Clicks</th><th>Impressions</th><th>Position</th></tr></thead><tbody>{queries.map((query) => <tr key={String(query.query)}><th><a href={appHref("keywords", { q: String(query.query) }, "pool")}>{stringify(query.query, 80)}</a></th><td>{metricValue("clicks", query.clicks)}</td><td>{metricValue("impressions", query.impressions)}</td><td>{metricValue("position", query.position)}</td></tr>)}</tbody></table> : <p className={styles.sectionEmpty}>No query data observed for this page.</p>}
    {conflicts.map((conflict) => { const ownership = asRecord(conflict.ownership); return <article className={styles.conflict} key={String(conflict.query)}><strong><a href={appHref("keywords", { q: String(conflict.query) }, "pool")}>{stringify(conflict.query, 100)}</a></strong><span>{stringify(conflict.owner_count)} pages · {metricValue("impressions", conflict.total_impressions)} impressions{typeof ownership?.primary_owner_share === "number" ? ` · primary ${(ownership.primary_owner_share * 100).toFixed(1)}% · HHI ${metricValue("hhi", ownership.hhi)}` : ""}</span><ul>{asRecords(conflict.owners).map((owner) => <li key={String(owner.url)}><a href={String(owner.url)} target="_blank" rel="noreferrer">{urlLabel(owner.url)}</a><b>{metricValue("impressions", owner.impressions)}</b></li>)}</ul></article>; })}
    {!conflicts.length && directOwners.length ? <article className={styles.conflict}><strong>{stringify(row.query, 100)}</strong><span>{directOwners.length} competing pages · {metricValue("impressions", row.total_impressions)} impressions{typeof row.primary_owner_share === "number" ? ` · primary ${(row.primary_owner_share * 100).toFixed(1)}%` : ""}</span><ul>{directOwners.map((owner) => <li key={String(owner.url)}><a href={String(owner.url)} target="_blank" rel="noreferrer">{urlLabel(owner.url)}</a><b>{metricValue("impressions", owner.impressions)}</b></li>)}</ul></article> : null}
    {!conflicts.length && !directOwners.length ? <p className={styles.sectionEmpty}>No multi-page query conflict observed.</p> : null}
  </div>;
}

function TechnicalEvidence({ page }: { page: PageViewRow }) {
  const technical = asRecord(page.technical);
  const indexability = asRecord(technical?.indexability);
  const sources = asRecord(page.sources);
  const issueCount = technical?.issue_count;
  return <>
    {sources ? <div className={styles.sourceChips}>{Object.entries(sources).map(([name, observed]) => <span key={name} data-observed={Boolean(observed)}>{name.replaceAll("_", " ")}: {observed ? "observed" : "not observed"}</span>)}</div> : null}
    <DetailList items={[
      ["Page type", page.page_type],
      ["HTTP status", technical?.status_code],
      ["Indexability", indexability?.status ?? (indexability?.indexable === true ? "indexable" : indexability?.indexable === false ? "not indexable" : null)],
      ["Canonical", technical?.canonical],
      ["H1", technical?.h1],
      ["Open issues", typeof issueCount === "number" ? `${issueCount} open issue${issueCount === 1 ? "" : "s"}` : null],
      ["Crawl depth", technical?.crawl_depth],
      ["Internal links", typeof technical?.inlink_count === "number" || typeof technical?.outlink_count === "number" ? `${stringify(technical?.inlink_count)} in / ${stringify(technical?.outlink_count)} out` : null],
      ["Response time", typeof technical?.response_time_ms === "number" ? `${technical.response_time_ms} ms` : null],
      ["Crawl status", technical?.crawl_status || technical?.error],
    ]} />
  </>;
}

function InternalLinkCandidates({ evidence }: { evidence: PageDetailResponse["internal_link_candidates"] }) {
  const rows = evidence?.rows || [];
  if (!rows.length) return <p className={styles.sectionEmpty}>{evidence?.reason || "No evidence-backed internal link candidates."}</p>;
  return <div className={styles.queryEvidence}>
    <table className={styles.evidenceTable} aria-label="Internal link candidates"><thead><tr><th>Source</th><th>Target</th><th>Anchor candidates</th></tr></thead><tbody>{rows.map((candidate) => <tr key={`${candidate.source_url}:${candidate.target_url}`}><td><a href={candidate.source_url} target="_blank" rel="noreferrer">{urlLabel(candidate.source_url)}</a></td><td><a href={candidate.target_url} target="_blank" rel="noreferrer">{urlLabel(candidate.target_url)}</a></td><td>{candidate.anchor_candidates.join(" · ") || "Not observed"}</td></tr>)}</tbody></table>
    <p className={styles.sectionEmpty}>{evidence?.reason}</p>
  </div>;
}

function DetailDrawer({ projectId, detail, onClose, onUpdated }: { projectId: string; detail: PageDetailResponse; onClose: () => void; onUpdated: () => void }) {
  const row = detail.row;
  const page = detail.page || row;
  const source = String(row.source || "");
  const sourceId = String(row.source_id || "");
  const sourceRecord = detail.source_record || {};
  const internalLinkRows = detail.internal_link_candidates?.rows || [];
  const today = new Date().toISOString().slice(0, 10);
  const decision = String(row.status || page.decision || "");
  const suggestedMetrics = decision === "improve_snippet" ? ["ctr", "clicks"] : decision === "expand_and_link" || internalLinkRows.length ? ["clicks", "position"] : ["clicks", "impressions"];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [changeType, setChangeType] = useState<SeoChangeCreate["change_type"]>(source === "technical" ? "technical" : decision === "improve_snippet" ? "metadata" : decision === "expand_and_link" || internalLinkRows.length ? "internal_links" : "content");
  const [hypothesis, setHypothesis] = useState("");
  const [metrics, setMetrics] = useState<string[]>(suggestedMetrics);
  const [changedAt, setChangedAt] = useState(today);
  const [reviewDays, setReviewDays] = useState(28);
  const [note, setNote] = useState("");
  const [changeNote, setChangeNote] = useState("");
  const [owner, setOwner] = useState(String(sourceRecord.owner || row.owner || ""));
  const [technicalStatus, setTechnicalStatus] = useState(String(sourceRecord.status || row.status || "open"));
  const [contentStatus, setContentStatus] = useState(String(sourceRecord.status || row.status || "planned"));
  const [outcome, setOutcome] = useState<Record<string, unknown> | null>(null);
  const contentItem = asRecord(page.content_item) || (source === "content" ? sourceRecord : null);
  const historyItems: Array<[string, unknown]> = [
    ["Task source", row.source],
    ["Due date", row.due_date],
    ...(contentItem ? [["Content status", contentItem.status], ["Target keyword", contentItem.target_keyword], ["Scheduled at", contentItem.scheduled_at], ["Content id", contentItem.id]] as Array<[string, unknown]> : []),
    ...(source === "change" ? [["Change type", sourceRecord.change_type], ["Hypothesis", sourceRecord.hypothesis], ["Changed at", sourceRecord.changed_at], ["Review date", sourceRecord.review_date], ["Review status", sourceRecord.status]] as Array<[string, unknown]> : []),
    ...(source === "technical" ? [["Issue rule", sourceRecord.rule_id], ["Severity", sourceRecord.severity], ["Owner", sourceRecord.owner], ["Issue status", sourceRecord.status], ["Decision note", sourceRecord.decision_note]] as Array<[string, unknown]> : []),
  ];
  const mutate = async (task: () => Promise<unknown>, success: string, close = true) => {
    setBusy(true); setError(null); setMessage(null);
    try {
      await task();
      setMessage(success);
      onUpdated();
      if (close) onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  const toggleMetric = (metric: string) => {
    setMetrics((current) => current.includes(metric) ? current.filter((item) => item !== metric) : [...current, metric]);
  };

  const record = () => {
    if (!page.url || !hypothesis.trim() || metrics.length === 0) { setError("URL, hypothesis and at least one metric are required."); return; }
    void mutate(
      () => createSeoChange(projectId, { urls: [String(page.url)], change_type: changeType, hypothesis: hypothesis.trim(), metrics, changed_at: changedAt, review_after_days: reviewDays, status: "shipped", note: changeNote.trim() }),
      "SEO change recorded.",
    );
  };

  const evaluate = async () => {
    setBusy(true); setError(null); setMessage(null);
    try {
      const result = await evaluateSeoChange(projectId, sourceId);
      setOutcome(result.report);
      setMessage("Outcome evidence generated. Review it before marking complete.");
      onUpdated();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  const canRecord = Boolean(page.url) && source !== "change" && !row.read_only;
  return (
      <Drawer label="Page workspace details" closeLabel="Close page details" eyebrow={stringify(row.source || detail.dataset)} title={stringify(row.title || row.query || page.title || "Page details")} url={page.url ? String(page.url) : undefined} onClose={onClose}>
        <section><h3>Why this needs attention</h3><DetailList items={[["Stage", row.group], ["Urgency", row.urgency], ["Decision / status", row.status || page.decision], ["Reason", row.reason || page.recommendation]]} /></section>
        <section><h3>Search performance</h3><SearchPerformance page={page} /></section>
        <section><h3>Statistical guidance</h3><StatisticalEvidence page={page} /></section>
        <section><h3>Query ownership</h3><QueryOwnership page={page} row={row} /></section>
        <section><h3>Technical evidence</h3><TechnicalEvidence page={page} /></section>
        <section><h3>Internal link candidates</h3><InternalLinkCandidates evidence={detail.internal_link_candidates} /></section>
        <section><h3>Content and change history</h3><DetailList items={historyItems} /></section>
        <section className={styles.actionsSection}>
          <h3>Available actions</h3>
          {source === "technical" && !row.read_only ? <div className={styles.actionForm}><label><span>Status</span><select value={technicalStatus} onChange={(event) => setTechnicalStatus(event.target.value)}>{["open", "planned", "fixed", "accepted"].map((value) => <option value={value} key={value}>{value}</option>)}</select></label><label><span>Owner</span><input value={owner} onChange={(event) => setOwner(event.target.value)} placeholder="seo" /></label><label className={styles.wideField}><span>Decision note</span><textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder={technicalStatus === "accepted" ? "Required reason for accepting this risk" : "What changed?"} /></label><button type="button" disabled={busy} onClick={() => void mutate(() => updateTechnicalIssueStatus(projectId, sourceId, technicalStatus, owner, note), "Technical issue updated.")}>Update issue</button></div> : null}
          {source === "technical" && row.read_only ? <p className={styles.muted}>Grouped action is read-only. Open the source workspace to update individual issues.</p> : null}
          {source === "content" ? <div className={styles.actionForm}><label><span>Content status</span><select value={contentStatus} onChange={(event) => setContentStatus(event.target.value)}>{contentStatuses.map((value) => <option value={value} key={value}>{value.replaceAll("_", " ")}</option>)}</select></label><label className={styles.wideField}><span>Operator note</span><textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Why is the status changing?" /></label><button type="button" disabled={busy} onClick={() => void mutate(() => updateContentStatus(projectId, sourceId, contentStatus, note), "Content status updated.")}>Update content</button></div> : null}
          {source === "change" ? <div className={styles.actionForm}><button type="button" disabled={busy} onClick={() => void evaluate()}>Evaluate current evidence</button>{outcome ? <DetailList items={[["Classification", outcome.classification], ["Comparability", outcome.comparability], ["Metrics", outcome.metrics], ["Statistical evidence", outcome.statistical_evidence], ["Interpretation", outcome.interpretation]]} /> : null}<label className={styles.wideField}><span>Review note</span><textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="What did the evidence show?" /></label><button type="button" disabled={busy || !outcome || !note.trim()} onClick={() => void mutate(() => updateSeoChangeStatus(projectId, sourceId, "reviewed", note), "SEO change marked reviewed.")}>Mark reviewed</button></div> : null}
          {canRecord ? <div className={styles.changeForm}><h4>Record SEO change</h4><p>Creates a local review record. It does not modify the site.</p><label><span>URL</span><input value={String(page.url)} readOnly /></label><label><span>Change type</span><select value={changeType} onChange={(event) => setChangeType(event.target.value as SeoChangeCreate["change_type"])}>{changeTypes.map((value) => <option value={value} key={value}>{value.replaceAll("_", " ")}</option>)}</select></label><label className={styles.wideField}><span>Hypothesis</span><textarea value={hypothesis} onChange={(event) => setHypothesis(event.target.value)} placeholder="What result do you expect, and why?" /></label><fieldset className={styles.metricChoices}><legend>Expected metrics</legend>{["clicks", "impressions", "ctr", "position"].map((value) => <label key={value}><input type="checkbox" checked={metrics.includes(value)} onChange={() => toggleMetric(value)} />{value}</label>)}</fieldset><label><span>Changed at</span><input type="date" value={changedAt} onChange={(event) => setChangedAt(event.target.value)} /></label><label><span>Review after</span><input type="number" min={1} max={3650} value={reviewDays} onChange={(event) => setReviewDays(Number(event.target.value))} /></label><label className={styles.wideField}><span>Note</span><input value={changeNote} onChange={(event) => setChangeNote(event.target.value)} placeholder="Optional implementation note" /></label><button type="button" disabled={busy} onClick={record}>Record change</button></div> : null}
          {error ? <p className={styles.actionError} role="alert">{error}</p> : null}
          {message ? <p className={styles.actionSuccess} role="status">{message}</p> : null}
          <p className={styles.muted}>Publishing, redirects, re-crawls and other site-changing operations remain in their source workspace.</p>
          {row.target_view && row.target_view !== "#/pages" ? <a className={styles.sourceLink} href={String(row.target_view)}>Open source workspace</a> : null}
        </section>
      </Drawer>
  );
}

export function PagesWorkbenchPage({ projectId, refreshKey, refreshing, syncingSitemap = false, initialGroup = "now", initialSource = "", initialQuery = "", section = "pages", initialTab = "actions", initialCrawlKey = null, initialCrawlRuleId = null, initialCrawlTemplate = null, jobs = [], onRunFullCrawl, onContinueCrawl, onRecrawl, onRefresh, onSyncSitemap, onUpdated }: Props) {
  const activeSection = section;
  const sectionView: TechAuditDataset | null = activeSection === "links" ? "links" : activeSection === "issues" ? "issues" : null;
  const [tab, setTab] = useState<PageTab>(() => pageTabFromInitial(initialTab));
  const crawlActive = sectionView !== null || tab === "crawl";
  const dataset: PageDataset = tab === "crawl" ? "actions" : tab;
  const previousSection = useRef<PageSection>(activeSection);
  const { data: crawlData, error: crawlError, refresh: refreshCrawl } = useTechAudit(projectId, refreshKey);
  const [group, setGroup] = useState(initialGroup);
  // Once the user picks a stage, or after one automatic hop, that choice sticks.
  const [landed, setLanded] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  const [source, setSource] = useState(initialSource);
  const [pageType, setPageType] = useState("");
  const [decision, setDecision] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState(defaultSort[dataset]);
  const [direction, setDirection] = useState<"asc" | "desc">(dataset === "actions" ? "asc" : "desc");
  const [pageSize, setPageSize] = useState(50);
  const [offset, setOffset] = useState(0);
  const [detail, setDetail] = useState<PageDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [refreshPending, setRefreshPending] = useState(false);
  const [sitemapPending, setSitemapPending] = useState(false);
  const debouncedQuery = useDebouncedValue(query);

  useEffect(() => {
    setGroup(initialGroup);
    setLanded(false);
    setSource(initialSource);
    setQuery(initialQuery);
    setOffset(0);
    setDetail(null);
  }, [projectId, initialGroup, initialSource, initialQuery]);

  useEffect(() => {
    setTab(pageTabFromInitial(initialTab));
  }, [initialTab]);

  // A sidebar section switch returns Pages to its own tabs and drops the previous surface's filters.
  useEffect(() => {
    if (previousSection.current === activeSection) return;
    previousSection.current = activeSection;
    setTab(pageTabFromInitial(initialTab));
    setOffset(0);
    setDetail(null);
    setSource("");
    setPageType("");
    setDecision("");
    setStatus("");
    setQuery("");
  }, [activeSection]);

  // An in-page tab switch lands on that tab's default ordering.
  useEffect(() => {
    setOffset(0);
    setDetail(null);
    if (tab === "crawl") return;
    setSort(defaultSort[tab]);
    setDirection(tab === "actions" ? "asc" : "desc");
  }, [tab]);

  const params = useMemo<PageViewParams>(() => ({
    dataset,
    group: dataset === "actions" ? group : "",
    q: debouncedQuery,
    source,
    page_type: dataset === "pages" ? pageType : "",
    decision: dataset === "pages" ? decision : "",
    status,
    sort,
    direction,
    limit: pageSize,
    offset,
  }), [dataset, group, debouncedQuery, source, pageType, decision, status, sort, direction, pageSize, offset]);

  const { data, error, loading, setError } = useViewData(projectId, params, refreshKey, fetchPageView);
  // Stage counts belong to the action table as a whole, so they are read from an unfiltered fetch, not from the current stage's rows.
  const [stageCounts, setStageCounts] = useState<Record<string, number> | null>(null);
  const loadStageCounts = useCallback(() => {
    fetchPageView(projectId, { dataset: "actions", limit: 1 })
      .then((result) => setStageCounts(result.summary?.groups || {}))
      .catch(() => setStageCounts(null));
  }, [projectId]);
  useEffect(() => { loadStageCounts(); }, [loadStageCounts, refreshKey]);
  useEffect(() => {
    // Now is the landing stage; if it has no actions, show the first stage that does instead of a blank table.
    if (crawlActive || dataset !== "actions" || group !== "now" || landed) return;
    const counts = stageCounts || data?.summary?.groups;
    if (!counts) return;
    setLanded(true);
    if ((counts.now || 0) > 0) return;
    const next = (["review", "watch"] as const).find((stage) => (counts[stage] || 0) > 0);
    if (next) setGroup(next);
  }, [stageCounts, data, dataset, group, landed, crawlActive]);
  const { toggle: toggleColumn, visible: visibleIds } = useStoredColumns(`pages-columns:${projectId}:${dataset}`, data?.columns);
  const columns = data?.columns.filter((column) => visibleIds.includes(column.id)) || [];
  const tableColumns = columns.length ? columns : skeletonColumns[dataset];

  const openRow = (row: PageViewRow) => {
    setDetailLoading(true);
    fetchPageDetail(projectId, dataset, row.row_key)
      .then(setDetail)
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setDetailLoading(false));
  };
  const chooseGroup = (next: string) => { setGroup(next); setLanded(true); };
  const clearFilters = () => {
    setQuery(""); setSource(""); setPageType(""); setDecision(""); setStatus(""); setOffset(0);
  };
  const summaries = data?.summary.groups || {};
  const runRefresh = async () => {
    setRefreshPending(true);
    setError(null);
    try {
      await onRefresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setRefreshPending(false);
    }
  };
  const runSitemapSync = async () => {
    if (!onSyncSitemap) return;
    setSitemapPending(true);
    setError(null);
    try {
      await onSyncSitemap();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSitemapPending(false);
    }
  };
  const refreshBusy = refreshing || refreshPending;
  const sitemapBusy = syncingSitemap || sitemapPending;
  const sourceEntries = Object.entries(data?.sources || {});
  const noSnapshot = data?.sources.portfolio?.status === "not_collected";
  const sourcesNeedingRefresh = sourceEntries.filter(([, item]) => item.needs_refresh).length;
  const collectedSources = sourceEntries.filter(([, item]) => item.status !== "not_collected").length;
  const evidenceLabel = !sourceEntries.length ? "none" : sourcesNeedingRefresh ? `${sourcesNeedingRefresh} need refresh` : `${collectedSources}/${sourceEntries.length} observed`;
  const activeFilters = [source, pageType, decision, status].filter(Boolean).length;
  const sortOptions: Array<[string, string]> = dataset === "actions"
    ? [["urgency", "Urgency"], ["title", "Action"], ["source", "Source"], ["status", "Status"], ["due_date", "Due date"]]
    : dataset === "pages"
      ? [["impressions", "Impressions"], ["clicks", "Clicks"], ["position", "Position"], ["opportunity_impressions", "Position 4–20"], ["recoverable_clicks", "CTR opportunity"], ["evidence_strength", "Evidence"], ["trend", "8-week trend"], ["cross_source_status", "GSC ↔ GA4"], ["commercial_quadrant", "Value × opportunity"], ["click_driver", "Click driver"], ["url", "URL"], ["decision", "Decision"], ["technical_issues", "Issues"]]
      : [["total_impressions", "Impressions"], ["primary_owner_share", "Primary share"], ["ownership_hhi", "Owner HHI"], ["owner_count", "Owners"], ["query", "Query"]];
  const sortableColumns = new Set(sortOptions.map(([id]) => id));
  const sortBy = (key: string) => {
    if (sort === key) setDirection((value) => value === "asc" ? "desc" : "asc");
    else { setSort(key); setDirection(["title", "source", "status", "url", "decision", "query"].includes(key) ? "asc" : "desc"); }
    setOffset(0);
  };
  const filterChips: FilterChip[] = [
    source ? { key: "source", label: "Source", value: source.replaceAll("_", " "), onRemove: () => { setSource(""); setOffset(0); } } : null,
    pageType ? { key: "type", label: "Type", value: pageType, onRemove: () => { setPageType(""); setOffset(0); } } : null,
    decision ? { key: "decision", label: "Decision", value: decision.replaceAll("_", " "), onRemove: () => { setDecision(""); setOffset(0); } } : null,
    status ? { key: "status", label: "Status", value: status, onRemove: () => { setStatus(""); setOffset(0); } } : null,
  ].filter((item): item is FilterChip => Boolean(item));
  const runFullCrawl = onRunFullCrawl ?? (async () => {});
  const recrawlCrawlUrls = onRecrawl ?? (async () => {});
  const crawlRunning = jobs.some((job) => (job.status === "queued" || job.status === "running") && ["tech-audit", "tech-audit-continue", "tech-audit-recrawl", "tech-audit:scheduled"].includes(job.action)) || crawlData?.run?.status === "running";
  const continuationAvailable = Boolean(crawlData?.summary.continuation_available && onContinueCrawl);
  const deleteCrawlRun = async (runId: string): Promise<boolean> => {
    if (!confirmAction(`Delete audit run ${runId}? Its snapshot and URL evidence will be removed.`)) return false;
    await deleteTechAuditRun(projectId, runId);
    await refreshCrawl();
    return true;
  };
  const pageTabItems: WorkbenchTab<PageTab>[] = pageTabs.map((item) => ({
    ...item,
    count: item.id === "pages" ? data?.summary.pages : item.id === "query_conflicts" ? data?.summary.query_conflicts : undefined,
  }));
  const crawlControls = (
    <div className={chrome.right}>
      <GhostIconButton label="Refresh crawl evidence" onClick={() => void refreshCrawl()}><RefreshCw aria-hidden="true" size={15} /></GhostIconButton>
      {continuationAvailable ? <GhostIconButton label={`Continue crawl (${crawlData?.summary.queued_remaining ?? 0})`} badge={crawlData?.summary.queued_remaining || undefined} disabled={crawlRunning} onClick={() => void onContinueCrawl?.()}><ListChecks aria-hidden="true" size={15} /></GhostIconButton> : null}
      <GhostIconButton label="Run full crawl" disabled={crawlRunning} onClick={() => void runFullCrawl()}><Play aria-hidden="true" size={15} /></GhostIconButton>
    </div>
  );

  return (
    <section className={styles.page} aria-labelledby="pages-heading">
      <h1 id="pages-heading" className="srOnly">Pages</h1>
      {crawlActive ? null : <ProgressiveLoadingStatus loading={loading && !error} complete={Boolean(data && !loading)} label="page records" total={data?.pagination.total} />}

      <WorkbenchFrame
        busy={crawlActive ? false : loading}
        chips={!crawlActive && filterChips.length ? <FilterChips chips={filterChips} onClear={clearFilters} /> : null}
        above={crawlActive ? (crawlError ? <p className={styles.error} role="alert">{crawlError}</p> : null) : error ? <p className={styles.error} role="alert">{error}</p> : null}
        bar={sectionView ? <>
          <div className={chrome.left}>
            <span className={chrome.barTitle}>{sectionHelp[activeSection].label}</span>
            <HelpTooltip label={sectionHelp[activeSection].label}>{sectionHelp[activeSection].text}</HelpTooltip>
          </div>
          {crawlControls}
        </> : <>
          <div className={chrome.left}>
            <WorkbenchTabs label="Page workspace tabs" value={tab} items={pageTabItems} onChange={setTab} />
            <HelpTooltip label={tabHelp[tab].label}>{tabHelp[tab].text}</HelpTooltip>
          </div>
          {tab === "crawl" ? crawlControls : <div className={chrome.right}>
            <ExpandingSearch label="Search page workspace" value={query} onChange={(value) => { setQuery(value); setOffset(0); }} placeholder={dataset === "query_conflicts" ? "Query or owner URL" : "Page, reason or owner"} />
            <ColumnPicker columns={data?.columns} visible={visibleIds} onToggle={toggleColumn} />
            <GhostPopover label="Toggle filters" align="end" badge={activeFilters || undefined} trigger={<Filter aria-hidden="true" size={15} />} panelClassName={chrome.filtersPanel}>
              <div className={chrome.fields}>
                {dataset === "actions" ? <label className={chrome.field}><span>Stage</span><select value={group} onChange={(event) => { chooseGroup(event.target.value); setOffset(0); }}><option value="">All</option><option value="now">Now</option><option value="review">Review</option><option value="watch">Watch</option><option value="done">Done</option></select></label> : null}
                {dataset !== "query_conflicts" ? <label className={chrome.field}><span>Source</span><select value={source} onChange={(event) => { setSource(event.target.value); setOffset(0); }}><option value="">All</option>{(dataset === "actions" ? ["portfolio", "content", "technical", "change"] : ["gsc_current", "gsc_previous", "technical", "content", "sitemap"]).map((value) => <option value={value} key={value}>{value.replaceAll("_", " ")}</option>)}</select></label> : null}
                {dataset === "pages" ? <><label className={chrome.field}><span>Type</span><select value={pageType} onChange={(event) => { setPageType(event.target.value); setOffset(0); }}><option value="">All</option>{["home", "product", "collection", "article", "page", "other"].map((value) => <option value={value} key={value}>{value}</option>)}</select></label><label className={chrome.field}><span>Decision</span><select value={decision} onChange={(event) => { setDecision(event.target.value); setOffset(0); }}><option value="">All</option>{["refresh", "consolidate_review", "improve_snippet", "expand_and_link", "defend", "monitor", "wait_for_data"].map((value) => <option value={value} key={value}>{value.replaceAll("_", " ")}</option>)}</select></label></> : null}
                {dataset !== "query_conflicts" ? <label className={chrome.field}><span>Status</span><input value={status} onChange={(event) => { setStatus(event.target.value); setOffset(0); }} placeholder="Any status" /></label> : null}
              </div>
              <div className={chrome.popoverActions}><span>{activeFilters ? `${activeFilters} applied` : "No filters"}</span>{query || source || pageType || decision || status ? <button type="button" className={chrome.textAction} onClick={clearFilters}>Clear all</button> : null}</div>
            </GhostPopover>
            <GhostPopover label="Page evidence sources" align="end" badge={sourcesNeedingRefresh || undefined} trigger={<Database aria-hidden="true" size={15} />} panelClassName={chrome.evidencePanel}>
              <div className={chrome.evidenceList}>
                {sourceEntries.length ? sourceEntries.map(([name, item]) => <div key={name} title={item.refresh_reasons?.join(". ")}><span className={chrome.sourceName}>{name}<HelpTooltip label={`${name} evidence`}>{sourceHelp[name] || "Evidence freshness for this Pages source."}</HelpTooltip></span><StatusPill value={item.needs_refresh ? "needs refresh" : item.status} context="evidence" /></div>) : <div><span>No source evidence observed yet.</span></div>}
              </div>
              <p className={chrome.popoverNote}>{evidenceLabel === "none" ? "No evidence sources observed." : evidenceLabel}. Refresh analysis rebuilds this view from local evidence only; no crawl or GSC collection. Sync sitemap reads the site sitemap and refreshes the page list.</p>
            </GhostPopover>
            {onSyncSitemap ? <GhostIconButton label="Sync sitemap into Pages" disabled={refreshBusy || sitemapBusy} onClick={() => void runSitemapSync()}><Globe aria-hidden="true" size={15} className={sitemapBusy ? styles.spinning : undefined} /></GhostIconButton> : null}
            <GhostIconButton label="Refresh analysis" disabled={refreshBusy || sitemapBusy} onClick={() => void runRefresh()}><RefreshCw aria-hidden="true" size={15} className={refreshBusy ? styles.spinning : undefined} /></GhostIconButton>
          </div>}
        </>}
        footer={crawlActive ? null : <>
          <div className={chrome.footerLeft} role="group" aria-label="Page stage summary">
            {dataset === "actions" ? <div className={chrome.scope} aria-label="Action stages">
              {(["now", "review", "watch"] as const).map((stage) => <button key={stage} type="button" className={chrome.scopeButton} data-active={group === stage ? "true" : undefined} aria-pressed={group === stage} title={stageMeta[stage].label} onClick={() => { chooseGroup(stage); setSort("urgency"); setDirection("asc"); setOffset(0); }}>{stage.charAt(0).toUpperCase() + stage.slice(1)}<b>{data ? summaries[stage] || 0 : "—"}</b></button>)}
            </div> : <span className={chrome.metric}>{dataset === "pages" ? "All pages" : "Query conflicts"}</span>}
            <span className={chrome.metricSeparator}>·</span>
            <span className={chrome.metric}>{data ? pageLabel(offset, pageSize, data.pagination.total) : "—"}</span>
            {sourcesNeedingRefresh ? <><span className={chrome.metricSeparator}>·</span><span className={chrome.metric}>{sourcesNeedingRefresh} sources need refresh</span></> : null}
          </div>
          <Pagination compact showLabel={false} offset={offset} limit={pageSize} total={data?.pagination.total || 0} loading={loading} onOffsetChange={setOffset} onLimitChange={(value) => { setPageSize(value); setOffset(0); }} />
        </>}
      >
        {crawlActive ? (
          <TechnicalAuditViewer
            embedded
            hideTabs
            id="pages-crawl-viewer"
            initialDataset={sectionView ?? "pages"}
            initialKey={initialCrawlKey}
            initialRuleId={initialCrawlRuleId}
            initialTemplate={initialCrawlTemplate}
            projectId={projectId}
            crawlRunning={crawlRunning}
            refreshKey={refreshKey}
            history={crawlData?.history || []}
            totalHint={crawlData?.summary.pages}
            onDeleteRun={deleteCrawlRun}
            onRecrawl={recrawlCrawlUrls}
          />
        ) : (
        <div className={styles.tableScroll} aria-busy={loading}>
          <table><thead><tr>{tableColumns.map((column) => {
            const help = columnHelp[column.id];
            const canSort = sortableColumns.has(column.id);
            const active = sort === column.id;
            return <th className={help ? styles.tooltipHeader : undefined} key={column.id} aria-sort={canSort ? active ? (direction === "asc" ? "ascending" : "descending") : "none" : undefined}>
              <span className={styles.columnHeading}>
                {canSort ? <button type="button" className={chrome.sortButton} onClick={() => sortBy(column.id)}>{column.label || column.id}{active ? direction === "asc" ? <ArrowUp aria-hidden="true" size={11} /> : <ArrowDown aria-hidden="true" size={11} /> : null}</button> : column.label || column.id}
                {help ? <HelpTooltip label={help.label}>{help.text}</HelpTooltip> : null}
              </span>
            </th>;
          })}</tr></thead><tbody>{loading && !data ? <ProgressiveSkeletonRows columns={tableColumns} /> : data?.rows.map((row) => <tr key={row.row_key} tabIndex={0} onClick={() => openRow(row)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openRow(row); } }}>{columns.map((column) => <td className={column.id === "url" ? styles.urlColumn : undefined} key={column.id} title={stringify(row[column.id], 400)}>{cellValue(row, column)}</td>)}</tr>)}</tbody></table>
          {!loading && !data?.rows.length ? <div className={styles.empty}><Search size={22} /><strong>{noSnapshot ? "No Pages snapshot yet." : "No work matches this view."}</strong><span>{noSnapshot ? "Refresh analysis merges local GSC, content and audit evidence. Sync sitemap reads the live sitemap and seeds the page list." : dataset === "actions" ? "Choose another stage or refresh the analysis." : "Broaden the filters or refresh the source evidence."}</span></div> : null}
        </div>
        )}
      </WorkbenchFrame>
      {detailLoading ? <div className={styles.detailLoading} role="status">Loading details…</div> : null}
      {detail ? <DetailDrawer projectId={projectId} detail={detail} onClose={() => setDetail(null)} onUpdated={onUpdated} /> : null}
    </section>
  );
}
