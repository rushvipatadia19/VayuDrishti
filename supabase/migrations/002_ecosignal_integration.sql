-- SUPERSEDED BY 004 — do not run standalone, see 004 for final RPC bodies
-- VayuDrishti + EcoSignal | Incremental Migration 002
-- IMPORTANT:
--   1. Run 002_preflight_check.sql first to inspect your hosted schema.
--   2. Do NOT rerun VayuDrishti_Setup.sql or 001_fix_rls_and_atomic_rpcs.sql.
--   3. Do NOT drop tables, truncate rows, guess owners, or reseed.
--   4. Test against an isolated branch/local Postgres before running on the hosted project.
--   5. Execute inside a transaction (Supabase SQL Editor supports this block cleanly).

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Extend public.incidents safely (idempotent, nullable where legacy varies)
-- ---------------------------------------------------------------------------
ALTER TABLE public.incidents
  ADD COLUMN IF NOT EXISTS category TEXT,
  ADD COLUMN IF NOT EXISTS reporter_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_officer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS observed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS observation_types TEXT[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS measurement_source TEXT,
  ADD COLUMN IF NOT EXISTS averaging_period TEXT,
  ADD COLUMN IF NOT EXISTS is_urgent BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS urgent_reason TEXT,
  ADD COLUMN IF NOT EXISTS monitoring_required BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Only classify unambiguous legacy PM2.5 / PM10 rows as 'air'
UPDATE public.incidents
SET category = 'air'
WHERE category IS NULL
  AND pollutant IN ('PM2.5', 'PM10');

-- Allow category default for new rows while leaving ambiguous legacy rows untouched until reviewed
ALTER TABLE public.incidents
  ALTER COLUMN category SET DEFAULT 'air';

-- Guarded check constraint (NOT VALID so any ambiguous legacy rows stay preserved for review)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'incidents_category_check'
  ) THEN
    ALTER TABLE public.incidents
      ADD CONSTRAINT incidents_category_check
      CHECK (category IN ('air', 'waste', 'noise', 'water')) NOT VALID;
  END IF;
END $$;

-- Allow citizens to submit reports without guessing pollutant or station_id
ALTER TABLE public.incidents
  ALTER COLUMN pollutant DROP NOT NULL,
  ALTER COLUMN station_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_incidents_category_status
  ON public.incidents (category, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_reporter
  ON public.incidents (reporter_id, created_at DESC)
  WHERE reporter_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_incidents_assigned_officer
  ON public.incidents (assigned_officer_id, status)
  WHERE assigned_officer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_incidents_not_demo
  ON public.incidents (created_at DESC)
  WHERE is_demo = FALSE;

-- ---------------------------------------------------------------------------
-- 2. Extend public.case_events for visibility, actor metadata & task links
-- ---------------------------------------------------------------------------
ALTER TABLE public.case_events
  ADD COLUMN IF NOT EXISTS actor_id UUID,
  ADD COLUMN IF NOT EXISTS actor_role TEXT,
  ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'resident',
  ADD COLUMN IF NOT EXISTS task_id UUID,
  ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'case_events_visibility_check'
  ) THEN
    ALTER TABLE public.case_events
      ADD CONSTRAINT case_events_visibility_check
      CHECK (visibility IN ('resident', 'internal')) NOT VALID;
  END IF;
END $$;

-- Safely widen kind check if present
DO $$
DECLARE
  v_con TEXT;
BEGIN
  SELECT conname INTO v_con
  FROM pg_constraint
  WHERE conrelid = 'public.case_events'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%kind%';
  IF v_con IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.case_events DROP CONSTRAINT %I', v_con);
  END IF;
  ALTER TABLE public.case_events
    ADD CONSTRAINT case_events_kind_check
    CHECK (kind IN ('report', 'analysis', 'action', 'status_change', 'assignment', 'task', 'note'));
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_case_events_incident_vis
  ON public.case_events (incident_id, visibility, created_at DESC);

-- ---------------------------------------------------------------------------
-- 3. Optional category-specific case measurements (never forces PM enum!)
-- ---------------------------------------------------------------------------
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

CREATE INDEX IF NOT EXISTS idx_case_measurements_incident
  ON public.case_measurements (incident_id, created_at DESC);

ALTER TABLE public.case_measurements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.case_measurements FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.case_measurements TO service_role;

