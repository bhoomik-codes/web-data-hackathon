"use client";

import { ProfileSourceLink } from "./source-link";
import Link from "next/link";
import { Button } from "../../ui/button";
import { useState } from "react";
import "./profile-enrichment.css";

type Field = { label: string; value: string };
type Entry = { title: string; fields: Field[]; url?: string | null };

export type Enrichment = {
  available: boolean;
  configured: boolean;
  updated_at: string | null;
  provider?: string | null;
  fresh: boolean;
  sections: { title: string; fields: Field[]; entries: Entry[] }[];
};

function Facts({ fields }: { fields: Field[] }) {
  return <dl className="enrichment-facts">{fields.map(({ label, value }, index) => (
    <div key={label + index}><dt>{label}</dt><dd>{value}</dd></div>
  ))}</dl>;
}

export function ProfileEnrichment({ initial, entityId, csrf }: {
  initial: Enrichment; entityId: string; csrf?: string;
}) {
  const [result, setResult] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [manual, setManual] = useState(!initial.available);
  const [linkedinUrl, setLinkedinUrl] = useState("");

  async function enrich(url?: string) {
    if (loading || !csrf) return;
    setLoading(true);
    setError("");
    setStatus(url ? "Verifying and enriching the LinkedIn profile…" : "Finding a LinkedIn match and checking for profile updates…");
    try {
      const body = new URLSearchParams({ entity_id: entityId, csrf });
      if (url) body.set("linkedin_url", url);
      const response = await fetch("/account-api/enrich-profile", {
        method: "POST",
        body,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data?.sections)) {
        setStatus("");
        if (data?.detail?.code === "linkedin_url_required") setManual(true);
        setError(typeof data?.detail === "string" ? data.detail :
          data?.detail?.message ?? "Enrichment is temporarily unavailable. Try again shortly.");
        return;
      }
      setStatus(data.updated_at === result.updated_at ? "Showing the saved profile." : "Profile updated.");
      setResult(data);
      setManual(false);
      setLinkedinUrl("");
    } catch {
      setStatus("");
      setError("Could not connect to NODE0. Try again shortly.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="account-form enrichment-panel" aria-labelledby="enrichment-heading">
      <header className="enrichment-header">
        <div>
          <h2 id="enrichment-heading">Profile enrichment</h2>
          {result.updated_at && <p>Last updated <time dateTime={result.updated_at}>
            {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })
              .format(new Date(result.updated_at))} IST
          </time>{result.provider && ` · ${result.provider}`}</p>}
        </div>
        {!manual && <button type="button" onClick={() => enrich()} disabled={loading || !csrf || !result.configured}>
          {loading && <span className="enrichment-spinner" aria-hidden="true" />}
          Enrich Profile
        </button>}
      </header>
      {!result.configured ? <p>Profile enrichment is temporarily unavailable.</p>
          : !csrf ? <Button asChild variant="secondary" size="compact"><Link href="/login">Sign in to enrich</Link></Button>
            : !manual && !result.updated_at && <p>Find a matching LinkedIn profile and retrieve available public professional details.</p>}
      {manual && csrf && result.configured && <form className="account-form" onSubmit={(event) => {
        event.preventDefault();
        void enrich(linkedinUrl.trim());
      }}>
        <label>LinkedIn profile URL
          <input type="url" required maxLength={2048} value={linkedinUrl} disabled={loading}
            onChange={(event) => setLinkedinUrl(event.target.value)} placeholder="https://www.linkedin.com/…" />
        </label>
        <Button type="submit" disabled={loading || !linkedinUrl.trim()}>Enrich from URL</Button>
      </form>}
      <p role="status" className={status ? undefined : "enrichment-status-empty"}>{status}</p>
      {error && <p role="alert">{error}</p>}
      <div aria-busy={loading} className="enrichment-sections">
        {result.sections.map((section) => (
          <section key={section.title} className="enrichment-section">
            <h3>{section.title}</h3>
            {section.fields.length > 0 && <Facts fields={section.fields} />}
            {section.entries.length > 0 && <ul className={section.title === "Skills" ? "selected-goals" : "enrichment-records"}>
              {section.entries.map((entry, index) => (
                <li key={entry.title + index}>
                  {entry.url ? <ProfileSourceLink href={entry.url}>{entry.title}</ProfileSourceLink> : <strong>{entry.title}</strong>}
                  {entry.fields.length > 0 && <Facts fields={entry.fields} />}
                </li>
              ))}
            </ul>}
          </section>
        ))}
      </div>
    </section>
  );
}
