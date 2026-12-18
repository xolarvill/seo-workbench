"""View-time grouping of localized pages under their English canonical URLs."""

from __future__ import annotations

import re
from typing import Any, Callable, Literal
from urllib.parse import urlsplit, urlunsplit

from seo_workbench.tech_audit import normalize_url

KNOWN_LOCALE_CODES: frozenset[str] = frozenset(
    {
        "ar",
        "bg",
        "cs",
        "da",
        "de",
        "el",
        "es",
        "fi",
        "fr",
        "he",
        "hi",
        "hr",
        "hu",
        "id",
        "it",
        "ja",
        "ko",
        "lt",
        "lv",
        "ms",
        "nb",
        "nl",
        "no",
        "pl",
        "pt",
        "ro",
        "ru",
        "sk",
        "sl",
        "sr",
        "sv",
        "th",
        "tr",
        "uk",
        "vi",
        "zh",
    }
)

_LOCALE_SEGMENT_RE = re.compile(r"^([a-z]{2})(?:-([a-z]{2,4}))?$", re.IGNORECASE)
_BUSINESS_METRIC_KEYS = (
    "organic_sessions",
    "engaged_sessions",
    "key_events",
    "organic_product_views",
    "orders",
    "revenue",
    "organic_revenue",
)


def _positive_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and float(value) > 0


def _number(value: Any) -> float | None:
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return float(value)
    return None


def _is_non_english_locale(segment: str) -> str:
    match = _LOCALE_SEGMENT_RE.fullmatch(segment.strip())
    if not match:
        return ""
    lang = match.group(1).lower()
    if lang == "en" or lang not in KNOWN_LOCALE_CODES:
        return ""
    return f"{lang}-{match.group(2).lower()}" if match.group(2) else lang


def extract_locale(url: str) -> tuple[str, str]:
    """Return `(locale_code, en_canonical_url)` by stripping a leading non-English locale segment."""
    normalized = normalize_url(url)
    if not normalized:
        return "", ""
    parts = urlsplit(normalized)
    raw_path = parts.path or "/"
    segments = [seg for seg in raw_path.split("/") if seg]
    if not segments:
        return "", normalized
    locale = _is_non_english_locale(segments[0])
    if not locale:
        return "", normalized
    rest = segments[1:]
    en_path = "/" + "/".join(rest) if rest else "/"
    en_url = normalize_url(urlunsplit((parts.scheme, parts.netloc, en_path, parts.query, "")))
    return locale, en_url or normalized


def _hreflang_entries(raw: Any) -> list[tuple[str, str]]:
    entries: list[tuple[str, str]] = []
    if isinstance(raw, dict):
        for lang, href in raw.items():
            if isinstance(lang, str) and isinstance(href, str):
                entries.append((lang.strip().lower(), href.strip()))
    elif isinstance(raw, list):
        for item in raw:
            if not isinstance(item, dict):
                continue
            lang = str(item.get("hreflang") or item.get("lang") or "").strip().lower()
            href = str(item.get("href") or item.get("url") or "").strip()
            if lang and href:
                entries.append((lang, href))
    return entries


def resolve_en_canonical(row: dict[str, Any]) -> tuple[str, str]:
    """Return `(locale, en_canonical_url)` using hreflang if available, else URL prefix stripping."""
    url = normalize_url(str(row.get("url") or row.get("row_key") or ""))
    if not url:
        return "", ""
    prefix_locale, prefix_en_url = extract_locale(url)
    technical = row.get("technical") if isinstance(row.get("technical"), dict) else {}
    raw_hreflang = row.get("hreflang") or technical.get("hreflang")
    entries = _hreflang_entries(raw_hreflang)
    if entries and prefix_locale:
        for priority_prefix in ("en", "en-", "x-default"):
            for lang, href in entries:
                matched = (
                    lang == priority_prefix
                    if not priority_prefix.endswith("-")
                    else lang.startswith(priority_prefix)
                )
                if not matched:
                    continue
                target = normalize_url(href)
                if target and target != url and extract_locale(target)[0] == "":
                    return prefix_locale, target
    return prefix_locale, prefix_en_url


def has_independent_seo_data(row: dict[str, Any]) -> bool:
    """Return True if a localized SEO row carries its own clicks, impressions, or business signals."""
    if _positive_number(row.get("clicks")) or _positive_number(row.get("impressions")):
        return True
    business = row.get("business")
    if isinstance(business, dict):
        current = business.get("current") if isinstance(business.get("current"), dict) else business
        if any(_positive_number(current.get(key)) for key in _BUSINESS_METRIC_KEYS):
            return True
    return False


def has_independent_crawl_data(row: dict[str, Any]) -> bool:
    """Return True if a localized crawl row carries its own GSC clicks or impressions."""
    return _positive_number(row.get("gsc_clicks")) or _positive_number(row.get("gsc_impressions"))


