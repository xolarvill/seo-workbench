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

export function LinkGraphLegend({ scope }: { scope: "internal" | "external" }) {
  return (
    <div className={styles.legend} aria-label="Graph legend">
      <span className={styles.legendItem}><i data-tone="default" />Page</span>
      <span className={styles.legendItem}><i data-tone="danger" />4xx / 5xx</span>
      <span className={styles.legendItem}><i data-tone="warning" />Noindex</span>
      <span className={styles.legendItem}><i data-tone="muted" />Not crawled</span>
      {scope === "external" ? <span className={styles.legendItem}><i data-tone="domain" />External domain</span> : null}
      {scope === "internal" ? <span className={styles.legendItem}><b className={styles.legendDash} />Sitewide link</span> : null}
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

function buildTree(data: TechAuditGraphResponse): TreeModel | null {
  if (!data.nodes.length) return null;
  const byId = new Map(data.nodes.map((node) => [node.id, node]));
  const adjacency = new Map<string, Set<string>>();
  const incoming = new Map<string, Set<string>>();
  for (const edge of data.edges) {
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
  const edgeByPair = new Map(data.edges.map((edge) => [pairKey(edge.source, edge.target), edge]));
  return { rootId, children, parentCount, unreachable, byId, edgeByPair };
}

export function LinkTree({ data, onOpenPage }: { data: TechAuditGraphResponse; onOpenPage: (url: string) => void }) {
  const model = useMemo(() => buildTree(data), [data]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  useEffect(() => {
    setCollapsed(new Set());
  }, [data]);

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
    const childIds = model.children.get(id) || [];
    const isCollapsed = collapsed.has(id);
    const parents = model.parentCount.get(id) || 0;
    const parentEdge = parentId ? model.edgeByPair.get(pairKey(parentId, id)) : undefined;
    return (
      <li key={id}>
        <div className={styles.treeRow} data-tone={statusTone(node)} data-standalone={standalone || undefined}>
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

  return (
    <div className={styles.graphSurface}>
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
      <div className={styles.treeScroller}>
        <ul className={styles.treeRoot} aria-label="Internal link tree">{row(model.rootId)}</ul>
        {model.unreachable.length ? (
          <details className={styles.unreachable}>
            <summary>{model.unreachable.length} page{model.unreachable.length === 1 ? "" : "s"} not reachable from home</summary>
            <ul className={styles.treeRoot}>{model.unreachable.map((id) => row(id, true))}</ul>
          </details>
        ) : null}
      </div>
      <p className={styles.graphNote}>A page with multiple linking parents appears under its shortest path. “Sitewide” marks links to a target reached from most crawled pages, which usually means navigation or footer placement rather than a contextual link. Unreachable pages have no crawled path from the home page.</p>
    </div>
  );
}

const MAP_WIDTH = 960;
const MAP_HEIGHT = 540;
const MAP_PADDING = 44;
const MAP_ITERATIONS = 220;

type Position = { x: number; y: number };

function layoutMap(data: TechAuditGraphResponse) {
  const count = data.nodes.length;
  if (!count) return [];
  const degree = new Map<string, number>();
  const indexById = new Map<string, number>();
  data.nodes.forEach((node, index) => indexById.set(node.id, index));
  for (const edge of data.edges) {
    if (!indexById.has(edge.source) || !indexById.has(edge.target)) continue;
    degree.set(edge.source, (degree.get(edge.source) || 0) + 1);
    degree.set(edge.target, (degree.get(edge.target) || 0) + 1);
  }
  const centerX = MAP_WIDTH / 2;
  const centerY = MAP_HEIGHT / 2;
  const positions: Position[] = data.nodes.map((node, index) => {
    if (node.id === data.root) return { x: centerX, y: centerY };
    const angle = index * 2.399963229728653;
    const radius = Math.min(centerX, centerY) * 0.78 * Math.sqrt((index + 1) / count);
    return { x: centerX + Math.cos(angle) * radius, y: centerY + Math.sin(angle) * radius };
  });
  const area = MAP_WIDTH * MAP_HEIGHT;
  const k = Math.sqrt(area / count) * 0.72;
  const edges = data.edges.filter((edge) => indexById.has(edge.source) && indexById.has(edge.target) && edge.source !== edge.target);
  for (let iteration = 0; iteration < MAP_ITERATIONS; iteration += 1) {
    const temperature = (MAP_WIDTH / 9) * (1 - iteration / MAP_ITERATIONS);
    const displacement: Position[] = positions.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < count; i += 1) {
      for (let j = i + 1; j < count; j += 1) {
        let dx = positions[i].x - positions[j].x;
        let dy = positions[i].y - positions[j].y;
        let distance = Math.hypot(dx, dy);
        if (distance < 0.01) {
          dx = (i % 7) - 3 || 0.5;
          dy = (j % 7) - 3 || 0.5;
          distance = Math.hypot(dx, dy);
        }
        const force = (k * k) / distance;
        const fx = (dx / distance) * force;
        const fy = (dy / distance) * force;
        displacement[i].x += fx;
        displacement[i].y += fy;
        displacement[j].x -= fx;
        displacement[j].y -= fy;
      }
    }
    for (const edge of edges) {
      const a = indexById.get(edge.source)!;
      const b = indexById.get(edge.target)!;
      const dx = positions[a].x - positions[b].x;
      const dy = positions[a].y - positions[b].y;
      const distance = Math.hypot(dx, dy) || 0.01;
      const force = (distance * distance) / k;
      const fx = (dx / distance) * force;
      const fy = (dy / distance) * force;
      displacement[a].x -= fx;
      displacement[a].y -= fy;
      displacement[b].x += fx;
      displacement[b].y += fy;
    }
    for (let i = 0; i < count; i += 1) {
      displacement[i].x += (centerX - positions[i].x) * 0.03;
      displacement[i].y += (centerY - positions[i].y) * 0.03;
      const magnitude = Math.hypot(displacement[i].x, displacement[i].y) || 1;
      const step = Math.min(magnitude, temperature);
      positions[i].x += (displacement[i].x / magnitude) * step;
      positions[i].y += (displacement[i].y / magnitude) * step;
    }
  }
  const rootNode = data.nodes.find((node) => node.id === data.root);
  return data.nodes.map((node, index) => {
    const position = positions[index];
    const nodeDegree = degree.get(node.id) || 0;
    const radius = Math.max(6, Math.min(26, 7 + Math.sqrt(nodeDegree) * 3.4 + (node.id === data.root ? 2 : 0) + (node.type === "external_domain" ? 1.5 : 0)));
    return {
      node,
      x: Math.min(MAP_WIDTH - MAP_PADDING - radius, Math.max(MAP_PADDING + radius, position.x)),
      y: Math.min(MAP_HEIGHT - MAP_PADDING - radius, Math.max(MAP_PADDING + radius, position.y)),
      r: radius,
      degree: nodeDegree,
      root: node.id === data.root || rootNode?.id === node.id,
    };
  });
}

export function LinkBubbleMap({ data, onOpenPage }: { data: TechAuditGraphResponse; onOpenPage: (url: string) => void }) {
  const layout = useMemo(() => layoutMap(data), [data]);
  const [selectedId, setSelectedId] = useState("");
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const arrowId = useId().replaceAll(":", "");

  useEffect(() => {
    const element = svgRef.current;
    if (!element) return;
    const handler = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const mx = ((event.clientX - rect.left) / rect.width) * MAP_WIDTH;
      const my = ((event.clientY - rect.top) / rect.height) * MAP_HEIGHT;
      const factor = Math.exp(-event.deltaY * 0.0015);
      setView((current) => {
        const k = Math.min(2.8, Math.max(0.42, current.k * factor));
        const ratio = k / current.k;
        return { k, x: mx - (mx - current.x) * ratio, y: my - (my - current.y) * ratio };
      });
    };
    element.addEventListener("wheel", handler, { passive: false });
    return () => element.removeEventListener("wheel", handler);
  }, []);

  useEffect(() => {
    setSelectedId("");
    setView({ x: 0, y: 0, k: 1 });
  }, [data]);

  if (!layout.length) {
    return <GraphEmpty text={data.scope === "external" ? "No external links were collected. Run a technical audit first." : "No internal link edges were collected. Run a technical audit first."} />;
  }

  const byId = new Map(layout.map((item) => [item.node.id, item]));
  const selected = selectedId ? byId.get(selectedId)?.node : undefined;
  const incoming = selected ? data.edges.filter((edge) => edge.target === selected.id) : [];
  const outgoing = selected ? data.edges.filter((edge) => edge.source === selected.id) : [];

  const pointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    drag.current = { px: event.clientX, py: event.clientY, x: view.x, y: view.y };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const pointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const scaleX = MAP_WIDTH / rect.width;
    const scaleY = MAP_HEIGHT / rect.height;
    setView((current) => ({ ...current, x: drag.current!.x + (event.clientX - drag.current!.px) * scaleX, y: drag.current!.y + (event.clientY - drag.current!.py) * scaleY }));
  };
  const pointerUp = () => {
    drag.current = null;
  };
  const zoom = (factor: number) => setView((current) => {
    const k = Math.min(2.8, Math.max(0.42, current.k * factor));
    const ratio = k / current.k;
    const cx = MAP_WIDTH / 2;
    const cy = MAP_HEIGHT / 2;
    return { k, x: cx - (cx - current.x) * ratio, y: cy - (cy - current.y) * ratio };
  });

  return (
    <div className={styles.graphSurface}>
      <div className={styles.graphHeader}>
        <div className={styles.graphSummary}>
          <strong>{data.summary.pages.toLocaleString()}</strong> pages
          <span aria-hidden="true">·</span>
          <strong>{data.summary.edges.toLocaleString()}</strong> {data.scope === "external" ? "outbound links" : "internal links"}
          {data.scope === "external" ? <><span aria-hidden="true">·</span><strong>{data.summary.external_domains.toLocaleString()}</strong> domains</> : null}
          {data.truncated ? <><span aria-hidden="true">·</span><span className={styles.warn}>truncated</span></> : null}
        </div>
        <div className={styles.graphActions}>
          <button type="button" className={styles.iconGraphButton} aria-label="Zoom out" onClick={() => zoom(0.82)}><Minus size={14} /></button>
          <span className={styles.zoomValue}>{Math.round(view.k * 100)}%</span>
          <button type="button" className={styles.iconGraphButton} aria-label="Zoom in" onClick={() => zoom(1.22)}><Plus size={14} /></button>
          <button type="button" className={styles.graphButton} onClick={() => setView({ x: 0, y: 0, k: 1 })}><LocateFixed size={13} />Reset view</button>
        </div>
      </div>
      <LinkGraphLegend scope={data.scope} />
      <div className={styles.mapFrame}>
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
            <marker id={`arrow-${arrowId}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M 0 0 L 8 4 L 0 8 z" className={styles.arrowHead} />
            </marker>
          </defs>
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            {data.edges.map((edge) => {
              const source = byId.get(edge.source);
              const target = byId.get(edge.target);
              if (!source || !target) return null;
              return <line
                key={`${edge.source}->${edge.target}`}
                x1={source.x}
                y1={source.y}
                x2={target.x}
                y2={target.y}
                className={styles.mapEdge}
                data-relation={edge.rel.includes("nofollow") ? "nofollow" : undefined}
                data-sitewide={edge.sitewide || undefined}
                strokeWidth={Math.min(2, 0.7 + Math.log2(edge.count + 1) * 0.35)}
                markerEnd={data.scope === "internal" ? `url(#arrow-${arrowId})` : undefined}
                vectorEffect="non-scaling-stroke"
              />;
            })}
            {layout.map((item) => {
              const isSelected = item.node.id === selectedId;
              const showLabel = layout.length <= 90 || item.degree >= 4 || item.root || isSelected;
              return <g
                key={item.node.id}
                className={styles.mapNode}
                data-tone={statusTone(item.node)}
                data-type={item.node.type}
                data-selected={isSelected || undefined}
                data-root={item.root || undefined}
                transform={`translate(${item.x} ${item.y})`}
                tabIndex={0}
                role="button"
                aria-label={`${labelFor(item.node)}${item.node.crawled ? `, HTTP ${item.node.status_code ?? "unknown"}` : ", not crawled"}`}
                onClick={() => setSelectedId(item.node.id)}
                onPointerDown={(event) => event.stopPropagation()}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedId(item.node.id);
                  }
                }}
              >
                <title>{nodeTitle(item.node)}</title>
                {item.root ? <circle r={item.r + 4} className={styles.rootRing} /> : null}
                <circle r={item.r} className={styles.nodeBubble} />
                {showLabel ? <text y={item.r + 13} textAnchor="middle" className={styles.nodeLabel}>{shortLabel(labelFor(item.node), 26)}</text> : null}
              </g>;
            })}
          </g>
        </svg>
        {selected ? (
          <aside className={styles.mapInspector} aria-label="Selected link node">
            <div className={styles.inspectorHeading}>
              <span className={styles.inspectorType}>{selected.type === "external_domain" ? "External domain" : selected.crawled ? "Page" : "Not crawled"}</span>
              <strong title={nodeTitle(selected)}>{shortLabel(labelFor(selected), 46)}</strong>
              <button type="button" className={styles.inspectorClose} aria-label="Clear selected node" onClick={() => setSelectedId("")}>×</button>
            </div>
            <dl className={styles.inspectorStats}>
              {selected.type === "page" ? <>
                <div><dt>Status</dt><dd>{selected.crawled ? selected.status_code ?? "—" : "not crawled"}</dd></div>
                <div><dt>Depth</dt><dd>{selected.crawl_depth ?? "—"}</dd></div>
                <div><dt>Inlinks</dt><dd>{selected.inlink_count}</dd></div>
                <div><dt>Internal out</dt><dd>{selected.internal_link_count}</dd></div>
                <div><dt>External out</dt><dd>{selected.external_link_count}</dd></div>
              </> : <>
                <div><dt>Linked URLs</dt><dd>{selected.external_url_count ?? 0}</dd></div>
                <div><dt>Source pages</dt><dd>{selected.source_page_count ?? incoming.length}</dd></div>
                <div><dt>Nofollow</dt><dd>{incoming.some((edge) => edge.rel.includes("nofollow")) ? "some" : "none"}</dd></div>
              </>}
            </dl>
            {selected.type === "page" && selected.crawled ? <button type="button" className={styles.inspectorAction} onClick={() => onOpenPage(selected.url)}>Open page details <ExternalLink size={12} /></button> : null}
            {selected.type === "external_domain" ? <div className={styles.inspectorList}>
              <span>Source pages</span>
              {incoming.slice(0, 6).map((edge) => {
                const sourceNode = byId.get(edge.source)?.node;
                return sourceNode ? <button type="button" key={edge.source} className={styles.inspectorSource} onClick={() => onOpenPage(sourceNode.url)}>{shortLabel(labelFor(sourceNode), 38)}</button> : null;
              })}
              {outgoing.length ? <><span>Sample targets</span>{outgoing.flatMap((edge) => edge.urls).slice(0, 6).map((url) => <a key={url} href={url} target="_blank" rel="noreferrer" className={styles.inspectorSource}>{shortLabel(url, 46)}</a>)}</> : null}
            </div> : null}
            {selected.type === "page" && outgoing.some((edge) => edge.urls.length) ? <div className={styles.inspectorList}>
              <span>External targets</span>
              {outgoing.flatMap((edge) => edge.urls).slice(0, 5).map((url) => <a key={url} href={url} target="_blank" rel="noreferrer" className={styles.inspectorSource}>{shortLabel(url, 46)}</a>)}
            </div> : null}
          </aside>
        ) : null}
      </div>
      <p className={styles.graphNote}>Drag to pan, scroll to zoom. Bubble size reflects connection count. Dotted edges are sitewide links, usually navigation or footer placement. Select a bubble for its status and links.</p>
    </div>
  );
}

function GraphEmpty({ text }: { text: string }) {
  return <div className={styles.graphEmpty}><span className={styles.emptyOrbit} aria-hidden="true" /><strong>No link graph yet</strong><span>{text}</span></div>;
}
