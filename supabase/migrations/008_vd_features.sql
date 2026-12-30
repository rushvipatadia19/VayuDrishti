-- Existing VayuDrishti 000..006 plus 007 required. Server-only tables. No identity changes on install.
begin;
set local lock_timeout='5s';
do $$ begin
 if to_regprocedure('public.is_staff_user()') is null or not exists(select from information_schema.columns where table_schema='public' and table_name='incidents' and column_name='claim_token_hash') then raise exception 'Check migration 006';end if;
end $$;
create table if not exists public.vd_departments(
 id uuid primary key default gen_random_uuid(), name text not null, jurisdiction text not null,
 categories text[] not null check(cardinality(categories)>0 and categories <@ array['air','waste','water','noise']),
 area_codes text[] not null default '{}', response_minutes int check(response_minutes>0),
 senior_id uuid references public.profiles(id) on delete set null, enabled boolean not null default true,
 unique(name,jurisdiction));
create table if not exists public.vd_officer_requests(
 id uuid primary key default gen_random_uuid(), applicant_id uuid not null references public.profiles(id),
 department_id uuid not null references public.vd_departments(id), object_key text unique,
 status text not null default 'pending' check(status in ('pending','approved','rejected','suspended')),
 reason text, submitted_at timestamptz not null default now(), decided_at timestamptz,
 decided_by uuid references public.profiles(id), purge_after timestamptz,
 check(decided_by is distinct from applicant_id),check(status<>'pending' or object_key is not null),
 check(status not in ('rejected','suspended') or coalesce(length(trim(reason)),0)>=3));
create unique index if not exists vd_one_active_application on public.vd_officer_requests(applicant_id) where status in ('pending','approved');
create table if not exists public.vd_review_log(
 id uuid primary key default gen_random_uuid(),request_id uuid not null references public.vd_officer_requests(id),
 actor_id uuid not null references public.profiles(id), decision text not null,reason text,created_at timestamptz not null default now());
create table if not exists public.vd_case_ops(
 incident_id uuid primary key references public.incidents(id) on delete cascade,
 department_id uuid references public.vd_departments(id),area_code text,first_response_at timestamptz,
 response_due_at timestamptz,follow_up_at timestamptz,escalated_at timestamptz,escalated_to uuid references public.profiles(id),
 policy_snapshot jsonb not null default '{}', updated_at timestamptz not null default now());
create index if not exists vd_due on public.vd_case_ops(response_due_at) where first_response_at is null and escalated_at is null;
create table if not exists public.vd_links(
 incident_id uuid references public.incidents(id) on delete cascade,related_id uuid references public.incidents(id) on delete cascade,
 kind text not null check(kind in ('duplicate','recurrence')),state text not null default 'suggested' check(state in ('suggested','confirmed','dismissed')),
 reasons jsonb not null, reviewed_by uuid references public.profiles(id),created_at timestamptz not null default now(),
 primary key(incident_id,related_id,kind),check(incident_id<>related_id));
create unique index if not exists vd_one_parent on public.vd_links(incident_id) where kind='duplicate' and state='confirmed';
create index if not exists vd_link_target on public.vd_links(related_id,kind,state);
create table if not exists public.vd_support(
 incident_id uuid references public.incidents(id) on delete cascade,user_id uuid references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now(),primary key(incident_id,user_id));
create table if not exists public.vd_watchlists(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles(id) on delete cascade,
 label text not null,lat double precision not null check(lat between -90 and 90),lng double precision not null check(lng between -180 and 180),
 radius_m int not null check(radius_m>0),categories text[] not null default '{}',settings jsonb not null default '{}',enabled boolean not null default true);
create index if not exists vd_watch_user on public.vd_watchlists(user_id);
create table if not exists public.vd_alerts(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null, message text not null,dedupe_key text not null,read_at timestamptz,created_at timestamptz not null default now(),
 unique(user_id,dedupe_key));
create index if not exists vd_alert_order on public.vd_alerts(user_id,created_at desc);
create table if not exists public.vd_inspections(
 id uuid primary key default gen_random_uuid(),incident_id uuid not null references public.incidents(id),
 officer_id uuid not null references public.profiles(id),observed_at timestamptz not null,lat double precision check(lat between -90 and 90),
 lng double precision check(lng between -180 and 180),accuracy_m numeric check(accuracy_m>=0),checklist jsonb not null default '{}',
 notes text,follow_up_at timestamptz,created_at timestamptz not null default now(),unique(id,incident_id));
create index if not exists vd_inspections_case on public.vd_inspections(incident_id,observed_at);
alter table public.case_measurements add column if not exists inspection_id uuid;
alter table public.case_evidence add column if not exists inspection_id uuid,
 add column if not exists purpose text not null default 'report' check(purpose in ('report','inspection','resolution')),
 add column if not exists upload_id uuid;
