import { Plus, Settings2 } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import type { GeoCompetitorRank, GeoMetricsView, GeoRate } from "../../api/types";
import { StatusPill } from "../../components/StatusPill";
import { cn } from "../../lib/utils";
import styles from "./GeoMetricsView.module.css";

type Props = {
  metrics: GeoMetricsView | null;
  loading: boolean;
  error: string | null;
  saving?: boolean;
  onOpenSettings: () => void;
  onAddCompetitor?: (name: string) => Promise<boolean>;
};

const DEFAULT_VISIBLE_BRANDS = 8;

function fmtPct(rate: GeoRate) {
  return rate.rate === null ? "—" : `${Math.round(rate.rate * 100)}%`;
}

function fmtRateCell(rate: GeoRate) {
  return rate.rate === null ? "—" : `${Math.round(rate.rate * 100)}% (${rate.count}/${rate.denominator})`;
}

function shortEngineLabel(label: string) {
  if (/chatgpt/i.test(label)) return "ChatGPT";
  if (/google ai overview/i.test(label)) return "AI Overviews";
  if (/google ai mode/i.test(label)) return "AI Mode";
  if (/perplexity/i.test(label)) return "Perplexity";
  if (/copilot/i.test(label)) return "Copilot";
  if (/gemini/i.test(label)) return "Gemini";
  if (/claude/i.test(label)) return "Claude";
  return label.length > 12 ? `${label.slice(0, 11)}…` : label;
}

function brandMonogram(name: string) {
  const cleaned = name.replace(/^www\./i, "").trim();
  return (cleaned[0] || "?").toUpperCase();
}

function apexLabel(host: string) {
  return host.replace(/^www\./i, "").split(".")[0]?.toLowerCase() ?? "";
}

function heatTierClass(pct: number) {
  if (pct <= 0) return styles.heatT0;
  if (pct < 25) return styles.heatT1;
  if (pct < 50) return styles.heatT2;
  if (pct < 75) return styles.heatT3;
  return styles.heatT4;
}

function RateBarCell({ rate }: { rate: GeoRate }) {
  if (rate.rate === null) {
    return <span className={styles.monoCell}>—</span>;
  }
  const pct = Math.round(rate.rate * 100);
  return (
    <div className={styles.targetRateWrap}>
      <span className={styles.miniTrack} aria-hidden="true">
        <span className={styles.miniFill} style={{ width: `${Math.max(4, pct)}%` }} />
      </span>
      <span className={styles.monoCell}>{fmtRateCell(rate)}</span>
    </div>
  );
}

