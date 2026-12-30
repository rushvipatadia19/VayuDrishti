-- Activate ONLY AFTER the new proof flow is deployed and tested. Enforces new closures even via old RPCs.
begin;
set local lock_timeout='5s';
create or replace function public.vd_guard_closure() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if tg_op='INSERT' then
  if new.status='closed' then raise exception 'NEW_CASE_MUST_START_OPEN';end if;
  return new;
 end if;
 if old.status='action_taken' and new.status<>'action_taken' and exists(select from public.vd_resolutions where incident_id=old.id and outcome='pending') then raise exception 'REVIEW_OR_WITHDRAW_PROOF_FIRST';end if;
 if new.status='closed' and old.status<>'closed' then
  if old.status<>'action_taken' or not exists(
    select from public.vd_resolutions r join public.case_evidence e on e.id=r.evidence_id and e.incident_id=r.incident_id
    where r.incident_id=old.id and r.version_at_submission=old.version and e.purpose='resolution'
    and r.reviewed_by<>r.submitted_by and ((r.outcome='confirmed' and r.reviewed_by=old.reporter_id)
    or (old.reporter_id is null and r.outcome='admin_verified' and exists(select from public.profiles where id=r.reviewed_by and role='admin'))))
  then raise exception 'VERIFIED_RESOLUTION_REQUIRED';end if;
  if exists(select from public.corrective_actions where incident_id=old.id and status<>'completed')
  or not exists(select from public.case_events where incident_id=old.id and kind='action') then raise exception 'FINISH_CORRECTIVE_WORK';end if;
 end if;
 return new;
end $$;
create or replace function public.vd_guard_task() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
declare s text;begin
 if tg_op='UPDATE' and new.incident_id<>old.incident_id then raise exception 'TASK_CASE_IMMUTABLE';end if;
 select status into strict s from public.incidents where id=new.incident_id for update;
 if s='closed' or exists(select from public.vd_resolutions where incident_id=new.incident_id and outcome='pending') then raise exception 'CASE_LOCKED';end if;
 return new;
end $$;
drop trigger if exists vd_check_closure on public.incidents;
create trigger vd_check_closure before insert or update of status on public.incidents for each row execute function public.vd_guard_closure();
drop trigger if exists vd_check_task on public.corrective_actions;
create trigger vd_check_task before insert or update on public.corrective_actions for each row execute function public.vd_guard_task();
revoke all on function public.vd_guard_closure(),public.vd_guard_task() from public,anon,authenticated;
commit;