do $$ declare t text;begin
 foreach t in array array['case_evidence','case_measurements'] loop
 if not exists(select from pg_constraint where conname=t||'_vd_visit' and conrelid=to_regclass('public.'||t)) then
 execute format('alter table public.%I add constraint %I foreign key(inspection_id,incident_id) references public.vd_inspections(id,incident_id)',t,t||'_vd_visit');
 end if;end loop;
end $$;
create unique index if not exists vd_upload_once on public.case_evidence(upload_id) where upload_id is not null;
create unique index if not exists vd_case_proof_pair on public.case_evidence(id,incident_id);
create table if not exists public.vd_uploads(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references public.profiles(id),incident_id uuid references public.incidents(id),
 purpose text not null check(purpose in ('report','resolution','inspection','officer_id')),
 bucket text not null,object_key text not null,expires_at timestamptz not null,used_at timestamptz,
 check((purpose='officer_id')=(incident_id is null)),unique(bucket,object_key));
create table if not exists public.vd_resolutions(
 id uuid primary key default gen_random_uuid(),incident_id uuid not null references public.incidents(id),evidence_id uuid not null unique,
 submitted_by uuid not null references public.profiles(id),submitted_at timestamptz not null default now(),summary text not null check(length(trim(summary))>=3),
 outcome text not null default 'pending' check(outcome in ('pending','confirmed','disputed','admin_verified','withdrawn')),
 reviewed_by uuid references public.profiles(id),reviewed_at timestamptz,reason text,version_at_submission int not null,
 foreign key(evidence_id,incident_id) references public.case_evidence(id,incident_id));
create unique index if not exists vd_one_pending_resolution on public.vd_resolutions(incident_id) where outcome='pending';
create index if not exists vd_resolution_history on public.vd_resolutions(incident_id,submitted_at desc);
create table if not exists public.vd_assessments(
 id uuid primary key default gen_random_uuid(),incident_id uuid not null references public.incidents(id),
 kind text not null check(kind in ('impact','image','brief','routing')),evidence_id uuid,
 input_ref text not null,method text not null,result jsonb not null,sources jsonb not null default '[]',created_at timestamptz not null default now(),
 unique(incident_id,kind,input_ref),foreign key(evidence_id,incident_id) references public.case_evidence(id,incident_id));
create table if not exists public.vd_bulletins(
 source_url text primary key check(source_url like 'https://%'),source_name text not null,title text not null,
 description text,category text not null,published_at timestamptz, retrieved_at timestamptz not null default now(),
 location_name text,lat double precision,lng double precision,is_inferred_location boolean not null default false,
 origin text not null check(origin in ('rss','official_archive','search_verified','admin_verified')),active boolean not null default true);
create index if not exists vd_bulletin_dates on public.vd_bulletins(published_at desc nulls last) where active;
create table if not exists public.vd_jobs(
 job_key text primary key,kind text not null,next_run timestamptz not null default now(),locked_until timestamptz,
 attempts int not null default 0,last_success timestamptz,last_error_code text,payload jsonb not null default '{}');
create table if not exists public.vd_chat_threads(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles(id) on delete cascade,
 incident_id uuid references public.incidents(id) on delete cascade,summary text,expires_at timestamptz not null,created_at timestamptz not null default now());
create table if not exists public.vd_chat_messages(
 id uuid primary key default gen_random_uuid(),thread_id uuid not null references public.vd_chat_threads(id) on delete cascade,
 turn_id uuid not null,role text not null check(role in ('user','assistant')),content text not null,sources jsonb not null default '[]',
 created_at timestamptz not null default now(),unique(thread_id,turn_id,role));
create index if not exists vd_chat_order on public.vd_chat_messages(thread_id,created_at,id);
create table if not exists public.vd_rate_windows(
 subject_key text not null,window_start timestamptz not null,hits int not null default 0,primary key(subject_key,window_start));
alter table public.incidents add column if not exists submission_id uuid;
create unique index if not exists vd_submit_once on public.incidents(submission_id) where submission_id is not null;
create index if not exists vd_map_search on public.incidents(category,created_at desc,lat,lng) where not is_demo;
do $$ declare t text;begin
 foreach t in array array['vd_departments','vd_officer_requests','vd_review_log','vd_case_ops','vd_links','vd_support','vd_watchlists','vd_alerts','vd_inspections','vd_uploads','vd_resolutions','vd_assessments','vd_bulletins','vd_jobs','vd_chat_threads','vd_chat_messages','vd_rate_windows'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop;
end $$;
revoke update,delete on public.vd_review_log from service_role;
grant select,update(role) on public.profiles to service_role;
grant select,insert,update on public.incidents,public.case_events,public.case_measurements,public.notifications,public.corrective_actions to service_role;
notify pgrst,'reload schema';
commit;
