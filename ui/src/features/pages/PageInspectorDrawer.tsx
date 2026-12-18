import { useEffect, useState, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";

import {
  createSeoChange,
  evaluateSeoChange,
  fetchPageDetail,
  fetchTechAuditDetail,
  updateContentStatus,
  updateSeoChangeStatus,
  updateTechnicalIssueStatus,
} from "../../api/client";
import type {
  PageDataset,
  PageDetailResponse,
  PageViewRow,
  SeoChangeCreate,
  TechAuditDataset,
  TechAuditDetailResponse,
  TechAuditViewRow,
} from "../../api/types";
import { Drawer } from "../../components/Drawer";
import { StatusPill } from "../../components/StatusPill";
import { SearchField } from "../../components/WorkbenchControls";
import { WorkbenchTabs, type WorkbenchTab } from "../../components/WorkbenchChrome";
import { appHref } from "../../routes";
import styles from "./PagesWorkbenchPage.module.css";

export type InspectorTab = "overview" | "technical" | "queries" | "history";

export type InspectorTarget = {
  url?: string;
  title?: string;
  pageDataset?: PageDataset;
  pageRowKey?: string;
  crawlDataset?: TechAuditDataset;
  crawlRowKey?: string;
  runId?: string;
  initialTab: InspectorTab;
};

const contentStatuses = [
  "planned", "ready_to_write", "drafting", "review", "revision_requested",
  "approved", "scheduled", "submitted_for_indexing", "indexed", "indexing_issue",
];
const changeTypes: SeoChangeCreate["change_type"][] = [
  "content", "internal_links", "metadata", "performance", "redirect", "schema", "technical", "other",
];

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

function stringifyDash(value: unknown, max = 120): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") {
    if (Array.isArray(value)) return value.map((item) => stringifyDash(item, max)).join(", ") || "—";
    const record = value as Record<string, unknown>;
    return stringifyDash(record.status ?? record.value ?? JSON.stringify(record), max);
  }
  const result = String(value);
  return result.length > max ? `${result.slice(0, max - 1)}…` : result;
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

function urlLabel(value: unknown): string {
  try {
    const url = new URL(String(value));
    return `${url.hostname}${url.pathname}`;
  } catch {
    return stringify(value);
  }
}

function detailLabel(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

function DetailList({ items, dash = false }: { items: Array<[string, unknown]>; dash?: boolean }) {
  return (
    <dl className={styles.detailList}>
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{dash ? <DetailValue value={value} /> : stringify(value, 280)}</dd>
        </div>
      ))}
    </dl>
  );
}

function DetailValue({ value, depth = 0 }: { value: unknown; depth?: number }): ReactNode {
  if (value === null || value === undefined || value === "") return <span className={styles.valueEmpty}>—</span>;
  if (depth >= 3) return <span>{stringifyDash(value, 240)}</span>;
  if (Array.isArray(value)) {
    return value.length ? (
      <div className={styles.valueList}>
        {value.map((item, index) => (
          <div className={styles.valueListItem} key={`${index}-${stringifyDash(item, 40)}`}>
            <DetailValue value={item} depth={depth + 1} />
          </div>
        ))}
      </div>
    ) : <span className={styles.valueEmpty}>—</span>;
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    return entries.length ? (
      <div className={styles.valueObject}>
        {entries.map(([key, nestedValue]) => (
          <div className={styles.valueObjectRow} key={key}>
            <span className={styles.valueObjectKey}>{detailLabel(key)}</span>
            <span className={styles.valueObjectValue}><DetailValue value={nestedValue} depth={depth + 1} /></span>
          </div>
        ))}
      </div>
    ) : <span className={styles.valueEmpty}>—</span>;
  }
  return <span>{stringifyDash(value, 240)}</span>;
}

function charBadge(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null;
  const len = value.trim().length;
  return <span className={styles.charCount}>{len} chars</span>;
}

const headingLevels = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;
type HeadingLevel = typeof headingLevels[number];

function headingValues(row: TechAuditViewRow | PageViewRow, level: HeadingLevel): string[] {
  const value = row[level];
  if (Array.isArray(value)) return value.map((item) => stringifyDash(item, 240)).filter((item) => item !== "—");
  const text = stringifyDash(value, 240);
  return text === "—" ? [] : [text];
}

function headingLevelClass(level: HeadingLevel) {
  return styles[`headingLevel${level.slice(1)}` as keyof typeof styles];
}

