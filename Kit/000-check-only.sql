-- Read only. Use the SQL Editor in the intended Supabase project.
with req(obj) as (values ('profiles'),('incidents'),('case_events'),('stations'),('readings'),
 ('corrective_actions'),('case_measurements'),('notifications'),('analyses'),('case_evidence'))
select 'table' as kind,obj as item,case when to_regclass('public.'||obj) is null then 'MISSING' else 'present' end as result from req
union all select 'column',table_name||'.'||column_name,data_type from information_schema.columns
where table_schema='public' and (table_name,column_name) in (('profiles','id'),('incidents','id'),('incidents','claim_token_hash'),('incidents','version'),('case_evidence','id'))
union all select 'routine',r,case when exists(select from pg_proc where pronamespace='public'::regnamespace and proname=r) then 'present' else 'MISSING' end
from unnest(array['v2_patch_incident','v2_record_analysis','is_staff_user']) r
union all select 'bucket',b,coalesce((select concat(case when public then 'PUBLIC - review immediately' else 'private' end,', max=',file_size_limit,', types=',allowed_mime_types) from storage.buckets where id=b),'MISSING') from unnest(array['case-evidence','officer-ids']) b
union all select 'storage policy',policyname,cmd from pg_policies where schemaname='storage' and tablename='objects'
order by 1,2;
