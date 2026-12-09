#!/usr/bin/env python3
"""Render a self-contained offline 6-column SEO & AEO teardown Sankey dashboard.

Zero third-party dependencies (pure Python 3.11 standard library + inline SVG/JS).
Computes every layer sum, share, and flow conservation in Python from observed rows.
"""

from __future__ import annotations

import argparse
from collections import defaultdict
import html
import json
import math
from pathlib import Path
import sys
from typing import Any
from urllib.parse import urlparse

GROUP_PALETTE = [
    "#2563eb",  # blue
    "#0f766e",  # teal
    "#d97706",  # amber
    "#7c3aed",  # violet
    "#db2777",  # pink
    "#059669",  # emerald
    "#dc2626",  # red
]
NEUTRAL_OTHER_COLOR = "#64748b"
NEUTRAL_NODE_FILL = "#475569"
ACCENT_COLOR = "#2563eb"


def sanitize_url(raw: Any) -> str | None:
    """Allow only http/https URLs with a valid host; reject javascript:/data: etc."""
    if not isinstance(raw, str):
        return None
    candidate = raw.strip()
    if not candidate:
        return None
    parsed = urlparse(candidate)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
        return None
    return candidate


def safe_json_for_html(obj: Any) -> str:
    """Serialize JSON safely for embedding inside an HTML <script> tag."""
    raw = json.dumps(obj, ensure_ascii=False)
    return raw.replace("</", "<\\/").replace("<!--", "<\\!--")


def _esc(value: Any) -> str:
    return html.escape("" if value is None else str(value), quote=True)


def _fmt_num(value: float | int) -> str:
    if isinstance(value, int) or float(value).is_integer():
        return f"{int(round(value)):,}"
    return f"{value:,.1f}"


def _fmt_pct(part: float, whole: float) -> str:
    if whole <= 0:
        return "0.0%"
    return f"{(part / whole) * 100:.1f}%"


def _short_url_label(url: str, max_len: int = 38) -> str:
    parsed = urlparse(url)
    path = parsed.path or "/"
    if parsed.query:
        path = f"{path}?{parsed.query}"
    if len(path) <= max_len:
        return path
    return path[: max_len - 1] + "…"


def _safe_url_key(raw: Any) -> tuple[str | None, str]:
    clean = sanitize_url(raw)
    if clean:
        return clean, clean
    if isinstance(raw, str) and raw.strip():
        return None, "(invalid url)"
    return None, "(unlinked)"


def _short_text(text: str, max_len: int = 28) -> str:
    if len(text) <= max_len:
        return text
    return text[: max_len - 1] + "…"


def build_sankey_model(seo: dict[str, Any]) -> dict[str, Any]:
    """Build an additive 6-column Sankey model from sampled keyword rows.

    Columns:
      0: Google visits (total)
      1: Search split (Brand / Non-brand)
      2: Keyword groups (top 7 + Other)
      3: Top keywords (top 3 per group + per-group '+N more' residual)
      4: Site sections (top 7 + Other sections, ordered by incoming flow)
      5: Top pages (top 10 + Other pages, ordered by section then visits)
    """
    raw_rows = seo.get("keywords") or []
    rows: list[dict[str, Any]] = []
    for item in raw_rows:
        try:
            visits = float(item.get("visits", 0) or 0)
        except (TypeError, ValueError):
            visits = 0.0
        if visits <= 0:
            continue
        keyword = str(item.get("keyword") or "(unspecified)").strip() or "(unspecified)"
        brand = bool(item.get("brand", False))
        split = "Brand" if brand else "Non-brand"
        group = str(item.get("group") or ("Brand" if brand else "Other")).strip() or "Other"
        section = str(item.get("section") or "/").strip() or "/"
        clean_url, safe_url_label = _safe_url_key(item.get("url"))
        rows.append(
            {
                "keyword": keyword,
                "visits": visits,
                "split": split,
                "group": group,
                "section": section,
                "url": clean_url,
                "url_key": safe_url_label,
                "rank": item.get("rank"),
                "search_volume": item.get("search_volume"),
            }
        )

    total_visits = sum(r["visits"] for r in rows)
    if total_visits <= 0:
        return {
            "total_visits": 0.0,
            "columns": [[] for _ in range(6)],
            "links": [],
            "group_colors": {},
            "row_count": 0,
        }

    # --- Column 2: Group rollup (top 7 + Other) ---
    group_totals: dict[str, float] = defaultdict(float)
    for r in rows:
        group_totals[r["group"]] += r["visits"]
    ordered_groups = sorted(group_totals.items(), key=lambda kv: (-kv[1], kv[0]))
    non_other = [g for g, _ in ordered_groups if g.lower() != "other"]
    kept_groups = set(non_other[:7])
    if len(ordered_groups) > 7 and len(kept_groups) < len(ordered_groups):
        pass  # remaining groups collapse into "Other"

    group_colors: dict[str, str] = {}
    palette_idx = 0
    final_group_order = [g for g, _ in ordered_groups if g in kept_groups]
    for g in final_group_order:
        group_colors[g] = GROUP_PALETTE[palette_idx % len(GROUP_PALETTE)]
        palette_idx += 1

    has_other_group = any(g not in kept_groups for g, _ in ordered_groups)
    if has_other_group:
        final_group_order.append("Other")
        group_colors["Other"] = NEUTRAL_OTHER_COLOR

    for r in rows:
        r["eff_group"] = r["group"] if r["group"] in kept_groups else "Other"

    # --- Column 3: Top 3 keywords per group + per-group "+N more" ---
    kw_by_group: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for r in rows:
        kw_by_group[r["eff_group"]][r["keyword"]] += r["visits"]

    top_kw_set: dict[str, set[str]] = {}
    more_counts: dict[str, int] = {}
    for g in final_group_order:
        ranked_kws = sorted(kw_by_group[g].items(), key=lambda kv: (-kv[1], kv[0]))
        chosen = {kw for kw, _ in ranked_kws[:3]}
        top_kw_set[g] = chosen
        more_counts[g] = max(0, len(ranked_kws) - len(chosen))

    for r in rows:
        g = r["eff_group"]
        if r["keyword"] in top_kw_set[g]:
            r["eff_kw_id"] = f"c3:kw:{g}:{r['keyword']}"
            r["eff_kw_label"] = r["keyword"]
            r["eff_kw_kind"] = "keyword"
        else:
            r["eff_kw_id"] = f"c3:more:{g}"
            r["eff_kw_label"] = f"+{more_counts[g]} more"
            r["eff_kw_kind"] = "more"

    # Determine Col 3 vertical order so Col 4 weighted centers align cleanly.
    col3_order: list[str] = []
    for g in final_group_order:
        ranked_kws = sorted(kw_by_group[g].items(), key=lambda kv: (-kv[1], kv[0]))
        for kw, _ in ranked_kws[:3]:
            col3_order.append(f"c3:kw:{g}:{kw}")
        if more_counts[g] > 0:
            col3_order.append(f"c3:more:{g}")
    col3_pos = {nid: idx for idx, nid in enumerate(col3_order)}

    # --- Column 4: Site sections (top 7 + Other sections, weighted order) ---
    sec_totals: dict[str, float] = defaultdict(float)
    for r in rows:
        sec_totals[r["section"]] += r["visits"]
    ordered_secs = sorted(sec_totals.items(), key=lambda kv: (-kv[1], kv[0]))
    kept_secs = {s for s, _ in ordered_secs if s != "Other sections"}
    if len(kept_secs) > 7:
        kept_secs = {s for s, _ in ordered_secs[:7]}
    for r in rows:
        r["eff_section"] = r["section"] if r["section"] in kept_secs else "Other sections"

    sec_weight_num: dict[str, float] = defaultdict(float)
    sec_weight_den: dict[str, float] = defaultdict(float)
    for r in rows:
        sec = r["eff_section"]
        sec_weight_num[sec] += col3_pos[r["eff_kw_id"]] * r["visits"]
        sec_weight_den[sec] += r["visits"]

    def _sec_sort_key(sec: str) -> tuple[int, float, float]:
        is_other = 1 if sec == "Other sections" else 0
        w = sec_weight_num[sec] / sec_weight_den[sec] if sec_weight_den[sec] else 0.0
        return (is_other, w, -sec_weight_den[sec])

    final_sec_order = sorted(sec_weight_den.keys(), key=_sec_sort_key)
    sec_pos = {sec: idx for idx, sec in enumerate(final_sec_order)}

    # --- Column 5: Top pages (top 10 + Other pages, ordered by section then visits) ---
    page_totals: dict[str, float] = defaultdict(float)
    page_primary_sec: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    page_url_map: dict[str, str | None] = {}
    for r in rows:
        ukey = r["url_key"]
        page_totals[ukey] += r["visits"]
        page_primary_sec[ukey][r["eff_section"]] += r["visits"]
        page_url_map[ukey] = r["url"]

    ordered_pages = sorted(page_totals.items(), key=lambda kv: (-kv[1], kv[0]))
    kept_pages = {p for p, _ in ordered_pages[:10]}
    for r in rows:
        r["eff_page"] = r["url_key"] if r["url_key"] in kept_pages else "Other pages"

    eff_page_totals: dict[str, float] = defaultdict(float)
    for r in rows:
        eff_page_totals[r["eff_page"]] += r["visits"]

    def _page_sort_key(page: str) -> tuple[int, int, float]:
        if page == "Other pages":
            return (1, len(final_sec_order), 0.0)
        top_sec = max(page_primary_sec[page].items(), key=lambda kv: kv[1])[0]
        return (0, sec_pos[top_sec], -eff_page_totals[page])

    final_page_order = sorted(eff_page_totals.keys(), key=_page_sort_key)

    # --- Assemble column nodes ---
    columns: list[list[dict[str, Any]]] = [[] for _ in range(6)]
    columns[0].append(
        {
            "id": "c0:total",
            "col": 0,
            "label": "Google visits",
            "visits": total_visits,
            "color": ACCENT_COLOR,
            "kind": "total",
            "group": None,
            "url": None,
        }
    )

    split_totals: dict[str, float] = defaultdict(float)
    for r in rows:
        split_totals[r["split"]] += r["visits"]
    for sp in ("Brand", "Non-brand"):
        if split_totals.get(sp, 0.0) > 0:
            columns[1].append(
                {
                    "id": f"c1:{sp}",
                    "col": 1,
                    "label": sp,
                    "visits": split_totals[sp],
                    "color": "#0f172a" if sp == "Brand" else ACCENT_COLOR,
                    "kind": "split",
                    "group": None,
                    "url": None,
                }
            )

    eff_group_totals: dict[str, float] = defaultdict(float)
    for r in rows:
        eff_group_totals[r["eff_group"]] += r["visits"]
    for g in final_group_order:
        columns[2].append(
            {
                "id": f"c2:{g}",
                "col": 2,
                "label": g,
                "visits": eff_group_totals[g],
                "color": group_colors[g],
                "kind": "group",
                "group": g,
                "url": None,
            }
        )

    col3_meta: dict[str, dict[str, Any]] = {}
    col3_totals: dict[str, float] = defaultdict(float)
    for r in rows:
        nid = r["eff_kw_id"]
        col3_totals[nid] += r["visits"]
        if nid not in col3_meta:
            col3_meta[nid] = {
                "label": r["eff_kw_label"],
                "kind": r["eff_kw_kind"],
                "group": r["eff_group"],
                "color": group_colors[r["eff_group"]]
                if r["eff_kw_kind"] == "keyword"
                else NEUTRAL_OTHER_COLOR,
            }
    for nid in col3_order:
        meta = col3_meta[nid]
        columns[3].append(
            {
                "id": nid,
                "col": 3,
                "label": meta["label"],
                "visits": col3_totals[nid],
                "color": meta["color"],
                "kind": meta["kind"],
                "group": meta["group"],
                "url": None,
            }
        )

    for sec in final_sec_order:
        columns[4].append(
            {
                "id": f"c4:{sec}",
                "col": 4,
                "label": sec,
                "visits": sec_weight_den[sec],
                "color": NEUTRAL_NODE_FILL if sec != "Other sections" else NEUTRAL_OTHER_COLOR,
                "kind": "section",
                "group": None,
                "url": None,
            }
        )

    for page in final_page_order:
        is_other = page == "Other pages"
        u = None if is_other else page_url_map.get(page)
        label = page if is_other else (_short_url_label(u) if u else _short_text(page, 38))
        columns[5].append(
            {
                "id": f"c5:{page}",
                "col": 5,
                "label": label,
                "full_label": page,
                "visits": eff_page_totals[page],
                "color": NEUTRAL_NODE_FILL if not is_other else NEUTRAL_OTHER_COLOR,
                "kind": "page",
                "group": None,
                "url": u,
            }
        )

    # --- Assemble additive links between adjacent columns ---
    edge_acc: dict[tuple[str, str, str], float] = defaultdict(float)
    for r in rows:
        g = r["eff_group"]
        v = r["visits"]
        c0 = "c0:total"
        c1 = f"c1:{r['split']}"
        c2 = f"c2:{g}"
        c3 = r["eff_kw_id"]
        c4 = f"c4:{r['eff_section']}"
        c5 = f"c5:{r['eff_page']}"
        edge_acc[(c0, c1, g)] += v
        edge_acc[(c1, c2, g)] += v
        edge_acc[(c2, c3, g)] += v
        edge_acc[(c3, c4, g)] += v
        edge_acc[(c4, c5, g)] += v

    links = [
        {
            "source": src,
            "target": dst,
            "group": g,
            "color": group_colors[g],
            "visits": val,
        }
        for (src, dst, g), val in edge_acc.items()
        if val > 0
    ]

    # Verify exact conservation across every column and layer.
    for col_idx, col_nodes in enumerate(columns):
        col_sum = sum(n["visits"] for n in col_nodes)
        if not math.isclose(col_sum, total_visits, rel_tol=1e-9, abs_tol=1e-6):
            raise ValueError(f"Column {col_idx} sum {col_sum} != total {total_visits}")

    return {
        "total_visits": total_visits,
        "columns": columns,
        "links": links,
        "group_colors": group_colors,
        "row_count": len(rows),
    }


