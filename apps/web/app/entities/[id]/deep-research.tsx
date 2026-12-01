"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Button } from "../../ui/button";
import "./deep-research.css";

type Proof = {
  value: string; quote: string; url: string; title: string; retrieved_at?: string;
  period: string; number: number | null; unit: string | null; undisclosed?: boolean; verified?: boolean; coordinates?: { latitude: number; longitude: number };
};
type Peer = { id: string; name: string; metrics: Record<string, Proof[]> };
type Field = { label: string; status: string; confidence: string; evidence: Proof[] };
export type ResearchState = {
  available: boolean; status: string; stage?: string; error?: string; updated_at?: string;
  fields: Record<string, Field>; coverage: number; verified_fields: number;
  peers?: Peer[]; before?: number; new_fields?: string[]; sources_analyzed?: number; provider_calls?: Record<string, number>; seconds?: number;
};

const states: Record<string, string> = {
  verified: "Verified", single_source: "Single source", conflicting: "Conflicting evidence",
  pending: "Research pending", not_disclosed: "Not publicly disclosed",
  not_found: "Not found after research", api_failure: "Provider failure",
};
const numeric = new Set(["employees", "revenue", "mrr", "arr", "profit", "valuation", "funding", "round", "employees_min", "merchants_min", "job_openings"]);

function Reference({ proof }: { proof: Proof }) {
  return <span className="deep-reference">
    <a href={proof.url} rel="noreferrer">{proof.title || "Source"}</a>
    {proof.retrieved_at && <> · <time dateTime={proof.retrieved_at}>{proof.retrieved_at.slice(0, 10)}</time></>}
  </span>;
}

const inRange = (period: string, from: string, to: string) => {
  const beginning = period.length === 4 ? period + "-01-01" : period.length === 7 ? period + "-01" : period;
  const end = period.length === 4 ? period + "-12-31" : period.length === 7
    ? new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0)).toISOString().slice(0, 10) : period;
  return (!from || end >= from) && (!to || beginning <= to);
};

function Series({ label, unit, kind, evidence }: { label: string; unit: string; kind: string; evidence: Proof[] }) {
  const unique = new Map<string, Proof>();
  const conflicts = new Set<string>();
  for (const item of evidence) {
    const earlier = unique.get(item.period);
    if (earlier && item.number !== earlier.number) conflicts.add(item.period);
    else unique.set(item.period, item);
  }
  const points = [...unique.values()].filter(item => !conflicts.has(item.period)).sort((a, b) => a.period.localeCompare(b.period));
  if (points.length < (kind === "round" ? 1 : 2)) return null;
  let cumulative = 0;
  const values = points.map(item => ({ date: item.period, amount: item.number!, cumulative: cumulative += item.number! }));
  const axes = <>
    <CartesianGrid stroke="var(--line)" vertical={false} />
    <XAxis dataKey="date" tick={{ fill: "var(--muted)", fontSize: 11 }} />
    <YAxis tick={{ fill: "var(--muted)", fontSize: 11 }} />
    <Tooltip labelStyle={{ color: "var(--ink)" }} itemStyle={{ color: "var(--ink)" }}
      contentStyle={{ background: "var(--surface)", borderColor: "var(--control)" }}
      formatter={value => `${value} ${unit}`} />
  </>;
  return <article className="deep-evidence-panel">
    <h3>{label} · {unit}</h3>
    <div className="deep-chart">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        {kind === "round" ? <BarChart data={values} accessibilityLayer>{axes}
          <Bar dataKey="amount" name={label} fill="var(--accent)" isAnimationActive={false} />
        </BarChart> : <LineChart data={values} accessibilityLayer>{axes}
          <Line dataKey="amount" name={label} stroke="var(--accent)" strokeWidth={2} isAnimationActive={false} />
        </LineChart>}
      </ResponsiveContainer>
    </div>
    {kind === "round" && points.length > 1 && <><h4>Cumulative disclosed rounds</h4><div className="deep-chart">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={values} accessibilityLayer>{axes}<Area dataKey="cumulative" name="Cumulative disclosed"
          stroke="var(--accent)" fill="var(--accent)" fillOpacity={0.2} isAnimationActive={false} /></AreaChart>
      </ResponsiveContainer>
    </div></>}
    <details><summary>Chart data and sources</summary>
      <ul className="deep-proofs">{points.map(item => <li key={item.period}>
        {item.period} · {item.value} · <Reference proof={item} />
      </li>)}</ul>
    </details>
  </article>;
}

