import { AlertTriangle, CalendarClock, FileText, Filter, FolderPlus, Loader2, Star } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";

import { updateReportStar } from "../../api/client";
import type { CarriedOverTrack, ContentJobAction, Job, ReportFollowUp, WeeklyReportSummary } from "../../api/types";
import { ExpandingSearch, FilterChips, GhostIconButton, GhostPopover, WorkbenchFrame, chrome, type FilterChip } from "../../components/WorkbenchChrome";
import { useDebouncedValue, useReportArchive } from "../../hooks/useWorkbenchData";
import styles from "./WeeklySection.module.css";

type Props = {
  projectId: string;
  jobs: Job[];
  refreshKey: number;
  onOpenFile: (path: string) => void;
  onRunContentAction: (action: ContentJobAction) => Promise<void>;
};

const CATEGORY_ORDER = ["tech", "content", "ops", "decision", "outcome"];
const CATEGORY_LABELS: Record<string, string> = {
  tech: "Technical",
  content: "Content",
  ops: "Operations",
  decision: "Decisions",
  outcome: "Outcomes",
};
const MONTH_OPTIONS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function weekNumber(week: WeeklyReportSummary) {
  return String(week.week).padStart(2, "0");
}

function ReportStarButton({ path, starred, onToggle }: { path: string; starred: boolean; onToggle: (path: string, starred: boolean, previous: boolean) => Promise<void> }) {
  const label = starred ? `Unstar ${path}` : `Star ${path}`;
  return <button type="button" className={styles.starButton} aria-label={label} aria-pressed={starred} title={label} onClick={() => void onToggle(path, !starred, starred)}><Star aria-hidden="true" size={14} fill={starred ? "currentColor" : "none"} /></button>;
}

function FollowUpRow({ follow, onOpenFile }: { follow: ReportFollowUp; onOpenFile: (path: string) => void }) {
  return (
    <li>
      <button type="button" className={styles.followUpOpen} onClick={() => onOpenFile(follow.path)} aria-label={`Open week ${follow.week}`}>
        <time>{follow.date}</time>
        <span>{follow.text}</span>
        <small>W{String(follow.week).padStart(2, "0")}</small>
      </button>
    </li>
  );
}