function HeadingOutline({ row }: { row: TechAuditViewRow | PageViewRow }) {
  const [search, setSearch] = useState("");
  const headings = headingLevels.flatMap((level) => headingValues(row, level).map((text) => ({ level, text })));
  const visibleHeadings = headings.filter(({ text }) => text.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <section className={styles.headingSection}>
      <div className={styles.headingHeader}>
        <div><h3>Heading outline</h3><span>Page headings grouped by level</span></div>
        <strong>{headings.length} total</strong>
      </div>
      <div className={styles.headingCounts} aria-label="Heading counts">
        {headingLevels.map((level) => (
          <span className={headingLevelClass(level)} key={level}>
            <b>{level.toUpperCase()}</b>
            <strong>{headingValues(row, level).length}</strong>
          </span>
        ))}
      </div>
      <SearchField className={styles.headingSearch} label="Search heading text" placeholder="Search heading text..." value={search} onChange={setSearch} />
      {visibleHeadings.length ? (
        <div className={styles.headingTree} aria-label="Heading outline tree">
          {visibleHeadings.map(({ level, text }, index) => (
            <div className={`${styles.headingNode} ${headingLevelClass(level)}`} key={`${level}-${index}-${text}`}>
              <span className={styles.headingBranch} aria-hidden="true" />
              <b>{level.toUpperCase()}</b>
              <span>{text}</span>
            </div>
          ))}
        </div>
      ) : <p className={styles.emptyHeading}>{search ? "No matching headings." : "No headings collected for this URL."}</p>}
    </section>
  );
}

const severityRank: Record<string, number> = { low: 1, medium: 2, high: 3, critical: 4 };

function issueGroups(issues: Array<Record<string, unknown>>) {
  const groups = new Map<string, { label: string; severity: string; issues: Array<Record<string, unknown>> }>();
  for (const issue of issues) {
    const label = stringifyDash(issue.rule_id || issue.code || issue.title || "Unknown issue");
    const key = label.toLowerCase();
    const severity = String(issue.severity || "").toLowerCase();
    const group = groups.get(key) || { label, severity, issues: [] };
    group.issues.push(issue);
    if ((severityRank[severity] || 0) > (severityRank[group.severity] || 0)) group.severity = severity;
    groups.set(key, group);
  }
  return [...groups.values()];
}

function IssueGroups({ issues }: { issues: Array<Record<string, unknown>> }) {
  const groups = issueGroups(issues);
  return (
    <div className={styles.issueGroups}>
      <p className={styles.issueGroupsSummary}>{issues.length} occurrences across {groups.length} rules</p>
      {groups.map((group) => {
        const guidance = [...new Set(group.issues.map((issue) => String(issue.remediation_guidance || "").trim()).filter(Boolean))];
        return (
          <details className={styles.issueGroup} key={group.label}>
            <summary className={styles.issueGroupSummary}>
              <span className={styles.issueGroupTitle}>
                <strong>{group.label}</strong>
                <span>{group.issues.length} {group.issues.length === 1 ? "occurrence" : "occurrences"}</span>
              </span>
              <StatusPill value={group.severity} context="urgency" />
            </summary>
            {guidance.length ? <p className={styles.issueGroupGuidance}>{guidance.join(" · ")}</p> : null}
            <div className={styles.issueGroupBody}>
              {group.issues.map((issue, index) => (
                <div className={styles.issueOccurrence} key={String(issue.fingerprint || `${group.label}-${index}`)}>
                  <span className={styles.issueOccurrenceTitle}>{stringifyDash(issue.url || issue.source_url || issue.target_url, 240)} · occurrence {index + 1}</span>
                  <div className={styles.evidenceBlock}><DetailValue value={issue.evidence || {}} /></div>
                </div>
              ))}
            </div>
          </details>
        );
      })}
    </div>
  );
}

