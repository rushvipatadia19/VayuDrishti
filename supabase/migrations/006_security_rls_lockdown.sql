-- VayuDrishti | Migration 006: Final Security & RLS Lockdown (Safe / Idempotent)
-- Drops legacy wide-open USING (true) policies left by root SQL files or re-running 001.
-- Hardens prevent_role_self_escalation search_path.
-- Enforces strict least-privilege SELECT policies on all private tables.
--
-- Verification query (run in Supabase SQL Editor after applying 006):
--   SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
--   FROM pg_policies
--   WHERE schemaname = 'public'
--   ORDER BY tablename, policyname;

BEGIN;

-- 1. Harden prevent_role_self_escalation() with fixed search_path
CREATE OR REPLACE FUNCTION public.prevent_role_self_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Only service_role may change user roles';
  END IF;
  RETURN NEW;
END;
$$;

-- 2. Drop legacy wide-open policies (including policies with no TO clause!)
DROP POLICY IF EXISTS "Service role full access on profiles" ON public.profiles;
DROP POLICY IF EXISTS "Service role full access on incident_research" ON public.incident_research;
DROP POLICY IF EXISTS "Allow authenticated users to read incident research" ON public.incident_research;
DROP POLICY IF EXISTS "Allow public read incident research" ON public.incident_research;
DROP POLICY IF EXISTS "Public read incident research" ON public.incident_research;
DROP POLICY IF EXISTS "Public read incidents" ON public.incidents;
DROP POLICY IF EXISTS "Public read analyses" ON public.analyses;
DROP POLICY IF EXISTS "Public read case_events" ON public.case_events;

-- 3. Enable RLS & revoke client writes across all public tables
DO $$
DECLARE
  t TEXT;
BEGIN
  FOR t IN SELECT unnest(ARRAY[
    'profiles',
    'stations',
    'readings',
    'incidents',
    'case_measurements',
    'case_events',
    'analyses',
    'corrective_actions',
    'case_evidence',
    'notifications',
    'incident_research'
  ]) LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = t
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%I FROM anon, authenticated', t);
    END IF;
  END LOOP;
END $$;

-- 4. Public read ONLY for reference station catalogue & historical readings
DROP POLICY IF EXISTS "Public read stations" ON public.stations;
CREATE POLICY "Public read stations"
  ON public.stations FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public read readings" ON public.readings;
CREATE POLICY "Public read readings"
  ON public.readings FOR SELECT TO anon, authenticated USING (true);

-- 5. Helper predicate (SECURITY DEFINER with fixed search_path avoids recursive RLS on profiles)
CREATE OR REPLACE FUNCTION public.is_staff_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role IN ('officer', 'admin')
  );
$$;

REVOKE ALL ON FUNCTION public.is_staff_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_staff_user() TO authenticated, service_role;

-- 6. profiles: own row only (no anon email exposure!)
DROP POLICY IF EXISTS "Users can read own profile" ON public.profiles;
CREATE POLICY "Users can read own profile"
  ON public.profiles FOR SELECT TO authenticated
  USING (auth.uid() = id);

-- 7. incidents: reporter owns row, or staff
DROP POLICY IF EXISTS "Scoped read incidents" ON public.incidents;
CREATE POLICY "Scoped read incidents"
  ON public.incidents FOR SELECT TO authenticated
  USING (reporter_id = auth.uid() OR public.is_staff_user());

-- 8. case_events: staff sees all; reporter sees resident-visible events only
DROP POLICY IF EXISTS "Scoped read case_events" ON public.case_events;
CREATE POLICY "Scoped read case_events"
  ON public.case_events FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR (
      visibility = 'resident'
      AND EXISTS (
        SELECT 1 FROM public.incidents i
        WHERE i.id = case_events.incident_id AND i.reporter_id = auth.uid()
      )
    )
  );

-- 9. analyses, case_measurements, case_evidence: reporter or staff
DROP POLICY IF EXISTS "Scoped read analyses" ON public.analyses;
CREATE POLICY "Scoped read analyses"
  ON public.analyses FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR EXISTS (
      SELECT 1 FROM public.incidents i
      WHERE i.id = analyses.incident_id AND i.reporter_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Scoped read case_measurements" ON public.case_measurements;
CREATE POLICY "Scoped read case_measurements"
  ON public.case_measurements FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR EXISTS (
      SELECT 1 FROM public.incidents i
      WHERE i.id = case_measurements.incident_id AND i.reporter_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Scoped read case_evidence" ON public.case_evidence;
CREATE POLICY "Scoped read case_evidence"
  ON public.case_evidence FOR SELECT TO authenticated
  USING (
    public.is_staff_user()
    OR EXISTS (
      SELECT 1 FROM public.incidents i
      WHERE i.id = case_evidence.incident_id AND i.reporter_id = auth.uid()
    )
  );

-- 10. corrective_actions & incident_research: officer/admin ONLY
DROP POLICY IF EXISTS "Staff read corrective_actions" ON public.corrective_actions;
CREATE POLICY "Staff read corrective_actions"
  ON public.corrective_actions FOR SELECT TO authenticated
  USING (public.is_staff_user());

DROP POLICY IF EXISTS "Staff read incident_research" ON public.incident_research;
CREATE POLICY "Staff read incident_research"
  ON public.incident_research FOR SELECT TO authenticated
  USING (public.is_staff_user());

-- 11. notifications: own user only
DROP POLICY IF EXISTS "Own read notifications" ON public.notifications;
CREATE POLICY "Own read notifications"
  ON public.notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- 12. Ensure is_demo column exists on profiles & incidents for Phase 1 Supabase demo isolation
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.incidents
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

-- 13. One-time server-issued claim token columns for orphaned guest reports (Phase 1.4)
ALTER TABLE public.incidents
  ADD COLUMN IF NOT EXISTS claim_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS claim_token_expires_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_incidents_claim_token_hash
  ON public.incidents (claim_token_hash)
  WHERE claim_token_hash IS NOT NULL;

COMMIT;
