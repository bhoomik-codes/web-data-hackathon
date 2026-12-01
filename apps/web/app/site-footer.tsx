import Image from "next/image";
import Link from "next/link";

const groups = [
  { title: "Explore", links: [
    ["/discover?kind=startup", "Startups"],
    ["/discover?kind=founder", "Founders"],
    ["/discover?kind=investor", "Investors"],
    ["/discover?kind=event", "Events"],
  ] },
  { title: "Research", links: [
    ["/research", "AI Discovery Assistant"],
    ["/compare", "Compare startups"],
    ["/projects", "Research projects"],
  ] },
  { title: "NODE0", links: [
    ["/entities/jaipur-startup-ecosystem", "Jaipur ecosystem"],
    ["/architecture", "Architecture"],
    ["/sitemap", "Sitemap"],
  ] },
];

export function SiteFooter() {
  return <footer className="site-footer">
    <div className="shell footer-grid">
      <div className="footer-brand">
        <Link className="wordmark" href="/">
          <Image src="/brand/node0-symbol.webp" alt="" width={34} height={34} unoptimized />
          NODE0
        </Link>
        <p>Explore Jaipur’s startups, founders and investors in one directory.</p>
      </div>
      <nav className="footer-nav" aria-label="Footer navigation">
        {groups.map(({ title, links }) => <section key={title}>
          <h2>{title}</h2>
          <ul>{links.map(([href, label]) => <li key={href}><Link href={href} prefetch={false}>{label}</Link></li>)}</ul>
        </section>)}
      </nav>
      <div className="footer-wordmark" aria-hidden="true">NODE0</div>
    </div>
  </footer>;
}
