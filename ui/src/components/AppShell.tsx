import {
  AppWindow,
  BarChart3,
  BellRing,
  BookOpenText,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  Clock3,
  FileChartColumn,
  FileText,
  GitBranch,
  GitCommitVertical,
  House,
  KeyRound,
  Layers,
  LayoutList,
  Link2,
  ListChecks,
  ListFilter,
  ListTodo,
  MessagesSquare,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  PanelsTopLeft,
  PenLine,
  Plug,
  Presentation,
  Search,
  Settings,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Tags,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useOverlayMode } from "@/lib/overlayMode";
import { cn } from "@/lib/utils";

import type { ProjectSummary } from "../api/types";
import styles from "./AppShell.module.css";

const SIDEBAR_STATE_KEY = "seo-workbench:sidebar";

const navItemClass = "flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] font-normal transition-colors";
const navIdleClass = "text-ink-muted hover:bg-surface-soft hover:text-ink";
const navActiveClass = "bg-surface-soft font-semibold text-ink";

export type ViewName = "overview" | "timeline" | "plans" | "owners" | "keywords" | "geo" | "pages" | "link-building" | "statistics" | "workflow" | "content" | "reports" | "audits" | "integrations" | "tutorials";
export type AuditSection = "automation";
export type PageSection = "actions" | "inventory" | "links" | "issues";
export type KeywordSection = "pool" | "clusters" | "research";
export type ContentSection = "brief" | "produce";
export type ReportSection = "weekly" | "presentation" | "notify";
export type ConnectionSection = "core" | "optional";

type AppShellProps = {
  projects: ProjectSummary[];
  selectedProject: string | null;
  activeView: ViewName;
  onProjectChange: (projectId: string) => void;
  onNavigate: (view: ViewName) => void;
  activeAuditSection?: AuditSection;
  onAuditSectionChange?: (section: AuditSection) => void;
  activePageSection?: PageSection;
  onPageSectionChange?: (section: PageSection) => void;
  activeKeywordSection?: KeywordSection;
  onKeywordSectionChange?: (section: KeywordSection) => void;
  activeContentSection?: ContentSection;
  onContentSectionChange?: (section: ContentSection) => void;
  activeReportSection?: ReportSection;
  onReportSectionChange?: (section: ReportSection) => void;
  activeConnectionSection?: ConnectionSection;
  onConnectionSectionChange?: (section: ConnectionSection) => void;
  children: ReactNode;
};

type NavSection = { id: string; label: string; icon: LucideIcon };

type NavigationItem = { id: ViewName; label: string; icon: LucideIcon; section?: AuditSection };

const navigation: NavigationItem[] = [
  { id: "overview", label: "Home", icon: House },
  { id: "timeline", label: "Timeline", icon: GitCommitVertical },
  { id: "plans", label: "Plans", icon: ClipboardList },
  { id: "pages", label: "Pages", icon: PanelsTopLeft },
  { id: "owners", label: "Page owners", icon: UserRound },
  { id: "keywords", label: "Keywords", icon: Tags },
  { id: "geo", label: "GEO questions", icon: MessagesSquare },
  { id: "link-building", label: "Link building", icon: Link2 },
  { id: "statistics", label: "Statistics", icon: BarChart3 },
  { id: "audits", label: "Audit", icon: ShieldCheck, section: "automation" },
  { id: "content", label: "Content", icon: FileText },
  { id: "reports", label: "Reports", icon: FileChartColumn },
  { id: "integrations", label: "Connections", icon: KeyRound },
];

const keywordSections: NavSection[] = [
  { id: "pool", label: "Query pool", icon: ListFilter },
  { id: "clusters", label: "Clusters", icon: Layers },
  { id: "research", label: "Research", icon: BookOpenText },
];

const pageSections: NavSection[] = [
  { id: "actions", label: "Actions", icon: ListTodo },
  { id: "inventory", label: "Inventory", icon: LayoutList },
  { id: "links", label: "Links", icon: Share2 },
  { id: "issues", label: "Issues", icon: ShieldAlert },
];

const reportSections: NavSection[] = [
  { id: "weekly", label: "Weekly", icon: CalendarDays },
  { id: "presentation", label: "Presentation", icon: Presentation },
  { id: "notify", label: "Notify", icon: BellRing },
];

const contentSections: NavSection[] = [
  { id: "brief", label: "Brief", icon: FileText },
  { id: "produce", label: "Produce", icon: PenLine },
];

const connectionSections: NavSection[] = [
  { id: "core", label: "Core sources", icon: KeyRound },
  { id: "optional", label: "Optional providers", icon: Plug },
];

