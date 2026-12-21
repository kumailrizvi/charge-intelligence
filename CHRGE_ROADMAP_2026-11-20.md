# CHRGE — Product Roadmap
Updated: 2026-11-20

## Vision
Multi-industry Canadian business opportunity intelligence.
Not limited to HVAC, construction, or government tenders.

## DONE — Validated / Local MVP
- Commercial permits: 10 Canadian municipalities
- Validated permit ingestion and coverage quality gates
- Government tender ingestion and source-link handling
- Company profiles and business relevance matching
- Saved opportunities and saved searches in browser storage
- In-browser opportunity matching and alert preferences
- Supabase authentication and workspace RLS
- Six authenticated backend APIs: HTTP 200
- Read-only cloud preview, client, migration planner

## IN PROGRESS
- Cloud workspace persistence
- Local-to-cloud migration staging and reconciliation
- Cross-device account synchronization
- Full signed-in integration testing

## NEXT
- Controlled cloud write tests after authorization
- Cloud search ID mapping and conflict resolution
- Real customer onboarding and pilot testing
- Better data ingestion visibility and error handling

## PLANNED — Product Expansion
- CHRGE AI / Ask CHRGE conversational intelligence
- AI opportunity ranking, recommendations, and explanations
- Solar installation and contractor lead intelligence
- Residential construction, renovation, and property permits
- Franchise openings and expansion intelligence
- Property, business, and company intelligence
- Vendor prospecting and lead-generation workflows
- Email and WhatsApp alerts
- Additional Canadian municipalities and datasets
- Customer billing, subscriptions, and reporting
- Industry coverage: HVAC, electrical, plumbing, roofing,
  cleaning, landscaping, solar, construction, franchise,
  software, professional services, and additional sectors

## Guardrails
- No GitHub push without explicit approval
- No Vercel deployment without explicit approval
- No unapproved Supabase writes or data publication
- Preserve existing browser data and customer records
- Cloud conflicts require review before overwrite

## Development checkpoint
Step 129E: local migration planner created.
Step 129F-H: migration staging, validation, and roadmap.
Automatic cloud writes remain disabled.
