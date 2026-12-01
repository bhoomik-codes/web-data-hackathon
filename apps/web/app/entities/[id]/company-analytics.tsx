"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, Scatter, ScatterChart,
  PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { FactualCumulativeFunding, HistoricalPerformance, type HistoricalSeries } from "./historical-performance";
import "./company-analytics.css";

type Evidence = {
  checked_on?: string | null; id: number; title: string; url: string; publisher: string; published: string; retrieved_at: string;
};

type Observation = {
  kind: string; company: string; label: string; detail: string; period: string | null;
  value: number | null; unit: string | null; amount: string; investors: string[]; source: number; quote: string;
  lead_investors?: string[]; source_ids?: number[]; quality?: "reported" | "estimated" | "disputed";
  date_basis?: "announced" | "closed" | "reported" | "announcement_coverage";
};

type Report = { updated_at: string | null; sources: Evidence[]; records: Observation[]; performance?: HistoricalSeries[]; coverage?: Record<string, string>; warning?: string | null };
export type AnalyticsState = {
  configured: boolean; report: Report | null;
  job_status?: "queued" | "running" | "completed" | "failed"; job_error?: string;
};
type Point = { name: string; value: number; source: number; time?: number };

const metrics = [
  ["funding", "Total funding"], ["revenue", "Revenue"], ["valuation", "Valuation"],
  ["employees", "Employees"], ["growth", "YoY revenue growth"], ["markets", "Countries served"],
  ["employees_min", "Reported minimum team size"], ["mrr", "Monthly recurring revenue"],
  ["arr", "Annual recurring revenue"], ["stores", "Stores"], ["customers", "Customers"],
  ["merchants_min", "Reported minimum merchants"], ["profit", "Net profit"], ["market_share", "Market share"],
  ["market_size", "Market size"], ["industry_growth", "Industry revenue growth"], ["users", "Users"],
  ["offices", "Offices"], ["job_openings", "Open roles"],
] as const;
const colors = ["var(--accent)", "#b98467", "#808da9", "#669f94", "#9b87ac", "#be9a5e"];
const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
const compareMetrics = metrics.filter(([key]) => ["funding", "revenue", "profit", "employees", "growth", "markets", "stores", "valuation", "market_share"].includes(key));
const factLabels: Record<string, string> = {
  overview: "Overview", founded: "Founded", website: "Website", business_model: "Business model",
  leadership: "Leadership and founders", products: "Products and services", customers: "Customers",
};
const coverageGroups: Record<string, string> = {
  funding: "Funding and valuation", funding_news: "Funding news", company: "Company details", leadership: "Leadership", products: "Products and customers",
  metrics: "Financial metrics", workforce: "Workforce and hiring", operating: "Customers and expansion", market: "Market performance", developments: "Company developments", competitors: "Competitors",
};

function latest(rows: Observation[], kind: string, unit?: string) {
  return rows.filter(row => row.kind === kind && row.value !== null && (!unit || row.unit === unit))
    .sort((a, b) => (b.period ?? "").localeCompare(a.period ?? ""))[0];
}

function startOfPeriod(period: string) {
  return period.length === 4 ? period + "-01-01" : period.length === 7 ? period + "-01" : period;
}

function endOfPeriod(period: string) {
  if (period.length === 4) return period + "-12-31";
  if (period.length === 7) return new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0))
    .toISOString().slice(0, 10);
  return period;
}

function Citation({ source, quote }: { source?: Evidence; quote?: string }) {
  if (!source) return null;
  const date = source.checked_on || source.retrieved_at;
  return <span className="analytics-cite">
    <a href={source.url} title={quote || source.title}>{source.publisher || source.title}</a>
    <span> · {source.checked_on ? "Checked" : "Retrieved"} <time dateTime={date}>{date.slice(0, 10)}</time></span>
  </span>;
}

