-- VayuDrishti | Migration 004: Consolidate Authoritative RPCs
-- Single source of truth for v2_change_incident_status and v2_record_analysis.
-- Supersedes the RPC definitions in 002_ecosignal_integration.sql and 003_compatibility_fixes.sql.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Authoritative v2_change_incident_status (with closure integrity checks)
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.v2_change_incident_status(UUID, TEXT, INTEGER, TEXT, TEXT, UUID, TEXT);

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
  v_current_status TEXT;
  v_current_version INTEGER;
  v_incomplete_tasks INTEGER := 0;
  v_action_events INTEGER := 0;
BEGIN
  -- Lock the parent incident row first to serialize concurrent status/closure transitions
  SELECT status, COALESCE(version, 1)
  INTO v_current_status, v_current_version
  FROM public.incidents
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: incident % does not exist', p_id
      USING ERRCODE = 'P0002';
  END IF;

  IF v_current_status = 'closed' OR p_expected_status = 'closed' THEN
    RAISE EXCEPTION 'CASE_CLOSED: incident % is already closed and locked', p_id
      USING ERRCODE = '40001';
  END IF;

  IF v_current_status <> p_expected_status
     OR (p_expected_version IS NOT NULL AND v_current_version <> p_expected_version) THEN
    RAISE EXCEPTION 'STATUS_CONFLICT: incident % changed concurrently', p_id
      USING ERRCODE = '40001';
  END IF;

  -- Enforce allowed status transitions server-side
  IF NOT (
    (p_expected_status = 'open' AND p_to = 'under_review') OR
    (p_expected_status = 'under_review' AND p_to IN ('open', 'action_taken')) OR
    (p_expected_status = 'action_taken' AND p_to IN ('under_review', 'closed'))
  ) THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: cannot transition from % to %', p_expected_status, p_to
      USING ERRCODE = 'P0001';
  END IF;

  -- Require a meaningful reason when closing or reopening/moving backward
  IF p_to = 'closed'
     OR (p_expected_status = 'under_review' AND p_to = 'open')
     OR (p_expected_status = 'action_taken' AND p_to = 'under_review') THEN
    IF p_reason IS NULL OR char_length(trim(p_reason)) < 3 THEN
      RAISE EXCEPTION 'REASON_REQUIRED: a reason of at least 3 characters is required'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_to = 'closed' THEN
    SELECT COUNT(*) INTO v_incomplete_tasks
    FROM public.corrective_actions
    WHERE incident_id = p_id AND status <> 'completed';

    IF v_incomplete_tasks > 0 THEN
      RAISE EXCEPTION 'INCOMPLETE_TASKS: % corrective task(s) remain incomplete', v_incomplete_tasks
        USING ERRCODE = 'P0001';
    END IF;

    SELECT COUNT(*) INTO v_action_events
    FROM public.case_events
    WHERE incident_id = p_id AND kind = 'action';

    IF v_action_events = 0 THEN
      RAISE EXCEPTION 'ACTION_REQUIRED: record at least one corrective action before closing'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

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

-- ---------------------------------------------------------------------------
-- 2. Authoritative v2_record_analysis
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.v2_record_analysis(UUID, BOOLEAN, DOUBLE PRECISION, JSONB, TEXT, TEXT, JSONB, JSONB, INTEGER, TEXT, TEXT, JSONB, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, TEXT, UUID, TEXT);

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
-- Issue 2: exact case_events_kind_check replacement
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_con TEXT;
BEGIN
  SELECT c.conname INTO v_con
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY (c.conkey)
  WHERE c.conrelid = 'public.case_events'::regclass
    AND c.contype = 'c'
    AND array_length(c.conkey, 1) = 1
    AND a.attname = 'kind'
    AND NOT a.attisdropped
  LIMIT 1;

  IF v_con IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.case_events DROP CONSTRAINT %I', v_con);
  END IF;
END $$;

DO $$
BEGIN
  ALTER TABLE public.case_events
    ADD CONSTRAINT case_events_kind_check
    CHECK (kind IN ('report', 'analysis', 'action', 'status_change', 'assignment', 'task', 'note'));
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

-- ---------------------------------------------------------------------------
-- Issue 3: validate incidents_air_pm_value_check
-- ---------------------------------------------------------------------------
-- Step 1: Report any existing rows that would violate incidents_air_pm_value_check
SELECT id, category, pollutant, reported_value, created_at
FROM public.incidents
WHERE (category <> 'air' AND (reported_value IS NOT NULL OR pollutant IS NOT NULL))
   OR (category = 'air' AND reported_value IS NOT NULL AND (pollutant IS NULL OR pollutant NOT IN ('PM2.5', 'PM10') OR reported_value < 0 OR reported_value > 5000))
ORDER BY created_at;

DO $$
DECLARE
  v_violation_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_violation_count
  FROM public.incidents
  WHERE (category <> 'air' AND (reported_value IS NOT NULL OR pollutant IS NOT NULL))
     OR (category = 'air' AND reported_value IS NOT NULL AND (pollutant IS NULL OR pollutant NOT IN ('PM2.5', 'PM10') OR reported_value < 0 OR reported_value > 5000));

  RAISE NOTICE 'incidents_air_pm_value_check pre-validation violations found: %', v_violation_count;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.incidents'::regclass
      AND conname = 'incidents_air_pm_value_check'
  ) THEN
    RAISE EXCEPTION 'MISSING_CONSTRAINT: incidents_air_pm_value_check does not exist (run migration 002/003 first)';
  END IF;
END $$;

-- Step 2: Attempt validation (fails loudly if any violating row exists)
ALTER TABLE public.incidents VALIDATE CONSTRAINT incidents_air_pm_value_check;

COMMIT;
