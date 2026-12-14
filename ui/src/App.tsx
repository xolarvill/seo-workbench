import { lazy, Suspense, useCallback, useEffect, useState } from "react";

import { fetchJobs, startAction, startContentAction, updateContentStatus } from "./api/client";
import type { ContentJobAction, Job, WorkbenchEvent } from "./api/types";
import { AppShell, type ConnectionSection, type ContentSection, type GeoSection, type KeywordSection, type PageSection, type ReportSection, type ViewName } from "./components/AppShell";
import { ActionPanel } from "./features/actions/ActionPanel";
import { ContentWorkbenchPage } from "./features/content/ContentWorkbenchPage";
import { OverviewPage } from "./features/overview/OverviewPage";
import { OwnersPage, type OwnersView } from "./features/owners/OwnersPage";
import { PagesWorkbenchPage, type InventoryLens } from "./features/pages/PagesWorkbenchPage";
import { LinkBuildingPage } from "./features/link-building/LinkBuildingPage";
import { ReportsPage } from "./features/reports/ReportsPage";
import { TimelinePage } from "./features/timeline/TimelinePage";
import { StatisticsPage } from "./features/statistics/StatisticsPage";
import { TechnicalAuditSchedule } from "./features/technical-audit/TechnicalAuditPage";
import { TutorialsPage } from "./features/tutorials/TutorialsPage";
import { WorkflowPage } from "./features/workflow/WorkflowPage";
import { useProjects, useWorkbenchEvents, useWorkspace } from "./hooks/useWorkbenchData";

const MarkdownOverlay = lazy(() => import("./features/editor/MarkdownOverlay"));
const IntegrationsPage = lazy(() => import("./features/integrations/IntegrationsPage").then((module) => ({ default: module.IntegrationsPage })));
const KeywordsWorkbenchPage = lazy(() => import("./features/keywords/KeywordsWorkbenchPage").then((module) => ({ default: module.KeywordsWorkbenchPage })));
const GeoWorkbenchPage = lazy(() => import("./features/geo/GeoWorkbenchPage").then((module) => ({ default: module.GeoWorkbenchPage })));
const VIEWS = new Set<ViewName>(["overview", "timeline", "owners", "keywords", "geo", "pages", "link-building", "statistics", "workflow", "content", "reports", "audits", "integrations", "tutorials"]);
const PAGE_SECTIONS = new Set<PageSection>(["actions", "inventory", "links", "issues"]);
const WORKBENCH_MIN_WIDTH = 1100;
const WORKBENCH_MIN_HEIGHT = 640;

function viewportFitsWorkbench() {
  return window.innerWidth >= WORKBENCH_MIN_WIDTH && window.innerHeight >= WORKBENCH_MIN_HEIGHT;
}

