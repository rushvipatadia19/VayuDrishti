-- OPTIONAL. Run only on a SEPARATE demo project. No live tables, user IDs or staff permissions.
begin;
create table if not exists public.vd_demo_workspaces(
 id uuid primary key,revision bigint not null default 1 check(revision>0), seed_version text not null,
 data jsonb not null check(jsonb_typeof(data)='object'),expires_at timestamptz not null,updated_at timestamptz not null default now());
create index if not exists vd_demo_ttl on public.vd_demo_workspaces(expires_at);
alter table public.vd_demo_workspaces enable row level security;
revoke all on public.vd_demo_workspaces from public,anon,authenticated;
grant select,insert,update,delete on public.vd_demo_workspaces to service_role;
notify pgrst,'reload schema';
commit;
