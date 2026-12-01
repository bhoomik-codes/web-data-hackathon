"""On-demand EnrichmentAPI snapshots for published founder and startup profiles."""

import json
import os
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import func, select
from starlette.concurrency import run_in_threadpool

from accounts import authorized_form
from database import Session
from models import Claim, EnrichmentSnapshot, Entity, Relationship, Role, Source
from research import SCRAPINGDOG_KEY
from research_worker import ProviderFailure, provider_get, structured_rows

router = APIRouter()
CHANNEL = "profile_enrichment"
FOUNDER_LOOKUP_CHANNEL = "founder_serp"
CACHE_TTL = timedelta(days=7)
GOOGLE_INDIA = {"country": "in", "domain": "google.com", "location": "India", "language": "en"}
FOUNDER_RELATIONSHIPS = ("founder_of", "cofounder_of", "cofounder_cto_of", "founded")
CURATED = {
    "manthan-koolwal": "https://www.linkedin.com/in/manthan-koolwal-19639115a/",
    "darshan-khandelwal": "https://www.linkedin.com/in/darshan-khandelwal-6b405b228/",
    "hackingly": "https://www.linkedin.com/company/hackingly/",
}


class EnrichmentAccessError(HTTPException):
    def __init__(self):
        super().__init__(503, "EnrichmentAPI denied access. Check the API key, account verification, or remaining credits.")


def public_url(value):
    if not isinstance(value, str) or len(value) > 2048 or any(c.isspace() or ord(c) < 32 for c in value):
        return None
    try:
        url = urlsplit(value)
        if url.scheme == "https" and url.hostname and not url.username and not url.password:
            return value
    except ValueError:
        pass
    return None


def linkedin_id(value, prefix):
    url = urlsplit(public_url(value) or "")
    if url.hostname not in ("linkedin.com", "www.linkedin.com") and not (
        url.hostname and url.hostname.endswith(".linkedin.com")
    ):
        return None
    match = re.fullmatch(rf"/{prefix}/([a-zA-Z0-9][a-zA-Z0-9_-]{{0,127}})/?", url.path)
    return match[1].lower() if match else None


def profile_state(db, entity):
    company = entity.kind == "startup"
    if not company:
        founder = entity.kind == "person" and (
            db.get(Role, (entity.id, "founder")) is not None
            or db.scalar(select(Relationship.origin_id).where(
                Relationship.origin_id == entity.id,
                Relationship.kind.in_(FOUNDER_RELATIONSHIPS),
            ).limit(1)) is not None
        )
        if not founder:
            return None
    prefix = "company" if company else "in"
    urls = list(db.scalars(
        select(Source.url).join(Claim, Claim.source_id == Source.id)
        .where(Claim.entity_id == entity.id, Claim.status == "source_checked")
    ))
    urls.extend(db.scalars(select(Claim.value).where(
        Claim.entity_id == entity.id, Claim.status == "source_checked", Claim.field == "official_profile",
    )))
    official = db.get(EnrichmentSnapshot, (entity.id, "linkedin"))
    if official:
        urls.extend(row.get("url") for row in official.results if row.get("verification") == "official_link")
    if entity.id in CURATED:
        urls.append(CURATED[entity.id])
    identifiers = {slug for url in urls if (slug := linkedin_id(url, prefix))}
    slug = next(iter(identifiers)) if len(identifiers) == 1 else None
    saved = db.get(EnrichmentSnapshot, (entity.id, CHANNEL))
    if saved and (not saved.results or (identifiers and saved.results[0].get("profile_id") != slug)):
        saved = None
    if not identifiers and saved:
        slug = saved.results[0].get("profile_id")
    return company, slug, saved


def view_state(state):
    if state is None:
        return None
    company, slug, saved = state
    return {
        "available": bool(slug or SCRAPINGDOG_KEY),
        "configured": bool(SCRAPINGDOG_KEY or os.getenv("ENRICHMENT_API_KEY", "").strip()),
        "updated_at": saved.fetched_at if saved else None,
        "provider": saved.results[0].get("provider", "EnrichmentAPI") if saved else None,
        "fresh": bool(saved and datetime.now(timezone.utc) - saved.fetched_at < CACHE_TTL),
        "sections": saved.results[0]["sections"] if saved else [],
    }


