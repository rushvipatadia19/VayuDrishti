-- VayuDrishti | 003 Preflight Compatibility Check (READ-ONLY METADATA ONLY)
-- Run before 003_compatibility_fixes.sql to inspect check constraints, RPC signatures, and triggers.
-- Reads ZERO application rows, ZERO secrets, ZERO personal data.

SELECT 'check_constraint' AS section,
       rel.relname || '.' || con.conname AS object_name,
       pg_get_constraintdef(con.oid) AS detail
FROM pg_constraint con
JOIN pg_class rel ON rel.oid = con.conrelid
JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
WHERE nsp.nspname = 'public'
  AND con.contype = 'c'
  AND rel.relname IN ('incidents', 'analyses', 'case_events', 'case_measurements', 'corrective_actions')
UNION ALL
SELECT 'rpc_signature',
       p.proname,
       pg_get_function_identity_arguments(p.oid) || ' (defaults=' || p.pronargdefaults || ')'
FROM pg_proc p
JOIN pg_namespace nsp ON nsp.oid = p.pronamespace
WHERE nsp.nspname = 'public'
  AND p.proname IN ('change_incident_status', 'record_analysis', 'v2_change_incident_status', 'v2_record_analysis')
UNION ALL
SELECT 'trigger',
       c.relname || '.' || t.tgname,
       t.tgfoid::regprocedure::text || ' enabled=' || t.tgenabled::text
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace nsp ON nsp.oid = c.relnamespace
WHERE nsp.nspname = 'public'
  AND NOT t.tgisinternal
  AND c.relname IN ('incidents', 'profiles', 'case_events', 'corrective_actions')
UNION ALL
SELECT 'column_limits',
       table_name || '.' || column_name,
       data_type || COALESCE('(' || character_maximum_length::text || ')', '') || ' nullable=' || is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('incidents', 'analyses', 'case_measurements')
  AND column_name IN ('title', 'description', 'location_name', 'pollutant', 'reported_value', 'data_quality', 'category')
ORDER BY 1, 2;
