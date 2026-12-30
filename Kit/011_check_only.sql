-- Read only after 007 through 010. Not a substitute for exercising the deployed app.
select 'bucket' kind,b item,coalesce((select case when public then 'REVIEW PUBLIC BUCKET' else 'private' end from storage.buckets where id=b),'missing') result
from unnest(array['case-evidence','officer-ids']) b
union all select 'guard',g,case when exists(select from pg_trigger where tgname=g and tgenabled in ('O','A')) then 'enabled' else 'not activated' end from unnest(array['vd_check_closure','vd_check_task']) g
union all select 'private table',c.relname,case when c.relrowsecurity and not has_table_privilege('anon',c.oid,'SELECT') and not has_table_privilege('authenticated',c.oid,'SELECT') then 'server only' else 'review grants' end from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r' and (left(c.relname,3)='vd_' or c.relname='case_evidence')
union all select 'routine',p.proname,case when has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE') then 'review grants' else 'restricted' end from pg_proc p where p.pronamespace='public'::regnamespace and left(p.proname,3)='vd_'
union all select 'count','departments',count(*)::text from public.vd_departments
union all select 'count','bulletins',count(*)::text from public.vd_bulletins where active
union all select 'count','admins',count(*)::text from public.profiles where role='admin' order by 1,2;