export function GeoMetricsPanel({
  metrics,
  loading,
  error,
  saving = false,
  onOpenSettings,
  onAddCompetitor,
}: Props) {
  const [citationFilter, setCitationFilter] = useState<"all" | "owned" | "third_party">("all");
  const [selectedDomain, setSelectedDomain] = useState<string | null>(null);
  const [selectedEngineId, setSelectedEngineId] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"exposure" | "missed">("exposure");
  const [showAllBrands, setShowAllBrands] = useState(false);

  const suggestedCompetitors = useMemo(() => {
    if (!metrics) return [];
    const tracked = new Set(
      [metrics.grounding.brand, ...metrics.grounding.competitors]
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean),
    );
    return metrics.cited_domains
      .filter((domain) => {
        if (domain.owned) return false;
        const hostLower = domain.host.toLowerCase();
        const apex = apexLabel(hostLower);
        return !tracked.has(hostLower) && (!apex || !tracked.has(apex));
      })
      .slice(0, 6);
  }, [metrics]);

  if (error) return <p className={styles.error} role="alert">{error}</p>;
  if (!metrics) {
    return (
      <div className={styles.loadingState}>
        {loading ? "Computing GEO indicators…" : "No metrics available."}
      </div>
    );
  }

  const neutral = metrics.neutral;
  const branded = metrics.branded;

  const mentionMetric = neutral.mention_rate.denominator > 0
    ? {
        value: fmtPct(neutral.mention_rate),
        rate: neutral.mention_rate.rate,
        sub: `${neutral.mention_rate.count}/${neutral.mention_rate.denominator} neutral`,
      }
    : metrics.grounding.brand && neutral.text_mention_rate.denominator > 0
      ? {
          value: fmtPct(neutral.text_mention_rate),
          rate: neutral.text_mention_rate.rate,
          sub: `${neutral.text_mention_rate.count}/${neutral.text_mention_rate.denominator} text`,
        }
      : { value: "—", rate: null, sub: "0 assessed" };

  const citedMetric = neutral.citation_rate.denominator > 0
    ? {
        value: fmtPct(neutral.citation_rate),
        rate: neutral.citation_rate.rate,
        sub: `${neutral.citation_rate.count}/${neutral.citation_rate.denominator} neutral`,
      }
    : metrics.grounding.owned_host && neutral.owned_url_citation_rate.denominator > 0
      ? {
          value: fmtPct(neutral.owned_url_citation_rate),
          rate: neutral.owned_url_citation_rate.rate,
          sub: `${neutral.owned_url_citation_rate.count}/${neutral.owned_url_citation_rate.denominator} URLs`,
        }
      : { value: "—", rate: null, sub: "0 assessed" };

  const activeEngine = selectedEngineId === "all"
    ? null
    : metrics.by_engine.find((engine) => engine.id === selectedEngineId) ?? null;

  const rowExposure = (row: GeoCompetitorRank) => {
    if (activeEngine) {
      const denom = activeEngine.neutral.answered_cells;
      const count = row.engines?.[activeEngine.id] ?? 0;
      return {
        count,
        denominator: denom,
        rate: denom > 0 ? count / denom : null,
      };
    }
    return {
      count: row.mentions,
      denominator: row.denominator,
      rate: row.exposure_rate,
    };
  };

  const sortedRanking = [...metrics.competitor_ranking].sort((a, b) => {
    if (sortBy === "missed") {
      if (a.is_brand !== b.is_brand && a.missed_by_brand === b.missed_by_brand) {
        return a.is_brand ? -1 : 1;
      }
      if (b.missed_by_brand !== a.missed_by_brand) return b.missed_by_brand - a.missed_by_brand;
    }
    const ae = rowExposure(a);
    const be = rowExposure(b);
    if (be.count !== ae.count) return be.count - ae.count;
    if (a.is_brand !== b.is_brand) return a.is_brand ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  const visibleRanking = (() => {
    if (showAllBrands || sortedRanking.length <= DEFAULT_VISIBLE_BRANDS) return sortedRanking;
    const head = sortedRanking.slice(0, DEFAULT_VISIBLE_BRANDS);
    if (head.some((row) => row.is_brand)) return head;
    const brandRow = sortedRanking.find((row) => row.is_brand);
    return brandRow ? [...head.slice(0, DEFAULT_VISIBLE_BRANDS - 1), brandRow] : head;
  })();

  const visiblePages = metrics.cited_pages.filter((page) => {
    if (citationFilter === "owned" && !page.owned) return false;
    if (citationFilter === "third_party" && page.owned) return false;
    if (selectedDomain && page.host !== selectedDomain) return false;
    return true;
  });

  const maxCitations = Math.max(1, ...visiblePages.map((page) => page.citations));

  const kpiCards = [
    {
      label: "Coverage",
      value: fmtPct(neutral.coverage),
      sub: `${neutral.observed_cells}/${neutral.cells} neutral cells`,
      rate: neutral.coverage.rate,
    },
    {
      label: "Mention / exposure",
      value: mentionMetric.value,
      sub: mentionMetric.sub,
      rate: mentionMetric.rate,
    },
    {
      label: "Recommendation",
      value: fmtPct(neutral.recommendation_rate),
      sub: `${neutral.recommendation_rate.count}/${neutral.recommendation_rate.denominator} neutral`,
      rate: neutral.recommendation_rate.rate,
    },
    {
      label: "Owned citation",
      value: citedMetric.value,
      sub: `${citedMetric.sub}${neutral.owned_url_citation_rate.denominator ? ` · ${neutral.owned_url_citation_rate.count} URL hits` : ""}`,
      rate: citedMetric.rate,
    },
  ];

  const hasRibbon = Boolean(
    branded.questions || neutral.cited_not_mentioned || neutral.up_for_grabs || metrics.all.signed_in_cells,
  );

  return (
    <div className={styles.metricsWrap}>
      <div className={styles.kpiStrip} role="region" aria-label="Neutral visibility indicators">
        {kpiCards.map((card) => (
          <div key={card.label} className={styles.kpiCell}>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
            <small>{card.sub}</small>
            <span className={styles.kpiBarTrack} aria-hidden="true">
              {card.rate !== null ? (
                <span className={styles.kpiBarFill} style={{ width: `${Math.round(card.rate * 100)}%` }} />
              ) : null}
            </span>
          </div>
        ))}
      </div>

      {hasRibbon ? (
        <div className={styles.metricsRibbon}>
          {branded.questions ? (
            <span>
              Branded ({branded.questions}): <b>{fmtRateCell(branded.mention_rate)}</b> mention ·{" "}
              <b>{fmtRateCell(branded.citation_rate)}</b> cited
            </span>
          ) : null}
          {neutral.cited_not_mentioned ? (
            <span>
              Cited without name: <b>{neutral.cited_not_mentioned}</b>
            </span>
          ) : null}
          {neutral.up_for_grabs ? (
            <span>
              Up for grabs: <b>{neutral.up_for_grabs}</b>
            </span>
          ) : null}
          {metrics.all.signed_in_cells ? (
            <span className={styles.ribbonWarn}>
              Signed-in captures: <b>{metrics.all.signed_in_cells}</b>
            </span>
          ) : null}
        </div>
      ) : null}

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div className={styles.cardHeadLeft}>
            <h3>Competitor exposure ranking</h3>
            <span className={styles.cardSub}>
              {activeEngine
                ? `${activeEngine.label} · ${activeEngine.neutral.answered_cells} neutral answered`
                : `Neutral prompts · ${neutral.answered_cells} answered cells`}
            </span>
          </div>
          <div className={styles.cardHeadControls}>
            {metrics.by_engine.length > 1 ? (
              <select
                aria-label="Filter competitor matrix by AI target"
                className={styles.compactSelect}
                value={selectedEngineId}
                onChange={(event) => setSelectedEngineId(event.target.value)}
              >
                <option value="all">All AI targets ({metrics.by_engine.length})</option>
                {metrics.by_engine.map((engine) => (
                  <option key={engine.id} value={engine.id}>
                    {engine.label}
                  </option>
                ))}
              </select>
            ) : null}
            {metrics.competitor_ranking.length > 1 ? (
              <div className={styles.segmented} role="group" aria-label="Sort competitor ranking">
                <button
                  type="button"
                  aria-pressed={sortBy === "exposure"}
                  onClick={() => setSortBy("exposure")}
                >
                  Exposure
                </button>
                <button
                  type="button"
                  aria-pressed={sortBy === "missed"}
                  onClick={() => setSortBy("missed")}
                >
                  Missed by us
                </button>
              </div>
            ) : null}
            <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 px-2.5 text-[11px]" onClick={onOpenSettings}>
              <Settings2 aria-hidden="true" size={13} />
              {metrics.grounding.competitors.length ? "Manage competitors" : "Add competitors in Sheet settings"}
            </Button>
          </div>
        </div>

        {visibleRanking.length ? (
          <>
            <div className={styles.tableScroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Brand</th>
                    <th>{activeEngine ? `${shortEngineLabel(activeEngine.label)} exposure` : "Exposure"}</th>
                    <th className={styles.numTh}>Missed by us</th>
                    {metrics.by_engine.map((engine) => (
                      <th key={engine.id} className={styles.heatTh} title={engine.label}>
                        {shortEngineLabel(engine.label)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleRanking.map((row, idx) => {
                    const exp = rowExposure(row);
                    const expPct = exp.rate === null ? null : Math.round(exp.rate * 100);
                    const displayRank = activeEngine || sortBy === "missed" ? idx + 1 : row.rank ?? idx + 1;
                    return (
                      <tr key={row.name} className={row.is_brand ? styles.brandRow : undefined}>
                        <td className={styles.rankCell}>{exp.denominator > 0 ? displayRank : "—"}</td>
                        <td>
                          <div className={styles.brandCell}>
                            <span className={cn(styles.monogram, row.is_brand && styles.monogramBrand)} aria-hidden="true">
                              {brandMonogram(row.name)}
                            </span>
                            <span className={styles.brandName}>{row.name}</span>
                            {row.is_brand ? <span className={styles.youBadge}>You</span> : null}
                          </div>
                        </td>
                        <td className={styles.exposureCell}>
                          <div className={styles.exposureWrap}>
                            <span className={styles.progressTrack} aria-hidden="true">
                              {expPct !== null ? (
                                <span className={styles.progressFill} style={{ width: `${Math.max(expPct > 0 ? 3 : 0, expPct)}%` }} />
                              ) : null}
                            </span>
                            <span className={styles.exposurePct}>{expPct === null ? "—" : `${expPct}%`}</span>
                            <span className={styles.exposureRatio}>
                              {exp.count}/{exp.denominator}
                            </span>
                          </div>
                        </td>
                        <td className={styles.missedCell}>
                          {row.is_brand ? (
                            "—"
                          ) : row.missed_by_brand > 0 ? (
                            <span className={styles.missedBadge}>{row.missed_by_brand}</span>
                          ) : (
                            <span className={styles.monoCell}>0</span>
                          )}
                        </td>
                        {metrics.by_engine.map((engine) => {
                          const answered = engine.neutral.answered_cells;
                          const hits = row.engines?.[engine.id] ?? 0;
                          if (answered === 0) {
                            return (
                              <td key={engine.id} className={styles.heatCell}>
                                <span className={styles.heatUnobserved} title={`${engine.label}: Not observed`}>
                                  —
                                </span>
                              </td>
                            );
                          }
                          const pct = Math.round((hits / answered) * 100);
                          return (
                            <td key={engine.id} className={styles.heatCell}>
                              <span
                                className={cn(styles.heatPill, heatTierClass(pct))}
                                title={`${row.name} on ${engine.label}: ${hits}/${answered} (${pct}%)`}
                              >
                                {pct}%
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {sortedRanking.length > DEFAULT_VISIBLE_BRANDS ? (
              <div className={styles.tableToggleBar}>
                <span className={styles.cardSub}>
                  Showing {visibleRanking.length} of {sortedRanking.length} tracked brands
                </span>
                <button
                  type="button"
                  className={styles.tableToggleBtn}
                  onClick={() => setShowAllBrands((prev) => !prev)}
                >
                  {showAllBrands ? `Show top ${DEFAULT_VISIBLE_BRANDS}` : `Show all ${sortedRanking.length} tracked brands`}
                </button>
              </div>
            ) : null}
          </>
        ) : (
          <p className={styles.emptyMetrics}>Set grounding brand &amp; competitors to track exposure.</p>
        )}

        {suggestedCompetitors.length ? (
          <div className={styles.suggestedWrap}>
            <div className={styles.suggestedHead}>
              <h4>Suggested competitors</h4>
              <span>Other sites AI answers cite most for your prompts</span>
            </div>
            <ul className={styles.suggestedList}>
              {suggestedCompetitors.map((domain) => (
                <li key={domain.host} className={styles.suggestedRow}>
                  <div className={styles.suggestedHost}>
                    <span className={styles.monogram} aria-hidden="true">
                      {brandMonogram(domain.host)}
                    </span>
                    <strong>{domain.host}</strong>
                  </div>
                  <div className={styles.suggestedRight}>
                    <span className={styles.suggestedCount}>
                      Cited in {domain.citations} {domain.citations === 1 ? "answer" : "answers"}
                    </span>
                    {onAddCompetitor ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 gap-1 px-2.5 text-[11px]"
                        disabled={saving}
                        aria-label={`Add ${domain.host} as competitor`}
                        onClick={() => void onAddCompetitor(domain.host)}
                      >
                        <Plus aria-hidden="true" size={12} />
                        Add
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div className={styles.cardHeadLeft}>
            <h3>By AI target</h3>
            <span className={styles.cardSub}>neutral</span>
          </div>
        </div>
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Target</th>
                <th>Observed</th>
                <th>Mention</th>
                <th>Recommend</th>
                <th>Cited</th>
              </tr>
            </thead>
            <tbody>
              {metrics.by_engine.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className={styles.brandCell}>
                      <span className={styles.monogram} aria-hidden="true">
                        {brandMonogram(item.label)}
                      </span>
                      <span className={styles.brandName}>{item.label}</span>
                    </div>
                  </td>
                  <td className={styles.targetRateCell}>
                    <div className={styles.targetRateWrap}>
                      <span className={styles.miniTrack} aria-hidden="true">
                        {item.neutral.cells > 0 ? (
                          <span
                            className={styles.miniFill}
                            style={{ width: `${Math.round((item.neutral.observed_cells / item.neutral.cells) * 100)}%` }}
                          />
                        ) : null}
                      </span>
                      <span className={styles.monoCell}>
                        {item.neutral.observed_cells}/{item.neutral.cells}
                      </span>
                    </div>
                  </td>
                  <td className={styles.targetRateCell}>
                    <RateBarCell rate={item.neutral.mention_rate} />
                  </td>
                  <td className={styles.targetRateCell}>
                    <RateBarCell rate={item.neutral.recommendation_rate} />
                  </td>
                  <td className={styles.targetRateCell}>
                    <RateBarCell rate={item.neutral.citation_rate} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div className={styles.cardHeadLeft}>
            <h3>Cited pages</h3>
            <span className={styles.cardSub}>{visiblePages.length} URLs</span>
          </div>
          <div className={styles.segmented} role="group" aria-label="Cited page scope">
            {(
              [
                ["all", "All"],
                ["owned", "Owned"],
                ["third_party", "Third-party"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={citationFilter === key}
                onClick={() => setCitationFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {metrics.cited_domains.length ? (
          <div className={styles.domainPills}>
            <span className={styles.domainPillLabel}>Top domains</span>
            {metrics.cited_domains.slice(0, 8).map((item) => {
              const active = selectedDomain === item.host;
              return (
                <button
                  key={item.host}
                  type="button"
                  className={styles.domainPill}
                  aria-pressed={active}
                  onClick={() => setSelectedDomain(active ? null : item.host)}
                >
                  <span className={cn(styles.domainDot, item.owned && styles.domainDotOwned)} aria-hidden="true" />
                  <span>{item.host}</span>
                  <span>({item.citations}×)</span>
                </button>
              );
            })}
          </div>
        ) : null}

        {visiblePages.length ? (
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Page</th>
                  <th>Scope</th>
                  <th>Citations</th>
                  <th className={styles.numTh}>Questions</th>
                  <th className={styles.numTh}>Targets</th>
                </tr>
              </thead>
              <tbody>
                {visiblePages.map((page) => (
                  <tr key={page.url}>
                    <td className={styles.urlCell}>
                      <a href={page.url} target="_blank" rel="noreferrer" title={page.url}>
                        {page.url}
                      </a>
                    </td>
                    <td>
                      <StatusPill value={page.owned ? "owned" : "third-party"} tone={page.owned ? "info" : "neutral"} />
                    </td>
                    <td>
                      <div className={styles.citationCountWrap}>
                        <span className={styles.miniTrack} aria-hidden="true">
                          <span
                            className={styles.miniFill}
                            style={{ width: `${Math.round((page.citations / maxCitations) * 100)}%` }}
                          />
                        </span>
                        <span className={styles.monoCell}>{page.citations}</span>
                      </div>
                    </td>
                    <td className={cn(styles.monoCell, styles.numTh)}>{page.questions}</td>
                    <td className={cn(styles.monoCell, styles.numTh)}>{page.engines}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={styles.emptyMetrics}>No citations recorded in this scope yet.</p>
        )}
      </section>
    </div>
  );
}
