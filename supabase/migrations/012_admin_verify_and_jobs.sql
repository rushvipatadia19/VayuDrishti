-- Migration 012: Allow admin_verified closure after a configurable wait (default 7 days)
-- when a signed-in reporter has not responded, and block self-approval by the proof submitter.
-- Do NOT re-run old migrations (007–009). Apply this file directly in the Supabase SQL Editor.
begin;
set local lock_timeout = '5s';

create table if not exists public.vd_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.vd_settings enable row level security;
revoke all on table public.vd_settings from public, anon, authenticated;
grant select, insert, update on table public.vd_settings to service_role;

insert into public.vd_settings (key, value)
values ('admin_verify_wait_days', '7')
on conflict (key) do nothing;

create or replace function public.vd_resolution(
  p_actor uuid,
  p_case uuid,
  p_version int,
  p_action text,
  p_note text,
  p_proof uuid default null
)
returns public.incidents
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  c public.incidents;
  r public.vd_resolutions;
  a text;
  dest text;
  recipient uuid;
  v_wait_days int := 7;
begin
  select role into strict a from public.profiles where id = p_actor and not is_demo;
  select * into strict c from public.incidents where id = p_case and not is_demo for update;

  if c.version is distinct from p_version then
    raise exception 'VERSION_CONFLICT' using errcode = '40001';
  end if;

  if c.status <> 'action_taken' or coalesce(length(trim(p_note)), 0) < 3 then
    raise exception 'ACTION_TAKEN_AND_NOTE_REQUIRED';
  end if;

  if p_action = 'submit' then
    if a not in ('officer', 'admin') or (a = 'officer' and c.assigned_officer_id is distinct from p_actor) or p_actor = c.reporter_id then
      raise exception 'ASSIGNED_STAFF_REQUIRED';
    end if;
    if not exists (
      select from public.case_evidence e
      where e.id = p_proof
        and e.incident_id = c.id
        and e.purpose = 'resolution'
        and e.uploader_id = p_actor
        and e.media_type in ('image/jpeg', 'image/png', 'image/webp')
    ) then
      raise exception 'AFTER_PHOTO_REQUIRED';
    end if;
    if exists (select from public.corrective_actions where incident_id = c.id and status <> 'completed')
       or not exists (select from public.case_events where incident_id = c.id and kind = 'action') then
      raise exception 'FINISH_CORRECTIVE_WORK';
    end if;
    insert into public.vd_resolutions(incident_id, evidence_id, submitted_by, summary, version_at_submission)
    values (c.id, p_proof, p_actor, p_note, c.version + 1)
    returning * into r;
    dest := 'action_taken';
    recipient := c.reporter_id;
  else
    select * into strict r from public.vd_resolutions where incident_id = c.id and outcome = 'pending' for update;

    if p_action in ('confirmed', 'disputed') and c.reporter_id = p_actor and r.submitted_by <> p_actor then
      dest := case when p_action = 'confirmed' then 'closed' else 'under_review' end;
    elsif p_action = 'admin_verified' then
      if a <> 'admin' then
        raise exception 'ADMIN_REQUIRED';
      end if;
      if r.submitted_by = p_actor then
        raise exception 'SELF_APPROVAL_NOT_ALLOWED';
      end if;
      select coalesce(nullif(value, '')::int, 7)
        into v_wait_days
        from public.vd_settings
        where key = 'admin_verify_wait_days';
      v_wait_days := greatest(0, coalesce(v_wait_days, 7));

      if c.reporter_id is not null and r.submitted_at > now() - make_interval(days => v_wait_days) then
        raise exception 'WAIT_PERIOD_NOT_ELAPSED';
      end if;
      dest := 'closed';
    elsif p_action = 'withdrawn' and a in ('admin', 'officer') and (r.submitted_by = p_actor or a = 'admin') then
      dest := 'under_review';
    else
      raise exception 'REVIEW_NOT_ALLOWED';
    end if;

    if dest = 'closed' and c.version <> r.version_at_submission then
      raise exception 'PROOF_STALE_WITHDRAW_AND_RESUBMIT';
    end if;

    update public.vd_resolutions
      set outcome = p_action,
          reviewed_by = p_actor,
          reviewed_at = now(),
          reason = p_note
      where id = r.id;

    recipient := case
      when p_action in ('withdrawn', 'admin_verified') then c.reporter_id
      else r.submitted_by
    end;
  end if;

  update public.incidents
    set status = dest,
        version = version + 1,
        updated_at = now()
    where id = c.id
    returning * into c;

  insert into public.case_events(
    incident_id, kind, text, from_status, to_status, actor_id, actor_role, visibility, metadata
  ) values (
    c.id,
    case when dest = 'action_taken' then 'action' else 'status_change' end,
    case when p_action = 'admin_verified' then 'Verified by admin: ' || p_note else p_note end,
    'action_taken',
    dest,
    p_actor,
    a,
    'resident',
    jsonb_build_object(
      'resolution', r.id,
      'decision', p_action,
      'verified_label', case when p_action = 'admin_verified' then 'Verified by admin' else null end
    )
  );

  if recipient is not null then
    insert into public.notifications(user_id, incident_id, kind, message)
    values (
      recipient,
      c.id,
      'status_change',
      case
        when p_action = 'admin_verified' then 'Verified by admin (closed after review wait): ' || left(p_note, 160)
        else 'Resolution update: ' || p_action
      end
    );
  end if;

  return c;
end $$;

revoke all on function public.vd_resolution(uuid, uuid, int, text, text, uuid) from public, anon, authenticated;
grant execute on function public.vd_resolution(uuid, uuid, int, text, text, uuid) to service_role;

notify pgrst, 'reload schema';
commit;