def text_value(value):
    if isinstance(value, str):
        return value.strip()[:4000]
    if type(value) in (int, float):
        return str(value)
    if isinstance(value, list):
        return ", ".join(filter(None, (text_value(item) for item in value[:24] if isinstance(item, str))))
    return ""


def fields(data, mapping):
    return [{"label": label, "value": value} for key, label in mapping if (value := text_value(data.get(key)))]


def rows(data, keys, title_keys, mapping, url_key=None):
    result = []
    for key in keys:
        entries = data.get(key)
        if not isinstance(entries, list):
            continue
        for item in entries[:20]:
            if isinstance(item, str) and (title := text_value(item)):
                result.append({"title": title, "fields": []})
            elif isinstance(item, dict):
                title = next((value for k in title_keys if (value := text_value(item.get(k)))), "")
                if title:
                    result.append({"title": title, "fields": fields(item, mapping),
                                   "url": public_url(item.get(url_key)) if url_key else None})
    return result


def structured_profile(data, company, source):
    sections = []

    def add(title, facts=(), entries=()):
        if facts or entries:
            sections.append({"title": title, "fields": list(facts), "entries": list(entries)})

    if company:
        data = dict(data)
        aliases = {"about": r"description|company_description", "founded": r"founded_year|year_founded",
                   "headquarters": r"hq|location", "employee_count": r"employees_count|headcount",
                   "website": r"company_website|website_url", "specialties": r"specialities|specializations"}
        for field, pattern in aliases.items():
            if not text_value(data.get(field)):
                value = next((value for key, value in data.items()
                              if re.fullmatch(pattern, re.sub(r"[^a-z0-9]+", "_", key.casefold()))
                              and text_value(value)), None)
                if value is not None:
                    data[field] = value
        add("Company overview", fields(data, (
            ("tagline", "Tagline"), ("about", "About"), ("industry", "Industry"),
            ("industries", "Industries"), ("company_size", "Company size"),
            ("company_size_on_linkedin", "Employees on LinkedIn"), ("employee_count", "Employee count"),
            ("type", "Company type"), ("headquarters", "Headquarters"), ("follower_count", "LinkedIn followers"),
            ("founded", "Founded"), ("specialties", "Specialties"),
        )))
        add("Leadership", entries=rows(data, ("leadership", "executives"), ("name", "full_name"),
                                       (("title", "Title"), ("role", "Role")), "linkedin_url"))
        add("Recent company updates", entries=rows(data, ("updates",), ("article_title", "text"),
            (("article_posted_date", "Posted"), ("total_likes", "Likes")), "article_link"))
        funding = data.get("funding")
        facts = fields(data, (("total_funding", "Total funding"), ("funding_stage", "Stage")))
        if isinstance(funding, dict):
            facts += fields(funding, (("total_raised", "Total raised"), ("currency", "Currency"),
                                      ("last_round_type", "Latest round"), ("last_round_date", "Latest round date")))
        elif isinstance(funding, str) and funding.strip():
            facts += [{"label": "Funding", "value": text_value(funding)}]
        add("Funding", facts, rows(data, ("funding_rounds",), ("name", "type", "round"),
                                   (("amount", "Amount"), ("date", "Date"))))
    else:
        add("Professional overview", fields(data, (("name", "Name"), ("current_role", "Current role"),
            ("current_company", "Company"), ("location", "Location"), ("headline", "Headline"), ("about", "Biography"),
            ("connections", "LinkedIn connections"), ("followers", "LinkedIn followers"))))
        dates = (("start_date", "From"), ("end_date", "To"))
        add("Professional experience", entries=rows(data, ("experience",), ("title", "position", "company", "company_name"),
            (("company", "Company"), ("location", "Location"), *dates, ("description", "Details")), "company_website"))
        add("Education", entries=rows(data, ("education",), ("institution", "school", "school_name"),
            (("degree", "Degree"), ("field", "Field"), ("start_year", "From"), ("end_year", "To"), *dates)))
        add("Skills", entries=rows(data, ("skills",), ("name", "skill"), ()))
        add("Achievements", entries=rows(data, ("achievements", "honors", "awards", "certifications"),
            ("title", "name"), (("issuer", "Issuer"), ("date", "Date"), ("description", "Details")), "url"))
        add("Recent LinkedIn activity", entries=rows(data, ("activities",), ("text",),
            (("author", "Author"),), "link"))
    if not sections:
        raise HTTPException(502, "The provider returned no usable profile details.")
    links = [{"title": "LinkedIn profile", "url": source, "fields": []}]
    for key, label in (("website", "Website"), ("company_website", "Company website"),
                       ("github_url", "GitHub"), ("twitter_url", "X")):
        if url := public_url(data.get(key)):
            links.append({"title": label, "url": url, "fields": []})
    add("Professional links" if not company else "Company links", entries=links)
    return sections