function TrackRow({ track, onOpenFile }: { track: CarriedOverTrack; onOpenFile: (path: string) => void }) {
  return (
    <li className={styles.trackRow}>
      <span className={styles.trackTask}>{track.task}</span>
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
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [starredOnly, setStarredOnly] = useState(false);
  const [starOverrides, setStarOverrides] = useState<Record<string, boolean>>({});
  const [starError, setStarError] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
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

  const visibleWeekly = (archive?.weekly || []).filter((week) => !starredOnly || isStarred(week.path, week.starred));
  const visibleSubReports = (archive?.sub_reports || []).filter((report) => !starredOnly || isStarred(report.path, report.starred));
  const selectedWeek = visibleWeekly.find((week) => week.path === selectedPath) || visibleWeekly[0] || null;

  const categoryReports = visibleSubReports.reduce<Record<string, typeof visibleSubReports>>((result, report) => {
    (result[report.category] ||= []).push(report);
    return result;
  }, {});
  const categories = Object.entries(categoryReports).sort(([left], [right]) => {
    const leftIndex = CATEGORY_ORDER.indexOf(left);
    const rightIndex = CATEGORY_ORDER.indexOf(right);
    const leftRank = leftIndex === -1 ? CATEGORY_ORDER.length : leftIndex;
    const rightRank = rightIndex === -1 ? CATEGORY_ORDER.length : rightIndex;
    return leftRank - rightRank || left.localeCompare(right);
  });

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

  const followUpGroups = useMemo(() => {
    const follow = archive?.progress.follow_ups || [];
    return {
      overdue: follow.filter((item) => item.state === "overdue"),
      upcoming: follow.filter((item) => item.state === "upcoming"),
      future: follow.filter((item) => item.state === "future" || item.state === "unknown"),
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
    category ? { key: "category", label: "Category", value: CATEGORY_LABELS[category] || category, onRemove: () => setCategory("") } : null,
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
            <span className={chrome.summary}>
              <span><b>{archive?.weekly.length || 0}</b> weeks</span>
              <small>·</small>
              <span><b>{archive?.sub_reports.length || 0}</b> records</span>
              <small>·</small>
              <span>latest <b>{latestWeek}</b></span>
            </span>
          </div>
          <div className={chrome.right}>
            <ExpandingSearch label="Search reports" placeholder="Search reports by topic" value={query} onChange={setQuery} />
            <GhostPopover label="Toggle filters" badge={activeFilters || undefined} trigger={<Filter aria-hidden="true" size={15} />} panelClassName={chrome.filtersPanel}>
              <div className={chrome.fields}>
                <label className={chrome.field}><span>Category</span>
                  <select aria-label="Filter by category" value={category} onChange={(event) => setCategory(event.target.value)}>
                    <option value="">All</option>
                    {CATEGORY_ORDER.map((key) => <option key={key} value={key}>{CATEGORY_LABELS[key] || key}</option>)}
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
        footer={selectedWeek ? <button type="button" className={styles.footerOpen} onClick={() => onOpenFile(selectedWeek.path)}><FileText aria-hidden="true" size={14} />Open Week {weekNumber(selectedWeek)}</button> : null}
      >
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
                    {archive.progress.follow_ups.length === 0 ? <span className={styles.empty}>No follow-up dates tracked yet.</span> : (
                      <div className={styles.followColumns}>
                        {followUpGroups.overdue.length ? (
                          <div className={styles.followGroup}>
                            <h4 className={styles.groupOverdue}><AlertTriangle aria-hidden="true" size={12} />Overdue</h4>
                            <ul className={styles.followList}>{followUpGroups.overdue.map((follow) => <FollowUpRow key={`${follow.path}-${follow.date}`} follow={follow} onOpenFile={onOpenFile} />)}</ul>
                          </div>
                        ) : null}
                        {followUpGroups.upcoming.length ? (
                          <div className={styles.followGroup}>
                            <h4 className={styles.groupUpcoming}>This week</h4>
                            <ul className={styles.followList}>{followUpGroups.upcoming.map((follow) => <FollowUpRow key={`${follow.path}-${follow.date}`} follow={follow} onOpenFile={onOpenFile} />)}</ul>
                          </div>
                        ) : null}
                        {followUpGroups.future.length ? (
                          <div className={styles.followGroup}>
                            <h4>Later</h4>
                            <ul className={styles.followList}>{followUpGroups.future.slice(0, 5).map((follow) => <FollowUpRow key={`${follow.path}-${follow.date}`} follow={follow} onOpenFile={onOpenFile} />)}</ul>
                          </div>
                        ) : null}
                      </div>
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
                            <li key={`${selectedWeek.path}-${follow.date}`}><time>{follow.date}</time><span>{follow.text}</span></li>
                          ))}
                        </ul>
                      </section>
                    ) : null}
                  </article>
                ) : (
                  <div className={styles.emptyMain}><FileText aria-hidden="true" size={22} /><strong>No week to preview.</strong><span>{filtering ? "Clear the filters to see the work archive." : "Scaffold a weekly report to begin the archive."}</span></div>
                )}

                <section className={styles.records} aria-labelledby="records-heading">
                  <div className={styles.recordsHead}>
                    <div><span className={styles.kicker}>Sub-reports</span><h2 id="records-heading">Decision &amp; outcome records</h2></div>
                  </div>
                  {categories.length === 0 ? <span className={styles.empty}>{filtering ? "No sub-reports match the current filters." : "No sub-reports yet."}</span> : (
                    <div className={styles.recordGroups}>
                      {categories.map(([key, reports]) => (
                        <section key={key} className={styles.recordGroup} aria-label={CATEGORY_LABELS[key] || key}>
                          <h3>{CATEGORY_LABELS[key] || key} <small>{reports.length}</small></h3>
                          <ul>
                            {reports.map((report) => (
                              <li key={report.path} className={styles.recordRow}>
                                <button type="button" className={styles.recordOpen} onClick={() => onOpenFile(report.path)} aria-label={`Open ${report.path}`}>
                                  <FileText aria-hidden="true" size={13} /><time>{report.date.slice(0, 4)}-{report.date.slice(4, 6)}-{report.date.slice(6, 8)}</time><span>{report.topic}</span>
                                </button>
                                <ReportStarButton path={report.path} starred={isStarred(report.path, report.starred)} onToggle={toggleStar} />
                              </li>
                            ))}
                          </ul>
                        </section>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        </div>
      </WorkbenchFrame>
    </section>
  );
}
