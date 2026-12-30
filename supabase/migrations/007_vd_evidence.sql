-- Private metadata for the current /api/evidence handlers. Use the Storage dashboard or setup-storage.mjs for buckets.
begin;
set local lock_timeout='5s';
do $$ begin
 if not exists(select from information_schema.columns where table_schema='public' and table_name='incidents' and column_name='id' and data_type='uuid') then
   raise exception 'Expected public.incidents.id UUID. Check the base migrations before continuing.';
 end if;
end $$;
create table if not exists public.case_evidence (
 id uuid primary key default gen_random_uuid(),
 incident_id uuid not null references public.incidents(id) on delete cascade,
 uploader_id uuid references auth.users(id) on delete set null,
 storage_key text not null unique, original_name text not null, media_type text not null,
 size_bytes integer not null check(size_bytes between 1 and 10485760),
 verification_state text not null default 'unverified' check(verification_state in ('unverified','reviewed')),
 created_at timestamptz not null default now()
);
do $$ declare missing text; begin
 select string_agg(k,', ') into missing from unnest(array['id','incident_id','uploader_id','storage_key','original_name','media_type','size_bytes','verification_state','created_at']) k
 where not exists (select from information_schema.columns where table_schema='public' and table_name='case_evidence' and column_name=k);
 if missing is not null then raise exception 'Incompatible existing case_evidence, reconcile missing columns first: %', missing; end if;
 if exists(select from information_schema.columns where table_schema='public' and table_name='case_evidence' and column_name in ('id','incident_id','uploader_id') and data_type<>'uuid') then raise exception 'Check case_evidence UUID columns'; end if;
end $$;
create index if not exists idx_case_evidence_incident on public.case_evidence(incident_id,created_at desc);
create unique index if not exists vd_evidence_object on public.case_evidence(storage_key);
alter table public.case_evidence enable row level security;
-- Metadata reads and writes go through authenticated Next.js handlers only.
revoke all on public.case_evidence from public,anon,authenticated;
grant select,insert,update,delete on public.case_evidence to service_role;
notify pgrst,'reload schema';
commit;
