import type { Metadata } from "next";
import { ArrowUpRight } from "lucide-react";
import { cookies } from "next/headers";
import { indexable } from "../seo";
import { ArchitectureViewer } from "./viewer";
import "./architecture.css";

export const metadata: Metadata = {
  title: "System architecture",
  description: "Explore how NODE0 combines its web app, API, research worker, evidence providers and PostgreSQL.",
  alternates: { canonical: "/architecture" },
  robots: indexable,
};

const systems = [
  ["Discovery and enrichment", "FastAPI reads published profiles and checks LinkedIn matches before saving enrichment results."],
  ["Research and analytics", "A background worker gathers source evidence, structures research output with the configured LLM and saves results."],
  ["Storage and deployment", "One Render service runs Next.js, FastAPI and the worker. PostgreSQL stores jobs, claims and cached snapshots."],
];

export default async function ArchitecturePage() {
  const theme = (await cookies()).get("node0_theme")?.value === "light" ? "light" : "dark";
  return (
    <main id="main-content" className="shell architecture-page">
      <header className="architecture-heading">
        <div>
          <p className="eyebrow">NODE0 engineering</p>
          <h1>System architecture</h1>
          <p>See how a directory lookup or research request moves through NODE0.</p>
        </div>
        <a className="action-link button-secondary" href={`/architecture/node0.html?present=1&theme=${theme}`}>
          Open full diagram <ArrowUpRight size={16} aria-hidden="true" />
        </a>
      </header>
      <ArchitectureViewer initialTheme={theme} />
      <section className="architecture-systems" aria-label="System responsibilities">
        {systems.map(([title, description]) => (
          <article key={title}><h2>{title}</h2><p>{description}</p></article>
        ))}
      </section>
    </main>
  );
}
