import { FileText, Star } from "lucide-react";

import type { SubReportSummary } from "../../api/types";
import styles from "./SubReportLibrary.module.css";

export const SUBREPORT_CATEGORY_ORDER = ["tech", "content", "ops", "decision", "outcome"] as const;

export const SUBREPORT_CATEGORY_LABELS: Record<string, string> = {
  tech: "Technical",
  content: "Content",
  ops: "Operations",
  decision: "Decisions",
  outcome: "Outcomes",
};

const SHORT_CATEGORY_LABELS: Record<string, string> = {
  tech: "Tech",
  content: "Content",
  ops: "Ops",
  decision: "Decision",
  outcome: "Outcome",
};

type Props = {
  reports: SubReportSummary[];
  activeCategory: string;
  onCategoryChange: (category: string) => void;
  starredOnly: boolean;
  onToggleStarredOnly: () => void;
  isStarred: (path: string, fallback: boolean) => boolean;
  onToggleStar: (path: string, next: boolean, previous: boolean) => Promise<void>;
  onOpenFile: (path: string) => void;
  filtering: boolean;
};

function formatDate(raw: string) {
  return raw.length === 8 ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}` : raw;
}

function monthKey(raw: string) {
  return raw.length >= 6 ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}` : "Other";
}

function humanizeSlug(topic: string) {
  return topic.replace(/[-_]+/g, " ").trim();
}

export function SubReportLibrary({
  reports,
  activeCategory,
  onCategoryChange,
  starredOnly,
  onToggleStarredOnly,
  isStarred,
  onToggleStar,
  onOpenFile,
  filtering,
}: Props) {
  const categoryCounts = reports.reduce<Record<string, number>>((acc, report) => {
    acc[report.category] = (acc[report.category] || 0) + 1;
    return acc;
  }, {});

  const monthGroups = reports.reduce<Array<[string, SubReportSummary[]]>>((groups, report) => {
    const key = monthKey(report.date);
    const last = groups[groups.length - 1];
    if (last && last[0] === key) last[1].push(report);
    else groups.push([key, [report]]);
    return groups;
  }, []);

  return (
    <section className={styles.library} aria-labelledby="records-heading">
      <div className={styles.header}>
        <div>
          <span className={styles.kicker}>Sub-reports</span>
          <h2 id="records-heading" data-content-heading>Decision &amp; outcome records</h2>
        </div>
        <div className={styles.controls}>
          <div className={styles.categoryPills} role="group" aria-label="Filter sub-reports by category">
            <button
              type="button"
              className={styles.pill}
              data-active={activeCategory === "" ? "true" : undefined}
              onClick={() => onCategoryChange("")}
            >
              <span>All</span>
              {activeCategory === "" ? <small>{reports.length}</small> : null}
            </button>
            {SUBREPORT_CATEGORY_ORDER.map((key) => (
              <button
                key={key}
                type="button"
                className={styles.pill}
                data-active={activeCategory === key ? "true" : undefined}
                onClick={() => onCategoryChange(activeCategory === key ? "" : key)}
              >
                <span>{SUBREPORT_CATEGORY_LABELS[key] || key}</span>
                {categoryCounts[key] ? <small>{categoryCounts[key]}</small> : null}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={styles.starFilter}
            aria-pressed={starredOnly}
            onClick={onToggleStarredOnly}
          >
            <Star aria-hidden="true" size={13} fill={starredOnly ? "currentColor" : "none"} />
            <span>Starred only</span>
          </button>
        </div>
      </div>

      {reports.length === 0 ? (
        <div className={styles.emptyState}>
          <FileText aria-hidden="true" size={22} />
          <strong>No sub-reports found.</strong>
          <span>{filtering ? "Try clearing or adjusting the active filters." : "Sub-reports under reports/ will appear here."}</span>
        </div>
      ) : (
        <div className={styles.groups}>
          {monthGroups.map(([month, items]) => (
            <section key={month} className={styles.monthGroup} aria-label={month}>
              <div className={styles.monthHeader}>
                <span>{month}</span>
                <small>{items.length}</small>
              </div>
              <ul className={styles.list}>
                {items.map((report) => {
                  const starred = isStarred(report.path, report.starred);
                  const displayTitle = report.title || humanizeSlug(report.topic);
                  return (
                    <li key={report.path} className={styles.row}>
                      <button
                        type="button"
                        className={styles.rowOpen}
                        onClick={() => onOpenFile(report.path)}
                        aria-label={`Open ${report.path}`}
                      >
                        <span className={styles.badge} data-category={report.category}>
                          {SHORT_CATEGORY_LABELS[report.category] || report.category}
                        </span>
                        <span className={styles.titleBlock}>
                          <strong className={styles.title}>{displayTitle}</strong>
                          <span className={styles.slug}>{report.topic}</span>
                        </span>
                        <time className={styles.date}>{formatDate(report.date)}</time>
                      </button>
                      <button
                        type="button"
                        className={styles.starButton}
                        aria-label={starred ? `Unstar ${report.path}` : `Star ${report.path}`}
                        aria-pressed={starred}
                        title={starred ? `Unstar ${report.path}` : `Star ${report.path}`}
                        onClick={() => void onToggleStar(report.path, !starred, starred)}
                      >
                        <Star aria-hidden="true" size={14} fill={starred ? "currentColor" : "none"} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
