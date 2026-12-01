"use client";

import { ProfileSourceLink } from "./source-link";
import { useState } from "react";

export type GrowthEvent = {
  date: string; metric: string; description: string; amount: number | null;
  unit: string | null; url: string; source: string;
};

export function GrowthHistory({ events }: { events: GrowthEvent[] }) {
  const [filter, setFilter] = useState("");
  const metrics = [...new Set(events.map((event) => event.metric))];
  const visible = filter ? events.filter((event) => event.metric === filter) : events;
  return <section className="profile-panel" aria-labelledby="growth-timeline">
    <h2 id="growth-timeline">Company evolution</h2>
    <label className="growth-filter">Show milestones <select value={filter} onChange={(event) => setFilter(event.target.value)}>
      <option value="">All milestones</option>
      {metrics.map((metric) => <option key={metric}>{metric}</option>)}
    </select></label>
    <ol className="growth-timeline">{visible.map((event) => <li key={event.date + event.metric + event.url}>
      <time dateTime={event.date}>{event.date}</time><strong>{event.metric}</strong>
      <p>{event.description}</p><ProfileSourceLink href={event.url}>{event.source}</ProfileSourceLink>
    </li>)}</ol>
  </section>;
}
