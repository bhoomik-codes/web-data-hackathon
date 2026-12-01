"use client";

import { useEffect, useRef, useState } from "react";
import { graphic, init, use, type EChartsCoreOption } from "echarts/core";
import { CustomChart, LineChart, ScatterChart } from "echarts/charts";
import { AriaComponent, DataZoomComponent, GridComponent, MarkLineComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { CustomSeriesRenderItem } from "echarts";

use([AriaComponent, CanvasRenderer, CustomChart, DataZoomComponent, GridComponent, LineChart, MarkLineComponent, ScatterChart, TooltipComponent]);

export type HistoricalPoint = {
  period: string; value: number; amount?: string; quality: string; sources: number[]; quote: string;
};
export type HistoricalSeries = {
  kind: string; label: string; unit: string; scope: string; observations: HistoricalPoint[];
  estimated?: { method: string; sample_count: number; interval?: string | null; explanation?: string;
    samples: { date: string; value: number; lower: number | null; upper: number | null }[] } | null;
  insights: { detail: string; period?: string | null; source: number; quote: string }[];
};
type Source = { id: number; url: string; title: string; publisher?: string };
type FundingPoint = { date: string; amount: number; cumulative: number; label: string; sources: number[] };
type ChartTooltip = { seriesName: string; data: [number, number, string, number?, number?] };
type Milestone = { period: string; label: string; source: number };
type View = "reported" | "estimated" | "combined";
type Calendar = "month" | "quarter" | "year";

const formatNumber = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const compactNumber = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const signedPercent = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1, signDisplay: "exceptZero" });
const monthLabel = new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" });
const copperFill = new graphic.LinearGradient(0, 0, 0, 1, [
  { offset: 0, color: "rgba(232, 134, 80, .25)" }, { offset: 1, color: "rgba(232, 134, 80, .02)" },
]);

function compactValue(value: number, unit: string) {
  const magnitude = Math.abs(value);
  if (unit === "USD" || unit === "INR") {
    const prefix = (value < 0 ? "−" : "") + (unit === "USD" ? "$" : "₹");
    if (unit === "USD") return prefix + compactNumber.format(magnitude);
    for (const [threshold, suffix] of [[10_000_000, "Cr"], [100_000, "L"], [1_000, "K"]] as const) {
      if (magnitude >= threshold) return prefix + formatNumber.format(magnitude / threshold) + suffix;
    }
    return prefix + formatNumber.format(magnitude);
  }
  return unit === "%" ? formatNumber.format(value) + "%" : compactNumber.format(value);
}
function calendarDate(time: number, calendar: Calendar) {
  const date = new Date(time);
  if (calendar === "year") return String(date.getUTCFullYear());
  if (calendar === "quarter") return `Q${Math.floor(date.getUTCMonth() / 3) + 1} ${date.getUTCFullYear()}`;
  return monthLabel.format(date);
}

function end(period: string) {
  if (period.length === 4) return period + "-12-31";
  if (period.length === 7) return new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5)), 0)).toISOString().slice(0, 10);
  return period;
}
function start(period: string) {
  return period.length === 4 ? period + "-01-01" : period.length === 7 ? period + "-01" : period;
}
function inRange(period: string, from: string, to: string) {
  return (!from || end(period) >= from) && (!to || start(period) <= to);
}
function format(value: number, unit: string) {
  return formatNumber.format(value) + (unit === "%" ? "%" : " " + unit);
}
function cite(ids: number[], sources: Map<number, Source>) {
  return ids.flatMap(id => {
    const source = sources.get(id);
    return source ? [<a key={id} href={source.url} rel="noreferrer">{source.publisher || source.title}</a>] : [];
  }).map((link, i) => <span key={link.key}>{i > 0 && " · "}{link}</span>);
}

