import { Anchor, ArrowDown, ArrowUp, Filter, Search } from "lucide-react";
import { useMemo, useState } from "react";

import { fetchBacklinkView, type BacklinkViewParams } from "../../api/client";
import { HelpTooltip } from "../../components/HelpTooltip";
import { ProgressiveLoadingStatus, ProgressiveSkeletonRows, type SkeletonColumn } from "../../components/ProgressiveLoading";
import { StatusPill } from "../../components/StatusPill";
import { ExpandingSearch, FilterChips, GhostPopover, WorkbenchFrame, chrome, type FilterChip } from "../../components/WorkbenchChrome";
import { Pagination, pageLabel } from "../../components/WorkbenchControls";
import type { BacklinkViewRow } from "../../api/types";
import { useDebouncedValue, useViewData } from "../../hooks/useWorkbenchData";
import styles from "./LinkBuildingPage.module.css";

type Props = { projectId: string; refreshKey: number };

const skeletonColumns: SkeletonColumn[] = [
  { id: "source_domain", width: "28%" },
  { id: "source_url", width: "34%" },
  { id: "target_url", width: "34%" },
  { id: "provider_status", width: "18%" },
  { id: "target_status_code", width: "16%" },
];

const sortOptions = [
  ["source_domain", "Referring domain"],
  ["provider_status", "Status"],
  ["target_url", "Target URL"],
  ["target_status_code", "Target HTTP"],
  ["follow", "Follow"],
] as const;

function valueLabel(value: unknown, fallback = "—") {
  return value === null || value === undefined || value === "" ? fallback : String(value);
}

function numberLabel(value: unknown) {
  return typeof value === "number" ? value.toLocaleString() : "—";
}

function followLabel(value: boolean | null) {
  return value === true ? "follow" : value === false ? "nofollow" : "unknown";
}

function linkCell(row: BacklinkViewRow, id: string) {
  if (id === "source_url" || id === "target_url") {
    const value = row[id];
    return <a href={value} target="_blank" rel="noreferrer" title={value}>{value}</a>;
  }
  if (id === "provider_status") return <StatusPill value={row.provider_status} context="evidence" tone={row.provider_status === "active" ? "success" : "danger"} />;
  if (id === "follow") return <StatusPill value={followLabel(row.follow)} context="evidence" />;
  if (id === "target_status_code") return row.target_status_code ? <StatusPill value={row.target_status_code} context="http" /> : <span className={styles.notObserved}>Not observed</span>;
  if (id === "target_reclaim_candidate") return row.target_reclaim_candidate ? <StatusPill value="candidate" tone="warning" /> : <span className={styles.notObserved}>No</span>;
  return valueLabel(row[id as keyof BacklinkViewRow]);
}