-- ---------------------------------------------------------------------------
-- 4. Corrective Actions (separate from Case Ownership & CaseStatus)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.corrective_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 2 AND 240),
  assignee_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_progress', 'completed')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_corrective_actions_incident
  ON public.corrective_actions (incident_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_corrective_actions_assignee
  ON public.corrective_actions (assignee_id, status, due_date)
  WHERE status <> 'completed';

ALTER TABLE public.corrective_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.corrective_actions FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.corrective_actions TO service_role;

-- ---------------------------------------------------------------------------
-- 5. Private Case Evidence Metadata (actual blobs live in private bucket)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.case_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  uploader_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  storage_key TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  media_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  verification_state TEXT NOT NULL DEFAULT 'unverified'
    CHECK (verification_state IN ('unverified', 'reviewed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_case_evidence_incident
  ON public.case_evidence (incident_id, created_at DESC);

ALTER TABLE public.case_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.case_evidence FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.case_evidence TO service_role;

-- ---------------------------------------------------------------------------
-- 6. Versioned Standards Registry & Linked Case Assessments
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.standards (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('air', 'waste', 'noise', 'water')),
  name TEXT NOT NULL,
  authority TEXT NOT NULL,
  jurisdiction TEXT NOT NULL,
  version TEXT NOT NULL,
  clause TEXT NOT NULL,
  averaging_period TEXT,
  limit_value DOUBLE PRECISION,
  unit TEXT,
  binding_type TEXT NOT NULL CHECK (binding_type IN ('binding', 'guideline', 'complaint_workflow')),
  source_url TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  last_verified DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS public.case_standards (
  incident_id UUID NOT NULL REFERENCES public.incidents(id) ON DELETE CASCADE,
  standard_id TEXT NOT NULL REFERENCES public.standards(id) ON DELETE RESTRICT,
  source_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  linked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (incident_id, standard_id)
);

ALTER TABLE public.standards ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON public.standards FROM anon, authenticated;
DROP POLICY IF EXISTS "Public read standards" ON public.standards;
CREATE POLICY "Public read standards"
  ON public.standards FOR SELECT TO anon, authenticated USING (true);

ALTER TABLE public.case_standards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.case_standards FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.case_standards TO service_role;

-- ---------------------------------------------------------------------------
-- 7. Scoped Persistent Notifications (derived from authorized events/tasks)
-- ---------------------------------------------------------------------------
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

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications (user_id, created_at DESC)
  WHERE read_at IS NULL;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notifications FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO service_role;

-- ---------------------------------------------------------------------------
-- 8. Lock down public SELECT on private incidents / case_events / analyses / research
--    Server API routes use service_role AFTER enforcing viewer role & ownership!
-- ---------------------------------------------------------------------------
REVOKE INSERT, UPDATE, DELETE ON public.incidents, public.case_events, public.analyses, public.incident_research FROM anon, authenticated;

DROP POLICY IF EXISTS "Public read incidents" ON public.incidents;
DROP POLICY IF EXISTS "Public read case_events" ON public.case_events;
DROP POLICY IF EXISTS "Public read analyses" ON public.analyses;
DROP POLICY IF EXISTS "Public read incident research" ON public.incident_research;

-- Authenticated owners can read their own incidents; staff read via service_role API
DROP POLICY IF EXISTS "Reporter reads own incidents" ON public.incidents;
CREATE POLICY "Reporter reads own incidents"
  ON public.incidents FOR SELECT TO authenticated
  USING (reporter_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 9. Add fingerprint / provenance columns to analyses & incident_research
-- ---------------------------------------------------------------------------
ALTER TABLE public.analyses
  ADD COLUMN IF NOT EXISTS forecast_kind TEXT,
  ADD COLUMN IF NOT EXISTS forecast_reason TEXT,
  ADD COLUMN IF NOT EXISTS needs_reassessment BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS fingerprint TEXT;

ALTER TABLE public.incident_research
  ADD COLUMN IF NOT EXISTS fingerprint TEXT;

-- ---------------------------------------------------------------------------
-- 10. Versioned Atomic RPCs (avoids ambiguous 15-arg vs 17-arg record_analysis overloads!)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.v2_change_incident_status(
  p_id UUID,
  p_expected_status TEXT,
  p_expected_version INTEGER,
  p_to TEXT,
  p_reason TEXT,
  p_actor_id UUID,
  p_actor_role TEXT
)
RETURNS public.incidents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated public.incidents;
BEGIN
  UPDATE public.incidents
  SET status = p_to,
      version = COALESCE(version, 1) + 1,
      updated_at = now()
  WHERE id = p_id
    AND status = p_expected_status
    AND (p_expected_version IS NULL OR COALESCE(version, 1) = p_expected_version)
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'STATUS_CONFLICT: incident % changed concurrently', p_id
      USING ERRCODE = '40001';
  END IF;

  INSERT INTO public.case_events (
    incident_id, kind, text, from_status, to_status,
    actor_id, actor_role, visibility, created_at
  ) VALUES (
    p_id, 'status_change', COALESCE(p_reason, ''), p_expected_status, p_to,
    p_actor_id, p_actor_role, 'resident', now()
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.v2_change_incident_status(UUID, TEXT, INTEGER, TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.v2_change_incident_status(UUID, TEXT, INTEGER, TEXT, TEXT, UUID, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.v2_record_analysis(
  p_incident_id UUID,
  p_is_anomaly BOOLEAN,
  p_z_score DOUBLE PRECISION,
  p_forecast JSONB,
  p_forecast_kind TEXT,
  p_forecast_reason TEXT,
  p_threshold JSONB,
  p_standard_ref JSONB,
  p_current_aqi INTEGER,
  p_aqi_bucket TEXT,
  p_data_quality TEXT,
  p_unknowns JSONB,
  p_explanation TEXT,
  p_next_step TEXT,
  p_cache_hit BOOLEAN,
  p_fallback BOOLEAN,
  p_fingerprint TEXT,
  p_summary TEXT,
  p_actor_id UUID,
  p_actor_role TEXT
)
RETURNS public.analyses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_analysis public.analyses;
BEGIN
  INSERT INTO public.analyses (
    incident_id, is_anomaly, z_score, forecast, forecast_kind, forecast_reason,
    threshold, standard_ref, current_aqi, aqi_bucket, data_quality, unknowns,
    explanation, next_step, cache_hit, fallback, fingerprint, created_at
  ) VALUES (
    p_incident_id, p_is_anomaly, p_z_score, p_forecast, p_forecast_kind, p_forecast_reason,
    p_threshold, p_standard_ref, p_current_aqi, p_aqi_bucket, p_data_quality, p_unknowns,
    p_explanation, p_next_step, p_cache_hit, p_fallback, p_fingerprint, now()
  )
  RETURNING * INTO v_analysis;

  INSERT INTO public.case_events (
    incident_id, kind, text, actor_id, actor_role, visibility, created_at
  ) VALUES (
    p_incident_id, 'analysis', COALESCE(p_summary, left(p_explanation, 240)),
    p_actor_id, p_actor_role, 'resident', now()
  );

  RETURN v_analysis;
END;
$$;

REVOKE ALL ON FUNCTION public.v2_record_analysis(UUID, BOOLEAN, DOUBLE PRECISION, JSONB, TEXT, TEXT, JSONB, JSONB, INTEGER, TEXT, TEXT, JSONB, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.v2_record_analysis(UUID, BOOLEAN, DOUBLE PRECISION, JSONB, TEXT, TEXT, JSONB, JSONB, INTEGER, TEXT, TEXT, JSONB, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, TEXT, UUID, TEXT) TO service_role;

-- ---------------------------------------------------------------------------
-- 11. Batched latest-reading view (eliminates 2 x N station N+1 queries)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.station_latest_readings AS
SELECT DISTINCT ON (station_id, pollutant)
  station_id,
  pollutant,
  value,
  measured_at
FROM public.readings
ORDER BY station_id, pollutant, measured_at DESC;

GRANT SELECT ON public.station_latest_readings TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 12. Private Storage Bucket for Evidence (uncomment only after confirming storage schema)
-- ---------------------------------------------------------------------------
-- INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
-- VALUES (
--   'case-evidence',
--   'case-evidence',
--   FALSE,
--   10485760,
--   ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
-- )
-- ON CONFLICT (id) DO UPDATE SET public = FALSE, file_size_limit = 10485760;

COMMIT;
