-- VayuDrishti | 003 Postflight Verification (READ-ONLY)
SELECT 'constraint' AS check_type, rel.relname || '.' || con.conname AS target, pg_get_constraintdef(con.oid) AS status
FROM pg_constraint con
JOIN pg_class rel ON rel.oid = con.conrelid
WHERE rel.relnamespace = 'public'::regnamespace
  AND con.conname IN ('analyses_data_quality_check', 'incidents_air_pm_value_check')
UNION ALL
SELECT 'standards_count', 'public.standards', COUNT(*)::text FROM public.standards
UNION ALL
SELECT 'index', indexname, 'present'
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN (
    'idx_readings_station_pollutant_time',
    'idx_corrective_actions_overdue',
    'idx_notifications_user_all'
  )
ORDER BY 1, 2;
