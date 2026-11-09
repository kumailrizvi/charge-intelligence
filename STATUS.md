# chrge: status as of November 9, 2026

## What's in this zip

| Folder | What it is |
|---|---|
| `app/index.html` | The whole chrge prototype in one file: landing page, sign-up flow, Permit leads, Area insights, Tenders, Bid packs, Your company. Open it in a browser. |
| `scraper-and-opint-app/` | The fixed Opint repo: `scraper.py` for 10 cities, Supabase migrations, GitHub Action, and the original React app patched. See its README to switch it on. |
| `data-scripts/` | The one-off scripts used to build the area maps, census, new-homes and business-licence data baked into the app. |

**Important:** the AI features (Rank for my company, Plan my pitch, Build bid pack) and saved profiles/history use Claude's artifact runtime. They work when the app is opened from its claude.ai link. Opened as a plain file, browsing works but those buttons show "Claude isn't available in this view." In v1 they move to your own server and API key.

---

## Working, with real data

**Permit leads**
- 11,062 real commercial permits from official open data: Toronto, Mississauga, Brampton, Caledon, Oakville, Burlington, Calgary, Edmonton, Vancouver, Winnipeg (last 12 months).
- Real addresses, descriptions, costs, dates and stages. Toronto locations from the City's address points; other cities publish coordinates.
- Interactive map: pan, zoom, ward and city filters, popups. Dashed areas = cities with no public permit data.
- Search, filters, quick views (New tenants, Leasing signals, Big projects, Opening soon), "Google it" and "Maps" links.

**Area insights**
- 329 postal areas: 2021 Census Profile by FSA from Statistics Canada's API (population, homes, age, income, household size, renters, born outside Canada, countries of birth, home languages).
- City populations: StatCan July 1, 2025 estimates (table 17-10-0155) and medium-growth projections to 2035 (table 17-10-0162).
- New homes coming: dwelling units in the last 12 months of permits (Toronto, Oakville, Caledon, Burlington, Calgary, Edmonton, Winnipeg).
- Businesses already here: active business licences by postal area (Toronto, Calgary, Vancouver) and StatCan Canadian Business Counts, December 2025, for every city.
- Official StatCan 2021 postal-area boundaries.

**Tenders**
- 865 open federal tenders from CanadaBuys open data, with real document links and access labels (pre-qualified only, ACAN, etc.).

**Scraper (in the repo)**
- Pulls all 10 cities live, geocodes Toronto, filters to commercial work, scores leads, upserts to Supabase. Tested against live data today.

---

## Working, but calculated by chrge (not official figures)

- **Signal scores and reasons** on permit leads: chrge's rules (change of use, tenant fit-out, cost, stage, recency).
- **Business-type categories:** chrge's reading of permit text.
- **Demand scores** in Area insights: chrge's formula ranking areas within a region; "90" = top 10% in that region, not an absolute measure.
- **"Fewer / more than a typical area"**: compared with the median postal area in the same city.
- **People per km²:** population ÷ official land area.
- **Which city an area belongs to:** by the area's centre point, using OpenStreetMap city outlines.

## Working, AI-generated (only on the claude.ai link)

- Rank for my company (permits and tenders), Plan my pitch, Bid packs from uploaded PDFs, with every quote checked against the file in the browser.

---

## Sample / placeholder (not real)

- **The example bid pack** ("Town of Riverbend" janitorial tender): made up, labelled as an example.
- **Sign up / log in / Google sign-in:** screens only. Nothing is checked or stored on a server; name and company stay in the browser. Passwords are never stored.
- **Pricing** on the landing page: proposed, not live; there's no billing.
- **"Daily alerts", "exports for your CRM", "team members"** on the pricing cards: not built yet.
- The separate **design-canvas landing page** (Leadtime/chrge) uses illustrative example leads in its hero; the in-app landing uses real permits.

---

## Snapshot, not live

All data in `app/index.html` is a snapshot from November 8–9, 2026. Nothing refreshes on its own until the scraper runs daily into Supabase and v1 reads from it.

---

## Pending (v1, in priority order)

1. Backend: Supabase database, daily scraper running, app reads live data.
2. Real auth: accounts, password reset, server-side profiles and saved leads.
3. Billing: Stripe subscriptions, paid features enforced on the server.
4. AI on your own API key, with per-plan limits and cost tracking.
5. Daily email alerts of new matching leads and tenders.
6. Contacts: business name, phone and website per lead (Google Places or licence matching).
7. Lead pipeline: contacted → meeting → won, notes, reminders.
8. Legal: terms, privacy policy (PIPEDA), data attributions, CASL-safe outreach, employment agreement check.

## Later

- Permits for Vaughan, Markham, Richmond Hill, Durham (no public feeds; needs city requests or a paid source).
- Provincial and municipal tenders (Ontario first).
- Award history and recompete alerts from CanadaBuys.
- Company document library and proposal drafting.
- Street-level base map (Mapbox/Leaflet tiles).
- OpenStreetMap business layer for areas without licence data.
- 2026 census data as it releases (from February 2027).
- Selling aggregated data (Step 2).
