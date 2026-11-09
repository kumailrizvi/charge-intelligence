# chrge permit leads (formerly OPINT)

Finds businesses before they open: commercial building permits in ten Canadian cities,
geocoded, categorised and scored. React + Vite + Supabase, deployed on Vercel.

## What changed in v3
- **Scraper runs again.** Dependencies match `requirements.txt` (requests, python-dotenv only);
  it upserts through the Supabase REST API and fails loudly instead of silently.
- **Real map locations.** Toronto permits are geocoded from the City's Address Points
  dataset (permit `GEO_ID` = `ADDRESS_POINT_ID`). The old random coordinates are gone.
- **Stable IDs.** `TOR-<permit number>-<revision>`, so daily runs update rows instead of duplicating them.
- **Commercial leads only.** Building permits for non-residential work, tenant fit-outs and
  changes of use. Houses, plumbing-only and HVAC-only permits are filtered out.
- **Better signals.** Change of use (e.g. Vacant to Restaurant), new-tenant fit-outs, estimated
  cost and permit stage drive the score, and each lead stores the reasons (`signal_reasons`).
- **Whole-word categories.** "space" is no longer a spa, "entire" is no longer auto.
- **Ten cities, all verified live.** Toronto, Mississauga, Brampton, Caledon, Oakville, Burlington, Calgary, Edmonton, Vancouver and Winnipeg,
  each from its official open-data API. Run a subset with `python scraper.py --cities calgary edmonton`
  (Toronto always runs). One failing city is logged and skipped; it never stops the run.
- **Security.** Permits readable by signed-in users only; users can no longer set their own plan.
- Removed the GitHub Pages and Cloudflare deploy leftovers. Vercel is the only deploy target.

## Setup
1. Supabase SQL Editor: run `supabase_setup.sql` (first time only), then
   `supabase/migrations/002_permits_v3.sql`.
2. GitHub repo secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`.
3. Actions → "chrge permit scraper" → Run workflow (then it runs daily at 3am Toronto time).
4. After the first successful run, run `supabase/migrations/003_remove_old_rows.sql` once to
   delete the old scraper's rows (random coordinates, duplicate ids).

## Local
```bash
pip install -r requirements.txt
python scraper.py --dry-run          # writes permits.json, touches nothing
npm install && npm run dev
```