def _compute_seo_totals(parent: dict[str, Any], children: list[dict[str, Any]]) -> dict[str, Any]:
    all_rows = [parent, *children]
    click_values = [_number(item.get("clicks")) for item in all_rows]
    impr_values = [_number(item.get("impressions")) for item in all_rows]
    opp_values = [_number(item.get("opportunity_impressions")) for item in all_rows]
    clicks_sum = round(sum(v for v in click_values if v is not None), 4) if any(v is not None for v in click_values) else None
    impr_sum = round(sum(v for v in impr_values if v is not None), 4) if any(v is not None for v in impr_values) else None
    ctr = round(clicks_sum / impr_sum, 6) if clicks_sum is not None and impr_sum is not None and impr_sum > 0 else None

    weighted_num = 0.0
    weighted_den = 0.0
    for item in all_rows:
        pos = _number(item.get("position"))
        impr = _number(item.get("impressions"))
        if pos is not None and impr is not None and impr > 0:
            weighted_num += pos * impr
            weighted_den += impr
    position = round(weighted_num / weighted_den, 4) if weighted_den > 0 else _number(parent.get("position"))
    opp_sum = round(sum(v for v in opp_values if v is not None), 4) if any(v is not None for v in opp_values) else None
    return {
        "locale_count": len(children),
        "clicks": clicks_sum,
        "impressions": impr_sum,
        "ctr": ctr,
        "position": position,
        "opportunity_impressions": opp_sum,
    }


def _compute_crawl_totals(parent: dict[str, Any], children: list[dict[str, Any]]) -> dict[str, Any]:
    all_rows = [parent, *children]
    click_values = [_number(item.get("gsc_clicks")) for item in all_rows]
    impr_values = [_number(item.get("gsc_impressions")) for item in all_rows]
    return {
        "locale_count": len(children),
        "gsc_clicks": round(sum(v for v in click_values if v is not None), 4) if any(v is not None for v in click_values) else None,
        "gsc_impressions": round(sum(v for v in impr_values if v is not None), 4) if any(v is not None for v in impr_values) else None,
    }


def _child_sort_key(row: dict[str, Any], *, mode: Literal["seo", "crawl"]) -> tuple[float, float, str]:
    if mode == "crawl":
        impr = _number(row.get("gsc_impressions")) or 0.0
        clicks = _number(row.get("gsc_clicks")) or 0.0
    else:
        impr = _number(row.get("impressions")) or 0.0
        clicks = _number(row.get("clicks")) or 0.0
    return (-impr, -clicks, str(row.get("locale") or ""))


def group_locale_rows(
    rows: list[dict[str, Any]],
    *,
    mode: Literal["seo", "crawl"],
    query_text: str = "",
    search_fn: Callable[[dict[str, Any]], str] | None = None,
) -> list[dict[str, Any]]:
    """Group non-English rows with independent data under matching English canonical rows."""
    has_data = has_independent_seo_data if mode == "seo" else has_independent_crawl_data
    en_rows: list[dict[str, Any]] = []
    en_by_url: dict[str, dict[str, Any]] = {}
    localized_candidates: list[tuple[str, str, dict[str, Any]]] = []

    for row in rows:
        copy = dict(row)
        locale, en_url = resolve_en_canonical(copy)
        row_url = normalize_url(str(copy.get("url") or copy.get("row_key") or ""))
        if not locale:
            en_rows.append(copy)
            if row_url:
                en_by_url[row_url] = copy
        else:
            if has_data(copy):
                copy["locale"] = locale
                localized_candidates.append((locale, en_url, copy))

    children_by_parent: dict[str, list[dict[str, Any]]] = {}
    orphan_localized: list[dict[str, Any]] = []
    for _locale, en_url, child in localized_candidates:
        if en_url and en_url in en_by_url:
            children_by_parent.setdefault(en_url, []).append(child)
        else:
            orphan_localized.append(child)

    grouped: list[dict[str, Any]] = []
    needle = query_text.casefold().strip()

    for parent in en_rows:
        parent_url = normalize_url(str(parent.get("url") or parent.get("row_key") or ""))
        children = sorted(children_by_parent.get(parent_url, []), key=lambda item: _child_sort_key(item, mode=mode))
        if needle and search_fn is not None:
            parent_matches = needle in search_fn(parent)
            if not parent_matches:
                children = [child for child in children if needle in search_fn(child)]
                if not children:
                    continue
        if children:
            parent["locale_children"] = children
            parent["locale_totals"] = (
                _compute_seo_totals(parent, children) if mode == "seo" else _compute_crawl_totals(parent, children)
            )
        grouped.append(parent)

    for orphan in orphan_localized:
        if needle and search_fn is not None and needle not in search_fn(orphan):
            continue
        grouped.append(orphan)

    return grouped