function TimelineChart({ option, label }: { option: EChartsCoreOption; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const styles = getComputedStyle(element);
    const color = (name: string) => styles.getPropertyValue(name).trim();
    const instance = init(element, {
      color: [color("--accent"), "#FFC08A"],
      textStyle: { color: color("--ink") },
      axisPointer: { lineStyle: { color: color("--control") } },
      timeAxis: { axisLabel: { color: color("--muted") }, axisLine: { lineStyle: { color: color("--control") } } },
      valueAxis: { axisLabel: { color: color("--muted") }, splitLine: { lineStyle: { color: color("--line") } } },
    });
    instance.setOption({
      ...option, animation: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      animationDuration: 450, animationDurationUpdate: 300, backgroundColor: "transparent",
      grid: { left: 66, right: 24, bottom: 62, top: 28 },
      dataZoom: [{ type: "inside", filterMode: "none" }, { type: "slider", height: 20, bottom: 12, filterMode: "none",
        textStyle: { color: color("--muted") }, borderColor: color("--line") }],
      aria: { enabled: true, decal: { show: false }, label: { description: label } },
      tooltip: { ...(option.tooltip as Record<string, unknown>), renderMode: "richText", backgroundColor: color("--surface"),
        borderColor: color("--control"), textStyle: { color: color("--ink") } },
    });
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(element);
    return () => {
      observer.disconnect();
      instance.dispose();
    };
  }, [label, option]);
  return <div ref={host} className="historical-chart" role="img" aria-label={label} />;
}

const axes = (unit: string, calendar?: Calendar) => ({
  xAxis: {
    type: "time", boundaryGap: ["3%", "3%"],
    ...(calendar ? { minInterval: ({ month: 28, quarter: 85, year: 350 })[calendar] * 86_400_000,
      axisLabel: { formatter: (value: number) => calendarDate(value, calendar), hideOverlap: true } } : {}),
  },
  yAxis: { type: "value", name: unit, scale: true, axisLabel: { formatter: (value: number) => compactValue(value, unit) } },
});

const intervalSegment: CustomSeriesRenderItem = (_, api) => {
  const points = [[0, 1], [3, 4], [3, 5], [0, 2]].map(([x, y]) => api.coord([api.value(x), api.value(y)]));
  return { type: "polygon", shape: { points }, style: { fill: "rgba(232, 134, 80, 0.19)" } };
};