def layout_sankey(model: dict[str, Any], width: int = 1160) -> dict[str, Any]:
    """Compute exact node rectangles and cubic Bezier paths for the 6 columns."""
    total = model["total_visits"]
    columns = model["columns"]
    if total <= 0 or not any(columns):
        return {"width": width, "height": 220, "nodes": [], "links": [], "headers": []}

    top_pad = 44
    bottom_pad = 24
    node_w = 14
    col_x = [20, 175, 345, 535, 765, 955]
    node_gap = 12
    min_node_h = 8

    max_col_nodes = max(len(c) for c in columns)
    body_h = max(480, max_col_nodes * (min_node_h + node_gap) + 220)
    height = top_pad + body_h + bottom_pad

    node_map: dict[str, dict[str, Any]] = {}
    for col_idx, col_nodes in enumerate(columns):
        n = len(col_nodes)
        avail_h = max(120.0, body_h - max(0, n - 1) * node_gap)
        raw_heights = [max(min_node_h, (node["visits"] / total) * avail_h) for node in col_nodes]
        sum_h = sum(raw_heights)
        scale = avail_h / sum_h if sum_h > avail_h else 1.0
        scaled_heights = [h * scale for h in raw_heights]

        y = float(top_pad)
        for node, h in zip(col_nodes, scaled_heights):
            laid = dict(node)
            laid["x"] = col_x[col_idx]
            laid["y"] = y
            laid["w"] = node_w
            laid["h"] = max(4.0, h)
            node_map[node["id"]] = laid
            y += laid["h"] + node_gap

    # Sort outgoing and incoming ribbons by opposite y to keep bands clean.
    out_links: dict[str, list[dict[str, Any]]] = defaultdict(list)
    in_links: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for idx, link in enumerate(model["links"]):
        item = dict(link)
        item["id"] = f"l{idx}"
        out_links[item["source"]].append(item)
        in_links[item["target"]].append(item)

    for src, items in out_links.items():
        items.sort(key=lambda l: (node_map[l["target"]]["y"], -l["visits"]))
        n = node_map[src]
        cur_y = n["y"]
        total_out = sum(l["visits"] for l in items) or 1.0
        for l in items:
            lh = n["h"] * (l["visits"] / total_out)
            l["sy0"] = cur_y
            l["sy1"] = cur_y + lh
            cur_y += lh

    for dst, items in in_links.items():
        items.sort(key=lambda l: (node_map[l["source"]]["y"], -l["visits"]))
        n = node_map[dst]
        cur_y = n["y"]
        total_in = sum(l["visits"] for l in items) or 1.0
        for l in items:
            lh = n["h"] * (l["visits"] / total_in)
            l["ty0"] = cur_y
            l["ty1"] = cur_y + lh
            cur_y += lh

    rendered_links: list[dict[str, Any]] = []
    for items in out_links.values():
        for l in items:
            sn = node_map[l["source"]]
            tn = node_map[l["target"]]
            x0 = sn["x"] + sn["w"]
            x1 = tn["x"]
            cx = (x0 + x1) / 2.0
            d = (
                f"M {x0:.1f},{l['sy0']:.1f} "
                f"C {cx:.1f},{l['sy0']:.1f} {cx:.1f},{l['ty0']:.1f} {x1:.1f},{l['ty0']:.1f} "
                f"L {x1:.1f},{l['ty1']:.1f} "
                f"C {cx:.1f},{l['ty1']:.1f} {cx:.1f},{l['sy1']:.1f} {x0:.1f},{l['sy1']:.1f} Z"
            )
            l["d"] = d
            rendered_links.append(l)

    headers = [
        {"x": col_x[0], "text": "TOTAL VISITS"},
        {"x": col_x[1], "text": "SEARCH SPLIT"},
        {"x": col_x[2], "text": "KEYWORD GROUPS"},
        {"x": col_x[3], "text": "TOP KEYWORDS"},
        {"x": col_x[4], "text": "SITE SECTIONS"},
        {"x": col_x[5], "text": "TOP PAGES"},
    ]
    return {
        "width": width,
        "height": height,
        "nodes": list(node_map.values()),
        "links": rendered_links,
        "headers": headers,
    }


