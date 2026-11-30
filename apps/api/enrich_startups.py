"""Operator-only startup enrichment. Directory requests never import this module."""

import argparse
import re
from datetime import datetime, timezone
from urllib.parse import urlsplit

import httpx
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from database import Session
from models import EnrichmentSnapshot, Entity
from research import SCRAPINGDOG_KEY
from research_worker import BASE as SCRAPINGDOG_BASE, ProviderFailure, provider_get, safe_url

CHANNELS = ("google", "linkedin", "instagram", "x")
CURATED = {
    "scrapingdog": {
        "linkedin": "https://www.linkedin.com/company/scrapingdog/",
        "x": "https://x.com/scrapingdog",
    },
}
SITES = {"linkedin": "linkedin.com/company", "instagram": "instagram.com", "x": "x.com"}


def clipped(value, size):
    return " ".join(value.split())[:size] if isinstance(value, str) else ""


def matches_platform(url, channel):
    hostname = urlsplit(url).hostname or ""
    site = SITES[channel].split("/", 1)[0]
    return (hostname == site or hostname.endswith("." + site)) and (
        channel != "linkedin" or urlsplit(url).path.startswith("/company/")
    )


def search(client, company, channel):
    site = f" site:{SITES[channel]}" if channel != "google" else ""
    response = provider_get(client, SCRAPINGDOG_BASE + "/google/", {
        "query": f'"{company}" Jaipur{site}', "country": "in", "page": 0,
    })
    data = response.json()
    rows = data.get("organic_data", data.get("organic_results", [] if "search_information" in data else None))
    if not isinstance(rows, list):
        raise ProviderFailure("Unexpected search results format.")
    results = []
    seen = set()
    for row in rows[:5]:
        if not isinstance(row, dict):
            continue
        url = safe_url(row.get("link"))
        title = clipped(row.get("title"), 180)
        if not url or url in seen or not title or (channel != "google" and not matches_platform(url, channel)):
            continue
        seen.add(url)
        results.append({"url": url, "title": title, "excerpt": clipped(row.get("snippet"), 500),
                        "verification": "pending_review"})
    return results


def direct_profile(client, channel, url, company):
    slug = urlsplit(url).path.rstrip("/").rsplit("/", 1)[-1]
    if channel == "instagram":
        response = provider_get(client, SCRAPINGDOG_BASE + "/scrape", {"url": url, "dynamic": "false"})
        if not response.text.strip():
            raise ProviderFailure("Empty Instagram profile response.")
        return [{"url": url, "title": company, "excerpt": "", "verification": "official_link"}]
    if channel == "linkedin":
        response = provider_get(client, SCRAPINGDOG_BASE + "/profile", {"id": slug, "type": "company"})
    else:
        response = provider_get(client, SCRAPINGDOG_BASE + "/x/profile", {"profileId": slug})
    data = response.json()
    if isinstance(data, list) and data:
        data = data[0]
    if not isinstance(data, dict):
        raise ProviderFailure("Unexpected company profile format.")
    title = clipped(data.get("name") or data.get("company_name") or company, 180)
    return [{"url": url, "title": title, "excerpt": clipped(data.get("description") or data.get("about"), 500),
             "verification": "official_link"}]


def capture(client, entity_id, channel, refresh):
    with Session.begin() as db:
        entity = db.scalar(select(Entity).where(
            Entity.id == entity_id, Entity.kind == "startup", Entity.published.is_(True),
        ))
        if not entity:
            raise ValueError("Only published startup IDs can be enriched.")
        db.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(f"node0:{entity_id}:{channel}", 0))))
        existing = db.get(EnrichmentSnapshot, (entity_id, channel))
        if existing is not None and not refresh:
            return "cached", len(existing.results)
        direct = CURATED.get(entity_id, {}).get(channel)
        if direct:
            try:
                results = direct_profile(client, channel, direct, entity.name)
            except ProviderFailure as error:
                if channel != "linkedin" or "HTTP 400" not in str(error):
                    raise
                candidates = search(client, entity.name, channel)
                matched = next((row for row in candidates
                                if urlsplit(row["url"]).path.rstrip("/") == urlsplit(direct).path.rstrip("/")), None)
                results = [{"url": direct, "title": entity.name,
                            "excerpt": matched["excerpt"] if matched else "",
                            "verification": "official_link"}]
        else:
            results = search(client, entity.name, channel)
        statement = insert(EnrichmentSnapshot).values(
            entity_id=entity.id, channel=channel, fetched_at=datetime.now(timezone.utc), results=results,
        )
        db.execute(statement.on_conflict_do_update(
            index_elements=[EnrichmentSnapshot.entity_id, EnrichmentSnapshot.channel],
            set_={"fetched_at": statement.excluded.fetched_at, "results": statement.excluded.results},
        ))
        return "stored", len(results)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("startup", nargs="+", help="Published startup IDs")
    parser.add_argument("--channel", choices=CHANNELS, action="append")
    parser.add_argument("--refresh", action="store_true", help="Explicitly spend credits to refresh saved snapshots")
    args = parser.parse_args()
    if not SCRAPINGDOG_KEY:
        parser.error("SCRAPINGDOG_API_KEY is required.")
    if len(args.startup) > 10 or any(not re.fullmatch(r"[a-z0-9-]{1,128}", value) for value in args.startup):
        parser.error("Supply up to ten valid startup IDs.")
    failures = 0
    with httpx.Client(timeout=httpx.Timeout(35, connect=7)) as client:
        for entity_id in dict.fromkeys(args.startup):
            for channel in dict.fromkeys(args.channel or CHANNELS):
                try:
                    state, count = capture(client, entity_id, channel, args.refresh)
                    print(f"{entity_id} {channel}: {state} ({count} results)", flush=True)
                except (ProviderFailure, ValueError, AttributeError, TypeError) as error:
                    failures += 1
                    reason = str(error) if isinstance(error, ProviderFailure) else type(error).__name__
                    print(f"{entity_id} {channel}: failed ({reason})", flush=True)
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(main())