function SearchPerformance({ page }: { page: PageViewRow }) {
  const metrics = asRecord(page.metrics);
  const previous = asRecord(metrics?.previous);
  const current = asRecord(metrics?.current);
  const delta = asRecord(metrics?.delta);
  const currency = String(page.business_currency || "currency not reported");
  const rows = [
    ["clicks", "Clicks"],
    ["impressions", "Impressions"],
    ["ctr", "CTR"],
    ["position", "Position"],
    ["organic_sessions", "Organic sessions"],
    ["engaged_sessions", "Engaged sessions"],
    ["key_events", "GA4 key events"],
    ["conversions", "Conversions"],
    ["revenue", `Product revenue (${currency})`],
    ["orders", "Product orders (all channel)"],
  ].filter(([metric]) => previous?.[metric] !== undefined || current?.[metric] !== undefined);
  if (!rows.length) return <p className={styles.sectionEmpty}>No search or business comparison metrics observed for this page.</p>;
  return (
    <table className={styles.evidenceTable} aria-label="Search and business performance comparison">
      <thead><tr><th>Metric</th><th>Previous</th><th>Current</th><th>Change</th></tr></thead>
      <tbody>
        {rows.map(([metric, label]) => (
          <tr key={metric}>
            <th>{label}</th>
            <td>{metricValue(metric, previous?.[metric])}</td>
            <td>{metricValue(metric, current?.[metric])}</td>
            <td>{metricDelta(metric, delta?.[metric])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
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
  if (!statistics || (!decomposition && !queryPortfolio && !ranking && !commercial)) {
    return <p className={styles.sectionEmpty}>No statistical projection is available for this page.</p>;
  }
  return (
    <div className={styles.queryEvidence}>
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
      {drivers.length ? (
        <table className={styles.evidenceTable} aria-label="Observed click change drivers">
          <thead><tr><th>Query</th><th>Click change</th><th>Exposure</th><th>CTR</th></tr></thead>
          <tbody>
            {drivers.slice(0, 5).map((driver) => (
              <tr key={`${String(driver.query)}:${String(driver.url)}`}>
                <th>{stringify(driver.query, 70)}</th>
                <td>{metricValue("clicks", driver.click_change)}</td>
                <td>{metricValue("clicks", driver.exposure_effect)}</td>
                <td>{metricValue("clicks", driver.ctr_effect)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <p className={styles.sectionEmpty}>Query statistics cover observed GSC query-page rows only. Product value is all-channel context, not SEO attribution.</p>
    </div>
  );
}

function QueryOwnership({ page, row }: { page: PageViewRow; row: PageViewRow }) {
  const queries = asRecords(page.top_queries);
  const conflicts = asRecords(page.multiple_page_queries);
  const directOwners = asRecords(row.owners);
  return (
    <div className={styles.queryEvidence}>
      {queries.length ? (
        <table className={styles.evidenceTable} aria-label="Top query performance">
          <thead><tr><th>Query</th><th>Clicks</th><th>Impressions</th><th>Position</th></tr></thead>
          <tbody>
            {queries.map((query) => (
              <tr key={String(query.query)}>
                <th><a href={appHref("keywords", { q: String(query.query) }, "pool")}>{stringify(query.query, 80)}</a></th>
                <td>{metricValue("clicks", query.clicks)}</td>
                <td>{metricValue("impressions", query.impressions)}</td>
                <td>{metricValue("position", query.position)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className={styles.sectionEmpty}>No query data observed for this page.</p>}
      {conflicts.map((conflict) => {
        const ownership = asRecord(conflict.ownership);
        return (
          <article className={styles.conflict} key={String(conflict.query)}>
            <strong><a href={appHref("keywords", { q: String(conflict.query) }, "pool")}>{stringify(conflict.query, 100)}</a></strong>
            <span>{stringify(conflict.owner_count)} pages · {metricValue("impressions", conflict.total_impressions)} impressions{typeof ownership?.primary_owner_share === "number" ? ` · primary ${(ownership.primary_owner_share * 100).toFixed(1)}% · HHI ${metricValue("hhi", ownership.hhi)}` : ""}</span>
            <ul>{asRecords(conflict.owners).map((owner) => <li key={String(owner.url)}><a href={String(owner.url)} target="_blank" rel="noreferrer">{urlLabel(owner.url)}</a><b>{metricValue("impressions", owner.impressions)}</b></li>)}</ul>
          </article>
        );
      })}
      {!conflicts.length && directOwners.length ? (
        <article className={styles.conflict}>
          <strong>{stringify(row.query, 100)}</strong>
          <span>{directOwners.length} competing pages · {metricValue("impressions", row.total_impressions)} impressions{typeof row.primary_owner_share === "number" ? ` · primary ${(row.primary_owner_share * 100).toFixed(1)}%` : ""}</span>
          <ul>{directOwners.map((owner) => <li key={String(owner.url)}><a href={String(owner.url)} target="_blank" rel="noreferrer">{urlLabel(owner.url)}</a><b>{metricValue("impressions", owner.impressions)}</b></li>)}</ul>
        </article>
      ) : null}
      {!conflicts.length && !directOwners.length ? <p className={styles.sectionEmpty}>No multi-page query conflict observed.</p> : null}
    </div>
  );
}

function InternalLinkCandidates({ evidence }: { evidence: PageDetailResponse["internal_link_candidates"] }) {
  const rows = evidence?.rows || [];
  if (!rows.length) return <p className={styles.sectionEmpty}>{evidence?.reason || "No evidence-backed internal link candidates."}</p>;
  return (
    <div className={styles.queryEvidence}>
      <table className={styles.evidenceTable} aria-label="Internal link candidates">
        <thead><tr><th>Source</th><th>Target</th><th>Anchor candidates</th></tr></thead>
        <tbody>
          {rows.map((candidate) => (
            <tr key={`${candidate.source_url}:${candidate.target_url}`}>
              <td><a href={candidate.source_url} target="_blank" rel="noreferrer">{urlLabel(candidate.source_url)}</a></td>
              <td><a href={candidate.target_url} target="_blank" rel="noreferrer">{urlLabel(candidate.target_url)}</a></td>
              <td>{candidate.anchor_candidates.join(" · ") || "Not observed"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={styles.sectionEmpty}>{evidence?.reason}</p>
    </div>
  );
}

export function PageInspectorDrawer({
  projectId,
  target,
  isHistoricalRun,
  crawlRunning,
  onRecrawl,
  onClose,
  onUpdated,
}: {
  projectId: string;
  target: InspectorTarget;
  isHistoricalRun: boolean;
  crawlRunning?: boolean;
  onRecrawl?: (urls: string[]) => Promise<void>;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [activeTab, setActiveTab] = useState<InspectorTab>(target.initialTab);
  const [pageDetail, setPageDetail] = useState<PageDetailResponse | null>(null);
  const [crawlDetail, setCrawlDetail] = useState<TechAuditDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Action & form states.
  const [changeType, setChangeType] = useState<SeoChangeCreate["change_type"]>("content");
  const [hypothesis, setHypothesis] = useState("");
  const [metrics, setMetrics] = useState<string[]>(["clicks", "impressions"]);
  const [changedAt, setChangedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [reviewDays, setReviewDays] = useState(28);
  const [note, setNote] = useState("");
  const [changeNote, setChangeNote] = useState("");
  const [owner, setOwner] = useState("");
  const [technicalStatus, setTechnicalStatus] = useState("open");
  const [contentStatus, setContentStatus] = useState("planned");
  const [outcome, setOutcome] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    setActiveTab(target.initialTab);
    setError(null);
    setMessage(null);
    setOutcome(null);
    setNote("");
    setHypothesis("");
    setChangeNote("");
  }, [target]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setPageDetail(null);
    setCrawlDetail(null);

    const pagePromise = target.pageDataset && target.pageRowKey
      ? fetchPageDetail(projectId, target.pageDataset, target.pageRowKey)
      : target.url
        ? fetchPageDetail(projectId, "pages", target.url)
        : Promise.resolve(null);

    const crawlPromise = target.crawlDataset && target.crawlRowKey
      ? fetchTechAuditDetail(projectId, target.crawlDataset, target.crawlRowKey, target.runId || "")
      : target.url
        ? fetchTechAuditDetail(projectId, "pages", target.url, target.runId || "")
        : Promise.resolve(null);

    Promise.allSettled([pagePromise, crawlPromise]).then(([pageResult, crawlResult]) => {
      if (cancelled) return;
      const pDetail = pageResult.status === "fulfilled" ? pageResult.value : null;
      const cDetail = crawlResult.status === "fulfilled" ? crawlResult.value : null;
      setPageDetail(pDetail);
      setCrawlDetail(cDetail);

      if (pDetail) {
        const row = pDetail.row;
        const page = pDetail.page || row;
        const src = String(row.source || "");
        const dec = String(row.status || page.decision || "");
        const links = pDetail.internal_link_candidates?.rows || [];
        setChangeType(
          src === "technical"
            ? "technical"
            : dec === "improve_snippet"
              ? "metadata"
              : dec === "expand_and_link" || links.length
                ? "internal_links"
                : "content",
        );
        setMetrics(
          dec === "improve_snippet"
            ? ["ctr", "clicks"]
            : dec === "expand_and_link" || links.length
              ? ["clicks", "position"]
              : ["clicks", "impressions"],
        );
        const rec = pDetail.source_record || {};
        if (src === "technical") {
          setOwner(String(rec.owner || row.owner || ""));
          setTechnicalStatus(String(rec.status || row.status || "open"));
        } else if (src === "content") {
          setContentStatus(String(rec.status || row.status || "planned"));
        }
      }
      if (cDetail && (!pDetail || pDetail.row.source !== "technical")) {
        const crow = cDetail.row;
        if (crow.workflow_status) setTechnicalStatus(String(crow.workflow_status));
        if (crow.owner !== undefined && crow.owner !== null) setOwner(String(crow.owner || ""));
      }
      if (!pDetail && !cDetail) {
        const reason = pageResult.status === "rejected"
          ? pageResult.reason
          : crawlResult.status === "rejected"
            ? crawlResult.reason
            : null;
        if (reason instanceof Error) setError(reason.message);
      }
      setLoading(false);
    });

    return () => { cancelled = true; };
  }, [projectId, target]);

  const emptyPageRow: PageViewRow = { row_key: "" };
  const emptyCrawlRow: TechAuditViewRow = { row_key: "" };
  const row: PageViewRow = pageDetail?.row ?? emptyPageRow;
  const page: PageViewRow = pageDetail?.page ?? row;
  const crawlRow: TechAuditViewRow = crawlDetail?.row ?? emptyCrawlRow;
  const resolvedUrl = String(page.url || crawlRow.url || target.url || "");
  const source = String(row.source || "");
  const sourceId = String(row.source_id || "");
  const sourceRecord = pageDetail?.source_record || {};
  const decision = String(row.status || page.decision || "");
  const fingerprint = source === "technical" && sourceId
    ? sourceId
    : typeof crawlRow.fingerprint === "string"
      ? crawlRow.fingerprint
      : "";
  const canTriageIssue = !isHistoricalRun && !row.read_only && Boolean(fingerprint) && (source === "technical" || crawlDetail?.dataset === "issues");

  const metricsObj = asRecord(page.metrics);
  const currentMetrics = asRecord(metricsObj?.current);
  const deltaMetrics = asRecord(metricsObj?.delta);
  const technicalObj = asRecord(page.technical);
  const statusCode = crawlRow.status_code ?? technicalObj?.status_code;
  const indexabilityObj = asRecord(crawlRow.indexability) || asRecord(technicalObj?.indexability);
  const indexabilityLabel = stringifyDash(indexabilityObj?.status ?? crawlRow.indexability);
  const inlinksVal = crawlRow.inlink_count ?? technicalObj?.inlink_count;
  const depthVal = crawlRow.crawl_depth ?? technicalObj?.crawl_depth;
  const issueCount = crawlDetail?.issues.length ?? (typeof technicalObj?.issue_count === "number" ? technicalObj.issue_count : undefined);
  const queryCount = asRecords(page.top_queries).length;
  const conflictCount = asRecords(page.multiple_page_queries).length;
  const candidateCount = pageDetail?.internal_link_candidates?.rows.length || 0;

  const headingRow: TechAuditViewRow | PageViewRow = Object.keys(crawlRow).length ? crawlRow : (technicalObj as PageViewRow) || {};
  const sourcesMap = asRecord(page.sources);
  const contentItem = asRecord(page.content_item) || (source === "content" ? sourceRecord : null);
  const historyItems: Array<[string, unknown]> = [
    ["Task source", row.source],
    ["Due date", row.due_date],
    ...(contentItem ? [["Content status", contentItem.status], ["Target keyword", contentItem.target_keyword], ["Scheduled at", contentItem.scheduled_at], ["Content id", contentItem.id]] as Array<[string, unknown]> : []),
    ...(source === "change" ? [["Change type", sourceRecord.change_type], ["Hypothesis", sourceRecord.hypothesis], ["Changed at", sourceRecord.changed_at], ["Review date", sourceRecord.review_date], ["Review status", sourceRecord.status]] as Array<[string, unknown]> : []),
    ...(source === "technical" ? [["Issue rule", sourceRecord.rule_id], ["Severity", sourceRecord.severity], ["Owner", sourceRecord.owner], ["Issue status", sourceRecord.status], ["Decision note", sourceRecord.decision_note]] as Array<[string, unknown]> : []),
  ];

  const mutate = async (task: () => Promise<unknown>, success: string, close = true) => {
    setBusy(true);
    setError(null);
    setMessage(null);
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

  const recordChange = () => {
    if (!resolvedUrl || !hypothesis.trim() || metrics.length === 0) {
      setError("URL, hypothesis and at least one metric are required.");
      return;
    }
    void mutate(
      () => createSeoChange(projectId, {
        urls: [resolvedUrl],
        change_type: changeType,
        hypothesis: hypothesis.trim(),
        metrics,
        changed_at: changedAt,
        review_after_days: reviewDays,
        status: "shipped",
        note: changeNote.trim(),
      }),
      "SEO change recorded.",
    );
  };

  const evaluateChange = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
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

  const drawerTabs: WorkbenchTab<InspectorTab>[] = [
    { id: "overview", label: "Overview" },
    { id: "technical", label: "Technical", count: issueCount },
    { id: "queries", label: "Queries & Links", count: queryCount + conflictCount + candidateCount || undefined },
    { id: "history", label: "History" },
  ];

  const eyebrow = pageDetail
    ? stringify(row.source || pageDetail.dataset)
    : crawlDetail?.dataset === "issues"
      ? "Crawl issue"
      : crawlDetail?.dataset === "links"
        ? "Link evidence"
        : "Page inspector";

  const title = stringifyDash(
    row.title || row.query || page.title || crawlRow.title || crawlRow.rule_id || target.title || resolvedUrl || "Page details",
  );

  const canRecord = Boolean(resolvedUrl) && source !== "change" && !row.read_only;
  const canRecrawlThis = Boolean(resolvedUrl && onRecrawl && crawlRow.url && crawlRow.internal_external !== "External");

  return (
    <Drawer
      size="lg"
      label="Page inspector"
      closeLabel="Close page inspector"
      eyebrow={eyebrow}
      title={title}
      url={resolvedUrl || undefined}
      onClose={onClose}
    >
      <div className={styles.inspectorTop}>
        <div className={styles.drawerPills}>
          {statusCode !== null && statusCode !== undefined ? <StatusPill value={statusCode} context="http" /> : null}
          {indexabilityLabel !== "—" ? <StatusPill value={indexabilityLabel} context="evidence" /> : null}
          {row.urgency || crawlRow.severity ? <StatusPill value={row.urgency || crawlRow.severity} context="urgency" /> : null}
          {decision || crawlRow.workflow_status ? <StatusPill value={decision || crawlRow.workflow_status} context="status" /> : null}
          {canRecrawlThis ? (
            <button
              type="button"
              className={styles.inspectorRecrawl}
              disabled={crawlRunning || busy}
              onClick={() => void mutate(() => onRecrawl!([resolvedUrl]), "Re-crawl queued.", false)}
            >
              <RotateCcw size={12} aria-hidden="true" />
              Re-crawl URL
            </button>
          ) : null}
        </div>
        <div className={styles.inspectorTabsWrap}>
          <WorkbenchTabs label="Page inspector sections" value={activeTab} items={drawerTabs} onChange={setActiveTab} />
        </div>
      </div>

      {loading ? <p className={styles.muted}>Loading full page evidence…</p> : null}
      {error ? <p className={styles.actionError} role="alert">{error}</p> : null}
      {message ? <p className={styles.actionSuccess} role="status">{message}</p> : null}

      {activeTab === "overview" ? (
        <>
          {pageDetail && (row.group || row.reason || page.recommendation) ? (
            <section>
              <h3>Why this needs attention</h3>
              <DetailList items={[
                ["Stage", row.group],
                ["Urgency", row.urgency],
                ["Decision / status", row.status || page.decision],
                ["Reason", row.reason || page.recommendation],
              ]} />
              {source === "technical" && !row.read_only && fingerprint ? (
                <div className={styles.actionForm} style={{ marginTop: 12 }}>
                  <label>
                    <span>Status</span>
                    <select value={technicalStatus} onChange={(event) => setTechnicalStatus(event.target.value)}>
                      {["open", "planned", "fixed", "accepted"].map((value) => <option value={value} key={value}>{value}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Owner</span>
                    <input value={owner} onChange={(event) => setOwner(event.target.value)} placeholder="seo" />
                  </label>
                  <label className={styles.wideField}>
                    <span>Decision note</span>
                    <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder={technicalStatus === "accepted" ? "Required reason for accepting this risk" : "What changed?"} />
                  </label>
                  <button type="button" disabled={busy} onClick={() => void mutate(() => updateTechnicalIssueStatus(projectId, fingerprint, technicalStatus, owner, note), "Technical issue updated.")}>Update issue</button>
                </div>
              ) : null}
              {source === "technical" && row.read_only ? (
                <p className={styles.muted} style={{ marginTop: 8 }}>Grouped action is read-only. Open the Issues section to update individual pages.</p>
              ) : null}
              {source === "content" ? (
                <div className={styles.actionForm} style={{ marginTop: 12 }}>
                  <label>
                    <span>Content status</span>
                    <select value={contentStatus} onChange={(event) => setContentStatus(event.target.value)}>
                      {contentStatuses.map((value) => <option value={value} key={value}>{value.replaceAll("_", " ")}</option>)}
                    </select>
                  </label>
                  <label className={styles.wideField}>
                    <span>Operator note</span>
                    <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Why is the status changing?" />
                  </label>
                  <button type="button" disabled={busy} onClick={() => void mutate(() => updateContentStatus(projectId, sourceId, contentStatus, note), "Content status updated.")}>Update content</button>
                </div>
              ) : null}
              {source === "change" ? (
                <div className={styles.actionForm} style={{ marginTop: 12 }}>
                  <button type="button" disabled={busy} onClick={() => void evaluateChange()}>Evaluate current evidence</button>
                  {outcome ? (
                    <DetailList items={[
                      ["Classification", outcome.classification],
                      ["Comparability", outcome.comparability],
                      ["Metrics", outcome.metrics],
                      ["Statistical evidence", outcome.statistical_evidence],
                      ["Interpretation", outcome.interpretation],
                    ]} />
                  ) : null}
                  <label className={styles.wideField}>
                    <span>Review note</span>
                    <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="What did the evidence show?" />
                  </label>
                  <button type="button" disabled={busy || !outcome || !note.trim()} onClick={() => void mutate(() => updateSeoChangeStatus(projectId, sourceId, "reviewed", note), "SEO change marked reviewed.")}>Mark reviewed</button>
                </div>
              ) : null}
              {row.target_view && row.target_view !== "#/pages" ? (
                <a className={styles.sourceLink} href={String(row.target_view)} onClick={onClose}>Open source workspace →</a>
              ) : null}
            </section>
          ) : null}

          <section>
            <h3>Page snapshot</h3>
            <dl className={styles.kpiStrip}>
              <div>
                <dt>Clicks</dt>
                <dd>{metricValue("clicks", currentMetrics?.clicks)}</dd>
                <small>{metricDelta("clicks", deltaMetrics?.clicks)}</small>
              </div>
              <div>
                <dt>Impressions</dt>
                <dd>{metricValue("impressions", currentMetrics?.impressions)}</dd>
                <small>{metricDelta("impressions", deltaMetrics?.impressions)}</small>
              </div>
              <div>
                <dt>Avg position</dt>
                <dd>{metricValue("position", currentMetrics?.position)}</dd>
                <small>{metricDelta("position", deltaMetrics?.position)}</small>
              </div>
              <div>
                <dt>Inlinks / depth</dt>
                <dd>{inlinksVal !== undefined && inlinksVal !== null ? `${String(inlinksVal)} in` : "—"}</dd>
                <small>{depthVal !== undefined && depthVal !== null ? `Depth ${String(depthVal)}` : "Crawl depth —"}</small>
              </div>
            </dl>
          </section>

          <section><h3>Search &amp; business performance</h3><SearchPerformance page={page} /></section>
          <section><h3>Statistical guidance</h3><StatisticalEvidence page={page} /></section>
        </>
      ) : null}

      {activeTab === "technical" ? (
        <>
          {canTriageIssue ? (
            <section className={styles.actionsSection}>
              <h3>Issue workflow</h3>
              <div className={styles.actionForm}>
                <label>
                  <span>Status</span>
                  <select value={technicalStatus} onChange={(event) => setTechnicalStatus(event.target.value)}>
                    {["open", "planned", "fixed", "accepted"].map((value) => <option value={value} key={value}>{value}</option>)}
                  </select>
                </label>
                <label>
                  <span>Owner</span>
                  <input value={owner} onChange={(event) => setOwner(event.target.value)} placeholder="seo" />
                </label>
                <label className={styles.wideField}>
                  <span>Decision note</span>
                  <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder={technicalStatus === "accepted" ? "Required reason for accepting this risk" : "What changed?"} />
                </label>
                <button type="button" disabled={busy || (technicalStatus === "accepted" && !note.trim())} onClick={() => void mutate(() => updateTechnicalIssueStatus(projectId, fingerprint, technicalStatus, owner, note), "Technical issue updated.")}>Update issue</button>
              </div>
            </section>
          ) : null}

          <section>
            <h3>HTTP and indexability</h3>
            <DetailList dash items={[
              ["Status code", statusCode],
              ["Final URL", crawlRow.final_url ?? technicalObj?.final_url],
              ["Page type", page.page_type],
              ["Host relation", crawlRow.host_relation],
              ["Content type", crawlRow.content_type],
              ["Response time", (crawlRow.response_time_ms ?? technicalObj?.response_time_ms) ? `${String(crawlRow.response_time_ms ?? technicalObj?.response_time_ms)} ms` : null],
              ["Response size", crawlRow.response_size ? `${Number(crawlRow.response_size).toLocaleString()} B` : null],
              ["Indexability", crawlRow.indexability ?? technicalObj?.indexability],
              ["Meta robots", crawlRow.meta_robots],
              ["X-Robots-Tag", crawlRow.x_robots_tag],
              ["Crawl status", crawlRow.crawl_status ?? technicalObj?.crawl_status ?? technicalObj?.error],
            ]} />
          </section>

          <section>
            <h3>Metadata and canonicals</h3>
            <dl className={styles.detailList}>
              <div><dt>Title</dt><dd>{stringifyDash(crawlRow.title ?? page.title, 280)} {charBadge(crawlRow.title ?? page.title)}</dd></div>
              <div><dt>Meta description</dt><dd>{stringifyDash(crawlRow.meta_description, 320)} {charBadge(crawlRow.meta_description)}</dd></div>
              <div><dt>Canonical</dt><dd><DetailValue value={crawlRow.canonical ?? technicalObj?.canonical} /></dd></div>
              <div><dt>Canonical decl.</dt><dd><DetailValue value={crawlRow.canonical_values} /></dd></div>
              <div><dt>Hreflang</dt><dd><DetailValue value={crawlRow.hreflang} /></dd></div>
              <div><dt>Redirect chain</dt><dd><DetailValue value={crawlRow.redirect_chain} /></dd></div>
              <div><dt>Redirect loop</dt><dd><DetailValue value={crawlRow.redirect_loop} /></dd></div>
            </dl>
          </section>

          <HeadingOutline row={headingRow} />

          <section>
            <h3>Rule hits</h3>
            {crawlDetail?.issues.length ? <IssueGroups issues={crawlDetail.issues} /> : <p className={styles.sectionEmpty}>{typeof issueCount === "number" ? `${issueCount} open issue${issueCount === 1 ? "" : "s"} reported.` : "No rule hits recorded for this row."}</p>}
          </section>
        </>
      ) : null}

      {activeTab === "queries" ? (
        <>
          <section><h3>Query ownership &amp; conflicts</h3><QueryOwnership page={page} row={row} /></section>
          <section><h3>Internal link candidates</h3><InternalLinkCandidates evidence={pageDetail?.internal_link_candidates} /></section>
          <section>
            <h3>Crawl link signals</h3>
            <DetailList dash items={[
              ["Crawl depth", depthVal],
              ["Inlinks", crawlRow.inlinks || inlinksVal],
              ["Outlinks", crawlRow.outlinks || crawlRow.outlink_count || technicalObj?.outlink_count],
              ["Anchor text", crawlRow.anchor_text || crawlRow.anchor_texts],
              ["Rel", crawlRow.rel],
            ]} />
          </section>
        </>
      ) : null}

      {activeTab === "history" ? (
        <>
          <section>
            <h3>Evidence sources</h3>
            {sourcesMap ? (
              <div className={styles.sourceChips}>
                {Object.entries(sourcesMap).map(([name, observed]) => (
                  <span key={name} data-observed={Boolean(observed)}>{name.replaceAll("_", " ")}: {observed ? "observed" : "not observed"}</span>
                ))}
              </div>
            ) : <p className={styles.sectionEmpty}>No merged portfolio source status observed.</p>}
          </section>
          <section><h3>Content &amp; change history</h3><DetailList items={historyItems} /></section>
          {crawlDetail ? (
            <section>
              <h3>Crawl diff &amp; manual re-crawl</h3>
              <DetailList dash items={[
                ["Latest manual re-crawl", crawlDetail.recrawl],
                ["Diff comparable", crawlDetail.diff.comparable],
                ["Issue / priority changes", crawlDetail.diff.changes],
              ]} />
            </section>
          ) : null}
          {canRecord ? (
            <section className={styles.actionsSection}>
              <div className={styles.changeForm}>
                <h4>Record SEO change</h4>
                <p>Creates a local review record. It does not modify the site.</p>
                <label><span>URL</span><input value={resolvedUrl} readOnly /></label>
                <label>
                  <span>Change type</span>
                  <select value={changeType} onChange={(event) => setChangeType(event.target.value as SeoChangeCreate["change_type"])}>
                    {changeTypes.map((value) => <option value={value} key={value}>{value.replaceAll("_", " ")}</option>)}
                  </select>
                </label>
                <label className={styles.wideField}>
                  <span>Hypothesis</span>
                  <textarea value={hypothesis} onChange={(event) => setHypothesis(event.target.value)} placeholder="What result do you expect, and why?" />
                </label>
                <fieldset className={styles.metricChoices}>
                  <legend>Expected metrics</legend>
                  {["clicks", "impressions", "ctr", "position"].map((value) => (
                    <label key={value}>
                      <input type="checkbox" checked={metrics.includes(value)} onChange={() => toggleMetric(value)} />
                      {value}
                    </label>
                  ))}
                </fieldset>
                <label><span>Changed at</span><input type="date" value={changedAt} onChange={(event) => setChangedAt(event.target.value)} /></label>
                <label><span>Review after</span><input type="number" min={1} max={3650} value={reviewDays} onChange={(event) => setReviewDays(Number(event.target.value))} /></label>
                <label className={styles.wideField}><span>Note</span><input value={changeNote} onChange={(event) => setChangeNote(event.target.value)} placeholder="Optional implementation note" /></label>
                <button type="button" disabled={busy} onClick={recordChange}>Record change</button>
              </div>
            </section>
          ) : null}
          <p className={styles.muted}>Publishing, redirects, and other site-changing operations remain in their source workspace.</p>
        </>
      ) : null}
    </Drawer>
  );
}