def render_sankey_svg(layout: dict[str, Any], total_visits: float) -> str:
    """Render the 6-column Sankey layout as an interactive inline SVG."""
    if total_visits <= 0 or not layout["nodes"]:
        return (
            '<div class="empty-note">Keyword-to-page visit rows were not observed; '
            "Sankey flow diagram omitted.</div>"
        )
    w = layout["width"]
    h = layout["height"]
    parts = [
        f'<svg id="sankey-svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
        'role="img" aria-label="6-column SEO traffic flow Sankey diagram">'
    ]
    for hdr in layout["headers"]:
        parts.append(
            f'<text x="{hdr["x"]}" y="22" class="sk-col-hdr">{_esc(hdr["text"])}</text>'
        )

    parts.append('<g class="sk-links">')
    for l in layout["links"]:
        share = _fmt_pct(l["visits"], total_visits)
        tip = f"{l['source'].split(':', 1)[-1]} → {l['target'].split(':', 1)[-1]}: {_fmt_num(l['visits'])} est. visits ({share})"
        parts.append(
            f'<path class="sk-link" data-link-id="{_esc(l["id"])}" '
            f'data-src="{_esc(l["source"])}" data-dst="{_esc(l["target"])}" '
            f'data-tip="{_esc(tip)}" d="{l["d"]}" fill="{_esc(l["color"])}" fill-opacity="0.28"/>'
        )
    parts.append("</g>")

    parts.append('<g class="sk-nodes">')
    for n in layout["nodes"]:
        share = _fmt_pct(n["visits"], total_visits)
        full_name = n.get("full_label") or n["label"]
        tip = f"{full_name}: {_fmt_num(n['visits'])} est. visits ({share})"
        x, y, nw, nh = n["x"], n["y"], n["w"], n["h"]
        mid_y = y + nh / 2.0
        parts.append(
            f'<g class="sk-node" data-node-id="{_esc(n["id"])}" data-tip="{_esc(tip)}">'
        )
        parts.append(
            f'<rect x="{x:.1f}" y="{y:.1f}" width="{nw}" height="{nh:.1f}" rx="3" '
            f'fill="{_esc(n["color"])}"/>'
        )
        lx = x + nw + 7
        val_str = _fmt_num(n["visits"])
        if n["kind"] == "keyword":
            label_txt = _short_text(n["label"], 22)
            pill_w = max(72, min(176, len(label_txt) * 6.5 + 48))
            pill_h = max(18, min(24, nh + 6))
            py = mid_y - pill_h / 2.0
            parts.append(
                f'<rect x="{lx:.1f}" y="{py:.1f}" width="{pill_w:.1f}" height="{pill_h:.1f}" '
                f'rx="9" fill="#ffffff" stroke="{_esc(n["color"])}" stroke-width="1.2"/>'
            )
            parts.append(
                f'<text x="{lx + 8:.1f}" y="{mid_y + 3.5:.1f}" class="sk-pill-txt">'
                f'{_esc(label_txt)} <tspan class="sk-val">{_esc(val_str)}</tspan></text>'
            )
        elif n["kind"] == "page" and n.get("url"):
            parts.append(
                f'<a href="{_esc(n["url"])}" target="_blank" rel="noopener noreferrer">'
                f'<text x="{lx:.1f}" y="{mid_y + 3.5:.1f}" class="sk-lbl sk-link-lbl">'
                f'{_esc(_short_text(n["label"], 26))} <tspan class="sk-val">{_esc(val_str)}</tspan></text></a>'
            )
        else:
            parts.append(
                f'<text x="{lx:.1f}" y="{mid_y + 3.5:.1f}" class="sk-lbl">'
                f'{_esc(_short_text(n["label"], 22))} <tspan class="sk-val">{_esc(val_str)}</tspan></text>'
            )
        parts.append("</g>")
    parts.append("</g></svg>")
    return "".join(parts)


def build_drilldown_data(seo: dict[str, Any]) -> dict[str, Any]:
    """Build additive Group -> Keywords -> Page and Group -> Pages -> Keywords JSON."""
    pages_meta = seo.get("pages") or {}
    groups: dict[str, dict[str, Any]] = {}
    for item in seo.get("keywords") or []:
        try:
            visits = float(item.get("visits", 0) or 0)
        except (TypeError, ValueError):
            visits = 0.0
        if visits <= 0:
            continue
        gname = str(item.get("group") or ("Brand" if item.get("brand") else "Other")).strip() or "Other"
        kw = str(item.get("keyword") or "(unspecified)").strip() or "(unspecified)"
        clean_url, url_label = _safe_url_key(item.get("url"))
        grp = groups.setdefault(gname, {"name": gname, "visits": 0.0, "keywords": {}, "pages": {}})
        grp["visits"] += visits

        kw_entry = grp["keywords"].setdefault(
            kw,
            {
                "keyword": kw,
                "visits": 0.0,
                "rank": item.get("rank"),
                "search_volume": item.get("search_volume"),
                "url": clean_url,
                "url_label": url_label,
            },
        )
        kw_entry["visits"] += visits

        pg_entry = grp["pages"].setdefault(
            url_label,
            {
                "url": clean_url,
                "url_label": url_label,
                "visits": 0.0,
                "keywords": [],
                "traits": pages_meta.get(url_label) or pages_meta.get(clean_url or "") or {},
            },
        )
        pg_entry["visits"] += visits
        pg_entry["keywords"].append(
            {
                "keyword": kw,
                "visits": visits,
                "rank": item.get("rank"),
                "search_volume": item.get("search_volume"),
            }
        )

    out_groups: list[dict[str, Any]] = []
    for grp in sorted(groups.values(), key=lambda x: -x["visits"]):
        kws = sorted(grp["keywords"].values(), key=lambda k: -k["visits"])
        pgs = sorted(grp["pages"].values(), key=lambda p: -p["visits"])
        for p in pgs:
            p["keywords"].sort(key=lambda k: -k["visits"])
        out_groups.append(
            {
                "name": grp["name"],
                "visits": grp["visits"],
                "keyword_count": len(kws),
                "keywords": kws[:15],
                "more_keywords": max(0, len(kws) - 15),
                "pages": pgs[:12],
                "more_pages": max(0, len(pgs) - 12),
            }
        )
    return {"groups": out_groups}


