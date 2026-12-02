import { AlertTriangle, CalendarClock, ChevronDown, ChevronRight, FileText, Filter, FolderPlus, Loader2, Star } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";

import { updateReportStar } from "../../api/client";
import type { CarriedOverTrack, ContentJobAction, Job, ReportFollowUp, SubReportSummary, WeeklyReportSummary } from "../../api/types";
import { ExpandingSearch, FilterChips, GhostIconButton, GhostPopover, WorkbenchFrame, WorkbenchTabs, chrome, type FilterChip } from "../../components/WorkbenchChrome";
import { useDebouncedValue, useReportArchive } from "../../hooks/useWorkbenchData";
import { SUBREPORT_CATEGORY_LABELS, SUBREPORT_CATEGORY_ORDER, SubReportLibrary } from "./SubReportLibrary";
import styles from "./WeeklySection.module.css";

type Props = {
  projectId: string;
  jobs: Job[];
  refreshKey: number;
  onOpenFile: (path: string) => void;
  onRunContentAction: (action: ContentJobAction) => Promise<void>;
};

type DeskTab = "weekly" | "library";

const MONTH_OPTIONS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function weekNumber(week: WeeklyReportSummary) {
  return String(week.week).padStart(2, "0");
}

function isoWeekDateBounds(year: number, week: number): [string, string] {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const dayOfWeek = jan4.getUTCDay() || 7;
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - dayOfWeek + 1 + (week - 1) * 7);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
  return [fmt(monday), fmt(sunday)];
}

function ReportStarButton({ path, starred, onToggle }: { path: string; starred: boolean; onToggle: (path: string, starred: boolean, previous: boolean) => Promise<void> }) {
  const label = starred ? `Unstar ${path}` : `Star ${path}`;
  return <button type="button" className={styles.starButton} aria-label={label} aria-pressed={starred} title={label} onClick={() => void onToggle(path, !starred, starred)}><Star aria-hidden="true" size={14} fill={starred ? "currentColor" : "none"} /></button>;
}

function FollowUpRow({ follow, onOpenFile }: { follow: ReportFollowUp; onOpenFile: (path: string) => void }) {
  const primary = follow.title || follow.text;
  const detail = follow.title && follow.detail ? follow.detail : "";
  return (
    <li>
      <button type="button" className={styles.followUpOpen} onClick={() => onOpenFile(follow.path)} aria-label={`Open week ${follow.week}`}>
        <time>{follow.date}</time>
        <span className={styles.followUpBody}>
          <strong>{primary}</strong>
          {detail ? <span className={styles.followUpDetail}>{detail}</span> : null}
        </span>
        <small>W{String(follow.week).padStart(2, "0")}</small>
      </button>
    </li>
  );
}

function TrackRow({ track, onOpenFile }: { track: CarriedOverTrack; onOpenFile: (path: string) => void }) {
  return (
    <li className={styles.trackRow}>
      <span className={styles.trackTask}>{track.label || track.task}</span>
      <span className={styles.trackSpans}>顺延 {track.spans} 周</span>
      <span className={styles.trackWeeks}>
        {track.entries.map((entry) => (
          <button key={entry.path} type="button" onClick={() => onOpenFile(entry.path)} aria-label={`Open week ${entry.week}`}>
            W{String(entry.week).padStart(2, "0")}
          </button>
        ))}
      </span>
    </li>
  );
}

