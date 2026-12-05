import { FilePlus2, FileText, Waypoints } from "lucide-react";
import { useCallback, useMemo, useState } from "react";

import { ApiError, createMarkdown, fetchKeywordView, type KeywordViewParams } from "../../api/client";
import type { FileSummary, KeywordRow } from "../../api/types";
import { ArtifactCard } from "../../components/ArtifactCard";
import { HelpTooltip } from "../../components/HelpTooltip";
import { StatusPill } from "../../components/StatusPill";
import { TableHover } from "../../components/TableHover";
import { SearchField } from "../../components/WorkbenchControls";
import { WorkbenchFrame, WorkbenchTabs, chrome, type WorkbenchTab } from "../../components/WorkbenchChrome";
import { useFiles, useViewData } from "../../hooks/useWorkbenchData";
import { appHref } from "../../routes";
import styles from "./OwnersPage.module.css";

const OWNER_ROOT = "strategy/owners/";
const TOPIC_PARAMS: KeywordViewParams = { dataset: "topics", scope: "map", limit: 500 };

export type OwnersView = "conflicts" | "cards";

type Props = {
  projectId: string;
  refreshKey: number;
  onOpenFile: (path: string) => void;
  initialView?: OwnersView;
  onViewChange?: (view: OwnersView) => void;
};

export function ownerSlug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "page-owner";
}

export function ownerCardPath(title: string) {
  return `${OWNER_ROOT}${ownerSlug(title)}.md`;
}

