-- VayuDrishti | Migration 000: Base Schema (Safe / Idempotent, NO DROPS)
-- Creates the foundational tables required before running 001 → 004 on an empty
-- Postgres / Supabase database. Safe to run on an existing database (uses IF NOT EXISTS).
--
-- Reconciled against:
--   - supabase-rbac-migration.sql (profiles + handle_new_user trigger)
--   - supabase-incident-research-migration.sql (incident_research table + index)
--   - supabase/demo/demo_schema.sql
--   - supabase/migrations/001_fix_rls_and_atomic_rpcs.sql
--   - supabase/migrations/002_ecosignal_integration.sql
--   - supabase/migrations/003_compatibility_fixes.sql
--   - supabase/migrations/004_consolidate_rpcs.sql
--   - lib/db.ts
--
-- Run order on a fresh Supabase project:
--   1. 000_base_schema.sql
--   2. 001_fix_rls_and_atomic_rpcs.sql
--   3. 002_ecosignal_integration.sql
--   4. 003_compatibility_fixes.sql
--   5. 004_consolidate_rpcs.sql
-- (See SETUP.md for full details.)

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Profiles (extends auth.users; RBAC role defaults strictly to 'resident')
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  display_name TEXT,
  role TEXT NOT NULL DEFAULT 'resident' CHECK (role IN ('resident', 'officer', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ensure columns exist if an older profiles table came from supabase-rbac-migration.sql
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS display_name TEXT;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, display_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'display_name', '')), ''),
    'resident'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'on_auth_user_created'
  ) THEN
    CREATE TRIGGER on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Monitoring stations & historical readings
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS public.readings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  station_id TEXT NOT NULL REFERENCES public.stations(id) ON DELETE CASCADE,
  pollutant TEXT NOT NULL,
  value DOUBLE PRECISION NOT NULL CHECK (value >= 0),
  aqi INTEGER,
  aqi_bucket TEXT,
  measured_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_readings_station_pollutant_time
  ON public.readings (station_id, pollutant, measured_at DESC);

-- ---------------------------------------------------------------------------
-- 3. Incidents (base columns; 002 & 003 extend constraints/indexes safely)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(140) NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'air' CHECK (category IN ('air', 'waste', 'noise', 'water')),
  pollutant TEXT,
  reported_value DOUBLE PRECISION,
  station_id TEXT REFERENCES public.stations(id) ON DELETE SET NULL,
  location_name VARCHAR(160) NOT NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  image_url TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'under_review', 'action_taken', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 4. Analyses (deterministic + explanation records)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  is_anomaly BOOLEAN NOT NULL DEFAULT FALSE,
  z_score DOUBLE PRECISION,
  forecast JSONB NOT NULL DEFAULT '[]'::jsonb,
  threshold JSONB NOT NULL DEFAULT '{}'::jsonb,
  standard_ref JSONB NOT NULL DEFAULT '{}'::jsonb,
  data_quality TEXT NOT NULL DEFAULT 'valid'
    CHECK (data_quality IN ('valid', 'stale', 'implausible', 'missing', 'insufficient_data')),
  unknowns JSONB NOT NULL DEFAULT '[]'::jsonb,
  explanation TEXT NOT NULL,
  next_step TEXT NOT NULL,
  cache_hit BOOLEAN NOT NULL DEFAULT FALSE,
  fallback BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analyses_incident_created
  ON public.analyses (incident_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 5. Case events (audit timeline; 002 widens kind check & adds visibility)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.case_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('report', 'analysis', 'action', 'status_change', 'assignment', 'task', 'note')),
  text TEXT NOT NULL,
  image_url TEXT,
  from_status TEXT,
  to_status TEXT,
  actor_id UUID,
  actor_role TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_case_events_incident_created
  ON public.case_events (incident_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 6. Incident web research cache (matches supabase-incident-research-migration.sql)
--    Locked down to read-only public/authenticated by 001; writes via service_role.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.incident_research (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  summary TEXT NOT NULL,
  similar_incidents JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommended_actions JSONB NOT NULL DEFAULT '[]'::jsonb,
  sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  limitations JSONB NOT NULL DEFAULT '[]'::jsonb,
  fingerprint TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_incident_research_incident_id
  ON public.incident_research (incident_id, created_at DESC);

ALTER TABLE public.incident_research ENABLE ROW LEVEL SECURITY;

COMMIT;