export function LinkBuildingPage({ projectId, refreshKey }: Props) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [follow, setFollow] = useState("");
  const [reclaimOnly, setReclaimOnly] = useState(false);
  const [sort, setSort] = useState<BacklinkViewParams["sort"]>("source_domain");
  const [direction, setDirection] = useState<"asc" | "desc">("asc");
  const [pageSize, setPageSize] = useState(50);
  const [offset, setOffset] = useState(0);
  const debouncedQuery = useDebouncedValue(query);
  const params = useMemo<BacklinkViewParams>(() => ({ q: debouncedQuery, status, follow, reclaim_only: reclaimOnly, sort, direction, limit: pageSize, offset }), [debouncedQuery, status, follow, reclaimOnly, sort, direction, pageSize, offset]);
  const { data, error, loading } = useViewData(projectId, params, refreshKey, fetchBacklinkView);

  const summary = data?.summary || {};
  const comparison = data?.comparison || {};
  const columns = data?.columns.filter((column) => column.default) || skeletonColumns;
  const hasSnapshot = data?.collection_status !== "not_collected";
  const clearFilters = () => { setQuery(""); setStatus(""); setFollow(""); setReclaimOnly(false); setOffset(0); };
  const activeFilters = [status, follow].filter(Boolean).length + (reclaimOnly ? 1 : 0);
  const sortableColumns = new Set<string>(sortOptions.map(([id]) => id));
  const sortBy = (key: string) => {
    if (sort === key) setDirection((value) => value === "asc" ? "desc" : "asc");
    else { setSort(key as BacklinkViewParams["sort"]); setDirection("asc"); }
    setOffset(0);
  };
  const filterChips: FilterChip[] = [
    status ? { key: "status", label: "Status", value: status, onRemove: () => { setStatus(""); setOffset(0); } } : null,
    follow ? { key: "follow", label: "Follow", value: follow, onRemove: () => { setFollow(""); setOffset(0); } } : null,
    reclaimOnly ? { key: "reclaim", label: "Link type", value: "reclaim candidates", onRemove: () => { setReclaimOnly(false); setOffset(0); } } : null,
  ].filter((item): item is FilterChip => Boolean(item));
  const newCount = Array.isArray(comparison.new_observed) ? comparison.new_observed.length : 0;
  const lostCount = Array.isArray(comparison.lost) ? comparison.lost.length : 0;
  const unconfirmedCount = Array.isArray(comparison.missing_unconfirmed) ? comparison.missing_unconfirmed.length : 0;

  return (
    <section className={styles.page} aria-labelledby="link-building-heading" aria-busy={loading}>
      <h1 id="link-building-heading" className="srOnly">Link building</h1>
      <ProgressiveLoadingStatus loading={loading && !error} complete={Boolean(data && !loading)} label="backlink records" total={data?.pagination.total} />

      <WorkbenchFrame
        busy={loading}
        chips={filterChips.length ? <FilterChips chips={filterChips} onClear={clearFilters} /> : null}
        above={error ? <p className={styles.error} role="alert">{error}</p> : null}
        bar={<>
          <div className={chrome.left}>
            <span className={chrome.barTitle}>Backlink records</span>
            <span className={chrome.divider} />
            <div className={chrome.summary} title={valueLabel(data?.captured_at, "No capture time")}>
              <span><b>{numberLabel(summary.active_links)}</b> active</span>
              <small>·</small>
              <span><b>{numberLabel(summary.referring_domains)}</b> domains</span>
              <small>·</small>
              <span><b>{numberLabel(summary.target_pages)}</b> targets</span>
              <small>·</small>
              <span><b>{numberLabel(summary.target_reclaim_candidates)}</b> reclaim</span>
            </div>
          </div>
          <div className={chrome.right}>
            <ExpandingSearch label="Search backlinks" value={query} onChange={(value) => { setQuery(value); setOffset(0); }} placeholder="Domain, URL or anchor" />
            <GhostPopover label="Toggle filters" align="end" badge={activeFilters || undefined} trigger={<Filter aria-hidden="true" size={15} />} panelClassName={chrome.filtersPanel}>
              <div className={chrome.fields}>
                <label className={chrome.field}><span>Status</span><select value={status} onChange={(event) => { setStatus(event.target.value); setOffset(0); }}><option value="">All</option><option value="active">Active</option><option value="lost">Lost</option></select></label>
                <label className={chrome.field}><span>Follow</span><select value={follow} onChange={(event) => { setFollow(event.target.value); setOffset(0); }}><option value="">All</option><option value="follow">Follow</option><option value="nofollow">Nofollow</option><option value="unknown">Unknown</option></select></label>
                <label className={chrome.checkField}><input type="checkbox" checked={reclaimOnly} onChange={(event) => { setReclaimOnly(event.target.checked); setOffset(0); }} />Reclaim candidates</label>
              </div>
              <div className={chrome.popoverActions}><span>{activeFilters ? `${activeFilters} applied` : "No filters"}</span>{query || status || follow || reclaimOnly ? <button type="button" className={chrome.textAction} onClick={clearFilters}>Clear all</button> : null}</div>
            </GhostPopover>
            <GhostPopover label="Top anchors" align="end" trigger={<Anchor aria-hidden="true" size={15} />} panelClassName={styles.anchorPanel}>
              <div role="group" aria-label="Top anchors">
                <p className={styles.anchorTitle}>Top anchors <span>active links</span></p>
                {data?.top_anchors.length ? <div className={styles.anchorList}>{data.top_anchors.slice(0, 8).map((item) => <div key={item.anchor}><span title={item.anchor}>{item.anchor}</span><strong>{item.count.toLocaleString()}</strong></div>)}</div> : <p className={chrome.popoverNote}>No anchor text observed.</p>}
              </div>
            </GhostPopover>
            <HelpTooltip label="Evidence boundary" align="right">Authority and toxicity scores are not calculated. Reclaim candidates only describe active links pointing to known 404/410 targets; they do not publish redirects or outreach.</HelpTooltip>
          </div>
        </>}
        footer={<>
          <div className={chrome.footerLeft}>
            {data ? <StatusPill value={data.collection_status} context="evidence" /> : null}
            <span className={chrome.metric}>{valueLabel(data?.source?.name, "No provider")}</span>
            <span className={chrome.metricSeparator}>·</span>
            <span className={chrome.metric}>{data ? data.collection_status === "not_collected" ? "no snapshot" : data.complete_snapshot ? "complete snapshot" : "partial snapshot" : "—"}</span>
            <span className={chrome.metricSeparator}>·</span>
            <span className={chrome.metric} title={comparison.comparable === true ? "Same-source complete snapshots are comparable." : "Missing links stay unconfirmed until both same-source snapshots are complete."}><b>{newCount}</b> new · <b>{lostCount}</b> lost · <b>{unconfirmedCount}</b> unconfirmed</span>
            <span className={chrome.metricSeparator}>·</span>
            <span className={chrome.metric}>{data ? pageLabel(offset, pageSize, data.pagination.total) : "—"}</span>
          </div>
          <Pagination compact showLabel={false} offset={offset} limit={pageSize} total={data?.pagination.total || 0} loading={loading} onOffsetChange={setOffset} onLimitChange={(value) => { setPageSize(value); setOffset(0); }} />
        </>}
      >
        <div className={styles.tableScroll} aria-busy={loading}>
          <table><thead><tr>{columns.map((column) => {
            const canSort = sortableColumns.has(column.id);
            const active = sort === column.id;
            return <th key={column.id} aria-sort={canSort ? active ? (direction === "asc" ? "ascending" : "descending") : "none" : undefined}>
              {canSort ? <button type="button" className={chrome.sortButton} onClick={() => sortBy(column.id)}>{column.label}{active ? direction === "asc" ? <ArrowUp aria-hidden="true" size={11} /> : <ArrowDown aria-hidden="true" size={11} /> : null}</button> : column.label}
            </th>;
          })}</tr></thead><tbody>{loading && !data?.rows.length ? <ProgressiveSkeletonRows columns={skeletonColumns} /> : (data?.rows || []).map((row) => <tr key={row.id}>{columns.map((column) => <td key={column.id} className={column.id.endsWith("url") ? styles.urlColumn : undefined}>{linkCell(row, column.id)}</td>)}</tr>)}</tbody></table>
          {!loading && data && !data.rows.length ? <div className={styles.empty}><Search size={22} /><strong>{hasSnapshot ? "No backlinks match this view." : "No backlink snapshot collected."}</strong><span>{hasSnapshot ? "Broaden the filters or import a newer provider snapshot." : "Import a provider snapshot with the existing backlinks CLI workflow."}</span></div> : null}
        </div>
      </WorkbenchFrame>
    </section>
  );
}