def scrapingdog_profile(company, slug):
    try:
        with httpx.Client(timeout=httpx.Timeout(55, connect=8)) as client:
            response = provider_get(client, "https://api.scrapingdog.com/profile", {
                "id": slug, "type": "company" if company else "profile",
            })
        items = response.json()
    except ProviderFailure as error:
        raise HTTPException(502, f"Scrapingdog LinkedIn profile retrieval failed. {error}") from None
    except ValueError:
        raise HTTPException(502, "Scrapingdog returned an unreadable LinkedIn profile response.") from None
    data = items[0] if isinstance(items, list) and len(items) == 1 else items
    identity_field = "universal_name_id" if company else "public_identifier"
    if not isinstance(data, dict) or str(data.get(identity_field, "")).casefold() != slug:
        raise HTTPException(502, "Scrapingdog did not return a matching profile.")
    return data


def company_key(value):
    return re.sub(r"[\W_]+", "", re.sub(r"(?:\s+(?:private|pvt\.?|limited|ltd\.?|llp))+$", "", value.casefold().strip()))


def discover_company(entity):
    query = " ".join(re.sub(r'[^\w &.-]', " ", entity.name).split())
    with httpx.Client(timeout=httpx.Timeout(18, connect=6)) as client:
        results = structured_rows(client, "/google", {**GOOGLE_INDIA, "query": f'"{query}" {entity.location} site:linkedin.com/company'},
                                  "organic_results", "organic_data")
    candidates = set()
    for result in results[:10]:
        slug = linkedin_id(result.get("link"), "company") or linkedin_id(result.get("redirect_link"), "company")
        title = re.sub(r"\s+[|–—-]\s+LinkedIn\s*$", "", str(result.get("title") or ""), flags=re.I)
        if slug and company_key(entity.name) in {company_key(title), company_key(slug)}:
            candidates.add(slug)
    return next(iter(candidates)) if len(candidates) == 1 else None


def search_words(value):
    return " ".join(re.findall(r"[^\W_]+", value.casefold()))


def founder_linkedin_match(results, name, affiliations):
    candidates = set()
    for result in results[:10]:
        slug = linkedin_id(result.get("link"), "in") or linkedin_id(result.get("redirect_link"), "in")
        title = f" {search_words(text_value(result.get('title')))} "
        evidence = title + search_words(text_value(result.get("snippet"))) + " "
        if slug and f" {name} " in title and (not affiliations or any(f" {term} " in evidence for term in affiliations)):
            candidates.add(slug)
    return next(iter(candidates)) if len(candidates) == 1 else None


