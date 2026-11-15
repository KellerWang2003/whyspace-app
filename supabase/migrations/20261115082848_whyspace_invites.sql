-- Invites. Nobody signs up on their own.
-- 1. Any member of a project invites someone by email: create_invite returns a
--    short code (like K7QF-2MXP), shown once. Only a hash of it is stored.
-- 2. The invitee enters the code in the app: invite_preview shows which
--    workspace and project it is for, and who sent it.
-- 3. The invitee picks a name and password. The accept-invite Edge Function
--    creates their account with the server-side key, then calls accept_invite,
--    which links the account to their profile and adds them to the project.

create function private.invite_code_hash(p_code text) returns text
language sql immutable set search_path = ''
as $$
  select encode(
    sha256(convert_to(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'UTF8')),
    'hex'
  )
$$;

-- 8 characters from 32 easy-to-read ones (no I, O, 0 or 1): about 40 bits.
create function private.new_invite_code() returns text
language plpgsql volatile set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(8);
  code text := '';
begin
  for i in 0..7 loop
    code := code || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  return substr(code, 1, 4) || '-' || substr(code, 5, 4);
end;
$$;

grant execute on function private.invite_code_hash(text) to authenticated, service_role;
grant execute on function private.new_invite_code() to authenticated, service_role;

-- Any member can invite someone to their project. Returns the code once.
create function public.create_invite(p_project_id uuid, p_email text) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_code text;
begin
  if v_me is null or not private.is_project_member(p_project_id) then
    raise exception 'Only members of this project can invite people.' using errcode = '42501';
  end if;

  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'That email doesn''t look right.' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.project_members m
    join public.profiles p on p.id = m.profile_id
    where m.project_id = p_project_id and p.email = v_email and p.user_id is not null
  ) then
    raise exception 'This person is already in the project.' using errcode = '23505';
  end if;

  v_code := private.new_invite_code();

  insert into public.invites (project_id, email, code_hash, invited_by)
  values (p_project_id, v_email, private.invite_code_hash(v_code), v_me);

  return v_code;
end;
$$;

comment on function public.create_invite(uuid, text) is 'Any member invites someone to their project by email. Returns the invite code once.';

-- Anyone holding a valid code can see what it is for, so the app can show
-- "Christine invited you to Whiskr at Litterbox Labs" before asking for a password.
create function public.invite_preview(p_code text)
returns table (
  email text,
  name text,
  title text,
  has_account boolean,
  project_name text,
  workspace_name text,
  invited_by_name text,
  expires_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select
    i.email,
    p.name,
    p.title,
    coalesce(p.user_id is not null, false),
    pr.name,
    w.name,
    ib.name,
    i.expires_at
  from public.invites i
  join public.projects pr on pr.id = i.project_id
  join public.workspaces w on w.id = pr.workspace_id
  left join public.profiles p on p.email = i.email
  left join public.profiles ib on ib.id = i.invited_by
  where i.code_hash = private.invite_code_hash(p_code)
    and i.accepted_at is null
    and i.expires_at > now()
$$;

comment on function public.invite_preview(text) is 'What an invite code is for: workspace, project, who sent it and the email it was sent to.';

-- Only the accept-invite Edge Function (server-side key) can call this.
create function public.accept_invite(p_code text, p_user_id uuid, p_name text) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_invite public.invites;
  v_profile public.profiles;
  v_account_email text;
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

  select lower(email) into v_account_email from auth.users where id = p_user_id;
  if v_account_email is distinct from v_invite.email then
    raise exception 'This invite is for a different email.' using errcode = '42501';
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

comment on function public.accept_invite(text, uuid, text) is 'Links a new account to its profile and project. Server only: called by the accept-invite Edge Function.';
