import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createMarkdown, createSeoChange, evaluateSeoChange, fetchFiles, fetchKeywordView, fetchMarkdown, fetchPageDetail, fetchPageView, fetchPresentationStatus, fetchReportArchive, fetchSearchUpdates, fetchSeoChanges, fetchTechAudit, fetchTechAuditDetail, fetchTechAuditGraph, fetchTechAuditView, fetchTutorial, fetchTutorials, syncSearchUpdates, updateContentStatus, updateReportStar, updateSeoChangeStatus, updateTechAuditSchedule, updateTechnicalIssueStatus } from "../api/client";
import type { FileSummary, Job, PageDetailResponse, PageViewResponse, PresentationStatus, ReportArchive, SeoChangesResponse, TechAuditData, TechAuditDetailResponse, TechAuditGraphResponse, TechAuditViewResponse, TutorialDocument, TutorialSummary, Workspace } from "../api/types";
import { AppShell } from "../components/AppShell";
import { Drawer } from "../components/Drawer";
import { Pagination, SearchField, pageLabel } from "../components/WorkbenchControls";
import { ContentWorkbenchPage } from "../features/content/ContentWorkbenchPage";
import { MarkdownPreview } from "../features/editor/MarkdownPreview";
import { KeywordsWorkbenchPage } from "../features/keywords/KeywordsWorkbenchPage";
import MarkdownOverlay from "../features/editor/MarkdownOverlay";
import { OverviewPage } from "../features/overview/OverviewPage";
import { cardDraft, ownerCardPath, OwnersPage } from "../features/owners/OwnersPage";
import { PagesWorkbenchPage } from "../features/pages/PagesWorkbenchPage";
import { ReportsPage } from "../features/reports/ReportsPage";
import { TimelinePage } from "../features/timeline/TimelinePage";
import { TutorialsPage } from "../features/tutorials/TutorialsPage";
import { LinkBubbleMap } from "../features/technical-audit/LinkGraphView";
import { WorkflowPage } from "../features/workflow/WorkflowPage";

vi.mock("../api/client", () => ({
  createMarkdown: vi.fn(),
  createSeoChange: vi.fn(),
  evaluateSeoChange: vi.fn(),
  fetchFiles: vi.fn(),
  fetchKeywordView: vi.fn(),
  fetchMarkdown: vi.fn(),
  fetchPageDetail: vi.fn(),
  fetchPageView: vi.fn(),
  fetchPresentationStatus: vi.fn(),
  fetchReportArchive: vi.fn(),
  fetchSearchUpdates: vi.fn().mockResolvedValue({ ok: true, schema_version: "search-updates-v1", collection_status: "not_collected", store_path: "context/search-updates.json", last_synced_at: "", count: 0, events: [] }),
  fetchSeoChanges: vi.fn(),
  fetchTechAudit: vi.fn(),
  fetchTechAuditDetail: vi.fn(),
  fetchTechAuditGraph: vi.fn(),
  fetchTechAuditView: vi.fn(),
  fetchTutorial: vi.fn(),
  fetchTutorials: vi.fn(),
  syncSearchUpdates: vi.fn(),
  updateContentStatus: vi.fn(),
  updateReportStar: vi.fn(),
  updateSeoChangeStatus: vi.fn(),
  updateTechAuditSchedule: vi.fn(),
  updateTechnicalIssueStatus: vi.fn(),
}));

const project = {
  id: "shop",
  path: "/tmp/shop",
  name: "Example Shop",
  url: "https://www.example.com",
  type: "shopify",
  selectable: true,
  valid_state: true,
};

