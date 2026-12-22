-- SUPERSEDED BY 004 — do not run standalone, see 004 for final RPC bodies
-- VayuDrishti | Incremental Compatibility Migration 003
-- Fixes identified schema mismatches against TypeScript/API contracts WITHOUT losing data.
-- IMPORTANT:
--   1. Run 002_ecosignal_integration.sql (if not already applied) and 003_preflight_check.sql first.
--   2. Do NOT rerun VayuDrishti_Setup.sql or drop/truncate any table.
--   3. Test against an isolated database branch before applying to hosted production.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Reconcile analyses.data_quality constraint to include 'insufficient_data'
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_con TEXT;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.analyses'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%data_quality%'
  LOOP
    EXECUTE format('ALTER TABLE public.analyses DROP CONSTRAINT %I', v_con);
  END LOOP;

  ALTER TABLE public.analyses
    ADD CONSTRAINT analyses_data_quality_check
    CHECK (data_quality IN ('valid', 'stale', 'implausible', 'missing', 'insufficient_data'));
END $$;

-- ---------------------------------------------------------------------------
-- 2. Allow nullable z_score on public.analyses (constant/empty baseline = NULL)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'analyses' AND column_name = 'z_score'
  ) THEN
    ALTER TABLE public.analyses ALTER COLUMN z_score DROP NOT NULL;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 3. Reconcile non-air measurements on public.incidents
--    Legacy constraint CHECK (reported_value IS NULL OR pollutant IS NOT NULL)
--    stays valid for air PM rows; non-air numeric readings belong in case_measurements!
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.incidents'::regclass
      AND conname = 'incidents_air_pm_value_check'
  ) THEN
    ALTER TABLE public.incidents
      ADD CONSTRAINT incidents_air_pm_value_check
      CHECK (
        (category <> 'air' AND reported_value IS NULL AND pollutant IS NULL)
        OR (category = 'air' AND (reported_value IS NULL OR (pollutant IN ('PM2.5', 'PM10') AND reported_value >= 0 AND reported_value <= 5000)))
      ) NOT VALID;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 4. Reconcile text length bounds to match Zod CreateIncidentSchema
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'incidents' AND column_name = 'title'
      AND character_maximum_length IS NOT NULL AND character_maximum_length < 140
  ) THEN
    ALTER TABLE public.incidents ALTER COLUMN title TYPE VARCHAR(140);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'incidents' AND column_name = 'location_name'
      AND character_maximum_length IS NOT NULL AND character_maximum_length < 160
  ) THEN
    ALTER TABLE public.incidents ALTER COLUMN location_name TYPE VARCHAR(160);
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 5. Enforce closure integrity & locked closed cases inside v2_change_incident_status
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
  v_incomplete_tasks INTEGER := 0;
  v_action_events INTEGER := 0;
BEGIN
  IF p_expected_status = 'closed' THEN
    RAISE EXCEPTION 'CASE_CLOSED: incident % is already closed and locked', p_id
      USING ERRCODE = '40001';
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

    IF p_reason IS NULL OR char_length(trim(p_reason)) < 3 THEN
      RAISE EXCEPTION 'REASON_REQUIRED: a resolution note is required before closing'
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
-- 6. Additional performance indexes for overdue tasks, readings & notifications
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_readings_station_pollutant_time
  ON public.readings (station_id, pollutant, measured_at DESC);

CREATE INDEX IF NOT EXISTS idx_corrective_actions_overdue
  ON public.corrective_actions (due_date, status)
  WHERE status <> 'completed' AND due_date IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_user_all
  ON public.notifications (user_id, read_at, created_at DESC);

-- ---------------------------------------------------------------------------
-- 7. Seed verified primary Indian standards into public.standards (idempotent)
-- ---------------------------------------------------------------------------
INSERT INTO public.standards (
  id, code, category, name, authority, jurisdiction, version, clause,
  averaging_period, limit_value, unit, binding_type, source_url, excerpt, last_verified
) VALUES
  (
    'cpcb-naaqs-pm25-24h', 'NAAQS-PM2.5-24H', 'air', 'CPCB NAAQS 2009',
    'Central Pollution Control Board (India)',
    'India (Industrial, Residential, Rural & Other Areas)',
    'B-29016/20/90/PCI-L (18 Nov 2009)',
    'PM2.5, 24-hour time-weighted average', '24h', 60, 'µg/m³', 'binding',
    'https://cpcb.nic.in/uploads/National_Ambient_Air_Quality_Standards.pdf',
    'National Ambient Air Quality Standards (2009) prescribe a 24-hour time-weighted average limit of 60 µg/m³ for PM2.5 (annual average: 40 µg/m³).',
    DATE '2026-12-21'
  ),
  (
    'cpcb-naaqs-pm10-24h', 'NAAQS-PM10-24H', 'air', 'CPCB NAAQS 2009',
    'Central Pollution Control Board (India)',
    'India (Industrial, Residential, Rural & Other Areas)',
    'B-29016/20/90/PCI-L (18 Nov 2009)',
    'PM10, 24-hour time-weighted average', '24h', 100, 'µg/m³', 'binding',
    'https://cpcb.nic.in/uploads/National_Ambient_Air_Quality_Standards.pdf',
    'National Ambient Air Quality Standards (2009) prescribe a 24-hour time-weighted average limit of 100 µg/m³ for PM10 (annual average: 60 µg/m³).',
    DATE '2026-12-21'
  ),
  (
    'swm-rules-2016', 'SWM-2016', 'waste', 'Solid Waste Management Rules, 2016',
    'MoEFCC, Government of India',
    'India (Municipal Solid Waste & Open Burning)',
    'G.S.R. 1357(E) (8 Apr 2016)',
    'Prohibition of open dumping & open burning of solid waste', NULL, NULL, NULL, 'binding',
    'https://cpcb.nic.in/uploads/MSW/SWM_2016.pdf',
    'Municipal solid waste rules prohibit littering, dumping in open spaces/water bodies, and open burning of waste.',
    DATE '2026-12-21'
  ),
  (
    'noise-rules-2000', 'NOISE-2000', 'noise', 'Noise Pollution (Regulation & Control) Rules, 2000',
    'MoEFCC / CPCB (India)',
    'India (Zone-dependent: Industrial / Commercial / Residential / Silence)',
    'S.O. 123(E) (14 Feb 2000, as amended)',
    'Ambient noise standards by zone & day/night period', NULL, NULL, 'dB(A) Leq', 'binding',
    'https://cpcb.nic.in/noise-pollution-rules/',
    'Ambient noise limits vary by zone classification and day/night period. Uncalibrated phone apps cannot establish a regulatory breach.',
    DATE '2026-12-21'
  ),
  (
    'cpcb-water-designated-use', 'WATER-CPCB-DBU', 'water', 'CPCB Designated Best Use Water Quality Criteria',
    'Central Pollution Control Board (India)',
    'India (Surface Water Classes A–E)',
    'CPCB Surface Water Classification',
    'Criteria depend on designated water use, sample method & parameter', NULL, NULL, NULL, 'guideline',
    'https://cpcb.nic.in/water-quality-criteria/',
    'Surface water criteria differ across designated uses. Turbidity, pH, DO, or odour require context-specific sampling before comparison.',
    DATE '2026-12-21'
  )
ON CONFLICT (id) DO NOTHING;

COMMIT;
