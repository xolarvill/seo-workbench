import { useEffect, useId, useMemo, useState } from "react";

import { fetchReportAssetText } from "@/api/client";
import { parseJsonBlock } from "./parseRichBlock";
import { RichBlockFallback } from "./RichBlockFallback";
import styles from "./RichChartBlock.module.css";

export type ChartType = "bar" | "horizontal-bar" | "grouped-bar" | "line" | "area" | "slope";

export type ChartSeriesSpec = {
  key: string;
  label?: string;
  color?: string;
};

export type ChartSpec = {
  type?: ChartType;
  src?: string;
  title?: string;
  subtitle?: string;
  unit?: string;
  xKey: string;
  series: ChartSeriesSpec[];
  data?: Array<Record<string, string | number>>;
  height?: number;
};

type Props = {
  raw: string;
  projectId?: string;
  documentPath?: string;
};

const PALETTE = ["#245fce", "#10b981", "#f59e0b", "#3b92f6", "#ef4444", "#101828"];
const VALID_TYPES = new Set<ChartType>(["bar", "horizontal-bar", "grouped-bar", "line", "area", "slope"]);

function formatTick(value: number, unit?: string): string {
  if (unit === "%") return `${Number(value.toFixed(1))}%`;
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function formatFull(value: number, unit?: string): string {
  const formatted = Number.isInteger(value) ? value.toLocaleString("en-US") : value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return unit ? `${formatted}${unit === "%" ? "%" : ` ${unit}`}` : formatted;
}

function niceMax(rawMax: number): number {
  if (rawMax <= 0) return 10;
  const pow = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const norm = rawMax / pow;
  const step = norm <= 1.2 ? 1.2 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return step * pow;
}

function truncateLabel(text: string, max = 18): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function RichChartBlock({ raw, projectId, documentPath }: Props) {
  const gradientPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const parsed = useMemo(() => parseJsonBlock<ChartSpec>(raw), [raw]);
  const spec = parsed.ok ? parsed.value : null;
  const src = spec?.src?.trim() || "";

  const [loadedData, setLoadedData] = useState<Array<Record<string, string | number>> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!spec || !src) {
      setLoadedData(null);
      setLoadError(null);
      setLoading(false);
      return;
    }
    if (!projectId || !documentPath) {
      setLoadError("Chart asset loading requires an active project document.");
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    fetchReportAssetText(projectId, src, documentPath, controller.signal)
      .then((text) => {
        const json = JSON.parse(text) as unknown;
        const rows = Array.isArray(json)
          ? json
          : json && typeof json === "object" && "data" in json && Array.isArray((json as { data: unknown }).data)
            ? (json as { data: unknown[] }).data
            : null;
        if (!rows) throw new Error("Chart JSON asset must be an array or an object with a 'data' array.");
        setLoadedData(rows as Array<Record<string, string | number>>);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(error instanceof Error ? error.message : "Failed to load chart data.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [documentPath, projectId, spec, src]);

  if (!parsed.ok) {
    return <RichBlockFallback kind="chart" error={parsed.error} raw={raw} />;
  }
  const chartType: ChartType = spec?.type || "bar";
  if (!VALID_TYPES.has(chartType)) {
    return <RichBlockFallback kind="chart" error={`Unsupported chart type '${String(spec?.type)}'.`} raw={raw} />;
  }
  if (!spec?.xKey || !Array.isArray(spec?.series) || spec.series.length === 0) {
    return <RichBlockFallback kind="chart" error="Chart specification requires 'xKey' and at least one 'series' entry." raw={raw} />;
  }
  if (!src && !Array.isArray(spec.data)) {
    return <RichBlockFallback kind="chart" error="Chart specification requires either 'data' or 'src'." raw={raw} />;
  }
  if (loadError) {
    return <RichBlockFallback kind="chart" error={loadError} raw={raw} />;
  }

  const data = loadedData || spec.data || [];
  const series = spec.series.map((s, idx) => ({
    key: s.key,
    label: s.label || s.key,
    color: s.color || PALETTE[idx % PALETTE.length],
  }));

  const maxVal = niceMax(
    Math.max(
      0,
      ...data.flatMap((row) => series.map((s) => Math.max(0, Number(row[s.key]) || 0))),
    ),
  );

  const activeRow = hoveredIndex !== null ? data[hoveredIndex] : null;
  const readoutText = activeRow
    ? `${String(activeRow[spec.xKey] ?? "")}: ${series
        .map((s) => `${s.label} ${formatFull(Number(activeRow[s.key]) || 0, spec.unit)}`)
        .join(" · ")}`
    : "Hover or focus a data point for values";

  const width = 680;
  const height = Math.max(220, Math.min(520, spec.height || (chartType === "horizontal-bar" ? Math.max(240, data.length * 38 + 60) : 280)));

  const renderVerticalChart = () => {
    const pad = { top: 18, right: 20, bottom: 44, left: 52 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const ticks = [0, 0.25, 0.5, 0.75, 1];
    const count = Math.max(1, data.length);
    const slotW = plotW / count;
    const yFor = (val: number) => pad.top + plotH - (Math.max(0, val) / maxVal) * plotH;

    return (
      <svg viewBox={`0 0 ${width} ${height}`} className={styles.svg} role="img" aria-label={spec.title || "Chart"}>
        {ticks.map((t) => {
          const val = maxVal * t;
          const y = yFor(val);
          return (
            <g key={t}>
              <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} className={styles.gridLine} />
              <text x={pad.left - 8} y={y + 4} textAnchor="end" className={styles.axisText}>
                {formatTick(val, spec.unit)}
              </text>
            </g>
          );
        })}

        {(chartType === "bar" || chartType === "grouped-bar") &&
          data.map((row, idx) => {
            const xCenter = pad.left + slotW * (idx + 0.5);
            const activeSeries = chartType === "bar" ? [series[0]] : series;
            const groupW = Math.min(slotW * 0.72, activeSeries.length * 36);
            const barW = Math.max(8, (groupW - (activeSeries.length - 1) * 4) / activeSeries.length);
            const startX = xCenter - (barW * activeSeries.length + (activeSeries.length - 1) * 4) / 2;

            return (
              <g
                key={`${String(row[spec.xKey] ?? "")}-${idx}`}
                tabIndex={0}
                onMouseEnter={() => setHoveredIndex(idx)}
                onMouseLeave={() => setHoveredIndex(null)}
                onFocus={() => setHoveredIndex(idx)}
                onBlur={() => setHoveredIndex(null)}
              >
                {activeSeries.map((s, sIdx) => {
                  const v = Math.max(0, Number(row[s.key]) || 0);
                  const barH = (v / maxVal) * plotH;
                  const bx = startX + sIdx * (barW + 4);
                  const by = pad.top + plotH - barH;
                  return (
                    <rect
                      key={s.key}
                      x={bx}
                      y={by}
                      width={barW}
                      height={Math.max(0, barH)}
                      rx={3}
                      fill={s.color}
                      opacity={hoveredIndex === null || hoveredIndex === idx ? 1 : 0.45}
                    />
                  );
                })}
                <text x={xCenter} y={height - 16} textAnchor="middle" className={styles.axisText}>
                  {truncateLabel(String(row[spec.xKey] ?? ""), 16)}
                </text>
              </g>
            );
          })}

        {(chartType === "line" || chartType === "area") && (
          <>
            {series.map((s, sIdx) => {
              const pts = data.map((row, idx) => {
                const x = data.length === 1 ? pad.left + plotW / 2 : pad.left + (idx / (data.length - 1)) * plotW;
                const y = yFor(Number(row[s.key]) || 0);
                return { x, y };
              });
              const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
              const areaPath = `${linePath} L ${pts[pts.length - 1]?.x.toFixed(1) ?? pad.left} ${(pad.top + plotH).toFixed(1)} L ${pts[0]?.x.toFixed(1) ?? pad.left} ${(pad.top + plotH).toFixed(1)} Z`;
              const gradId = `${gradientPrefix}-area-${sIdx}`;
              return (
                <g key={s.key}>
                  {chartType === "area" && pts.length > 0 ? (
                    <>
                      <defs>
                        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={s.color} stopOpacity="0.22" />
                          <stop offset="100%" stopColor={s.color} stopOpacity="0.02" />
                        </linearGradient>
                      </defs>
                      <path d={areaPath} fill={`url(#${gradId})`} />
                    </>
                  ) : null}
                  {pts.length > 1 ? <path d={linePath} fill="none" stroke={s.color} strokeWidth="2.2" /> : null}
                  {pts.map((p, idx) => (
                    <circle
                      key={idx}
                      cx={p.x}
                      cy={p.y}
                      r={hoveredIndex === idx ? 5 : 3.5}
                      fill={s.color}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                  ))}
                </g>
              );
            })}
            {data.map((row, idx) => {
              const x = data.length === 1 ? pad.left + plotW / 2 : pad.left + (idx / (data.length - 1)) * plotW;
              return (
                <g
                  key={idx}
                  tabIndex={0}
                  onMouseEnter={() => setHoveredIndex(idx)}
                  onMouseLeave={() => setHoveredIndex(null)}
                  onFocus={() => setHoveredIndex(idx)}
                  onBlur={() => setHoveredIndex(null)}
                >
                  <rect x={x - slotW / 2} y={pad.top} width={slotW} height={plotH} fill="transparent" />
                  <text x={x} y={height - 16} textAnchor="middle" className={styles.axisText}>
                    {truncateLabel(String(row[spec.xKey] ?? ""), 14)}
                  </text>
                </g>
              );
            })}
          </>
        )}
      </svg>
    );
  };

  const renderHorizontalChart = () => {
    const pad = { top: 14, right: 64, bottom: 26, left: 168 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const rowH = plotH / Math.max(1, data.length);
    const barH = Math.min(22, Math.max(10, rowH * 0.58));
    const s = series[0];

    return (
      <svg viewBox={`0 0 ${width} ${height}`} className={styles.svg} role="img" aria-label={spec.title || "Horizontal bar chart"}>
        {[0, 0.5, 1].map((t) => {
          const val = maxVal * t;
          const x = pad.left + t * plotW;
          return (
            <g key={t}>
              <line x1={x} y1={pad.top} x2={x} y2={pad.top + plotH} className={styles.gridLine} />
              <text x={x} y={height - 8} textAnchor="middle" className={styles.axisText}>
                {formatTick(val, spec.unit)}
              </text>
            </g>
          );
        })}
        {data.map((row, idx) => {
          const v = Math.max(0, Number(row[s.key]) || 0);
          const w = (v / maxVal) * plotW;
          const yCenter = pad.top + rowH * (idx + 0.5);
          return (
            <g
              key={idx}
              tabIndex={0}
              onMouseEnter={() => setHoveredIndex(idx)}
              onMouseLeave={() => setHoveredIndex(null)}
              onFocus={() => setHoveredIndex(idx)}
              onBlur={() => setHoveredIndex(null)}
            >
              <text x={pad.left - 10} y={yCenter + 4} textAnchor="end" className={styles.axisText}>
                {truncateLabel(String(row[spec.xKey] ?? ""), 24)}
              </text>
              <rect
                x={pad.left}
                y={yCenter - barH / 2}
                width={Math.max(2, w)}
                height={barH}
                rx={3}
                fill={s.color}
                opacity={hoveredIndex === null || hoveredIndex === idx ? 1 : 0.45}
              />
              <text x={pad.left + w + 6} y={yCenter + 4} className={styles.valueText}>
                {formatFull(v, spec.unit)}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  const renderSlopeChart = () => {
    const pad = { top: 28, right: 130, bottom: 28, left: 130 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const leftSeries = series[0];
    const rightSeries = series[1] || series[0];
    const yFor = (val: number) => pad.top + plotH - (Math.max(0, val) / maxVal) * plotH;

    return (
      <svg viewBox={`0 0 ${width} ${height}`} className={styles.svg} role="img" aria-label={spec.title || "Slope chart"}>
        <line x1={pad.left} y1={pad.top} x2={pad.left} y2={pad.top + plotH} className={styles.gridLine} />
        <line x1={pad.left + plotW} y1={pad.top} x2={pad.left + plotW} y2={pad.top + plotH} className={styles.gridLine} />
        <text x={pad.left} y={16} textAnchor="middle" className={styles.axisText}>{leftSeries.label}</text>
        <text x={pad.left + plotW} y={16} textAnchor="middle" className={styles.axisText}>{rightSeries.label}</text>

        {data.map((row, idx) => {
          const v1 = Number(row[leftSeries.key]) || 0;
          const v2 = Number(row[rightSeries.key]) || 0;
          const y1 = yFor(v1);
          const y2 = yFor(v2);
          const color = PALETTE[idx % PALETTE.length];
          const label = truncateLabel(String(row[spec.xKey] ?? ""), 15);
          return (
            <g
              key={idx}
              tabIndex={0}
              onMouseEnter={() => setHoveredIndex(idx)}
              onMouseLeave={() => setHoveredIndex(null)}
              onFocus={() => setHoveredIndex(idx)}
              onBlur={() => setHoveredIndex(null)}
              opacity={hoveredIndex === null || hoveredIndex === idx ? 1 : 0.3}
            >
              <line x1={pad.left} y1={y1} x2={pad.left + plotW} y2={y2} stroke={color} strokeWidth="2.2" />
              <circle cx={pad.left} cy={y1} r="4" fill={color} />
              <circle cx={pad.left + plotW} cy={y2} r="4" fill={color} />
              <text x={pad.left - 8} y={y1 + 4} textAnchor="end" className={styles.axisText}>
                {label} ({formatTick(v1, spec.unit)})
              </text>
              <text x={pad.left + plotW + 8} y={y2 + 4} textAnchor="start" className={styles.valueText}>
                {formatTick(v2, spec.unit)}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  return (
    <section className={styles.chart} aria-label={spec.title || "Chart"}>
      {spec.title || spec.subtitle ? (
        <header className={styles.header}>
          {spec.title ? <h3 className={styles.title}>{spec.title}</h3> : null}
          {spec.subtitle ? <p className={styles.subtitle}>{spec.subtitle}</p> : null}
        </header>
      ) : null}
      <div className={styles.legendBar}>
        {series.length > 1 ? (
          <div className={styles.legend}>
            {series.map((s) => (
              <span key={s.key} className={styles.legendItem}>
                <span className={styles.swatch} style={{ backgroundColor: s.color }} />
                <span>{s.label}</span>
              </span>
            ))}
          </div>
        ) : null}
        <div className={styles.readout}>{readoutText}</div>
      </div>
      <div className={styles.body}>
        {loading ? (
          <div className={styles.loading}>Loading chart data...</div>
        ) : data.length === 0 ? (
          <div className={styles.loading}>No data points.</div>
        ) : chartType === "horizontal-bar" ? (
          renderHorizontalChart()
        ) : chartType === "slope" ? (
          renderSlopeChart()
        ) : (
          renderVerticalChart()
        )}
      </div>
    </section>
  );
}