function Chart({
  title, type, points, unit, insight, sources, note, accessibleRows,
}: {
  title: string; type: "bar" | "pie" | "radar" | "scatter"; points: Point[]; unit?: string;
  insight?: Observation; sources: Map<number, Evidence>; note?: string;
  accessibleRows?: { name: string; value: string; source: number }[];
}) {
  const format = (value: number) => `${number.format(value)}${unit === "%" ? "%" : unit ? ` ${unit}` : ""}`;
  const margin = { top: 14, right: 18, bottom: 8, left: 8 };
  const timeAxis = type === "scatter";
  const tickDate = (value: number) => new Date(value).toISOString().slice(0, 10);
  const tooltip = <Tooltip
    labelFormatter={(value, payload) => timeAxis && typeof value === "number" ?
      payload[0]?.payload.name ?? tickDate(value) : value}
    contentStyle={{ background: "var(--surface)", borderColor: "var(--control)", color: "var(--ink)" }}
    labelStyle={{ color: "var(--ink)" }} itemStyle={{ color: "var(--ink)" }}
    formatter={(value) => typeof value === "number" ? format(value) : String(value ?? "")}
  />;
  const grid = <CartesianGrid stroke="var(--line)" vertical={false} />;
  const axisStyle = { fill: "var(--muted)", fontSize: 11 };
  const x = timeAxis
    ? <XAxis dataKey="time" type="number" scale="time" domain={["dataMin", "dataMax"]}
      tickFormatter={tickDate} tick={axisStyle} minTickGap={55} />
    : <XAxis dataKey="name" tick={axisStyle} minTickGap={20} />;
  const y = <YAxis width={51} tickFormatter={value => compact.format(value)} tick={{ fill: "var(--muted)", fontSize: 11 }} />;
  const plots: Record<typeof type, ReactNode> = {
    scatter: <ScatterChart margin={margin} accessibilityLayer>
      {grid}{x}<YAxis dataKey="value" type="number" width={51} tickFormatter={value => compact.format(value)}
        tick={{ fill: "var(--muted)", fontSize: 11 }} />
      <Tooltip content={({ active, payload }) => {
        const point: Point | undefined = payload?.[0]?.payload;
        return active && point ? <div className="analytics-tooltip">
          <strong>{point.name}</strong><br />{format(point.value)}
        </div> : null;
      }} />
      <Scatter name={title} data={points} fill="var(--accent)" isAnimationActive={false} />
    </ScatterChart>,
    bar: <BarChart data={points} margin={margin} accessibilityLayer>{grid}{x}{y}{tooltip}
      <Bar name={title} dataKey="value" fill="var(--accent)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
    </BarChart>,
    pie: <PieChart accessibilityLayer>{tooltip}
      <Pie data={points} nameKey="name" dataKey="value" innerRadius="48%" outerRadius="76%" isAnimationActive={false}>
        {points.map((point, i) => <Cell key={point.name} fill={colors[i % colors.length]} />)}
      </Pie>
    </PieChart>,
    radar: <RadarChart data={points} outerRadius="63%" accessibilityLayer>
      <PolarGrid stroke="var(--line)" />
      <PolarAngleAxis dataKey="name" tick={{ fill: "var(--muted)", fontSize: 10 }} />
      {tooltip}<Radar name="Relative position" dataKey="value" stroke="var(--accent)" fill="var(--accent)"
        fillOpacity={0.3} isAnimationActive={false} />
    </RadarChart>,
  };
  const rows = accessibleRows ?? points.map(point => ({ ...point, value: format(point.value) }));
  return <article className="analytics-panel">
    <h3>{title}</h3>
    {note && <p className="analytics-muted">{note}</p>}
    {points.length > 0 ? <>
      <div className="analytics-plot"><ResponsiveContainer width="100%" height="100%" minWidth={0}>
        {plots[type]}
      </ResponsiveContainer></div>
      {type === "pie" && <ul className="analytics-legend">{points.map((point, i) => <li key={point.name}>
        <span style={{ background: colors[i % colors.length] }} />{point.name}
      </li>)}</ul>}
    </> : <p className="analytics-empty">Insufficient reported data for this view.</p>}
    {rows.length > 0 && <details>
      <summary>Chart data and sources</summary>
      <ul className="analytics-data">{rows.map((row, i) => <li key={i}>
        <strong>{row.name}</strong> · {row.value}
        {sources.has(row.source) && <> · <Citation source={sources.get(row.source)} /></>}
      </li>)}</ul>
    </details>}
    {points.length > 0 && insight?.detail && <p className="analytics-insight">
      <strong>AI analysis</strong> {insight.detail} <Citation source={sources.get(insight.source)} quote={insight.quote} />
    </p>}
  </article>;
}