def discover_founder(db, entity):
    companies = list(db.scalars(select(Entity.name).join(Relationship, Relationship.target_id == Entity.id)
        .where(Relationship.origin_id == entity.id, Relationship.kind.in_(FOUNDER_RELATIONSHIPS),
               Entity.published.is_(True)).order_by(Entity.name).limit(5)))
    affiliations = sorted({term for company in companies for part in re.split(r"[()]", company)
                           if len(term := search_words(part)) >= 3}, key=lambda term: (len(term), term))
    if not affiliations and (locality := search_words(entity.location.split(",")[0])):
        affiliations = [locality]
    name = search_words(entity.name)
    if len(name.split()) < 2:
        return None

    signature = ["google-india", name, *affiliations]
    now = datetime.now(timezone.utc)
    # The lookup is reusable even if the enrichment provider rejects a later request.
    with Session.begin() as lookup_db:
        snapshot = lookup_db.get(EnrichmentSnapshot, (entity.id, FOUNDER_LOOKUP_CHANNEL))
        entry = snapshot.results[0] if snapshot and snapshot.results else {}
        if entry.get("query") == signature and now - snapshot.fetched_at < CACHE_TTL:
            return entry.get("profile_id")
        context = " OR ".join(f'"{term}"' for term in affiliations[:5])
        query = f'"{name}"' + (f" ({context})" if context else "") + " site:linkedin.com/in/"
        with httpx.Client(timeout=httpx.Timeout(18, connect=6)) as client:
            results = structured_rows(client, "/google", {
                **GOOGLE_INDIA, "query": query,
            }, "organic_results", "organic_data")
        slug = founder_linkedin_match(results, name, affiliations)
        if snapshot is None:
            snapshot = EnrichmentSnapshot(entity_id=entity.id, channel=FOUNDER_LOOKUP_CHANNEL)
            lookup_db.add(snapshot)
        snapshot.results = [{"query": signature, "profile_id": slug}]
        snapshot.fetched_at = now
        return slug


def verify_company(data, expected):
    if expected:
        name = text_value(data.get("company_name") or data.get("name"))
        locality = re.split(r"[,;]", expected.location)[0].strip().casefold()
        places = " ".join(text_value(data.get(key)) for key in ("location", "headquarters", "locations")).casefold()
        if company_key(name) != company_key(expected.name) or not locality or not re.search(
            r"(?<!\w)" + re.escape(locality) + r"(?!\w)", places
        ):
            raise HTTPException(422, "The LinkedIn match could not be verified against the company name and location.")


def verify_profile(data, company, expected):
    if company:
        verify_company(data, expected)
    elif expected:
        name = text_value(data.get("name") or data.get("fullName"))
        if not name:
            name = " ".join(text_value(data.get(key)) for key in ("first_name", "last_name"))
        if not search_words(name) or search_words(name) != search_words(expected.name):
            raise HTTPException(422, "The LinkedIn profile name does not match this founder.")


def retrieve_scrapingdog(company, slug, expected=None):
    prefix = "company" if company else "in"
    data = scrapingdog_profile(company, slug)
    verify_profile(data, company, expected)
    return structured_profile(data, company, f"https://www.linkedin.com/{prefix}/{slug}/")


def retrieve(company, slug, key, expected=None):
    if not slug:
        raise HTTPException(422, "A LinkedIn profile ID is required for enrichment.")
    endpoint, param, prefix = (
        ("https://api.enrichmentapi.io/company", "company_id", "company") if company
        else ("https://api.enrichmentapi.io/person", "profile_id", "in")
    )
    source = f"https://www.linkedin.com/{prefix}/{slug}/"
    try:
        with httpx.stream("GET", endpoint, params={param: slug, "api_key": key},
                          timeout=httpx.Timeout(45, connect=8), follow_redirects=False) as response:
            response.raise_for_status()
            body = bytearray()
            for chunk in response.iter_bytes(chunk_size=65536):
                body.extend(chunk)
                if len(body) > 2_000_000:
                    raise HTTPException(502, "The enrichment response exceeded the size limit.")
        data = json.loads(body)
    except httpx.HTTPStatusError as error:
        status = error.response.status_code
        if status in (404, 410):
            raise HTTPException(404, "The provider could not find this profile.") from None
        if status == 429:
            raise HTTPException(429, "The provider is busy. Try again later.") from None
        if status in (401, 402, 403):
            raise EnrichmentAccessError() from None
        if status in (408, 504):
            raise HTTPException(504, "The provider timed out. Try again later.") from None
        raise HTTPException(502, "The enrichment provider could not complete the request.") from None
    except httpx.TimeoutException:
        raise HTTPException(504, "The provider timed out. Try again later.") from None
    except (httpx.RequestError, ValueError):
        raise HTTPException(502, "The enrichment provider is temporarily unavailable.") from None
    if isinstance(data, list) and len(data) == 1:
        data = data[0]
    if not isinstance(data, dict):
        raise HTTPException(502, "Unexpected enrichment response.")
    identity = data.get("company_link" if company else "linkedin_url")
    if linkedin_id(identity, prefix) != slug:
        raise HTTPException(502, "The provider did not return a matching profile.")
    verify_profile(data, company, expected)
    return structured_profile(data, company, source)