function OfficeMap({ points }: { points: Proof[] }) {
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(false);
  const point = points[index] ?? points[0];
  const { latitude, longitude } = point.coordinates!;
  const params = new URLSearchParams({
    bbox: [Math.max(longitude - 0.025, -180), latitude - 0.025, Math.min(longitude + 0.025, 180), latitude + 0.025].join(","),
    marker: [latitude, longitude].join(","),
    layer: "mapnik",
  });
  return <article className="deep-evidence-panel">
    <h3>Public office locations</h3>
    <label>Office coordinates <select value={index} onChange={event => setIndex(Number(event.target.value))}>
      {points.map((entry, key) => <option key={key} value={key}>{entry.value}</option>)}
    </select></label>
    <Reference proof={point} />
    {shown ? <iframe className="deep-map" title="Public office location on OpenStreetMap" loading="lazy"
      referrerPolicy="no-referrer" src={`https://www.openstreetmap.org/export/embed.html?${params}`} />
      : <Button type="button" variant="secondary" onClick={() => setShown(true)}>Show map</Button>}
  </article>;
}

function PeerCharts({ peers }: { peers: Peer[] }) {
  const [metric, setMetric] = useState("revenue");
  const choices = { revenue: "Revenue", funding: "Total funding", employees: "Employees", valuation: "Valuation" };
  const groups = new Map<string, { name: string; amount: number; proof: Proof }[]>();
  for (const peer of peers) {
    const distinct = new Map<string, Proof>();
    for (const proof of peer.metrics[metric] ?? []) {
      if (proof.number !== null) distinct.set(proof.period + " " + proof.unit, proof);
    }
    for (const [group, proof] of distinct) {
      const values = groups.get(group) ?? [];
      values.push({ name: peer.name, amount: proof.number!, proof });
      groups.set(group, values);
    }
  }
  const match = [...groups.entries()].filter(([, values]) => values.length >= 2)
    .sort(([left], [right]) => right.localeCompare(left))[0];
  return <article className="deep-evidence-panel">
    <h3>Directory competitor comparison</h3>
    <p className="deep-reference">{peers.map((peer, index) => <span key={peer.id}>{index > 0 && " · "}
      <Link href={`/entities/${peer.id}`}>{peer.name}</Link>
    </span>)}</p>
    <label>Compare by <select value={metric} onChange={event => setMetric(event.target.value)}>
      {Object.entries(choices).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    {match ? <><p>{match[0]}</p><div className="deep-chart"><ResponsiveContainer width="100%" height="100%" minWidth={0}>
      <BarChart data={match[1]} accessibilityLayer><CartesianGrid stroke="var(--line)" vertical={false} />
        <XAxis dataKey="name" tick={{ fill: "var(--muted)", fontSize: 11 }} />
        <YAxis tick={{ fill: "var(--muted)", fontSize: 11 }} />
        <Tooltip contentStyle={{ background: "var(--surface)", borderColor: "var(--control)" }} />
        <Bar dataKey="amount" name={choices[metric as keyof typeof choices]} fill="var(--accent)" isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer></div>
      <details><summary>Comparison sources</summary><ul className="deep-proofs">{match[1].map(row => <li key={row.name}>
        {row.name} · {row.proof.value} · <Reference proof={row.proof} />
      </li>)}</ul></details></> : <p className="deep-reference">No verified figures share a reporting period and unit.</p>}
  </article>;
}

export function DeepResearch({ initial, entityId, csrf, name, relations, company }: {
  initial: ResearchState | null; entityId: string; csrf?: string; name: string; company?: boolean;
  relations: { id: string; name: string; relationship: string }[];
}) {
  const [report, setReport] = useState(initial);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const pending = report?.status === "queued" || report?.status === "running";

  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const response = await fetch(`/account-api/deep-research-status?${new URLSearchParams({ id: entityId })}`,
          { signal: controller.signal, cache: "no-store" });
        if (response.ok) {
          const next: ResearchState = await response.json();
          if (!controller.signal.aborted) setReport(next);
        }
      } catch {
        // Transient browser errors do not affect the worker.
      }
      if (!controller.signal.aborted) timer = window.setTimeout(poll, 8000);
    }
    timer = window.setTimeout(poll, 2500);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [entityId, pending]);

  async function submit() {
    if (!csrf || submitting || pending) return;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/account-api/deep-research", { method: "POST",
        body: new URLSearchParams({ entity_id: entityId, csrf }) });
      const body = await response.json().catch(() => null);
      if (response.ok && body?.fields) setReport(body);
      else setError(typeof body?.detail === "string" ? body.detail : "Deep Research is temporarily unavailable.");
    } catch {
      setError("Unable to reach Deep Research.");
    } finally {
      setSubmitting(false);
    }
  }

  const fields = Object.entries(report?.fields ?? {});
  const linkedinField = report?.fields.linkedin;
  const linkedin = linkedinField?.status === "verified" ? linkedinField.evidence[0]?.value : undefined;
  const imageField = report?.fields.photo ?? report?.fields.logo;
  const image = imageField?.status === "verified" ? imageField.evidence[0]?.value : undefined;
  const plots = company ? [] : fields.flatMap(([key, field]) => {
    if (field.status !== "verified" || !numeric.has(key)) return [];
    const usable = field.evidence.filter(proof => proof.verified && proof.period && proof.number !== null && proof.unit && inRange(proof.period, from, to));
    return Array.from(new Set(usable.map(proof => proof.unit!)), unit => ({
      key, label: field.label, unit, evidence: usable.filter(proof => proof.unit === unit),
    }));
  });
  const offices = [...new Map((report?.fields.office_coordinates?.evidence ?? []).filter(
    proof => proof.verified && proof.coordinates
  ).map(proof => [proof.value, proof])).values()];
  const events = fields.filter(([key, field]) => ["acquisitions", "milestone", "partnerships", "expansion", "ventures", "news", "hiring", "employment", "awards", "interviews", "investments", "advisory"].includes(key)
    && !["conflicting", "not_disclosed"].includes(field.status))
    .flatMap(([, field]) => field.evidence.filter(proof => proof.period && inRange(proof.period, from, to)))
    .sort((a, b) => b.period.localeCompare(a.period));
  return <section className="deep-research profile-panel" aria-labelledby="deep-research-heading">
    <header className="deep-research-heading">
      <div><h2 id="deep-research-heading">Deep Research</h2>
        {report && <p><strong>{report.coverage}% data completeness</strong> · {report.verified_fields} verified fields</p>}
      </div>
      {report?.available && (csrf ? <Button type="button" variant="secondary" disabled={pending || submitting}
        onClick={submit}>{pending ? "Research in progress" : "Start Deep Research"}</Button>
        : <Button asChild variant="secondary"><Link href={`/login?next=${encodeURIComponent(`/entities/${entityId}`)}`}>
          Sign in to research</Link></Button>)}
    </header>
    {linkedin && <p><a className="profile-source-link" href={linkedin} rel="noreferrer">Verified LinkedIn profile ↗</a></p>}
    {!report && <p>Research data is temporarily unavailable.</p>}
    {report && !report.available && <p>Live research providers are not configured.</p>}
    {pending && <p role="status">{report?.stage ?? "Queued"}</p>}
    {(error || report?.error) && <p role="alert">{error || report?.error}</p>}
    {report?.updated_at && <p className="deep-reference">
      Updated <time dateTime={report.updated_at}>{report.updated_at.slice(0, 10)}</time>
      {report.before !== undefined && <> · Completeness {report.before}% → {report.coverage}%</>}
      {report.sources_analyzed !== undefined && <> · {report.sources_analyzed} sources analysed</>}
      {report.seconds !== undefined && <> · {report.seconds}s</>}
    </p>}
    {!!report?.new_fields?.length && <p className="deep-reference">Newly sourced fields · {report.new_fields.join(", ")}</p>}
    {image && <img className="deep-portrait" src={image} width={64} height={64} alt={name}
      referrerPolicy="no-referrer" loading="lazy" onError={event => { event.currentTarget.hidden = true; }} />}
    {fields.length > 0 && <details open={report?.status === "completed" || undefined}>
      <summary>Field verification and sources</summary>
      <p className="deep-reference">Completeness measures fields with evidence. Confidence and conflicts are shown per field.</p>
      <dl className="deep-field-grid">{fields.map(([key, field]) => <div key={key}>
        <dt>{field.label}</dt>
        <dd><small>{states[field.status]}</small>
          {field.evidence.length > 0 && <ul className="deep-proofs">{field.evidence.slice(0, 6).map((proof, i) => <li key={i}>
            {key === "linkedin" || key === "website" ? <a href={proof.value} rel="noreferrer">{field.label}</a>
              : key !== "photo" && key !== "logo" && <span>{proof.value}{proof.period && ` · ${proof.period}`}</span>}
            <Reference proof={proof} />
            {proof.quote !== proof.value && <details><summary>Supporting excerpt</summary><blockquote>{proof.quote}</blockquote></details>}
          </li>)}</ul>}
        </dd>
      </div>)}</dl>
    </details>}
    {(!company && plots.length > 0 || events.length > 0 || from || to) &&
      <div className="deep-date-filter">
        <label>History from <input type="date" value={from} onChange={event => setFrom(event.target.value)} /></label>
        <label>History to <input type="date" value={to} onChange={event => setTo(event.target.value)} /></label>
      </div>}
    <div className="deep-field-grid">{plots.map(plot => <Series key={plot.key + plot.unit} kind={plot.key} {...plot} />)}</div>
    {offices.length > 0 && <OfficeMap points={offices} />}
    {!!report?.peers?.length && <PeerCharts peers={report.peers} />}
    {events.length > 0 && <article className="deep-evidence-panel"><h3>Career and company milestones</h3>
      <ol className="deep-proofs">{events.map((event, index) => <li key={index}>
        <time dateTime={event.period}>{event.period}</time> · {event.value} · <Reference proof={event} />
      </li>)}</ol>
    </article>}
    {relations.length > 0 && <details className="deep-evidence-panel"><summary>Directory relationship graph</summary>
      <figure className="deep-relations"><strong>{name}</strong><ul>
        {relations.map(relation => <li key={relation.id + relation.relationship}><span>{relation.relationship.replaceAll("_", " ")}</span>
          <Link href={`/entities/${relation.id}`}>{relation.name}</Link></li>)}
      </ul></figure>
    </details>}
  </section>;
}