def render_backlinks_network_svg(domain: str, backlinks: dict[str, Any]) -> str:
    """Render a clean layered SVG network: Target Domain -> Source Types -> Top Linking Sites."""
    source_types = backlinks.get("source_types") or []
    if not source_types:
        return ""
    w, h = 920, 520
    cx, cy = w / 2.0, h / 2.0
    parts = [
        f'<svg id="backlinks-svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
        'role="img" aria-label="Backlink acquisition loops network">'
    ]
    n_types = len(source_types)
    edges_svg: list[str] = []
    nodes_svg: list[str] = []

    hub_r = 135.0
    leaf_r = 230.0
    for idx, st in enumerate(source_types):
        angle = (2 * math.pi * idx / max(1, n_types)) - math.pi / 2.0
        hx = cx + hub_r * math.cos(angle)
        hy = cy + hub_r * math.sin(angle)
        color = GROUP_PALETTE[idx % len(GROUP_PALETTE)]
        st_name = str(st.get("type") or "Other")
        st_id = f"bl-hub-{idx}"
        links_cnt = float(st.get("links") or st.get("domains") or 1)
        sw = max(1.5, min(6.0, math.log10(links_cnt + 1) * 2.0))
        edges_svg.append(
            f'<line class="bl-edge" data-a="bl-root" data-b="{st_id}" '
            f'x1="{cx:.1f}" y1="{cy:.1f}" x2="{hx:.1f}" y2="{hy:.1f}" '
            f'stroke="{color}" stroke-opacity="0.45" stroke-width="{sw:.1f}"/>'
        )
        tip = f"{st_name}: {_fmt_num(st.get('domains', 0))} websites, {_fmt_num(st.get('links', 0))} links"
        nodes_svg.append(
            f'<g class="bl-node" data-bl-id="{st_id}" data-tip="{_esc(tip)}">'
            f'<circle cx="{hx:.1f}" cy="{hy:.1f}" r="16" fill="{color}" fill-opacity="0.9"/>'
            f'<text x="{hx:.1f}" y="{hy - 22:.1f}" text-anchor="middle" class="bl-hub-lbl">{_esc(_short_text(st_name, 20))}</text>'
            "</g>"
        )

        top_domains = (st.get("top_domains") or [])[:4]
        spread = 0.36
        for d_idx, dom in enumerate(top_domains):
            offset = (d_idx - (len(top_domains) - 1) / 2.0) * (spread / max(1, len(top_domains) - 1) * 2.0 if len(top_domains) > 1 else 0.0)
            da = angle + offset
            lx = cx + leaf_r * math.cos(da)
            ly = cy + leaf_r * math.sin(da)
            d_id = f"bl-leaf-{idx}-{d_idx}"
            d_name = str(dom.get("domain") or "site")
            d_links = dom.get("links", 1)
            edges_svg.append(
                f'<line class="bl-edge" data-a="{st_id}" data-b="{d_id}" '
                f'x1="{hx:.1f}" y1="{hy:.1f}" x2="{lx:.1f}" y2="{ly:.1f}" '
                f'stroke="{color}" stroke-opacity="0.35" stroke-width="1.4"/>'
            )
            dtip = f"{d_name} ({st_name}): {_fmt_num(d_links)} links"
            anchor = "start" if lx >= cx else "end"
            tx = lx + 10 if lx >= cx else lx - 10
            nodes_svg.append(
                f'<g class="bl-node" data-bl-id="{d_id}" data-tip="{_esc(dtip)}">'
                f'<circle cx="{lx:.1f}" cy="{ly:.1f}" r="6.5" fill="{color}" stroke="#ffffff" stroke-width="1.5"/>'
                f'<text x="{tx:.1f}" y="{ly + 3.5:.1f}" text-anchor="{anchor}" class="bl-leaf-lbl">{_esc(_short_text(d_name, 24))}</text>'
                "</g>"
            )

    nodes_svg.append(
        f'<g class="bl-node" data-bl-id="bl-root" data-tip="{_esc(domain)}">'
        f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="26" fill="#0f172a"/>'
        f'<text x="{cx:.1f}" y="{cy + 4:.1f}" text-anchor="middle" class="bl-root-lbl">{_esc(_short_text(domain, 18))}</text>'
        "</g>"
    )
    parts.extend(edges_svg)
    parts.extend(nodes_svg)
    parts.append("</svg>")
    return "".join(parts)


def render_aeo_donut_svg(cited_sources: list[dict[str, Any]]) -> str:
    """Render an SVG donut chart of AI-cited source types."""
    total = sum(float(s.get("count") or 0) for s in cited_sources)
    if total <= 0:
        return ""
    size = 210
    cx = cy = size / 2.0
    r = 72.0
    circ = 2 * math.pi * r
    parts = [f'<svg viewBox="0 0 {size} {size}" width="{size}" height="{size}" role="img" aria-label="AI cited source types">']
    offset = 0.0
    greys = ["#334155", "#64748b", "#94a3b8", "#cbd5e1", "#e2e8f0"]
    g_idx = 0
    for item in cited_sources:
        cnt = float(item.get("count") or 0)
        if cnt <= 0:
            continue
        seg = circ * (cnt / total)
        color = ACCENT_COLOR if item.get("is_owned") else greys[g_idx % len(greys)]
        if not item.get("is_owned"):
            g_idx += 1
        parts.append(
            f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="{color}" stroke-width="26" '
            f'stroke-dasharray="{seg:.2f} {circ - seg:.2f}" stroke-dashoffset="{-offset:.2f}" '
            f'transform="rotate(-90 {cx} {cy})"/>'
        )
        offset += seg
    parts.append(
        f'<text x="{cx}" y="{cy - 2}" text-anchor="middle" class="donut-num">{_fmt_num(total)}</text>'
        f'<text x="{cx}" y="{cy + 16}" text-anchor="middle" class="donut-sub">citations</text></svg>'
    )
    return "".join(parts)


