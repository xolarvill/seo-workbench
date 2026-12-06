import { useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ChevronDown, ChevronRight, ExternalLink, Home, LocateFixed, Minus, Plus } from "lucide-react";

import type { TechAuditGraphEdge, TechAuditGraphNode, TechAuditGraphResponse } from "../../api/types";
import styles from "./LinkGraphView.module.css";

function pathLabel(url: string) {
  try {
    const parsed = new URL(url);
    const path = `${parsed.pathname}${parsed.search}`;
    return path === "/" ? "/" : path;
  } catch {
    return url;
  }
}

function hostLabel(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function labelFor(node: TechAuditGraphNode) {
  return node.type === "external_domain" ? node.label || hostLabel(node.url) : pathLabel(node.url);
}

function shortLabel(value: string, max = 54) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function statusTone(node: TechAuditGraphNode) {
  if (!node.crawled) return "muted";
  if ((node.status_code || 0) >= 400) return "danger";
  if (node.indexability?.status === "noindex") return "warning";
  return "default";
}

function nodeTitle(node: TechAuditGraphNode) {
  if (node.type === "external_domain") return `${labelFor(node)} · external domain`;
  return node.url;
}

export function LinkGraphLegend({ scope, compact = false, mode = "tree" }: { scope: "internal" | "external"; compact?: boolean; mode?: "tree" | "map" }) {
  return (
    <div className={compact ? `${styles.legend} ${styles.legendCompact}` : styles.legend} aria-label="Graph legend">
      <span className={styles.legendItem}><i data-tone="default" />Page</span>
      <span className={styles.legendItem}><i data-tone="danger" />4xx/5xx</span>
      <span className={styles.legendItem}><i data-tone="warning" />Noindex</span>
      <span className={styles.legendItem}><i data-tone="muted" />{compact ? "Uncrawled" : "Not crawled"}</span>
      {scope === "external" ? <span className={styles.legendItem}><i data-tone="domain" />{compact ? "External" : "External domain"}</span> : null}
      {scope === "internal" && mode === "map" ? (
        <>
          <span className={styles.legendItem}><b className={styles.legendIn} />{compact ? "In" : "Inbound"}</span>
          <span className={styles.legendItem}><b className={styles.legendOut} />{compact ? "Out" : "Outbound"}</span>
        </>
      ) : null}
      {scope === "internal" ? <span className={styles.legendItem}><b className={styles.legendDash} />{compact ? "Sitewide" : "Sitewide link"}</span> : null}
    </div>
  );
}

type TreeModel = {
  rootId: string;
  children: Map<string, string[]>;
  parentCount: Map<string, number>;
  unreachable: string[];
  byId: Map<string, TechAuditGraphNode>;
  edgeByPair: Map<string, TechAuditGraphEdge>;
};

function pairKey(source: string, target: string) {
  return `${source}\n${target}`;
}

function buildTree(data: TechAuditGraphResponse, hideSitewide = false): TreeModel | null {
  if (!data.nodes.length) return null;
  const byId = new Map(data.nodes.map((node) => [node.id, node]));
  const adjacency = new Map<string, Set<string>>();
  const incoming = new Map<string, Set<string>>();
  const activeEdges = hideSitewide ? data.edges.filter((edge) => !edge.sitewide) : data.edges;
  for (const edge of activeEdges) {
    if (!byId.has(edge.source) || !byId.has(edge.target) || edge.source === edge.target) continue;
    if (!adjacency.has(edge.source)) adjacency.set(edge.source, new Set());
    adjacency.get(edge.source)!.add(edge.target);
    if (!incoming.has(edge.target)) incoming.set(edge.target, new Set());
    incoming.get(edge.target)!.add(edge.source);
  }
  const rootId = byId.has(data.root) ? data.root : byId.get(data.nodes.find((node) => node.crawled)?.id || data.nodes[0].id)?.id || data.nodes[0].id;
  const claimed = new Set([rootId]);
  const visited = new Set<string>();
  const children = new Map<string, string[]>();
  const queue = [rootId];
  while (queue.length) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const targets = [...(adjacency.get(id) || [])]
      .filter((target) => !claimed.has(target))
      .sort((a, b) => {
        const nodeA = byId.get(a);
        const nodeB = byId.get(b);
        return (nodeB?.inlink_count || 0) - (nodeA?.inlink_count || 0) || labelFor(nodeA!).localeCompare(labelFor(nodeB!));
      });
    for (const target of targets) claimed.add(target);
    children.set(id, targets);
    queue.push(...targets);
  }
  const unreachable = data.nodes
    .filter((node) => !visited.has(node.id))
    .map((node) => node.id)
    .sort((a, b) => labelFor(byId.get(a)!).localeCompare(labelFor(byId.get(b)!)));
  const parentCount = new Map<string, number>();
  for (const [id, sources] of incoming) parentCount.set(id, sources.size);
  const edgeByPair = new Map(activeEdges.map((edge) => [pairKey(edge.source, edge.target), edge]));
  return { rootId, children, parentCount, unreachable, byId, edgeByPair };
}

function nodeHasIssue(node: TechAuditGraphNode): boolean {
  if (!node.crawled) return true;
  if ((node.status_code || 0) >= 400) return true;
  if (node.indexability?.status === "noindex") return true;
  return false;
}

function collectMatches(
  id: string,
  needle: string,
  issuesOnly: boolean,
  unreachableSet: Set<string>,
  model: TreeModel,
  matches: Set<string>,
  visible: Set<string>,
): boolean {
  const node = model.byId.get(id);
  const textMatch = !needle || (node ? `${labelFor(node)} ${node.url} ${node.title || ""}`.toLowerCase().includes(needle) : false);
  const issueMatch = !issuesOnly || (node ? nodeHasIssue(node) || unreachableSet.has(id) : false);
  const selfMatch = textMatch && issueMatch;
  if (selfMatch) matches.add(id);
  let childMatch = false;
  for (const childId of model.children.get(id) || []) {
    if (collectMatches(childId, needle, issuesOnly, unreachableSet, model, matches, visible)) childMatch = true;
  }
  if (selfMatch || childMatch) {
    visible.add(id);
    return true;
  }
  return false;
}

export type TreeExpandSignal = { mode: "expand" | "collapse"; seq: number };

