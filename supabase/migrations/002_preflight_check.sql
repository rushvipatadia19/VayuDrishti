-- VayuDrishti + EcoSignal | 002 Preflight Check (READ-ONLY METADATA ONLY)
-- Run in the NEW hosted Supabase project SQL Editor before applying 002_ecosignal_integration.sql.
-- Reads zero application rows, zero secrets, zero personal data.

WITH wanted(name) AS (
  VALUES
    ('profiles'), ('stations'), ('readings'), ('incidents'), ('case_events'),
    ('analyses'), ('incident_research'), ('corrective_actions'), ('case_evidence'),
    ('notifications'), ('standards'), ('case_standards'), ('case_measurements')
), rel AS (
  SELECT w.name, c.oid AS rid, c.relrowsecurity AS rls
  FROM wanted w
  LEFT JOIN pg_catalog.pg_class c
    ON c.relname = w.name
   AND c.relnamespace = 'public'::regnamespace
   AND c.relkind IN ('r', 'p', 'v', 'm')
), report AS (
  SELECT '1 relation' AS section, name AS object_name,
         CASE WHEN rid IS NULL THEN 'absent' ELSE 'present, RLS=' || rls::text END AS detail
  FROM rel
  UNION ALL
  SELECT '2 column', r.name || '.' || a.attname,
         pg_catalog.format_type(a.atttypid, a.atttypmod)
         || CASE WHEN a.attnotnull THEN ' NOT NULL' ELSE ' nullable' END
         || CASE WHEN a.atthasdef THEN ' has default' ELSE '' END
  FROM rel r
  JOIN pg_catalog.pg_attribute a ON a.attrelid = r.rid
  WHERE a.attnum > 0 AND NOT a.attisdropped
  UNION ALL
  SELECT '3 constraint', r.name || '.' || k.conname, pg_catalog.pg_get_constraintdef(k.oid)
  FROM rel r
  JOIN pg_catalog.pg_constraint k ON k.conrelid = r.rid
  UNION ALL
  SELECT '4 index', i.tablename || '.' || i.indexname, i.indexdef
  FROM pg_catalog.pg_indexes i
  JOIN wanted w ON w.name = i.tablename
  WHERE i.schemaname = 'public'
  UNION ALL
  SELECT '5 trigger', r.name || '.' || t.tgname,
         t.tgfoid::regprocedure::text || ' enabled=' || t.tgenabled::text
  FROM rel r
  JOIN pg_catalog.pg_trigger t ON t.tgrelid = r.rid
  WHERE NOT t.tgisinternal
  UNION ALL
  SELECT '6 routine', p.proname::text,
         pg_catalog.pg_get_function_identity_arguments(p.oid)
         || ' defaults=' || p.pronargdefaults::text
         || ' returns ' || pg_catalog.pg_get_function_result(p.oid)
         || ' secdef=' || p.prosecdef::text
         || ' exec_anon=' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
         || ' exec_auth=' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text
         || ' exec_svc=' || has_function_privilege('service_role', p.oid, 'EXECUTE')::text
  FROM pg_catalog.pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace
    AND p.proname IN (
      'record_analysis', 'v2_record_analysis',
      'change_incident_status', 'v2_change_incident_status',
      'vayu_log_report', 'vayu_create_resident'
    )
  UNION ALL
  SELECT '7 policy', p.tablename || '.' || p.policyname,
         p.cmd || ' ' || array_to_string(p.roles, ', ') || ' ' || p.permissive
  FROM pg_catalog.pg_policies p
  JOIN wanted w ON w.name = p.tablename
  WHERE p.schemaname = 'public'
  UNION ALL
  SELECT '8 storage', 'bucket.' || b.id,
         'public=' || b.public::text || ' limit=' || COALESCE(b.file_size_limit::text, 'none')
  FROM storage.buckets b
  WHERE b.id = 'case-evidence'
)
SELECT section, object_name, detail FROM report ORDER BY 1, 2, 3;
