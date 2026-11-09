# chrge v1 implementation notes

## Completed in this change
- Added `004_lead_pipeline.sql`: a per-user lead pipeline for permit opportunities, with saved/contacted/meeting/won/lost stages, notes, follow-up dates, unique saved lead per user, indexes and row-level security.
- This is a **database migration only**, not yet a wired UI. Do not claim lead tracking is live until auth, the database, and frontend calls are connected.

## Deployment order
1. Create a Supabase project and configure the scraper secrets in GitHub Actions.
2. Run `supabase_setup.sql`, then `002_permits_v3.sql` and `003_remove_old_rows.sql` as appropriate (003 only after a successful scraper run).
3. Run `004_lead_pipeline.sql` in the Supabase SQL editor.
4. Implement real Supabase authentication in the **chrge** app, not merely the separate Opint React app.
5. Wire saved leads and pipeline stage changes to `lead_pipeline` using the signed-in user's session.

## Important findings
- `app/index.html` is the actual chrge demo and contains embedded permit snapshots; the React/Vite app under `scraper-and-opint-app` is a separate older application. Deploying the React app as-is would not deploy the full chrge interface.
- The scraper workflow is present but requires GitHub secrets and a deployed Supabase project. A scheduled workflow in a ZIP does not itself establish daily refresh.
- The existing 002 migration corrects an insecure plan-setting flow from the initial SQL setup; always apply it before exposing accounts.
- The demo AI integrations depend on Claude's artifact runtime and cannot be treated as production AI.
