# Migration 002 — Non-Destructive Rollback & Recovery Guide

Do **not** drop tables or delete live rows during a rollback. Every change in `002_ecosignal_integration.sql` is additive and backward-compatible with existing data.

## If you need to pause or roll back application code
1. Revert the application deployment to commit `8d5140e`. Existing `incidents`, `case_events`, `analyses`, and `incident_research` rows remain intact.
2. Old `record_analysis` and `change_incident_status` functions were **not** dropped or overwritten (Migration 002 creates versioned `v2_*` RPCs).

## If you need to relax RLS temporarily during debugging
Do **not** disable RLS globally. Inspect policies via `002_preflight_check.sql` and ensure `SUPABASE_SERVICE_ROLE_KEY` is configured on the server only.

## If a new table has bad test data
Delete only explicit test rows by `incident_id` or `is_demo = TRUE` — never run `TRUNCATE`.

## Storage bucket cleanup
If the private `case-evidence` bucket was created for testing, keep `public = FALSE` and remove only orphaned test objects manually via the Supabase Storage dashboard.

## Double report-created event check
Run `002_preflight_check.sql` section `5 trigger`. If trigger `vayu_report_created` is already installed on `public.incidents`, set `HAS_REPORT_CREATED_TRIGGER=true` in your server environment so `lib/db.ts` skips inserting a duplicate `report` event (or keep only the single trigger).
