-- VayuDrishti + EcoSignal | 002 Postflight Verification (READ-ONLY)
-- Run immediately after 002_ecosignal_integration.sql to confirm expected schema, RLS & grants.

SELECT 'table' AS check_type, tablename AS target, rowsecurity::text AS status
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'incidents', 'case_events', 'analyses', 'incident_research',
    'case_measurements', 'corrective_actions', 'case_evidence',
    'standards', 'case_standards', 'notifications'
  )
UNION ALL
SELECT 'rpc', p.proname,
       'exec_anon=' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
       || ', exec_auth=' || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text
       || ', exec_svc=' || has_function_privilege('service_role', p.oid, 'EXECUTE')::text
FROM pg_proc p
WHERE p.pronamespace = 'public'::regnamespace
  AND p.proname IN ('v2_change_incident_status', 'v2_record_analysis')
UNION ALL
SELECT 'view', viewname, 'present'
FROM pg_views
WHERE schemaname = 'public' AND viewname = 'station_latest_readings'
ORDER BY 1, 2;