def enrich(entity_id, linkedin_url=None):
    with Session.begin() as db:
        entity = db.get(Entity, entity_id)
        if not entity or not entity.published:
            raise HTTPException(404, "Profile not found.")
        locked = db.scalar(select(func.pg_try_advisory_xact_lock(
            func.hashtextextended(f"node0:{entity_id}:{CHANNEL}", 0)
        )))
        if not locked:
            raise HTTPException(409, "Enrichment is already running for this profile. Try again shortly.")
        state = profile_state(db, entity)
        if not state:
            raise HTTPException(422, "A source-checked LinkedIn profile is required.")
        company, slug, saved = state
        prefix = "company" if company else "in"
        if linkedin_url is not None:
            submitted = linkedin_id(linkedin_url, prefix)
            if not submitted:
                raise HTTPException(422, f"Enter a valid HTTPS LinkedIn /{prefix}/ profile URL.")
            if slug and submitted != slug:
                raise HTTPException(422, "This record already has a different verified LinkedIn profile.")
            slug = submitted
        cached = view_state(state)
        key = os.getenv("ENRICHMENT_API_KEY", "").strip()
        if cached["fresh"]:
            return cached
        discovered = not slug
        if discovered and SCRAPINGDOG_KEY:
            try:
                slug = discover_company(entity) if company else discover_founder(db, entity)
            except ProviderFailure as error:
                raise HTTPException(502, {"code": "linkedin_url_required",
                    "message": f"LinkedIn search failed. {error} Enter the LinkedIn URL to continue."}) from None
        if not slug:
            raise HTTPException(422, {"code": "linkedin_url_required",
                                     "message": "No matching LinkedIn profile was found. Enter the profile URL to continue."})
        if not SCRAPINGDOG_KEY and not key:
            raise HTTPException(503, "Profile enrichment is not configured.")
        expected = entity if linkedin_url is not None or discovered else None
        sections = None
        denied = False
        provider = "EnrichmentAPI"
        if key:
            try:
                sections = retrieve(company, slug, key, expected)
            except EnrichmentAccessError:
                if not SCRAPINGDOG_KEY:
                    raise
                denied = True
            except HTTPException as error:
                if discovered and error.status_code == 404:
                    raise HTTPException(422, {"code": "linkedin_url_required", "message":
                        "EnrichmentAPI could not load the LinkedIn result. Enter the profile URL to continue."}) from None
                raise
        if sections is None:
            try:
                sections = retrieve_scrapingdog(company, slug, expected)
            except HTTPException as error:
                message = f"EnrichmentAPI denied access. {error.detail}" if denied else error.detail
                if discovered and error.status_code in (404, 422, 502):
                    raise HTTPException(error.status_code, {"code": "linkedin_url_required",
                        "message": f"{message} If you have a different LinkedIn URL, enter it below."}) from None
                if denied:
                    raise HTTPException(error.status_code, message) from None
                raise
            provider = "Scrapingdog"
        if saved is None:
            saved = db.get(EnrichmentSnapshot, (entity_id, CHANNEL))
        if saved is None:
            saved = EnrichmentSnapshot(entity_id=entity_id, channel=CHANNEL)
            db.add(saved)
        saved.fetched_at = datetime.now(timezone.utc)
        saved.results = [{"profile_id": slug, "linkedin_url": f"https://www.linkedin.com/{prefix}/{slug}/",
                          "sections": sections, "provider": provider}]
        return view_state((company, slug, saved))


@router.post("/account-api/enrich-profile")
async def enrich_profile(request: Request):
    _, form = await authorized_form(request)
    entity_id = form.get("entity_id")
    if not isinstance(entity_id, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", entity_id):
        raise HTTPException(422, "Invalid profile identifier.")
    linkedin_url = form.get("linkedin_url")
    if linkedin_url is not None and (not isinstance(linkedin_url, str) or len(linkedin_url) > 2048):
        raise HTTPException(422, "Invalid LinkedIn profile URL.")
    return await run_in_threadpool(enrich, entity_id, linkedin_url.strip() if linkedin_url is not None else None)
