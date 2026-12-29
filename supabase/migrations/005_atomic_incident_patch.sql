-- VayuDrishti | Migration 005: Atomic Incident PATCH RPC
-- Combines status transitions and assignment/urgency/monitoring updates into a single
-- transactional RPC so combined PATCH requests never partially commit or double-increment version.

BEGIN;

DROP FUNCTION IF EXISTS public.v2_patch_incident(
  UUID, TEXT, INTEGER, TEXT, TEXT, BOOLEAN, UUID, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, BOOLEAN, UUID, TEXT
);

CREATE OR REPLACE FUNCTION public.v2_patch_incident(
  p_id UUID,
  p_expected_status TEXT,
  p_expected_version INTEGER,
  p_to TEXT DEFAULT NULL,
  p_reason TEXT DEFAULT NULL,
  p_set_assigned_officer BOOLEAN DEFAULT FALSE,
  p_assigned_officer_id UUID DEFAULT NULL,
  p_set_is_urgent BOOLEAN DEFAULT FALSE,
  p_is_urgent BOOLEAN DEFAULT FALSE,
  p_set_urgent_reason BOOLEAN DEFAULT FALSE,
  p_set_monitoring_required BOOLEAN DEFAULT FALSE,
  p_urgent_reason TEXT DEFAULT NULL,
  p_monitoring_required BOOLEAN DEFAULT FALSE,
  p_actor_id UUID DEFAULT NULL,
  p_actor_role TEXT DEFAULT NULL
)
RETURNS public.incidents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current public.incidents;
  v_updated public.incidents;
  v_current_version INTEGER;
  v_next_status TEXT;
  v_incomplete_tasks INTEGER := 0;
  v_action_events INTEGER := 0;
BEGIN
  SELECT *
  INTO v_current
  FROM public.incidents
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: incident % does not exist', p_id
      USING ERRCODE = 'P0002';
  END IF;

  v_current_version := COALESCE(v_current.version, 1);

  IF v_current.status = 'closed' OR p_expected_status = 'closed' THEN
    RAISE EXCEPTION 'CASE_CLOSED: incident % is already closed and locked', p_id
      USING ERRCODE = '40001';
  END IF;

  IF p_expected_version IS NULL THEN
    RAISE EXCEPTION 'VERSION_REQUIRED: expectedVersion is required'
      USING ERRCODE = 'P0001';
  END IF;

  IF (p_expected_status IS NOT NULL AND v_current.status <> p_expected_status)
     OR v_current_version <> p_expected_version THEN
    RAISE EXCEPTION 'STATUS_CONFLICT: incident % changed concurrently', p_id
      USING ERRCODE = '40001';
  END IF;

  v_next_status := COALESCE(p_to, v_current.status);

  IF p_to IS NOT NULL AND p_to <> v_current.status THEN
    IF NOT (
      (v_current.status = 'open' AND p_to = 'under_review') OR
      (v_current.status = 'under_review' AND p_to IN ('open', 'action_taken')) OR
      (v_current.status = 'action_taken' AND p_to IN ('under_review', 'closed'))
    ) THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: cannot transition from % to %', v_current.status, p_to
        USING ERRCODE = 'P0001';
    END IF;

    IF p_to = 'closed'
       OR (v_current.status = 'under_review' AND p_to = 'open')
       OR (v_current.status = 'action_taken' AND p_to = 'under_review') THEN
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
  END IF;

  UPDATE public.incidents
  SET status = v_next_status,
      assigned_officer_id = CASE WHEN p_set_assigned_officer THEN p_assigned_officer_id ELSE assigned_officer_id END,
      is_urgent = CASE WHEN p_set_is_urgent THEN p_is_urgent ELSE is_urgent END,
      urgent_reason = CASE WHEN p_set_urgent_reason THEN p_urgent_reason ELSE urgent_reason END,
      monitoring_required = CASE WHEN p_set_monitoring_required THEN p_monitoring_required ELSE monitoring_required END,
      version = v_current_version + 1,
      updated_at = now()
  WHERE id = p_id
  RETURNING * INTO v_updated;

  IF p_to IS NOT NULL AND p_to <> v_current.status THEN
    INSERT INTO public.case_events (
      incident_id, kind, text, from_status, to_status,
      actor_id, actor_role, visibility, created_at
    ) VALUES (
      p_id, 'status_change', COALESCE(p_reason, ''), v_current.status, p_to,
      p_actor_id, p_actor_role, 'resident', now()
    );
  END IF;

  IF p_set_assigned_officer AND (p_assigned_officer_id IS DISTINCT FROM v_current.assigned_officer_id) THEN
    INSERT INTO public.case_events (
      incident_id, kind, text, actor_id, actor_role, visibility, created_at
    ) VALUES (
      p_id,
      'assignment',
      CASE WHEN p_assigned_officer_id IS NOT NULL THEN 'Case owner assigned' ELSE 'Case unassigned' END,
      p_actor_id,
      p_actor_role,
      'internal',
      now()
    );
  END IF;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.v2_patch_incident(
  UUID, TEXT, INTEGER, TEXT, TEXT, BOOLEAN, UUID, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, BOOLEAN, UUID, TEXT
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.v2_patch_incident(
  UUID, TEXT, INTEGER, TEXT, TEXT, BOOLEAN, UUID, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, BOOLEAN, UUID, TEXT
) TO service_role;

COMMIT;
