# VayuDrishti Setup Guide

## 1. Environment Variables

Copy `.env.example` to `.env.local` and fill in your values. Never commit `.env.local` or print secret values.

| Variable | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) | Public | Supabase anon/publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only | Privileged DB client used after route auth/RBAC checks |
| `DEMO_SESSION_SECRET` | Server only | Random 32+ char string required to sign isolated demo cookies |
| `DEMO_RESET_SECRET` | Server only | Optional secret required for `POST /api/demo/reset` in production |
| `OPENROUTER_API_KEY` | Server only | Primary LLM explanation & chat provider |
| `OPENROUTER_MODEL` | Server only | Defaults to `openrouter/free` |
| `HF_TOKEN` | Server only | Fallback LLM inference provider |
| `TAVILY_API_KEY` | Server only | Incident web research search API |
| `GEOAPIFY_API_KEY` | Server only | India-wide location autocomplete |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` / `NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET` | Public | Optional unsigned photo upload |

## 2. Database Migration Run Order (Fresh Supabase Project)

Run these files **in exact order** in the Supabase SQL Editor. All scripts are idempotent and safe to run on an existing database (no table drops):

1. `supabase/migrations/000_base_schema.sql` — creates `profiles` (plus `handle_new_user` trigger), `stations`, `readings`, `incidents`, `analyses`, `case_events`, and `incident_research`.
2. `supabase/migrations/001_fix_rls_and_atomic_rpcs.sql` — locks down RLS (removes legacy open policies from the root SQL files), prevents role self-escalation, revokes client writes, and installs base RPCs.
3. `supabase/migrations/002_ecosignal_integration.sql` — extends `incidents` and `case_events`, creates `case_measurements`, `corrective_actions`, `case_evidence`, and `notifications`.
4. `supabase/migrations/003_compatibility_fixes.sql` — reconciles `analyses.data_quality` (`insufficient_data`), nullable `z_score`, non-air PM check constraint, text length bounds, and indexes.
5. `supabase/migrations/004_consolidate_rpcs.sql` — installs the single authoritative `v2_change_incident_status` and `v2_record_analysis` RPC definitions (superseding `002` and `003` RPC bodies).

Optional checks:
- `supabase/migrations/002_preflight_check.sql` / `002_postflight_check.sql`
- `supabase/migrations/003_preflight_check.sql` / `003_postflight_check.sql`

> Do **not** run the legacy root files (`supabase-rbac-migration.sql` or `supabase-incident-research-migration.sql`) on a fresh project — their tables and triggers are already included safely in `000_base_schema.sql`, and the root files contain older wide-open RLS policies without a `TO service_role` clause.

## 3. Seeding Real Historical Station Readings

See `scripts/seed-readings.mjs` to import the static station catalogue and historical PM2.5/PM10 CSV readings into Supabase idempotently:

```bash
node --env-file=.env.local scripts/seed-readings.mjs path/to/readings.csv
```

Required CSV columns: `station_id,pollutant,value,measured_at` (optional: `aqi,aqi_bucket`). Data is clearly labelled as **historical** in the UI; the script never invents values.

## 4. Isolated Demo Mode

On `/login`, click **Explore demo accounts** to sign into the isolated demo realm (uses `DEMO_SESSION_SECRET`).

> **Note for serverless hosting (e.g., Vercel):** Local demo mutations persist to `.demo-store/workspace.json` on disk, which is ephemeral and does **not** persist across serverless invocations or redeploys. For persistent shared demos, deploy a separate demo Supabase project using `supabase/demo/demo_schema.sql` and `scripts/seed-demo.mjs`.
