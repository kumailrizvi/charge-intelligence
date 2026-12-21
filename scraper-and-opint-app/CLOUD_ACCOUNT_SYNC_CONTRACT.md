# CHRGE Cloud Account Synchronization

Status: PREPARED ONLY — not deployed.

## Existing browser data
- Company Profiles: chrge.company.profile.v1:<user-id>
- Alerts: chrge.alerts.v1:<user-id>
- Saved opportunities and searches: existing browser-local stores

## Planned cloud tables
- Migration 003: saved workspace
- Migration 004: company profiles and opportunity alerts

## Security requirements
1. Authenticate through Supabase Auth.
2. Enforce account ownership with row-level security.
3. Never embed service-role credentials in frontend code.
4. Test anonymous access and cross-account isolation.
5. Validate JSON structure and payload sizes in the API.
6. Preserve browser data during initial synchronization.
7. Detect conflicts instead of silently overwriting remote data.
8. Verify behavior after logout, login and device switching.
9. Test migrations in a non-production environment first.
10. Obtain explicit approval before applying any production SQL.

## Still required
- Authenticated cloud read/write integration
- Real PostgreSQL migration and RLS tests
- Browser-to-cloud migration and reconciliation
- Cloud alert workers and notification delivery
- End-to-end tests and production approval
