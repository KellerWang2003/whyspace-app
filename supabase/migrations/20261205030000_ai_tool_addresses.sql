-- Where each AI tool connection sends people back (Dec 5 2026).
-- Grok Build signs in apart in each place it runs: its desktop app keeps a sign-in on the person's
-- computer, and its cloud agents and Grok Bot sign in from its maker's servers, each at an address
-- of its own. Settings > Connectors shows Grok Build once, with Desktop app and Cloud agents under
-- it, and allowing a cloud side again replaces only the earlier connection that came back to the
-- same address, so one never ends another (Keller, Dec 5).
-- Supabase's sign-in server forgets a request, and the address in it, once the tool has used its
-- code. So the allow page notes the address right after Allow, while the request is still there
-- (note_tool_address), and Settings reads it back (my_tool_addresses).
--
-- Nothing else changes: it adds one table and two functions, changes no row, and takes nothing away.

-- The address each connection of yours came back to, one per tool registration. Only the two
-- functions below touch it.
create table public.tool_addresses (
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id uuid not null,
  back_to text not null check (char_length(back_to) between 1 and 2000),
  noted_at timestamptz not null default now(),
  primary key (user_id, client_id)
);
comment on table public.tool_addresses is 'Where each AI tool you allowed sends people back to, without the code it carries: a web address for one on its maker''s servers, one on your own computer for an app there. Noted by the allow page right after Allow. Only note_tool_address and my_tool_addresses touch it.';
alter table public.tool_addresses enable row level security;
revoke all on table public.tool_addresses from anon, authenticated;

-- Notes the address of a request you just allowed, and answers with it, or with nothing when the
-- request isn't yours or isn't allowed. The address comes from Supabase's own record of the
-- request, never from the app, so it is the one Supabase checked against the tool's registration.
-- It also forgets the addresses of tools you've since disconnected.
create function public.note_tool_address(p_authorization text) returns text
language plpgsql security definer set search_path = ''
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
end;
$$;
comment on function public.note_tool_address(text) is 'For the allow page, right after Allow: notes where the tool you just allowed sends people back to, from Supabase''s own record of the request, and answers with it.';
revoke all on function public.note_tool_address(text) from public, anon;
grant execute on function public.note_tool_address(text) to authenticated, service_role;

-- Where each of your connected tools sends people back to, for Settings > Connectors.
create function public.my_tool_addresses()
returns table (client_id uuid, back_to text)
language sql stable security definer set search_path = ''
as $$
  select t.client_id, t.back_to
  from public.tool_addresses t
  where t.user_id = (select auth.uid()) and (select private.acting_as_member())
  order by t.noted_at
$$;
comment on function public.my_tool_addresses() is 'Where each AI tool you allowed sends people back to, as the allow page noted it.';
revoke all on function public.my_tool_addresses() from public, anon;
grant execute on function public.my_tool_addresses() to authenticated, service_role;