export function HistoricalPerformance({ series, sources, from, to, milestones = [] }: {
  series: HistoricalSeries[]; sources: Map<number, Source>; from: string; to: string; milestones?: Milestone[];
}) {
  const [selected, setSelected] = useState(0);
  const [view, setView] = useState<View>("combined");
  const [calendar, setCalendar] = useState<Calendar>("month");
  const active = series[selected] ?? series[0];
  if (!active) return null;
  const observed = active.observations.filter(point => inRange(point.period, from, to));
  const reported = observed.filter(point => point.quality === "reported");
  const modeled = view !== "reported" && active.estimated
    ? active.estimated.samples.filter(point => inRange(point.date, from, to)) : [];
  const emphasizeEstimate = view === "estimated" && modeled.length > 0;
  const byPeriod = new Map<string, HistoricalPoint[]>();
  for (const point of reported) {
    const points = byPeriod.get(point.period) ?? [];
    points.push(point);
    byPeriod.set(point.period, points);
  }
  const timeline = [...byPeriod.entries()].sort(([a], [b]) => end(a).localeCompare(end(b)));
  const unambiguous = timeline.flatMap(([, points]) => points.length === 1 ? points : []);
  const first = timeline[0]?.[1];
  const latest = timeline.at(-1)?.[1];
  const firstValue = first?.length === 1 ? first[0] : undefined;
  const lastValue = latest?.length === 1 ? latest[0] : undefined;
  const elapsed = firstValue && lastValue ? (Date.parse(end(lastValue.period)) - Date.parse(end(firstValue.period))) / 86_400_000 : 0;
  const comparableEndpoints = Boolean(!active.kind.endsWith("_min") && firstValue && lastValue && firstValue.period.length === lastValue.period.length
    && (active.kind !== "revenue" && active.kind !== "profit" || active.scope !== "reported period"));
  const growth = comparableEndpoints && elapsed > 0 && firstValue && lastValue
    ? active.unit === "%" ? lastValue.value - firstValue.value
      : firstValue.value > 0 ? (lastValue.value / firstValue.value - 1) * 100 : null
    : null;
  const annualized = comparableEndpoints && elapsed >= 90 && firstValue && lastValue && firstValue.value > 0 && lastValue.value > 0
    && !["%", "stores", "offices", "open roles"].includes(active.unit)
    ? (Math.pow(lastValue.value / firstValue.value, 365.2425 / elapsed) - 1) * 100 : null;
  const startDate = unambiguous[0]?.period;
  const endDate = unambiguous.at(-1)?.period;
  const shownMilestones = startDate && endDate ? milestones.filter(item =>
    end(item.period) >= end(startDate) && end(item.period) <= end(endDate) && inRange(item.period, from, to)).slice(0, 6) : [];
  const band = modeled.flatMap((row, index) => {
    const next = modeled[index + 1];
    return row.lower !== null && row.upper !== null && next?.lower != null && next.upper != null
      ? [[Date.parse(row.date), row.lower, row.upper, Date.parse(next.date), next.lower, next.upper]] : [];
  });
  const option: EChartsCoreOption = {
    ...axes(active.unit, calendar),
    tooltip: {
      trigger: "axis", axisPointer: { type: "cross" },
      formatter: (input: ChartTooltip | ChartTooltip[]) =>
        (Array.isArray(input) ? input : [input])
          .filter(point => !["Confidence band", "Visual connector"].includes(point.seriesName))
          .map(({ seriesName, data }) => `${seriesName} · ${data[2]}\n${format(data[1], active.unit)}` +
            (data[3] !== undefined && data[4] !== undefined
              ? `\n95% mean interval: ${format(data[3], active.unit)} to ${format(data[4], active.unit)}` : "")
          ).join("\n\n"),
    },
    series: [
      ...(band.length ? [{ name: "Confidence band", type: "custom", renderItem: intervalSegment, data: band, silent: true,
        tooltip: { show: false }, clip: true, encode: { x: [0, 3], y: [1, 2, 4, 5] } }] : []),
      ...(timeline.length > 1 ? [{ name: "Visual connector", type: "line",
        showSymbol: false, connectNulls: false, silent: true, z: 1, encode: { x: 0, y: 1 },
        lineStyle: { width: emphasizeEstimate ? 1.5 : 2, color: "#E88650", opacity: emphasizeEstimate ? .55 : 1 },
        tooltip: { show: false }, ...(!emphasizeEstimate && { areaStyle: { color: copperFill, origin: "start" } }),
        data: timeline.map(([period, points]) => [Date.parse(end(period)), points.length === 1 ? points[0].value : null]),
      }] : []),
      ...(modeled.length ? [{ name: "Estimated scenario", type: "line", showSymbol: false, z: 2, encode: { x: 0, y: 1 },
        lineStyle: { type: "dashed", width: 2.5, color: "#FFC08A" },
        data: modeled.map(point => [Date.parse(point.date), point.value, point.date, point.lower ?? undefined, point.upper ?? undefined]),
      }] : []),
      { name: "Reported observation", type: "scatter", symbolSize: 11, z: 4, encode: { x: 0, y: 1 },
        itemStyle: { color: "#E88650", opacity: 1, borderColor: "#FFF4E8", borderWidth: 1.5 },
        data: reported.map(point => [Date.parse(end(point.period)), point.value, point.period]),
        markLine: { silent: true, symbol: "none", label: { show: false }, tooltip: { show: false },
          lineStyle: { color: "#FFC08A", type: "dotted", opacity: .6 },
          data: shownMilestones.map(item => ({ name: item.label, xAxis: Date.parse(end(item.period)) })) },
      },
    ],
  };
  return <section className="analytics-panel historical-performance" aria-labelledby="performance-history-heading">
    <h3 id="performance-history-heading">Historical performance</h3>
    <div className="analytics-controls">
      <label>Performance metric<select value={selected} onChange={event => setSelected(Number(event.target.value))}>
        {series.map((item, index) => <option key={item.kind + item.unit + item.scope} value={index}>
          {item.label} · {item.unit}{item.scope !== "reported" ? ` · ${item.scope}` : ""}
        </option>)}
      </select></label>
      <label>Timeline scale<select value={calendar} onChange={event => setCalendar(event.target.value as Calendar)}>
        <option value="month">Monthly</option><option value="quarter">Quarterly</option><option value="year">Yearly</option>
      </select></label>
      <div className="historical-modes" role="group" aria-label="Performance view">
        {([["reported", "Reported Data"], ["estimated", "Estimated Trend"], ["combined", "Combined"]] as const)
          .map(([mode, label]) => <button key={mode} type="button" className="button-secondary"
            aria-pressed={view === mode} onClick={() => setView(mode)}>{label}</button>)}
      </div>
    </div>
    <dl className="historical-stats">
      <div><dt>Latest reported</dt><dd>{lastValue ? compactValue(lastValue.value, active.unit)
        : latest && latest.length > 1 ? "Conflicting" : "Unavailable"}</dd></div>
      <div><dt>Change across observations</dt><dd>{growth === null ? "Unavailable" : signedPercent.format(growth) + (active.unit === "%" ? " pp" : "%")}</dd></div>
      <div><dt>Annualized compound change</dt><dd>{annualized === null || !Number.isFinite(annualized)
        ? "Unavailable" : signedPercent.format(annualized) + "%"}</dd></div>
      <div><dt>Reporting period</dt><dd>{timeline.length > 1 ? `${timeline[0][0]} to ${timeline.at(-1)?.[0]}`
        : timeline[0]?.[0] ?? "Unavailable"}</dd></div>
    </dl>
    {timeline.length > 1 && <p className="analytics-muted">The solid line is a visual connector between reported observations.</p>}
    {view !== "reported" && !modeled.length && !!reported.length && <p role="status">No mathematical scenario is available for these observations.</p>}
    {!!modeled.length && <p className="analytics-muted">{active.estimated?.method}. {active.estimated?.explanation}{" "}
      The dashed line represents a mathematical scenario within the observed dates.</p>}
    {!!reported.length || !!modeled.length
      ? <TimelineChart option={option} label={`${active.label} history in ${active.unit}. Reported observations and historical scenarios.`} />
      : <p className="analytics-muted">No reported observations in this period.</p>}
    {observed.some(point => point.period.length < 10) && <p className="analytics-muted">Month- and year-only observations sit at the end of their reported period. Their original precision appears in the tooltip and sources.</p>}
    {!!shownMilestones.length && <details>
      <summary>Annotated business milestones</summary>
      <ul className="analytics-data">{shownMilestones.map((item, index) => <li key={index}>
        {item.period} · {item.label} · {cite([item.source], sources)}
      </li>)}</ul>
    </details>}
    {observed.length > 0 && <details>
      <summary>Observations and source links</summary>
      <ul className="analytics-data">{observed.map((point, index) => <li key={index}>
        <strong>{point.period}</strong> · {point.amount || format(point.value, active.unit)}
        {point.quality !== "reported" && ` · Source ${point.quality}`} · {cite(point.sources, sources)}
        {point.quote && <p className="analytics-muted">{point.quote}</p>}
      </li>)}</ul>
    </details>}
    {active.insights.filter(item => !item.period || inRange(item.period, from, to)).map((item, index) => <p key={index} className="analytics-insight">
      <strong>AI analysis</strong> {item.detail} · {cite([item.source], sources)}
    </p>)}
  </section>;
}