function displayHost(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return url;
  }
}

function readCollapsedState() {
  try {
    return window.localStorage.getItem(SIDEBAR_STATE_KEY) === "collapsed";
  } catch {
    return false;
  }
}

function NavIcon({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon aria-hidden="true" size={18} strokeWidth={1.7} className="shrink-0" />;
}

type NavButtonProps = {
  active: boolean;
  collapsed: boolean;
  current?: boolean;
  expanded?: boolean;
  hasPopup?: "dialog";
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  showChevron?: boolean;
};

/** One sidebar row: icon, label, and an optional disclosure chevron. */
function NavButton({ active, collapsed, current = true, expanded, hasPopup, icon: Icon, label, onClick, showChevron = false }: NavButtonProps) {
  const button = (
    <button
      type="button"
      aria-label={collapsed ? label : undefined}
      aria-current={active && current ? "page" : undefined}
      aria-expanded={showChevron ? expanded : undefined}
      aria-haspopup={hasPopup}
      onClick={onClick}
      className={cn(navItemClass, active ? navActiveClass : navIdleClass, expanded && !active && "text-ink", collapsed && cn(styles.collapsedItem, styles.item))}
    >
      <NavIcon icon={Icon} />
      {collapsed ? null : <span className={styles.navLabel}>{label}</span>}
      {showChevron && !collapsed ? (
        <ChevronRight
          aria-hidden="true"
          size={16}
          className={cn("ml-auto shrink-0 text-ink-muted transition-transform duration-150", expanded && "rotate-90")}
        />
      ) : null}
    </button>
  );

  if (!collapsed) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={10}>{label}</TooltipContent>
    </Tooltip>
  );
}

type ExpandableNavItemProps = {
  view: ViewName;
  label: string;
  icon: LucideIcon;
  open: boolean;
  onToggle: () => void;
  subnavLabel: string;
  sections: ReadonlyArray<NavSection>;
  activeView: ViewName;
  activeSection: string | undefined;
  onSectionChange: (section: string) => void;
  collapsed: boolean;
};

