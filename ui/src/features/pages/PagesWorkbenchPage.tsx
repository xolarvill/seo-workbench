import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Database,
  ExternalLink,
  Filter,
  Globe,
  History,
  Languages,
  ListChecks,
  ListTree,
  LocateFixed,
  Minus,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Table2,
  Trash2,
} from "lucide-react";

import {
  deleteTechAuditRun,
  fetchPageView,
  fetchTechAuditGraph,
  fetchTechAuditView,
  type PageViewParams,
  type TechAuditViewParams,
} from "../../api/client";
import type { PageSection } from "../../components/AppShell";
import { confirmAction } from "../../components/ActionButton";
import { HelpTooltip } from "../../components/HelpTooltip";
import { ProgressiveLoadingStatus, ProgressiveSkeletonRows, type SkeletonColumn } from "../../components/ProgressiveLoading";
import { StatusPill } from "../../components/StatusPill";
import { TableHover } from "../../components/TableHover";
import {
  ExpandingSearch,
  FilterChips,
  GhostIconButton,
  GhostPopover,
  WorkbenchFrame,
  WorkbenchTabs,
  chrome,
  type FilterChip,
  type WorkbenchTab,
} from "../../components/WorkbenchChrome";
import { ColumnPicker, Pagination, pageLabel, useStoredColumns } from "../../components/WorkbenchControls";
import type {
  Job,
  PageDataset,
  PageViewColumn,
  PageViewRow,
  TechAuditDataset,
  TechAuditGraphResponse,
  TechAuditGraphScope,
  TechAuditViewColumn,
  TechAuditViewRow,
} from "../../api/types";
import { useDebouncedValue, useTechAudit, useViewData } from "../../hooks/useWorkbenchData";
import { appHref } from "../../routes";
import { LinkBubbleMap, LinkGraphLegend, LinkTree, type MapZoomSignal, type TreeExpandSignal } from "../technical-audit/LinkGraphView";
import { PageInspectorDrawer, type InspectorTarget } from "./PageInspectorDrawer";
import styles from "./PagesWorkbenchPage.module.css";

const LOCALE_GROUP_KEY = "seo-workbench:pages-group-locales";

function readStoredLocaleGrouping() {
  try {
    return window.localStorage.getItem(LOCALE_GROUP_KEY) === "true";
  } catch {
    return false;
  }
}

export type InventoryLens = "seo" | "crawl" | "conflicts";