describe("shared workbench controls", () => {
  it("keeps search clearing and pagination boundaries consistent", () => {
    const changeSearch = vi.fn();
    const changeOffset = vi.fn();
    render(<><SearchField label="Search records" value="desk" onChange={changeSearch} /><Pagination offset={50} limit={50} total={120} onOffsetChange={changeOffset} onLimitChange={vi.fn()} /></>);
    fireEvent.click(screen.getByRole("button", { name: "Clear search records" }));
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(changeSearch).toHaveBeenCalledWith("");
    expect(changeOffset).toHaveBeenCalledWith(100);
    expect(pageLabel(100, 50, 120)).toBe("101–120 of 120");
  });

  it("closes drawers with Escape and restores focus", async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return <><button type="button" onClick={() => setOpen(true)}>Open drawer</button>{open ? <Drawer label="Test drawer" eyebrow="Test" title="Details" onClose={() => setOpen(false)}><button type="button">Action</button></Drawer> : null}</>;
    }
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open drawer" });
    opener.focus();
    fireEvent.click(opener);
    await waitFor(() => expect(screen.getByRole("button", { name: "Close details" })).toBe(document.activeElement));
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Test drawer" })).toBeNull());
    await waitFor(() => expect(opener).toBe(document.activeElement));
  });

  it("toggles Drawer between inset side-drawer and centered dialog modes and persists preference", async () => {
    render(
      <Drawer label="Inspector" eyebrow="Detail" title="Inspect item" footer={<button type="button">Save</button>} onClose={vi.fn()}>
        <p>Body content</p>
      </Drawer>,
    );

    const dialog = await screen.findByRole("dialog", { name: "Inspector" });
    expect(dialog.getAttribute("data-mode")).toBe("drawer");
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "Switch to dialog view" }));
    expect(dialog.getAttribute("data-mode")).toBe("dialog");
    expect(window.localStorage.getItem("seo-workbench:overlay-mode")).toBe("dialog");

    fireEvent.click(within(dialog).getByRole("button", { name: "Switch to side drawer" }));
    expect(dialog.getAttribute("data-mode")).toBe("drawer");
    expect(window.localStorage.getItem("seo-workbench:overlay-mode")).toBe("drawer");
  });

  it("switches Detail panel layout from AppShell Settings", async () => {
    render(
      <AppShell
        projects={[project]}
        selectedProject="shop"
        activeView="overview"
        onProjectChange={vi.fn()}
        onNavigate={vi.fn()}
      >
        <p>Workspace</p>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const group = await screen.findByRole("radiogroup", { name: "Detail panel layout" });
    const drawerRadio = within(group).getByRole("radio", { name: /Side drawer/ });
    const dialogRadio = within(group).getByRole("radio", { name: /Centered dialog/ });
    expect(drawerRadio.getAttribute("aria-checked")).toBe("true");
    expect(dialogRadio.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(dialogRadio);
    expect(dialogRadio.getAttribute("aria-checked")).toBe("true");
    expect(window.localStorage.getItem("seo-workbench:overlay-mode")).toBe("dialog");
  });

  it("marks parent drawers as nested while a child drawer is open", async () => {
    function NestedHarness() {
      const [childOpen, setChildOpen] = useState(false);
      return (
        <Drawer label="Parent drawer" eyebrow="Parent" title="Parent" onClose={vi.fn()}>
          <button type="button" onClick={() => setChildOpen(true)}>Open child</button>
          <Drawer open={childOpen} label="Child drawer" eyebrow="Child" title="Child" onClose={() => setChildOpen(false)}>
            <p>Nested content</p>
          </Drawer>
        </Drawer>
      );
    }

    render(<NestedHarness />);
    const parent = await screen.findByRole("dialog", { name: "Parent drawer" });
    expect(parent.getAttribute("data-nested-drawer-open")).toBeNull();

    fireEvent.click(within(parent).getByRole("button", { name: "Open child" }));
    const child = await screen.findByRole("dialog", { name: "Child drawer" });
    expect(child).toBeTruthy();
    await waitFor(() => expect(parent.getAttribute("data-nested-drawer-open")).toBe("true"));

    fireEvent.click(within(child).getByRole("button", { name: "Close details" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Child drawer" })).toBeNull());
    await waitFor(() => expect(parent.getAttribute("data-nested-drawer-open")).toBeNull());
  });
});

const workspace: Workspace = {
  project_id: "shop",
  project: { name: "Example Shop", url: "https://example.com", type: "shopify" },
  evidence: {
    items: [],
    performance: { score: 71, high_variance: false, metrics: { lcp: 2200, tbt: 170, cls: 0.08 } },
    technology: {},
    channels: [],
    business: { status: "not_collected", windows: {} },
    diff: {},
  },
  changes: {
    count: 1,
    due: 1,
    counts: { shipped: 1 },
    items: [{ id: "chg-1", status: "shipped", change_type: "content", changed_at: "2026-07-01", review_date: "2026-07-29", hypothesis: "Improve qualified clicks", urls: ["https://example.com/page"], classification: "winning" }],
  },
  content: {
    items: [],
    counts: {},
    due_for_indexing: { count: 0, urls: [], items: [] },
    ops: { schema_version: "content-ops-v1", generated_at: "2026-07-29T00:00:00Z", actions: [] },
    portfolio: {
      collection_status: "ok",
      count: 1,
      counts: { refresh: 1 },
      statistics: {
        click_change_decomposition: { observed_click_change: -12, exposure_effect: 8, ctr_effect: -20 },
        query_portfolio: { current: { effective_queries: 18.4, hhi: .31, top_5_impression_share: .52 }, previous: { effective_queries: 17.1, hhi: .34, top_5_impression_share: .55 }, new_queries: 12, stable_queries: 44, lost_queries: 7 },
        ranking_opportunity: { positions_4_20_impressions: 3400 },
        commercial_value: { revenue_hhi: .42 },
      },
      items: [{ id: "rec1", title: "Refresh this guide", url: "https://example.com/guide", decision: "refresh", recommendation: "Refresh intent coverage" }],
    },
  },
  recent_files: [],
};

const tutorialSummaries: TutorialSummary[] = [
  { slug: "seo-foundations", title: "SEO 基础知识与证据模型", description: "Evidence", category: "Foundations", source: "guides/SEO基础知识与证据模型.md" },
  { slug: "growth-diagnosis", title: "SEO 增长诊断与拆解", description: "Growth", category: "Foundations", source: "guides/SEO增长诊断与拆解.md" },
];

const tutorialDocuments: Record<string, TutorialDocument> = {
  "seo-foundations": { ...tutorialSummaries[0], content: "# Foundations\n\n[Growth](SEO增长诊断与拆解.md)", revision: "one", modified_at: "2026-07-18T00:00:00Z" },
  "growth-diagnosis": { ...tutorialSummaries[1], content: "# Growth diagnosis", revision: "two", modified_at: "2026-07-18T00:00:00Z" },
};

const contentFiles: FileSummary[] = [
  { path: "content/briefs/rec1.md", name: "rec1.md", size: 1200, modified_at: "2026-07-29T00:00:00Z" },
  { path: "content/reports/daily.md", name: "daily.md", size: 900, modified_at: "2026-07-29T00:00:00Z" },
];

const reportArchive: ReportArchive = {
  reports_dir: "reports",
  weekly: [
    {
      path: "reports/2026_week_34_work_done.md",
      year: 2026,
      week: 34,
      name: "2026_week_34_work_done.md",
      title: "Store 周报 · 2026 Week 34（08-17 → 08-23）",
      start: "08-17",
      end: "08-23",
      modified_at: "2026-08-18T00:00:00Z",
      size: 900,
      checked: 2,
      total: 3,
      carry_over: 1,
      inherited_from: [33],
      follow_ups: [{ date: "2026-09-11", text: "Cable Hub 变更效果评估", title: "Cable Hub 变更效果评估", detail: "待评估" }],
      linked_reports: ["reports/20260817_tech_theme-fix-handoff.md"],
      starred: false,
    },
  ],
  sub_reports: [
    { path: "reports/20260817_tech_theme-fix-handoff.md", date: "20260817", category: "tech", topic: "theme-fix-handoff", title: "Theme Fix Handoff", modified_at: "2026-08-17T00:00:00Z", size: 800, starred: false },
  ],
  categories: {
    tech: [{ path: "reports/20260817_tech_theme-fix-handoff.md", date: "20260817", category: "tech", topic: "theme-fix-handoff", title: "Theme Fix Handoff", modified_at: "2026-08-17T00:00:00Z", size: 800, starred: false }],
  },
  latest_week: { year: 2026, week: 34 },
  filters: { query: "", category: "", year: null, month: null },
  progress: {
    follow_ups: [
      { date: "2026-08-01", text: "旧遗留项", title: "旧遗留项", detail: "待复核", year: 2026, week: 33, path: "reports/2026_week_33_work_done.md", state: "overdue", is_latest: false },
      { date: "2026-09-11", text: "Cable Hub 变更效果评估", title: "Cable Hub 变更效果评估", detail: "待评估", year: 2026, week: 34, path: "reports/2026_week_34_work_done.md", state: "future", is_latest: true },
    ],
    overdue: 1,
    latest_overdue: 0,
    historical_overdue: 1,
    upcoming: 0,
    carried_over_tracks: [
      { task: "cablehub变更效果评估", label: "Cable Hub 变更效果评估", entries: [{ year: 2026, week: 33, path: "reports/2026_week_33_work_done.md" }, { year: 2026, week: 34, path: "reports/2026_week_34_work_done.md" }], spans: 2 },
    ],
  },
};

const presentationStatus: PresentationStatus = {
  schema_version: "seo-presentation-v1",
  status: "ready_with_warnings",
  ready: true,
  report_date: "2026-08-28",
  target_week: { year: 2026, week: 35 },
  max_statistics_age_hours: 72,
  statistics: { status: "partial", completed_at: "2026-08-28T06:00:00Z", age_hours: 2, common_finalized_end_date: "2026-08-26" },
  checks: [{ code: "statistics_fresh", label: "Statistics freshness", passed: true, required: true, detail: "completed 2h ago" }],
  warnings: ["business measurement regime changed inside the comparison range"],
  artifact: { path: "reports/presentations/2026_week_35.pdf", size: 48000, generated_at: "2026-08-28T08:00:00Z", week: { year: 2026, week: 35 } },
};

const seoChanges: SeoChangesResponse = {
  schema_version: "seo-change-list-v1",
  collection_status: "ok",
  count: 2,
  changes: [
    { id: "chg-2", changed_at: "2026-08-19", review_date: "2026-09-16", status: "shipped", change_type: "metadata", urls: ["https://example.com/products/desk"], hypothesis: "Improve the product title", expected_metrics: ["ctr", "clicks"], note: "Updated title and description", updates: [] },
    { id: "chg-1", changed_at: "2026-08-01", review_date: "2026-08-29", status: "reviewed", change_type: "content", urls: ["https://example.com/guide"], hypothesis: "Expand the guide", expected_metrics: ["clicks"], note: "Evidence checked", updates: [{ updated_at: "2026-08-20T00:00:00Z", status: "reviewed", note: "Reviewed evidence" }] },
  ],
};

const contentWorkspace: Workspace = {
  ...workspace,
  content: {
    ...workspace.content,
    items: [
      { id: "rec1", status: "approved", title: "Ready Post", slug: "ready-post", target_keyword: "desk shelf", word_count: 860, scheduled_at: "2026-08-01T00:00:00Z", live_url: "https://example.com/blogs/articles/ready-post", warnings: [{ code: "images", message: "Resolve image refs" }] },
      { id: "rec2", status: "review", title: "Review Post", slug: "review-post", review_thread_id: "om_1" },
    ],
    counts: { approved: 1, review: 1 },
    due_for_indexing: { count: 1, urls: ["https://example.com/blogs/articles/ready-post"], items: [] },
    ops: {
      schema_version: "content-ops-v1",
      generated_at: "2026-07-29T00:00:00Z",
      actions: [
        { id: "review_digest", cadence: "every_30m", due: true, count: 1, command: "content review-digest", items: [] },
        { id: "gsc_inspect", cadence: "daily", due: true, count: 1, command: "gsc inspect --limit <n>", items: [] },
        { id: "content_report", cadence: "daily", due: true, count: 2, command: "content report --period daily", items: [] },
      ],
    },
  },
  recent_files: contentFiles,
};

const techAudit: TechAuditData = {
  status: "ready",
  snapshot: { generated_at: "2026-08-03T00:00:00Z", collection_status: "ok" },
  history: [
    { run_id: "run-2", kind: "tech-audit", status: "ok", collection_status: "ok", generated_at: "2026-08-03T00:00:00Z", active: false, snapshot_available: true },
    { run_id: "run-1", kind: "tech-audit", status: "ok", collection_status: "ok", generated_at: "2026-08-02T00:00:00Z", active: false, snapshot_available: true },
  ],
  run: null,
  summary: { pages: 18, issues: 4, four_oh_four: 2, successful_pages: 16, crawled_pages: 18, discovered_unique: 21, queued_remaining: 3, continuation_available: true },
  schedule: { enabled: true, every_minutes: 60, notify_role: "seo", profile: "seo-profile", next_run_at: "2026-08-03T01:00:00Z" },
  last_recrawl: null,
  pages: [
    { page_id: "page-1", url: "https://example.com/missing", final_url: "https://example.com/missing", status_code: 404, indexability: { status: "unknown", indexable: null }, title: "", meta_description: "", meta_keywords: "", h1: [], h2: [], inlink_count: 3, crawl_depth: 1, response_time_ms: 20, response_size: 100, issue_ids: ["HTTP_4XX"], priority: 65, last_recrawl_at: null, last_recrawl_status: null },
    { page_id: "page-2", url: "https://example.com/old", final_url: "https://example.com/old", status_code: 404, indexability: { status: "unknown", indexable: null }, title: "Old", meta_description: "", meta_keywords: "", h1: [], h2: [], inlink_count: 0, crawl_depth: 2, response_time_ms: 20, response_size: 100, issue_ids: ["HTTP_4XX"], priority: 20, last_recrawl_at: null, last_recrawl_status: null },
  ],
  pagination: { offset: 0, limit: 500, total: 2 },
};

const viewerPages: TechAuditViewResponse = {
  ok: true,
  dataset: "pages",
  snapshot: techAudit.snapshot,
  columns: [
    { id: "url", label: "URL", default: true },
    { id: "status_code", label: "Status", default: true },
    { id: "title", label: "Title", default: true },
  ],
  rows: [
    { row_key: "https://example.com/missing", url: "https://example.com/missing", status_code: 404, title: "", indexability: { status: "unknown" } },
    { row_key: "https://example.com/old", url: "https://example.com/old", status_code: 404, title: "Old", indexability: { status: "unknown" } },
  ],
  pagination: { offset: 0, limit: 50, total: 2 },
};

const viewerLinks: TechAuditViewResponse = { ...viewerPages, dataset: "links", columns: [{ id: "url", label: "URL", default: true }, { id: "crawled", label: "Crawled", default: true }], rows: [{ row_key: "https://help.example.com/", url: "https://help.example.com/", crawled: true }], pagination: { offset: 0, limit: 50, total: 1 } };
const viewerIssues: TechAuditViewResponse = {
  ...viewerPages,
  dataset: "issues",
  columns: [{ id: "rule_id", label: "Rule", default: true }, { id: "severity", label: "Severity", default: true }, { id: "url", label: "URL", default: true }],
  rows: [{ row_key: "fingerprint-1", fingerprint: "fp-issue-1", url: "https://example.com/missing", rule_id: "HTTP_4XX", severity: "high", workflow_status: "open", owner: "" }],
  pagination: { offset: 0, limit: 50, total: 1 },
  facets: {
    total: 1,
    severities: { critical: 0, high: 1, medium: 0, low: 0 },
    templates: ["other"],
    categories: ["status"],
    workflow_statuses: { open: 1 },
    rules: [{ rule_id: "HTTP_4XX", title: "HTTP 4xx client error", severity: "high", category: "status", count: 1, open_count: 1, remediation_guidance: "Fix or redirect 404 URLs." }],
  },
};

const internalGraphNodes = [
  { id: "https://example.com/", url: "https://example.com/", type: "page" as const, crawled: true, status_code: 200, indexability: { status: "indexable", indexable: true }, crawl_depth: 0, inlink_count: 0, outlink_count: 2, internal_link_count: 2, external_link_count: 0, title: "Home" },
  { id: "https://example.com/guide", url: "https://example.com/guide", type: "page" as const, crawled: true, status_code: 200, indexability: { status: "indexable", indexable: true }, crawl_depth: 1, inlink_count: 1, outlink_count: 0, internal_link_count: 0, external_link_count: 0, title: "Guide" },
  { id: "https://example.com/missing", url: "https://example.com/missing", type: "page" as const, crawled: true, status_code: 404, indexability: { status: "unknown", indexable: null }, crawl_depth: 1, inlink_count: 1, outlink_count: 0, internal_link_count: 0, external_link_count: 0, title: "" },
];
const internalGraphEdges = [
  { source: "https://example.com/", target: "https://example.com/guide", count: 1, anchor_texts: ["Guide"], rel: [], urls: [] },
  { source: "https://example.com/", target: "https://example.com/missing", count: 1, anchor_texts: ["Missing"], rel: [], urls: [] },
];
const viewerGraph: TechAuditGraphResponse = {
  ok: true,
  scope: "internal",
  snapshot: {},
  root: "https://example.com/",
  nodes: internalGraphNodes,
  edges: internalGraphEdges,
  summary: { nodes: 3, edges: 2, pages: 3, external_domains: 0, orphan_pages: 0, orphan_examples: [], reachable_pages: 3 },
  truncated: false,
};
const viewerExternalGraph: TechAuditGraphResponse = {
  ok: true,
  scope: "external",
  snapshot: {},
  root: "https://example.com/",
  nodes: [
    { ...internalGraphNodes[0], external_link_count: 2 },
    { id: "domain:facebook.com", url: "https://facebook.com", label: "facebook.com", type: "external_domain", crawled: false, status_code: null, indexability: { status: "not_crawled", indexable: null }, crawl_depth: null, inlink_count: 0, outlink_count: 0, internal_link_count: 0, external_link_count: 0, external_url_count: 2, source_page_count: 1, title: "" },
  ],
  edges: [{ source: "https://example.com/", target: "domain:facebook.com", count: 2, anchor_texts: ["Facebook"], rel: [], urls: ["https://facebook.com/example", "https://facebook.com/other"] }],
  summary: { nodes: 2, edges: 1, pages: 1, external_domains: 1 },
  truncated: false,
};
const viewerDetail: TechAuditDetailResponse = { ok: true, dataset: "pages", row: { row_key: "https://example.com/missing", url: "https://example.com/missing", title: "Missing", status_code: 404, h1: ["Primary heading"], h2: ["Supporting heading"] }, issues: [{ rule_id: "HTTP_4XX", severity: "high", url: "https://example.com/missing", evidence: { status_code: 404 }, remediation_guidance: "Restore URL" }, { rule_id: "HTTP_4XX", severity: "high", url: "https://example.com/old", evidence: { status_code: 404 }, remediation_guidance: "Restore URL" }, { rule_id: "META_TITLE_MISSING", severity: "medium", url: "https://example.com/untitled", evidence: { title: "" }, remediation_guidance: "Add a title" }], recrawl: null, diff: { comparable: true, changes: [], warnings: [] } };

const pageView: PageViewResponse = {
  ok: true,
  dataset: "actions",
  columns: [{ id: "urgency", label: "Urgency", default: true }, { id: "title", label: "Action", default: true }, { id: "url", label: "URL", default: true }],
  rows: [{ row_key: "portfolio:https://example.com/page", source: "portfolio", source_id: "https://example.com/page", group: "now", urgency: "high", title: "Refresh guide", url: "https://example.com/page", status: "refresh", reason: "Refresh intent coverage.", target_view: "#/pages" }],
  pagination: { offset: 0, limit: 50, total: 1 },
  summary: { groups: { now: 1, review: 2, watch: 3 }, sources: { portfolio: 1 }, pages: 10, query_conflicts: 2 },
  sources: { portfolio: { status: "ok", generated_at: "2026-08-09T00:00:00Z" }, gsc: { status: "ok", generated_at: "2026-08-09T00:00:00Z" }, technical: { status: "not_collected" } },
};
const pageDetail: PageDetailResponse = { ok: true, dataset: "actions", row: pageView.rows[0], page: { row_key: "https://example.com/page", url: "https://example.com/page", title: "Refresh guide", page_type: "article", sources: { gsc_current: true, gsc_previous: true, technical: true, content: false }, metrics: { previous: { clicks: 4, impressions: 100, ctr: .04, position: 8.5 }, current: { clicks: 5, impressions: 120, ctr: .041667, position: 7.9 }, delta: { clicks: { absolute: 1, relative: .25 }, impressions: { absolute: 20, relative: .2 }, ctr: { absolute: .001667, relative: .041675 }, position: { absolute: -.6, relative: -.070588 } } }, statistics: { click_change_decomposition: { observed_click_change: 1, exposure_effect: 2.2, ctr_effect: -1.2, top_drivers: [{ query: "desk cable management", url: "https://example.com/page", click_change: 1, exposure_effect: 2.2, ctr_effect: -1.2 }] }, query_portfolio: { current: { observed_query_count: 8, effective_queries: 4.5 }, new_queries: 3, stable_queries: 5, lost_queries: 2 }, ranking_opportunity: { positions_4_20_impressions: 96, current_impression_share: { top_3: .2 } }, commercial_value: { quadrant: "grow", revenue_share: .35 } }, top_queries: [{ query: "desk cable management", clicks: 3, impressions: 80, ctr: .0375, position: 6.2 }], multiple_page_queries: [{ query: "cable tray", owner_count: 2, total_impressions: 140, ownership: { hhi: .54, primary_owner_share: .642857 }, owners: [{ url: "https://example.com/page", impressions: 90 }, { url: "https://example.com/other", impressions: 50 }] }], technical: { status_code: 200, indexability: { status: "indexable", indexable: true }, canonical: "https://example.com/page", h1: ["Cable management guide"], issue_count: 2, crawl_depth: 2, inlink_count: 14, outlink_count: 8, response_time_ms: 240 } }, sources: pageView.sources };
pageDetail.internal_link_candidates = { status: "ok", reason: "Manual implementation and verification required.", rows: [{ source_url: "https://example.com/page", target_url: "https://example.com/products/desk", anchor_candidates: ["standing desk", "desk"], already_linked: false, cluster_ref: "desk-cluster", reason: "Same mapped keyword cluster." }] };

beforeEach(() => {
  vi.mocked(fetchFiles).mockResolvedValue(contentFiles);
  vi.mocked(fetchReportArchive).mockResolvedValue(reportArchive);
  vi.mocked(fetchPresentationStatus).mockResolvedValue(presentationStatus);
  vi.mocked(fetchSeoChanges).mockResolvedValue(seoChanges);
  vi.mocked(fetchMarkdown).mockResolvedValue({ path: "reports/2026_week_34_work_done.md", content: "# Week 34\n\n## 速览\n\n- [x] 完成", revision: "r1", modified_at: "2026-08-18T00:00:00Z", starred: false });
  vi.mocked(fetchPageView).mockImplementation(async (_projectId, params) => ({ ...pageView, dataset: params.dataset, columns: params.dataset === "actions" ? pageView.columns : [{ id: params.dataset === "pages" ? "title" : "query", label: params.dataset === "pages" ? "Page" : "Query", default: true }], rows: params.dataset === "actions" ? pageView.rows : [] }));
  vi.mocked(fetchPageDetail).mockResolvedValue(pageDetail);
  vi.mocked(createSeoChange).mockResolvedValue({ ok: true });
  vi.mocked(evaluateSeoChange).mockResolvedValue({ report: { classification: "winning" } });
  vi.mocked(updateContentStatus).mockResolvedValue({ item: { id: "content-1", status: "indexed" }, queue: contentWorkspace.content });
  vi.mocked(updateReportStar).mockImplementation(async (_projectId, path, starred) => ({ path, starred }));
  vi.mocked(updateSeoChangeStatus).mockResolvedValue({ ok: true });
  vi.mocked(updateTechnicalIssueStatus).mockResolvedValue({ ok: true });
  vi.mocked(fetchTutorials).mockResolvedValue(tutorialSummaries);
  vi.mocked(fetchTutorial).mockImplementation(async (slug) => tutorialDocuments[slug]);
  vi.mocked(fetchTechAudit).mockResolvedValue(techAudit);
  vi.mocked(fetchTechAuditView).mockImplementation(async (_projectId, params) => params.dataset === "pages" ? viewerPages : params.dataset === "links" ? viewerLinks : viewerIssues);
  vi.mocked(fetchTechAuditGraph).mockImplementation(async (_projectId, params) => params.scope === "external" ? viewerExternalGraph : viewerGraph);
  vi.mocked(fetchTechAuditDetail).mockResolvedValue(viewerDetail);
  vi.mocked(updateTechAuditSchedule).mockResolvedValue(techAudit.schedule);
});

describe("workbench frontend", () => {
  it("renders project navigation and routes button clicks", () => {    const navigate = vi.fn();
    render(<AppShell projects={[project]} selectedProject="shop" activeView="overview" onProjectChange={vi.fn()} onNavigate={navigate}><p>Workspace</p></AppShell>);
    expect(screen.getAllByText("Example Shop").length).toBeGreaterThan(0);
    expect(screen.getAllByText("example.com").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Files" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Workspace" })).toBeNull();
    const connections = screen.getAllByRole("button", { name: /Connections/i })[0];
    const methods = screen.getAllByRole("button", { name: /Methods/i })[0];
    expect(connections.compareDocumentPosition(methods) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const timeline = screen.getAllByRole("button", { name: "Timeline" })[0];
    const pages = screen.getAllByRole("button", { name: /Pages/i })[0];
    const owners = screen.getAllByRole("button", { name: /Owners/i })[0];
    expect(timeline.compareDocumentPosition(pages) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pages.compareDocumentPosition(owners) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(methods);
    expect(navigate).toHaveBeenCalledWith("workflow");
    fireEvent.click(screen.getAllByRole("button", { name: "Timeline" })[0]);
    expect(navigate).toHaveBeenCalledWith("timeline");
    fireEvent.click(screen.getAllByRole("button", { name: /Keywords/i })[0]);
    expect(navigate).toHaveBeenCalledWith("keywords");
    fireEvent.click(screen.getAllByRole("button", { name: /Owners/i })[0]);
    expect(navigate).toHaveBeenCalledWith("owners");
    fireEvent.click(screen.getAllByRole("button", { name: /Pages/i })[0]);
    expect(navigate).toHaveBeenCalledWith("pages");
    fireEvent.click(screen.getAllByRole("button", { name: /Link building/i })[0]);
    expect(navigate).toHaveBeenCalledWith("link-building");
    fireEvent.click(screen.getAllByRole("button", { name: /Connections/i })[0]);
    expect(navigate).toHaveBeenCalledWith("integrations");
    fireEvent.click(screen.getAllByRole("button", { name: /Guides/i })[0]);
    expect(navigate).toHaveBeenCalledWith("tutorials");
    expect(screen.queryByRole("button", { name: "Run audit" })).toBeNull();
  });

  it("filters navigation from sidebar search and collapses to an icon rail", () => {
    render(<AppShell projects={[project]} selectedProject="shop" activeView="overview" onProjectChange={vi.fn()} onNavigate={vi.fn()}><p>Workspace</p></AppShell>);
    const sidebar = within(screen.getByLabelText("Workbench navigation"));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search navigation" }), { target: { value: "audit" } });
    expect(sidebar.getByRole("button", { name: "Audit" })).toBeTruthy();
    expect(sidebar.queryByRole("button", { name: "Keywords" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(screen.queryByRole("searchbox", { name: "Search navigation" })).toBeNull();
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));
  });

  it("opens settings to switch the project", () => {
    const change = vi.fn();
    const other = { ...project, id: "other", name: "Other Shop", url: "https://other.example.com" };
    render(<AppShell projects={[project, other]} selectedProject="shop" activeView="overview" onProjectChange={change} onNavigate={vi.fn()}><p>Workspace</p></AppShell>);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const dialog = screen.getByRole("dialog", { name: "Settings" });
    fireEvent.click(within(dialog).getByRole("radio", { name: /Other Shop/ }));
    expect(change).toHaveBeenCalledWith("other");
  });

  it("opens Audit directly on the schedule without a subnavigation", () => {
    const navigate = vi.fn();
    render(<AppShell projects={[project]} selectedProject="shop" activeView="audits" activeAuditSection="automation" onProjectChange={vi.fn()} onNavigate={navigate}><p>Workspace</p></AppShell>);
    const audit = screen.getByRole("button", { name: "Audit" });
    expect(audit.getAttribute("aria-current")).toBe("page");
    expect(audit.getAttribute("aria-expanded")).toBeNull();
    expect(screen.queryByRole("button", { name: "Summary" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Schedule" })).toBeNull();
    expect(screen.queryByRole("button", { name: "URL inventory" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Crawl explorer" })).toBeNull();
    fireEvent.click(audit);
    expect(navigate).toHaveBeenCalledWith("audits");
  });

  it("renders Connections sections with the shared expandable subnavigation", () => {
    const navigate = vi.fn();
    const section = vi.fn();
    render(<AppShell projects={[project]} selectedProject="shop" activeView="integrations" activeConnectionSection="optional" onConnectionSectionChange={section} onProjectChange={vi.fn()} onNavigate={navigate}><p>Workspace</p></AppShell>);
    expect(screen.getByRole("button", { name: "Optional providers" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByRole("button", { name: "Core sources" }));
    expect(navigate).toHaveBeenCalledWith("integrations");
    expect(section).toHaveBeenCalledWith("core");
  });

  it("renders expandable keyword subnavigation", () => {
    const navigate = vi.fn();
    const section = vi.fn();
    render(<AppShell projects={[project]} selectedProject="shop" activeView="keywords" activeKeywordSection="clusters" onKeywordSectionChange={section} onProjectChange={vi.fn()} onNavigate={navigate}><p>Workspace</p></AppShell>);
    expect(screen.getByRole("button", { name: "Clusters" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByRole("button", { name: "Research" }));
    expect(navigate).toHaveBeenCalledWith("keywords");
    expect(section).toHaveBeenCalledWith("research");
  });

  it("renders the Pages workspace with Actions, Inventory, Links, and Issues subnavigation", () => {
    const navigate = vi.fn();
    const section = vi.fn();
    render(<AppShell projects={[project]} selectedProject="shop" activeView="pages" activePageSection="links" onPageSectionChange={section} onProjectChange={vi.fn()} onNavigate={navigate}><p>Workspace</p></AppShell>);
    expect(screen.getByRole("button", { name: "Links" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("button", { name: "Actions" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Inventory" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Pages" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Issues" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Issues" }));
    expect(navigate).toHaveBeenCalledWith("pages");
    expect(section).toHaveBeenCalledWith("issues");
  });

  it("renders Content sections with the shared expandable subnavigation", () => {
    const navigate = vi.fn();
    const section = vi.fn();
    render(<AppShell projects={[project]} selectedProject="shop" activeView="content" activeContentSection="brief" onContentSectionChange={section} onProjectChange={vi.fn()} onNavigate={navigate}><p>Workspace</p></AppShell>);
    expect(screen.getByRole("button", { name: "Brief" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByRole("button", { name: "Produce" }));
    expect(navigate).toHaveBeenCalledWith("content");
    expect(section).toHaveBeenCalledWith("produce");
  });

  it("keeps the audit schedule reachable after navigating away", () => {
    const { rerender } = render(<AppShell projects={[project]} selectedProject="shop" activeView="audits" activeAuditSection="automation" onProjectChange={vi.fn()} onNavigate={vi.fn()}><p>Workspace</p></AppShell>);
    rerender(<AppShell projects={[project]} selectedProject="shop" activeView="pages" activeAuditSection="automation" onProjectChange={vi.fn()} onNavigate={vi.fn()}><p>Workspace</p></AppShell>);
    expect(screen.getAllByRole("button", { name: "Audit" })[0].getAttribute("aria-expanded")).toBeNull();
    expect(screen.queryByRole("button", { name: "Summary" })).toBeNull();
  });

  it("keeps collapsed expandable tabs single-icon aligned and opens a subtab flyout", async () => {
    const navigate = vi.fn();
    const section = vi.fn();
    render(
      <AppShell
        projects={[project]}
        selectedProject="shop"
        activeView="pages"
        activePageSection="actions"
        onPageSectionChange={section}
        onProjectChange={vi.fn()}
        onNavigate={navigate}
      >
        <p>Workspace</p>
      </AppShell>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));

    const sidebar = within(screen.getByLabelText("Workbench navigation"));
    const pagesBtn = sidebar.getByRole("button", { name: "Pages" });
    expect(pagesBtn.getAttribute("aria-current")).toBe("page");
    for (const label of ["Pages", "Keywords", "Content", "Reports", "Connections"]) {
      expect(sidebar.getByRole("button", { name: label }).querySelectorAll("svg")).toHaveLength(1);
    }

    fireEvent.pointerDown(pagesBtn, { button: 0, ctrlKey: false });
    fireEvent.click(pagesBtn);
    const linksItem = await screen.findByRole("menuitem", { name: "Links" });
    fireEvent.click(linksItem);
    expect(navigate).toHaveBeenCalledWith("pages");
    expect(section).toHaveBeenCalledWith("links");
    expect(sidebar.getByRole("button", { name: "Expand sidebar" })).toBeTruthy();
  });

  it("offers capabilities independently of stored state", () => {
    const onOpenActions = vi.fn();
    const onOpenKeywords = vi.fn();
    render(<WorkflowPage onOpenActions={onOpenActions} onOpenKeywords={onOpenKeywords} />);
    fireEvent.click(screen.getByRole("button", { name: "Run audit evidence" }));
    expect(onOpenActions).toHaveBeenCalledOnce();
    expect(screen.queryByText("Collect evidence")).toBeNull();
    expect(screen.getAllByText("Available when relevant").length).toBeGreaterThan(0);
    expect(screen.queryByText("Next handoff")).toBeNull();
    expect(screen.queryByText("Workflow complete")).toBeNull();
    expect(screen.getByText("Map demand and ownership")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("link", { name: "Open Keywords" })[0]);
    expect(onOpenKeywords).toHaveBeenCalledOnce();
  });

  it("explains content production without turning the map into a queue", () => {
    const onOpenContent = vi.fn();
    render(<WorkflowPage onOpenContent={onOpenContent} />);
    expect(screen.getAllByText("Create or improve the page").length).toBeGreaterThan(0);
    expect(screen.getByText("Write or improve the content")).toBeTruthy();
    expect(screen.queryByText("Review content queue")).toBeNull();
    fireEvent.click(screen.getAllByRole("link", { name: "Open Content" })[0]);
    expect(onOpenContent).toHaveBeenCalledOnce();
  });

  it("does not prescribe or mutate a step", () => {
    render(<WorkflowPage />);
    expect(screen.queryByRole("button", { name: "Mark done" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
    expect(screen.queryByText("Next handoff")).toBeNull();
    expect(screen.getByText("Create or improve the page")).toBeTruthy();
    expect(screen.getByText("Validate the technical foundation")).toBeTruthy();
  });

  it("shows recorded SEO change outcomes", () => {
    const navigatePages = vi.fn();
    render(<OverviewPage workspace={workspace} updatedPaths={{}} onNavigateWorkflow={vi.fn()} onNavigatePages={navigatePages} onOpenFile={vi.fn()} />);
    expect(screen.getByText("SEO change outcomes")).toBeTruthy();
    expect(screen.queryByText("Next action")).toBeNull();
    expect(screen.queryByText("Workflow complete")).toBeNull();
    expect(screen.getByText("Improve qualified clicks")).toBeTruthy();
    expect(screen.getByText("winning")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open outcome reviews" }));
    expect(navigatePages).toHaveBeenCalledWith({ group: "review", source: "change" });
  });

  it("makes the overview purpose clear", () => {
    render(<OverviewPage workspace={workspace} updatedPaths={{}} onNavigateWorkflow={vi.fn()} onNavigatePages={vi.fn()} onOpenFile={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Project health" })).toBeTruthy();
    expect(screen.queryByText(/focused view of performance/)).toBeNull();
    expect(screen.queryByText("Evidence snapshot")).toBeNull();
    expect(screen.queryByRole("button", { name: /Evidence ready/ })).toBeNull();
    expect(screen.getAllByText("Watch closely").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Performance").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("group").length).toBeGreaterThan(0);
  });

  it("shows full-site page portfolio decisions", () => {
    const navigatePages = vi.fn();
    render(<OverviewPage workspace={workspace} updatedPaths={{}} onNavigateWorkflow={vi.fn()} onNavigatePages={navigatePages} onOpenFile={vi.fn()} />);
    expect(screen.getByText("Page portfolio")).toBeTruthy();
    expect(screen.getByText("Statistical guidance")).toBeTruthy();
    expect(screen.getByText("Effective queries")).toBeTruthy();
    expect(screen.getByText("Query concentration")).toBeTruthy();
    expect(screen.getByText("Top-5 query share")).toBeTruthy();
    expect(screen.getByText("0.31 → 0.34")).toBeTruthy();
    expect(screen.getByText("52.0% → 55.0%")).toBeTruthy();
    expect(screen.getByText("Verified technical effects")).toBeTruthy();
    expect(screen.getByText("Refresh this guide")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open page actions" }));
    expect(navigatePages).toHaveBeenCalledWith({ group: "now", source: "portfolio" });
  });

  it("opens the Pages Actions workspace on Now and drills into the 360 Page inspector", async () => {
    const refresh = vi.fn().mockResolvedValue(undefined);
    render(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} section="actions" onRefresh={refresh} onUpdated={vi.fn()} />);
    expect(await screen.findByRole("heading", { name: "Pages" })).toBeTruthy();
    expect(await screen.findByText("Refresh guide")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Action source" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Help: Actions" })).toBeTruthy();
    expect(fetchPageView).toHaveBeenCalledWith("shop", expect.objectContaining({ dataset: "actions", group: "now" }));
    fireEvent.click(screen.getByRole("button", { name: "Page evidence sources" }));
    expect(screen.getByText("not collected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Page evidence sources" }));
    fireEvent.click(screen.getByText("Refresh guide"));
    const dialog = await screen.findByRole("dialog", { name: "Page inspector" });
    expect(dialog).toBeTruthy();
    expect(within(screen.getByRole("table", { name: "Search and business performance comparison" })).getByText("120")).toBeTruthy();
    expect(within(screen.getByRole("table", { name: "Observed click change drivers" })).getByText("desk cable management")).toBeTruthy();
    expect(screen.getByText("Position 4–20 impressions")).toBeTruthy();
    expect(screen.getByText("CTR benchmark q-value")).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("tab", { name: /Queries & Links/ }));
    expect(within(screen.getByRole("table", { name: "Top query performance" })).getByText("desk cable management")).toBeTruthy();
    expect(within(screen.getByRole("table", { name: "Top query performance" })).getByRole("link", { name: "desk cable management" }).getAttribute("href")).toContain("#/keywords/pool?q=desk+cable+management");
    expect(screen.getByText(/primary 64.3%/)).toBeTruthy();
    expect(within(screen.getByRole("table", { name: "Internal link candidates" })).getByText("standing desk · desk")).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("tab", { name: /Technical/ }));
    expect(within(dialog).getByRole("heading", { name: "Heading outline" })).toBeTruthy();
    expect(within(dialog).getByText("Primary heading")).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("tab", { name: "History" }));
    expect((screen.getByRole("combobox", { name: "Change type" }) as HTMLSelectElement).value).toBe("internal_links");
    fireEvent.change(screen.getByPlaceholderText("What result do you expect, and why?"), { target: { value: "A clearer page will improve qualified clicks." } });
    fireEvent.click(screen.getByRole("button", { name: "Record change" }));
    await waitFor(() => expect(createSeoChange).toHaveBeenCalledWith("shop", expect.objectContaining({ urls: ["https://example.com/page"], change_type: "internal_links", hypothesis: "A clearer page will improve qualified clicks.", metrics: ["clicks", "position"] })));
    fireEvent.click(screen.getByRole("button", { name: "Refresh analysis" }));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("switches Inventory between SEO, Crawl, and Conflicts lenses", async () => {
    const onLensChange = vi.fn();
    render(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} section="inventory" inventoryLens="crawl" onInventoryLensChange={onLensChange} onRefresh={vi.fn()} onUpdated={vi.fn()} />);
    const tabs = await screen.findByRole("tablist", { name: "Inventory lens" });
    for (const label of ["SEO", "Crawl", "Conflicts"]) expect(within(tabs).getByRole("tab", { name: new RegExp(`^${label}`) })).toBeTruthy();
    expect(within(tabs).getByRole("tab", { name: /^Crawl/ }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("button", { name: "Toggle filters" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Crawl run history" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Run full crawl" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Refresh crawl evidence" })).toBeTruthy();
    fireEvent.click(within(tabs).getByRole("tab", { name: /^SEO/ }));
    expect(onLensChange).toHaveBeenCalledWith("seo");
  });

  it("opens Links and Issues as Master-Detail / Graph sections", async () => {
    const { rerender } = render(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} section="links" onRefresh={vi.fn()} onUpdated={vi.fn()} />);
    expect(await screen.findByRole("group", { name: "Link view" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tree" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Map" })).toBeTruthy();
    expect(await screen.findByText("https://help.example.com/")).toBeTruthy();
    rerender(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} section="issues" onRefresh={vi.fn()} onUpdated={vi.fn()} />);
    expect(await screen.findByText("HTTP_4XX")).toBeTruthy();
    expect(screen.getByRole("complementary", { name: "Technical issue rules" })).toBeTruthy();
    expect(screen.getByText("HTTP 4xx client error")).toBeTruthy();
    expect(screen.getByText("high").getAttribute("data-tone")).toBe("warning");
    fireEvent.click(screen.getByRole("button", { name: /^High/ }));
    await waitFor(() => expect(vi.mocked(fetchTechAuditView)).toHaveBeenLastCalledWith("shop", expect.objectContaining({ dataset: "issues", severity: "high" })));
    fireEvent.click(screen.getByRole("button", { name: /HTTP 4xx client error/ }));
    await waitFor(() => expect(vi.mocked(fetchTechAuditView)).toHaveBeenLastCalledWith("shop", expect.objectContaining({ dataset: "issues", rule_id: "HTTP_4XX" })));
  });

  it("syncs the site sitemap into Pages", async () => {
    const sync = vi.fn().mockResolvedValue(undefined);
    render(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} onRefresh={vi.fn()} onSyncSitemap={sync} onUpdated={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Sync sitemap into Pages" }));
    expect(sync).toHaveBeenCalledOnce();
  });

  it("toggles Pages filters and persists visible columns", async () => {
    window.localStorage?.removeItem("pages-columns:shop:actions");
    const { container } = render(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} onRefresh={vi.fn()} onUpdated={vi.fn()} />);
    expect(await screen.findByRole("heading", { name: "Pages" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Toggle filters" }));
    expect(screen.getByRole("combobox", { name: "Source" })).toBeTruthy();
    expect(screen.getByText("high").getAttribute("data-tone")).toBe("warning");
    const columnMenu = Array.from(container.querySelectorAll("details")).find((item) => item.querySelector("summary")?.textContent?.includes("Columns")) as HTMLDetailsElement;
    fireEvent.click(screen.getByText("Columns"));
    expect(columnMenu.open).toBe(true);
    fireEvent.pointerDown(document.body);
    expect(columnMenu.open).toBe(false);
    await waitFor(() => expect(screen.queryByRole("combobox", { name: "Source" })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Toggle filters" }));
    expect(screen.getByRole("combobox", { name: "Source" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Toggle filters" }));
    fireEvent.click(screen.getByText("Columns"));
    fireEvent.click(screen.getByLabelText("Action"));
    expect(screen.queryByRole("columnheader", { name: "Action" })).toBeNull();
    expect(window.localStorage?.getItem("pages-columns:shop:actions") || "").not.toContain("title");
  });

  it("lands on the first action stage with rows when Now is empty", async () => {
    vi.mocked(fetchPageView).mockImplementation(async (_projectId, params) => ({ ...pageView, summary: { ...pageView.summary, groups: { now: 0, review: 4, watch: 2 } }, rows: params.group === "now" ? [] : pageView.rows }));
    render(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} onRefresh={vi.fn()} onUpdated={vi.fn()} />);
    await waitFor(() => expect(fetchPageView).toHaveBeenCalledWith("shop", expect.objectContaining({ group: "review" })));
    fireEvent.click(await screen.findByRole("button", { name: /^Now/ }));
    await waitFor(() => expect(fetchPageView).toHaveBeenLastCalledWith("shop", expect.objectContaining({ group: "now" })));
  });

  it("applies a same-view Pages deep link after render", async () => {
    const { rerender } = render(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} initialGroup="now" onRefresh={vi.fn()} onUpdated={vi.fn()} />);
    await waitFor(() => expect(fetchPageView).toHaveBeenCalledWith("shop", expect.objectContaining({ group: "now", source: "" })));
    rerender(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} initialGroup="review" initialSource="change" onRefresh={vi.fn()} onUpdated={vi.fn()} />);
    await waitFor(() => expect(fetchPageView).toHaveBeenCalledWith("shop", expect.objectContaining({ group: "review", source: "change" })));
  });

  it("shows a failed Pages refresh without an unhandled rejection", async () => {
    render(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} onRefresh={vi.fn().mockRejectedValue(new Error("Refresh is already running."))} onUpdated={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Refresh analysis" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Refresh is already running.");
  });

  it("updates a technical issue from the Pages drawer", async () => {
    const row = { row_key: "technical:fp-1", source: "technical", source_id: "fp-1", group: "now", urgency: "high", title: "Missing H1", url: "https://example.com/page", status: "open", reason: "Add an H1." };
    vi.mocked(fetchPageView).mockResolvedValue({ ...pageView, rows: [row] });
    vi.mocked(fetchPageDetail).mockResolvedValue({ ...pageDetail, row, source_record: { fingerprint: "fp-1", status: "open", owner: "" } });
    render(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} onRefresh={vi.fn()} onUpdated={vi.fn()} />);
    fireEvent.click(await screen.findByText("Missing H1"));
    fireEvent.change(await screen.findByPlaceholderText("seo"), { target: { value: "theme" } });
    fireEvent.change(screen.getByPlaceholderText("What changed?"), { target: { value: "Queued for template fix" } });
    fireEvent.click(screen.getByRole("button", { name: "Update issue" }));
    await waitFor(() => expect(updateTechnicalIssueStatus).toHaveBeenCalledWith("shop", "fp-1", "open", "theme", "Queued for template fix"));
  });

  it("keeps grouped technical actions read-only", async () => {
    const row = { row_key: "technical-group:MISSING_H1:product:open:unassigned", source: "technical", source_id: "", group: "now", urgency: "high", title: "Missing H1 · product (2)", url: "", status: "open", reason: "Add an H1.", read_only: true };
    vi.mocked(fetchPageView).mockResolvedValue({ ...pageView, rows: [row] });
    vi.mocked(fetchPageDetail).mockResolvedValue({ ...pageDetail, row, source_record: null });
    render(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} onRefresh={vi.fn()} onUpdated={vi.fn()} />);
    fireEvent.click(await screen.findByText("Missing H1 · product (2)"));
    expect(await screen.findByText(/Grouped action is read-only/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Update issue" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Record SEO change" })).toBeNull();
  });

  it("evaluates a due change before marking it reviewed", async () => {
    const row = { row_key: "change:chg-1", source: "change", source_id: "chg-1", group: "review", urgency: "critical", title: "Improve clicks", url: "https://example.com/page", status: "shipped", reason: "Review evidence." };
    vi.mocked(fetchPageView).mockResolvedValue({ ...pageView, rows: [row] });
    vi.mocked(fetchPageDetail).mockResolvedValue({ ...pageDetail, row, source_record: { id: "chg-1", status: "shipped" } });
    render(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} onRefresh={vi.fn()} onUpdated={vi.fn()} />);
    fireEvent.click(await screen.findByText("Improve clicks"));
    expect((await screen.findByRole("button", { name: "Mark reviewed" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(await screen.findByRole("button", { name: "Evaluate current evidence" }));
    expect(await screen.findByText("winning")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("What did the evidence show?"), { target: { value: "Comparable click growth" } });
    fireEvent.click(screen.getByRole("button", { name: "Mark reviewed" }));
    await waitFor(() => expect(updateSeoChangeStatus).toHaveBeenCalledWith("shop", "chg-1", "reviewed", "Comparable click growth"));
  });

  it("renders Markdown without enabling raw HTML", () => {
    const { container } = render(<MarkdownPreview content={'# Safe\n\n<script>alert("x")</script>\n\n[Source](https://example.com)'} />);
    expect(screen.getByRole("heading", { name: "Safe" })).toBeTruthy();
    expect(container.querySelector("script")).toBeNull();
    expect(screen.getByRole("link", { name: "Source" }).getAttribute("rel")).toBe("noreferrer");
  });

  it("maps project-local Markdown images to the media endpoint", () => {
    const { container } = render(<MarkdownPreview content={'![Chart](assets/chart.png)\n\n![Remote](https://cdn.example.com/chart.png)'} projectId="shop" documentPath="reports/weekly.md" />);
    const images = Array.from(container.querySelectorAll("img"));
    expect(images).toHaveLength(2);
    expect(images[0].getAttribute("src")).toBe("/api/v1/projects/shop/media?source=assets%2Fchart.png&document=reports%2Fweekly.md");
    expect(images[0].getAttribute("alt")).toBe("Chart");
    expect(images[0].getAttribute("loading")).toBe("lazy");
    expect(images[1].getAttribute("src")).toBe("https://cdn.example.com/chart.png");
  });

  it("reads local tutorials and follows links between them", async () => {
    render(<TutorialsPage />);
    expect(await screen.findByRole("heading", { name: "Foundations" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("link", { name: "Growth" }));
    expect(await screen.findByRole("heading", { name: "Growth diagnosis" })).toBeTruthy();
    expect(fetchTutorial).toHaveBeenCalledWith("growth-diagnosis");
    expect(screen.getByText("Read only")).toBeTruthy();
  });

  it("renders the blog production workbench queue, ops and files", async () => {
    render(
      <ContentWorkbenchPage
        projectId="shop"
        section="produce"
        workspace={contentWorkspace}
        jobs={[{ id: "job1", project_id: "shop", action: "content:qc", status: "succeeded", created_at: "2026-07-29T00:00:00Z", started_at: null, finished_at: null, exit_code: 0, output: "QC ok" }]}
        refreshKey={0}
        onOpenFile={vi.fn()}
        onRunContentAction={vi.fn()}
        onUpdateStatus={vi.fn()}
      />,
    );
    expect(screen.getByRole("heading", { name: "Produce workbench" })).toBeTruthy();
    expect(screen.getAllByText("Ready Post").length).toBeGreaterThan(0);
    expect(screen.getByText("Resolve image refs")).toBeTruthy();
    expect(screen.getByText("review digest")).toBeTruthy();
    expect(screen.getByText("QC ok")).toBeTruthy();
    expect(screen.getAllByText("Approved", { selector: ".statusPill" }).every((pill) => pill.getAttribute("data-tone") === "success")).toBe(true);
    expect(screen.getByRole("link", { name: "desk shelf" }).getAttribute("href")).toContain("#/keywords/pool?q=desk+shelf");
    await waitFor(() => expect(fetchFiles).toHaveBeenCalled());
    expect(screen.queryByText("content/briefs/rec1.md")).toBeNull();
    expect(screen.queryByText("content/reports/daily.md")).toBeNull();
    expect(screen.queryByText("content report")).toBeNull();
  });

  it("keeps brief drafting separate from production", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    render(
      <ContentWorkbenchPage
        projectId="shop"
        section="brief"
        workspace={{ ...contentWorkspace, content: { ...contentWorkspace.content, items: [{ ...contentWorkspace.content.items[0], status: "ready_to_write" }] } }}
        jobs={[]}
        refreshKey={0}
        onOpenFile={vi.fn()}
        onRunContentAction={run}
        onUpdateStatus={vi.fn()}
      />,
    );
    expect(screen.getByRole("heading", { name: "Brief workbench" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Brief" }));
    expect(run).toHaveBeenCalledWith({ action: "brief", item_id: "rec1" });
    expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
    expect(await screen.findByText("content/briefs/rec1.md")).toBeTruthy();
  });

  it.each([
    { queue: 0, landsOn: "map", other: "All", label: "All" },
    { queue: 12, landsOn: "queue", other: "Decision queue", label: "Decision queue" },
  ])("opens the query pool on the scope that has rows (queue=$queue)", async ({ queue, landsOn, other }) => {
    vi.mocked(fetchKeywordView).mockImplementation(async (_projectId, params) => ({
      ok: true, dataset: "keywords", scope: params.scope,
      rows: [{ row_key: "q1", keyword: "desk drawer", decision: "unreviewed", stage: "needs_decision", gsc: { impressions: 10, position: 12 } }],
      pagination: { total: 1, limit: 50, offset: 0 },
      summary: { total: 1100, queue, queue_stages: { needs_decision: queue }, decisions: { unreviewed: 1100 }, stages: {} },
      facets: {}, sources: {}, options: { clusters: [], content_items: [] }, revision: "r0",
    }) as never);
    render(<KeywordsWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} section="pool" onSectionChange={vi.fn()} onRefresh={vi.fn().mockResolvedValue(undefined)} onOpenFile={vi.fn()} />);
    await waitFor(() => expect(fetchKeywordView).toHaveBeenCalledWith("shop", expect.objectContaining({ dataset: "keywords", scope: landsOn })));
    expect(screen.getByRole("button", { name: new RegExp(`^${other}`) }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${landsOn === "map" ? "Decision queue" : "All"}`) }));
    await waitFor(() => expect(fetchKeywordView).toHaveBeenLastCalledWith("shop", expect.objectContaining({ scope: landsOn === "map" ? "queue" : "map" })));
  });

  it("lists owner cards, shows open conflicts, and creates a card from a conflict", async () => {
    const openFile = vi.fn();
    vi.mocked(fetchFiles).mockResolvedValueOnce([
      { path: "strategy/owners/README.md", name: "README.md", size: 4200, modified_at: "2026-08-19T00:00:00Z" },
      { path: "strategy/owners/studio.md", name: "studio.md", size: 1200, modified_at: "2026-08-19T00:00:00Z" },
      { path: "strategy/owners/cable-tray.md", name: "cable-tray.md", size: 1600, modified_at: "2026-08-19T00:00:00Z" },
    ]);
    vi.mocked(fetchKeywordView).mockResolvedValueOnce({
      ok: true, dataset: "topics", rows: [
        { row_key: "a", cluster_ref: "cluster-one", origin_key: ["cluster-one"], origin: { kind: "note", label: "", path: "strategy/keyword-pool.jsonl", keyword: "desk drawer" }, representative_keyword: "desk drawer", target_url: "", target_urls: [], target_content_id: "", target_content_ids: [], keyword_count: 1, keywords: ["desk drawer"], query_count: 1, ownership_conflict: true, missing_content: true, impressions: 20,
          observed_queries: [{ query: "desk drawer", raw_queries: ["desk drawer"], clicks: 0, impressions: 20, ctr: 0, position: 25.9, owner_urls: ["https://www.example.com/products/drawer", "https://www.example.com/products/drawer-two"] }] },
        { row_key: "b", cluster_ref: "b", representative_keyword: "cable tray", target_url: "", target_urls: [], target_content_id: "", target_content_ids: [], keyword_count: 1, keywords: ["cable tray"], query_count: 1, ownership_conflict: false, impressions: 5,
          observed_queries: [{ query: "cable tray", raw_queries: ["cable tray"], clicks: 0, impressions: 5, ctr: 0, position: 9, owner_urls: ["https://www.example.com/products/cable-tray"] }] },
      ],
      pagination: { total: 2, limit: 500, offset: 0 }, summary: {} as never, facets: {}, sources: { gsc: { path: "audits/gsc/latest.json", count: 2 } }, options: { clusters: [], content_items: [] }, revision: "r0",
    });
    vi.mocked(createMarkdown).mockResolvedValueOnce({ revision: "r1", modified_at: "2026-12-05T00:00:00Z" });
    render(<OwnersPage projectId="shop" refreshKey={0} onOpenFile={openFile} />);

    expect(await screen.findByRole("heading", { name: /Page owners/ })).toBeTruthy();
    expect(await screen.findByRole("link", { name: "Cluster One" })).toBeTruthy();
    expect(screen.getByText(/Pool note on “desk drawer”/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "strategy/keyword-pool.jsonl" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "b" })).toBeNull();
    expect(screen.getByRole("tab", { name: /Conflicts/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /Owner cards/ }));
    expect(screen.getByText("Owner card index")).toBeTruthy();
    expect(screen.getByText("Cable Tray")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Search owner cards" }), { target: { value: "studio" } });
    expect(screen.getByText("Studio")).toBeTruthy();
    expect(screen.queryByText("Cable Tray")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open Studio" }));
    expect(openFile).toHaveBeenCalledWith("strategy/owners/studio.md");

    fireEvent.change(screen.getByRole("textbox", { name: "Search owner cards" }), { target: { value: "cluster one" } });
    fireEvent.click(await screen.findByRole("button", { name: "Create owner card for Cluster One" }));
    await waitFor(() => expect(createMarkdown).toHaveBeenCalledWith("shop", "strategy/owners/cluster-one.md", expect.stringContaining("# Page owner: Cluster One")));
    expect(openFile).toHaveBeenCalledWith("strategy/owners/cluster-one.md");
  });

  it("shows the ownership explanation in the middle when a project has no owners yet", async () => {
    vi.mocked(fetchFiles).mockResolvedValueOnce([]);
    vi.mocked(fetchKeywordView).mockResolvedValueOnce({ ok: true, dataset: "topics", rows: [], pagination: { total: 0, limit: 500, offset: 0 }, summary: {} as never, facets: {}, sources: {}, options: { clusters: [], content_items: [] }, revision: "r0" });
    render(<OwnersPage projectId="shop" refreshKey={0} onOpenFile={vi.fn()} />);
    expect(await screen.findByText("No pages to review yet")).toBeTruthy();
    expect(screen.getByText(/Page owners records which page is responsible/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("derives owner card paths and drafts from a query family", () => {
    expect(ownerCardPath("Heavy Duty Monitor Arm / VESA")).toBe("strategy/owners/heavy-duty-monitor-arm-vesa.md");
    const draft = cardDraft({ row_key: "a", cluster_ref: "cluster-one", owner_urls: ["https://www.example.com/a"], representative_keyword: "desk drawer", observed_queries: [{ query: "desk drawer", raw_queries: [], clicks: 0, impressions: 20, ctr: 0, position: 25.9, owner_urls: ["https://www.example.com/a"] }] }, "2026-12-05");
    expect(draft).toContain("| desk drawer | 0 | 20 | 25.9 |");
    expect(draft).toContain("https://www.example.com/a");
    expect(draft).toContain("- Intended owner: **undecided**");
  });

  it("renders reports notify as a dedicated workspace", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    render(<ReportsPage projectId="shop" jobs={[]} refreshKey={0} section="notify" onOpenFile={vi.fn()} onRunContentAction={run} />);
    expect(screen.getByRole("heading", { name: "Notifications" })).toBeTruthy();
    expect(screen.getByText(/Each run creates a Markdown file for review/)).toBeTruthy();
    expect(await screen.findByText("content/reports/daily.md")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Daily report" }));
    await waitFor(() => expect(run).toHaveBeenCalledWith({ action: "report", period: "daily" }));
  });

  it("renders the timeline as month-grouped entries and opens one read-only record", async () => {
    render(<TimelinePage projectId="shop" refreshKey={0} />);
    expect(await screen.findByRole("heading", { name: "Timeline" })).toBeTruthy();
    expect(screen.getByText("AUGUST 2026")).toBeTruthy();
    expect(screen.getByText("Improve the product title")).toBeTruthy();
    expect(screen.getAllByText("shipped", { selector: ".statusPill" })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: /Improve the product title/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Improve the product title")).toBeTruthy();
    expect(within(dialog).getByText("Updated title and description")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close timeline entry" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.change(screen.getByRole("combobox", { name: "Filter timeline by type" }), { target: { value: "content" } });
    expect(screen.queryByText("Improve the product title")).toBeNull();
    expect(screen.getByText("Expand the guide")).toBeTruthy();
  });

  it("renders presentation readiness and starts PDF generation", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    render(<ReportsPage projectId="shop" jobs={[]} refreshKey={0} section="presentation" onOpenFile={vi.fn()} onRunContentAction={vi.fn()} onRunPresentation={run} />);
    expect(await screen.findByRole("heading", { name: "Presentation" })).toBeTruthy();
    expect(screen.queryByText("Friday afternoon output")).toBeNull();
    expect(screen.getByText("business measurement regime changed inside the comparison range")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Generate PDF" }));
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
  });

  it("renders reports weekly with the work archive, inline editor, sub-reports tab, and scaffolds the next week", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    render(<ReportsPage projectId="shop" jobs={[]} refreshKey={0} section="weekly" onOpenFile={vi.fn()} onRunContentAction={run} />);
    expect(screen.getByRole("heading", { name: "Weekly" })).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "2026 Week 34" })).toBeTruthy();
    expect(screen.getByText("速览 2/3 · 遗留 1")).toBeTruthy();
    expect(await screen.findByText("Theme Fix Handoff")).toBeTruthy();
    expect(screen.queryByText("Scaffold the next week and carry over unfinished work")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: /Sub-reports/ }));
    expect(screen.getByRole("heading", { name: "Decision & outcome records" })).toBeTruthy();
    expect(screen.getByText("Theme Fix Handoff")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /New weekly report/ }));
    await waitFor(() => expect(run).toHaveBeenCalledWith({ action: "reports-new" }));
  });

  it("stars a report and filters the archive to starred records", async () => {
    render(<ReportsPage projectId="shop" jobs={[]} refreshKey={0} section="weekly" onOpenFile={vi.fn()} onRunContentAction={vi.fn()} />);
    const star = await screen.findByRole("button", { name: "Star reports/2026_week_34_work_done.md" });
    fireEvent.click(star);
    await waitFor(() => expect(updateReportStar).toHaveBeenCalledWith("shop", "reports/2026_week_34_work_done.md", true));
    expect(star.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Show starred reports" }));
    expect(screen.getByRole("heading", { name: "2026 Week 34" })).toBeTruthy();
    expect(screen.queryByText("Theme Fix Handoff")).toBeNull();
  });

  it("renders weekly progress groups, collapsible historical overdue, and carried-over tracks", async () => {
    render(<ReportsPage projectId="shop" jobs={[]} refreshKey={0} section="weekly" onOpenFile={vi.fn()} onRunContentAction={vi.fn()} />);
    expect((await screen.findAllByText("Follow-ups")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Upcoming").length).toBeGreaterThan(0);
    expect(screen.queryByText("旧遗留项")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /历史周未闭环参考 \(1\)/ }));
    expect(screen.getByText("旧遗留项")).toBeTruthy();
    expect(screen.getByText("Still open")).toBeTruthy();
    expect(screen.getByText("顺延 2 周")).toBeTruthy();
  });

  it("filters reports by query through the archive endpoint", async () => {
    render(<ReportsPage projectId="shop" jobs={[]} refreshKey={0} section="weekly" onOpenFile={vi.fn()} onRunContentAction={vi.fn()} />);
    expect(await screen.findByRole("heading", { name: "Weekly" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Search reports" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "Search reports" }), { target: { value: "handoff" } });
    await waitFor(() => expect(fetchReportArchive).toHaveBeenCalledWith("shop", expect.objectContaining({ q: "handoff" })));
  });

  it("filters reports by month through the archive endpoint", async () => {
    render(<ReportsPage projectId="shop" jobs={[]} refreshKey={0} section="weekly" onOpenFile={vi.fn()} onRunContentAction={vi.fn()} />);
    expect(await screen.findByRole("heading", { name: "Weekly" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Toggle filters" }));
    fireEvent.change(await screen.findByRole("combobox", { name: "Filter by month" }), { target: { value: "8" } });
    await waitFor(() => expect(fetchReportArchive).toHaveBeenCalledWith("shop", expect.objectContaining({ month: 8 })));
  });

  it("opens the markdown editor as an overlay and closes on backdrop or Escape", async () => {
    const close = vi.fn();
    render(<MarkdownOverlay projectId="shop" path="reports/2026_week_34_work_done.md" onClose={close} />);
    const dialog = await screen.findByRole("dialog", { name: /Markdown preview and editor/ });
    expect(dialog).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Week 34" })).toBeTruthy();
    expect(screen.getByText("reports/2026_week_34_work_done.md")).toBeTruthy();
    expect(screen.queryByText("2026_week_34_work_done.md")).toBeNull();
    expect((screen.getByRole("button", { name: "Saved" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.mouseDown(dialog.parentElement as Element);
    expect(close).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("keeps the overlay open when interacting inside the editor panel", async () => {
    const close = vi.fn();
    render(<MarkdownOverlay projectId="shop" path="reports/2026_week_34_work_done.md" onClose={close} />);
    const dialog = await screen.findByRole("dialog", { name: /Markdown preview and editor/ });
    fireEvent.mouseDown(dialog);
    expect(close).not.toHaveBeenCalled();
  });

  it("opens the markdown overlay in preview view and allows switching", async () => {
    render(<MarkdownOverlay projectId="shop" path="reports/2026_week_34_work_done.md" onClose={vi.fn()} />);
    await screen.findByRole("heading", { name: "Week 34" });
    expect(screen.getByRole("button", { name: "Preview view" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Split view" }));
    expect(screen.getByRole("button", { name: "Split view" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Source view" }));
    expect(screen.getByRole("button", { name: "Source view" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("stars and unstars a report from the markdown overlay toolbar", async () => {
    render(<MarkdownOverlay projectId="shop" path="reports/2026_week_34_work_done.md" onClose={vi.fn()} />);
    const star = await screen.findByRole("button", { name: "Star report" });
    expect(star.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(star);
    await waitFor(() => expect(updateReportStar).toHaveBeenCalledWith("shop", "reports/2026_week_34_work_done.md", true));
    const unstar = await screen.findByRole("button", { name: "Remove report star" });
    expect(unstar.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(unstar);
    await waitFor(() => expect(updateReportStar).toHaveBeenCalledWith("shop", "reports/2026_week_34_work_done.md", false));
    expect((await screen.findByRole("button", { name: "Star report" })).getAttribute("aria-pressed")).toBe("false");
  });

  it("starts the overlay editor compact and adjusts the preview size", async () => {
    render(<MarkdownOverlay projectId="shop" path="reports/2026_week_34_work_done.md" onClose={vi.fn()} />);
    const editor = await screen.findByLabelText(/Markdown editor for reports/);
    expect(editor.style.getPropertyValue("--md-font-size")).toBe("14px");
    fireEvent.click(screen.getByRole("button", { name: "Larger preview" }));
    expect(editor.style.getPropertyValue("--md-font-size")).toBe("15px");
  });

  it("clamps the overlay preview size at the minimum", async () => {
    render(<MarkdownOverlay projectId="shop" path="reports/2026_week_34_work_done.md" onClose={vi.fn()} />);
    const editor = await screen.findByLabelText(/Markdown editor for reports/);
    const smaller = screen.getByRole("button", { name: "Smaller preview" }) as HTMLButtonElement;
    while (!smaller.disabled) fireEvent.click(smaller);
    expect(editor.style.getPropertyValue("--md-font-size")).toBe("12px");
    expect(smaller.disabled).toBe(true);
  });

  it("selects and re-crawls one or many 404 pages", async () => {
    const recrawl = vi.fn().mockResolvedValue(undefined);
    render(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} section="inventory" inventoryLens="crawl" onRecrawl={recrawl} onRefresh={vi.fn()} onUpdated={vi.fn()} />);
    expect(await screen.findByRole("tab", { name: /^Crawl/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Re-crawl selected" })).toBeNull();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select current page" }));
    const clear = screen.getByRole("button", { name: "Clear" });
    const recrawlButton = screen.getByRole("button", { name: "Re-crawl selected" });
    expect(clear.compareDocumentPosition(recrawlButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(recrawlButton);
    expect(recrawl).toHaveBeenCalledWith(["https://example.com/missing", "https://example.com/old"]);
  });

  it("switches viewer datasets, persists columns, and opens the unified inspector drawer", async () => {
    const { rerender } = render(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} section="links" onRefresh={vi.fn()} onUpdated={vi.fn()} />);
    expect(await screen.findByText("https://help.example.com/")).toBeTruthy();
    expect(vi.mocked(fetchTechAuditView)).toHaveBeenCalledWith("shop", expect.objectContaining({ dataset: "links", host_relation: "site_family" }));
    fireEvent.click(screen.getByRole("button", { name: "Crawl run history" }));
    fireEvent.change(await screen.findByRole("combobox", { name: "Run" }), { target: { value: "run-1" } });
    expect(vi.mocked(fetchTechAuditView)).toHaveBeenLastCalledWith("shop", expect.objectContaining({ run_id: "run-1" }));
    fireEvent.click(screen.getByText("https://help.example.com/"));
    expect(vi.mocked(fetchTechAuditDetail)).toHaveBeenLastCalledWith("shop", "links", "https://help.example.com/", "run-1");
    const dialog = await screen.findByRole("dialog", { name: "Page inspector" });
    fireEvent.click(within(dialog).getByRole("tab", { name: /Technical/ }));
    expect(screen.getByRole("heading", { name: "Heading outline" })).toBeTruthy();
    expect(screen.getByText("Primary heading")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Metadata and canonicals" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Metadata and canonicals" }).compareDocumentPosition(screen.getByRole("heading", { name: "Heading outline" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("2 occurrences")).toBeTruthy();
    expect(screen.getByText("1 occurrence")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    rerender(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} section="issues" onRefresh={vi.fn()} onUpdated={vi.fn()} />);
    expect(await screen.findByText("HTTP_4XX")).toBeTruthy();
    expect(screen.getByText("high").getAttribute("data-tone")).toBe("warning");
    fireEvent.click(screen.getByRole("button", { name: /^Rule/ }));
    await waitFor(() => expect(vi.mocked(fetchTechAuditView)).toHaveBeenLastCalledWith("shop", expect.objectContaining({ dataset: "issues", sort: "rule_id" })));
    rerender(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} section="inventory" inventoryLens="crawl" onRefresh={vi.fn()} onUpdated={vi.fn()} />);
    fireEvent.click(await screen.findByText("Columns"));
    fireEvent.click(await screen.findByLabelText("Title"));
    if (window.localStorage) expect(window.localStorage.getItem("tech-audit-columns:shop:pages")).toContain("url");
    fireEvent.click(screen.getAllByText("https://example.com/missing").at(-1)!);
    expect(await screen.findByRole("dialog", { name: "Page inspector" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Page inspector" })).toBeNull();
  });

  it("updates an issue status from the Issues inspector drawer", async () => {
    vi.mocked(fetchTechAuditDetail).mockResolvedValueOnce({
      ...viewerDetail,
      dataset: "issues",
      row: { row_key: "fp-issue-1", fingerprint: "fp-issue-1", url: "https://example.com/missing", rule_id: "HTTP_4XX", severity: "high", workflow_status: "open", owner: "" },
    });
    render(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} section="issues" onRefresh={vi.fn()} onUpdated={vi.fn()} />);
    fireEvent.click(await screen.findByText("HTTP_4XX"));
    const dialog = await screen.findByRole("dialog", { name: "Page inspector" });
    fireEvent.change(within(dialog).getByPlaceholderText("seo"), { target: { value: "theme" } });
    fireEvent.change(within(dialog).getByPlaceholderText("What changed?"), { target: { value: "Fixing link" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Update issue" }));
    await waitFor(() => expect(updateTechnicalIssueStatus).toHaveBeenCalledWith("shop", "fp-issue-1", "open", "theme", "Fixing link"));
  });

  it("switches the link inventory between a tree with Hide sitewide and an external bipartite map", async () => {
    render(<PagesWorkbenchPage projectId="shop" refreshKey={0} refreshing={false} section="links" onRefresh={vi.fn()} onUpdated={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Tree" }));
    await waitFor(() => expect(vi.mocked(fetchTechAuditGraph)).toHaveBeenCalledWith("shop", { scope: "internal", run_id: undefined }));
    expect(await screen.findByRole("list", { name: "Internal link tree" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hide sitewide" })).toBeTruthy();
    expect(screen.getByText("/guide")).toBeTruthy();
    expect(screen.getByText("404")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "External" }));
    await waitFor(() => expect(vi.mocked(fetchTechAuditGraph)).toHaveBeenCalledWith("shop", { scope: "external", run_id: undefined }));
    expect(await screen.findByRole("group", { name: "External link bubble map" })).toBeTruthy();
    expect(screen.getByText("facebook.com (1)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tree" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    expect(await screen.findByText("https://help.example.com/")).toBeTruthy();
  });

  it("updates status and confirms external publish actions", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const run = vi.fn().mockResolvedValue(undefined);
    const updateStatus = vi.fn().mockResolvedValue(undefined);
    render(
      <ContentWorkbenchPage
        projectId="shop"
        section="produce"
        workspace={contentWorkspace}
        jobs={[]}
        refreshKey={0}
        onOpenFile={vi.fn()}
        onRunContentAction={run}
        onUpdateStatus={updateStatus}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Operator note"), { target: { value: "human approved" } });
    fireEvent.click(screen.getByRole("button", { name: /Update/i }));
    expect(updateStatus).toHaveBeenCalledWith("rec1", "approved", "human approved");

    fireEvent.click(screen.getByRole("button", { name: /^Publish$/i }));
    expect(screen.getByRole("alert").textContent).toContain("Blog ID is required");
    fireEvent.change(screen.getByPlaceholderText("Shopify blog ID"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: /^Publish$/i }));
    expect(confirm).toHaveBeenCalledWith("Run Publish? This action can write to an external service.");
    expect(run).toHaveBeenCalledWith({ action: "publish", item_id: "rec1", blog_id: "100", confirm: true });

    fireEvent.click(screen.getByRole("button", { name: /gsc inspect/i }));
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ action: "gsc-inspect", limit: 20 }));
    expect(screen.queryByRole("tab", { name: "Reports" })).toBeNull();
    confirm.mockRestore();
  });

  it("renders clustered internal bubble map with density toggle and aggregates large external maps by URL section", () => {
    const onOpenPage = vi.fn();
    const nodes: TechAuditGraphResponse["nodes"] = [
      { id: "https://example.com/", url: "https://example.com/", type: "page", crawled: true, status_code: 200, indexability: { status: "indexable", indexable: true }, crawl_depth: 0, inlink_count: 150, outlink_count: 20, internal_link_count: 20, external_link_count: 0, title: "Home" },
    ];
    const edges: TechAuditGraphResponse["edges"] = [];
    for (let i = 0; i < 65; i += 1) {
      const id = `https://example.com/blogs/post-${i}`;
      nodes.push({ id, url: id, type: "page", crawled: true, status_code: 200, indexability: { status: "indexable", indexable: true }, crawl_depth: 1, inlink_count: 65 - i, outlink_count: 1, internal_link_count: 1, external_link_count: 0, title: `Post ${i}` });
      edges.push({ source: "https://example.com/", target: id, count: 1, anchor_texts: [], rel: [], urls: [] });
    }
    for (let i = 0; i < 55; i += 1) {
      const id = `https://example.com/products/item-${i}`;
      nodes.push({ id, url: id, type: "page", crawled: true, status_code: i === 0 ? 404 : 200, indexability: { status: "indexable", indexable: true }, crawl_depth: 1, inlink_count: 55 - i, outlink_count: 1, internal_link_count: 1, external_link_count: 0, title: `Item ${i}` });
      edges.push({ source: "https://example.com/", target: id, count: 1, anchor_texts: [], rel: [], urls: [] });
    }
    const largeInternal: TechAuditGraphResponse = {
      ok: true,
      scope: "internal",
      snapshot: {},
      root: "https://example.com/",
      nodes,
      edges,
      summary: { nodes: nodes.length, edges: edges.length, pages: nodes.length, external_domains: 0 },
      truncated: false,
    };

    const { rerender } = render(<LinkBubbleMap embedded data={largeInternal} hideSitewide onOpenPage={onOpenPage} />);
    expect(screen.getByText("/blogs · 55")).toBeTruthy();
    expect(screen.getByText(/100 nodes/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "All 121" }));
    expect(screen.getByText("/blogs · 65")).toBeTruthy();
    expect(screen.getByText(/121 nodes/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /\/products\/item-0, HTTP 404/i }));
    const inspector = screen.getByRole("complementary", { name: "Selected link node" });
    expect(within(inspector).getByText("Linked from (1)")).toBeTruthy();

    const extPages = Array.from({ length: 30 }, (_, idx) => ({
      id: `https://example.com/${idx < 20 ? "blogs" : "products"}/p-${idx}`,
      url: `https://example.com/${idx < 20 ? "blogs" : "products"}/p-${idx}`,
      type: "page" as const,
      crawled: true,
      status_code: 200,
      indexability: { status: "indexable", indexable: true },
      crawl_depth: 1,
      inlink_count: 2,
      outlink_count: 2,
      internal_link_count: 0,
      external_link_count: 1,
      title: `Page ${idx}`,
    }));
    const extDomains = Array.from({ length: 32 }, (_, idx) => ({
      id: `domain:partner-${idx}.com`,
      url: `https://partner-${idx}.com`,
      label: `partner-${idx}.com`,
      type: "external_domain" as const,
      crawled: false,
      status_code: null,
      indexability: { status: "not_crawled", indexable: null },
      crawl_depth: null,
      inlink_count: 0,
      outlink_count: 0,
      internal_link_count: 0,
      external_link_count: 0,
      external_url_count: 40 - idx,
      source_page_count: 35 - idx,
      title: "",
    }));
    const extEdges = extPages.map((page, idx) => ({
      source: page.id,
      target: extDomains[idx % extDomains.length].id,
      count: 1,
      anchor_texts: [],
      rel: [],
      urls: [`https://partner-${idx % extDomains.length}.com/ref`],
    }));
    const largeExternal: TechAuditGraphResponse = {
      ok: true,
      scope: "external",
      snapshot: {},
      root: extPages[0].id,
      nodes: [...extPages, ...extDomains],
      edges: extEdges,
      summary: { nodes: 62, edges: extEdges.length, pages: 30, external_domains: 32 },
      truncated: false,
    };

    rerender(<LinkBubbleMap embedded data={largeExternal} onOpenPage={onOpenPage} />);
    const blogsSectionBtn = screen.getByRole("button", { name: "/blogs (20 pages)" });
    expect(blogsSectionBtn).toBeTruthy();
    expect(screen.getByRole("button", { name: "/products (10 pages)" })).toBeTruthy();
    expect(screen.getByText("2 sections · 25 domains")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "All 32" }));
    expect(screen.getByText("2 sections · 32 domains")).toBeTruthy();
    fireEvent.click(blogsSectionBtn);
    expect(within(screen.getByRole("complementary", { name: "Selected link node" })).getByText("Top pages in section")).toBeTruthy();
  });
});