/** The desktop workbench deliberately drops small-viewport layouts. */
function useViewportFitsWorkbench() {
  const [fits, setFits] = useState(viewportFitsWorkbench);
  useEffect(() => {
    const update = () => setFits(viewportFitsWorkbench());
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return fits;
}

function hashRoute() {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const qIndex = raw.indexOf("?");
  if (qIndex >= 0) {
    return { parts: raw.slice(0, qIndex).split("/"), params: new URLSearchParams(raw.slice(qIndex + 1)) };
  }
  const ampIndex = raw.indexOf("&");
  if (ampIndex >= 0 && raw.slice(ampIndex + 1).includes("=")) {
    return { parts: raw.slice(0, ampIndex).split("/"), params: new URLSearchParams(raw.slice(ampIndex + 1)) };
  }
  return { parts: raw.split("/"), params: new URLSearchParams("") };
}

type HashRoute = ReturnType<typeof hashRoute>;

function viewFromRoute(route: HashRoute): ViewName {
  if ((route.parts[0] === "reports" && route.parts[1] === "seo-changes") || route.parts[0] === "seo-changes") return "timeline";
  if (route.parts[0] === "crawl") return "pages";
  if (route.parts[0] === "audits" && (route.parts[1] === "url-inventory" || route.parts[1] === "issues")) return "pages";
  const value = route.parts[0] as ViewName;
  return VIEWS.has(value) ? value : "overview";
}


function keywordSectionFromRoute(route: HashRoute): KeywordSection {
  return route.parts[1] === "clusters" ? "clusters" : route.parts[1] === "research" ? "research" : "pool";
}

function geoSectionFromRoute(route: HashRoute): GeoSection {
  return route.parts[1] === "gather" ? "gather" : "sheet";
}

function pageSectionFromRoute(route: HashRoute): PageSection {
  const dataset = route.params.get("dataset");
  const tab = route.params.get("tab");
  if (route.parts[0] === "crawl") return "inventory";
  if (route.parts[0] === "audits" && route.parts[1] === "url-inventory") return "inventory";
  if (route.parts[0] === "audits" && route.parts[1] === "issues") return "issues";
  if (dataset === "links" || dataset === "issues") return dataset;
  if (dataset === "pages") return "inventory";
  if (tab === "crawl" || tab === "pages" || tab === "query_conflicts") return "inventory";
  if (route.parts[0] === "pages") {
    const child = route.parts[1];
    if (child === "links" || child === "issues" || child === "inventory" || child === "actions") return child;
    if (child === "crawl" || child === "all-pages" || child === "conflicts" || child === "query-conflicts") return "inventory";
    if (!child && route.params.get("q") && !route.params.get("group") && !route.params.get("source")) return "inventory";
  }
  return "actions";
}

function inventoryLensFromRoute(route: HashRoute): InventoryLens {
  const child = route.parts[0] === "pages" ? route.parts[1] : "";
  const tab = route.params.get("tab");
  if (child === "crawl" || tab === "crawl" || route.parts[0] === "crawl" || (route.parts[0] === "audits" && route.parts[1] === "url-inventory") || route.params.get("dataset") === "pages") {
    return "crawl";
  }
  if (child === "conflicts" || child === "query-conflicts" || tab === "query_conflicts") {
    return "conflicts";
  }
  return "seo";
}

function reportSectionFromRoute(route: HashRoute): ReportSection {
  return route.parts[1] === "notify" ? "notify" : route.parts[1] === "presentation" ? "presentation" : "weekly";
}

function contentSectionFromRoute(route: HashRoute): ContentSection {
  return route.parts[1] === "produce" || route.params.has("item") ? "produce" : "brief";
}

function connectionSectionFromRoute(route: HashRoute): ConnectionSection {
  return route.parts[1] === "optional" ? "optional" : "core";
}

function fileView(path: string): ViewName | null {
  if (path.startsWith("strategy/owners/")) return "owners";
  if (path.startsWith("context/")) return "owners";
  if (path.startsWith("reports/") || path.startsWith("content/reports/")) return "reports";
  if (path.startsWith("strategy/briefs/") || path.startsWith("strategy/keyword-dives/")) return "content";
  if (path.startsWith("content/")) return "content";
  if (path.startsWith("audits/")) return "audits";
  return null;
}

export function App() {
  const { projects, error: projectError } = useProjects();
  const [selectedProject, setSelectedProject] = useState<string | null>(() => new URLSearchParams(window.location.search).get("project"));
  const [route, setRoute] = useState<HashRoute>(hashRoute);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [updatedPaths, setUpdatedPaths] = useState<Record<string, string>>({});
  const [jobs, setJobs] = useState<Job[]>([]);
  const [actionsOpen, setActionsOpen] = useState(false);
  const { workspace, error: workspaceError, loading } = useWorkspace(selectedProject, refreshKey);
  const activeView = viewFromRoute(route);
  const activePageSection = pageSectionFromRoute(route);
  const activeInventoryLens = inventoryLensFromRoute(route);
  const activeKeywordSection = keywordSectionFromRoute(route);
  const activeGeoSection = geoSectionFromRoute(route);
  const activeContentSection = contentSectionFromRoute(route);
  const activeReportSection = reportSectionFromRoute(route);
  const activeConnectionSection = connectionSectionFromRoute(route);
  const routeParams = route.params;
  const ownersInitialView: OwnersView = routeParams.get("view") === "cards" ? "cards" : "conflicts";
  const fitsWorkbench = useViewportFitsWorkbench();

  useEffect(() => {
    if (!selectedProject && projects.length > 0) setSelectedProject(projects[0].id);
    if (selectedProject && projects.length > 0 && !projects.some((project) => project.id === selectedProject)) {
      setSelectedProject(projects[0].id);
    }
  }, [projects, selectedProject]);

  useEffect(() => {
    if (!selectedProject) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("project") === selectedProject) return;
    params.set("project", selectedProject);
    window.history.replaceState(null, "", `${window.location.pathname}?${params}${window.location.hash}`);
  }, [selectedProject]);

  useEffect(() => {
    if (!selectedProject) return;
    let cancelled = false;
    setJobs([]);
    fetchJobs(selectedProject).then((value) => { if (!cancelled) setJobs(value); }).catch(() => { if (!cancelled) setJobs([]); });
    return () => { cancelled = true; };
  }, [selectedProject]);

  useEffect(() => {
    const onHashChange = () => setRoute(hashRoute());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const onEvent = useCallback((event: WorkbenchEvent) => {
    if (event.project_id && event.project_id !== selectedProject) return;
    setRefreshKey((value) => value + 1);
    if (event.path) setUpdatedPaths((value) => ({ ...value, [event.path!]: event.at }));
    if (event.job) setJobs((value) => [event.job!, ...value.filter((job) => job.id !== event.job!.id)]);
  }, [selectedProject]);
  useWorkbenchEvents(onEvent);

  const navigate = useCallback((view: ViewName, preserveFile = false) => {
    window.location.hash = `/${view}`;
    setRoute(hashRoute());
    if (!preserveFile && view !== "content" && view !== "audits") setSelectedFile(null);
  }, []);

  const navigateKeywordSection = useCallback((section: KeywordSection) => {
    window.location.hash = `/keywords/${section}`;
    setRoute(hashRoute());
    setSelectedFile(null);
  }, []);

  const navigateGeoSection = useCallback((section: GeoSection) => {
    window.location.hash = section === "sheet" ? "/geo/sheet" : "/geo/gather";
    setRoute(hashRoute());
    setSelectedFile(null);
  }, []);

  const navigatePageSection = useCallback((section: PageSection) => {
    window.location.hash = section === "actions" ? "/pages" : `/pages/${section}`;
    setRoute(hashRoute());
    setSelectedFile(null);
  }, []);

  const navigateInventoryLens = useCallback((lens: InventoryLens) => {
    window.location.hash = lens === "crawl" ? "/pages/crawl" : lens === "conflicts" ? "/pages/conflicts" : "/pages/inventory";
    setRoute(hashRoute());
    setSelectedFile(null);
  }, []);

  const navigateReportSection = useCallback((section: ReportSection) => {
    window.location.hash = `/reports/${section}`;
    setRoute(hashRoute());
    setSelectedFile(null);
  }, []);

  const navigateContentSection = useCallback((section: ContentSection) => {
    window.location.hash = `/content/${section}`;
    setRoute(hashRoute());
    setSelectedFile(null);
  }, []);

  const navigateConnectionSection = useCallback((section: ConnectionSection) => {
    window.location.hash = `/integrations/${section}`;
    setRoute(hashRoute());
    setSelectedFile(null);
  }, []);

  const navigatePages = useCallback((filters: { group: string; source: string }) => {
    const query = new URLSearchParams(filters).toString();
    window.location.hash = `/pages?${query}`;
    setRoute(hashRoute());
    setSelectedFile(null);
  }, []);

  const openFile = useCallback((path: string) => {
    setSelectedFile(path);
    if (path.startsWith("strategy/owners/")) {
      window.location.hash = "/owners";
      setRoute(hashRoute());
      return;
    }
    if (path.startsWith("context/")) navigate("owners", true);
    if (path.startsWith("reports/") || path.startsWith("content/reports/")) {
      window.location.hash = `/reports/${activeReportSection}`;
      setRoute(hashRoute());
      return;
    }
    const view = fileView(path);
    if (view) navigate(view, true);
  }, [navigate, activeReportSection]);

  const error = projectError || workspaceError;

  const runAuditAction = useCallback(async (action: string) => {
    if (!selectedProject) throw new Error("Select a project before running evidence.");
    const job = await startAction(selectedProject, action);
    setJobs((value) => [job, ...value.filter((item) => item.id !== job.id)]);
    setRefreshKey((value) => value + 1);
  }, [selectedProject]);

  const runTechAuditRecrawl = useCallback(async (urls: string[]) => {
    if (!selectedProject) throw new Error("Select a project before re-crawling URLs.");
    const job = await startAction(selectedProject, "tech-audit-recrawl", urls);
    setJobs((value) => [job, ...value.filter((item) => item.id !== job.id)]);
    setRefreshKey((value) => value + 1);
  }, [selectedProject]);

  const continueTechAudit = useCallback(async () => {
    await runAuditAction("tech-audit-continue");
  }, [runAuditAction]);

  const runContentAction = useCallback(async (action: ContentJobAction) => {
    if (!selectedProject) throw new Error("Select a project before running content actions.");
    const job = await startContentAction(selectedProject, action);
    setJobs((value) => [job, ...value.filter((item) => item.id !== job.id)]);
  }, [selectedProject]);

  const changeContentStatus = useCallback(async (itemId: string, status: string, note: string) => {
    if (!selectedProject) throw new Error("Select a project before updating content.");
    await updateContentStatus(selectedProject, itemId, status, note);
    setRefreshKey((value) => value + 1);
  }, [selectedProject]);

  if (!fitsWorkbench) return <div className="viewport-gate" role="status">Enlarge the window for the full workbench.</div>;
  if (error && projects.length === 0) return <div className="error-screen" role="alert">{error}</div>;
  if (!selectedProject || (!workspace && loading)) return <div className="loading-screen"><span>Opening local workbench</span></div>;

  return (
    <AppShell
      projects={projects}
      selectedProject={selectedProject}
      activeView={activeView}
      onProjectChange={(projectId) => {
        setSelectedProject(projectId);
        setSelectedFile(null);
        window.location.hash = activeView === "pages" ? (activePageSection === "actions" ? "/pages" : `/pages/${activePageSection}`) : activeView === "keywords" ? `/keywords/${activeKeywordSection}` : activeView === "geo" ? `/geo/${activeGeoSection}` : activeView === "content" ? `/content/${activeContentSection}` : activeView === "integrations" ? `/integrations/${activeConnectionSection}` : `/${activeView}`;
        setRoute(hashRoute());
      }}
      onNavigate={navigate}
      activePageSection={activePageSection}
      onPageSectionChange={navigatePageSection}
      activeKeywordSection={activeKeywordSection}
      onKeywordSectionChange={navigateKeywordSection}
      activeGeoSection={activeGeoSection}
      onGeoSectionChange={navigateGeoSection}
      activeContentSection={activeContentSection}
      onContentSectionChange={navigateContentSection}
      activeReportSection={activeReportSection}
      onReportSectionChange={navigateReportSection}
      activeConnectionSection={activeConnectionSection}
      onConnectionSectionChange={navigateConnectionSection}
    >
      {workspace ? (
        <>
          {activeView === "overview" ? <OverviewPage workspace={workspace} updatedPaths={updatedPaths} onNavigateWorkflow={() => navigate("workflow")} onNavigatePages={navigatePages} onOpenFile={openFile} /> : null}
          {activeView === "owners" ? <OwnersPage projectId={selectedProject} refreshKey={refreshKey} onOpenFile={openFile} initialView={ownersInitialView} onViewChange={(view) => { window.location.hash = `/owners${view === "cards" ? "?view=cards" : ""}`; setRoute(hashRoute()); }} /> : null}
          {activeView === "keywords" ? <Suspense fallback={<div className="loading-screen"><span>Opening keyword evidence</span></div>}><KeywordsWorkbenchPage projectId={selectedProject} refreshKey={refreshKey} refreshing={jobs.some((job) => job.action === "statistics-collect" && ["queued", "running"].includes(job.status))} initialQuery={routeParams.get("q") || ""} cluster={routeParams.get("cluster") || ""} section={activeKeywordSection} onSectionChange={navigateKeywordSection} onRefresh={() => runAuditAction("statistics-collect")} onOpenFile={openFile} /></Suspense> : null}
          {activeView === "geo" ? <Suspense fallback={<div className="loading-screen"><span>Opening GEO sheet</span></div>}><GeoWorkbenchPage projectId={selectedProject} refreshKey={refreshKey} section={activeGeoSection} /></Suspense> : null}
          {activeView === "pages" ? <PagesWorkbenchPage projectId={selectedProject} refreshKey={refreshKey} refreshing={jobs.some((job) => job.action === "pages-refresh" && ["queued", "running"].includes(job.status))} syncingSitemap={jobs.some((job) => job.action === "pages-sitemap" && ["queued", "running"].includes(job.status))} initialGroup={routeParams.get("group") || "now"} initialSource={routeParams.get("source") || ""} initialQuery={routeParams.get("q") || ""} section={activePageSection} inventoryLens={activeInventoryLens} onInventoryLensChange={navigateInventoryLens} initialCrawlKey={routeParams.get("key")} initialCrawlRuleId={routeParams.get("rule_id")} initialCrawlTemplate={routeParams.get("template")} jobs={jobs} onRunFullCrawl={() => runAuditAction("tech-audit")} onContinueCrawl={continueTechAudit} onRecrawl={runTechAuditRecrawl} onRefresh={() => runAuditAction("pages-refresh")} onSyncSitemap={() => runAuditAction("pages-sitemap")} onUpdated={() => setRefreshKey((value) => value + 1)} /> : null}
          {activeView === "link-building" ? <LinkBuildingPage projectId={selectedProject} refreshKey={refreshKey} /> : null}
          {activeView === "statistics" ? <StatisticsPage projectId={selectedProject} refreshKey={refreshKey} refreshing={jobs.some((job) => job.action === "statistics-collect" && ["queued", "running"].includes(job.status))} onRefresh={() => runAuditAction("statistics-collect")} onNavigatePages={navigatePages} /> : null}
          {activeView === "workflow" ? <WorkflowPage onOpenActions={() => setActionsOpen(true)} onOpenKeywords={() => navigate("keywords")} onOpenContent={() => navigate("content")} /> : null}
          {activeView === "tutorials" ? <TutorialsPage /> : null}
          {activeView === "integrations" ? (
            <Suspense fallback={<div className="loading-screen"><span>Opening integrations</span></div>}>
              <IntegrationsPage projectId={selectedProject} projectUrl={workspace.project.url} projectName={workspace.project.name} refreshKey={refreshKey} section={activeConnectionSection} onRunAction={runAuditAction} />
            </Suspense>
          ) : null}
          {activeView === "content" ? (
            <ContentWorkbenchPage
              key={activeContentSection}
              projectId={selectedProject}
              section={activeContentSection}
              workspace={workspace}
              jobs={jobs}
              refreshKey={refreshKey}
              onOpenFile={openFile}
              onRunContentAction={runContentAction}
              onUpdateStatus={changeContentStatus}
              initialItemId={routeParams.get("item")}
            />
          ) : null}
          {activeView === "reports" ? <ReportsPage projectId={selectedProject} jobs={jobs} refreshKey={refreshKey} section={activeReportSection} onOpenFile={openFile} onRunContentAction={runContentAction} onRunPresentation={() => runAuditAction("presentation-weekly")} /> : null}
          {activeView === "timeline" ? <TimelinePage projectId={selectedProject} refreshKey={refreshKey} /> : null}
          {activeView === "audits" ? (
            <TechnicalAuditSchedule projectId={selectedProject} refreshKey={refreshKey} />
          ) : null}
        </>
      ) : <div className="error-screen" role="alert">{error || "Project workspace is unavailable."}</div>}
      {selectedFile && (fileView(selectedFile) === null || fileView(selectedFile) === activeView) ? (
        <Suspense fallback={null}>
          <MarkdownOverlay projectId={selectedProject} path={selectedFile} onClose={() => setSelectedFile(null)} onOpenFile={openFile} />
        </Suspense>
      ) : null}
      <ActionPanel
        open={actionsOpen}
        jobs={jobs}
        onClose={() => setActionsOpen(false)}
        onRun={(action) => {
          runAuditAction(action)
            .catch((reason: Error) => setJobs((value) => [{ id: `error-${Date.now()}`, project_id: selectedProject, action, status: "failed", created_at: new Date().toISOString(), started_at: null, finished_at: new Date().toISOString(), exit_code: null, output: reason.message }, ...value]));
        }}
      />
    </AppShell>
  );
}
