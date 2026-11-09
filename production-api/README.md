# chrge production integration starter (not yet live)

This is a **separate serverless API scaffold**. It is not wired into `app/index.html` yet and is not a complete production deployment.

## Requirements
- Apply Supabase SQL in order: `supabase_setup.sql`, `002_permits_v3.sql`, `003_remove_old_rows.sql` **only after successful scrape**, `004_lead_pipeline.sql`, `005_v1_features.sql`.
- Set all secrets in Vercel environment variables using `.env.example`. Never expose service-role, AI, Google Places or Resend keys to browser code.
- Configure Supabase Auth email confirmation, redirect URLs, Google OAuth and SMTP.
- Deploy `production-api` as a separate Vercel project, or move `api/` into the final frontend project.
- Deploy scraper with correct GitHub workflow root and repo secrets; existing workflow is nested and won't run from the repository root unless moved.
- Enable Vercel Cron on the deployed API and set `CRON_SECRET`. Check plan support for cron frequency.

## Endpoints
- `GET /api/permits?page=0&limit=100&city=Toronto` requires Supabase access token.
- `POST /api/ai` requires access token and `{mode:"pitch"|"rank"|"bidpack",record,company,tenderText}`.
- `GET /api/contacts?q=Business%20Name%20Toronto` requires access token; returns **unverified candidates**, not guaranteed contacts.
- `GET /api/alerts` is scheduled, requires `Authorization: Bearer CRON_SECRET`.

## Before real customers
- AI quotas must be enforced **atomically** (current read/upsert can race). Add cost budgets, abuse protection, and provider-side rate limiting.
- Alerts need double opt-in/unsubscribe, a durable delivery log, user preference UI and CASL review before external mailing.
- AI bid pack requires file parsing, citation validation, and full document context; this endpoint only accepts extracted text and is **not** a verified bid-pack engine.
- Wire frontend auth and features, implement server-side permissions/plan limits, end-to-end tests, monitoring and source compliance.
- Current scraper and permit table must be checked for real run success; no credentials are included.