export function WeeklySection({ projectId, jobs, refreshKey, onOpenFile, onRunContentAction }: Props) {
  const [activeTab, setActiveTab] = useState<DeskTab>("weekly");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [starredOnly, setStarredOnly] = useState(false);
  const [starOverrides, setStarOverrides] = useState<Record<string, boolean>>({});
  const [starError, setStarError] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const reduce = useReducedMotion();
  const debouncedQuery = useDebouncedValue(query, 250);
  const params = useMemo(() => ({
    q: debouncedQuery || undefined,
    category: category || undefined,
    year: year ? Number(year) : undefined,
    month: month ? Number(month) : undefined,
  }), [debouncedQuery, category, year, month]);
  const { archive, error: loadError } = useReportArchive(projectId, refreshKey, params);
  const running = jobs.some((job) => job.status === "running" || job.status === "queued");

  useEffect(() => {
    setStarOverrides({});
    setStarError(null);
    setSelectedPath(null);
    setHistoryOpen(false);
  }, [projectId]);

  const isStarred = (path: string, fallback: boolean) => Object.prototype.hasOwnProperty.call(starOverrides, path) ? starOverrides[path] : fallback;

  const toggleStar = async (path: string, next: boolean, previous: boolean) => {
    setStarError(null);
    setStarOverrides((current) => ({ ...current, [path]: next }));
    try {
      await updateReportStar(projectId, path, next);
    } catch (reason) {
      setStarOverrides((current) => ({ ...current, [path]: previous }));
      setStarError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const scaffold = async () => {
    setActionError(null);
    try {
      await onRunContentAction({ action: "reports-new" });
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const handleCategoryChange = (nextCategory: string) => {
    setCategory(nextCategory);
    if (nextCategory) setActiveTab("library");
  };

  const visibleWeekly = (archive?.weekly || []).filter((week) => !starredOnly || isStarred(week.path, week.starred));
  const visibleSubReports = (archive?.sub_reports || []).filter((report) => !starredOnly || isStarred(report.path, report.starred));
  const selectedWeek = visibleWeekly.find((week) => week.path === selectedPath) || visibleWeekly[0] || null;

  const weekSubReports = useMemo(() => {
    if (!selectedWeek) return [] as SubReportSummary[];
    const [weekStart, weekEnd] = isoWeekDateBounds(selectedWeek.year, selectedWeek.week);
    const linkedSet = new Set(selectedWeek.linked_reports || []);
    return visibleSubReports.filter(
      (report) => linkedSet.has(report.path) || (report.date >= weekStart && report.date <= weekEnd),
    );
  }, [selectedWeek, visibleSubReports]);

  const weeksByYear = visibleWeekly.reduce<Array<[number, WeeklyReportSummary[]]>>((groups, week) => {
    const last = groups[groups.length - 1];
    if (last && last[0] === week.year) last[1].push(week);
    else groups.push([week.year, [week]]);
    return groups;
  }, []);

  const yearOptions = (() => {
    const years = new Set<number>();
    archive?.weekly.forEach((week) => years.add(week.year));
    if (year) years.add(Number(year));
    return [...years].sort((left, right) => right - left);
  })();

  const followUpPartition = useMemo(() => {
    const all = archive?.progress.follow_ups || [];
    const latestYear = archive?.latest_week?.year;
    const latestWeekNo = archive?.latest_week?.week;
    const isLatestEntry = (item: ReportFollowUp) =>
      typeof item.is_latest === "boolean"
        ? item.is_latest
        : (latestYear !== undefined && latestWeekNo !== undefined && item.year === latestYear && item.week === latestWeekNo);

    const current = all.filter(isLatestEntry);
    const historicalOverdue = all.filter((item) => !isLatestEntry(item) && item.state === "overdue");
    return {
      currentOverdue: current.filter((item) => item.state === "overdue"),
      currentUpcoming: current.filter((item) => item.state === "upcoming"),
      currentFuture: current.filter((item) => item.state === "future" || item.state === "unknown"),
      historicalOverdue,
      currentCount: current.length,
    };
  }, [archive]);

  const starredCount = (archive?.weekly || []).filter((week) => isStarred(week.path, week.starred)).length + (archive?.sub_reports || []).filter((report) => isStarred(report.path, report.starred)).length;
  const activeFilters = [category, year, month].filter(Boolean).length + (starredOnly ? 1 : 0);
  const filtering = Boolean(params.q || params.category || params.year || params.month || starredOnly);
  const latestWeek = archive?.latest_week ? `W${String(archive.latest_week.week).padStart(2, "0")}` : "—";

  const clearFilters = () => {
    setCategory("");
    setYear("");
    setMonth("");
    setStarredOnly(false);
  };

  const filterChips: FilterChip[] = [
    category ? { key: "category", label: "Category", value: SUBREPORT_CATEGORY_LABELS[category] || category, onRemove: () => setCategory("") } : null,
    year ? { key: "year", label: "Year", value: year, onRemove: () => setYear("") } : null,
    month ? { key: "month", label: "Month", value: MONTH_OPTIONS[Number(month) - 1] || month, onRemove: () => setMonth("") } : null,
    starredOnly ? { key: "starred", label: "View", value: "Starred", onRemove: () => setStarredOnly(false) } : null,
  ].filter((chip): chip is FilterChip => Boolean(chip));

  return (
    <section className={styles.page} aria-labelledby="weekly-heading">
      <h1 id="weekly-heading" className="srOnly">Weekly</h1>

      <WorkbenchFrame
        busy={running}
        above={<>
          {actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
          {loadError ? <p className={styles.error} role="alert">{loadError}</p> : null}
          {starError ? <p className={styles.error} role="alert">{starError}</p> : null}
        </>}
        bar={<>
          <div className={chrome.left}>
            <span className={chrome.barTitle}>Weekly desk</span>
            <span className={chrome.divider} />
            <WorkbenchTabs
              label="Reports view"
              value={activeTab}
              onChange={setActiveTab}
              items={[
                { id: "weekly", label: "Weekly", count: archive?.weekly.length || 0 },
                { id: "library", label: "Sub-reports", count: archive?.sub_reports.length || 0 },
              ]}
            />
            <span className={chrome.divider} />
            <span className={chrome.summary}>
              <span>latest <b>{latestWeek}</b></span>
            </span>
          </div>
          <div className={chrome.right}>
            <ExpandingSearch label="Search reports" placeholder="Search reports by topic" value={query} onChange={setQuery} />
            <GhostPopover label="Toggle filters" badge={activeFilters || undefined} trigger={<Filter aria-hidden="true" size={15} />} panelClassName={chrome.filtersPanel}>
              <div className={chrome.fields}>
                <label className={chrome.field}><span>Category</span>
                  <select aria-label="Filter by category" value={category} onChange={(event) => handleCategoryChange(event.target.value)}>
                    <option value="">All</option>
                    {SUBREPORT_CATEGORY_ORDER.map((key) => <option key={key} value={key}>{SUBREPORT_CATEGORY_LABELS[key] || key}</option>)}
                  </select>
                </label>
                <label className={chrome.field}><span>Year</span>
                  <select aria-label="Filter by year" value={year} onChange={(event) => setYear(event.target.value)}>
                    <option value="">All</option>
                    {yearOptions.map((value) => <option key={value} value={String(value)}>{value}</option>)}
                  </select>
                </label>
                <label className={chrome.field}><span>Month</span>
                  <select aria-label="Filter by month" value={month} onChange={(event) => setMonth(event.target.value)}>
                    <option value="">All</option>
                    {MONTH_OPTIONS.map((label, index) => <option key={label} value={String(index + 1)}>{label}</option>)}
                  </select>
                </label>
              </div>
              <div className={chrome.popoverActions}><span>{activeFilters ? `${activeFilters} applied` : "No filters"}</span>{activeFilters ? <button type="button" className={chrome.textAction} onClick={clearFilters}>Clear all</button> : null}</div>
            </GhostPopover>
            <GhostIconButton label={starredOnly ? "Show all reports" : "Show starred reports"} pressed={starredOnly} badge={starredCount || undefined} onClick={() => setStarredOnly((value) => !value)}>
              <Star aria-hidden="true" size={15} fill={starredOnly ? "currentColor" : "none"} />
            </GhostIconButton>
            <button type="button" className={styles.newReport} aria-label="New weekly report" disabled={running} onClick={() => void scaffold()}>
              {running ? <Loader2 aria-hidden="true" size={14} className={styles.spinning} /> : <FolderPlus aria-hidden="true" size={14} />}
              <span>New report</span>
            </button>
          </div>
        </>}
        chips={filterChips.length ? <FilterChips chips={filterChips} onClear={clearFilters} /> : null}
      >
        {activeTab === "library" ? (
          <SubReportLibrary
            reports={visibleSubReports}
            activeCategory={category}
            onCategoryChange={handleCategoryChange}
            starredOnly={starredOnly}
            onToggleStarredOnly={() => setStarredOnly((value) => !value)}
            isStarred={isStarred}
            onToggleStar={toggleStar}
            onOpenFile={onOpenFile}
            filtering={filtering}
          />
        ) : (
          <div className={styles.layout}>
            <aside className={styles.rail} aria-label="Weekly archive">
              <div className={styles.railHead}>
                <span>Archive</span>
              </div>
              <div className={styles.railScroll}>
                {!archive ? <p className={styles.railEmpty}>Loading weekly archive…</p> : null}
                {archive && visibleWeekly.length === 0 ? <p className={styles.railEmpty}>{filtering ? "No weeks match the current filters." : "No weekly reports yet."}</p> : null}
                {weeksByYear.map(([groupYear, weeks]) => (
                  <div className={styles.yearGroup} key={groupYear}>
                    <div className={styles.yearLabel}>{groupYear}</div>
                    {weeks.map((week) => {
                      const active = selectedWeek?.path === week.path;
                      return (
                        <div className={styles.weekRow} data-active={active ? "true" : undefined} key={week.path}>
                          {active ? <motion.span layoutId="weekly-selected-week" className={styles.weekPill} transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} /> : null}
                          <button type="button" className={styles.weekButton} aria-current={active ? "page" : undefined} aria-label={`Select ${week.year} Week ${weekNumber(week)}`} onClick={() => setSelectedPath(week.path)}>
                            <span className={styles.weekNo}>W{weekNumber(week)}</span>
                            <span className={styles.weekDates}>{week.start} → {week.end}</span>
                            <span className={styles.weekCounts}>速览 {week.checked}/{week.total} · 遗留 {week.carry_over}</span>
                          </button>
                          <ReportStarButton path={week.path} starred={isStarred(week.path, week.starred)} onToggle={toggleStar} />
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </aside>

            <div className={styles.desk}>
              {!archive ? <p className={styles.loading}>Loading weekly archive…</p> : (
                <>
                  <section className={styles.attention} aria-label="Report follow-ups">
                    <div className={styles.attentionBlock}>
                      <div className={styles.attentionHead}><CalendarClock aria-hidden="true" size={14} /><h3>Follow-ups</h3></div>
                      {followUpPartition.currentCount === 0 && followUpPartition.historicalOverdue.length === 0 ? (
                        <span className={styles.empty}>No follow-up dates tracked yet.</span>
                      ) : (
                        <>
                          {followUpPartition.currentCount === 0 ? (
                            <span className={styles.empty}>No pending follow-ups in latest week.</span>
                          ) : (
                            <div className={styles.followColumns}>
                              {followUpPartition.currentOverdue.length ? (
                                <div className={styles.followGroup}>
                                  <h4 className={styles.groupOverdue}><AlertTriangle aria-hidden="true" size={12} />Overdue</h4>
                                  <ul className={styles.followList}>{followUpPartition.currentOverdue.map((follow) => <FollowUpRow key={`${follow.path}-${follow.date}-${follow.text}`} follow={follow} onOpenFile={onOpenFile} />)}</ul>
                                </div>
                              ) : null}
                              {followUpPartition.currentUpcoming.length ? (
                                <div className={styles.followGroup}>
                                  <h4 className={styles.groupUpcoming}>This week</h4>
                                  <ul className={styles.followList}>{followUpPartition.currentUpcoming.map((follow) => <FollowUpRow key={`${follow.path}-${follow.date}-${follow.text}`} follow={follow} onOpenFile={onOpenFile} />)}</ul>
                                </div>
                              ) : null}
                              {followUpPartition.currentFuture.length ? (
                                <div className={styles.followGroup}>
                                  <h4>Upcoming</h4>
                                  <ul className={styles.followList}>{followUpPartition.currentFuture.map((follow) => <FollowUpRow key={`${follow.path}-${follow.date}-${follow.text}`} follow={follow} onOpenFile={onOpenFile} />)}</ul>
                                </div>
                              ) : null}
                            </div>
                          )}
                          {followUpPartition.historicalOverdue.length ? (
                            <div className={styles.historyWrap}>
                              <button
                                type="button"
                                className={styles.historyToggle}
                                aria-expanded={historyOpen}
                                onClick={() => setHistoryOpen((open) => !open)}
                              >
                                {historyOpen ? <ChevronDown aria-hidden="true" size={13} /> : <ChevronRight aria-hidden="true" size={13} />}
                                <span>历史周未闭环参考 ({followUpPartition.historicalOverdue.length})</span>
                              </button>
                              {historyOpen ? (
                                <ul className={styles.followList}>
                                  {followUpPartition.historicalOverdue.map((follow) => (
                                    <FollowUpRow key={`hist-${follow.path}-${follow.date}-${follow.text}`} follow={follow} onOpenFile={onOpenFile} />
                                  ))}
                                </ul>
                              ) : null}
                            </div>
                          ) : null}
                        </>
                      )}
                    </div>
                    <div className={styles.attentionBlock}>
                      <div className={styles.attentionHead}><h3>Still open</h3></div>
                      {archive.progress.carried_over_tracks.length === 0 ? <span className={styles.empty}>Nothing carried across multiple weeks.</span> : (
                        <ul className={styles.trackList}>{archive.progress.carried_over_tracks.map((track) => <TrackRow key={track.task} track={track} onOpenFile={onOpenFile} />)}</ul>
                      )}
                    </div>
                  </section>

                  {selectedWeek ? (
                    <article className={styles.dossier} aria-labelledby="weekly-selected-heading">
                      <header className={styles.hero}>
                        <div className={styles.heroTitle}>
                          <span className={styles.kicker}>Work archive</span>
                          <h2 id="weekly-selected-heading"><span className={styles.heroYear}>{selectedWeek.year}</span> Week {weekNumber(selectedWeek)}</h2>
                          <p className={styles.heroDisplay} aria-hidden="true"><span className={styles.heroYear}>{selectedWeek.year}</span> Week {weekNumber(selectedWeek)}</p>
                          <p className={styles.dateRange}>{selectedWeek.start} → {selectedWeek.end}</p>
                        </div>
                        <button type="button" className={styles.openReport} onClick={() => onOpenFile(selectedWeek.path)}><FileText aria-hidden="true" size={15} />Open report</button>
                      </header>
                      {selectedWeek.follow_ups.length ? (
                        <section className={styles.weekFollowUps} aria-label="Selected week follow-ups">
                          <h3>Follow-ups in this week</h3>
                          <ul>
                            {selectedWeek.follow_ups.map((follow) => (
                              <li key={`${selectedWeek.path}-${follow.date}-${follow.text}`}>
                                <time>{follow.date}</time>
                                <span>{follow.title ? <><strong>{follow.title}</strong>{follow.detail ? ` — ${follow.detail}` : ""}</> : follow.text}</span>
                              </li>
                            ))}
                          </ul>
                        </section>
                      ) : null}
                      {weekSubReports.length ? (
                        <section className={styles.weekRecords} aria-label="This week sub-reports">
                          <div className={styles.weekRecordsHead}>
                            <h3>This week&apos;s sub-reports <small>{weekSubReports.length}</small></h3>
                            <button type="button" className={styles.viewAllLink} onClick={() => setActiveTab("library")}>View all sub-reports</button>
                          </div>
                          <ul className={styles.weekRecordsList}>
                            {weekSubReports.map((report) => (
                              <li key={report.path} className={styles.weekRecordRow}>
                                <button type="button" className={styles.weekRecordOpen} onClick={() => onOpenFile(report.path)}>
                                  <span className={styles.weekRecordBadge}>{SUBREPORT_CATEGORY_LABELS[report.category] || report.category}</span>
                                  <span className={styles.weekRecordTitle}>{report.title || report.topic}</span>
                                  <time>{report.date.slice(0, 4)}-{report.date.slice(4, 6)}-{report.date.slice(6, 8)}</time>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </section>
                      ) : null}
                    </article>
                  ) : (
                    <div className={styles.emptyMain}><FileText aria-hidden="true" size={22} /><strong>No week to preview.</strong><span>{filtering ? "Clear the filters to see the work archive." : "Scaffold a weekly report to begin the archive."}</span></div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </WorkbenchFrame>
    </section>
  );
}
