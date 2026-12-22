-- Migration 001: Fix wide-open RLS policies, protect profiles.role, add atomic RPCs
-- Run in Supabase SQL Editor after base tables (incidents, case_events, analyses,
-- readings, stations, profiles, incident_research) exist.

-- 1. Drop overly permissive "Service role full access" policies that had NO TO clause
--    (service_role bypasses RLS automatically; policies without TO apply to anon & authenticated!)
DROP POLICY IF EXISTS "Service role full access on profiles" ON public.profiles;
DROP POLICY IF EXISTS "Service role full access on incident_research" ON public.incident_research;

-- 2. Lock down public.profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM anon, authenticated;

DROP POLICY IF EXISTS "Users can read own profile" ON public.profiles;
CREATE POLICY "Users can read own profile"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

-- Reject role changes unless performed by service_role
CREATE OR REPLACE FUNCTION public.prevent_role_self_escalation()
RETURNS trigger AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Only service_role may change user roles';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_prevent_role_self_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_role_self_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE PROCEDURE public.prevent_role_self_escalation();

-- 3. Lock down public.incident_research (read-only for anon/authenticated; writes via service_role)
ALTER TABLE public.incident_research ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON public.incident_research FROM anon, authenticated;

DROP POLICY IF EXISTS "Allow authenticated users to read incident research" ON public.incident_research;
DROP POLICY IF EXISTS "Allow public read incident research" ON public.incident_research;
CREATE POLICY "Public read incident research"
  ON public.incident_research
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- 4. Lock down core tables (public SELECT, no anon/authenticated writes)
DO $$
DECLARE
  t TEXT;
BEGIN
  FOR t IN SELECT unnest(ARRAY['stations', 'readings', 'incidents', 'analyses', 'case_events']) LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = t) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%I FROM anon, authenticated', t);
      EXECUTE format('DROP POLICY IF EXISTS "Public read %s" ON public.%I', t, t);
      EXECUTE format('CREATE POLICY "Public read %s" ON public.%I FOR SELECT TO anon, authenticated USING (true)', t, t);
    END IF;
  END LOOP;
END $$;

-- 5. Audit actor columns on case_events
ALTER TABLE public.case_events
  ADD COLUMN IF NOT EXISTS actor_id UUID,
  ADD COLUMN IF NOT EXISTS actor_role TEXT;

-- 6. Atomic status transition RPC (prevents race conditions & missing audit rows)
-- LEGACY/UNUSED: Replaced by v2_change_incident_status in 004_consolidate_rpcs.sql.
-- Confirmed lib/db.ts only calls v2_* RPCs; drop these legacy functions once verified in production.
CREATE OR REPLACE FUNCTION public.change_incident_status(
  p_id UUID,
  p_from TEXT,
  p_to TEXT,
  p_reason TEXT,
  p_actor_id UUID DEFAULT NULL,
  p_actor_role TEXT DEFAULT NULL
)
RETURNS public.incidents
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_updated public.incidents;
BEGIN
  UPDATE public.incidents
  SET status = p_to
  WHERE id = p_id AND status = p_from
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'STATUS_CONFLICT: incident % is not in status %', p_id, p_from
      USING ERRCODE = '40001';
  END IF;

  INSERT INTO public.case_events (
    incident_id, kind, text, from_status, to_status, actor_id, actor_role, created_at
  ) VALUES (
    p_id, 'status_change', COALESCE(p_reason, ''), p_from, p_to, p_actor_id, p_actor_role, now()
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.change_incident_status(UUID, TEXT, TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.change_incident_status(UUID, TEXT, TEXT, TEXT, UUID, TEXT) TO service_role;

-- 7. Atomic analysis + timeline event RPC
CREATE OR REPLACE FUNCTION public.record_analysis(
  p_incident_id UUID,
  p_is_anomaly BOOLEAN,
  p_z_score DOUBLE PRECISION,
  p_forecast JSONB,
  p_threshold JSONB,
  p_standard_ref JSONB,
  p_data_quality TEXT,
  p_unknowns JSONB,
  p_explanation TEXT,
  p_next_step TEXT,
  p_cache_hit BOOLEAN,
  p_fallback BOOLEAN,
  p_summary TEXT,
  p_actor_id UUID DEFAULT NULL,
  p_actor_role TEXT DEFAULT NULL
)
RETURNS public.analyses
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_analysis public.analyses;
BEGIN
  INSERT INTO public.analyses (
    incident_id, is_anomaly, z_score, forecast, threshold, standard_ref,
    data_quality, unknowns, explanation, next_step, cache_hit, fallback, created_at
  ) VALUES (
    p_incident_id, p_is_anomaly, p_z_score, p_forecast, p_threshold, p_standard_ref,
    p_data_quality, p_unknowns, p_explanation, p_next_step, p_cache_hit, p_fallback, now()
  )
  RETURNING * INTO v_analysis;

  INSERT INTO public.case_events (
    incident_id, kind, text, actor_id, actor_role, created_at
  ) VALUES (
    p_incident_id, 'analysis', COALESCE(p_summary, left(p_explanation, 240)), p_actor_id, p_actor_role, now()
  );

  RETURN v_analysis;
END;
$$;

REVOKE ALL ON FUNCTION public.record_analysis(UUID, BOOLEAN, DOUBLE PRECISION, JSONB, JSONB, JSONB, TEXT, JSONB, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_analysis(UUID, BOOLEAN, DOUBLE PRECISION, JSONB, JSONB, JSONB, TEXT, JSONB, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, UUID, TEXT) TO service_role;
