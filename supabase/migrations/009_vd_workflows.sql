-- The Next.js server must derive actor UUID from a freshly verified account, never from request JSON.
begin;
set local lock_timeout='5s';
create or replace function public.vd_review_officer(p_actor uuid,p_request uuid,p_decision text,p_reason text default null)
returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare r public.vd_officer_requests; target_role text;begin
 if not exists(select from public.profiles where id=p_actor and role='admin' and not is_demo) then raise exception 'ADMIN_REQUIRED';end if;
 select * into strict r from public.vd_officer_requests where id=p_request for update;
 if r.applicant_id=p_actor or p_decision is null or not ((r.status='pending' and p_decision in ('approved','rejected')) or (r.status='approved' and p_decision='suspended')) then raise exception 'INVALID_REVIEW';end if;
 select role into strict target_role from public.profiles where id=r.applicant_id and not is_demo for update;
 if target_role<>(case when p_decision='suspended' then 'officer' else 'resident' end) then raise exception 'ROLE_CONFLICT';end if;
 if p_decision='approved' and (r.object_key is null or not exists(select from public.vd_departments where id=r.department_id and enabled)) then raise exception 'ID_OR_DEPARTMENT_MISSING';end if;
 update public.vd_officer_requests set status=p_decision,reason=p_reason,decided_by=p_actor,decided_at=now() where id=r.id;
 update public.profiles set role=case when p_decision='approved' then 'officer' else 'resident' end where id=r.applicant_id;
 insert into public.vd_review_log(request_id,actor_id,decision,reason) values(r.id,p_actor,p_decision,p_reason);
 insert into public.vd_alerts(user_id,kind,message,dedupe_key) values(r.applicant_id,'application','Officer application: '||p_decision,r.id::text||p_decision);
 return p_decision;
end $$;
create or replace function public.vd_resolution(p_actor uuid,p_case uuid,p_version int,p_action text,p_note text,p_proof uuid default null)
returns public.incidents language plpgsql security invoker set search_path=public,pg_temp as $$
declare c public.incidents; r public.vd_resolutions; a text; dest text; recipient uuid;begin
 select role into strict a from public.profiles where id=p_actor and not is_demo;
 select * into strict c from public.incidents where id=p_case and not is_demo for update;
 if c.version is distinct from p_version then raise exception 'VERSION_CONFLICT' using errcode='40001';end if;
 if c.status<>'action_taken' or coalesce(length(trim(p_note)),0)<3 then raise exception 'ACTION_TAKEN_AND_NOTE_REQUIRED';end if;
 if p_action='submit' then
  if a not in ('officer','admin') or (a='officer' and c.assigned_officer_id is distinct from p_actor) or p_actor=c.reporter_id then raise exception 'ASSIGNED_STAFF_REQUIRED';end if;
  if not exists(select from public.case_evidence e where e.id=p_proof and e.incident_id=c.id and e.purpose='resolution' and e.uploader_id=p_actor and e.media_type in ('image/jpeg','image/png','image/webp')) then raise exception 'AFTER_PHOTO_REQUIRED';end if;
  if exists(select from public.corrective_actions where incident_id=c.id and status<>'completed') or not exists(select from public.case_events where incident_id=c.id and kind='action') then raise exception 'FINISH_CORRECTIVE_WORK';end if;
  insert into public.vd_resolutions(incident_id,evidence_id,submitted_by,summary,version_at_submission) values(c.id,p_proof,p_actor,p_note,c.version+1) returning * into r;
  dest:='action_taken'; recipient:=c.reporter_id;
 else
  select * into strict r from public.vd_resolutions where incident_id=c.id and outcome='pending' for update;
  if p_action in ('confirmed','disputed') and c.reporter_id=p_actor and r.submitted_by<>p_actor then
   dest:=case when p_action='confirmed' then 'closed' else 'under_review' end;
  elsif p_action='admin_verified' and a='admin' and c.reporter_id is null and r.submitted_by<>p_actor then
   dest:='closed';
  elsif p_action='withdrawn' and a in ('admin','officer') and (r.submitted_by=p_actor or a='admin') then
   dest:='under_review';
  else raise exception 'REVIEW_NOT_ALLOWED';end if;
  if dest='closed' and c.version<>r.version_at_submission then raise exception 'PROOF_STALE_WITHDRAW_AND_RESUBMIT';end if;
  update public.vd_resolutions set outcome=p_action,reviewed_by=p_actor,reviewed_at=now(),reason=p_note where id=r.id;
  recipient:=case when p_action='withdrawn' then c.reporter_id else r.submitted_by end;
 end if;
 update public.incidents set status=dest,version=version+1,updated_at=now() where id=c.id returning * into c;
 insert into public.case_events(incident_id,kind,text,from_status,to_status,actor_id,actor_role,visibility,metadata)
 values(c.id,case when dest='action_taken' then 'action' else 'status_change' end,p_note,'action_taken',dest,p_actor,a,'resident',jsonb_build_object('resolution',r.id,'decision',p_action));
 if recipient is not null then
 insert into public.notifications(user_id,incident_id,kind,message) values(recipient,c.id,'status_change','Resolution update: '||p_action);
 end if;
 return c;
end $$;
create or replace function public.vd_take_quota(p_key text,p_limit int,p_seconds int)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare n int; t timestamptz;begin
 if p_limit is null or p_limit<1 or p_seconds is null or p_seconds not between 1 and 86400 then raise exception 'INVALID_WINDOW';end if;
 t:=to_timestamp(floor(extract(epoch from clock_timestamp())/p_seconds)*p_seconds);
 insert into public.vd_rate_windows as w(subject_key,window_start,hits) values(p_key,t,1)
 on conflict(subject_key,window_start) do update set hits=w.hits+1 returning hits into n;
 return n<=p_limit;
end $$;
revoke all on function public.vd_review_officer(uuid,uuid,text,text),public.vd_resolution(uuid,uuid,int,text,text,uuid),public.vd_take_quota(text,int,int) from public,anon,authenticated;
grant execute on function public.vd_review_officer(uuid,uuid,text,text),public.vd_resolution(uuid,uuid,int,text,text,uuid),public.vd_take_quota(text,int,int) to service_role;
notify pgrst,'reload schema';
commit;