function EvidenceList({ rows, sources, empty, valuations = [] }: {
  rows: Observation[]; sources: Map<number, Evidence>; empty: string; valuations?: Observation[];
}) {
  if (!rows.length) return <p className="analytics-muted">{empty}</p>;
  return <ol className="analytics-timeline">{rows.map((row, i) => <li key={i}>
    <details>
      <summary><span>{row.period ?? "Date unavailable"}</span> {row.label}{row.amount && ` · ${row.amount}`}</summary>
      {row.kind === "round" && <>
        {row.date_basis === "closed" && <p>Closing date</p>}
        {row.date_basis === "announced" && <p>Announcement date</p>}
        {row.date_basis === "announcement_coverage" && <p>Coverage date. The closing date was unavailable.</p>}
        {row.period && row.period.length < 10 && <p>{row.period.length === 4 ? "Year" : "Month"} disclosed.</p>}
        {row.quality === "disputed" && <p>Sources disagree on the amount. This round is excluded from totals.</p>}
        {row.quality === "estimated" && <p>Estimated amount. Excluded from disclosed totals.</p>}
        {!!row.lead_investors?.length && <p>Lead investors: {row.lead_investors.join(", ")}</p>}
        {valuations.filter(item => row.period?.length === 10 && row.period === item.period && item.value !== null)
          .map((valuation, index) => <p key={index}>Valuation on this date: {valuation.amount}
            {valuation.quality === "estimated" && " (estimated)"} · <Citation source={sources.get(valuation.source)} /></p>)}
      </>}
      {!!row.investors.filter(name => !row.lead_investors?.includes(name)).length &&
        <p>Participating investors: {row.investors.filter(name => !row.lead_investors?.includes(name)).join(", ")}</p>}
      {row.detail && <p>{row.detail}</p>}
      <blockquote>{row.quote}</blockquote>
      {(row.source_ids ?? [row.source]).map(source => <Citation key={source} source={sources.get(source)} />)}
    </details>
  </li>)}</ol>;
}

