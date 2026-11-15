-- Invites, tightened after the security advisor's review.
-- Nothing in the API runs with elevated rights any more:
-- * Members create invites under a rule on the invites table, and
--   create_invite runs with the member's own rights.
-- * Looking up a code and accepting it happen only in the join Edge Function,
--   which uses the server-side key. Signed-out visitors can't call either.

alter function private.new_invite_code() security definer;

create policy "Members create invites" on public.invites
  for insert to authenticated
  with check (private.is_project_member(project_id) and invited_by = private.my_profile_id());

alter function public.create_invite(uuid, text) security invoker;
alter function public.invite_preview(text) security invoker;

-- The join function already created or checked the account for the invite's
-- email before calling this, so it no longer reads auth.users itself.
create or replace function public.accept_invite(p_code text, p_user_id uuid, p_name text) returns uuid
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_invite public.invites;
  v_profile public.profiles;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Only the server can accept invites.' using errcode = '42501';
  end if;

  select * into v_invite
  from public.invites
  where code_hash = private.invite_code_hash(p_code)
    and accepted_at is null
    and expires_at > now()
  for update;

  if not found then
    raise exception 'This invite code doesn''t work. It may be used or expired.' using errcode = 'P0002';
  end if;

  select * into v_profile from public.profiles where email = v_invite.email for update;

  if not found then
    if v_name = '' then
      raise exception 'Add your name.' using errcode = '22023';
    end if;
    insert into public.profiles (user_id, name, email)
    values (p_user_id, v_name, v_invite.email)
    returning * into v_profile;
  elsif v_profile.user_id is null then
    update public.profiles
    set user_id = p_user_id, name = coalesce(nullif(v_name, ''), name)
    where id = v_profile.id
    returning * into v_profile;
  elsif v_profile.user_id <> p_user_id then
    raise exception 'This email belongs to another account.' using errcode = '42501';
  end if;

  insert into public.project_members (project_id, profile_id)
  values (v_invite.project_id, v_profile.id)
  on conflict do nothing;

  update public.invites
  set accepted_at = now(), accepted_by = v_profile.id
  where id = v_invite.id;

  return v_invite.project_id;
end;
$$;