export function FactualCumulativeFunding({ points, unit, sources }: {
  points: FundingPoint[]; unit: string; sources: Map<number, Source>;
}) {
  if (!points.length) return <article className="analytics-panel">
    <h3>Cumulative disclosed funding</h3><p className="analytics-muted">
      No disclosed closing or announcement dates with amounts in this range. Coarse dates and coverage-only records remain in the funding timeline.
    </p>
  </article>;
  const option: EChartsCoreOption = {
    ...axes(unit),
    tooltip: { trigger: "axis", formatter: (input: ChartTooltip | ChartTooltip[]) => {
      const item = Array.isArray(input) ? input[0] : input;
      return `${item.data[2]}\nCumulative disclosed: ${format(item.data[1], unit)}`;
    } },
    series: [{ name: "Cumulative disclosed", type: "line", step: "end", symbolSize: 8, showSymbol: true,
      areaStyle: { opacity: .13 }, encode: { x: 0, y: 1 }, lineStyle: { width: 2 },
      data: points.map(point => [Date.parse(point.date), point.cumulative, point.date]) }],
  };
  return <article className="analytics-panel">
    <h3>Cumulative disclosed funding</h3>
    <p className="analytics-muted">Only disclosed closing or announcement days with amounts. Cumulative totals include earlier qualifying rounds.</p>
    <TimelineChart option={option} label={`Cumulative disclosed funding step chart in ${unit}`} />
    <details><summary>Dated rounds and sources</summary>
      <ul className="analytics-data">{points.map(point => <li key={point.date}>
        <strong>{point.date}</strong> · {point.label} · {format(point.amount, unit)} · {cite(point.sources, sources)}
      </li>)}</ul>
    </details>
  </article>;
}
