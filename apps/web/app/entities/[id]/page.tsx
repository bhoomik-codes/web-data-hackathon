import { DeepResearch, type ResearchState } from "./deep-research";
import { CompanyAnalyticsSection } from "./company-analytics-section";
import { CompanyNews } from "./news";
import { RefreshIntelligence } from "./news-feed";
import { ProfileSourceLink } from "./source-link";
import { ProfileEnrichment, type Enrichment } from "./profile-enrichment";
import { GrowthHistory, type GrowthEvent } from "./growth";
import Link from "next/link";
import { cache, Suspense } from "react";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Building2, FolderPlus, MapPin, UserRound } from "lucide-react";
import { accountData, getAccount } from "../../account";
import { directoryRequest, type Entity } from "../../directory";
import { Button } from "../../ui/button";
import { indexable, JsonLd, noIndex, siteUrl } from "../../seo";

type Relationship = { id: string; name: string; relationship: string };
type Evidence = { field: string; value: string; status: string; url: string; title: string; checked_on: string | null };
type Profile = Entity & {
  growth?: GrowthEvent[];
  enrichment?: Enrichment | null;
  roles: string[];
  related: Relationship[];
  founders: Relationship[];
  social_profiles: { channel: string; url: string; title: string; excerpt: string; fetched_at: string }[];
  evidence: Evidence[];
};

const getProfile = cache(async (id: string) => {
  const response = await directoryRequest(`/api/v1/entities/${encodeURIComponent(id)}`);
  const entity: Profile | null = response?.ok ? await response.json() : null;
  return { entity, missing: response?.status === 404 };
});

function profilePath(id: string) {
  return `/entities/${encodeURIComponent(id)}`;
}

export async function generateMetadata({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }>;
}) {
  const [{ id }, { tab }] = await Promise.all([params, searchParams]);
  const { entity } = await getProfile(id);
  if (!entity) return { robots: noIndex };
  const description = entity.summary.trim().replace(/\s+/g, " ").slice(0, 160) ||
    `Explore ${entity.name} and its published sources on NODE0.`;
  return {
    title: entity.name,
    description,
    alternates: { canonical: profilePath(entity.id) },
    robots: tab ? noIndex : indexable,
    openGraph: { title: entity.name, description, url: profilePath(entity.id), type: "website" as const },
  };
}

const labels: Record<string, string> = {
  product: "Products and services", customers: "Customers", milestone: "Company milestone",
  experience: "Professional background", expertise: "Areas of work", stage: "Investment stage",
  investment_focus: "Investment focus", investor_type: "Investor type", focus: "Ecosystem focus",
  support: "Support and programmes", founded_on: "Founded", funding: "Funding",
  business_model: "Business model", affiliation: "Affiliation", website: "Website",
  designation: "Designation", education: "Education", achievement: "Achievement",
  hiring: "Hiring", partnership: "Partnership", summary: "Overview", professional_contact: "Professional contact",
};

const relationshipLabels: Record<string, string> = {
  founder_of: "Founder", founded: "Founder", cofounder_of: "Co-founder", cofounder_cto_of: "CTO and co-founder",
  directory_listing: "Directory listing", documented_event: "Documented event",
};

function relationshipLabel(value: string) {
  return relationshipLabels[value] ?? value.replaceAll("_", " ");
}

function ProfileLinks({ items }: { items: Relationship[] }) {
  return <ul className="profile-relations">{items.map((item) => <li key={item.id + item.relationship}>
    <Link href={`/entities/${item.id}`}>{item.name} <ArrowUpRight size={15} aria-hidden="true" /></Link>
    <p>{relationshipLabel(item.relationship)}</p>
  </li>)}</ul>;
}