type Props = {
  projectId: string;
  refreshKey: number;
  refreshing: boolean;
  syncingSitemap?: boolean;
  initialGroup?: string;
  initialSource?: string;
  initialQuery?: string;
  section?: PageSection;
  inventoryLens?: InventoryLens;
  onInventoryLensChange?: (lens: InventoryLens) => void;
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

const lensHelp: Record<InventoryLens, { label: string; text: string }> = {
  seo: { label: "SEO pages", text: "Every observed page merged from GSC, GA4, sitemap, content, and crawl health. Not observed means a source did not provide a value." },
  crawl: { label: "Crawl URLs", text: "Raw crawl URL inventory with HTTP status, indexability, headings, links, and response metrics. Crawl coverage is bounded." },
  conflicts: { label: "Query conflicts", text: "Queries with multiple competing URLs. Review them for search-intent ownership; this is a review queue, not a penalty." },
};

const sectionHelp: Record<PageSection, { label: string; text: string }> = {
  actions: { label: "Actions", text: "Page decisions that need attention now, grouped by urgency stage and source. Click any row to inspect full SEO and crawl evidence." },
  inventory: { label: "Inventory", text: "Unified site URL directory across SEO performance, raw crawl diagnostics, and multi-page query conflicts." },
  links: { label: "Links", text: "Link inventory from the latest crawl, with table, internal tree, and bipartite/cluster map views." },
  issues: { label: "Issues", text: "Deterministic technical issues grouped by rule. Select a rule on the left to triage affected pages and update workflow status." },
};

const defaultPageSort: Record<PageDataset, { sort: string; direction: "asc" | "desc" }> = {
  actions: { sort: "urgency", direction: "asc" },
  pages: { sort: "impressions", direction: "desc" },
  query_conflicts: { sort: "total_impressions", direction: "desc" },
};

const defaultCrawlSort: Record<TechAuditDataset, { sort: string; direction: "asc" | "desc" }> = {
  pages: { sort: "url", direction: "asc" },
  links: { sort: "source_count", direction: "desc" },
  issues: { sort: "priority", direction: "desc" },
};

const pageSortableColumns: Record<PageDataset, Set<string>> = {
  actions: new Set(["urgency", "title", "source", "status", "due_date"]),
  pages: new Set([
    "impressions", "clicks", "position", "status_code", "opportunity_impressions", "recoverable_clicks",
    "evidence_strength", "trend", "cross_source_status", "commercial_quadrant", "click_driver",
    "crawl_depth", "inlink_count", "url", "decision", "technical_issues",
  ]),
  query_conflicts: new Set(["total_impressions", "primary_owner_share", "ownership_hhi", "owner_count", "query"]),
};

const crawlSortableColumns: Record<TechAuditDataset, Set<string>> = {
  pages: new Set(["url", "status_code", "priority", "response_time_ms", "crawl_depth", "inlink_count", "outlink_count", "title"]),
  links: new Set(["url", "status_code", "source_count", "host_relation"]),
  issues: new Set(["url", "rule_id", "severity", "priority", "click_delta", "title", "workflow_status", "owner"]),
};

const pageNumericColumns = new Set([
  "clicks", "impressions", "ctr", "position", "opportunity_impressions", "recoverable_clicks",
  "crawl_depth", "inlink_count", "technical_issues", "total_impressions", "owner_count", "primary_owner_share", "ownership_hhi",
]);

const crawlNumericColumns = new Set([
  "response_time_ms", "response_size", "crawl_depth", "inlink_count", "outlink_count",
  "priority", "source_count", "click_delta", "gsc_clicks", "gsc_impressions",
]);

const pageSkeletonColumns: Record<PageDataset, SkeletonColumn[]> = {
  actions: [{ id: "page", label: "Page", width: "44%" }, { id: "stage", label: "Stage", width: "18%" }, { id: "source", label: "Source", width: "18%" }, { id: "status", label: "Status", width: "24%" }],
  pages: [{ id: "url", label: "URL", width: "48%" }, { id: "type", label: "Type", width: "18%" }, { id: "clicks", label: "Clicks", width: "18%" }, { id: "position", label: "Position", width: "24%" }],
  query_conflicts: [{ id: "query", label: "Query", width: "44%" }, { id: "owners", label: "Owners", width: "18%" }, { id: "impressions", label: "Impressions", width: "22%" }, { id: "share", label: "Primary share", width: "24%" }],
};

const crawlSkeletonColumns: Record<TechAuditDataset, SkeletonColumn[]> = {
  pages: [{ id: "url", label: "URL", width: "44%" }, { id: "status_code", label: "Status", width: "14%" }, { id: "indexability", label: "Indexability", width: "18%" }, { id: "title", label: "Title", width: "24%" }],
  links: [{ id: "url", label: "Target URL", width: "46%" }, { id: "status_code", label: "Status", width: "14%" }, { id: "source_count", label: "Sources", width: "18%" }, { id: "host_relation", label: "Host", width: "22%" }],
  issues: [{ id: "priority", label: "Priority", width: "16%" }, { id: "severity", label: "Severity", width: "16%" }, { id: "url", label: "URL", width: "42%" }, { id: "rule_id", label: "Rule", width: "26%" }],
};

const stageMeta = {
  now: { label: "First Priority: NOW", description: "Needs action" },
  review: { label: "Second Priority: REVIEW", description: "Validate outcomes" },
  watch: { label: "Third Priority: WATCH", description: "Keep stable" },
  done: { label: "Done", description: "Completed or closed" },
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

const phaseLabels: Record<string, string> = {
  robots: "Preparing crawl",
  sitemap: "Loading sitemaps",
  crawl: "Crawling URLs",
  finalizing: "Saving snapshot",
  processing: "Normalizing issues",
  complete: "Crawl complete",
  failed: "Crawl failed",
};

type CrawlFilterState = {
  status: string;
  indexability: string;
  host_relation: string;
  rule_id: string;
  template: string;
  category: string;
  severity: string;
  priority_tier: string;
  workflow_status: string;
};

const emptyCrawlFilters: CrawlFilterState = {
  status: "",
  indexability: "",
  host_relation: "",
  rule_id: "",
  template: "",
  category: "",
  severity: "",
  priority_tier: "",
  workflow_status: "",
};

function defaultCrawlFilters(dataset: TechAuditDataset, ruleId = "", template = ""): CrawlFilterState {
  return {
    ...emptyCrawlFilters,
    host_relation: dataset === "links" ? "site_family" : "",
    rule_id: dataset === "issues" ? ruleId : "",
    template: dataset === "issues" ? template : "",
  };
}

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

function formatCompactMetric(value: unknown, digits = 0) {
  return typeof value === "number" ? value.toLocaleString(undefined, { maximumFractionDigits: digits }) : null;
}

function pageCellValue(row: PageViewRow, column: PageViewColumn, isGrouped = false) {
  const value = row[column.id];
  if (isGrouped && (column.id === "clicks" || column.id === "impressions" || column.id === "opportunity_impressions") && row.locale_totals) {
    const total = row.locale_totals[column.id];
    const ownText = value === null || value === undefined || value === "" ? "—" : stringify(value);
    const totalText = formatCompactMetric(total);
    if (totalText !== null) {
      return (
        <span className={styles.metricWithTotal}>
          <span>{ownText}</span>
          <span className={styles.combinedTotal} title={`Combined across EN + ${row.locale_totals.locale_count} localized page(s)`}>
            Σ {totalText}
          </span>
        </span>
      );
    }
  }
  if (value === null || value === undefined || value === "") {
    return <span className={styles.notObserved} title={NOT_OBSERVED_HELP}>Not observed</span>;
  }
  if (column.id === "urgency") return <StatusPill value={value} context="urgency" />;
  if (column.id === "status" || column.id === "decision") return <StatusPill value={value} context="status" />;
  if (column.id === "status_code") return <StatusPill value={value} context="http" />;
  if (column.id === "source_status" || column.id === "indexability") return <StatusPill value={value} context="evidence" />;
  if (column.id === "ctr" && typeof value === "number") return `${(value * 100).toFixed(2)}%`;
  if (column.id === "primary_owner_share" && typeof value === "number") return `${(value * 100).toFixed(1)}%`;
  if (column.id === "position" && typeof value === "number") return value.toFixed(1);
  if (column.id === "query") {
    return <a href={appHref("keywords", { q: String(value) }, "pool")} onClick={(event) => event.stopPropagation()}>{String(value)}</a>;
  }
  if (["commercial_quadrant", "click_driver", "cross_source_status"].includes(column.id)) {
    return String(value).replaceAll("_", " ");
  }
  return stringify(value);
}

function crawlCellValue(row: TechAuditViewRow, column: TechAuditViewColumn, isGrouped = false) {
  const value = row[column.id];
  if (isGrouped && (column.id === "gsc_clicks" || column.id === "gsc_impressions") && row.locale_totals) {
    const total = row.locale_totals[column.id];
    const ownText = value === null || value === undefined || value === "" ? "—" : stringifyDash(value);
    const totalText = formatCompactMetric(total);
    if (totalText !== null) {
      return (
        <span className={styles.metricWithTotal}>
          <span>{ownText}</span>
          <span className={styles.combinedTotal} title={`Combined across EN + ${row.locale_totals.locale_count} localized page(s)`}>
            Σ {totalText}
          </span>
        </span>
      );
    }
  }
  if (column.id === "url") {
    const label = stringifyDash(value, 140);
    return <span className={styles.urlCell}><span>{label}</span><ExternalLink size={11} aria-hidden="true" /></span>;
  }
  if (column.id === "status_code") {
    return value !== null && value !== undefined && value !== "" ? <StatusPill value={value} context="http" /> : "—";
  }
  if (column.id === "indexability") {
    const status = typeof value === "object" && value !== null ? (value as Record<string, unknown>).status : value;
    return status ? <StatusPill value={status} context="evidence" /> : "—";
  }
  if (column.id === "severity" || column.id === "priority_tier") {
    return value ? <StatusPill value={value} context="urgency" /> : "—";
  }
  if (column.id === "workflow_status") {
    return value ? <StatusPill value={value} context="status" /> : "—";
  }
  if (column.id === "response_time_ms" && value !== null && value !== undefined) return `${String(value)} ms`;
  if (column.id === "response_size" && value !== null && value !== undefined) return `${Number(value).toLocaleString()} B`;
  if (column.id === "h1" || column.id === "h2") return stringifyDash(value, 80);
  if (column.id === "priority" && typeof value === "number") return value.toFixed(1);
  if (column.id === "click_delta" && typeof value === "number") return `${value > 0 ? "+" : ""}${value.toLocaleString()}`;
  return stringifyDash(value);
}

function formatSnapshotTime(value?: string) {
  if (!value) return "No snapshot";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

export function PagesWorkbenchPage({
  projectId,
  refreshKey,
  refreshing,
  syncingSitemap = false,
  initialGroup = "now",
  initialSource = "",
  initialQuery = "",
  section = "actions",
  inventoryLens = "seo",
  onInventoryLensChange,
  initialCrawlKey = null,
  initialCrawlRuleId = null,
  initialCrawlTemplate = null,
  jobs = [],
  onRunFullCrawl,
  onContinueCrawl,
  onRecrawl,
  onRefresh,
  onSyncSitemap,
  onUpdated,
}: Props) {
  const activeSection = section;
  const [localLens, setLocalLens] = useState<InventoryLens>(inventoryLens);
  const activeLens = onInventoryLensChange ? inventoryLens : localLens;

  const crawlDataset: TechAuditDataset | null = activeSection === "links"
    ? "links"
    : activeSection === "issues"
      ? "issues"
      : activeSection === "inventory" && activeLens === "crawl"
        ? "pages"
        : null;
  const crawlActive = crawlDataset !== null;
  const activeCrawlDataset: TechAuditDataset = crawlDataset ?? "pages";

  const pageDataset: PageDataset = activeSection === "inventory"
    ? (activeLens === "conflicts" ? "query_conflicts" : "pages")
    : "actions";
  const pageViewEnabled = activeSection === "actions" || (activeSection === "inventory" && activeLens !== "crawl");

  // Pages (Actions / SEO / Conflicts) state.
  const [group, setGroup] = useState(initialGroup);
  const [landed, setLanded] = useState(false);
  const [pageQuery, setPageQuery] = useState(initialQuery);
  const [source, setSource] = useState(initialSource);
  const [pageType, setPageType] = useState("");
  const [decision, setDecision] = useState("");
  const [pageStatus, setPageStatus] = useState("");
  const [pageSort, setPageSort] = useState(defaultPageSort[pageDataset].sort);
  const [pageDirection, setPageDirection] = useState<"asc" | "desc">(defaultPageSort[pageDataset].direction);

  // Crawl (Inventory->Crawl / Links / Issues) state.
  const [crawlQuery, setCrawlQuery] = useState("");
  const [crawlFilters, setCrawlFilters] = useState<CrawlFilterState>(() => defaultCrawlFilters(activeCrawlDataset, initialCrawlRuleId || "", initialCrawlTemplate || ""));
  const [crawlSort, setCrawlSort] = useState(defaultCrawlSort[activeCrawlDataset].sort);
  const [crawlDirection, setCrawlDirection] = useState<"asc" | "desc">(defaultCrawlSort[activeCrawlDataset].direction);
  const [runId, setRunId] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Links graph state.
  const [linkView, setLinkView] = useState<"table" | "tree" | "map">("table");
  const [linkScope, setLinkScope] = useState<TechAuditGraphScope>("internal");
  const [graph, setGraph] = useState<TechAuditGraphResponse | null>(null);
  const [graphLoading, setGraphLoading] = useState(false);
  const [treeQuery, setTreeQuery] = useState("");
  const [hideSitewide, setHideSitewide] = useState(false);
  const [mapHideSitewide, setMapHideSitewide] = useState(true);
  const [issuesOnlyTree, setIssuesOnlyTree] = useState(false);
  const [treeExpandSignal, setTreeExpandSignal] = useState<TreeExpandSignal | undefined>(undefined);
  const [mapZoomSignal, setMapZoomSignal] = useState<MapZoomSignal | undefined>(undefined);
  const [mapZoomPercent, setMapZoomPercent] = useState(100);

  // Unified Inspector Drawer + shared pagination state.
  const [inspector, setInspector] = useState<InspectorTarget | null>(null);
  const [pageSize, setPageSize] = useState(50);
  const [offset, setOffset] = useState(0);
  const [groupLocales, setGroupLocales] = useState<boolean>(readStoredLocaleGrouping);
  const [collapsedLocaleGroups, setCollapsedLocaleGroups] = useState<Set<string>>(() => new Set());
  const [refreshPending, setRefreshPending] = useState(false);
  const [sitemapPending, setSitemapPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const previousSection = useRef<PageSection>(activeSection);
  const previousLens = useRef<InventoryLens>(activeLens);
  const debouncedPageQuery = useDebouncedValue(pageQuery);
  const debouncedCrawlQuery = useDebouncedValue(crawlQuery);

  // Sync incoming deep-link props.
  useEffect(() => {
    setGroup(initialGroup);
    setLanded(false);
    setSource(initialSource);
    setPageQuery(initialQuery);
    setOffset(0);
    setInspector(null);
  }, [projectId, initialGroup, initialSource, initialQuery]);

  useEffect(() => {
    setLocalLens(inventoryLens);
  }, [inventoryLens]);

  // Reset crawl defaults when crawl dataset or deep-linked rule/template changes.
  useEffect(() => {
    if (!crawlDataset) return;
    setCrawlFilters(defaultCrawlFilters(crawlDataset, initialCrawlRuleId || "", initialCrawlTemplate || ""));
    setCrawlSort(defaultCrawlSort[crawlDataset].sort);
    setCrawlDirection(defaultCrawlSort[crawlDataset].direction);
    setCrawlQuery("");
    setSelected(new Set());
    setLinkView("table");
    setLinkScope("internal");
    setGraph(null);
    setTreeQuery("");
    setHideSitewide(false);
    setIssuesOnlyTree(false);
    setOffset(0);
  }, [crawlDataset, initialCrawlRuleId, initialCrawlTemplate]);

  // Reset section state on sidebar section switches.
  useEffect(() => {
    if (previousSection.current === activeSection) return;
    previousSection.current = activeSection;
    setOffset(0);
    setInspector(null);
    setSource("");
    setPageType("");
    setDecision("");
    setPageStatus("");
    setPageQuery("");
    setActionError(null);
    setPageSort(defaultPageSort[pageDataset].sort);
    setPageDirection(defaultPageSort[pageDataset].direction);
  }, [activeSection, pageDataset]);

  // Reset lens state on Inventory lens switches.
  useEffect(() => {
    if (previousLens.current === activeLens) return;
    previousLens.current = activeLens;
    setOffset(0);
    setInspector(null);
    setSelected(new Set());
    setActionError(null);
    if (activeSection === "inventory") {
      setPageSort(defaultPageSort[pageDataset].sort);
      setPageDirection(defaultPageSort[pageDataset].direction);
    }
  }, [activeLens, activeSection, pageDataset]);

  const toggleLocaleGrouping = () => {
    setGroupLocales((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(LOCALE_GROUP_KEY, String(next));
      } catch {
        // Ignore storage write restrictions.
      }
      return next;
    });
    setCollapsedLocaleGroups(new Set());
    setOffset(0);
  };

  const toggleLocaleGroup = (rowKey: string) => {
    setCollapsedLocaleGroups((current) => {
      const next = new Set(current);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  // Pages dataset query.
  const seoGroupingActive = activeSection === "inventory" && activeLens === "seo" && groupLocales;
  const crawlGroupingActive = activeSection === "inventory" && activeLens === "crawl" && groupLocales;

  const pageParams = useMemo<PageViewParams>(() => ({
    dataset: pageDataset,
    group: pageDataset === "actions" ? group : "",
    q: debouncedPageQuery,
    source,
    page_type: pageDataset === "pages" ? pageType : "",
    decision: pageDataset === "pages" ? decision : "",
    status: pageStatus,
    sort: pageSort,
    direction: pageDirection,
    limit: pageSize,
    offset,
    group_locales: seoGroupingActive || undefined,
  }), [pageDataset, group, debouncedPageQuery, source, pageType, decision, pageStatus, pageSort, pageDirection, pageSize, offset, seoGroupingActive]);

  const { data: pageData, error: pageError, loading: pageLoading, setError: setPageError } = useViewData(
    projectId,
    pageParams,
    refreshKey,
    fetchPageView,
    pageViewEnabled,
  );

  // Keep unfiltered stage counts fresh for Actions footer + Inventory tab badges.
  const [stageCounts, setStageCounts] = useState<Record<string, number> | null>(null);
  const [inventorySummary, setInventorySummary] = useState<{ pages?: number; query_conflicts?: number } | null>(null);
  const loadSummaryCounts = useCallback(() => {
    fetchPageView(projectId, { dataset: "actions", limit: 1 })
      .then((result) => {
        setStageCounts(result.summary?.groups || {});
        setInventorySummary({ pages: result.summary?.pages, query_conflicts: result.summary?.query_conflicts });
      })
      .catch(() => setStageCounts(null));
  }, [projectId]);
  useEffect(() => { loadSummaryCounts(); }, [loadSummaryCounts, refreshKey]);

  useEffect(() => {
    if (activeSection !== "actions" || group !== "now" || landed) return;
    const counts = stageCounts || pageData?.summary?.groups;
    if (!counts) return;
    setLanded(true);
    if ((counts.now || 0) > 0) return;
    const next = (["review", "watch"] as const).find((stage) => (counts[stage] || 0) > 0);
    if (next) setGroup(next);
  }, [stageCounts, pageData, activeSection, group, landed]);

  // Crawl metadata & dataset query.
  const { data: crawlMeta, error: crawlMetaError, refresh: refreshCrawl } = useTechAudit(projectId, refreshKey);

  useEffect(() => {
    const history = crawlMeta?.history || [];
    if (runId && !history.some((item) => item.run_id === runId)) setRunId("");
  }, [crawlMeta?.history, runId]);

  const crawlFilterParams = useMemo(
    () => Object.fromEntries(Object.entries(crawlFilters).filter(([, value]) => value)) as Omit<TechAuditViewParams, "dataset" | "limit" | "offset">,
    [crawlFilters],
  );

  const graphMode = activeSection === "links" && linkView !== "table";
  const crawlParams = useMemo<TechAuditViewParams>(() => ({
    dataset: activeCrawlDataset,
    run_id: runId || undefined,
    q: debouncedCrawlQuery,
    ...crawlFilterParams,
    sort: crawlSort,
    direction: crawlDirection,
    limit: pageSize,
    offset,
    group_locales: crawlGroupingActive || undefined,
  }), [activeCrawlDataset, runId, debouncedCrawlQuery, crawlFilterParams, crawlSort, crawlDirection, pageSize, offset, crawlGroupingActive]);

  const {
    data: crawlData,
    error: crawlViewError,
    loading: crawlLoading,
    setData: setCrawlData,
  } = useViewData(
    projectId,
    crawlParams,
    refreshKey,
    fetchTechAuditView,
    crawlActive && !graphMode,
  );

  // Graph data for Links -> Tree / Map.
  useEffect(() => {
    if (!graphMode) return;
    let cancelled = false;
    setGraphLoading(true);
    setGraph(null);
    fetchTechAuditGraph(projectId, { scope: linkScope, run_id: runId || undefined })
      .then((value) => { if (!cancelled) setGraph(value); })
      .catch((reason: Error) => { if (!cancelled) setActionError(reason.message); })
      .finally(() => { if (!cancelled) setGraphLoading(false); });
    return () => { cancelled = true; };
  }, [projectId, graphMode, linkScope, runId, refreshKey]);

  // Deep link straight into a crawl item (e.g. #/pages/issues?key=...).
  useEffect(() => {
    if (!initialCrawlKey || !crawlActive) return;
    setInspector({
      crawlDataset: activeCrawlDataset,
      crawlRowKey: initialCrawlKey,
      runId,
      initialTab: "technical",
    });
  }, [initialCrawlKey, crawlActive, activeCrawlDataset, runId]);

  // Column visibility preferences.
  const { toggle: togglePageColumn, visible: visiblePageIds } = useStoredColumns(`pages-columns:${projectId}:${pageDataset}`, pageData?.columns);
  const { toggle: toggleCrawlColumn, visible: visibleCrawlIds } = useStoredColumns(`tech-audit-columns:${projectId}:${activeCrawlDataset}`, crawlData?.columns);

  const visiblePageColumns = pageData?.columns.filter((column) => visiblePageIds.includes(column.id)) || [];
  const pageTableColumns = visiblePageColumns.length ? visiblePageColumns : pageSkeletonColumns[pageDataset];

  const baseCrawlColumns = crawlData?.columns.filter((column) => visibleCrawlIds.includes(column.id)) || [];
  // In Issues Master-Detail mode, when a single rule is selected in the rail, hide redundant Rule/Remediation columns.
  const visibleCrawlColumns = (activeSection === "issues" && crawlFilters.rule_id)
    ? baseCrawlColumns.filter((col) => col.id !== "rule_id" && col.id !== "remediation_guidance")
    : baseCrawlColumns;
  const crawlTableColumns = visibleCrawlColumns.length ? visibleCrawlColumns : crawlSkeletonColumns[activeCrawlDataset];

  const selectLens = (next: InventoryLens) => {
    setLocalLens(next);
    onInventoryLensChange?.(next);
  };

  const chooseGroup = (next: string) => {
    setGroup(next);
    setLanded(true);
  };

  const clearPageFilters = () => {
    setPageQuery("");
    setSource("");
    setPageType("");
    setDecision("");
    setPageStatus("");
    setOffset(0);
  };

  const clearCrawlFilters = () => {
    setCrawlQuery("");
    setCrawlFilters(defaultCrawlFilters(activeCrawlDataset));
    setOffset(0);
  };

  const updateCrawlFilter = (key: keyof CrawlFilterState, value: string) => {
    setCrawlFilters((current) => ({ ...current, [key]: value }));
    setOffset(0);
  };

  const sortPageBy = (key: string) => {
    if (pageSort === key) setPageDirection((value) => value === "asc" ? "desc" : "asc");
    else {
      setPageSort(key);
      setPageDirection(["title", "source", "status", "url", "decision", "query"].includes(key) ? "asc" : "desc");
    }
    setOffset(0);
  };

  const sortCrawlBy = (key: string) => {
    if (crawlSort === key) setCrawlDirection((value) => value === "asc" ? "desc" : "asc");
    else {
      setCrawlSort(key);
      setCrawlDirection(["url", "rule_id", "title", "host_relation", "workflow_status", "owner"].includes(key) ? "asc" : "desc");
    }
    setOffset(0);
  };

  const openPageInspector = (row: PageViewRow) => {
    setInspector({
      url: row.url ? String(row.url) : row.leading_url ? String(row.leading_url) : undefined,
      title: row.title ? String(row.title) : row.query ? String(row.query) : undefined,
      pageDataset,
      pageRowKey: row.row_key,
      initialTab: pageDataset === "query_conflicts" ? "queries" : "overview",
    });
  };

  const openCrawlInspector = (row: TechAuditViewRow) => {
    if (!row.row_key) return;
    setInspector({
      url: row.url ? String(row.url) : undefined,
      title: row.title ? String(row.title) : row.rule_id ? String(row.rule_id) : undefined,
      crawlDataset: activeCrawlDataset,
      crawlRowKey: row.row_key,
      runId,
      initialTab: activeSection === "links" ? "queries" : "technical",
    });
  };

  const openGraphPageInspector = (url: string) => {
    setInspector({
      url,
      crawlDataset: "pages",
      crawlRowKey: url,
      runId,
      initialTab: "queries",
    });
  };

  const runRefresh = async () => {
    setRefreshPending(true);
    setPageError(null);
    setActionError(null);
    try {
      await onRefresh();
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setRefreshPending(false);
    }
  };

  const runSitemapSync = async () => {
    if (!onSyncSitemap) return;
    setSitemapPending(true);
    setPageError(null);
    setActionError(null);
    try {
      await onSyncSitemap();
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSitemapPending(false);
    }
  };

  const crawlRunning = jobs.some((job) => (job.status === "queued" || job.status === "running") && ["tech-audit", "tech-audit-continue", "tech-audit-recrawl", "tech-audit:scheduled"].includes(job.action)) || crawlMeta?.run?.status === "running";
  const continuationAvailable = Boolean(crawlMeta?.summary.continuation_available && onContinueCrawl);

  const deleteSelectedRun = () => {
    const history = crawlMeta?.history || [];
    const target = runId || crawlData?.snapshot.run_id || "";
    const record = history.find((item) => item.run_id === target);
    if (!target || !record || record.active || !record.snapshot_available) return;
    if (!confirmAction(`Delete audit run ${target}? Its snapshot and URL evidence will be removed.`)) return;
    void deleteTechAuditRun(projectId, target)
      .then(() => {
        setRunId("");
        setCrawlData(null);
        setInspector(null);
        setSelected(new Set());
        return refreshCrawl();
      })
      .catch((reason: Error) => setActionError(reason.message));
  };

  const rowKeys = crawlData?.rows.map((row) => row.row_key) || [];
  const allPageSelected = rowKeys.length > 0 && rowKeys.every((key) => selected.has(key));
  const somePageSelected = rowKeys.some((key) => selected.has(key)) && !allPageSelected;

  const togglePageSelection = () => {
    setSelected((current) => {
      const next = new Set(current);
      if (allPageSelected) {
        rowKeys.forEach((key) => next.delete(key));
      } else {
        for (const key of rowKeys) {
          if (next.size >= 1_000) break;
          next.add(key);
        }
      }
      return next;
    });
  };

  const selectFilteredUrls = async () => {
    if (!crawlData || crawlData.pagination.total > 1_000) {
      setActionError("Select filtered is limited to 1,000 rows.");
      return;
    }
    setActionError(null);
    const keys: string[] = [];
    for (let currentOffset = 0; currentOffset < crawlData.pagination.total; currentOffset += 200) {
      const page = await fetchTechAuditView(projectId, { ...crawlParams, limit: 200, offset: currentOffset });
      keys.push(...page.rows.map((row) => row.row_key));
    }
    setSelected(new Set(keys));
  };

  const recrawlSelected = () => {
    if (selected.size === 0 || selected.size > 1_000 || crawlRunning || !onRecrawl) return;
    void onRecrawl([...selected])
      .then(() => setSelected(new Set()))
      .catch((reason: Error) => setActionError(reason.message));
  };

  const changeLinkScope = (next: TechAuditGraphScope) => {
    setLinkScope(next);
    setGraph(null);
    if (next === "external" && linkView === "tree") setLinkView("map");
  };

  const summaries = stageCounts || pageData?.summary.groups || {};
  const actionSources = pageData?.summary.sources || {};
  const actionTotalInStage = Object.values(actionSources).reduce((sum, count) => sum + count, 0);
  const crawledPagesTotal = crawlMeta?.summary.crawled_pages ?? crawlMeta?.summary.pages;

  const inventoryTabs: WorkbenchTab<InventoryLens>[] = [
    { id: "seo", label: "SEO", count: pageData?.summary.pages ?? inventorySummary?.pages },
    { id: "crawl", label: "Crawl", count: crawledPagesTotal },
    { id: "conflicts", label: "Conflicts", count: pageData?.summary.query_conflicts ?? inventorySummary?.query_conflicts },
  ];

  // Active rule rail + facets for Issues.
  const issueFacets = crawlData?.facets;
  const filteredRules = useMemo(() => {
    const rules = issueFacets?.rules || [];
    if (!crawlFilters.severity) return rules;
    return rules.filter((rule) => rule.severity === crawlFilters.severity);
  }, [issueFacets?.rules, crawlFilters.severity]);
  const selectedRuleSummary = useMemo(
    () => (issueFacets?.rules || []).find((rule) => rule.rule_id === crawlFilters.rule_id) || null,
    [issueFacets?.rules, crawlFilters.rule_id],
  );

  // Filter chips.
  const pageFilterChips: FilterChip[] = [
    source ? { key: "source", label: "Source", value: source.replaceAll("_", " "), onRemove: () => { setSource(""); setOffset(0); } } : null,
    pageType ? { key: "type", label: "Type", value: pageType, onRemove: () => { setPageType(""); setOffset(0); } } : null,
    decision ? { key: "decision", label: "Decision", value: decision.replaceAll("_", " "), onRemove: () => { setDecision(""); setOffset(0); } } : null,
    pageStatus ? { key: "status", label: "Status", value: pageStatus, onRemove: () => { setPageStatus(""); setOffset(0); } } : null,
  ].filter((item): item is FilterChip => Boolean(item));

  const crawlFilterChips: FilterChip[] = [
    runId ? { key: "run", label: "Run", value: runId, onRemove: () => { setRunId(""); setOffset(0); } } : null,
    crawlFilters.status ? { key: "status", label: "HTTP", value: crawlFilters.status, onRemove: () => updateCrawlFilter("status", "") } : null,
    crawlFilters.indexability ? { key: "indexability", label: "Indexability", value: crawlFilters.indexability.replaceAll("_", " "), onRemove: () => updateCrawlFilter("indexability", "") } : null,
    activeCrawlDataset !== "pages" && crawlFilters.host_relation && crawlFilters.host_relation !== (activeCrawlDataset === "links" ? "site_family" : "")
      ? { key: "host", label: "Host", value: crawlFilters.host_relation.replaceAll("_", " "), onRemove: () => updateCrawlFilter("host_relation", activeCrawlDataset === "links" ? "site_family" : "") }
      : null,
    crawlFilters.rule_id ? { key: "rule", label: "Rule", value: crawlFilters.rule_id, onRemove: () => updateCrawlFilter("rule_id", "") } : null,
    crawlFilters.template ? { key: "template", label: "Template", value: crawlFilters.template, onRemove: () => updateCrawlFilter("template", "") } : null,
    crawlFilters.category ? { key: "category", label: "Category", value: crawlFilters.category, onRemove: () => updateCrawlFilter("category", "") } : null,
    crawlFilters.severity ? { key: "severity", label: "Severity", value: crawlFilters.severity, onRemove: () => updateCrawlFilter("severity", "") } : null,
    crawlFilters.priority_tier ? { key: "priority", label: "Priority", value: crawlFilters.priority_tier, onRemove: () => updateCrawlFilter("priority_tier", "") } : null,
    crawlFilters.workflow_status ? { key: "workflow", label: "Workflow", value: crawlFilters.workflow_status, onRemove: () => updateCrawlFilter("workflow_status", "") } : null,
  ].filter((item): item is FilterChip => Boolean(item));

  const activePageFilters = pageFilterChips.length;
  const activeCrawlFilters = crawlFilterChips.filter((chip) => chip.key !== "run").length;
  const activeChips = crawlActive ? (graphMode ? [] : crawlFilterChips) : pageFilterChips;
  const clearActiveFilters = crawlActive ? clearCrawlFilters : clearPageFilters;

  // Evidence freshness metadata.
  const refreshBusy = refreshing || refreshPending;
  const sitemapBusy = syncingSitemap || sitemapPending;
  const sourceEntries = Object.entries(pageData?.sources || {});
  const noSnapshot = pageData?.sources.portfolio?.status === "not_collected";
  const sourcesNeedingRefresh = sourceEntries.filter(([, item]) => item.needs_refresh).length;
  const collectedSources = sourceEntries.filter(([, item]) => item.status !== "not_collected").length;
  const evidenceLabel = !sourceEntries.length ? "none" : sourcesNeedingRefresh ? `${sourcesNeedingRefresh} need refresh` : `${collectedSources}/${sourceEntries.length} observed`;

  const history = crawlMeta?.history || [];
  const activeRunTarget = runId || crawlData?.snapshot.run_id || "";
  const canDeleteRun = history.some((item) => item.run_id === activeRunTarget && !item.active && item.snapshot_available);
  const currentError = actionError || (crawlActive ? crawlMetaError || crawlViewError : pageError);
  const currentBusy = crawlActive ? (graphMode ? graphLoading : crawlLoading) : pageLoading;

  const crawlHistoryAndRunControls = (
    <>
      <GhostPopover
        label="Crawl run history"
        align="end"
        badge={runId ? 1 : undefined}
        trigger={<History aria-hidden="true" size={15} />}
        panelClassName={styles.historyPanel}
      >
        <div className={chrome.fields}>
          <label className={chrome.field}>
            <span>Run</span>
            <select
              aria-label="Run"
              value={runId}
              onChange={(event) => {
                setRunId(event.target.value);
                setOffset(0);
                setSelected(new Set());
                setInspector(null);
                setGraph(null);
              }}
            >
              <option value="">Latest</option>
              {history.map((item) => (
                <option key={item.run_id} value={item.run_id} disabled={item.active || !item.snapshot_available}>
                  {item.run_id} · {item.status}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className={styles.historyMeta}>
          <span>{formatSnapshotTime(crawlData?.snapshot.generated_at || crawlMeta?.snapshot.generated_at)}</span>
          <button type="button" className={styles.dangerTextAction} onClick={deleteSelectedRun} disabled={!canDeleteRun}>
            <Trash2 size={12} aria-hidden="true" />
            Delete run
          </button>
        </div>
      </GhostPopover>
      <GhostIconButton label="Refresh crawl evidence" onClick={() => void refreshCrawl()}>
        <RefreshCw aria-hidden="true" size={15} />
      </GhostIconButton>
      {continuationAvailable ? (
        <GhostIconButton
          label={`Continue crawl (${crawlMeta?.summary.queued_remaining ?? 0})`}
          badge={crawlMeta?.summary.queued_remaining || undefined}
          disabled={crawlRunning}
          onClick={() => void onContinueCrawl?.()}
        >
          <ListChecks aria-hidden="true" size={15} />
        </GhostIconButton>
      ) : null}
      <GhostIconButton label="Run full crawl" disabled={crawlRunning} onClick={() => void onRunFullCrawl?.()}>
        <Play aria-hidden="true" size={15} />
      </GhostIconButton>
    </>
  );

  const crawlFilterPopover = (
    <GhostPopover
      label="Toggle filters"
      align="end"
      badge={activeCrawlFilters || undefined}
      trigger={<Filter aria-hidden="true" size={15} />}
      panelClassName={chrome.filtersPanel}
    >
      <div className={chrome.fields}>
        {activeCrawlDataset !== "issues" ? (
          <>
            <label className={chrome.field}>
              <span>HTTP status</span>
              <input value={crawlFilters.status} onChange={(event) => updateCrawlFilter("status", event.target.value)} placeholder="200, 3xx, 404" />
              <div className={styles.statusPresets} role="group" aria-label="HTTP status presets">
                {[["", "All"], ["200", "200"], ["3xx", "3xx"], ["4xx", "4xx"], ["404", "404"], ["5xx", "5xx"]].map(([val, lbl]) => (
                  <button key={lbl} type="button" className={styles.statusPreset} data-active={crawlFilters.status === val ? "true" : undefined} onClick={() => updateCrawlFilter("status", val)}>
                    {lbl}
                  </button>
                ))}
              </div>
            </label>
            <label className={chrome.field}>
              <span>Indexability</span>
              <select value={crawlFilters.indexability} onChange={(event) => updateCrawlFilter("indexability", event.target.value)}>
                <option value="">All</option>
                <option value="indexable">Indexable</option>
                <option value="noindex">Noindex</option>
                <option value="not_crawled">Not crawled</option>
              </select>
            </label>
          </>
        ) : null}
        {activeCrawlDataset !== "pages" ? (
          <label className={chrome.field}>
            <span>Host</span>
            <select value={crawlFilters.host_relation} onChange={(event) => updateCrawlFilter("host_relation", event.target.value)}>
              <option value="site_family">Site family</option>
              <option value="same_host">Same host</option>
              <option value="subdomain">Subdomain</option>
              <option value="external">External</option>
              <option value="all">All hosts</option>
            </select>
          </label>
        ) : null}
        {activeCrawlDataset === "issues" ? (
          <>
            <label className={chrome.field}>
              <span>Template</span>
              <select value={crawlFilters.template} onChange={(event) => updateCrawlFilter("template", event.target.value)}>
                <option value="">All templates</option>
                {(issueFacets?.templates || []).map((tpl) => <option key={tpl} value={tpl}>{tpl}</option>)}
              </select>
            </label>
            <label className={chrome.field}>
              <span>Category</span>
              <select value={crawlFilters.category} onChange={(event) => updateCrawlFilter("category", event.target.value)}>
                <option value="">All categories</option>
                {(issueFacets?.categories || []).map((cat) => <option key={cat} value={cat}>{cat}</option>)}
              </select>
            </label>
            <label className={chrome.field}>
              <span>Workflow</span>
              <select value={crawlFilters.workflow_status} onChange={(event) => updateCrawlFilter("workflow_status", event.target.value)}>
                <option value="">All statuses</option>
                {["open", "planned", "fixed", "accepted", "verified"].map((wf) => <option key={wf} value={wf}>{wf}</option>)}
              </select>
            </label>
            <label className={chrome.field}>
              <span>Priority</span>
              <select value={crawlFilters.priority_tier} onChange={(event) => updateCrawlFilter("priority_tier", event.target.value)}>
                <option value="">All priorities</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>
          </>
        ) : null}
      </div>
      <div className={chrome.popoverActions}>
        <span>{activeCrawlFilters ? `${activeCrawlFilters} applied` : "No filters"}</span>
        {activeCrawlFilters || crawlQuery ? <button type="button" className={chrome.textAction} onClick={clearCrawlFilters}>Clear all</button> : null}
      </div>
    </GhostPopover>
  );

  const pageEvidencePopover = (
    <GhostPopover label="Page evidence sources" align="end" badge={sourcesNeedingRefresh || undefined} trigger={<Database aria-hidden="true" size={15} />} panelClassName={chrome.evidencePanel}>
      <div className={chrome.evidenceList}>
        {sourceEntries.length ? sourceEntries.map(([name, item]) => (
          <div key={name} title={item.refresh_reasons?.join(". ")}>
            <span className={chrome.sourceName}>{name}<HelpTooltip label={`${name} evidence`}>{sourceHelp[name] || "Evidence freshness for this Pages source."}</HelpTooltip></span>
            <StatusPill value={item.needs_refresh ? "needs refresh" : item.status} context="evidence" />
          </div>
        )) : <div><span>No source evidence observed yet.</span></div>}
      </div>
      <p className={chrome.popoverNote}>{evidenceLabel === "none" ? "No evidence sources observed." : evidenceLabel}. Refresh analysis rebuilds this view from local evidence only; no crawl or GSC collection. Sync sitemap reads the site sitemap and refreshes the page list.</p>
    </GhostPopover>
  );

  // Unified Dock across all 4 sections.
  let dockBar;
  if (activeSection === "links") {
    dockBar = (
      <>
        <div className={chrome.left}>
          <span className={chrome.barTitle}>{sectionHelp.links.label}</span>
          <HelpTooltip label={sectionHelp.links.label}>{sectionHelp.links.text}</HelpTooltip>
          <span className={chrome.divider} />
          <div className={chrome.scope} role="group" aria-label="Link view">
            <button type="button" className={`${chrome.scopeButton} ${styles.linkViewButton}`} data-active={linkView === "table" ? "true" : undefined} aria-pressed={linkView === "table"} onClick={() => setLinkView("table")}><Table2 size={13} />Table</button>
            <button type="button" className={`${chrome.scopeButton} ${styles.linkViewButton}`} data-active={linkView === "tree" ? "true" : undefined} aria-pressed={linkView === "tree"} disabled={linkScope === "external"} title={linkScope === "external" ? "Tree view is available for internal links" : "Internal link tree"} onClick={() => setLinkView("tree")}><ListTree size={13} />Tree</button>
            <button type="button" className={`${chrome.scopeButton} ${styles.linkViewButton}`} data-active={linkView === "map" ? "true" : undefined} aria-pressed={linkView === "map"} onClick={() => setLinkView("map")}><Share2 size={13} />Map</button>
          </div>
          <span className={chrome.divider} />
          {linkView !== "table" ? (
            <div className={chrome.scope} role="group" aria-label="Link scope">
              <button type="button" className={chrome.scopeButton} data-active={linkScope === "internal" ? "true" : undefined} aria-pressed={linkScope === "internal"} onClick={() => changeLinkScope("internal")}>Internal</button>
              <button type="button" className={chrome.scopeButton} data-active={linkScope === "external" ? "true" : undefined} aria-pressed={linkScope === "external"} onClick={() => changeLinkScope("external")}>External</button>
            </div>
          ) : (
            <div className={chrome.scope} role="group" aria-label="Host scope">
              <button type="button" className={chrome.scopeButton} data-active={crawlFilters.host_relation === "site_family" ? "true" : undefined} aria-pressed={crawlFilters.host_relation === "site_family"} onClick={() => updateCrawlFilter("host_relation", "site_family")}>Site family</button>
              <button type="button" className={chrome.scopeButton} data-active={crawlFilters.host_relation === "external" ? "true" : undefined} aria-pressed={crawlFilters.host_relation === "external"} onClick={() => updateCrawlFilter("host_relation", "external")}>External</button>
              <button type="button" className={chrome.scopeButton} data-active={crawlFilters.host_relation === "all" ? "true" : undefined} aria-pressed={crawlFilters.host_relation === "all"} onClick={() => updateCrawlFilter("host_relation", "all")}>All</button>
            </div>
          )}
        </div>
        <div className={chrome.right}>
          {linkView === "table" ? (
            <>
              <ExpandingSearch label="Search links" value={crawlQuery} onChange={(value) => { setCrawlQuery(value); setOffset(0); }} placeholder="URL, anchor or host" />
              <ColumnPicker columns={crawlData?.columns} visible={visibleCrawlIds} onToggle={toggleCrawlColumn} />
              {crawlFilterPopover}
            </>
          ) : null}
          {linkView === "tree" ? (
            <>
              <ExpandingSearch label="Filter link tree" value={treeQuery} onChange={setTreeQuery} placeholder="Filter path or title" />
              <button type="button" className={styles.textControl} data-active={hideSitewide ? "true" : undefined} aria-pressed={hideSitewide} onClick={() => setHideSitewide((v) => !v)}>Hide sitewide</button>
              <button type="button" className={styles.textControl} data-active={issuesOnlyTree ? "true" : undefined} aria-pressed={issuesOnlyTree} onClick={() => setIssuesOnlyTree((v) => !v)}>Issues only</button>
              <button type="button" className={styles.textControl} onClick={() => setTreeExpandSignal((prev) => ({ mode: "expand", seq: (prev?.seq ?? 0) + 1 }))}>Expand all</button>
              <button type="button" className={styles.textControl} onClick={() => setTreeExpandSignal((prev) => ({ mode: "collapse", seq: (prev?.seq ?? 0) + 1 }))}>Collapse all</button>
            </>
          ) : null}
          {linkView === "map" ? (
            <>
              <ExpandingSearch label="Locate node" value={treeQuery} onChange={setTreeQuery} placeholder="Locate page or domain" />
              {linkScope === "internal" ? (
                <button type="button" className={styles.textControl} data-active={mapHideSitewide ? "true" : undefined} aria-pressed={mapHideSitewide} onClick={() => setMapHideSitewide((v) => !v)}>Hide sitewide</button>
              ) : null}
              <GhostIconButton label="Zoom out" onClick={() => setMapZoomSignal((prev) => ({ type: "out", seq: (prev?.seq ?? 0) + 1 }))}><Minus aria-hidden="true" size={14} /></GhostIconButton>
              <span className={styles.zoomReadout}>{mapZoomPercent}%</span>
              <GhostIconButton label="Zoom in" onClick={() => setMapZoomSignal((prev) => ({ type: "in", seq: (prev?.seq ?? 0) + 1 }))}><Plus aria-hidden="true" size={14} /></GhostIconButton>
              <button type="button" className={styles.textControl} onClick={() => setMapZoomSignal((prev) => ({ type: "reset", seq: (prev?.seq ?? 0) + 1 }))}><LocateFixed size={13} aria-hidden="true" />Reset</button>
            </>
          ) : null}
          <span className={chrome.divider} />
          {crawlHistoryAndRunControls}
        </div>
      </>
    );
  } else if (activeSection === "issues") {
    const severities = issueFacets?.severities;
    dockBar = (
      <>
        <div className={chrome.left}>
          <span className={chrome.barTitle}>{sectionHelp.issues.label}</span>
          <HelpTooltip label={sectionHelp.issues.label}>{sectionHelp.issues.text}</HelpTooltip>
          <span className={chrome.divider} />
          <div className={chrome.scope} role="group" aria-label="Issue severity">
            {([
              ["", "All", issueFacets?.total],
              ["critical", "Critical", severities?.critical],
              ["high", "High", severities?.high],
              ["medium", "Medium", severities?.medium],
              ["low", "Low", severities?.low],
            ] as Array<[string, string, number | undefined]>).map(([val, lbl, cnt]) => (
              <button key={lbl} type="button" className={chrome.scopeButton} data-active={crawlFilters.severity === val ? "true" : undefined} aria-pressed={crawlFilters.severity === val} onClick={() => updateCrawlFilter("severity", val)}>
                {lbl}
                {cnt !== undefined ? <b>{cnt.toLocaleString()}</b> : null}
              </button>
            ))}
          </div>
        </div>
        <div className={chrome.right}>
          <ExpandingSearch label="Search issues" value={crawlQuery} onChange={(value) => { setCrawlQuery(value); setOffset(0); }} placeholder="URL, rule or remediation" />
          <ColumnPicker columns={crawlData?.columns} visible={visibleCrawlIds} onToggle={toggleCrawlColumn} />
          {crawlFilterPopover}
          {crawlHistoryAndRunControls}
        </div>
      </>
    );
  } else if (activeSection === "inventory") {
    dockBar = (
      <>
        <div className={chrome.left}>
          <span className={chrome.barTitle}>{sectionHelp.inventory.label}</span>
          <HelpTooltip label={lensHelp[activeLens].label}>{lensHelp[activeLens].text}</HelpTooltip>
          <span className={chrome.divider} />
          <WorkbenchTabs label="Inventory lens" value={activeLens} items={inventoryTabs} onChange={selectLens} />
        </div>
        <div className={chrome.right}>
          {activeLens === "seo" || activeLens === "crawl" ? (
            <button
              type="button"
              className={styles.textControl}
              data-active={groupLocales ? "true" : undefined}
              aria-pressed={groupLocales}
              title="Group non-English pages with independent data under their English version"
              onClick={toggleLocaleGrouping}
            >
              <Languages aria-hidden="true" size={14} />
              Group languages
            </button>
          ) : null}
          {activeLens === "crawl" ? (
            <>
              <ExpandingSearch label="Search crawled URLs" value={crawlQuery} onChange={(value) => { setCrawlQuery(value); setOffset(0); }} placeholder="URL, title or H1" />
              <ColumnPicker columns={crawlData?.columns} visible={visibleCrawlIds} onToggle={toggleCrawlColumn} />
              {crawlFilterPopover}
              {crawlHistoryAndRunControls}
            </>
          ) : (
            <>
              <ExpandingSearch label="Search inventory" value={pageQuery} onChange={(value) => { setPageQuery(value); setOffset(0); }} placeholder={activeLens === "conflicts" ? "Query or owner URL" : "Page, URL or decision"} />
              <ColumnPicker columns={pageData?.columns} visible={visiblePageIds} onToggle={togglePageColumn} />
              {activeLens === "seo" ? (
                <GhostPopover label="Toggle filters" align="end" badge={activePageFilters || undefined} trigger={<Filter aria-hidden="true" size={15} />} panelClassName={chrome.filtersPanel}>
                  <div className={chrome.fields}>
                    <label className={chrome.field}>
                      <span>Source</span>
                      <select value={source} onChange={(event) => { setSource(event.target.value); setOffset(0); }}>
                        <option value="">All</option>
                        {["gsc_current", "gsc_previous", "technical", "content", "sitemap"].map((value) => (
                          <option value={value} key={value}>{value.replaceAll("_", " ")}</option>
                        ))}
                      </select>
                    </label>
                    <label className={chrome.field}>
                      <span>Type</span>
                      <select value={pageType} onChange={(event) => { setPageType(event.target.value); setOffset(0); }}>
                        <option value="">All</option>
                        {["home", "product", "collection", "article", "page", "other"].map((value) => <option value={value} key={value}>{value}</option>)}
                      </select>
                    </label>
                    <label className={chrome.field}>
                      <span>Decision</span>
                      <select value={decision} onChange={(event) => { setDecision(event.target.value); setOffset(0); }}>
                        <option value="">All</option>
                        {["refresh", "consolidate_review", "improve_snippet", "expand_and_link", "defend", "monitor", "wait_for_data"].map((value) => (
                          <option value={value} key={value}>{value.replaceAll("_", " ")}</option>
                        ))}
                      </select>
                    </label>
                    <label className={chrome.field}>
                      <span>Status</span>
                      <input value={pageStatus} onChange={(event) => { setPageStatus(event.target.value); setOffset(0); }} placeholder="Any status" />
                    </label>
                  </div>
                  <div className={chrome.popoverActions}>
                    <span>{activePageFilters ? `${activePageFilters} applied` : "No filters"}</span>
                    {pageQuery || source || pageType || decision || pageStatus ? <button type="button" className={chrome.textAction} onClick={clearPageFilters}>Clear all</button> : null}
                  </div>
                </GhostPopover>
              ) : (
                <a className={styles.dockLink} href="#/owners">Page owners →</a>
              )}
              {pageEvidencePopover}
              {onSyncSitemap && activeLens === "seo" ? (
                <GhostIconButton label="Sync sitemap into Pages" disabled={refreshBusy || sitemapBusy} onClick={() => void runSitemapSync()}>
                  <Globe aria-hidden="true" size={15} className={sitemapBusy ? styles.spinning : undefined} />
                </GhostIconButton>
              ) : null}
              <GhostIconButton label="Refresh analysis" disabled={refreshBusy || sitemapBusy} onClick={() => void runRefresh()}>
                <RefreshCw aria-hidden="true" size={15} className={refreshBusy ? styles.spinning : undefined} />
              </GhostIconButton>
            </>
          )}
        </div>
      </>
    );
  } else {
    // Section === "actions"
    dockBar = (
      <>
        <div className={chrome.left}>
          <span className={chrome.barTitle}>{sectionHelp.actions.label}</span>
          <HelpTooltip label={sectionHelp.actions.label}>{sectionHelp.actions.text}</HelpTooltip>
          <span className={chrome.divider} />
          <div className={chrome.scope} role="group" aria-label="Action source">
            {([
              ["", "All", actionTotalInStage || undefined],
              ["portfolio", "Portfolio", actionSources.portfolio],
              ["technical", "Technical", actionSources.technical],
              ["content", "Content", actionSources.content],
              ["change", "Changes", actionSources.change],
            ] as Array<[string, string, number | undefined]>).map(([val, lbl, cnt]) => (
              <button
                key={lbl}
                type="button"
                className={chrome.scopeButton}
                data-active={source === val ? "true" : undefined}
                aria-pressed={source === val}
                onClick={() => { setSource(val); setOffset(0); }}
              >
                {lbl}
                {cnt ? <b>{cnt.toLocaleString()}</b> : null}
              </button>
            ))}
          </div>
        </div>
        <div className={chrome.right}>
          <ExpandingSearch label="Search page workspace" value={pageQuery} onChange={(value) => { setPageQuery(value); setOffset(0); }} placeholder="Page, reason or owner" />
          <ColumnPicker columns={pageData?.columns} visible={visiblePageIds} onToggle={togglePageColumn} />
          <GhostPopover label="Toggle filters" align="end" badge={activePageFilters || undefined} trigger={<Filter aria-hidden="true" size={15} />} panelClassName={chrome.filtersPanel}>
            <div className={chrome.fields}>
              <label className={chrome.field}>
                <span>Stage</span>
                <select value={group} onChange={(event) => { chooseGroup(event.target.value); setOffset(0); }}>
                  <option value="">All</option>
                  <option value="now">Now</option>
                  <option value="review">Review</option>
                  <option value="watch">Watch</option>
                  <option value="done">Done</option>
                </select>
              </label>
              <label className={chrome.field}>
                <span>Source</span>
                <select value={source} onChange={(event) => { setSource(event.target.value); setOffset(0); }}>
                  <option value="">All</option>
                  {["portfolio", "content", "technical", "change"].map((value) => (
                    <option value={value} key={value}>{value.replaceAll("_", " ")}</option>
                  ))}
                </select>
              </label>
              <label className={chrome.field}>
                <span>Status</span>
                <input value={pageStatus} onChange={(event) => { setPageStatus(event.target.value); setOffset(0); }} placeholder="Any status" />
              </label>
            </div>
            <div className={chrome.popoverActions}>
              <span>{activePageFilters ? `${activePageFilters} applied` : "No filters"}</span>
              {pageQuery || source || pageStatus ? <button type="button" className={chrome.textAction} onClick={clearPageFilters}>Clear all</button> : null}
            </div>
          </GhostPopover>
          {pageEvidencePopover}
          {onSyncSitemap ? (
            <GhostIconButton label="Sync sitemap into Pages" disabled={refreshBusy || sitemapBusy} onClick={() => void runSitemapSync()}>
              <Globe aria-hidden="true" size={15} className={sitemapBusy ? styles.spinning : undefined} />
            </GhostIconButton>
          ) : null}
          <GhostIconButton label="Refresh analysis" disabled={refreshBusy || sitemapBusy} onClick={() => void runRefresh()}>
            <RefreshCw aria-hidden="true" size={15} className={refreshBusy ? styles.spinning : undefined} />
          </GhostIconButton>
        </div>
      </>
    );
  }

  // Conditional `above` rails: live crawl banner, batch selection bar, error alert.
  const liveRun = crawlActive && crawlMeta?.run?.status === "running" ? crawlMeta.run : null;
  const showBatchBar = activeSection === "inventory" && activeLens === "crawl" && selected.size > 0;
  const aboveContent = (liveRun || showBatchBar || currentError) ? (
    <>
      {liveRun ? (
        <div className={styles.liveBanner} role="status" aria-live="polite">
          <span className={styles.liveDot} aria-hidden="true" />
          <strong>{phaseLabels[liveRun.phase || ""] || "Crawling site"}</strong>
          <span>{liveRun.run_id || "current run"}</span>
          {liveRun.discovered_urls ? <span>· {liveRun.discovered_urls} discovered</span> : null}
          {liveRun.queued_remaining ? <span>· {liveRun.queued_remaining} queued</span> : null}
          <b>{liveRun.processed_urls || 0}{liveRun.max_urls ? ` / ${liveRun.max_urls}` : ""} URLs</b>
        </div>
      ) : null}
      {showBatchBar ? (
        <div className={styles.batchBar} role="region" aria-label="Selected URLs batch actions">
          <strong>{selected.size} selected</strong>
          <button type="button" className={styles.batchGhost} onClick={togglePageSelection} disabled={!crawlData?.rows.length}>
            {allPageSelected ? "Deselect page" : "Select current page"}
          </button>
          <button type="button" className={styles.batchGhost} onClick={() => void selectFilteredUrls()} disabled={!crawlData?.pagination.total || crawlData.pagination.total > 1_000}>
            Select filtered ({crawlData?.pagination.total ?? 0})
          </button>
          <button type="button" className={styles.batchGhost} onClick={() => setSelected(new Set())}>Clear</button>
          <button type="button" className={styles.batchPrimary} onClick={recrawlSelected} disabled={crawlRunning}>
            <RotateCcw size={13} aria-hidden="true" />
            Re-crawl selected
          </button>
        </div>
      ) : null}
      {currentError ? <p className={styles.error} role="alert">{currentError}</p> : null}
    </>
  ) : null;

  // Unified fixed footer.
  let footerBar;
  if (graphMode) {
    footerBar = (
      <>
        <div className={chrome.footerLeft} role="group" aria-label="Link graph summary">
          {graphLoading ? (
            <span className={chrome.metric}>Building {linkScope === "external" ? "external map" : "internal graph"}…</span>
          ) : graph ? (
            <>
              <span className={chrome.metric}><b>{graph.summary.pages.toLocaleString()}</b> pages</span>
              <span className={chrome.metricSeparator}>·</span>
              <span className={chrome.metric}><b>{graph.summary.edges.toLocaleString()}</b> {linkScope === "external" ? "outbound links" : "internal links"}</span>
              {linkScope === "external" ? (
                <>
                  <span className={chrome.metricSeparator}>·</span>
                  <span className={chrome.metric}><b>{graph.summary.external_domains.toLocaleString()}</b>{graph.summary.total_external_domains && graph.summary.total_external_domains > graph.summary.external_domains ? ` / ${graph.summary.total_external_domains.toLocaleString()}` : ""} domains</span>
                </>
              ) : null}
              {linkScope === "internal" && graph.summary.sitewide_edges ? (
                <>
                  <span className={chrome.metricSeparator}>·</span>
                  <span className={chrome.metric} title="Links from most crawled pages, usually navigation or footer"><b>{graph.summary.sitewide_edges}</b> sitewide</span>
                </>
              ) : null}
              {linkScope === "internal" && graph.summary.orphan_pages ? (
                <>
                  <span className={chrome.metricSeparator}>·</span>
                  <span className={chrome.metric}><b>{graph.summary.orphan_pages}</b> unreachable</span>
                </>
              ) : null}
              {graph.truncated ? (
                <>
                  <span className={chrome.metricSeparator}>·</span>
                  <span className={chrome.metric}>truncated</span>
                </>
              ) : null}
            </>
          ) : <span className={chrome.metric}>No link graph snapshot</span>}
        </div>
        <LinkGraphLegend scope={linkScope} compact mode={linkView === "map" ? "map" : "tree"} />
      </>
    );
  } else if (crawlActive) {
    footerBar = (
      <>
        <div className={chrome.footerLeft} role="group" aria-label="Crawl dataset summary">
          <span className={chrome.metric}>{runId ? `Run ${runId}` : "Latest crawl"}</span>
          <span className={chrome.metricSeparator}>·</span>
          <span className={chrome.metric}>{formatSnapshotTime(crawlData?.snapshot.generated_at || crawlMeta?.snapshot.generated_at)}</span>
          <span className={chrome.metricSeparator}>·</span>
          <span className={chrome.metric}>{crawlData ? pageLabel(offset, pageSize, crawlData.pagination.total) : "—"}</span>
          {activeCrawlDataset === "pages" && selected.size > 0 ? (
            <>
              <span className={chrome.metricSeparator}>·</span>
              <span className={chrome.metric}><b>{selected.size}</b> selected</span>
            </>
          ) : null}
        </div>
        <Pagination compact showLabel={false} offset={offset} limit={pageSize} total={crawlData?.pagination.total || 0} loading={crawlLoading} onOffsetChange={setOffset} onLimitChange={(value) => { setPageSize(value); setOffset(0); }} />
      </>
    );
  } else {
    footerBar = (
      <>
        <div className={chrome.footerLeft} role="group" aria-label="Page stage summary">
          {pageDataset === "actions" ? (
            <div className={chrome.scope} aria-label="Action stages">
              {(["now", "review", "watch", "done"] as const).map((stage) => (
                <button
                  key={stage}
                  type="button"
                  className={chrome.scopeButton}
                  data-active={group === stage ? "true" : undefined}
                  aria-pressed={group === stage}
                  title={stageMeta[stage].label}
                  onClick={() => {
                    chooseGroup(stage);
                    setPageSort("urgency");
                    setPageDirection("asc");
                    setOffset(0);
                  }}
                >
                  {stage.charAt(0).toUpperCase() + stage.slice(1)}
                  <b>{stageCounts || pageData ? summaries[stage] || 0 : "—"}</b>
                </button>
              ))}
            </div>
          ) : (
            <span className={chrome.metric}>{pageDataset === "pages" ? "SEO pages" : "Query conflicts"}</span>
          )}
          <span className={chrome.metricSeparator}>·</span>
          <span className={chrome.metric}>{pageData ? pageLabel(offset, pageSize, pageData.pagination.total) : "—"}</span>
          {sourcesNeedingRefresh ? (
            <>
              <span className={chrome.metricSeparator}>·</span>
              <span className={chrome.metric}>{sourcesNeedingRefresh} sources need refresh</span>
            </>
          ) : null}
        </div>
        <Pagination compact showLabel={false} offset={offset} limit={pageSize} total={pageData?.pagination.total || 0} loading={pageLoading} onOffsetChange={setOffset} onLimitChange={(value) => { setPageSize(value); setOffset(0); }} />
      </>
    );
  }

  const crawlTable = (
    <div className={styles.tableScroll} aria-busy={crawlLoading}>
      <TableHover>
        <table>
          <thead>
            <tr>
              {activeCrawlDataset === "pages" ? (
                <th className={styles.selectColumn}>
                  <input
                    type="checkbox"
                    aria-label="Select current page"
                    checked={allPageSelected}
                    ref={(node) => { if (node) node.indeterminate = somePageSelected; }}
                    disabled={!rowKeys.length}
                    onChange={togglePageSelection}
                  />
                </th>
              ) : null}
              {crawlTableColumns.map((column) => {
                const canSort = crawlSortableColumns[activeCrawlDataset].has(column.id);
                const active = crawlSort === column.id;
                const numeric = crawlNumericColumns.has(column.id);
                return (
                  <th key={column.id} className={numeric ? styles.numeric : undefined} aria-sort={canSort ? active ? (crawlDirection === "asc" ? "ascending" : "descending") : "none" : undefined}>
                    <span className={styles.columnHeading}>
                      {canSort ? (
                        <button type="button" className={chrome.sortButton} onClick={() => sortCrawlBy(column.id)}>
                          {column.label || column.id}
                          {active ? (crawlDirection === "asc" ? <ArrowUp aria-hidden="true" size={11} /> : <ArrowDown aria-hidden="true" size={11} />) : null}
                        </button>
                      ) : (column.label || column.id)}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {crawlLoading && !crawlData ? (
              <ProgressiveSkeletonRows columns={crawlTableColumns} />
            ) : crawlData?.rows.map((row) => {
              const children = crawlGroupingActive ? (row.locale_children || []) : [];
              const expanded = children.length > 0 && !collapsedLocaleGroups.has(row.row_key);
              const renderCrawlRow = (targetRow: TechAuditViewRow, isChild: boolean) => (
                <tr
                  key={isChild ? `child:${row.row_key}:${targetRow.row_key}` : targetRow.row_key}
                  tabIndex={0}
                  className={[selected.has(targetRow.row_key) ? styles.selectedRow : "", isChild ? styles.localeChildRow : ""].filter(Boolean).join(" ") || undefined}
                  aria-selected={activeCrawlDataset === "pages" ? selected.has(targetRow.row_key) : undefined}
                  onClick={() => openCrawlInspector(targetRow)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      openCrawlInspector(targetRow);
                    }
                  }}
                >
                  {activeCrawlDataset === "pages" ? (
                    <td className={styles.selectColumn} onClick={(event) => event.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${targetRow.url || targetRow.row_key}`}
                        checked={selected.has(targetRow.row_key)}
                        onChange={() => setSelected((current) => {
                          const next = new Set(current);
                          if (next.has(targetRow.row_key)) next.delete(targetRow.row_key);
                          else if (next.size < 1_000) next.add(targetRow.row_key);
                          return next;
                        })}
                      />
                    </td>
                  ) : null}
                  {visibleCrawlColumns.map((column, colIndex) => {
                    const numeric = crawlNumericColumns.has(column.id);
                    const classes = [column.id === "url" ? styles.urlColumn : "", numeric ? styles.numeric : ""].filter(Boolean).join(" ") || undefined;
                    const cellContent = crawlCellValue(targetRow, column, crawlGroupingActive && !isChild);
                    return (
                      <td key={column.id} className={classes} title={stringifyDash(targetRow[column.id], 400)}>
                        {colIndex === 0 && !isChild && children.length > 0 ? (
                          <span className={styles.localeParentCell}>
                            <button
                              type="button"
                              className={styles.localeExpand}
                              aria-label={expanded ? `Collapse ${children.length} localized pages` : `Expand ${children.length} localized pages`}
                              aria-expanded={expanded}
                              onClick={(event) => {
                                event.stopPropagation();
                                toggleLocaleGroup(targetRow.row_key);
                              }}
                            >
                              {expanded ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
                            </button>
                            {cellContent}
                            <span className={styles.localeGroupBadge} title={`${children.length} localized version(s) with independent data`}>
                              +{children.length}
                            </span>
                          </span>
                        ) : colIndex === 0 && (isChild || targetRow.locale) ? (
                          <span className={isChild ? styles.localeChildCell : styles.localeParentCell}>
                            {isChild ? <span className={styles.localeChildBranch} aria-hidden="true">↳</span> : null}
                            {targetRow.locale ? <span className={styles.localeBadge}>{String(targetRow.locale).toUpperCase()}</span> : null}
                            {cellContent}
                          </span>
                        ) : cellContent}
                      </td>
                    );
                  })}
                </tr>
              );
              return (
                <Fragment key={row.row_key}>
                  {renderCrawlRow(row, false)}
                  {expanded ? children.map((child) => renderCrawlRow(child, true)) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </TableHover>
      {!crawlLoading && !crawlData?.rows.length ? (
        <div className={styles.empty}>
          <Search size={22} />
          <strong>{crawlMeta?.status === "no_data" ? "No technical crawl snapshot yet." : "No crawl rows match these filters."}</strong>
          <span>{crawlMeta?.status === "no_data" ? "Run a technical crawl to inspect crawled URLs, link structure, and deterministic issues." : "Broaden your search or clear active filters."}</span>
          {activeCrawlFilters || crawlQuery ? <button type="button" className={styles.emptyButton} onClick={clearCrawlFilters}>Clear filters</button> : null}
        </div>
      ) : null}
    </div>
  );

  return (
    <section className={styles.page} aria-labelledby="pages-heading">
      <h1 id="pages-heading" className="srOnly">Pages</h1>
      {graphMode ? (
        <ProgressiveLoadingStatus loading={graphLoading} complete={Boolean(graph && !graphLoading)} label={linkScope === "external" ? "external link map" : "internal link tree"} total={graph?.summary.nodes} />
      ) : crawlActive ? (
        <ProgressiveLoadingStatus loading={crawlLoading && !currentError} complete={Boolean(crawlData && !crawlLoading)} label={activeCrawlDataset === "pages" ? "crawled URLs" : activeCrawlDataset} total={crawlData?.pagination.total} />
      ) : (
        <ProgressiveLoadingStatus loading={pageLoading && !currentError} complete={Boolean(pageData && !pageLoading)} label="page records" total={pageData?.pagination.total} />
      )}

      <WorkbenchFrame
        busy={currentBusy}
        chips={activeChips.length ? <FilterChips chips={activeChips} onClear={clearActiveFilters} /> : null}
        above={aboveContent}
        bar={dockBar}
        footer={footerBar}
      >
        {graphMode ? (
          <div className={styles.graphSurfaceWrap} aria-busy={graphLoading}>
            {graphLoading && !graph ? <div className={styles.graphLoading}>Building link graph…</div> : null}
            {graph && !graphLoading ? (
              linkView === "tree" ? (
                <LinkTree embedded data={graph} filterQuery={treeQuery} hideSitewide={hideSitewide} issuesOnly={issuesOnlyTree} expandSignal={treeExpandSignal} onOpenPage={openGraphPageInspector} />
              ) : (
                <LinkBubbleMap embedded data={graph} hideSitewide={mapHideSitewide} focusQuery={treeQuery} zoomSignal={mapZoomSignal} onZoomPercentChange={setMapZoomPercent} onOpenPage={openGraphPageInspector} />
              )
            ) : null}
            {!graphLoading && !graph && !currentError ? <div className={styles.graphLoading}>No link graph data.</div> : null}
          </div>
        ) : activeSection === "issues" ? (
          <div className={styles.issuesSplit}>
            <aside className={styles.ruleRail} aria-label="Technical issue rules">
              <div className={styles.ruleRailHeader}>
                <span>Rules</span>
                <span>{filteredRules.length}</span>
              </div>
              <div className={styles.ruleRailList}>
                <button
                  type="button"
                  className={styles.ruleItem}
                  data-active={!crawlFilters.rule_id ? "true" : undefined}
                  onClick={() => updateCrawlFilter("rule_id", "")}
                >
                  <span className={styles.ruleDot} />
                  <span className={styles.ruleMeta}>
                    <strong>All rules</strong>
                    <small>{crawlFilters.severity ? `${crawlFilters.severity} severity` : "Full register"}</small>
                  </span>
                  <span className={styles.ruleCount}>
                    {(crawlFilters.severity ? issueFacets?.severities?.[crawlFilters.severity] : issueFacets?.total)?.toLocaleString() ?? crawlData?.pagination.total ?? "—"}
                  </span>
                </button>
                {filteredRules.map((rule) => (
                  <button
                    key={rule.rule_id}
                    type="button"
                    className={styles.ruleItem}
                    data-active={crawlFilters.rule_id === rule.rule_id ? "true" : undefined}
                    onClick={() => updateCrawlFilter("rule_id", crawlFilters.rule_id === rule.rule_id ? "" : rule.rule_id)}
                  >
                    <span className={styles.ruleDot} data-severity={rule.severity} />
                    <span className={styles.ruleMeta}>
                      <strong title={rule.title}>{rule.title}</strong>
                      <small>{rule.category ? `${rule.category} · ` : ""}{rule.rule_id}</small>
                    </span>
                    <span className={styles.ruleCount}>{rule.count.toLocaleString()}</span>
                  </button>
                ))}
              </div>
            </aside>
            <div className={styles.issuesMain}>
              {selectedRuleSummary ? (
                <div className={styles.ruleGuidanceBar}>
                  <div className={styles.ruleGuidanceText}>
                    <div className={styles.ruleGuidanceTitle}>
                      <StatusPill value={selectedRuleSummary.severity} context="urgency" />
                      <strong>{selectedRuleSummary.title}</strong>
                      <span>{selectedRuleSummary.rule_id} · {selectedRuleSummary.open_count.toLocaleString()} open of {selectedRuleSummary.count.toLocaleString()}</span>
                    </div>
                    {selectedRuleSummary.remediation_guidance ? <p>{selectedRuleSummary.remediation_guidance}</p> : null}
                  </div>
                  <button type="button" className={styles.textControl} onClick={() => updateCrawlFilter("rule_id", "")}>All rules</button>
                </div>
              ) : null}
              <div className={styles.issuesMainTable}>{crawlTable}</div>
            </div>
          </div>
        ) : crawlActive ? (
          crawlTable
        ) : (
          <div className={styles.tableScroll} aria-busy={pageLoading}>
            <TableHover>
              <table>
                <thead>
                  <tr>
                    {pageTableColumns.map((column) => {
                      const help = columnHelp[column.id];
                      const canSort = pageSortableColumns[pageDataset].has(column.id);
                      const active = pageSort === column.id;
                      const numeric = pageNumericColumns.has(column.id);
                      const thClasses = [help ? styles.tooltipHeader : "", numeric ? styles.numeric : ""].filter(Boolean).join(" ") || undefined;
                      return (
                        <th className={thClasses} key={column.id} aria-sort={canSort ? active ? (pageDirection === "asc" ? "ascending" : "descending") : "none" : undefined}>
                          <span className={styles.columnHeading}>
                            {canSort ? (
                              <button type="button" className={chrome.sortButton} onClick={() => sortPageBy(column.id)}>
                                {column.label || column.id}
                                {active ? (pageDirection === "asc" ? <ArrowUp aria-hidden="true" size={11} /> : <ArrowDown aria-hidden="true" size={11} />) : null}
                              </button>
                            ) : (column.label || column.id)}
                            {help ? <HelpTooltip label={help.label}>{help.text}</HelpTooltip> : null}
                          </span>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {pageLoading && !pageData ? (
                    <ProgressiveSkeletonRows columns={pageTableColumns} />
                  ) : pageData?.rows.map((row) => {
                    const children = seoGroupingActive ? (row.locale_children || []) : [];
                    const expanded = children.length > 0 && !collapsedLocaleGroups.has(row.row_key);
                    const renderPageRow = (targetRow: PageViewRow, isChild: boolean) => (
                      <tr
                        key={isChild ? `child:${row.row_key}:${targetRow.row_key}` : targetRow.row_key}
                        tabIndex={0}
                        className={isChild ? styles.localeChildRow : undefined}
                        onClick={() => openPageInspector(targetRow)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            openPageInspector(targetRow);
                          }
                        }}
                      >
                        {visiblePageColumns.map((column, colIndex) => {
                          const numeric = pageNumericColumns.has(column.id);
                          const classes = [column.id === "url" ? styles.urlColumn : "", numeric ? styles.numeric : ""].filter(Boolean).join(" ") || undefined;
                          const cellContent = pageCellValue(targetRow, column, seoGroupingActive && !isChild);
                          return (
                            <td className={classes} key={column.id} title={stringify(targetRow[column.id], 400)}>
                              {colIndex === 0 && !isChild && children.length > 0 ? (
                                <span className={styles.localeParentCell}>
                                  <button
                                    type="button"
                                    className={styles.localeExpand}
                                    aria-label={expanded ? `Collapse ${children.length} localized pages` : `Expand ${children.length} localized pages`}
                                    aria-expanded={expanded}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      toggleLocaleGroup(targetRow.row_key);
                                    }}
                                  >
                                    {expanded ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
                                  </button>
                                  {cellContent}
                                  <span className={styles.localeGroupBadge} title={`${children.length} localized version(s) with independent data`}>
                                    +{children.length}
                                  </span>
                                </span>
                              ) : colIndex === 0 && (isChild || targetRow.locale) ? (
                                <span className={isChild ? styles.localeChildCell : styles.localeParentCell}>
                                  {isChild ? <span className={styles.localeChildBranch} aria-hidden="true">↳</span> : null}
                                  {targetRow.locale ? <span className={styles.localeBadge}>{String(targetRow.locale).toUpperCase()}</span> : null}
                                  {cellContent}
                                </span>
                              ) : cellContent}
                            </td>
                          );
                        })}
                      </tr>
                    );
                    return (
                      <Fragment key={row.row_key}>
                        {renderPageRow(row, false)}
                        {expanded ? children.map((child) => renderPageRow(child, true)) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </TableHover>
            {!pageLoading && !pageData?.rows.length ? (
              <div className={styles.empty}>
                <Search size={22} />
                <strong>{noSnapshot ? "No Pages snapshot yet." : "No work matches this view."}</strong>
                <span>{noSnapshot ? "Refresh analysis merges local GSC, content and audit evidence. Sync sitemap reads the live sitemap and seeds the page list." : pageDataset === "actions" ? "Choose another stage or refresh the analysis." : "Broaden the filters or refresh the source evidence."}</span>
                {activePageFilters || pageQuery ? <button type="button" className={styles.emptyButton} onClick={clearPageFilters}>Clear filters</button> : null}
              </div>
            ) : null}
          </div>
        )}
      </WorkbenchFrame>

      {inspector ? (
        <PageInspectorDrawer
          projectId={projectId}
          target={inspector}
          isHistoricalRun={Boolean(runId)}
          crawlRunning={crawlRunning}
          onRecrawl={onRecrawl}
          onClose={() => setInspector(null)}
          onUpdated={() => {
            onUpdated();
            void refreshCrawl();
          }}
        />
      ) : null}
    </section>
  );
}
