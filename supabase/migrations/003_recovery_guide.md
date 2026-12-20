# Migration 003 — Execution Order & Recovery Guide

## Exact SQL Execution Order (NEW hosted Supabase project)
Do **not** rerun `VayuDrishti_Setup.sql` or `001_fix_rls_and_atomic_rpcs.sql`.
1. `supabase/migrations/002_preflight_check.sql` (read-only metadata inspection)
2. `supabase/migrations/002_ecosignal_integration.sql` (if not yet applied)
3. `supabase/migrations/002_postflight_check.sql` (verify 002)
4. `supabase/migrations/003_preflight_check.sql` (verify constraints, RPC signatures & triggers)
5. `supabase/migrations/003_compatibility_fixes.sql` (fixes `analyses_data_quality_check`, nullable `z_score`, non-air PM separation constraint, closure integrity inside `v2_change_incident_status`, indexes, verified standards seed)
6. `supabase/migrations/003_postflight_check.sql` (verify 003)

## Non-Destructive Rollback
- All changes in `003_compatibility_fixes.sql` are additive or relax overly strict `NOT NULL` requirements.
- If a legacy `incidents` row fails `VALIDATE CONSTRAINT`, it remains safely preserved because the new check is added `NOT VALID` (applies only to new/updated rows).
- If `003_preflight_check.sql` reports an existing `vayu_report_created` trigger on `public.incidents`, set `HAS_REPORT_CREATED_TRIGGER=true` in `.env.local` (server-only).
