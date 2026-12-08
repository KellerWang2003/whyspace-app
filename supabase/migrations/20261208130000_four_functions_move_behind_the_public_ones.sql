-- Four functions move behind the public ones (Keller, Dec 8 2026, from the engineering audit).
--
-- A function that runs with its owner's rights belongs in the private part of the database, behind
-- a public one that only passes the call on: that keeps what the API serves to functions that run
-- as the person calling. Four were still public themselves (Supabase's advisor warns about each,
-- and whyspace_judges_clashes_check.sql lists them). They do what they did, for the same people.

create function private.disconnect_granola() returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  delete from private.granola_links where profile_id = v_me;
  delete from public.meeting_asks where owner_id = v_me and answer is null;
end;$$;
revoke all on function private.disconnect_granola() from public, anon;
grant execute on function private.disconnect_granola() to authenticated, service_role;

create or replace function public.disconnect_granola() returns void
language sql volatile security invoker set search_path = ''
as $$
  select private.disconnect_granola()
$$;

create function private.my_granola() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'account', l.account,
    'connected_at', l.connected_at,
    'broken', l.broken_at is not null,
    'read', (select count(*) from public.meeting_reads r where r.profile_id = l.profile_id)
  )
  from private.granola_links l
  where l.profile_id = private.my_profile_id()$$;
revoke all on function private.my_granola() from public, anon;
grant execute on function private.my_granola() to authenticated, service_role;

create or replace function public.my_granola() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select private.my_granola()
$$;

create function private.my_tool_addresses() returns table (client_id uuid, back_to text)
language sql stable security definer set search_path = ''
as $$
  select t.client_id, t.back_to
  from public.tool_addresses t
  where t.user_id = (select auth.uid()) and (select private.acting_as_member())
  order by t.noted_at$$;
revoke all on function private.my_tool_addresses() from public, anon;
grant execute on function private.my_tool_addresses() to authenticated, service_role;

create or replace function public.my_tool_addresses() returns table (client_id uuid, back_to text)
language sql stable security invoker set search_path = ''
as $$
  select * from private.my_tool_addresses()
$$;

create function private.note_tool_address(p_authorization text) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  v_client uuid;
  v_back text;
begin
  if me is null or not (select private.acting_as_member()) then
    return null;
  end if;
  select a.client_id, split_part(split_part(a.redirect_uri, '#', 1), '?', 1)
    into v_client, v_back
  from auth.oauth_authorizations a
  where a.authorization_id = p_authorization and a.user_id = me and a.status = 'approved';
  if v_client is null or coalesce(v_back, '') = '' or char_length(v_back) > 2000 then
    return null;
  end if;
  insert into public.tool_addresses (user_id, client_id, back_to)
  values (me, v_client, v_back)
  on conflict (user_id, client_id) do update set back_to = excluded.back_to, noted_at = now();
  delete from public.tool_addresses t
  where t.user_id = me and t.client_id <> v_client
    and not exists (
      select 1 from auth.oauth_consents s
      where s.user_id = me and s.client_id = t.client_id and s.revoked_at is null
    );
  return v_back;
end;$$;
revoke all on function private.note_tool_address(text) from public, anon;
grant execute on function private.note_tool_address(text) to authenticated, service_role;

create or replace function public.note_tool_address(p_authorization text) returns text
language sql volatile security invoker set search_path = ''
as $$
  select private.note_tool_address(p_authorization)
$$;