def render_html(data: dict[str, Any]) -> str:
    """Render the full self-contained interactive teardown HTML dashboard."""
    meta = data.get("meta") or {}
    domain = str(meta.get("domain") or "target.example")
    date_str = str(meta.get("date") or "")
    market = str(meta.get("market") or "US")
    mode = str(meta.get("mode") or "full")
    headline = str(meta.get("headline") or f"SEO and AI search teardown for {domain}.")
    estimate_note = str(
        meta.get("estimate_note")
        or "Third-party search volume and visit figures are estimates; denominators reflect sampled keywords."
    )
    not_checked = [str(x) for x in (meta.get("not_checked") or []) if str(x).strip()]

    seo = data.get("seo") or {}
    backlinks = data.get("backlinks") or {}
    aeo = data.get("aeo") or {}
    playbook = data.get("playbook") or {}

    sankey_model = build_sankey_model(seo)
    sankey_layout = layout_sankey(sankey_model)
    sankey_svg = render_sankey_svg(sankey_layout, sankey_model["total_visits"])
    drilldown_json = safe_json_for_html(build_drilldown_data(seo))

    kpis = meta.get("kpis") or []
    if not kpis:
        summary = seo.get("summary") or {}
        kpis = [
            {
                "label": "Sampled visits / mo",
                "value": _fmt_num(summary.get("total_visits", sankey_model["total_visits"])),
                "sub": summary.get("period_label") or "Estimated",
                "accent": True,
            },
            {
                "label": "Non-brand share",
                "value": _fmt_pct(
                    float(summary.get("non_brand_visits", 0) or 0),
                    float(summary.get("total_visits", sankey_model["total_visits"]) or 1),
                ),
                "sub": "Of sampled visits",
                "accent": False,
            },
            {
                "label": "Ranked keywords",
                "value": _fmt_num(summary.get("ranked_keywords", sankey_model["row_count"])),
                "sub": "Sampled set",
                "accent": False,
            },
            {
                "label": "Websites linking",
                "value": _fmt_num(backlinks.get("referring_domains", 0)) if backlinks else "Not checked",
                "sub": "Observed profile" if backlinks else "No backlink export",
                "accent": False,
            },
        ]

    has_seo = bool(seo.get("keywords") or seo.get("sections"))
    has_backlinks = bool(backlinks)
    has_aeo = bool(aeo)
    has_playbook = bool(playbook.get("moves") or playbook.get("do_not_copy"))

    tabs = [("overview", "Overview")]
    if has_seo:
        tabs.append(("seo", "SEO & Drill-down"))
    if has_backlinks:
        tabs.append(("backlinks", "Backlinks"))
    if has_aeo:
        tabs.append(("aeo", "AI Search (AEO)"))
    if has_playbook:
        tabs.append(("playbook", "Playbook"))

    # --- Overview AEO preview ---
    aeo_overview_html = ""
    if has_aeo:
        brands = aeo.get("brands") or []
        cited = aeo.get("cited_sources") or []
        max_m = max((float(b.get("mentioned") or 0) for b in brands), default=1.0) or 1.0
        bars = []
        for b in brands[:6]:
            m_val = float(b.get("mentioned") or 0)
            pct_w = (m_val / max_m) * 100.0
            cls = "bar-fill bar-accent" if b.get("is_target") else "bar-fill"
            bars.append(
                f'<div class="bar-row"><span class="bar-name">{_esc(b.get("name"))}</span>'
                f'<div class="bar-track"><div class="{cls}" style="width:{pct_w:.1f}%"></div></div>'
                f'<span class="bar-num">{_fmt_num(m_val)}/{_fmt_num(aeo.get("prompt_count", 0))}</span></div>'
            )
        donut_svg = render_aeo_donut_svg(cited)
        legend_rows = "".join(
            f'<tr><td>{_esc(c.get("type"))}</td><td class="num">{_fmt_num(c.get("count", 0))}</td>'
            f'<td class="num">{_esc(c.get("share") or "")}</td></tr>'
            for c in cited
        )
        aeo_overview_html = f"""
        <div class="grid-2">
          <section class="card">
            <div class="card-hdr">AI Share of Voice <span class="muted">({_fmt_num(aeo.get("prompt_count", 0))} prompts × {_fmt_num(aeo.get("runs_per_tool", 0))} runs)</span></div>
            {"".join(bars)}
          </section>
          <section class="card">
            <div class="card-hdr">What AI Cited</div>
            <div class="donut-wrap">
              {donut_svg}
              <table><thead><tr><th>Source type</th><th class="num">Count</th><th class="num">Share</th></tr></thead><tbody>{legend_rows}</tbody></table>
            </div>
          </section>
        </div>"""

    # --- SEO sections table ---
    sections_html = ""
    if seo.get("sections"):
        sec_rows = []
        for s in seo["sections"]:
            pub = float(s.get("published_urls") or 0)
            rnk = float(s.get("ranking_urls") or 0)
            vis = float(s.get("visits") or 0)
            hit = _fmt_pct(rnk, pub) if pub > 0 else "—"
            vpp = _fmt_num(vis / pub) if pub > 0 else "—"
            tmpl = '<span class="pill warn">100+ templated</span>' if s.get("templated_100plus") else "—"
            sec_rows.append(
                f'<tr><td class="bold">{_esc(s.get("section"))}</td>'
                f'<td class="num">{_fmt_num(pub)}</td><td class="num">{_fmt_num(rnk)}</td>'
                f'<td class="num">{hit}</td><td class="num">{_fmt_num(vis)}</td>'
                f'<td class="num">{vpp}</td><td>{tmpl}</td></tr>'
            )
        sections_html = f"""
        <section class="card">
          <div class="card-hdr">Page Families &amp; Sitemap Hit Rate</div>
          <div class="tbl-scroll"><table>
            <thead><tr><th>Section</th><th class="num">Published</th><th class="num">Ranking</th><th class="num">Hit rate</th><th class="num">Est. visits</th><th class="num">Visits / page</th><th>Template flag</th></tr></thead>
            <tbody>{"".join(sec_rows)}</tbody>
          </table></div>
        </section>"""

    # --- Backlinks tab ---
    backlinks_html = ""
    if has_backlinks:
        bl_net = render_backlinks_network_svg(domain, backlinks)
        st_rows = []
        for st in backlinks.get("source_types") or []:
            ex = sanitize_url(st.get("example_url"))
            ex_html = f'<a href="{_esc(ex)}" target="_blank" rel="noopener noreferrer">{_esc(_short_url_label(ex, 34))}</a>' if ex else "—"
            st_rows.append(
                f'<tr><td class="bold">{_esc(st.get("type"))}</td>'
                f'<td class="num">{_fmt_num(st.get("domains", 0))}</td>'
                f'<td class="num">{_fmt_num(st.get("links", 0))}</td>'
                f'<td>{ex_html}</td></tr>'
            )
        page_rows = []
        for bp in backlinks.get("by_page") or []:
            u = sanitize_url(bp.get("url"))
            u_html = f'<a href="{_esc(u)}" target="_blank" rel="noopener noreferrer">{_esc(_short_url_label(u, 42))}</a>' if u else _esc(bp.get("url") or "—")
            srcs = ", ".join(
                f"{s.get('domain')} ({_fmt_num(s.get('links', 0))})"
                for s in (bp.get("sources") or [])[:5]
            )
            page_rows.append(
                f'<tr><td>{u_html}</td><td class="num">{_fmt_num(bp.get("domains", 0))}</td>'
                f'<td class="num">{_fmt_num(bp.get("links", 0))}</td><td class="muted">{_esc(srcs)}</td></tr>'
            )
        backlinks_html = f"""
        <section class="card">
          <div class="card-hdr">Backlink Totals &amp; Acquisition Loops</div>
          <div class="mini-stats">
            <div><span class="muted">Websites linking</span><strong>{_fmt_num(backlinks.get("referring_domains", 0))}</strong></div>
            <div><span class="muted">Total links</span><strong>{_fmt_num(backlinks.get("total_links", 0))}</strong></div>
            <div><span class="muted">Nofollow share</span><strong>{_esc(backlinks.get("nofollow_share") or "—")}</strong></div>
          </div>
          <div class="tbl-scroll">{bl_net}</div>
          <div class="tbl-scroll"><table>
            <thead><tr><th>Acquisition loop</th><th class="num">Websites</th><th class="num">Links</th><th>Example link</th></tr></thead>
            <tbody>{"".join(st_rows)}</tbody>
          </table></div>
        </section>
        <section class="card">
          <div class="card-hdr">Top Linked Destination Pages</div>
          <div class="tbl-scroll"><table>
            <thead><tr><th>Target page</th><th class="num">Websites</th><th class="num">Links</th><th>Top linking domains</th></tr></thead>
            <tbody>{"".join(page_rows)}</tbody>
          </table></div>
        </section>"""

    # --- AEO tab ---
    aeo_tab_html = ""
    if has_aeo:
        brand_rows_list = []
        for b in aeo.get("brands") or []:
            badge = ' <span class="pill accent">target</span>' if b.get("is_target") else ""
            brand_rows_list.append(
                f'<tr><td class="bold">{_esc(b.get("name"))}{badge}</td>'
                f'<td class="num">{_fmt_num(b.get("mentioned", 0))}</td>'
                f'<td class="num">{_fmt_num(b.get("recommended", 0))}</td>'
                f'<td class="num">{_fmt_num(b.get("top_pick", 0))}</td>'
                f'<td class="num">{_esc(b.get("avg_rank", "—"))}</td></tr>'
            )
        brand_rows = "".join(brand_rows_list)
        gva_rows = []
        for g in aeo.get("google_vs_ai") or []:
            gu = sanitize_url(g.get("google_winner_url"))
            au = sanitize_url(g.get("ai_cited_url"))
            gu_h = f'<a href="{_esc(gu)}" target="_blank" rel="noopener noreferrer">{_esc(_short_url_label(gu, 34))}</a>' if gu else _esc(g.get("google_winner_url") or "—")
            au_h = f'<a href="{_esc(au)}" target="_blank" rel="noopener noreferrer">{_esc(_short_url_label(au, 34))}</a>' if au else _esc(g.get("ai_cited_url") or "—")
            match_pill = '<span class="pill ok">Same page</span>' if g.get("match") else '<span class="pill">Different</span>'
            gva_rows.append(f'<tr><td class="bold">{_esc(g.get("query_or_topic"))}</td><td>{gu_h}</td><td>{au_h}</td><td>{match_pill}</td></tr>')
        acc_rows = "".join(
            f'<tr><td class="bold">{_esc(a.get("bot_or_check"))}</td>'
            f'<td><span class="pill">{_esc(a.get("status"))}</span></td>'
            f'<td class="muted">{_esc(a.get("detail"))}</td></tr>'
            for a in (aeo.get("access_checks") or [])
        )
        aeo_tab_html = f"""
        <section class="card">
          <div class="card-hdr">AI Brand Visibility Comparison</div>
          <div class="tbl-scroll"><table>
            <thead><tr><th>Brand</th><th class="num">Mentioned</th><th class="num">Recommended</th><th class="num">Top pick</th><th class="num">Avg rank</th></tr></thead>
            <tbody>{brand_rows}</tbody>
          </table></div>
        </section>
        <section class="card">
          <div class="card-hdr">Google Winners vs. AI Cited Pages</div>
          <div class="tbl-scroll"><table>
            <thead><tr><th>Topic / prompt</th><th>Google winner</th><th>AI cited source</th><th>Overlap</th></tr></thead>
            <tbody>{"".join(gva_rows)}</tbody>
          </table></div>
        </section>
        <section class="card">
          <div class="card-hdr">AI Crawler &amp; Raw HTML Access</div>
          <div class="tbl-scroll"><table>
            <thead><tr><th>Crawler / check</th><th>Status</th><th>Detail</th></tr></thead>
            <tbody>{acc_rows}</tbody>
          </table></div>
        </section>"""

    # --- Playbook tab ---
    playbook_html = ""
    if has_playbook:
        move_rows = []
        for idx, m in enumerate(playbook.get("moves") or [], 1):
            ev = str(m.get("evidence_status") or "observed")
            move_rows.append(
                f'<tr><td class="num">{idx}</td><td><span class="pill">{_esc(m.get("horizon"))}</span></td>'
                f'<td><span class="pill accent">{_esc(m.get("channel"))}</span></td>'
                f'<td class="bold">{_esc(m.get("move"))}</td>'
                f'<td>{_esc(m.get("fixes"))}</td>'
                f'<td class="muted">{_esc(m.get("based_on"))} ({_esc(ev)})</td>'
                f'<td>{_esc(m.get("stage_fit"))}</td>'
                f'<td class="muted">{_esc(m.get("first_signal"))}</td></tr>'
            )
        dnc_rows = "".join(
            f'<tr><td class="bold">{_esc(d.get("tactic"))}</td><td>{_esc(d.get("why"))}</td><td class="muted">{_esc(d.get("basis"))}</td></tr>'
            for d in (playbook.get("do_not_copy") or [])
        )
        playbook_html = f"""
        <section class="card">
          <div class="card-hdr">Stage-Calibrated Playbook</div>
          <div class="tbl-scroll"><table>
            <thead><tr><th class="num">#</th><th>Horizon</th><th>Channel</th><th>Move</th><th>What it fixes</th><th>Based on</th><th>Stage fit</th><th>First signal</th></tr></thead>
            <tbody>{"".join(move_rows)}</tbody>
          </table></div>
        </section>
        <section class="card">
          <div class="card-hdr">What NOT to Copy</div>
          <div class="tbl-scroll"><table>
            <thead><tr><th>Pattern / tactic</th><th>Why skip</th><th>Basis</th></tr></thead>
            <tbody>{dnc_rows}</tbody>
          </table></div>
        </section>"""

    kpi_html = "".join(
        f'<div class="kpi {"kpi-accent" if k.get("accent") else ""}">'
        f'<div class="kpi-val">{_esc(k.get("value"))}</div>'
        f'<div class="kpi-lbl">{_esc(k.get("label"))}</div>'
        f'<div class="kpi-sub">{_esc(k.get("sub") or "")}</div></div>'
        for k in kpis[:4]
    )
    tab_btns = "".join(
        f'<button class="tab-btn {"active" if i == 0 else ""}" data-tab="{tid}">{_esc(tlbl)}</button>'
        for i, (tid, tlbl) in enumerate(tabs)
    )
    not_checked_html = (
        f'<footer class="not-checked">Not checked: {_esc(" · ".join(not_checked))}</footer>'
        if not_checked
        else ""
    )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>{_esc(domain)} — SEO &amp; AI Search Teardown</title>