export function ownerTitle(file: FileSummary) {
  if (file.name.toLowerCase() === "readme.md") return "Owner card index";
  return file.name.replace(/\.md$/i, "").split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

function urlLabel(value: string) {
  try {
    const url = new URL(value);
    return `${url.hostname.replace(/^www\./i, "")}${url.pathname}`;
  } catch {
    return value;
  }
}

function pageKey(value: string) {
  try {
    const url = new URL(value);
    return `${url.hostname.replace(/^www\./i, "").toLowerCase()}${url.pathname.replace(/\/+$/, "").toLowerCase()}`;
  } catch {
    return value.replace(/\/+$/, "").toLowerCase();
  }
}

export function uniquePages(urls: string[]) {
  const seen = new Map<string, string>();
  const labelCount = new Map<string, number>();
  for (const url of urls) {
    const key = pageKey(url);
    if (seen.has(key)) continue;
    seen.set(key, url);
    const label = urlLabel(url);
    labelCount.set(label, (labelCount.get(label) || 0) + 1);
  }
  return [...seen.values()].map((url) => {
    const label = urlLabel(url);
    if ((labelCount.get(label) || 0) > 1) return { url, label: `${label}?${new URL(url).searchParams.toString()}` };
    return { url, label };
  });
}

function formatMetric(value: number | null | undefined, digits = 0) {
  return typeof value === "number" ? value.toLocaleString(undefined, { maximumFractionDigits: digits }) : "—";
}

function topicStats(row: KeywordRow) {
  const queries = row.observed_queries || [];
  const withEvidence = queries.filter((item) => typeof item.impressions === "number");
  const impressions = withEvidence.reduce((sum, item) => sum + (item.impressions || 0), 0);
  return { impressions: withEvidence.length ? impressions : null, urls: uniquePages(queries.flatMap((item) => item.owner_urls || [])) };
}

function humanLabel(value: string) {
  const words = value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  return words.length > 1 ? words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ") : value;
}

const OPAQUE_REF = /^[A-Za-z0-9]{10,}$/;

function topicTitle(row: KeywordRow) {
  const label = row.cluster_ref && !OPAQUE_REF.test(row.cluster_ref) ? humanLabel(row.cluster_ref) : "";
  return label || row.representative_keyword || row.keywords?.[0] || row.cluster_ref || "Untitled query family";
}

export function cardDraft(row: KeywordRow, created: string) {
  const title = topicTitle(row);
  const queries = row.observed_queries || [];
  const intended = row.target_url || (row.target_content_id ? `content:${row.target_content_id}` : "");
  return [
    `# Page owner: ${title}`,
    "",
    `> Query family: **${queries.map((item) => item.query).join(" / ") || title}** · ${queries.length} observed quer${queries.length === 1 ? "y" : "ies"} · created ${created}.`,
    "> Written from the Owners conflict review. Fill in the decision and review date before relying on it.",
    "",
    "## Owned query family",
    "",
    "One query family should have one page that ranks for it. This card records which page that is, and which other pages must stop competing for it.",
    "",
    "| Query | Clicks | Impressions | Position |",
    "|---|---:|---:|---:|",
    ...queries.map((item) => `| ${item.query} | ${formatMetric(item.clicks, 1)} | ${formatMetric(item.impressions)} | ${formatMetric(item.position, 1)} |`),
    "",
    "## Pages observed ranking for it",
    "",
    "| Page | Evidence |",
    "|---|---|",
    ...uniquePages(queries.flatMap((item) => item.owner_urls || [])).map((page) => `| ${page.url} | GSC ranking URL |`),
    ...(queries.some((item) => item.owner_urls?.length) ? [] : ["| _No ranking URL observed yet_ | |"]),
    "",
    "## Decision",
    "",
    `- Intended owner: ${intended || "**undecided**"}`,
    "- Other pages must not target these queries: _to fill in_",
    "- Next action: _to fill in_",
    "- Review date: _to fill in_",
    "",
  ].join("\n");
}

const ownerHelp = <>Google ranks pages, not sites: when two pages target the same query family they compete and both lose. Pick one page per family, record it in an owner card under <code>strategy/owners/</code>, and send the other ranking pages elsewhere.</>;

function OwnerFile({ file, card, onOpenFile }: { file: FileSummary; card?: KeywordRow; onOpenFile: (path: string) => void }) {
  const title = ownerTitle(file);
  const index = file.name.toLowerCase() === "readme.md";
  const stats = card ? topicStats(card) : null;
  return <ArtifactCard
    label={`Open ${title}`}
    onOpen={() => onOpenFile(file.path)}
    badge={<><FileText aria-hidden="true" size={14} />{index ? "Index" : "Page owner"}</>}
    title={title}
    meta={`${file.path} · ${new Date(file.modified_at).toLocaleDateString()}`}
    stats={<span>Read{stats ? ` · ${formatMetric(stats.impressions)} impressions · ${stats.urls.length} ranking page${stats.urls.length === 1 ? "" : "s"}` : ""}</span>}
    actions={stats?.urls[0] ? <a href={card ? familyHref(card) : appHref("keywords", {}, "clusters")}>View query family</a> : undefined}
  />;
}

function familyHref(row: KeywordRow) {
  const ref = row.origin_key?.[0] || row.cluster_ref || "";
  return ref ? appHref("keywords", { cluster: ref }, "clusters") : appHref("keywords", { q: row.observed_queries?.[0]?.query || "" }, "pool");
}

function originText(row: KeywordRow) {
  const origin = row.origin;
  if (!origin || origin.kind === "observed") return "Observed in GSC";
  const named = origin.label ? ` · “${origin.label}”` : "";
  if (origin.kind === "plan") return `Cluster plan${named}`;
  if (origin.kind === "note") return `Pool note${origin.keyword ? ` on “${origin.keyword}”` : ""}`;
  return `Keyword pool${origin.keyword ? ` · “${origin.keyword}”` : ""}`;
}

function ConflictRow({ row, cardsBySlug, onOpenCard, onOpenFile }: { row: KeywordRow; cardsBySlug: ReadonlyMap<string, FileSummary>; onOpenCard: (row: KeywordRow) => void; onOpenFile: (path: string) => void }) {
  const stats = topicStats(row);
  const title = topicTitle(row);
  const queries = row.observed_queries || [];
  const card = cardsBySlug.get(ownerSlug(title));
  return <tr>
    <td><a href={familyHref(row)}>{title}</a><small>{queries.length} observed quer{queries.length === 1 ? "y" : "ies"}{row.target_url ? ` · intended: ${urlLabel(row.target_url)}` : ""}</small><small className={styles.origin}>{originText(row)} · {row.origin?.path && <button type="button" className={styles.originPath} onClick={() => onOpenFile(row.origin!.path)}>{row.origin.path}</button>}</small></td>
    <td><span className={styles.flags}><StatusPill value="ownership conflict" context="status" tone="danger" />{row.missing_content ? <StatusPill value="missing content" context="status" tone="warning" /> : null}</span></td>
    <td><ul className={styles.owners}>{stats.urls.slice(0, 4).map((page) => <li key={page.url}><a href={appHref("pages", { q: page.url })}>{page.label}</a></li>)}{stats.urls.length > 4 ? <li>+{stats.urls.length - 4} more pages</li> : null}{!stats.urls.length ? <li>No ranking URL observed</li> : null}</ul></td>
    <td className={styles.numeric}>{formatMetric(stats.impressions)}</td>
    <td><span className={styles.rowActions}><button type="button" className={styles.textButton} onClick={() => onOpenCard(row)}>{card ? <><FileText aria-hidden="true" size={13} /> Open owner card</> : <><FilePlus2 aria-hidden="true" size={13} /> Create owner card</>}</button>{queries[0] ? <a href={appHref("keywords", { q: queries[0].query })}>Map it →</a> : null}</span></td>
  </tr>;
}

function EmptyStart() {
  return <div className={chrome.emptyState}>
    <Waypoints aria-hidden="true" size={22} />
    <strong>No pages to review yet</strong>
    <span>Page owners records which page is responsible for each query family. Conflicts appear once GSC query-page evidence is collected, and owner cards are where the decisions live.</span>
  </div>;
}

function NoConflicts({ query, draftConflicts, onClear, onOpenCard }: { query: string; draftConflicts: KeywordRow[]; onClear: () => void; onOpenCard: (row: KeywordRow) => void }) {
  return <div className={chrome.emptyState}>
    <strong>{query ? "No conflicts match this search" : "No open ownership conflicts"}</strong>
    <span>{query ? "Query families and ranking pages are both searched." : `Every observed query family ranks on one page.${draftConflicts.length ? ` ${draftConflicts.length} famil${draftConflicts.length === 1 ? "y still needs" : "ies still need"} an owner card.` : ""}`}</span>
    {query ? <button type="button" className={styles.textButton} onClick={onClear}>Clear search</button> : null}
    {!query && draftConflicts.length ? <button type="button" className={styles.cta} onClick={() => onOpenCard(draftConflicts[0])}>Create the first owner card</button> : null}
  </div>;
}

export function OwnersPage({ projectId, refreshKey, onOpenFile, initialView = "conflicts", onViewChange }: Props) {
  const { files, error } = useFiles(projectId, refreshKey);
  const { data: topics, error: topicsError, loading } = useViewData(projectId, TOPIC_PARAMS, refreshKey, fetchKeywordView);
  const [localView, setLocalView] = useState<OwnersView>(initialView);
  const [lastInitialView, setLastInitialView] = useState<OwnersView>(initialView);
  if (lastInitialView !== initialView) {
    setLastInitialView(initialView);
    setLocalView(initialView);
  }
  const activeView = localView;
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const value = query.trim().toLowerCase();

  const changeView = (next: OwnersView) => {
    setLocalView(next);
    onViewChange?.(next);
    setQuery("");
  };

  const ownerFiles = useMemo(() => files.filter((file) => file.path.startsWith(OWNER_ROOT)), [files]);
  const cardsBySlug = useMemo(() => new Map(ownerFiles.map((file) => [file.name.replace(/\.md$/i, ""), file])), [ownerFiles]);
  const conflicts = useMemo(() => (topics?.rows || []).filter((row) => row.ownership_conflict), [topics]);
  const cardFor = useMemo(() => new Map(conflicts.map((row) => [ownerCardPath(topicTitle(row)), row])), [conflicts]);

  const filteredConflicts = useMemo(() => value ? conflicts.filter((row) => `${topicTitle(row)} ${topicStats(row).urls.map((page) => page.url).join(" ")} ${(row.observed_queries || []).map((item) => item.query).join(" ")}`.toLowerCase().includes(value)) : conflicts, [conflicts, value]);
  const fileSearch = useCallback((file: FileSummary) => {
    const card = cardFor.get(file.path);
    return `${ownerTitle(file)} ${file.path} ${card ? topicStats(card).urls.map((page) => page.url).join(" ") : ""}`;
  }, [cardFor]);
  const filteredFiles = useMemo(() => value ? ownerFiles.filter((file) => fileSearch(file).toLowerCase().includes(value)) : ownerFiles, [fileSearch, ownerFiles, value]);
  const draftConflicts = useMemo(() => conflicts.filter((row) => !cardsBySlug.has(ownerSlug(topicTitle(row)))), [cardsBySlug, conflicts]);

  const openCard = useCallback(async (row: KeywordRow) => {
    const title = topicTitle(row);
    const existing = cardsBySlug.get(ownerSlug(title));
    if (existing) { onOpenFile(existing.path); return; }
    const path = ownerCardPath(title);
    setBusy(true);
    setActionError(null);
    try {
      await createMarkdown(projectId, path, cardDraft(row, new Date().toISOString().slice(0, 10)));
      onOpenFile(path);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) {
        // Created in another tab or by the agent between load and click: open what exists instead of overwriting it.
        onOpenFile(path);
        return;
      }
      setActionError(reason instanceof Error ? reason.message : "Unable to create the owner card");
    } finally {
      setBusy(false);
    }
  }, [cardsBySlug, onOpenFile, projectId]);

  const tabs: WorkbenchTab<OwnersView>[] = [
    { id: "conflicts", label: "Conflicts", count: loading ? undefined : conflicts.length },
    { id: "cards", label: "Owner cards", count: ownerFiles.length },
  ];
  const startHere = !loading && !error && !topicsError && !conflicts.length && !ownerFiles.length;
  const searchLabel = activeView === "conflicts" ? "Search conflicts" : "Search owner cards";
  const errorMessage = error || topicsError || actionError;

  const conflictsPanel = <>
    {filteredConflicts.length ? <TableHover><div className={styles.tableScroll}><table className={styles.table} aria-label="Open ownership conflicts">
      <thead><tr><th>Query family</th><th>Status</th><th>Ranking pages</th><th className={styles.numeric}>Impressions</th><th>Resolve</th></tr></thead>
      <tbody>{filteredConflicts.map((row) => <ConflictRow key={row.row_key} row={row} cardsBySlug={cardsBySlug} onOpenCard={(item) => void openCard(item)} onOpenFile={onOpenFile} />)}</tbody>
    </table></div></TableHover>
      : loading ? <div className={chrome.emptyState}><span>Loading query families…</span></div>
        : startHere ? <EmptyStart /> : <NoConflicts query={value} draftConflicts={draftConflicts} onClear={() => setQuery("")} onOpenCard={(row) => void openCard(row)} />}
  </>;

  const cardsPanel = filteredFiles.length || draftConflicts.length ? <div className={styles.cardList}>
    {filteredFiles.map((file) => <OwnerFile key={file.path} file={file} card={cardFor.get(file.path)} onOpenFile={onOpenFile} />)}
    {draftConflicts.map((row) => <ArtifactCard key={`draft:${row.row_key}`} label={`Create owner card for ${topicTitle(row)}`} onOpen={() => void openCard(row)} badge={<><FilePlus2 aria-hidden="true" size={14} />Draft</>} title={topicTitle(row)} meta={`${ownerCardPath(topicTitle(row))} · created on open`} stats={<span>Conflict without a card — create from it</span>} />)}
  </div> : <div className={chrome.emptyState}><strong>{ownerFiles.length ? "No owner cards match this search" : "No owner cards yet"}</strong><span>{ownerFiles.length ? "Clear the search to see every card." : "An owner card records which page is responsible for a query family. Create one from a conflict, or ask the agent to write one."}</span>{ownerFiles.length ? <button type="button" className={styles.textButton} onClick={() => setQuery("")}>Clear search</button> : null}</div>;

  return <section className={styles.page} aria-labelledby="owners-heading">
    <h1 id="owners-heading" className="srOnly">Page owners</h1>
    <WorkbenchFrame
      busy={loading}
      bar={<>
        <div className={chrome.left}>
          <WorkbenchTabs label="Page owner views" value={activeView} items={tabs} onChange={changeView} />
          <span className={chrome.divider} />
          <HelpTooltip label="About page owners">{ownerHelp}</HelpTooltip>
          {activeView === "conflicts" && !startHere ? <><span className={chrome.divider} /><div className={chrome.summary} aria-live="polite">{loading ? <span>Loading query families…</span> : <><span><b>{conflicts.length}</b>{" "}famil{conflicts.length === 1 ? "y ranks" : "ies rank"} on more than one page</span>{topics ? <small>of {topics.pagination.total.toLocaleString()} observed</small> : null}</>}</div></> : null}
        </div>
        <div className={chrome.right}>
          <SearchField label={searchLabel} placeholder={activeView === "conflicts" ? "Query family or page" : "Card name"} value={query} onChange={setQuery} />
          {activeView === "conflicts" ? <a className={styles.clustersLink} href={appHref("keywords", {}, "clusters")}>Clusters →</a> : null}
        </div>
      </>}
      above={errorMessage ? <p className={styles.error} role="alert">{errorMessage}</p> : null}
    >
      {activeView === "conflicts" ? conflictsPanel : cardsPanel}
    </WorkbenchFrame>
  </section>;
}
