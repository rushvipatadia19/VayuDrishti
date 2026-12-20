-- VayuDrishti | ISOLATED DEMONSTRATION SUPABASE PROJECT SCHEMA
-- Run ONLY on a SEPARATE dedicated DEMO Supabase project (never on production!).
-- Includes all base tables + columns matching migrations 001, 002, and 003.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  display_name TEXT,
  role TEXT NOT NULL CHECK (role IN ('resident', 'officer', 'admin')) DEFAULT 'resident',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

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
  reporter_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  assigned_officer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  observed_at TIMESTAMPTZ,
  observation_types TEXT[] DEFAULT '{}'::text[],
  measurement_source TEXT,
  averaging_period TEXT,
  is_urgent BOOLEAN NOT NULL DEFAULT FALSE,
  urgent_reason TEXT,
  monitoring_required BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo BOOLEAN NOT NULL DEFAULT TRUE,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT incidents_air_pm_value_check CHECK (
    (category <> 'air' AND reported_value IS NULL AND pollutant IS NULL)
    OR (category = 'air' AND (reported_value IS NULL OR (pollutant IN ('PM2.5', 'PM10') AND reported_value >= 0 AND reported_value <= 5000)))
  )
);

CREATE TABLE IF NOT EXISTS public.case_measurements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  metric TEXT NOT NULL,
  value DOUBLE PRECISION NOT NULL CHECK (value >= 0),
  unit TEXT NOT NULL,
  observed_at TIMESTAMPTZ,
  source TEXT,
  averaging_period TEXT,
  context TEXT,
  verification_state TEXT NOT NULL DEFAULT 'unverified'
    CHECK (verification_state IN ('unverified', 'field_verified', 'station_baseline')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.corrective_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  assignee_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.case_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('report', 'analysis', 'action', 'status_change', 'assignment', 'task', 'note')),
  text TEXT NOT NULL,
  image_url TEXT,
  from_status TEXT,
  to_status TEXT,
  visibility TEXT NOT NULL DEFAULT 'resident' CHECK (visibility IN ('resident', 'internal')),
  actor_id UUID,
  actor_role TEXT,
  task_id UUID,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  is_anomaly BOOLEAN NOT NULL DEFAULT FALSE,
  z_score DOUBLE PRECISION,
  forecast JSONB NOT NULL DEFAULT '[]'::jsonb,
  forecast_kind TEXT,
  forecast_reason TEXT,
  threshold JSONB NOT NULL DEFAULT '{}'::jsonb,
  standard_ref JSONB NOT NULL DEFAULT '{}'::jsonb,
  current_aqi INTEGER,
  aqi_bucket TEXT,
  data_quality TEXT NOT NULL CHECK (data_quality IN ('valid', 'stale', 'implausible', 'missing', 'insufficient_data')),
  unknowns JSONB NOT NULL DEFAULT '[]'::jsonb,
  explanation TEXT NOT NULL,
  next_step TEXT NOT NULL,
  cache_hit BOOLEAN NOT NULL DEFAULT FALSE,
  fallback BOOLEAN NOT NULL DEFAULT TRUE,
  fingerprint TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.case_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  uploader_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  storage_key TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  media_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  verification_state TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_state IN ('unverified', 'reviewed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  incident_id UUID NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  event_id UUID REFERENCES public.case_events(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