async function ProfileShortlist({ csrf, entityId }: { csrf: string; entityId: string }) {
  const projects = await accountData<{ id: string; name: string }[]>("projects").catch(() => null);
  if (!projects?.length) return <Button asChild variant="ghost" size="compact">
    <Link href="/projects#new-project"><FolderPlus size={16} aria-hidden="true" />{projects ? "Create a project" : "Open projects"}</Link>
  </Button>;
  return <form className="profile-shortlist" method="post" action="/account-api/projects">
    <input type="hidden" name="csrf" value={csrf} /><input type="hidden" name="operation" value="shortlist" />
    <input type="hidden" name="entity_id" value={entityId} />
    <select aria-label="Destination project" name="project_id" required defaultValue="">
      <option value="" disabled>Choose project</option>
      {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
    </select>
    <Button type="submit" variant="secondary">Add to project</Button>
  </form>;
}

export default async function EntityProfile({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const [{ entity, missing }, account] = await Promise.all([
    getProfile(id), getAccount().catch(() => null),
  ]);
  if (missing) notFound();
  if (!entity) return <main id="main-content" className="profile-page"><Link href="/discover">Back to discovery</Link><p className="notice" role="status">This profile is temporarily unavailable.</p></main>;
  const startup = entity.kind === "startup";
  const newsTab = (startup || entity.kind === "person") && (await searchParams).tab === "news";
  const contacts = entity.evidence.filter((item) => item.field === "professional_contact");
  const hasContact = contacts.length > 0 || entity.social_profiles.length > 0;
  const person = entity.kind === "person";
  const founder = person && entity.roles.includes("founder");
  const relatedHeading = entity.roles.includes("ecosystem") ? "Explore the ecosystem" : person ? "Companies and affiliations" : "Related profiles";
  const groups = startup ? [
    ["company-details", "Company details", ["founded_on", "business_model", "website"]],
    ["products", "Products and customers", ["product", "customers"]],
    ["funding", "Funding", ["funding"]],
    ["growth", "Growth signals", ["milestone", "hiring", "partnership"]],
  ] as const : person ? [
    ["experience", "Experience and expertise", ["designation", "experience", "expertise", "achievement"]],
    ["education", "Education", ["education"]],
  ] as const : [
    ["details", "Details", ["focus", "support", "stage", "investment_focus", "investor_type"]],
  ] as const;
  const visibleGroups = groups.filter(([, , fields]) => entity.evidence.some((item) =>
    (fields as readonly string[]).includes(item.field)));
  const sections = [
    ["deep-research-heading", "Deep Research"],
    ["overview-heading", "Overview"], ...visibleGroups.map(([id, label]) => [id, label]),
    ...(entity.growth?.length ? [["growth-timeline", "Company evolution"]] : []),
    ...(entity.founders.length ? [["founders-heading", "Founding team"]] : []),
    ...(entity.related.length ? [["related-heading", relatedHeading]] : []),
    ...(hasContact ? [["contact-heading", "Contact"]] : []), ["evidence-heading", "Sources"],
  ];
  const foundingCompanies = entity.related.filter((item) => ["founder_of", "founded", "cofounder_of", "cofounder_cto_of"].includes(item.relationship));
  const factLink = (index: number) => <a className="profile-source-ref" href={`#source-${index + 1}`} aria-label={`See checked source ${index + 1}`}>[{index + 1}]</a>;
  const Icon = person ? UserRound : Building2;

  return (
    <main id="main-content" className="profile-page profile-dossier">
      {!newsTab && (person || startup || entity.kind === "organisation") && <JsonLd data={{
        "@type": person ? "Person" : "Organization",
        name: entity.name,
        description: entity.summary || undefined,
        mainEntityOfPage: new URL(profilePath(entity.id), siteUrl).href,
      }} />}
      <Button asChild variant="ghost" size="compact"><Link className="profile-back" href={startup ? "/discover?kind=startup" : founder ? "/discover?kind=founder" : "/discover"}><ArrowLeft size={16} aria-hidden="true" /> Back to discovery</Link></Button>
      <header className="profile-heading">
        <div className="profile-identity">
          <div className="profile-avatar"><Icon size={32} aria-hidden="true" /></div>
          <div>
            <p className="eyebrow">{startup ? "Startup" : founder ? "Founder" : person ? "Professional" : entity.kind}</p>
            <h1>{entity.name}</h1>
            {!!foundingCompanies.length && <p>{foundingCompanies.map((item) => <Link className="profile-affiliation" key={item.id + item.relationship} href={`/entities/${item.id}`}>
              {relationshipLabel(item.relationship)} · {item.name}
            </Link>)}</p>}
            {(entity.location || entity.sector) && <p className="profile-location"><MapPin size={15} aria-hidden="true" />{[entity.location, entity.sector].filter(Boolean).join(" · ")}</p>}
          </div>
        </div>
        <div className="profile-actions">
          {account && (startup || person) && !newsTab && <RefreshIntelligence id={entity.id} csrf={account.csrf} />}
          {account && <form action="/account-api/bookmarks" method="post">
            <input type="hidden" name="csrf" value={account.csrf} />
            <input type="hidden" name="operation" value="save" />
            <input type="hidden" name="entity_id" value={entity.id} />
            <Button type="submit" variant="secondary">Bookmark</Button>
          </form>}
          {!newsTab && <Button asChild variant="secondary"><a href="#evidence-heading">{entity.source_count ?? new Set(entity.evidence.map((item) => item.url)).size} checked sources</a></Button>}
          {startup && <Button asChild variant="secondary"><Link href={`/compare?${new URLSearchParams({ left: entity.id })}`}>Compare</Link></Button>}
          {startup && <Button asChild variant="secondary"><Link href={account ? `/claim-company?${new URLSearchParams({ company: entity.name })}` : "/onboarding?edit=1&role=founder&goal=list"}>Claim company</Link></Button>}
        </div>
        {account && <Suspense fallback={<p className="profile-project-loading" role="status">Loading project options…</p>}>
          <ProfileShortlist csrf={account.csrf} entityId={entity.id} />
        </Suspense>}
      </header>
      {(startup || person) && <nav className="profile-sections" aria-label="Profile tabs">
        <Button asChild variant={newsTab ? "secondary" : "primary"} size="compact">
          <Link href={`/entities/${entity.id}`} aria-current={!newsTab ? "page" : undefined}>Profile</Link>
        </Button>
        <Button asChild variant={newsTab ? "primary" : "secondary"} size="compact">
          <Link prefetch={false} href={`/entities/${entity.id}?tab=news`} aria-current={newsTab ? "page" : undefined}>Latest news</Link>
        </Button>
      </nav>}
      {newsTab ? <Suspense fallback={<p role="status">Loading company news…</p>}><CompanyNews id={entity.id} csrf={account?.csrf} /></Suspense> : <>
      <nav className="profile-sections" aria-label="Profile sections">
        {sections.map(([id, label]) => <Button key={id} asChild variant="secondary" size="compact"><a href={`#${id}`}>{label}</a></Button>)}
      </nav>
      {startup && <Suspense fallback={<p role="status">Loading company analytics…</p>}>
        <CompanyAnalyticsSection key={entity.id} id={entity.id} name={entity.name} />
      </Suspense>}
      {!newsTab && <Suspense fallback={<p role="status">Loading research coverage…</p>}>
        <DeepResearchSection id={entity.id} name={entity.name} csrf={account?.csrf} company={startup}
          relations={[...entity.founders, ...entity.related]} />
      </Suspense>}
      <div className="profile-columns">
        <div className="profile-stack">
          {!!entity.growth?.length && <GrowthHistory events={entity.growth} />}
          <section className="profile-panel" aria-labelledby="overview-heading">
            <h2 id="overview-heading">{startup ? "Company overview" : person ? "Professional overview" : "Overview"}</h2>
            <p>{entity.summary}</p>
            {entity.event_starts_on && <p><time dateTime={entity.event_starts_on}>{entity.event_starts_on}</time>{entity.event_ends_on && entity.event_ends_on !== entity.event_starts_on && <> to <time dateTime={entity.event_ends_on}>{entity.event_ends_on}</time></>}</p>}
          </section>
          {entity.founders.length > 0 && <section className="profile-panel" aria-labelledby="founders-heading">
            <h2 id="founders-heading">Founding team</h2>
            <ProfileLinks items={entity.founders} />
          </section>}
          {visibleGroups.map(([id, title, fields]) => {
            const rows = fields.map((field) => [field, entity.evidence.flatMap((item, index) => item.field === field ? [{ item, index }] : [])] as const);
            return <section className="profile-panel" key={id} aria-labelledby={id}>
              <h2 id={id}>{title}</h2>
              <dl className="profile-facts">{rows.filter(([, facts]) => facts.length > 0).map(([field, facts]) => <div key={field}>
                <dt>{labels[field]}</dt>
                <dd>{facts.map(({ item, index }) => <p key={index}>{field === "website" ? <ProfileSourceLink href={item.url}>{item.value}</ProfileSourceLink> : item.value} {factLink(index)}</p>)}</dd>
              </div>)}</dl>
            </section>;
          })}
          {!!entity.related.length && <section className="profile-panel" aria-labelledby="related-heading">
            <h2 id="related-heading">{relatedHeading}</h2><ProfileLinks items={entity.related} />
          </section>}
        </div>
        <aside className="profile-stack" aria-label="Contact and evidence">
          {hasContact && <section className="profile-panel" aria-labelledby="contact-heading">
            <h2 id="contact-heading">Professional contact</h2>
            {contacts.length ? <ul className="profile-relations">{contacts.map((item) => <li key={item.url}>
              <p>{item.value} {factLink(entity.evidence.indexOf(item))}</p><ProfileSourceLink href={item.url}>{item.title}</ProfileSourceLink>
              {item.checked_on && <small>Checked <time dateTime={item.checked_on}>{item.checked_on}</time></small>}
            </li>)}</ul> : null}
            {!!entity.social_profiles.length && <ul className="profile-relations">{entity.social_profiles.map((item) => <li key={item.url}>
              <ProfileSourceLink href={item.url}>{item.channel === "linkedin" ? "LinkedIn" : item.channel === "x" ? "X" : item.channel === "instagram" ? "Instagram" : item.title}</ProfileSourceLink>
              <small>Retrieved <time dateTime={item.fetched_at}>{item.fetched_at.slice(0, 10)}</time></small>
            </li>)}</ul>}
          </section>}
          {startup && entity.enrichment && !entity.enrichment.available &&
            <p><a href="#analytics-heading">Research company information</a> using websites and public news.</p>}
          {entity.enrichment && (!startup || entity.enrichment.available || entity.enrichment.sections.length > 0) && <ProfileEnrichment key={entity.id} initial={entity.enrichment} entityId={entity.id} csrf={account?.csrf} />}
          <section className="profile-panel" aria-labelledby="evidence-heading">
            <h2 id="evidence-heading">Source evidence</h2>
            {entity.evidence.length ? <ol className="profile-evidence">{entity.evidence.map((item, index) =>
              <li key={`${item.field}:${item.url}`} id={`source-${index + 1}`}>
                <ProfileSourceLink href={item.url}>{item.title}</ProfileSourceLink>
                <small>{labels[item.field] ?? item.field.replaceAll("_", " ")} · Source checked{item.checked_on && <> <time dateTime={item.checked_on}>{item.checked_on}</time></>}</small>
                <p>{item.value}</p>
              </li>)}</ol> : <p>No checked source evidence is available.</p>}
          </section>
        </aside>
      </div>
      </>}
    </main>
  );
}

async function DeepResearchSection({ id, name, csrf, relations, company }: {
  id: string; name: string; csrf?: string; relations: Relationship[]; company: boolean;
}) {
  const response = await directoryRequest(`/api/v1/entities/${encodeURIComponent(id)}/deep-research`, new URLSearchParams());
  const initial: ResearchState | null = response?.ok ? await response.json() : null;
  return <DeepResearch key={id} initial={initial} entityId={id} name={name} csrf={csrf} relations={relations} company={company} />;
}