export function LinkTree({
  data,
  onOpenPage,
  filterQuery = "",
  hideSitewide = false,
  issuesOnly = false,
  expandSignal,
  embedded = false,
}: {
  data: TechAuditGraphResponse;
  onOpenPage: (url: string) => void;
  filterQuery?: string;
  hideSitewide?: boolean;
  issuesOnly?: boolean;
  expandSignal?: TreeExpandSignal;
  embedded?: boolean;
}) {
  const model = useMemo(() => buildTree(data, hideSitewide), [data, hideSitewide]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  useEffect(() => {
    setCollapsed(new Set());
  }, [data, hideSitewide]);

  useEffect(() => {
    if (!expandSignal || !model) return;
    if (expandSignal.mode === "expand") {
      setCollapsed(new Set());
    } else {
      setCollapsed(new Set([...model.children].filter(([, children]) => children.length).map(([id]) => id)));
    }
  }, [expandSignal, model]);

  const filterState = useMemo(() => {
    const needle = filterQuery.trim().toLowerCase();
    if ((!needle && !issuesOnly) || !model) return null;
    const matches = new Set<string>();
    const visible = new Set<string>();
    const unreachableSet = new Set(model.unreachable);
    collectMatches(model.rootId, needle, issuesOnly, unreachableSet, model, matches, visible);
    for (const id of model.unreachable) {
      collectMatches(id, needle, issuesOnly, unreachableSet, model, matches, visible);
    }
    return { matches, visible };
  }, [filterQuery, issuesOnly, model]);

  if (!model) {
    return <GraphEmpty text="No internal link edges were collected. Run a technical audit first." />;
  }

  const toggle = (id: string) => setCollapsed((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const collapseAll = () => setCollapsed(new Set([...model.children].filter(([, children]) => children.length).map(([id]) => id)));
  const expandAll = () => setCollapsed(new Set());

  const row = (id: string, standalone = false, parentId = ""): ReactNode => {
    const node = model.byId.get(id);
    if (!node) return null;
    if (filterState && !filterState.visible.has(id)) return null;
    const childIds = (model.children.get(id) || []).filter((childId) => !filterState || filterState.visible.has(childId));
    const isCollapsed = filterState ? false : collapsed.has(id);
    const parents = model.parentCount.get(id) || 0;
    const parentEdge = parentId ? model.edgeByPair.get(pairKey(parentId, id)) : undefined;
    const isMatch = filterState?.matches.has(id);
    return (
      <li key={id}>
        <div className={styles.treeRow} data-tone={statusTone(node)} data-standalone={standalone || undefined} data-match={isMatch || undefined}>
          {childIds.length ? (
            <button
              type="button"
              className={styles.treeChevron}
              aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${labelFor(node)}`}
              aria-expanded={!isCollapsed}
              onClick={() => toggle(id)}
            >
              {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
            </button>
          ) : <span className={styles.treeChevronPlaceholder} />}
          <span className={styles.treeDot} aria-hidden="true" />
          {id === model.rootId ? <Home className={styles.treeHome} size={13} aria-label="Home page" /> : null}
          <button
            type="button"
            className={styles.treeLabel}
            title={nodeTitle(node)}
            disabled={!node.crawled}
            onClick={() => onOpenPage(node.url)}
          >
            {shortLabel(labelFor(node))}
          </button>
          {node.crawled && node.status_code ? <span className={styles.treeStatus} data-tone={statusTone(node)}>{node.status_code}</span> : null}
          {!node.crawled ? <span className={styles.treeBadge}>not crawled</span> : null}
          {parentEdge?.sitewide ? <span className={styles.treeBadge} title="This target is linked from most crawled pages, suggesting navigation or footer placement">sitewide</span> : null}
          <span className={styles.treeMeta} title="Incoming links">{node.inlink_count} in</span>
          {parents > 1 ? <span className={styles.treeBadge} title={`${parents} pages link here`}>{parents} parents</span> : null}
          {childIds.length ? <span className={styles.treeMeta}>{childIds.length} out</span> : null}
        </div>
        {childIds.length && !isCollapsed ? <ul className={styles.treeChildren}>{childIds.map((childId) => row(childId, false, id))}</ul> : null}
      </li>
    );
  };

  const visibleUnreachable = model.unreachable.filter((id) => !filterState || filterState.visible.has(id));
  const nothingMatched = Boolean(filterState && !filterState.visible.has(model.rootId) && visibleUnreachable.length === 0);

  return (
    <div className={embedded ? `${styles.graphSurface} ${styles.graphEmbedded}` : styles.graphSurface}>
      {embedded ? null : (
        <>
          <div className={styles.graphHeader}>
            <div className={styles.graphSummary}>
              <strong>{data.summary.pages.toLocaleString()}</strong> pages
              <span aria-hidden="true">·</span>
              <strong>{data.summary.edges.toLocaleString()}</strong> internal links
              {data.summary.sitewide_edges ? <><span aria-hidden="true">·</span><span title="Links from most crawled pages, usually navigation or footer">{data.summary.sitewide_edges} sitewide</span></> : null}
              {data.summary.orphan_pages ? <><span aria-hidden="true">·</span><span className={styles.warn}>{data.summary.orphan_pages} not reachable from home</span></> : null}
              {data.truncated ? <><span aria-hidden="true">·</span><span className={styles.warn}>truncated</span></> : null}
            </div>
            <div className={styles.graphActions}>
              <button type="button" className={styles.graphButton} onClick={expandAll}>Expand all</button>
              <button type="button" className={styles.graphButton} onClick={collapseAll}>Collapse all</button>
            </div>
          </div>
          <LinkGraphLegend scope="internal" />
        </>
      )}
      <div className={styles.treeScroller}>
        {nothingMatched ? (
          <GraphEmpty text={`No crawled pages match “${filterQuery.trim()}”.`} />
        ) : (
          <>
            <ul className={styles.treeRoot} aria-label="Internal link tree">{row(model.rootId)}</ul>
            {visibleUnreachable.length ? (
              <details className={styles.unreachable} open={Boolean(filterState)}>
                <summary>{visibleUnreachable.length} page{visibleUnreachable.length === 1 ? "" : "s"} not reachable from home</summary>
                <ul className={styles.treeRoot}>{visibleUnreachable.map((id) => row(id, true))}</ul>
              </details>
            ) : null}
          </>
        )}
      </div>
      {embedded ? null : <p className={styles.graphNote}>A page with multiple linking parents appears under its shortest path. “Sitewide” marks links to a target reached from most crawled pages, which usually means navigation or footer placement rather than a contextual link. Unreachable pages have no crawled path from the home page.</p>}
    </div>
  );
}

const MAP_WIDTH = 1200;
const MAP_HEIGHT = 680;
const INTERNAL_FOCUS_THRESHOLD = 110;
const INTERNAL_FOCUS_CAP = 100;
const EXTERNAL_FOCUS_THRESHOLD = 28;
const EXTERNAL_FOCUS_CAP = 25;

type MapDensity = "focus" | "all";

type MapSectionInfo = {
  key: string;
  label: string;
  pages: TechAuditGraphNode[];
  pageIds: Set<string>;
  issueCount: number;
};

type MapItem = {
  id: string;
  kind: "page" | "external_domain" | "section";
  x: number;
  y: number;
  r: number;
  degree: number;
  root: boolean;
  label: string;
  node?: TechAuditGraphNode;
  section?: MapSectionInfo;
};

type MapEdge = {
  key: string;
  source: string;
  target: string;
  count: number;
  sitewide: boolean;
  nofollow: boolean;
  urls: string[];
  primary: boolean;
};

type MapCluster = {
  id: string;
  label: string;
  count: number;
  cx: number;
  cy: number;
  r: number;
};

type MapBounds = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

type MapLayout = {
  items: MapItem[];
  edges: MapEdge[];
  clusters: MapCluster[];
  bounds: MapBounds;
  externalMode: "none" | "bipartite" | "section-flow";
  totalNodes: number;
  totalDomains: number;
  focusEligible: boolean;
  focusLabel: string;
};

type ViewState = { x: number; y: number; k: number };

function sectionKey(url: string): string {
  try {
    const trimmed = new URL(url).pathname.replace(/^\/+|\/+$/g, "");
    if (!trimmed) return "/";
    const first = trimmed.split("/")[0];
    try {
      const decoded = decodeURIComponent(first);
      return `/${decoded.length > 20 ? `${decoded.slice(0, 19)}…` : decoded}`;
    } catch {
      return `/${first.length > 20 ? `${first.slice(0, 19)}…` : first}`;
    }
  } catch {
    return "/";
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function separateCircles(
  points: Array<{ x: number; y: number; r: number; fixed?: boolean }>,
  iterations: number,
  minGap: number,
  centerPull = 0,
): void {
  for (let iter = 0; iter < iterations; iter += 1) {
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        const a = points[i];
        const b = points[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        if (dist < 0.01) {
          dx = ((i * 13 + j * 7) % 11) - 5 || 1;
          dy = ((i * 7 + j * 17) % 11) - 5 || 1;
          dist = Math.hypot(dx, dy);
        }
        const minDist = a.r + b.r + minGap;
        if (dist >= minDist) continue;
        const overlap = minDist - dist;
        const nx = dx / dist;
        const ny = dy / dist;
        if (a.fixed && b.fixed) continue;
        if (a.fixed) {
          b.x += nx * overlap;
          b.y += ny * overlap;
        } else if (b.fixed) {
          a.x -= nx * overlap;
          a.y -= ny * overlap;
        } else {
          const half = overlap * 0.52;
          a.x -= nx * half;
          a.y -= ny * half;
          b.x += nx * half;
          b.y += ny * half;
        }
      }
    }
    if (centerPull > 0) {
      for (const point of points) {
        if (point.fixed) continue;
        point.x *= 1 - centerPull;
        point.y *= 1 - centerPull;
      }
    }
  }
}

function computeBounds(items: MapItem[], clusters: MapCluster[], padX: number, padY: number): MapBounds {
  if (!items.length) return { minX: -300, minY: -200, maxX: 300, maxY: 200 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const item of items) {
    minX = Math.min(minX, item.x - item.r);
    minY = Math.min(minY, item.y - item.r);
    maxX = Math.max(maxX, item.x + item.r);
    maxY = Math.max(maxY, item.y + item.r);
  }
  for (const cluster of clusters) {
    minX = Math.min(minX, cluster.cx - cluster.r);
    minY = Math.min(minY, cluster.cy - cluster.r);
    maxX = Math.max(maxX, cluster.cx + cluster.r);
    maxY = Math.max(maxY, cluster.cy + cluster.r);
  }
  return {
    minX: minX - padX,
    minY: minY - padY,
    maxX: maxX + padX,
    maxY: maxY + padY,
  };
}

function computeFitView(bounds: MapBounds, alignTopWhenTall = false): ViewState {
  const width = Math.max(140, bounds.maxX - bounds.minX);
  const height = Math.max(140, bounds.maxY - bounds.minY);
  const pad = 20;
  const rawK = Math.min(1.45, Math.max(0.12, Math.min((MAP_WIDTH - pad * 2) / width, (MAP_HEIGHT - pad * 2) / height)));
  if (alignTopWhenTall && rawK < 0.56) {
    const k = Math.min(0.62, (MAP_WIDTH - pad * 2) / width);
    const cx = (bounds.minX + bounds.maxX) / 2;
    return { k, x: MAP_WIDTH / 2 - cx * k, y: pad - bounds.minY * k };
  }
  const k = rawK;
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  return { k, x: MAP_WIDTH / 2 - cx * k, y: MAP_HEIGHT / 2 - cy * k };
}

function layoutExternalMap(data: TechAuditGraphResponse, density: MapDensity, forceIncludeId: string): MapLayout {
  const pages = data.nodes.filter((node) => node.type === "page");
  const domains = data.nodes.filter((node) => node.type === "external_domain");
  const sortedDomainsAll = [...domains].sort(
    (a, b) => (b.source_page_count || 0) - (a.source_page_count || 0) || (b.external_url_count || 0) - (a.external_url_count || 0) || labelFor(a).localeCompare(labelFor(b)),
  );
  const focusEligible = sortedDomainsAll.length > EXTERNAL_FOCUS_THRESHOLD;
  let visibleDomains = focusEligible && density === "focus" ? sortedDomainsAll.slice(0, EXTERNAL_FOCUS_CAP) : sortedDomainsAll;
  if (forceIncludeId && !visibleDomains.some((d) => d.id === forceIncludeId)) {
    const matchedDomain = sortedDomainsAll.find((d) => d.id === forceIncludeId);
    if (matchedDomain) visibleDomains = [...visibleDomains, matchedDomain];
  }
  const visibleDomainIds = new Set(visibleDomains.map((d) => d.id));

  // Small external graphs keep clean 1-to-1 bipartite columns.
  if (pages.length <= 24) {
    const degree = new Map<string, number>();
    for (const edge of data.edges) {
      if (!visibleDomainIds.has(edge.target)) continue;
      degree.set(edge.source, (degree.get(edge.source) || 0) + 1);
      degree.set(edge.target, (degree.get(edge.target) || 0) + 1);
    }
    const sortedPages = [...pages].sort((a, b) => (degree.get(b.id) || 0) - (degree.get(a.id) || 0) || labelFor(a).localeCompare(labelFor(b)));
    const rowPitch = Math.max(46, Math.min(82, 420 / Math.max(sortedPages.length, visibleDomains.length, 1)));
    const pageSpan = Math.max(0, sortedPages.length - 1) * rowPitch;
    const domainSpan = Math.max(0, visibleDomains.length - 1) * rowPitch;
    const items: MapItem[] = [];
    for (let i = 0; i < sortedPages.length; i += 1) {
      const node = sortedPages[i];
      const deg = degree.get(node.id) || 0;
      const r = clamp(7 + Math.sqrt(deg) * 2.2, 7, 15);
      items.push({
        id: node.id,
        kind: "page",
        node,
        x: 0,
        y: -pageSpan / 2 + i * rowPitch,
        r,
        degree: deg,
        root: node.id === data.root,
        label: shortLabel(labelFor(node), 30),
      });
    }
    for (let i = 0; i < visibleDomains.length; i += 1) {
      const node = visibleDomains[i];
      const deg = node.source_page_count || degree.get(node.id) || 0;
      const r = clamp(8 + Math.sqrt(deg) * 2.4, 8, 19);
      const countSuffix = node.source_page_count ? ` (${node.source_page_count.toLocaleString()})` : "";
      items.push({
        id: node.id,
        kind: "external_domain",
        node,
        x: 460,
        y: -domainSpan / 2 + i * rowPitch,
        r,
        degree: deg,
        root: false,
        label: `${shortLabel(labelFor(node), 28)}${countSuffix}`,
      });
    }
    const edges: MapEdge[] = data.edges
      .filter((edge) => visibleDomainIds.has(edge.target))
      .map((edge) => ({
        key: `${edge.source}->${edge.target}`,
        source: edge.source,
        target: edge.target,
        count: edge.count,
        sitewide: Boolean(edge.sitewide),
        nofollow: edge.rel.includes("nofollow"),
        urls: edge.urls,
        primary: true,
      }));
    return {
      items,
      edges,
      clusters: [],
      bounds: computeBounds(items, [], 200, 44),
      externalMode: "bipartite",
      totalNodes: pages.length + sortedDomainsAll.length,
      totalDomains: sortedDomainsAll.length,
      focusEligible,
      focusLabel: `Top ${EXTERNAL_FOCUS_CAP}`,
    };
  }

  // Large external graphs aggregate source pages by URL section -> External domains.
  const sectionBuckets = new Map<string, TechAuditGraphNode[]>();
  for (const page of pages) {
    const key = sectionKey(page.url);
    const list = sectionBuckets.get(key) || [];
    list.push(page);
    sectionBuckets.set(key, list);
  }
  const sortedBuckets = [...sectionBuckets.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const finalSections: Array<{ key: string; pages: TechAuditGraphNode[] }> = [];
  if (sortedBuckets.length > 14) {
    const head = sortedBuckets.slice(0, 13);
    const tailPages = sortedBuckets.slice(13).flatMap(([, list]) => list);
    for (const [key, list] of head) finalSections.push({ key, pages: list });
    if (tailPages.length) finalSections.push({ key: "Other sections", pages: tailPages });
  } else {
    for (const [key, list] of sortedBuckets) finalSections.push({ key, pages: list });
  }

  const sectionIdByPageId = new Map<string, string>();
  const sectionPitch = Math.max(54, Math.min(76, 560 / Math.max(finalSections.length, 1)));
  const sectionSpan = Math.max(0, finalSections.length - 1) * sectionPitch;
  const items: MapItem[] = [];
  for (let i = 0; i < finalSections.length; i += 1) {
    const sec = finalSections[i];
    const sectionId = `section:${sec.key}`;
    const pageIds = new Set(sec.pages.map((p) => p.id));
    for (const page of sec.pages) sectionIdByPageId.set(page.id, sectionId);
    const issueCount = sec.pages.filter(nodeHasIssue).length;
    const r = clamp(10 + Math.sqrt(sec.pages.length) * 1.4, 10, 23);
    items.push({
      id: sectionId,
      kind: "section",
      x: 0,
      y: -sectionSpan / 2 + i * sectionPitch,
      r,
      degree: sec.pages.length,
      root: sec.key === "/",
      label: `${sec.key} (${sec.pages.length.toLocaleString()} ${sec.pages.length === 1 ? "page" : "pages"})`,
      section: { key: sec.key, label: sec.key, pages: sec.pages, pageIds, issueCount },
    });
  }

  const domainPitch = visibleDomains.length <= 28 ? 36 : 30;
  const domainSpan = Math.max(0, visibleDomains.length - 1) * domainPitch;
  const rightX = Math.max(560, domainSpan * 0.62);
  for (let i = 0; i < visibleDomains.length; i += 1) {
    const node = visibleDomains[i];
    const deg = node.source_page_count || node.external_url_count || 0;
    const r = clamp(6.5 + Math.sqrt(deg) * 0.42, 6.5, 16);
    const countSuffix = node.source_page_count ? ` (${node.source_page_count.toLocaleString()})` : "";
    items.push({
      id: node.id,
      kind: "external_domain",
      node,
      x: rightX,
      y: -domainSpan / 2 + i * domainPitch,
      r,
      degree: deg,
      root: false,
      label: `${shortLabel(labelFor(node), 28)}${countSuffix}`,
    });
  }

  // Aggregate section -> domain edges.
  const aggEdges = new Map<string, { source: string; target: string; pages: Set<string>; count: number; nofollow: boolean; urls: string[] }>();
  for (const edge of data.edges) {
    if (!visibleDomainIds.has(edge.target)) continue;
    const secId = sectionIdByPageId.get(edge.source);
    if (!secId) continue;
    const key = `${secId}->${edge.target}`;
    let entry = aggEdges.get(key);
    if (!entry) {
      entry = { source: secId, target: edge.target, pages: new Set(), count: 0, nofollow: false, urls: [] };
      aggEdges.set(key, entry);
    }
    entry.pages.add(edge.source);
    entry.count += edge.count;
    if (edge.rel.includes("nofollow")) entry.nofollow = true;
    for (const url of edge.urls) {
      if (entry.urls.length >= 6) break;
      if (!entry.urls.includes(url)) entry.urls.push(url);
    }
  }

  const edges: MapEdge[] = [...aggEdges.entries()].map(([key, entry]) => ({
    key,
    source: entry.source,
    target: entry.target,
    count: Math.max(entry.pages.size, 1),
    sitewide: false,
    nofollow: entry.nofollow,
    urls: entry.urls,
    primary: true,
  }));

  return {
    items,
    edges,
    clusters: [],
    bounds: computeBounds(items, [], 220, 48),
    externalMode: "section-flow",
    totalNodes: pages.length + sortedDomainsAll.length,
    totalDomains: sortedDomainsAll.length,
    focusEligible,
    focusLabel: `Top ${EXTERNAL_FOCUS_CAP}`,
  };
}

function layoutInternalMap(
  data: TechAuditGraphResponse,
  hideSitewide: boolean,
  density: MapDensity,
  forceIncludeId: string,
): MapLayout {
  const activeEdges = hideSitewide ? data.edges.filter((edge) => !edge.sitewide) : data.edges;
  const fullDegree = new Map<string, number>();
  for (const edge of activeEdges) {
    fullDegree.set(edge.source, (fullDegree.get(edge.source) || 0) + 1);
    fullDegree.set(edge.target, (fullDegree.get(edge.target) || 0) + 1);
  }
  const rootId = data.nodes.some((n) => n.id === data.root) ? data.root : (data.nodes[0]?.id || "");
  const focusEligible = data.nodes.length > INTERNAL_FOCUS_THRESHOLD;
  let selectedNodes = data.nodes;
  if (focusEligible && density === "focus") {
    const ranked = [...data.nodes].sort((a, b) => {
      if (a.id === rootId) return -1;
      if (b.id === rootId) return 1;
      const connA = (fullDegree.get(a.id) || 0) > 0 ? 1 : 0;
      const connB = (fullDegree.get(b.id) || 0) > 0 ? 1 : 0;
      if (connB !== connA) return connB - connA;
      const scoreA = (fullDegree.get(a.id) || 0) * 8 + (a.inlink_count || 0) + (nodeHasIssue(a) ? 20 : 0);
      const scoreB = (fullDegree.get(b.id) || 0) * 8 + (b.inlink_count || 0) + (nodeHasIssue(b) ? 20 : 0);
      return scoreB - scoreA || a.id.localeCompare(b.id);
    });
    selectedNodes = ranked.slice(0, INTERNAL_FOCUS_CAP);
    if (forceIncludeId && !selectedNodes.some((n) => n.id === forceIncludeId)) {
      const matched = data.nodes.find((n) => n.id === forceIncludeId);
      if (matched) selectedNodes = [...selectedNodes, matched];
    }
  }

  const selectedIds = new Set(selectedNodes.map((n) => n.id));
  const degree = new Map<string, number>();
  const filteredEdges = activeEdges.filter((e) => selectedIds.has(e.source) && selectedIds.has(e.target) && e.source !== e.target);
  for (const edge of filteredEdges) {
    degree.set(edge.source, (degree.get(edge.source) || 0) + 1);
    degree.set(edge.target, (degree.get(edge.target) || 0) + 1);
  }

  // Determine structural backbone edges so dense graphs stay crisp when idle.
  const backboneKeys = new Set<string>();
  if (filteredEdges.length <= 80) {
    for (const edge of filteredEdges) backboneKeys.add(`${edge.source}->${edge.target}`);
  } else {
    const nonSitewide = filteredEdges
      .filter((e) => !e.sitewide)
      .sort((a, b) => {
        const rootA = a.source === rootId || a.target === rootId ? 1 : 0;
        const rootB = b.source === rootId || b.target === rootId ? 1 : 0;
        if (rootB !== rootA) return rootB - rootA;
        const wA = (degree.get(a.source) || 0) + (degree.get(a.target) || 0) + a.count * 2;
        const wB = (degree.get(b.source) || 0) + (degree.get(b.target) || 0) + b.count * 2;
        return wB - wA;
      });
    for (const edge of nonSitewide.slice(0, 140)) backboneKeys.add(`${edge.source}->${edge.target}`);
  }

  const mapEdges: MapEdge[] = filteredEdges.map((edge) => {
    const key = `${edge.source}->${edge.target}`;
    return {
      key,
      source: edge.source,
      target: edge.target,
      count: edge.count,
      sitewide: Boolean(edge.sitewide),
      nofollow: edge.rel.includes("nofollow"),
      urls: edge.urls,
      primary: backboneKeys.has(key),
    };
  });

  // Small internal graphs: clean radial orbit around Home.
  if (selectedNodes.length <= 12) {
    const nonRoot = selectedNodes.filter((n) => n.id !== rootId);
    const orbitR = Math.max(150, nonRoot.length * 30);
    const items: MapItem[] = [];
    const rootNode = selectedNodes.find((n) => n.id === rootId);
    if (rootNode) {
      items.push({
        id: rootNode.id,
        kind: "page",
        node: rootNode,
        x: 0,
        y: 0,
        r: 18,
        degree: degree.get(rootNode.id) || 0,
        root: true,
        label: shortLabel(labelFor(rootNode), 26),
      });
    }
    nonRoot.forEach((node, idx) => {
      const theta = -Math.PI / 2 + (idx / Math.max(nonRoot.length, 1)) * Math.PI * 2;
      const deg = degree.get(node.id) || 0;
      const r = clamp(9 + Math.sqrt(Math.max(deg, node.inlink_count || 0)) * 2.2, 9, 17);
      items.push({
        id: node.id,
        kind: "page",
        node,
        x: Math.cos(theta) * orbitR,
        y: Math.sin(theta) * orbitR,
        r,
        degree: deg,
        root: false,
        label: shortLabel(labelFor(node), 26),
      });
    });
    return {
      items,
      edges: mapEdges,
      clusters: [],
      bounds: computeBounds(items, [], 110, 62),
      externalMode: "none",
      totalNodes: data.nodes.length,
      totalDomains: 0,
      focusEligible,
      focusLabel: `Top ${INTERNAL_FOCUS_CAP}`,
    };
  }

  // Standard / large internal graphs: Site-Section Radial Galaxy with collision separation.
  const radiusOf = (node: TechAuditGraphNode) => {
    if (node.id === rootId) return 22;
    const weight = Math.max(node.inlink_count || 0, (degree.get(node.id) || 0) * 4);
    return clamp(6.5 + Math.sqrt(weight) * 1.15, 7, 20);
  };

  const sectionGroups = new Map<string, TechAuditGraphNode[]>();
  for (const node of selectedNodes) {
    if (node.id === rootId) continue;
    const key = sectionKey(node.url);
    const list = sectionGroups.get(key) || [];
    list.push(node);
    sectionGroups.set(key, list);
  }
  const sortedGroups = [...sectionGroups.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const clusterSpecs: Array<{ key: string; nodes: TechAuditGraphNode[] }> = [];
  if (sortedGroups.length > 8) {
    for (const [key, list] of sortedGroups.slice(0, 7)) clusterSpecs.push({ key, nodes: list });
    const otherNodes = sortedGroups.slice(7).flatMap(([, list]) => list);
    if (otherNodes.length) clusterSpecs.push({ key: "Other sections", nodes: otherNodes });
  } else {
    for (const [key, list] of sortedGroups) clusterSpecs.push({ key, nodes: list });
  }

  // Pack each section cluster locally around (0, 0).
  type PackedCluster = {
    key: string;
    members: Array<{ node: TechAuditGraphNode; x: number; y: number; r: number }>;
    enclosingR: number;
  };
  const packedClusters: PackedCluster[] = clusterSpecs.map((spec) => {
    const orderedMembers = [...spec.nodes].sort((a, b) => {
      const scoreA = (degree.get(a.id) || 0) * 5 + (a.inlink_count || 0) + (nodeHasIssue(a) ? 15 : 0);
      const scoreB = (degree.get(b.id) || 0) * 5 + (b.inlink_count || 0) + (nodeHasIssue(b) ? 15 : 0);
      return scoreB - scoreA || a.id.localeCompare(b.id);
    });
    const points = orderedMembers.map((node, index) => {
      const angle = index * 2.399963229728653;
      const r = radiusOf(node);
      const dist = index === 0 ? 0 : 18 * Math.sqrt(index + 0.5);
      return { node, x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, r };
    });
    separateCircles(points, 32, 10, 0.05);
    const enclosingR = Math.max(48, ...points.map((p) => Math.hypot(p.x, p.y) + p.r)) + 24;
    return { key: spec.key, members: points, enclosingR };
  });

  // Interleave largest & smallest clusters around the orbit so giant clusters don't sit adjacent.
  const balanced: PackedCluster[] = [];
  let left = 0;
  let right = packedClusters.length - 1;
  while (left <= right) {
    balanced.push(packedClusters[left]);
    if (left !== right) balanced.push(packedClusters[right]);
    left += 1;
    right -= 1;
  }

  const clusterGap = 76;
  const perimeter = balanced.reduce((sum, cluster) => sum + cluster.enclosingR * 2 + clusterGap, 0);
  const maxClusterR = Math.max(60, ...balanced.map((c) => c.enclosingR));
  const orbitR = Math.max(275, maxClusterR + 155, perimeter / (Math.PI * 2));

  const globalPoints: Array<{
    id: string;
    node: TechAuditGraphNode;
    x: number;
    y: number;
    r: number;
    fixed?: boolean;
    root: boolean;
    clusterIndex: number;
  }> = [];

  const rootNode = selectedNodes.find((n) => n.id === rootId);
  if (rootNode) {
    globalPoints.push({
      id: rootNode.id,
      node: rootNode,
      x: 0,
      y: 0,
      r: 22,
      fixed: true,
      root: true,
      clusterIndex: -1,
    });
  }

  const initialCenters: Array<{ cx: number; cy: number; key: string; count: number }> = [];
  let cursorAngle = -Math.PI / 2;
  balanced.forEach((cluster, idx) => {
    const sliceAngle = ((cluster.enclosingR * 2 + clusterGap) / Math.max(perimeter, 1)) * Math.PI * 2;
    const midAngle = cursorAngle + sliceAngle / 2;
    cursorAngle += sliceAngle;
    const cx = Math.cos(midAngle) * orbitR;
    const cy = Math.sin(midAngle) * orbitR;
    initialCenters.push({ cx, cy, key: cluster.key, count: cluster.members.length });
    for (const member of cluster.members) {
      globalPoints.push({
        id: member.node.id,
        node: member.node,
        x: cx + member.x,
        y: cy + member.y,
        r: member.r,
        root: false,
        clusterIndex: idx,
      });
    }
  });

  // Final cross-cluster collision pass to guarantee 0% overlapping bubbles.
  separateCircles(globalPoints, 12, 6, 0);

  const clusters: MapCluster[] = initialCenters.map((center, idx) => {
    const members = globalPoints.filter((p) => p.clusterIndex === idx);
    if (!members.length) return { id: `cluster:${center.key}`, label: center.key, count: 0, cx: center.cx, cy: center.cy, r: 50 };
    const cx = members.reduce((s, m) => s + m.x, 0) / members.length;
    const cy = members.reduce((s, m) => s + m.y, 0) / members.length;
    const r = Math.max(44, ...members.map((m) => Math.hypot(m.x - cx, m.y - cy) + m.r)) + 18;
    return { id: `cluster:${center.key}`, label: center.key, count: center.count, cx, cy, r };
  });

  const items: MapItem[] = globalPoints.map((p) => ({
    id: p.id,
    kind: "page",
    node: p.node,
    x: p.x,
    y: p.y,
    r: p.r,
    degree: degree.get(p.id) || 0,
    root: p.root,
    label: shortLabel(labelFor(p.node), 26),
  }));

  return {
    items,
    edges: mapEdges,
    clusters,
    bounds: computeBounds(items, clusters, 74, 54),
    externalMode: "none",
    totalNodes: data.nodes.length,
    totalDomains: 0,
    focusEligible,
    focusLabel: `Top ${INTERNAL_FOCUS_CAP}`,
  };
}

function curvedEdgePath(sx: number, sy: number, tx: number, ty: number, shortenEnd = 0): string {
  const dx = tx - sx;
  const dy = ty - sy;
  const dist = Math.hypot(dx, dy) || 1;
  const endRatio = shortenEnd > 0 && dist > shortenEnd + 4 ? (dist - shortenEnd) / dist : 1;
  const ex = sx + dx * endRatio;
  const ey = sy + dy * endRatio;
  const nx = -dy / dist;
  const ny = dx / dist;
  const bow = clamp(dist * 0.08, 8, 36);
  const mx = (sx + tx) / 2 + nx * bow;
  const my = (sy + ty) / 2 + ny * bow;
  return `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
}

type LabelBox = { x1: number; y1: number; x2: number; y2: number };

function overlapsAny(box: LabelBox, placed: LabelBox[]): boolean {
  for (const other of placed) {
    if (box.x1 < other.x2 && box.x2 > other.x1 && box.y1 < other.y2 && box.y2 > other.y1) return true;
  }
  return false;
}

export type MapZoomSignal = { type: "in" | "out" | "reset"; seq: number };

export function LinkBubbleMap({
  data,
  onOpenPage,
  hideSitewide = false,
  focusQuery = "",
  zoomSignal,
  onZoomPercentChange,
  embedded = false,
}: {
  data: TechAuditGraphResponse;
  onOpenPage: (url: string) => void;
  hideSitewide?: boolean;
  focusQuery?: string;
  zoomSignal?: MapZoomSignal;
  onZoomPercentChange?: (percent: number) => void;
  embedded?: boolean;
}) {
  const [density, setDensity] = useState<MapDensity>("focus");
  const [selectedId, setSelectedId] = useState("");
  const [hoveredId, setHoveredId] = useState("");

  useEffect(() => {
    setDensity("focus");
    setSelectedId("");
    setHoveredId("");
  }, [data]);

  const queryMatchNode = useMemo(() => {
    const needle = focusQuery.trim().toLowerCase();
    if (!needle) return undefined;
    return data.nodes.find((node) => `${labelFor(node)} ${node.url} ${node.title || ""}`.toLowerCase().includes(needle));
  }, [data.nodes, focusQuery]);

  const layout = useMemo(() => {
    const effectiveHide = hideSitewide && data.scope === "internal";
    if (data.scope === "external" && data.nodes.some((n) => n.type === "external_domain")) {
      return layoutExternalMap(data, density, queryMatchNode?.id || "");
    }
    return layoutInternalMap(data, effectiveHide, density, queryMatchNode?.id || "");
  }, [data, density, hideSitewide, queryMatchNode]);

  const fitView = useMemo(
    () => computeFitView(layout.bounds, layout.externalMode === "section-flow" && layout.totalDomains > EXTERNAL_FOCUS_THRESHOLD),
    [layout.bounds, layout.externalMode, layout.totalDomains],
  );
  const [view, setView] = useState<ViewState>(fitView);
  const drag = useRef<{ px: number; py: number; x: number; y: number; moved: boolean } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const arrowId = useId().replaceAll(":", "");

  const minScale = Math.min(fitView.k * 0.45, 0.2);
  const maxScale = Math.max(4.5, fitView.k * 6);

  const clusterFontPx = clamp(12 / Math.max(view.k, 0.28), 11, 26);
  const nodeFontPx = layout.externalMode === "section-flow"
    ? clamp(10.5 / Math.max(view.k, 0.45), 9.5, 22)
    : clamp(10.5 / Math.max(view.k, 0.32), 9.5, 22);

  useEffect(() => {
    onZoomPercentChange?.(Math.round((view.k / Math.max(fitView.k, 0.01)) * 100));
  }, [view.k, fitView.k, onZoomPercentChange]);

  useEffect(() => {
    if (!focusQuery.trim()) {
      setView(fitView);
    }
  }, [fitView, focusQuery]);

  useEffect(() => {
    if (!queryMatchNode || !layout.items.length) return;
    let targetItem = layout.items.find((item) => item.id === queryMatchNode.id);
    if (!targetItem && layout.externalMode === "section-flow") {
      targetItem = layout.items.find((item) => item.kind === "section" && item.section?.pageIds.has(queryMatchNode.id));
    }
    if (!targetItem) return;
    setSelectedId(targetItem.id);
    const k = clamp(fitView.k * 1.9, fitView.k * 1.15, maxScale);
    setView({ k, x: MAP_WIDTH / 2 - targetItem.x * k, y: MAP_HEIGHT / 2 - targetItem.y * k });
  }, [queryMatchNode, layout, fitView.k, maxScale]);

  useEffect(() => {
    const element = svgRef.current;
    if (!element) return;
    const handler = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const mx = ((event.clientX - rect.left) / rect.width) * MAP_WIDTH;
      const my = ((event.clientY - rect.top) / rect.height) * MAP_HEIGHT;
      const factor = Math.exp(-event.deltaY * 0.0015);
      setView((current) => {
        const k = clamp(current.k * factor, minScale, maxScale);
        const ratio = k / current.k;
        return { k, x: mx - (mx - current.x) * ratio, y: my - (my - current.y) * ratio };
      });
    };
    element.addEventListener("wheel", handler, { passive: false });
    return () => element.removeEventListener("wheel", handler);
  }, [minScale, maxScale]);

  const zoom = (factor: number) => setView((current) => {
    const k = clamp(current.k * factor, minScale, maxScale);
    const ratio = k / current.k;
    const cx = MAP_WIDTH / 2;
    const cy = MAP_HEIGHT / 2;
    return { k, x: cx - (cx - current.x) * ratio, y: cy - (cy - current.y) * ratio };
  });

  useEffect(() => {
    if (!zoomSignal) return;
    if (zoomSignal.type === "reset") setView(fitView);
    else if (zoomSignal.type === "in") zoom(1.24);
    else if (zoomSignal.type === "out") zoom(0.8);
  }, [zoomSignal, fitView]);

  const byId = useMemo(() => new Map(layout.items.map((item) => [item.id, item])), [layout.items]);
  const fullNodeById = useMemo(() => new Map(data.nodes.map((node) => [node.id, node])), [data.nodes]);

  const activeId = hoveredId || selectedId;
  const neighbors = useMemo(() => {
    if (!activeId) return null;
    const set = new Set<string>([activeId]);
    for (const edge of layout.edges) {
      if (edge.source === activeId) set.add(edge.target);
      if (edge.target === activeId) set.add(edge.source);
    }
    return set;
  }, [layout.edges, activeId]);

  const renderedEdges = useMemo(() => {
    if (!activeId) {
      return layout.edges.filter((edge) => edge.primary);
    }
    return layout.edges.filter((edge) => edge.source === activeId || edge.target === activeId || edge.primary);
  }, [layout.edges, activeId]);

  // Compute collision-free labels so text never overlaps adjacent bubbles/labels.
  const labeledIds = useMemo(() => {
    const visible = new Set<string>();
    if (!layout.items.length) return visible;
    if (layout.externalMode !== "none" || layout.items.length <= 14) {
      for (const item of layout.items) visible.add(item.id);
      return visible;
    }
    const occupied: LabelBox[] = layout.clusters.map((cluster) => {
      const charW = clusterFontPx * 0.62;
      const halfW = Math.max(46, (cluster.label.length + 5) * charW * 0.5 + 10);
      const isBottom = cluster.cy > 24;
      const y = isBottom ? cluster.cy + cluster.r + clusterFontPx * 1.15 : cluster.cy - cluster.r - clusterFontPx * 0.65;
      return { x1: cluster.cx - halfW, y1: y - clusterFontPx * 0.8, x2: cluster.cx + halfW, y2: y + clusterFontPx * 0.45 };
    });
    const zoomRatio = view.k / Math.max(fitView.k, 0.01);
    const labelForBox = (item: MapItem): LabelBox => {
      const charW = nodeFontPx * 0.58;
      const halfW = Math.max(36, item.label.length * charW * 0.5 + 6);
      const y = item.y + item.r + nodeFontPx * 1.1;
      return { x1: item.x - halfW, y1: y - nodeFontPx * 0.85, x2: item.x + halfW, y2: y + nodeFontPx * 0.45 };
    };
    // Priority 1: root, hovered, selected.
    for (const priorityId of [layout.items.find((i) => i.root)?.id, hoveredId, selectedId]) {
      if (!priorityId) continue;
      const item = byId.get(priorityId);
      if (item && !visible.has(item.id)) {
        visible.add(item.id);
        occupied.push(labelForBox(item));
      }
    }
    // Priority 2: neighbors of active node when manageable, then top hubs / zoomed labels.
    const candidates = layout.items
      .filter((item) => !visible.has(item.id))
      .sort((a, b) => {
        const aNeigh = neighbors && neighbors.has(a.id) ? 1 : 0;
        const bNeigh = neighbors && neighbors.has(b.id) ? 1 : 0;
        if (bNeigh !== aNeigh) return bNeigh - aNeigh;
        return b.degree - a.degree || (b.node?.inlink_count || 0) - (a.node?.inlink_count || 0);
      });
    const allowAllOnZoom = zoomRatio >= 1.55;
    for (const item of candidates) {
      const isNeighbor = Boolean(neighbors && neighbors.has(item.id) && neighbors.size <= 14);
      const isMajorHub = item.r >= 15 || item.degree >= 18;
      if (!isNeighbor && !isMajorHub && !allowAllOnZoom) continue;
      const box = labelForBox(item);
      if (overlapsAny(box, occupied)) continue;
      // Avoid stamping idle labels directly across unrelated neighboring circles.
      if (!isNeighbor) {
        const hitsBubble = layout.items.some((other) => other.id !== item.id && box.x1 < other.x + other.r && box.x2 > other.x - other.r && box.y1 < other.y + other.r && box.y2 > other.y - other.r);
        if (hitsBubble) continue;
      }
      visible.add(item.id);
      occupied.push(box);
      if (visible.size >= (allowAllOnZoom ? 42 : 12) && !isNeighbor) break;
    }
    return visible;
  }, [layout, byId, hoveredId, selectedId, neighbors, view.k, fitView.k, clusterFontPx, nodeFontPx]);

  if (!layout.items.length) {
    return <GraphEmpty text={data.scope === "external" ? "No external links were collected. Run a technical audit first." : "No internal link edges were collected. Run a technical audit first."} />;
  }

  const selectedItem = selectedId ? byId.get(selectedId) : undefined;
  const selectedNode = selectedItem?.node;
  const selectedSection = selectedItem?.section;
  const incomingEdges = selectedItem
    ? data.edges.filter((edge) => edge.target === selectedItem.id).sort((a, b) => Number(Boolean(a.sitewide)) - Number(Boolean(b.sitewide)) || b.count - a.count)
    : [];
  const outgoingEdges = selectedItem
    ? data.edges.filter((edge) => edge.source === selectedItem.id).sort((a, b) => Number(Boolean(a.sitewide)) - Number(Boolean(b.sitewide)) || b.count - a.count)
    : [];
  const selectedSectionOutgoing = selectedItem && selectedItem.kind === "section"
    ? layout.edges.filter((edge) => edge.source === selectedItem.id).sort((a, b) => b.count - a.count)
    : [];
  const selectedDomainSections = selectedItem && selectedNode?.type === "external_domain" && layout.externalMode === "section-flow"
    ? layout.edges.filter((edge) => edge.target === selectedNode.id).sort((a, b) => b.count - a.count)
    : [];

  const focusNodeOnMap = (id: string) => {
    const item = byId.get(id);
    if (!item) {
      if (density === "focus") setDensity("all");
      setSelectedId(id);
      return;
    }
    setSelectedId(id);
    const k = clamp(view.k, fitView.k * 1.35, maxScale);
    setView({ k, x: MAP_WIDTH / 2 - item.x * k, y: MAP_HEIGHT / 2 - item.y * k });
  };

  const pointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    drag.current = { px: event.clientX, py: event.clientY, x: view.x, y: view.y, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const pointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    const dx = event.clientX - drag.current.px;
    const dy = event.clientY - drag.current.py;
    if (Math.hypot(dx, dy) > 4) drag.current.moved = true;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const scaleX = MAP_WIDTH / rect.width;
    const scaleY = MAP_HEIGHT / rect.height;
    setView((current) => ({ ...current, x: drag.current!.x + dx * scaleX, y: drag.current!.y + dy * scaleY }));
  };
  const pointerUp = () => {
    if (drag.current && !drag.current.moved) {
      setSelectedId("");
    }
    drag.current = null;
  };

  const zoomPercent = Math.round((view.k / Math.max(fitView.k, 0.01)) * 100);
  const overlayCountText = layout.externalMode === "section-flow"
    ? `${layout.items.filter((i) => i.kind === "section").length} sections · ${layout.items.filter((i) => i.kind === "external_domain").length} domains`
    : `${layout.items.length} nodes · ${layout.edges.length} links`;

  return (
    <div className={embedded ? `${styles.graphSurface} ${styles.graphEmbedded}` : styles.graphSurface}>
      {embedded ? null : (
        <>
          <div className={styles.graphHeader}>
            <div className={styles.graphSummary}>
              <strong>{data.summary.pages.toLocaleString()}</strong> pages
              <span aria-hidden="true">·</span>
              <strong>{data.summary.edges.toLocaleString()}</strong> {data.scope === "external" ? "outbound links" : "internal links"}
              {data.scope === "external" ? <><span aria-hidden="true">·</span><strong>{data.summary.external_domains.toLocaleString()}</strong> domains</> : null}
              {data.truncated ? <><span aria-hidden="true">·</span><span className={styles.warn}>truncated</span></> : null}
            </div>
            <div className={styles.graphActions}>
              <button type="button" className={styles.iconGraphButton} aria-label="Zoom out" onClick={() => zoom(0.8)}><Minus size={14} /></button>
              <span className={styles.zoomValue}>{zoomPercent}%</span>
              <button type="button" className={styles.iconGraphButton} aria-label="Zoom in" onClick={() => zoom(1.24)}><Plus size={14} /></button>
              <button type="button" className={styles.graphButton} onClick={() => setView(fitView)}><LocateFixed size={13} />Reset view</button>
            </div>
          </div>
          <LinkGraphLegend scope={data.scope} mode="map" />
        </>
      )}
      <div className={styles.mapFrame}>
        <div className={styles.mapCanvasWrap}>
          <div className={styles.mapOverlayBar}>
            {layout.focusEligible ? (
              <div className={styles.densityGroup} role="group" aria-label="Map node density">
                <button
                  type="button"
                  className={styles.densityButton}
                  data-active={density === "focus" ? "true" : undefined}
                  aria-pressed={density === "focus"}
                  onClick={() => setDensity("focus")}
                >
                  {layout.focusLabel}
                </button>
                <button
                  type="button"
                  className={styles.densityButton}
                  data-active={density === "all" ? "true" : undefined}
                  aria-pressed={density === "all"}
                  onClick={() => setDensity("all")}
                >
                  All {data.scope === "external" ? layout.totalDomains : layout.totalNodes}
                </button>
              </div>
            ) : null}
            <span className={styles.mapCountPill}>{overlayCountText}</span>
          </div>
          <span className={styles.mapHint}>Hover bubble to trace · Click to inspect · Drag / scroll to pan &amp; zoom</span>
          <svg
            ref={svgRef}
            className={styles.map}
            viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
            role="group"
            aria-label={data.scope === "external" ? "External link bubble map" : "Internal link bubble map"}
            onPointerDown={pointerDown}
            onPointerMove={pointerMove}
            onPointerUp={pointerUp}
            onPointerCancel={pointerUp}
          >
            <defs>
              <marker id={`arrow-in-${arrowId}`} viewBox="0 0 8 7" refX="7" refY="3.5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 0 L 8 3.5 L 0 7 z" className={styles.arrowHeadIn} />
              </marker>
              <marker id={`arrow-out-${arrowId}`} viewBox="0 0 8 7" refX="7" refY="3.5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 0 L 8 3.5 L 0 7 z" className={styles.arrowHeadOut} />
              </marker>
              <marker id={`arrow-idle-${arrowId}`} viewBox="0 0 8 7" refX="7" refY="3.5" markerWidth="5" markerHeight="5" orient="auto">
                <path d="M 0 0 L 8 3.5 L 0 7 z" className={styles.arrowHead} />
              </marker>
            </defs>
            <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
              {layout.clusters.map((cluster) => (
                <circle key={cluster.id} cx={cluster.cx} cy={cluster.cy} r={cluster.r} className={styles.clusterHalo} vectorEffect="non-scaling-stroke" />
              ))}
              {renderedEdges.map((edge) => {
                const source = byId.get(edge.source);
                const target = byId.get(edge.target);
                if (!source || !target) return null;
                const isIn = Boolean(activeId && edge.target === activeId);
                const isOut = Boolean(activeId && edge.source === activeId);
                const incident = isIn || isOut;
                const dimmed = Boolean(activeId && !incident);
                if (layout.externalMode !== "none") {
                  const midX = (source.x + target.x) / 2;
                  return (
                    <path
                      key={edge.key}
                      d={`M ${source.x} ${source.y} C ${midX} ${source.y}, ${midX} ${target.y}, ${target.x} ${target.y}`}
                      fill="none"
                      className={styles.mapEdge}
                      data-relation={edge.nofollow ? "nofollow" : undefined}
                      data-incident={incident || undefined}
                      data-direction={isIn ? "in" : isOut ? "out" : undefined}
                      data-dimmed={dimmed || undefined}
                      strokeWidth={clamp(0.75 + Math.log2(edge.count + 1) * 0.45, 0.8, 3.2)}
                      vectorEffect="non-scaling-stroke"
                    />
                  );
                }
                const showIdleArrow = !activeId && layout.edges.length <= 80;
                const marker = incident
                  ? `url(#arrow-${isIn ? "in" : "out"}-${arrowId})`
                  : showIdleArrow
                    ? `url(#arrow-idle-${arrowId})`
                    : undefined;
                return (
                  <path
                    key={edge.key}
                    d={curvedEdgePath(source.x, source.y, target.x, target.y, incident || showIdleArrow ? target.r + 3 : 0)}
                    fill="none"
                    className={styles.mapEdge}
                    data-relation={edge.nofollow ? "nofollow" : undefined}
                    data-sitewide={edge.sitewide || undefined}
                    data-incident={incident || undefined}
                    data-direction={isIn ? "in" : isOut ? "out" : undefined}
                    data-dimmed={dimmed || undefined}
                    data-dense={layout.edges.length > 80 || undefined}
                    strokeWidth={incident ? clamp(1.3 + Math.log2(edge.count + 1) * 0.4, 1.3, 2.8) : clamp(0.7 + Math.log2(edge.count + 1) * 0.28, 0.7, 1.8)}
                    markerEnd={marker}
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
              {layout.items.map((item) => {
                const isSelected = item.id === selectedId;
                const isHovered = item.id === hoveredId;
                const isDimmed = Boolean(neighbors && !neighbors.has(item.id));
                const tone = item.node ? statusTone(item.node) : (item.section?.issueCount ? "warning" : "default");
                const ariaLabel = item.node
                  ? `${labelFor(item.node)}${item.node.crawled ? `, HTTP ${item.node.status_code ?? "unknown"}` : ", not crawled"}`
                  : `${item.label}`;
                const titleText = item.node ? nodeTitle(item.node) : item.label;
                return (
                  <g
                    key={item.id}
                    className={styles.mapNode}
                    data-tone={tone}
                    data-type={item.kind}
                    data-selected={isSelected || undefined}
                    data-hovered={isHovered || undefined}
                    data-dimmed={isDimmed || undefined}
                    data-root={item.root || undefined}
                    transform={`translate(${item.x} ${item.y})`}
                    tabIndex={0}
                    role="button"
                    aria-label={ariaLabel}
                    onMouseEnter={() => setHoveredId(item.id)}
                    onMouseLeave={() => setHoveredId((current) => (current === item.id ? "" : current))}
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelectedId(item.id);
                    }}
                    onPointerDown={(event) => event.stopPropagation()}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelectedId(item.id);
                      }
                    }}
                  >
                    <title>{titleText}</title>
                    {item.root ? <circle r={item.r + 4.5} className={styles.rootRing} /> : null}
                    <circle r={item.r} className={styles.nodeBubble} />
                  </g>
                );
              })}
              <g className={styles.labelLayer}>
                {layout.clusters.map((cluster) => {
                  const isBottom = cluster.cy > 24;
                  const labelY = isBottom
                    ? cluster.cy + cluster.r + clusterFontPx * 1.15
                    : cluster.cy - cluster.r - clusterFontPx * 0.65;
                  return (
                    <text
                      key={`${cluster.id}-label`}
                      x={cluster.cx}
                      y={labelY}
                      textAnchor="middle"
                      className={styles.clusterLabel}
                      style={{ fontSize: `${clusterFontPx}px` }}
                    >
                      {cluster.label} · {cluster.count}
                    </text>
                  );
                })}
                {layout.items.map((item) => {
                  if (!labeledIds.has(item.id)) return null;
                  const isDimmed = Boolean(neighbors && !neighbors.has(item.id));
                  const isActive = item.id === selectedId || item.id === hoveredId;
                  const tone = item.node ? statusTone(item.node) : (item.section?.issueCount ? "warning" : "default");
                  if (layout.externalMode !== "none") {
                    return (
                      <text
                        key={`${item.id}-label`}
                        x={item.kind === "external_domain" ? item.x + item.r + 8 : item.x - item.r - 8}
                        y={item.y + nodeFontPx * 0.34}
                        textAnchor={item.kind === "external_domain" ? "start" : "end"}
                        className={styles.nodeLabel}
                        data-root={item.root || undefined}
                        data-type={item.kind}
                        data-tone={tone}
                        data-active={isActive || undefined}
                        data-dimmed={isDimmed || undefined}
                        style={{ fontSize: `${nodeFontPx}px` }}
                      >
                        {item.label}
                      </text>
                    );
                  }
                  return (
                    <text
                      key={`${item.id}-label`}
                      x={item.x}
                      y={item.y + item.r + nodeFontPx * 1.15}
                      textAnchor="middle"
                      className={styles.nodeLabel}
                      data-root={item.root || undefined}
                      data-type={item.kind}
                      data-tone={tone}
                      data-active={isActive || undefined}
                      data-dimmed={isDimmed || undefined}
                      style={{ fontSize: `${nodeFontPx}px` }}
                    >
                      {item.label}
                    </text>
                  );
                })}
              </g>
            </g>
          </svg>
        </div>
        {selectedItem ? (
          <aside className={styles.mapInspector} aria-label="Selected link node">
            <div className={styles.inspectorHeading}>
              <span className={styles.inspectorType}>
                {selectedSection
                  ? "URL section"
                  : selectedNode?.type === "external_domain"
                    ? "External domain"
                    : selectedNode?.crawled
                      ? "Page"
                      : "Not crawled"}
              </span>
              <strong title={selectedNode ? nodeTitle(selectedNode) : selectedItem.label}>
                {selectedSection ? selectedSection.label : shortLabel(labelFor(selectedNode!), 46)}
              </strong>
              <button type="button" className={styles.inspectorClose} aria-label="Clear selected node" onClick={() => setSelectedId("")}>×</button>
            </div>
            {selectedSection ? (
              <>
                <dl className={styles.inspectorStats}>
                  <div><dt>Pages</dt><dd>{selectedSection.pages.length.toLocaleString()}</dd></div>
                  <div><dt>With issues</dt><dd>{selectedSection.issueCount.toLocaleString()}</dd></div>
                  <div><dt>Domains</dt><dd>{selectedSectionOutgoing.length.toLocaleString()}</dd></div>
                </dl>
                {selectedSectionOutgoing.length ? (
                  <div className={styles.inspectorList}>
                    <span>Linked external domains</span>
                    {selectedSectionOutgoing.slice(0, 6).map((edge) => {
                      const targetItem = byId.get(edge.target);
                      return targetItem ? (
                        <button type="button" key={edge.key} className={styles.inspectorSource} onClick={() => focusNodeOnMap(targetItem.id)}>
                          {shortLabel(labelFor(targetItem.node!), 30)} ({edge.count})
                        </button>
                      ) : null;
                    })}
                  </div>
                ) : null}
                <div className={styles.inspectorList}>
                  <span>Top pages in section</span>
                  {selectedSection.pages.slice(0, 6).map((page) => (
                    <button type="button" key={page.id} className={styles.inspectorSource} onClick={() => onOpenPage(page.url)}>
                      {shortLabel(labelFor(page), 38)}
                    </button>
                  ))}
                </div>
              </>
            ) : selectedNode ? (
              <>
                <dl className={styles.inspectorStats}>
                  {selectedNode.type === "page" ? (
                    <>
                      <div><dt>Status</dt><dd>{selectedNode.crawled ? selectedNode.status_code ?? "—" : "not crawled"}</dd></div>
                      <div><dt>Depth</dt><dd>{selectedNode.crawl_depth ?? "—"}</dd></div>
                      <div><dt>Inlinks</dt><dd>{selectedNode.inlink_count}</dd></div>
                      <div><dt>Internal out</dt><dd>{selectedNode.internal_link_count}</dd></div>
                      <div><dt>External out</dt><dd>{selectedNode.external_link_count}</dd></div>
                    </>
                  ) : (
                    <>
                      <div><dt>Linked URLs</dt><dd>{selectedNode.external_url_count ?? 0}</dd></div>
                      <div><dt>Source pages</dt><dd>{selectedNode.source_page_count ?? incomingEdges.length}</dd></div>
                      <div><dt>Nofollow</dt><dd>{incomingEdges.some((edge) => edge.rel.includes("nofollow")) ? "some" : "none"}</dd></div>
                    </>
                  )}
                </dl>
                {selectedNode.type === "page" && selectedNode.crawled ? (
                  <button type="button" className={styles.inspectorAction} onClick={() => onOpenPage(selectedNode.url)}>
                    Open page details <ExternalLink size={12} />
                  </button>
                ) : null}
                {selectedNode.type === "page" && incomingEdges.length ? (
                  <div className={styles.inspectorList}>
                    <span>Linked from ({incomingEdges.length})</span>
                    {incomingEdges.slice(0, 5).map((edge) => {
                      const src = fullNodeById.get(edge.source);
                      return src ? (
                        <button type="button" key={edge.source} className={styles.inspectorSource} onClick={() => focusNodeOnMap(src.id)}>
                          {shortLabel(labelFor(src), 38)}
                        </button>
                      ) : null;
                    })}
                  </div>
                ) : null}
                {selectedNode.type === "page" && data.scope === "internal" && outgoingEdges.length ? (
                  <div className={styles.inspectorList}>
                    <span>Links to ({outgoingEdges.length})</span>
                    {outgoingEdges.slice(0, 5).map((edge) => {
                      const tgt = fullNodeById.get(edge.target);
                      return tgt ? (
                        <button type="button" key={edge.target} className={styles.inspectorSource} onClick={() => focusNodeOnMap(tgt.id)}>
                          {shortLabel(labelFor(tgt), 38)}
                        </button>
                      ) : null;
                    })}
                  </div>
                ) : null}
                {selectedNode.type === "external_domain" ? (
                  <div className={styles.inspectorList}>
                    {selectedDomainSections.length ? (
                      <>
                        <span>Linked from sections</span>
                        {selectedDomainSections.slice(0, 5).map((edge) => {
                          const secItem = byId.get(edge.source);
                          return secItem ? (
                            <button type="button" key={edge.key} className={styles.inspectorSource} onClick={() => focusNodeOnMap(secItem.id)}>
                              {secItem.section?.label || secItem.label} ({edge.count})
                            </button>
                          ) : null;
                        })}
                      </>
                    ) : null}
                    <span>Source pages</span>
                    {incomingEdges.slice(0, 6).map((edge) => {
                      const sourceNode = fullNodeById.get(edge.source);
                      return sourceNode ? (
                        <button type="button" key={edge.source} className={styles.inspectorSource} onClick={() => onOpenPage(sourceNode.url)}>
                          {shortLabel(labelFor(sourceNode), 38)}
                        </button>
                      ) : null;
                    })}
                    {incomingEdges.some((edge) => edge.urls.length) ? (
                      <>
                        <span>Sample targets</span>
                        {incomingEdges.flatMap((edge) => edge.urls).slice(0, 6).map((url) => (
                          <a key={url} href={url} target="_blank" rel="noreferrer" className={styles.inspectorSource}>
                            {shortLabel(url, 46)}
                          </a>
                        ))}
                      </>
                    ) : null}
                  </div>
                ) : null}
                {selectedNode.type === "page" && outgoingEdges.some((edge) => edge.urls.length) ? (
                  <div className={styles.inspectorList}>
                    <span>External targets</span>
                    {outgoingEdges.flatMap((edge) => edge.urls).slice(0, 5).map((url) => (
                      <a key={url} href={url} target="_blank" rel="noreferrer" className={styles.inspectorSource}>
                        {shortLabel(url, 46)}
                      </a>
                    ))}
                  </div>
                ) : null}
              </>
            ) : null}
          </aside>
        ) : null}
      </div>
      {embedded ? null : <p className={styles.graphNote}>Drag to pan, scroll to zoom. Bubble size reflects connection count. Dotted edges are sitewide links, usually navigation or footer placement. Hover or select a bubble for its status and links.</p>}
    </div>
  );
}

function GraphEmpty({ text }: { text: string }) {
  return <div className={styles.graphEmpty}><span className={styles.emptyOrbit} aria-hidden="true" /><strong>No link graph yet</strong><span>{text}</span></div>;
}