function ExpandableNavItem({ view, label, icon, open, onToggle, subnavLabel, sections, activeView, activeSection, onSectionChange, collapsed }: ExpandableNavItemProps) {
  const [flyoutOpen, setFlyoutOpen] = useState(false);
  const isViewActive = activeView === view;

  useEffect(() => {
    if (!collapsed) setFlyoutOpen(false);
  }, [collapsed]);

  if (collapsed) {
    return (
      <DropdownMenu open={flyoutOpen} onOpenChange={setFlyoutOpen}>
        <Tooltip open={flyoutOpen ? false : undefined}>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={label}
                aria-current={isViewActive ? "page" : undefined}
                className={cn(navItemClass, isViewActive ? navActiveClass : navIdleClass, styles.collapsedItem, styles.item)}
              >
                <NavIcon icon={icon} />
                <span className={styles.collapsedSubIndicator} data-active={isViewActive ? "true" : undefined} aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={10}>{label}</TooltipContent>
        </Tooltip>
        <DropdownMenuContent side="right" align="start" sideOffset={10} className={styles.flyoutMenu}>
          <DropdownMenuLabel className={styles.flyoutHeader}>{label}</DropdownMenuLabel>
          {sections.map((section) => {
            const SectionIcon = section.icon;
            const isActive = isViewActive && activeSection === section.id;
            return (
              <DropdownMenuItem
                key={section.id}
                data-active={isActive ? "true" : undefined}
                className={styles.flyoutItem}
                onSelect={() => {
                  onSectionChange(section.id);
                  setFlyoutOpen(false);
                }}
              >
                <SectionIcon aria-hidden="true" size={15} strokeWidth={1.7} className="shrink-0" />
                <span>{section.label}</span>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  const shown = open && !collapsed;
  return (
    <div>
      <NavButton
        active={isViewActive && !open}
        collapsed={collapsed}
        expanded={open}
        icon={icon}
        label={label}
        onClick={onToggle}
        showChevron
      />
      <div className={styles.subnavWrap} data-open={shown} aria-hidden={!shown} inert={!shown}>
        <div className={styles.subnavClip}>
          <div className={styles.subnav} aria-label={subnavLabel}>
            {sections.map((section) => {
              const SectionIcon = section.icon;
              const isActive = isViewActive && activeSection === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => onSectionChange(section.id)}
                  className={isActive ? styles.subnavItemActive : styles.subnavItem}
                >
                  <SectionIcon aria-hidden="true" size={16} strokeWidth={1.7} className="shrink-0" />
                  <span className="truncate">{section.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppShell({
  projects,
  selectedProject,
  activeView,
  onProjectChange,
  onNavigate,
  activeAuditSection = "automation",
  onAuditSectionChange,
  activePageSection = "actions",
  onPageSectionChange,
  activeKeywordSection = "pool",
  onKeywordSectionChange,
  activeContentSection = "brief",
  onContentSectionChange,
  activeReportSection = "weekly",
  onReportSectionChange,
  activeConnectionSection = "core",
  onConnectionSectionChange,
  children,
}: AppShellProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const settingsTrigger = useRef<HTMLDivElement>(null);
  const [openViews, setOpenViews] = useState<Set<ViewName>>(() => new Set([activeView]));
  const [collapsed, setCollapsed] = useState(readCollapsedState);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { mode: overlayMode, setMode: setOverlayMode } = useOverlayMode();
  const [query, setQuery] = useState("");
  const [navEdges, setNavEdges] = useState({ top: false, bottom: false, atStart: true });
  const navRef = useRef<HTMLDivElement>(null);
  // jsdom has no ResizeObserver; the frost still tracks scrolling without it.
  const ResizeObserverCtor = typeof ResizeObserver === "undefined" ? null : ResizeObserver;
  const project = projects.find((item) => item.id === selectedProject);
  // Audits has no subnavigation: its single Schedule section is the Audit row itself.
  const expandable: Partial<Record<ViewName, { activeSection: string; sections: ReadonlyArray<NavSection>; subnavLabel: string; onSectionChange: (section: string) => void }>> = {
    pages: { activeSection: activePageSection, sections: pageSections, subnavLabel: "Page sections", onSectionChange: (section) => onPageSectionChange?.(section as PageSection) },
    keywords: { activeSection: activeKeywordSection, sections: keywordSections, subnavLabel: "Keyword sections", onSectionChange: (section) => onKeywordSectionChange?.(section as KeywordSection) },
    content: { activeSection: activeContentSection, sections: contentSections, subnavLabel: "Content sections", onSectionChange: (section) => onContentSectionChange?.(section as ContentSection) },
    reports: { activeSection: activeReportSection, sections: reportSections, subnavLabel: "Report sections", onSectionChange: (section) => onReportSectionChange?.(section as ReportSection) },
    integrations: { activeSection: activeConnectionSection, sections: connectionSections, subnavLabel: "Connection sections", onSectionChange: (section) => onConnectionSectionChange?.(section as ConnectionSection) },
  };

  useEffect(() => {
    if (expandable[activeView]) setOpenViews((current) => new Set(current).add(activeView));
  }, [activeView]);

  // Drives the frosted fades that separate a long navigation list from the fixed sections around it.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const updateEdges = () => {
      const top = nav.scrollTop > 2;
      const bottom = nav.scrollTop + nav.clientHeight < nav.scrollHeight - 2;
      const atStart = nav.scrollTop <= 2;
      setNavEdges((current) => current.top === top && current.bottom === bottom && current.atStart === atStart ? current : { top, bottom, atStart });
    };
    updateEdges();
    nav.addEventListener("scroll", updateEdges, { passive: true });
    window.addEventListener("resize", updateEdges);
    const observer = ResizeObserverCtor ? new ResizeObserverCtor(updateEdges) : null;
    observer?.observe(nav);
    for (const child of Array.from(nav.children)) observer?.observe(child);
    return () => {
      nav.removeEventListener("scroll", updateEdges);
      window.removeEventListener("resize", updateEdges);
      observer?.disconnect();
    };
  }, [collapsed, query]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STATE_KEY, collapsed ? "collapsed" : "expanded");
    } catch {
      // The sidebar still works when storage is unavailable.
    }
  }, [collapsed]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCollapsed(false);
        requestAnimationFrame(() => searchRef.current?.focus());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    if (next) setQuery("");
  };

  const expandSearch = () => {
    setCollapsed(false);
    requestAnimationFrame(() => searchRef.current?.focus());
  };

  const normalizedQuery = query.trim().toLowerCase();
  const queryActive = normalizedQuery.length > 0;
  const matches = (label: string) => label.toLowerCase().includes(normalizedQuery);
  const isVisible = (id: ViewName, label: string) =>
    !queryActive || matches(label) || (expandable[id]?.sections.some((section) => matches(section.label)) ?? false);
  const primaryNavigation = navigation.filter(({ id, label }) => id !== "integrations" && isVisible(id, label));
  const connectionsItem = navigation.find(({ id }) => id === "integrations");
  const connectionsMatches = matches("Connections") || (expandable.integrations?.sections.some((section) => matches(section.label)) ?? false);
  const noMatches = queryActive && primaryNavigation.length === 0 && !connectionsMatches && !matches("Methods") && !matches("Guides");

  const navigateSection = (view: ViewName, section: string) => {
    setOpenViews((current) => new Set(current).add(view));
    onNavigate(view);
    expandable[view]?.onSectionChange(section);
  };

  const renderNavItem = ({ id, label, icon: Icon, section }: NavigationItem) => {
    const config = expandable[id];
    if (config) {
      const sections = queryActive
        ? matches(label)
          ? config.sections
          : config.sections.filter((section) => matches(section.label))
        : config.sections;
      return (
        <ExpandableNavItem
          key={id}
          view={id}
          label={label}
          icon={Icon}
          open={queryActive || openViews.has(id)}
          onToggle={() => {
            if (collapsed) setCollapsed(false);
            setOpenViews((current) => {
              const next = new Set(current);
              next.has(id) ? next.delete(id) : next.add(id);
              return next;
            });
            onNavigate(id);
          }}
          subnavLabel={config.subnavLabel}
          sections={sections}
          activeView={activeView}
          activeSection={config.activeSection}
          onSectionChange={(section) => navigateSection(id, section)}
          collapsed={collapsed}
        />
      );
    }
    return (
      <NavButton
        key={id}
        active={activeView === id}
        collapsed={collapsed}
        current={!section || activeAuditSection === section}
        icon={Icon}
        label={label}
        onClick={() => section ? navigateSection(id, section) : onNavigate(id)}
      />
    );
  };

  return (    <div className={styles.shell} data-collapsed={collapsed ? "true" : undefined}>
      <aside aria-label="Workbench navigation" className={cn(styles.sidebar, "sticky top-3 mx-3 flex h-[calc(100vh-24px)] w-[var(--sidebar-width)] shrink-0 flex-col overflow-hidden rounded-2xl border border-separator bg-surface shadow-[var(--shadow-sidebar)] transition-[width] duration-200 ease-out")}>
        <div className={cn("px-2 pt-3", collapsed && styles.group)}>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label={`Switch project: ${project?.name || "No project"}`}
            className={cn("flex w-full items-center gap-2 rounded-lg text-left transition-colors hover:bg-surface-soft", collapsed ? cn(styles.collapsedIdentity, styles.item) : "px-2 py-1.5")}
          >
            <span className="grid size-6 shrink-0 place-items-center rounded-md bg-graphite font-mono text-[10px] font-medium text-white">{(project?.name || project?.id || "S").slice(0, 1).toUpperCase()}</span>
            {collapsed ? null : <span className="grid min-w-0 gap-0.5"><strong className="truncate text-[12px] font-semibold text-ink">{project?.name || "No project"}</strong><small className="truncate text-[10px] font-normal text-muted-foreground">{project ? displayHost(project.url) : "Local workspace"}</small></span>}
          </button>
        </div>
        <div className={cn("px-2 pb-2", collapsed ? cn(styles.group, "flex flex-col gap-1 pt-2") : "flex items-center gap-1.5 pt-2")}>
          {collapsed ? (
            <>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" aria-label="Expand sidebar" onClick={() => setCollapsed(false)} className="grid size-9 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-soft hover:text-ink">
                    <PanelLeftOpen aria-hidden="true" size={18} strokeWidth={1.7} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right" sideOffset={10}>Expand sidebar</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" aria-label="Search navigation" onClick={expandSearch} className="grid size-9 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-soft hover:text-ink">
                    <Search aria-hidden="true" size={18} strokeWidth={1.7} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right" sideOffset={10}>Search navigation</TooltipContent>
              </Tooltip>
            </>
          ) : (
            <>
              <div className="relative min-w-0 flex-1">
                <Search aria-hidden="true" size={15} strokeWidth={1.8} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted" />
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => { if (event.key === "Escape") setQuery(""); }}
                  aria-label="Search navigation"
                  placeholder="Search"
                  className="h-9 w-full rounded-lg border border-separator-strong bg-canvas pl-8 pr-14 text-[13px] text-ink placeholder:text-muted-foreground focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary-wash"
                />
                {query ? (
                  <button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-ink-muted transition-colors hover:bg-surface-soft hover:text-ink">
                    <X aria-hidden="true" size={14} />
                  </button>
                ) : (
                  <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-separator-strong bg-surface px-1.5 py-0.5 font-mono text-[10px] leading-none text-ink-muted">Ctrl K</kbd>
                )}
              </div>
              <button type="button" aria-label="Collapse sidebar" onClick={toggleCollapsed} className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-soft hover:text-ink">
                <PanelLeftClose aria-hidden="true" size={17} strokeWidth={1.7} />
              </button>
            </>
          )}
        </div>

        <div className={styles.navRegion} data-top={navEdges.top ? "true" : undefined} data-bottom={navEdges.bottom ? "true" : undefined} data-start={navEdges.atStart ? "true" : undefined}>
          <div ref={navRef} className={cn("min-h-0 flex-1 overflow-y-auto pb-2", collapsed ? "px-0" : "px-2", styles.navScroll)}>
            {primaryNavigation.length > 0 ? (
              <nav aria-label="Workbench" className={cn("grid gap-0.5", collapsed && styles.group)}>
                {!collapsed ? <p className="px-2 pb-1 pt-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted">Navigate</p> : null}
                {primaryNavigation.map(renderNavItem)}
              </nav>
            ) : null}
            {noMatches ? <p className="px-2 py-6 text-center text-xs text-muted-foreground">No matches</p> : null}
          </div>
        </div>

        <div ref={settingsTrigger} className={cn("grid gap-0.5 p-2", collapsed && styles.group)}>
          <NavButton active={settingsOpen} current={false} collapsed={collapsed} hasPopup="dialog" icon={Settings} label="Settings" onClick={() => setSettingsOpen(true)} />
          {connectionsItem ? renderNavItem(connectionsItem) : null}
          <NavButton active={activeView === "workflow"} collapsed={collapsed} icon={GitBranch} label="Methods" onClick={() => onNavigate("workflow")} />
          <NavButton active={activeView === "tutorials"} collapsed={collapsed} icon={CircleHelp} label="Guides" onClick={() => onNavigate("tutorials")} />
        </div>
      </aside>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent
          aria-describedby="settings-description"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            settingsTrigger.current?.querySelector("button")?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle asChild><h3>Settings</h3></DialogTitle>
            <DialogDescription id="settings-description">Choose the project and interface preferences for this workspace.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted">Project</p>
              <div role="radiogroup" aria-label="Project" className="grid max-h-[42vh] gap-1 overflow-y-auto">
                {projects.length > 0 ? projects.map((item) => {
                  const selected = item.id === selectedProject;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        onProjectChange(item.id);
                        setSettingsOpen(false);
                      }}
                      className={cn(
                        "flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors",
                        selected ? "border-primary bg-primary-wash" : "border-separator hover:border-separator-strong hover:bg-surface-soft",
                      )}
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-graphite font-mono text-[11px] font-medium text-white">{(item.name || item.id).slice(0, 1).toUpperCase()}</span>
                      <span className="grid min-w-0 flex-1 gap-0.5">
                        <span className="truncate text-[13px] font-semibold text-ink">{item.name || item.id}</span>
                        <small className="truncate text-[11px] font-normal text-muted-foreground">{displayHost(item.url)}</small>
                      </span>
                      {selected ? <Check aria-hidden="true" size={16} className="shrink-0 text-primary" /> : null}
                    </button>
                  );
                }) : <p className="py-4 text-center text-xs text-muted-foreground">No projects available.</p>}
              </div>
            </div>
            <div className="grid gap-2 border-t border-separator pt-3">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted">Detail panels</p>
              <div role="radiogroup" aria-label="Detail panel layout" className="grid grid-cols-2 gap-2">
                {([
                  { id: "drawer", label: "Side drawer", detail: "Inset panel on the right", icon: PanelRight },
                  { id: "dialog", label: "Centered dialog", detail: "Focused popup window", icon: AppWindow },
                ] as const).map(({ id, label, detail, icon: Icon }) => {
                  const selected = overlayMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setOverlayMode(id)}
                      className={cn(
                        "flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors",
                        selected ? "border-primary bg-primary-wash" : "border-separator hover:border-separator-strong hover:bg-surface-soft",
                      )}
                    >
                      <Icon aria-hidden="true" size={16} className={cn("mt-0.5 shrink-0", selected ? "text-primary" : "text-ink-muted")} />
                      <span className="grid min-w-0 flex-1 gap-0.5">
                        <span className="text-[12.5px] font-semibold text-ink">{label}</span>
                        <small className="text-[11px] font-normal leading-tight text-muted-foreground">{detail}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <div className={styles.workspace}>
        <main id="main-content" className={styles.main}>{children}</main>
      </div>
    </div>
  );
}