export function CompanyAnalytics({ entityId, company, initial, csrf }: {
  entityId: string; company: string; initial: AnalyticsState | null; csrf?: string;
}) {
  const [report, setReport] = useState(initial?.report ?? null);
  const [submitting, setSubmitting] = useState(false);
  const [jobStatus, setJobStatus] = useState(initial?.job_status);
  const loading = submitting || jobStatus === "queued" || jobStatus === "running";
  const [message, setMessage] = useState("");
  const [error, setError] = useState(initial?.job_error ?? "");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selectedCurrency, setSelectedCurrency] = useState("");
  const [selectedPeers, setSelectedPeers] = useState<string[] | null>(null);
  const [comparison, setComparison] = useState("funding");
  const [selectedComparisonUnit, setSelectedComparisonUnit] = useState("");

  useEffect(() => {
    setReport(initial?.report ?? null);
    setJobStatus(initial?.job_status);
  }, [initial]);

  useEffect(() => {
    if (jobStatus !== "queued" && jobStatus !== "running") return;
    let cancelled = false;
    let timer: number;
    async function poll() {
      try {
        const response = await fetch("/account-api/company-analytics-status?" + new URLSearchParams({ id: entityId }));
        if (response.ok) {
          const state: AnalyticsState = await response.json();
          if (cancelled) return;
          setJobStatus(state.job_status);
          if (state.job_status === "completed") {
            setReport(state.report);
            setMessage("Company analytics updated.");
            return;
          }
          if (state.job_status === "failed") {
            setError(state.job_error ?? "Company research could not be completed.");
            setMessage("");
            return;
          }
        }
      } catch {
        // A brief connection failure does not cancel the background job.
      }
      if (!cancelled) timer = window.setTimeout(poll, 5000);
    }
    timer = window.setTimeout(poll, 2500);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [entityId, jobStatus]);

  async function refresh() {
    if (!csrf || loading) return;
    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/account-api/refresh-company-analytics", {
        method: "POST",
        body: new URLSearchParams({ entity_id: entityId, csrf }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) {
        setError(typeof result?.detail === "string" ? result.detail : "Could not refresh company analytics.");
        return;
      }
      setJobStatus(result.job_status);
      setReport(result.report);
      if (result.job_status === "failed") setError(result.job_error ?? "Company research could not be completed.");
      else if (result.job_status !== "queued" && result.job_status !== "running") setMessage("Showing the latest cached report.");
    } catch {
      setError("Could not reach company analytics. Try again shortly.");
    } finally {
      setSubmitting(false);
    }
  }

  const records = report?.records ?? [];
  const sources = new Map(report?.sources.map(source => [source.id, source]));
  const primary = records.filter(row => row.company === company);
  const historic = primary.filter(row => !from && !to || row.period
    && (!from || endOfPeriod(row.period) >= from) && (!to || startOfPeriod(row.period) <= to));
  const byDate = (a: Observation, b: Observation) => (a.period ?? "").localeCompare(b.period ?? "");
  const rounds = historic.filter(row => row.kind === "round").sort(byDate);
  const latestRound = primary.filter(row => row.kind === "round" && row.period).sort(byDate).at(-1);
  const currencies = [...new Set(rounds.flatMap(row => row.unit && row.period ? [row.unit] : []))];
  const currency = currencies.includes(selectedCurrency) ? selectedCurrency : currencies[0];
  const isDisclosed = (row: Observation) => row.value !== null && row.quality !== "estimated" && row.quality !== "disputed";
  const funded = rounds.filter(row => row.unit === currency && isDisclosed(row) && row.period);
  const roundPoints = funded.map(row => ({
    name: `${row.label} · ${row.period ?? "Undated"}`, value: row.value!, source: row.source,
  }));
  const preciseRounds = funded.filter(row => row.period!.length === 10).map(row => ({
    name: `${row.label} · ${row.period}${row.date_basis === "announcement_coverage" ? " (coverage)" : ""}`,
    value: row.value!, source: row.source, time: Date.parse(row.period!),
  }));
  const annual = new Map<string, Point>();
  for (const row of funded) {
    const year = row.period!.slice(0, 4);
    annual.set(year, { name: year, value: (annual.get(year)?.value ?? 0) + row.value!, source: row.source });
  }
  const exactFunding = primary.filter(row => row.kind === "round" && row.unit === currency && isDisclosed(row)
    && row.period?.length === 10 && (row.date_basis === "announced" || row.date_basis === "closed")).sort(byDate);
  const totalByDate = new Map<string, { date: string; amount: number; cumulative: number; label: string; sources: number[] }>();
  let capital = 0;
  for (const row of exactFunding) {
    const date = row.period!;
    const prior = totalByDate.get(date);
    capital += row.value!;
    totalByDate.set(date, { date, amount: (prior?.amount ?? 0) + row.value!, cumulative: capital,
      label: prior ? prior.label + ", " + row.label : row.label,
      sources: [...new Set([...(prior?.sources ?? []), ...(row.source_ids ?? [row.source])])] });
  }
  const datedCumulative = [...totalByDate.values()].filter(point => (!from || point.date >= from) && (!to || point.date <= to));
  const byStage = new Map<string, Point>();
  for (const row of funded) {
    const previous = byStage.get(row.label);
    byStage.set(row.label, { name: row.label, value: (previous?.value ?? 0) + row.value!, source: row.source });
  }
  const peers = records.filter(row => row.kind === "competitor" && row.company !== company).slice(0, 8);
  const names = [company, ...peers.filter(row => selectedPeers === null || selectedPeers.includes(row.company)).map(row => row.company)];
  const compared = records.filter(row => names.includes(row.company));
  const units = [...new Set(compared.filter(row => row.kind === comparison).flatMap(row => row.unit ? [row.unit] : []))];
  const comparisonUnit = units.includes(selectedComparisonUnit) ? selectedComparisonUnit : units[0];
  const eligible = compared.filter(row => row.kind === comparison && row.unit === comparisonUnit && row.period && isDisclosed(row));
  const commonPeriod = [...new Set(eligible.map(row => row.period!))].sort().reverse().find(period =>
    new Set(eligible.filter(row => row.period === period).map(row => row.company)).size >= 2);
  const comparisonRows = names.map(name => ({ name, row: commonPeriod
    ? latest(eligible.filter(row => row.company === name && row.period === commonPeriod), comparison, comparisonUnit)
    : undefined }));
  const comparisonPoints = comparisonRows.flatMap(({ name, row }) => row ? [{ name, value: row.value!, source: row.source }] : []);
  const radarInputs: { name: string; value: string; source: number }[] = [];
  const radar = compareMetrics.flatMap(([kind, label]) => {
    const own = latest(primary, kind);
    if (!own || !isDisclosed(own)) return [];
    const comparable = names.slice(1).flatMap(name => {
      const peer = own.period && latest(compared.filter(row => row.company === name &&
        row.period === own.period && isDisclosed(row)), kind, own.unit ?? undefined);
      return peer ? [peer] : [];
    });
    if (!comparable.length) return [];
    radarInputs.push(...[own, ...comparable].map(row => ({
      name: `${label} · ${row.company}`, value: [row.amount, row.period].filter(Boolean).join(" · "), source: row.source,
    })));
    // Percentile rank maps unlike units onto a common scale without model-generated scores.
    const position = 100 * comparable.reduce((sum, row) =>
      sum + (own.value! > row.value! ? 1 : own.value === row.value ? 0.5 : 0), 0) / comparable.length;
    return [{ name: label, value: position, source: own.source }];
  });
  const insight = (kind: string) => primary.find(row => row.kind === kind && row.detail);
  const developments = historic.filter(row => ["round", "acquisition", "partnership", "expansion", "launch", "milestone"].includes(row.kind)).sort((a, b) => byDate(b, a));

  const industry = historic.filter(row => row.kind === "industry_growth" && row.period && isDisclosed(row));
  const benchmarks = historic.filter(row => row.kind === "growth" && row.period && isDisclosed(row)).flatMap(row => {
    const market = industry.find(item => item.period === row.period && item.unit === row.unit);
    return market ? [{ period: row.period!, time: Date.parse(endOfPeriod(row.period!)), company: row.value, market: market.value,
      companySource: row.source, marketSource: market.source }] : [];
  }).sort((a, b) => a.time - b.time);
  const facts = primary.filter(row => Object.hasOwn(factLabels, row.kind) && row.value === null);
  const news = historic.filter(row => row.kind === "news");
  const undisclosed = primary.filter(row => row.kind === "nondisclosure");
  const statusRecords: Record<string, string[]> = {
    funding: ["round", "funding", "valuation"], funding_news: ["news"], company: ["overview", "founded", "website", "business_model"], leadership: ["leadership"], products: ["products", "customers"],
    metrics: ["revenue", "profit", "growth", "mrr", "arr", "valuation"],
    workforce: ["employees", "employees_min", "job_openings"],
    operating: ["stores", "customers", "users", "offices", "merchants_min"],
    market: ["market_share", "market_size", "industry_growth"],
    developments: ["acquisition", "partnership", "expansion", "launch", "milestone"], competitors: ["competitor"],
  };

  return <section className="company-analytics" aria-labelledby="analytics-heading" aria-busy={loading}>
    <header className="analytics-header">
      <div>
        <h2 id="analytics-heading">Company analytics &amp; funding</h2>
        {report && <p className="analytics-muted">{report.updated_at
          ? <>Research updated <time dateTime={report.updated_at}>{report.updated_at.slice(0, 10)}</time></>
          : "Source-checked directory history"} · {report.sources.length} sources</p>}
      </div>
      {initial?.configured && (csrf
        ? <button type="button" className="action-link button-secondary" onClick={refresh} disabled={loading}>
          {loading ? "Refreshing…" : "Discover Missing Information"}
        </button>
        : <Link href="/login" className="action-link button-secondary">Sign in to discover missing information</Link>)}
    </header>
    {jobStatus === "queued" && <p role="status">Research queued. Existing evidence remains available.</p>}
    {jobStatus === "running" && <p role="status">Collecting and analysing public sources…</p>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {!initial && <p>Company analytics is temporarily unavailable.</p>}
    {initial && !initial.configured && <p className="analytics-muted">Live analytics requires Scrapingdog and a configured extraction model.</p>}
    {report?.warning && <p role="status">{report.warning}</p>}
    {initial && <details className="analytics-panel">
      <summary>Research coverage</summary>
      <dl className="profile-facts">{Object.entries(statusRecords).map(([key, kinds]) => {
        const recordsForGroup = key === "competitors" ? records : primary;
        const found = recordsForGroup.some(row => kinds.includes(row.kind));
        const state = report?.coverage?.[key];
        return <div key={key}><dt>{coverageGroups[key] ?? "Company developments"}</dt>
          <dd>{found ? "Evidence available" : state === "failed" ? "Provider or processing failure"
            : state === "searched" ? "No supporting information found" : "Not researched yet"}</dd></div>;
      })}</dl>
      {undisclosed.length > 0 && <ul className="analytics-data">{undisclosed.map((row, index) => <li key={index}>
        Source reports {row.label} as undisclosed. <Citation source={sources.get(row.source)} quote={row.quote} />
      </li>)}</ul>}
    </details>}
    {report && <>
      <dl className="analytics-kpis">{metrics.map(([kind, label]) => {
        const row = latest(primary, kind);
        if (!row) return null;
        return <div key={kind}><dt>{label}</dt><dd>{row.amount}{row.quality === "estimated" && " (estimated)"}</dd>
          {row && <dd className="analytics-kpi-source">{row.period && <>{row.period} · </>}<Citation source={sources.get(row.source)} quote={row.quote} /></dd>}
        </div>;
      })}</dl>
      {latestRound && <p className="analytics-muted">Latest reported investment stage: {latestRound.label}
        {" · "}<Citation source={sources.get(latestRound.source)} quote={latestRound.quote} /></p>}
      {facts.length > 0 && <article className="analytics-panel"><h3>Researched company details</h3>
        <dl className="profile-facts">{facts.map((row, index) => <div key={index}>
          <dt>{factLabels[row.kind]}</dt><dd>{row.quote} <Citation source={sources.get(row.source)} /></dd>
        </div>)}</dl>
      </article>}

      <div className="analytics-controls">
        <div className="analytics-range" aria-label="Time range" role="group">
          {[1, 3, 5, 0].map(years => <button type="button" key={years} className="button-secondary" onClick={() => {
            const start = new Date();
            start.setUTCFullYear(start.getUTCFullYear() - years);
            setFrom(years ? start.toISOString().slice(0, 10) : "");
            setTo("");
          }}>{years ? `${years}Y` : "All Time"}</button>)}
        </div>
        <label>History from<input type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} /></label>
        <label>History to<input type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)} /></label>
        {(from || to) && <button type="button" className="button-secondary" onClick={() => { setFrom(""); setTo(""); }}>Clear dates</button>}
        {currencies.length > 1 && <label>Funding currency<select value={currency} onChange={event => setSelectedCurrency(event.target.value)}>
          {currencies.map(unit => <option key={unit}>{unit}</option>)}
        </select></label>}
      </div>
      <div className="analytics-grid">
        {roundPoints.length > 0 && <><Chart title="Funding by round" type="bar" points={roundPoints} unit={currency} sources={sources}
          note="Individual round records with the precision each source disclosed." insight={insight("round_chart")} />
        {preciseRounds.length > 0 && <Chart title="Funding rounds by date" type="scatter" points={preciseRounds}
          unit={currency} sources={sources} note="Exact dates only. The timeline distinguishes closing, announcement and coverage dates." />}
        <Chart title="Annual disclosed funding" type="bar" points={[...annual.values()]} unit={currency} sources={sources}
          note="Sum of disclosed rounds by calendar year in the selected window."
          accessibleRows={funded.map(row => ({ name: row.period! + " · " + row.label, value: row.amount, source: row.source }))} />
        {currency && <FactualCumulativeFunding points={datedCumulative} unit={currency} sources={sources} />}
        <Chart title="Funding distribution by stage" type="pie" points={[...byStage.values()]} unit={currency} sources={sources}
          accessibleRows={funded.map(row => ({ name: row.label, source: row.source, value: row.amount }))} insight={insight("distribution_chart")} /></>}
      </div>

      {!!report.performance?.length && <HistoricalPerformance series={report.performance} sources={sources} from={from} to={to}
        milestones={developments.filter(row => row.period && sources.get(row.source)?.checked_on)
          .map(row => ({ period: row.period!, label: row.label, source: row.source }))} />}

      <div className="analytics-grid">
        {rounds.length > 0 && <article className="analytics-panel"><h3>Funding timeline</h3>
          <EvidenceList rows={[...rounds].reverse()} sources={sources} empty="No funding rounds in this view." valuations={primary.filter(row => row.kind === "valuation")} /></article>}
        {developments.length > 0 && <article className="analytics-panel"><h3>Company evolution</h3>
          <EvidenceList rows={developments} sources={sources} empty="No company milestones in this view." /></article>}
      </div>
      {benchmarks.length > 0 && <article className="analytics-panel">
        <h3>Company growth and industry benchmark</h3>
        <p className="analytics-muted">Reported year-over-year revenue growth, matched by reporting period.</p>
        <div className="analytics-plot"><ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart data={benchmarks} accessibilityLayer>
            <CartesianGrid stroke="var(--line)" vertical={false} />
            <XAxis dataKey="time" type="number" scale="time" domain={["dataMin", "dataMax"]}
              tickFormatter={value => new Date(value).toISOString().slice(0, 10)} />
            <YAxis unit="%" /><Legend />
            <Tooltip labelFormatter={(_, points) => points[0]?.payload.period ?? ""}
              contentStyle={{ background: "var(--surface)", borderColor: "var(--control)" }} />
            <Line dataKey="company" name={company} unit="%" stroke="var(--accent)" isAnimationActive={false} />
            <Line dataKey="market" name="Industry" unit="%" stroke="#808da9" isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer></div>
        <details><summary>Benchmark data and sources</summary><ul className="analytics-data">{benchmarks.map(row => <li key={row.period}>
          {row.period} · {row.company}% company <Citation source={sources.get(row.companySource)} /> · {row.market}% industry <Citation source={sources.get(row.marketSource)} />
        </li>)}</ul></details>
      </article>}
      {(news.length > 0 || report.sources.some(source => source.published && !from && !to)) && <article className="analytics-panel"><h3>Funding and company news</h3>
        <EvidenceList rows={news} sources={sources} empty="No company-specific funding news was extracted in this view." />
        {report.sources.some(source => source.published && !from && !to) && <details>
          <summary>News search results</summary>
          <ul className="analytics-data">{report.sources.filter(source => source.published).map(source => <li key={source.id}>
            {source.title} · {source.published} at retrieval · <Citation source={source} />
          </li>)}</ul>
        </details>}
      </article>}

      {(peers.length > 0 || records.some(row => ["strength", "weakness", "opportunity", "threat"].includes(row.kind))) &&
      <section className="analytics-comparison" aria-labelledby="comparison-heading">
        <h3 id="comparison-heading">Competitor comparison</h3>
        {peers.length === 0 ? <p className="analytics-muted">No relevant competitors were supported by the collected sources.</p> : <>
          <fieldset className="analytics-peers"><legend>Companies in comparison</legend>
            <span>{company}</span>
            {peers.map(peer => <label key={peer.company}><input type="checkbox" checked={names.includes(peer.company)}
              onChange={event => setSelectedPeers(event.target.checked
                ? [...names.slice(1), peer.company] : names.slice(1).filter(name => name !== peer.company))} />
              <span>{peer.company}{peer.detail && <small>{peer.detail}</small>}<small><Citation source={sources.get(peer.source)} quote={peer.quote} /></small></span>
            </label>)}
          </fieldset>
          <div className="analytics-controls">
            <label>Compare by<select value={comparison} onChange={event => { setComparison(event.target.value); setSelectedComparisonUnit(""); }}>
              {compareMetrics.map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
            </select></label>
            {units.length > 1 && <label>Comparison unit<select value={comparisonUnit} onChange={event => setSelectedComparisonUnit(event.target.value)}>
              {units.map(unit => <option key={unit}>{unit}</option>)}
            </select></label>}
          </div>
          <div className="analytics-panel discovery-table-wrap">
            <table className="discovery-table">
              <caption>Reported company metrics</caption>
              <thead><tr><th scope="col">Company</th>{compareMetrics.map(([kind, label]) =>
                <th key={kind} scope="col">{label}</th>)}<th scope="col">Business model</th></tr></thead>
              <tbody>{names.map(name => {
                const companyRows = compared.filter(item => item.company === name);
                const business = companyRows.find(item => item.kind === "business_model");
                return <tr key={name}><th scope="row">{name}</th>
                  {compareMetrics.map(([kind]) => {
                    const row = latest(companyRows, kind);
                    return <td key={kind}>{row ? <>{row.amount}{row.period && <small>{row.period}</small>}
                      <Citation source={sources.get(row.source)} /></> : "—"}</td>;
                  })}
                  <td>{business ? <>{business.quote} <Citation source={sources.get(business.source)} /></> : "—"}</td>
                </tr>;
              })}</tbody>
            </table>
          </div>
          <div className="analytics-grid">
            <Chart title={compareMetrics.find(([kind]) => kind === comparison)?.[1] ?? "Comparison"}
              type="bar" points={comparisonPoints.length >= 2 ? comparisonPoints : []} unit={comparisonUnit}
              sources={sources} insight={insight("comparison_chart")} note={commonPeriod ? `Comparable reporting period · ${commonPeriod}` : "No matching reporting period and unit were found."}
              accessibleRows={comparisonRows.map(({ name, row }) => ({
                name, value: row ? [row.amount, row.period].filter(Boolean).join(" · ") : "Unavailable", source: row?.source ?? 0,
              }))} />
            <Chart title="Performance across business dimensions" type="radar" points={radar.length >= 3 ? radar : []}
              unit="%" sources={sources} note="Percentile versus selected peers on each reported dimension. Ties count as half."
              accessibleRows={radarInputs} insight={insight("radar_chart")} />
          </div>
        </>}
        <h3>AI SWOT analysis</h3>
        <div className="analytics-grid">{[["strength", "Strengths"], ["weakness", "Weaknesses"],
          ["opportunity", "Opportunities"], ["threat", "Threats and risks"]].map(([kind, label]) => (
          <article className="analytics-panel" key={kind}><h4>{label}</h4>
            <EvidenceList rows={records.filter(row => names.includes(row.company) && row.kind === kind && row.detail)
              .map(row => ({ ...row, label: `${row.company} · ${row.label}` }))}
              sources={sources} empty="No supported assessment." /></article>
        ))}</div>
      </section>}
    </>}
  </section>;
}