<style>
  :root {{ --bg:#f8fafc; --card:#ffffff; --border:#e2e8f0; --ink:#0f172a; --muted:#64748b; --accent:{ACCENT_COLOR}; }}
  * {{ box-sizing:border-box; }}
  body {{ margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--ink); font-size:14px; line-height:1.45; }}
  .wrap {{ max-width:1240px; margin:0 auto; padding:20px 18px 40px; }}
  .top-meta {{ font-size:12px; color:var(--muted); margin-bottom:10px; }}
  h1 {{ font-size:22px; margin:0 0 6px; font-weight:700; }}
  .headline {{ margin:0 0 16px; color:#334155; font-size:15px; }}
  .kpis {{ display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px; margin-bottom:16px; }}
  @media (max-width:720px) {{ .kpis {{ grid-template-columns:repeat(2,minmax(0,1fr)); }} }}
  .kpi {{ background:var(--card); border:1px solid var(--border); border-radius:10px; padding:12px 14px; }}
  .kpi-accent {{ border-color:var(--accent); }}
  .kpi-val {{ font-size:24px; font-weight:700; font-variant-numeric:tabular-nums; }}
  .kpi-accent .kpi-val {{ color:var(--accent); }}
  .kpi-lbl {{ font-size:12px; font-weight:600; margin-top:2px; }}
  .kpi-sub {{ font-size:11px; color:var(--muted); }}
  .tabs {{ position:sticky; top:0; z-index:20; background:var(--bg); border-bottom:1px solid var(--border); display:flex; gap:6px; padding:8px 0; margin-bottom:16px; overflow-x:auto; }}
  .tab-btn {{ border:1px solid var(--border); background:var(--card); color:var(--ink); padding:6px 12px; border-radius:8px; cursor:pointer; font-size:13px; font-weight:600; white-space:nowrap; }}
  .tab-btn.active {{ background:var(--ink); color:#ffffff; border-color:var(--ink); }}
  .tab-panel {{ display:none; }}
  .tab-panel.active {{ display:block; }}
  .card {{ background:var(--card); border:1px solid var(--border); border-radius:10px; padding:14px 16px; margin-bottom:14px; }}
  .card-hdr {{ font-size:13px; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:#334155; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; }}
  .tbl-scroll {{ overflow-x:auto; }}
  .grid-2 {{ display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }}
  @media (max-width:860px) {{ .grid-2 {{ grid-template-columns:1fr; }} }}
  table {{ width:100%; border-collapse:collapse; font-size:13px; }}
  th, td {{ text-align:left; padding:7px 8px; border-bottom:1px solid var(--border); vertical-align:top; }}
  th {{ font-size:11px; text-transform:uppercase; letter-spacing:0.04em; color:var(--muted); font-weight:600; }}
  .num {{ text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }}
  .bold {{ font-weight:600; }}
  .muted {{ color:var(--muted); }}
  a {{ color:var(--accent); text-decoration:none; }}
  a:hover {{ text-decoration:underline; }}
  .pill {{ display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:600; border:1px solid var(--border); background:#f1f5f9; color:#334155; }}
  .pill.accent {{ background:#eff6ff; border-color:#bfdbfe; color:#1d4ed8; }}
  .pill.ok {{ background:#ecfdf5; border-color:#a7f3d0; color:#047857; }}
  .pill.warn {{ background:#fffbeb; border-color:#fde68a; color:#b45309; }}
  .sk-col-hdr {{ font-size:11px; font-weight:700; fill:#64748b; letter-spacing:0.05em; }}
  .sk-lbl {{ font-size:11.5px; fill:#0f172a; font-weight:500; }}
  .sk-link-lbl {{ fill:var(--accent); font-weight:600; }}
  .sk-pill-txt {{ font-size:11px; fill:#0f172a; font-weight:600; }}
  .sk-val {{ fill:#64748b; font-weight:500; }}
  .sk-link, .sk-node, .bl-node, .bl-edge {{ transition:opacity 120ms ease; cursor:pointer; }}
  .dimmed {{ opacity:0.12 !important; }}
  .highlighted {{ opacity:1 !important; }}
  .sk-link.highlighted {{ fill-opacity:0.65; }}
  .bl-hub-lbl {{ font-size:11px; font-weight:700; fill:#0f172a; }}
  .bl-leaf-lbl {{ font-size:11px; fill:#334155; }}
  .bl-root-lbl {{ font-size:11px; font-weight:700; fill:#ffffff; }}
  .bar-row {{ display:grid; grid-template-columns:120px 1fr 56px; align-items:center; gap:8px; margin-bottom:8px; font-size:13px; }}
  .bar-track {{ height:10px; background:#f1f5f9; border-radius:999px; overflow:hidden; }}
  .bar-fill {{ height:100%; background:#94a3b8; border-radius:999px; }}
  .bar-fill.bar-accent {{ background:var(--accent); }}
  .bar-num {{ text-align:right; font-variant-numeric:tabular-nums; color:var(--muted); font-size:12px; }}
  .donut-wrap {{ display:flex; align-items:center; gap:16px; flex-wrap:wrap; }}
  .donut-num {{ font-size:22px; font-weight:700; fill:#0f172a; }}
  .donut-sub {{ font-size:11px; fill:#64748b; }}
  .mini-stats {{ display:flex; gap:24px; flex-wrap:wrap; margin-bottom:10px; }}
  .mini-stats > div {{ display:flex; flex-direction:column; font-size:13px; }}
  .tree-toggle {{ border:1px solid var(--border); background:#f8fafc; border-radius:6px; padding:4px 10px; font-size:12px; cursor:pointer; font-weight:600; }}
  .tree-row {{ cursor:pointer; }}
  .tree-row:hover {{ background:#f8fafc; }}
  .tree-child {{ background:#fcfcfd; }}
  .footnote {{ font-size:11px; color:var(--muted); margin-top:8px; }}
  .not-checked {{ font-size:12px; color:var(--muted); margin-top:14px; padding-top:10px; border-top:1px solid var(--border); }}
  .empty-note {{ padding:20px; color:var(--muted); font-size:13px; }}
  #tooltip {{ position:fixed; pointer-events:none; display:none; z-index:99; background:#0f172a; color:#ffffff; padding:6px 10px; border-radius:6px; font-size:12px; max-width:340px; box-shadow:0 4px 14px rgba(15,23,42,0.22); }}
</style>
</head>
<body>
<div class="wrap">
  <div class="top-meta">{_esc(domain)} · {_esc(date_str)} · {_esc(market)} · mode: {_esc(mode)}</div>
  <h1>SEO &amp; AI Search Teardown</h1>
  <p class="headline">{_esc(headline)}</p>
  <div class="kpis">{kpi_html}</div>
  <nav class="tabs" role="tablist">{tab_btns}</nav>

  <div id="tab-overview" class="tab-panel active">
    <section class="card">
      <div class="card-hdr">Google Visits → Split → Keyword Groups → Top Keywords → Sections → Top Pages <span class="muted">Hover or click any node/flow</span></div>
      <div class="tbl-scroll" id="sankey-host">{sankey_svg}</div>
      <div class="footnote">{_esc(estimate_note)}</div>
    </section>
    {aeo_overview_html}
  </div>

  {"<div id='tab-seo' class='tab-panel'><section class='card'><div class='card-hdr'>Traffic Flow (6-Column Sankey)</div><div class='tbl-scroll' id='sankey-mirror'></div></section><section class='card'><div class='card-hdr'><span>Interactive Drill-Down</span><button id='tree-mode-btn' class='tree-toggle'>View: Group → Keywords → Page</button></div><div class='tbl-scroll' id='drilldown-host'></div></section>" + sections_html + "</div>" if has_seo else ""}
  {"<div id='tab-backlinks' class='tab-panel'>" + backlinks_html + "</div>" if has_backlinks else ""}
  {"<div id='tab-aeo' class='tab-panel'>" + aeo_tab_html + "</div>" if has_aeo else ""}
  {"<div id='tab-playbook' class='tab-panel'>" + playbook_html + "</div>" if has_playbook else ""}

  {not_checked_html}
</div>
<div id="tooltip"></div>
<script>
(function() {{
  const DRILLDOWN = {drilldown_json};
  const tip = document.getElementById('tooltip');

  // Clone Sankey into SEO tab so both tabs expose the interactive chart cleanly.
  const host = document.getElementById('sankey-host');
  const mirror = document.getElementById('sankey-mirror');
  if (host && mirror) {{
    mirror.innerHTML = host.innerHTML;
  }}

  document.querySelectorAll('.tab-btn').forEach(btn => {{
    btn.addEventListener('click', () => {{
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      const panel = document.getElementById('tab-' + btn.dataset.tab);
      if (panel) panel.classList.add('active');
    }});
  }});

  function showTip(ev, text) {{
    if (!text) return;
    tip.textContent = text;
    tip.style.display = 'block';
    tip.style.left = Math.min(window.innerWidth - 360, ev.clientX + 12) + 'px';
    tip.style.top = Math.min(window.innerHeight - 60, ev.clientY + 12) + 'px';
  }}
  function hideTip() {{ tip.style.display = 'none'; }}

  function bindSankey(svg) {{
    if (!svg) return;
    const links = Array.from(svg.querySelectorAll('.sk-link'));
    const nodes = Array.from(svg.querySelectorAll('.sk-node'));
    const outMap = new Map();
    const inMap = new Map();
    links.forEach(l => {{
      const s = l.dataset.src, d = l.dataset.dst;
      if (!outMap.has(s)) outMap.set(s, []);
      if (!inMap.has(d)) inMap.set(d, []);
      outMap.get(s).push(l);
      inMap.get(d).push(l);
    }});

    function clearHighlight() {{
      links.forEach(l => l.classList.remove('dimmed', 'highlighted'));
      nodes.forEach(n => n.classList.remove('dimmed', 'highlighted'));
    }}

    function highlightFrom(seedNodes, seedLinks) {{
      const activeNodes = new Set(seedNodes);
      const activeLinks = new Set(seedLinks);
      const qUp = [...seedNodes];
      while (qUp.length) {{
        const cur = qUp.shift();
        (inMap.get(cur) || []).forEach(l => {{
          activeLinks.add(l);
          if (!activeNodes.has(l.dataset.src)) {{
            activeNodes.add(l.dataset.src);
            qUp.push(l.dataset.src);
          }}
        }});
      }}
      const qDn = [...seedNodes];
      while (qDn.length) {{
        const cur = qDn.shift();
        (outMap.get(cur) || []).forEach(l => {{
          activeLinks.add(l);
          if (!activeNodes.has(l.dataset.dst)) {{
            activeNodes.add(l.dataset.dst);
            qDn.push(l.dataset.dst);
          }}
        }});
      }}
      links.forEach(l => l.classList.add(activeLinks.has(l) ? 'highlighted' : 'dimmed'));
      nodes.forEach(n => n.classList.add(activeNodes.has(n.dataset.nodeId) ? 'highlighted' : 'dimmed'));
    }}

    nodes.forEach(n => {{
      n.addEventListener('mouseenter', e => {{
        clearHighlight();
        highlightFrom([n.dataset.nodeId], []);
        showTip(e, n.dataset.tip);
      }});
      n.addEventListener('mousemove', e => showTip(e, n.dataset.tip));
      n.addEventListener('mouseleave', () => {{ clearHighlight(); hideTip(); }});
    }});
    links.forEach(l => {{
      l.addEventListener('mouseenter', e => {{
        clearHighlight();
        highlightFrom([l.dataset.src, l.dataset.dst], [l]);
        showTip(e, l.dataset.tip);
      }});
      l.addEventListener('mousemove', e => showTip(e, l.dataset.tip));
      l.addEventListener('mouseleave', () => {{ clearHighlight(); hideTip(); }});
    }});
  }}
  document.querySelectorAll('svg[id="sankey-svg"]').forEach(bindSankey);

  const blSvg = document.getElementById('backlinks-svg');
  if (blSvg) {{
    const blNodes = Array.from(blSvg.querySelectorAll('.bl-node'));
    const blEdges = Array.from(blSvg.querySelectorAll('.bl-edge'));
    blNodes.forEach(n => {{
      n.addEventListener('mouseenter', e => {{
        const id = n.dataset.blId;
        const adj = new Set([id]);
        blEdges.forEach(ed => {{
          if (ed.dataset.a === id || ed.dataset.b === id) {{
            adj.add(ed.dataset.a); adj.add(ed.dataset.b);
            ed.classList.add('highlighted'); ed.classList.remove('dimmed');
          }} else {{
            ed.classList.add('dimmed'); ed.classList.remove('highlighted');
          }}
        }});
        blNodes.forEach(o => o.classList.toggle('dimmed', !adj.has(o.dataset.blId)));
        showTip(e, n.dataset.tip);
      }});
      n.addEventListener('mousemove', e => showTip(e, n.dataset.tip));
      n.addEventListener('mouseleave', () => {{
        blNodes.forEach(o => o.classList.remove('dimmed'));
        blEdges.forEach(ed => ed.classList.remove('dimmed', 'highlighted'));
        hideTip();
      }});
    }});
  }}

  // Interactive drill-down tree table
  const ddHost = document.getElementById('drilldown-host');
  const modeBtn = document.getElementById('tree-mode-btn');
  let treeMode = 'kw';
  const expanded = new Set();

  function escHtml(s) {{
    return String(s ?? '').replace(/[&<>"']/g, ch => ({{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}}[ch]));
  }}

  function renderTree() {{
    if (!ddHost) return;
    if (!DRILLDOWN.groups || !DRILLDOWN.groups.length) {{
      ddHost.innerHTML = '<div class="empty-note">No drill-down rows available.</div>';
      return;
    }}
    let html = '<table><thead><tr><th>Group / Item</th><th class="num">Est. visits</th><th class="num">Rank / Count</th><th>Details / Landing URL</th></tr></thead><tbody>';
    DRILLDOWN.groups.forEach((g, gi) => {{
      const gKey = 'g:' + gi;
      const open = expanded.has(gKey);
      html += `<tr class="tree-row" data-key="${{gKey}}"><td class="bold">${{open ? '▾' : '▸'}} ${{escHtml(g.name)}}</td><td class="num bold">${{Math.round(g.visits).toLocaleString()}}</td><td class="num">${{g.keyword_count}} kw</td><td class="muted">Click to expand</td></tr>`;
      if (open) {{
        if (treeMode === 'kw') {{
          g.keywords.forEach(k => {{
            const link = k.url ? `<a href="${{escHtml(k.url)}}" target="_blank" rel="noopener noreferrer">${{escHtml(k.url_label)}}</a>` : escHtml(k.url_label);
            html += `<tr class="tree-child"><td style="padding-left:24px"><span class="pill">${{escHtml(k.keyword)}}</span></td><td class="num">${{Math.round(k.visits).toLocaleString()}}</td><td class="num">${{k.rank != null ? '#' + k.rank : '—'}}</td><td>${{link}}</td></tr>`;
          }});
          if (g.more_keywords > 0) html += `<tr class="tree-child"><td colspan="4" style="padding-left:24px" class="muted">+${{g.more_keywords}} more keywords in this group</td></tr>`;
        }} else {{
          g.pages.forEach(p => {{
            const link = p.url ? `<a href="${{escHtml(p.url)}}" target="_blank" rel="noopener noreferrer">${{escHtml(p.url_label)}}</a>` : escHtml(p.url_label);
            const kwList = p.keywords.slice(0, 4).map(k => `${{k.keyword}} (#${{k.rank ?? '?'}})`).join(' · ');
            html += `<tr class="tree-child"><td style="padding-left:24px">${{link}}</td><td class="num">${{Math.round(p.visits).toLocaleString()}}</td><td class="num">${{p.keywords.length}} kw</td><td class="muted">${{escHtml(kwList)}}</td></tr>`;
          }});
        }}
      }}
    }});
    html += '</tbody></table>';
    ddHost.innerHTML = html;
    ddHost.querySelectorAll('.tree-row').forEach(tr => {{
      tr.addEventListener('click', () => {{
        const k = tr.dataset.key;
        if (expanded.has(k)) expanded.delete(k); else expanded.add(k);
        renderTree();
      }});
    }});
  }}
  if (modeBtn) {{
    modeBtn.addEventListener('click', () => {{
      treeMode = treeMode === 'kw' ? 'page' : 'kw';
      modeBtn.textContent = treeMode === 'kw' ? 'View: Group → Keywords → Page' : 'View: Group → Pages → Keywords';
      renderTree();
    }});
  }}
  renderTree();
}})();
</script>
</body>
</html>
"""


def demo_payload() -> dict[str, Any]:
    """Synthetic demonstration payload for standalone verification (no real brand data)."""
    return {
        "meta": {
            "domain": "acme-builder.example",
            "date": "2026-12-09",
            "market": "US / en",
            "mode": "full (synthetic demo)",
            "headline": "Synthetic demo: 2 template pages catch 44% of sampled non-brand estimated Google visits.",
            "estimate_note": "Synthetic demo data — third-party visit and search-volume figures are illustrative estimates only.",
            "not_checked": ["Perplexity repeat runs", "Server log bot hits"],
        },
        "seo": {
            "summary": {
                "total_visits": 10000,
                "brand_visits": 3200,
                "non_brand_visits": 6800,
                "ranked_keywords": 11,
                "period_label": "Synthetic 28d estimate",
            },
            "keywords": [
                {"keyword": "acme builder", "visits": 2600, "group": "Brand", "brand": True, "section": "/", "url": "https://acme-builder.example/", "rank": 1, "search_volume": 8100},
                {"keyword": "acme pricing", "visits": 600, "group": "Brand", "brand": True, "section": "/pricing", "url": "https://acme-builder.example/pricing", "rank": 1, "search_volume": 1600},
                {"keyword": "ai invoice generator", "visits": 2200, "group": "Templates & tools", "brand": False, "section": "/templates", "url": "https://acme-builder.example/templates/invoice-generator", "rank": 1, "search_volume": 6600},
                {"keyword": "free crm template", "visits": 1200, "group": "Templates & tools", "brand": False, "section": "/templates", "url": "https://acme-builder.example/templates/crm", "rank": 2, "search_volume": 4400},
                {"keyword": "client portal template", "visits": 450, "group": "Templates & tools", "brand": False, "section": "/templates", "url": "https://acme-builder.example/templates/client-portal", "rank": 3, "search_volume": 1900},
                {"keyword": "project tracker app", "visits": 250, "group": "Templates & tools", "brand": False, "section": "/templates", "url": "https://acme-builder.example/templates/project-tracker", "rank": 4, "search_volume": 1300},
                {"keyword": "acme vs airtable", "visits": 900, "group": "Comparisons", "brand": False, "section": "/compare", "url": "https://acme-builder.example/compare/airtable", "rank": 2, "search_volume": 2400},
                {"keyword": "best no code app builder", "visits": 700, "group": "Best-of guides", "brand": False, "section": "/blog", "url": "https://acme-builder.example/blog/best-no-code-builders", "rank": 3, "search_volume": 3200},
                {"keyword": "how to build client portal", "visits": 500, "group": "How-to guides", "brand": False, "section": "/guides", "url": "https://acme-builder.example/guides/build-client-portal", "rank": 2, "search_volume": 1900},
                {"keyword": "stripe webhook integration", "visits": 400, "group": "Integrations", "brand": False, "section": "/integrations", "url": "https://acme-builder.example/integrations/stripe", "rank": 3, "search_volume": 1400},
                {"keyword": "no code api glossary", "visits": 200, "group": "Docs & glossary", "brand": False, "section": "/docs", "url": "https://acme-builder.example/docs/api-overview", "rank": 5, "search_volume": 1000},
            ],
            "sections": [
                {"section": "/templates", "published_urls": 42, "ranking_urls": 28, "visits": 4100, "templated_100plus": False},
                {"section": "/compare", "published_urls": 18, "ranking_urls": 14, "visits": 900, "templated_100plus": False},
                {"section": "/blog", "published_urls": 85, "ranking_urls": 31, "visits": 700, "templated_100plus": False},
                {"section": "/guides", "published_urls": 30, "ranking_urls": 19, "visits": 500, "templated_100plus": False},
                {"section": "/integrations", "published_urls": 140, "ranking_urls": 16, "visits": 400, "templated_100plus": True},
            ],
        },
        "backlinks": {
            "referring_domains": 1240,
            "total_links": 8900,
            "nofollow_share": "34%",
            "source_types": [
                {"type": "Built-with badge", "domains": 540, "links": 4200, "example_url": "https://partner-site.example/powered-by", "top_domains": [{"domain": "demo-app-one.example", "links": 120}, {"domain": "demo-app-two.example", "links": 85}]},
                {"type": "Directories & reviews", "domains": 180, "links": 1100, "example_url": "https://reviews.example/acme", "top_domains": [{"domain": "reviews.example", "links": 45}, {"domain": "catalog.example", "links": 32}]},
                {"type": "GitHub & open-source", "domains": 210, "links": 1600, "example_url": "https://github.com/example/awesome-nocode", "top_domains": [{"domain": "github.com", "links": 640}]},
                {"type": "Editorial listicles", "domains": 190, "links": 1200, "example_url": "https://techblog.example/best-builders", "top_domains": [{"domain": "techblog.example", "links": 24}]},
            ],
            "by_page": [
                {"url": "https://acme-builder.example/", "domains": 780, "links": 5400, "sources": [{"domain": "github.com", "links": 640}, {"domain": "demo-app-one.example", "links": 120}]},
                {"url": "https://acme-builder.example/templates/invoice-generator", "domains": 140, "links": 620, "sources": [{"domain": "techblog.example", "links": 24}]},
            ],
        },
        "aeo": {
            "runs_per_tool": 2,
            "prompt_count": 12,
            "brands": [
                {"name": "Acme Builder", "mentioned": 8, "recommended": 6, "top_pick": 4, "avg_rank": "2.1", "is_target": True},
                {"name": "Rival One", "mentioned": 9, "recommended": 7, "top_pick": 5, "avg_rank": "1.8", "is_target": False},
                {"name": "Rival Two", "mentioned": 6, "recommended": 3, "top_pick": 2, "avg_rank": "2.9", "is_target": False},
            ],
            "cited_sources": [
                {"type": "Acme own pages", "count": 9, "share": "25%", "is_owned": True},
                {"type": "Best-of listicles", "count": 15, "share": "42%", "is_owned": False},
                {"type": "Review sites", "count": 7, "share": "19%", "is_owned": False},
                {"type": "Reddit / forums", "count": 5, "share": "14%", "is_owned": False},
            ],
            "google_vs_ai": [
                {"query_or_topic": "best no code app builder", "google_winner_url": "https://acme-builder.example/blog/best-no-code-builders", "ai_cited_url": "https://techblog.example/best-builders", "match": False},
                {"query_or_topic": "ai invoice generator", "google_winner_url": "https://acme-builder.example/templates/invoice-generator", "ai_cited_url": "https://acme-builder.example/templates/invoice-generator", "match": True},
            ],
            "access_checks": [
                {"bot_or_check": "OAI-SearchBot / PerplexityBot", "status": "Allowed", "detail": "robots.txt permits search indexers"},
                {"bot_or_check": "Raw HTML content parity", "status": "Pass", "detail": "Pricing and H2 answers present without JS"},
            ],
        },
        "playbook": {
            "moves": [
                {"horizon": "Short term", "channel": "AEO", "move": "Add answer-first pricing & comparison tables to top 2 template pages", "fixes": "AI quotes third-party roundups instead of own template pages", "based_on": "Google vs AI mismatch", "evidence_status": "observed", "stage_fit": "Any stage", "first_signal": "Own URL appears in repeat prompt runs"},
                {"horizon": "Mid-term", "channel": "SEO", "move": "Build 6 high-intent template pages following winning /templates/ anatomy", "fixes": "High non-brand conversion capture", "based_on": "68% hit rate on /templates/", "evidence_status": "observed", "stage_fit": "Growing+", "first_signal": "Impressions on rank 11–20 template queries"},
                {"horizon": "Long term", "channel": "SEO", "move": "Add subtle 'Built with' showcase link loop on user-published demos", "fixes": "Compounding referring domains without manual outreach", "based_on": "Built-with badge loop", "evidence_status": "hypothesis", "stage_fit": "Growing+", "first_signal": "New linking domains from app subdomain"},
            ],
            "do_not_copy": [
                {"tactic": "140+ thin /integrations/ stub pages", "why": "Only 11.4% hit rate; thin programmatic bloat", "basis": "observed in sitemap hit-rate table"},
            ],
        },
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--input", type=Path, help="Path to structured teardown JSON")
    group.add_argument("--demo", action="store_true", help="Render synthetic demo payload")
    parser.add_argument("--output", type=Path, required=True, help="Destination HTML file path")
    args = parser.parse_args(argv)

    if args.demo:
        payload = demo_payload()
    else:
        payload = json.loads(args.input.read_text(encoding="utf-8"))

    output_html = render_html(payload)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(output_html, encoding="utf-8")
    print(
        json.dumps(
            {
                "ok": True,
                "output": str(args.output),
                "bytes": len(output_html.encode("utf-8")),
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
