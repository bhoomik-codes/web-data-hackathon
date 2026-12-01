# NODE0

NODE0 helps Jaipur startup ecosystem participants discover people and organisations, verify claims, organise research and prepare outreach. [CONTEXT.md](CONTEXT.md) is the full product specification.

- [One-day release plan](docs/one-day-release-plan.md)
- [Hackathon scope and acceptance criteria](docs/mvp.md)
- [Architecture and data model](docs/architecture.md)
- [Brand kit](docs/brand-kit.md)
- [Free staging and deployment runbook](docs/deployment.md)
- [Legacy workbook mapping](docs/legacy-import.md)

## Local development

Use Docker with Compose, Node.js 24 or newer, and Python 3.12 or newer. Run these commands from the repository root in the API terminal.

```powershell
docker compose up -d --wait
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r apps/api/requirements.txt
.\.venv\Scripts\python.exe -m alembic -c apps/api/alembic.ini upgrade head
.\.venv\Scripts\python.exe apps/api/import_discovery.py --seed
.\.venv\Scripts\python.exe -m uvicorn main:app --app-dir apps/api --port 8016
```

In the web terminal, run:

```powershell
Set-Location apps/web
npm.cmd ci
npm.cmd run dev
```

Open [the directory](http://localhost:3000/discover) or [the interactive API docs](http://127.0.0.1:8016/docs). Run `npm.cmd run build` from apps/web for a production build.

The API reads the ignored root .env and uses the Compose database when DATABASE_URL is blank in development. Set APP_ENV and DATABASE_URL through the host's secret store in deployment. The web server defaults to the local API above. To use another API URL, set API_BASE_URL in apps/web/.env.local or in the web process environment. The root .env.example lists planned provider credentials.

To stage the legacy workbooks for review, run the import command with `--workbooks <directory>`. The resulting local review report tracks source rows and publication blockers. The public directory serves only published records, including the source-checked seed set.

### Windows launcher

After installing the Python and web dependencies, run `./start-node0.ps1` from PowerShell. It starts the local Compose database, applies migrations, loads the discovery seeds, and starts the API and Next.js on available loopback ports. It opens Discovery and the API docs after they are ready. Use `./start-node0.ps1 -NoBrowser` for terminal-only startup.

The launcher reuses healthy processes it started in this checkout. Logs and process IDs are under .startup-logs. For a separately configured database, use the manual startup steps above.

### Live development dashboard

Run `./dev-node0.ps1` in Windows Terminal. The launcher creates the Python virtual environment if needed, installs Python and npm dependencies, downloads Playwright Chromium, and prepares the local PostgreSQL database. Install Python 3.12+, Node.js 24+ and Docker Desktop once before using it. Run one Next.js development server for this checkout at a time.

The dashboard opens NODE0 in its own Chromium window. Use Tab and Shift+Tab to cycle between Browser, Backend and Frontend, and Q to quit. Next.js refreshes frontend edits automatically. The dashboard watches Python files, restarts FastAPI when they change, and refreshes Chromium when the API is ready. The Browser tab captures console messages, page errors and HTTP request results from the NODE0 tab it opens.

Each stream is saved in .startup-logs as JSON Lines with timestamps, levels and event types. Quitting closes the dashboard-owned web, API and browser processes. PostgreSQL stays running so the next launch can reuse it. Use `./dev-node0.ps1 -SmokeTest` to verify startup, console capture and keyboard navigation with headless Chromium.

If the Chromium download is unavailable, set NODE0_CHROMIUM_EXECUTABLE to the full path of an existing Chromium executable before running the launcher.

## Sign-in and first steps

In the root .env, set OIDC_ISSUER_URL to the provider's exact HTTPS issuer, OIDC_CLIENT_ID and OIDC_CLIENT_SECRET to its confidential web client credentials, and SESSION_SECRET to a randomly generated value of at least 32 characters. Set APP_BASE_URL to the browser-facing origin and register that origin plus /account-api/callback with the provider. For local development the default callback is http://localhost:3000/account-api/callback. Set APP_BASE_URL to the active web origin if the launcher chooses a different port. Restart the API after changing settings.

Onboarding uses the three roles and seven purposes. When several purposes are selected, listing a company takes priority and opens the founder claim portal. Alumni discovery otherwise selects student login. Other selections use general login. An Organize an Event selection sends a signed-in student or general user to ecosystem creation. Those users can also create ecosystems from Home. Without organization or company-claim tasks, sign-in opens the matching directory category or Home.

The student portal is selected by interest in alumni discovery. Founder claims are evidence submissions with pending review status. The public directory is available to guests. Sign-in requires a configured OIDC provider.

Use OPENROUTER_API_KEY and SCRAPINGDOG_API_KEY for the planned research integrations. The template sets the OpenRouter base URL and derives AI_API_KEY from OPENROUTER_API_KEY. Leave AI_MODEL blank until you choose a model. Google, GitHub, and managed OIDC sign-in each use their own client settings.

Google and GitHub sign-in are enabled when their respective CLIENT_ID and CLIENT_SECRET settings are present and SESSION_SECRET and APP_BASE_URL are valid. Register APP_BASE_URL plus /account-api/callback in each provider’s application. Accounts are keyed to their provider and immutable provider identifier. Signing in through two providers creates separate accounts.

## Live research worker

Start a worker alongside the API with `./.venv/Scripts/python.exe apps/api/research_worker.py` after applying migrations. Jobs are durable in PostgreSQL, use a bounded lease and retry count, and stay private to the requesting account. The initial release uses PostgreSQL for queue coordination. A worker makes one metered Scrapingdog search per attempt and may retrieve one page from the curated public sources. The default OpenRouter model is openrouter/free when AI_MODEL is blank. It receives the public source excerpts and the submitted question. Search results are candidates for review.

## Startup enrichment

Run `./.venv/Scripts/python.exe apps/api/enrich_startups.py scrapingdog saas-dekho funedulearn` to capture public Google, LinkedIn, Instagram and X evidence for the named startups. Known official handles use the LinkedIn company or X profile API. Instagram and other unconfirmed handles use platform-scoped Google searches. Results are persisted by startup and channel, including empty search snapshots. Use --refresh to explicitly collect a new snapshot. Only verified official profiles are displayed publicly. Other results remain candidates in the database. Directory visits read PostgreSQL and make no scraping calls.

## Profile pages and AI discovery

Company pages cover the product, customers, founders, milestones and published sources when evidence exists. Founder pages cover professional background, expertise and linked companies. The Jaipur ecosystem page links to companies, investors, support organisations and events. Account-created ecosystems have their own private pages. Editorial facts are seeded with primary-source citations and ordinary profile requests read the existing database.

The AI Discovery Assistant at /research supports startup, investor, partner and founder discovery. It ranks published candidates by evidence and search terms, uses live search when directory coverage is thin and credentials are configured, and asks OpenRouter for a cited relevance assessment. It can return source excerpts when synthesis is unavailable. Signed-in users can save directory candidates to their private project shortlist and prepare invitations from the project.

All three sign-in portals also support email and password registration. Passwords are hashed and attempts are rate-limited. Email registration is separate from Google and GitHub identities and currently has no email verification or password reset. Use the configured APP_BASE_URL for sign-in.

## Company analytics

Set `SCRAPINGDOG_API_KEY` and `GEMINI_API_KEY` in the backend's ignored root `.env` or the host secret store. `GEMINI_MODEL` is optional and defaults to `gemini-3.5-flash-lite`. Restart the API after changing settings.

Open a published company profile and sign in to generate or refresh its report. Saved reports are publicly readable and are reused for 24 hours. A global limit of eight refresh attempts per rolling day and a five-minute per-company cooldown cover both successful and failed requests. The API uses the existing PostgreSQL enrichment snapshot table.

Financial and workforce values require explicit figures and units in cited evidence. Charts keep currencies separate, use dated disclosures for funding history, and show unavailable data where evidence is missing. The peer radar derives relative ranks from reported metrics. Gemini commentary and SWOT assessments are shown with their source references.

### Company research backfill

The research worker also processes company analytics jobs. Signed-in users can use **Discover Missing Information** and keep browsing while research runs. Reports retain available evidence if a provider search fails. Source-checked milestones appear in the dashboard as soon as the directory seed is imported, even before a live report exists.

To backfill live company reports, configure both provider keys, have a worker running, and run
`python apps/api/backfill_company_analytics.py woodenstreet cardekho scrapingdog minimalist wijungle`.
Pass published entity IDs for specific companies or use `--limit` to enqueue a bounded batch. The worker applies the existing provider cooldown and daily budget.

## Deep entity research

Deep Research can use the existing `OPENROUTER_API_KEY` and `SCRAPINGDOG_API_KEY` together. Direct Gemini is preferred when `GEMINI_API_KEY` is configured, with OpenRouter as the fallback. OpenRouter uses `DEEP_RESEARCH_OPENROUTER_MODEL`, then `AI_MODEL`, then `openrouter/free`. All model output goes through the same schema and source checks. Optionally set `SERPAPI_API_KEY` for SerpApi or `SERPER_API_KEY` for Serper. If your setup uses `GOOGLE_SERP_API_KEY`, select its provider with `GOOGLE_SERP_PROVIDER=serpapi` or `serper`. `SCRAPINGDOG_API_KEY` provides backup search, news, public page retrieval and LinkedIn profiles. Deep Research keeps provider keys on the server. Set `DEEP_RESEARCH_CRAWL4AI=true` after installing Crawl4AI in the worker environment to parse HTML offline. The default parser also runs offline on the public HTML returned by Scrapingdog.

Start the research worker alongside the API. A published profile shows checked evidence before a live job runs. Signed-in users can request Deep Research. The worker records stages, evidence, field statuses, source counts, provider requests and elapsed time. It preserves cited company figures from the directory, caches completed reports for seven days, and bounds new jobs per rolling day and queries per entity with `DEEP_RESEARCH_DAILY_LIMIT` and `DEEP_RESEARCH_SEARCH_LIMIT`.

Queue existing records with `python apps/api/backfill_entity_research.py --kind founder --limit 10` or replace `founder` with `startup`, `person`, `organisation`, or `event`. Repeat the command to queue the next batch, add `--all` to walk all eligible records in batches, or supply published entity IDs to target known profiles. The worker drains the queue under the same budget. On Render, configure secrets on the web service and deploy the same revision to the web and worker processes. Research uses the existing PostgreSQL snapshot table.

## News and performance intelligence

Open **Latest news** on a company or professional profile to enrol it for cached background news refreshes. **Refresh Intelligence** queues work for signed-in users and honours the cooldown and daily request limit. Scrapingdog collects headlines and public source text. Gemini provides article summaries, sentiment and conditional impact when configured, with the existing OpenRouter setup as fallback. Historical source-checked announcements appear separately from live coverage.

Company analytics distinguishes individual rounds, annual disclosed funding and cumulative disclosed funding. A full date may represent a closing or announcement, as described by the source. Month- and year-only records retain their precision. Estimated or disputed amounts are excluded from disclosed totals. Performance benchmarks and peer comparisons use compatible reporting periods and units.

## Historical performance

Company profiles open in Combined mode. Solid markers preserve the reported observations, a solid line visually connects them, and a dashed line shows a separately derived mathematical scenario when the inputs support it. The explorer can also display Reported Data or Estimated Trend. The backend uses shape-preserving PCHIP for at least four sufficiently regular comparable observations and compound interpolation for sparse positive recurring revenue, comparable revenue, customer or user observations. Both methods stay within the observed date range and deterministic interpolation alone does not justify a statistical confidence interval. The research worker uses Scrapingdog and configured Google SERP providers for sources, then Gemini or the configured OpenRouter fallback for extraction and explanations. Calculated estimates live separately from the stored source claims.

Growth refreshes retain prior source-backed records and distinguish calendar and fiscal reporting periods when the source specifies them. Cumulative funding is a step chart of disclosed amounts with documented closing or announcement dates. Partial and coverage-only dates remain in the round timeline and annual totals.
