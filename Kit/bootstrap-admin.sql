-- OPTIONAL, once per trusted, confirmed account. This intentionally stops until you replace BOTH placeholders.
-- Use SQL Editor as the project owner. Never use a public demo identity.
begin;
do $$
declare
 target uuid := '00c49ea3-f0cc-46d0-a74d-f343f2db1874';
 expected_email text := 'shreyaaspires@gmail.com';
begin
 if not exists(select from auth.users where id=target and lower(email)=lower(expected_email) and email_confirmed_at is not null) then
 raise exception 'Check the confirmed email and Auth UUID';end if;
 update public.profiles set role='admin' where id=target and role='resident' and not is_demo;
 if not found then raise exception 'No matching resident profile. Check existing account roles.';end if;
end $$;
commit;
