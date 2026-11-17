-- Workspaces of your own (Keller, Nov 16).
-- Whyspace is invite only for now. Litterbox Labs stays the pilot.
-- * A workspace works like a Figma team. It has one owner, members, and people
--   with limited access. Members are in every project. Someone invited to one
--   project has limited access: they see only the projects they were added to
--   and the people in them, and they can't invite people or start projects.
-- * The only way in is an emailed invite, which any member sends: to the whole
--   workspace, which makes a member, or to one project, which gives limited
--   access. It lets the person straight in. There is no link to join with.
-- * Any member adds someone with limited access to another project, or takes
--   them out of one. Only the owner switches someone between member and limited
--   access, removes people from the workspace, renames it, deletes it and hands
--   it to someone else.
-- * Creating a workspace is built and closed: only the server may call
--   create_workspace until a later migration opens it to everyone signed in.
--   Creating an account without an invite is closed in Supabase Auth.
-- * People leave on their own. The owner hands the workspace over first.
-- * The rules on what's inside a project don't change: you see a project when
--   you're in it. Members are simply in all of them, which triggers keep true.
-- * Chats and Duet chats belong to one workspace, so a new workspace starts
--   empty and leaving or deleting one takes its chats with it.

-- Workspace members ------------------------------------------------------------------

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  limited boolean not null default false,
  primary key (workspace_id, profile_id)
);
comment on table public.workspace_members is 'Who is in which workspace: its members, who are in every project, and the people with limited access, who are in the projects they were added to.';
comment on column public.workspace_members.left_at is 'When they left. Empty: they''re in. The row stays so their name still shows on what they decided.';
comment on column public.workspace_members.limited is 'Limited access: they were invited to a project, not the whole workspace, so they see only the projects they were added to and the people in them. False: a member, in every project.';
create index workspace_members_profile_id_idx on public.workspace_members (profile_id);

-- Puts someone in a workspace, or back in it: as a member, or with limited access.
-- Someone who is already a member stays one, and someone with limited access who
-- joins as a member becomes one.
create function private.add_to_workspace(p_workspace_id uuid, p_profile_id uuid, p_limited boolean)
returns void
language sql volatile security definer set search_path = ''
as $$
  insert into public.workspace_members as m (workspace_id, profile_id, limited)
  values (p_workspace_id, p_profile_id, p_limited)
  on conflict (workspace_id, profile_id) do update
    set limited = case when m.left_at is null then false else excluded.limited end,
        joined_at = case when m.left_at is null then m.joined_at else now() end,
        left_at = null
    where m.left_at is not null or (m.limited and not excluded.limited)
$$;

-- Members are in every project of their workspace. Three triggers keep that true,
-- so the rules on what's inside a project stay as they were: you see a project
-- when you're in it. A project someone lands in this way starts unpinned: it's in
-- All projects, and their rail stays theirs.

-- Someone who becomes a member joins every project.
create function private.join_every_project() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.left_at is null and not new.limited then
    insert into public.project_members (project_id, profile_id, pinned)
    select p.id, new.profile_id, false
    from public.projects p
    where p.workspace_id = new.workspace_id
    on conflict do nothing;
  end if;
  return new;
end;
$$;

create trigger workspace_members_join_projects
  after insert or update of limited, left_at on public.workspace_members
  for each row execute function private.join_every_project();

-- A new project gets every member.
create function private.add_members_to_project() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.project_members (project_id, profile_id, pinned)
  select new.id, m.profile_id, false
  from public.workspace_members m
  where m.workspace_id = new.workspace_id and m.left_at is null and not m.limited
  on conflict do nothing;
  return new;
end;
$$;

create trigger projects_add_members after insert on public.projects
  for each row execute function private.add_members_to_project();

-- Someone put straight into a project, who isn't in its workspace yet, joins the
-- workspace with limited access: the project is all they were given.
create function private.join_workspace_with_project() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.add_to_workspace(p.workspace_id, new.profile_id, true)
  from public.projects p where p.id = new.project_id;
  return new;
end;
$$;

create trigger project_members_join_workspace after insert on public.project_members
  for each row execute function private.join_workspace_with_project();

-- Who was in a project before. Leaving one takes your row out of project_members,
-- and with it everything you could see there. This keeps only the fact that you
-- were in it, so your name still shows there on what you decided, for people who
-- see nothing else of the workspace. Nobody reads it through the API.
create table private.past_project_members (
  project_id uuid not null references public.projects (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  primary key (project_id, profile_id)
);
revoke all on private.past_project_members from public, anon, authenticated;

create function private.remember_project_member() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Not when the project or the person is going too.
  insert into private.past_project_members (project_id, profile_id)
  select old.project_id, old.profile_id
  where exists (select 1 from public.projects p where p.id = old.project_id)
    and exists (select 1 from public.profiles p where p.id = old.profile_id)
  on conflict do nothing;
  return old;
end;
$$;

create trigger project_members_remember after delete on public.project_members
  for each row execute function private.remember_project_member();

-- Everyone already in one of a workspace's projects is in the workspace. Until now
-- people saw only the projects they were in, and that stays so: they have limited
-- access, unless they're already in every project. The owner, below, becomes a
-- member, and the owner can make anyone else one.
insert into public.workspace_members (workspace_id, profile_id, joined_at, limited)
select p.workspace_id, m.profile_id, min(m.joined_at),
  count(*) < (select count(*) from public.projects x where x.workspace_id = p.workspace_id)
from public.project_members m
join public.projects p on p.id = m.project_id
group by p.workspace_id, m.profile_id
on conflict do nothing;

alter table public.workspaces
  add column owner_id uuid references public.profiles (id) on delete restrict;

comment on column public.workspaces.owner_id is 'The one owner, who is always a member. They rename and delete the workspace, remove people from it, decide who is a member and who has limited access, and can hand it to someone else.';
create index workspaces_owner_id_idx on public.workspaces (owner_id);

-- The owner is always a member, so always in every project.
create function private.owner_is_member() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.owner_id is not null then
    perform private.add_to_workspace(new.id, new.owner_id, false);
  end if;
  return new;
end;
$$;

create trigger workspaces_owner_is_member after insert or update of owner_id on public.workspaces
  for each row execute function private.owner_is_member();

-- A workspace that's already here goes to whoever joined first with an account.
update public.workspaces w
set owner_id = (
  select m.profile_id
  from public.workspace_members m
  join public.profiles p on p.id = m.profile_id
  where m.workspace_id = w.id
  order by (p.user_id is not null) desc, m.joined_at, p.created_at
  limit 1
)
where owner_id is null;

-- Helpers for the rules -----------------------------------------------------------

create or replace function private.is_workspace_member(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id
      and m.profile_id = private.my_profile_id()
      and m.left_at is null
  )
$$;

-- A member of the workspace, not someone with limited access.
create function private.is_full_member(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id
      and m.profile_id = private.my_profile_id()
      and m.left_at is null
      and not m.limited
  )
$$;

create function private.is_workspace_owner(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.workspaces w
    where w.id = p_workspace_id and w.owner_id = private.my_profile_id()
  )
$$;

-- Whether someone else is in a workspace right now.
create function private.in_workspace(p_workspace_id uuid, p_profile_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id and m.profile_id = p_profile_id and m.left_at is null
  )
$$;

-- Someone who is, or was, in a workspace with you. A member sees everyone who was
-- ever in it, so the names on old decisions stay. With limited access you see its
-- members, past and present, since they're in every project, yours too. You see
-- other people with limited access only through a project of yours that they're
-- in (shares_project_with) or were in (was_in_my_project).
create function private.shares_workspace_with(p_profile_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members mine
    join public.workspace_members theirs on theirs.workspace_id = mine.workspace_id
    where mine.profile_id = private.my_profile_id()
      and mine.left_at is null
      and theirs.profile_id = p_profile_id
      and (not mine.limited or not theirs.limited)
  )
$$;

-- Whether someone is in one of your projects in a workspace.
create function private.shares_project_in(p_workspace_id uuid, p_profile_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.project_members mine
    join public.project_members theirs on theirs.project_id = mine.project_id
    join public.projects p on p.id = mine.project_id
    where mine.profile_id = private.my_profile_id()
      and theirs.profile_id = p_profile_id
      and p.workspace_id = p_workspace_id
  )
$$;

-- Whether someone was in one of your projects before: in any workspace, or in the
-- one given.
create function private.was_in_my_project(p_profile_id uuid, p_workspace_id uuid default null)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.project_members mine
    join private.past_project_members theirs on theirs.project_id = mine.project_id
    join public.projects p on p.id = mine.project_id
    where mine.profile_id = private.my_profile_id()
      and theirs.profile_id = p_profile_id
      and (p_workspace_id is null or p.workspace_id = p_workspace_id)
  )
$$;

create function private.project_workspace(p_project_id uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select workspace_id from public.projects where id = p_project_id
$$;

-- The email you sign in with, once you've confirmed it. An AI tool's token
-- (one with a client_id) is never you signing in, so it gets nothing here.
create function private.my_email() returns text
language sql stable security definer set search_path = ''
as $$
  select lower(btrim(email)) from auth.users
  where id = (select auth.uid())
    and email_confirmed_at is not null
    and (select auth.jwt()) ->> 'client_id' is null
$$;

-- Your profile, made the first time you need one: when you create a workspace
-- right after creating your account, or use an invite sent to your email. A profile already
-- waiting under your email (someone added you before you had an account) becomes yours.
create function private.ensure_my_profile(p_name text) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid := private.my_profile_id();
  v_user auth.users;
  v_email text;
  v_name text;
begin
  if (select auth.jwt()) ->> 'client_id' is not null then
    raise exception 'Open Whyspace to do this.' using errcode = '42501';
  end if;
  if v_id is not null then
    return v_id;
  end if;
  select * into v_user from auth.users where id = (select auth.uid());
  if not found then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if v_user.email_confirmed_at is null or v_user.email is null then
    raise exception 'Confirm your email first.' using errcode = '42501';
  end if;
  v_email := lower(btrim(v_user.email));
  v_name := coalesce(
    nullif(btrim(coalesce(p_name, '')), ''),
    nullif(btrim(coalesce(v_user.raw_user_meta_data ->> 'name', '')), ''),
    split_part(v_email, '@', 1)
  );

  select id into v_id from public.profiles where email = v_email and user_id is null for update;
  if found then
    update public.profiles set user_id = v_user.id where id = v_id;
    return v_id;
  end if;

  begin
    insert into public.profiles (user_id, name, email)
    values (v_user.id, left(v_name, 80), v_email)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Someone else in Whyspace already uses this email.' using errcode = '23505';
  end;
  return v_id;
end;
$$;

-- Only the functions below change who owns a workspace.
create function private.guard_workspace() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.owner_id is distinct from old.owner_id
          or new.id is distinct from old.id
          or new.created_at is distinct from old.created_at) then
    raise exception 'Only the workspace''s name can change here.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger workspaces_guard before update on public.workspaces
  for each row execute function private.guard_workspace();

-- A changed email reaches the profile once Supabase confirms it.
create function private.sync_profile_email() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.email is distinct from old.email and new.email is not null then
    begin
      update public.profiles set email = lower(btrim(new.email)) where user_id = new.id;
    exception when unique_violation then
      -- Someone was already added under that address; the profile keeps its old email.
      null;
    end;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_email_changed after update of email on auth.users
  for each row execute function private.sync_profile_email();

-- An account whose email was changed before this catches up once.
update public.profiles p set email = lower(btrim(u.email))
from auth.users u
where u.id = p.user_id
  and u.email is not null
  and lower(btrim(u.email)) <> p.email
  and not exists (select 1 from public.profiles x where x.email = lower(btrim(u.email)));

-- The rules --------------------------------------------------------------------------

alter table public.workspace_members enable row level security;

-- A member sees everyone who is or was in the workspace. With limited access you
-- see yourself, the members, and the people who are or were in your projects.
create policy "See who is in your workspace" on public.workspace_members
  for select to authenticated
  using (
    private.is_workspace_member(workspace_id)
    and (
      not limited
      or profile_id = (select private.my_profile_id())
      or private.is_full_member(workspace_id)
      or private.shares_project_in(workspace_id, profile_id)
      or private.was_in_my_project(profile_id, workspace_id)
    )
  );

drop policy "Members rename their workspace" on public.workspaces;

create policy "The owner renames the workspace" on public.workspaces
  for update to authenticated
  using (private.is_workspace_owner(id))
  with check (private.is_workspace_owner(id));

create policy "The owner deletes the workspace" on public.workspaces
  for delete to authenticated using (private.is_workspace_owner(id));

-- People: a member sees everyone in the workspace. With limited access you see the
-- members and the people who are or were in your projects.
drop policy "See yourself and the people you work with" on public.profiles;

create policy "See yourself and the people you work with" on public.profiles
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.shares_project_with(id)
    or private.shares_workspace_with(id)
    or private.was_in_my_project(id)
  );

drop policy "See photos of people you work with" on storage.objects;

create policy "See photos of people you work with" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars'
    and (
      private.try_uuid((storage.foldername(name))[1]) = (select private.my_profile_id())
      or private.shares_project_with(private.try_uuid((storage.foldername(name))[1]))
      or private.shares_workspace_with(private.try_uuid((storage.foldername(name))[1]))
      or private.was_in_my_project(private.try_uuid((storage.foldername(name))[1]))
    )
  );

-- Invites ----------------------------------------------------------------------------
-- An invite is to a workspace now: to all of it, which makes a member, or to one
-- of its projects, which gives limited access.

alter table public.projects add constraint projects_id_workspace_key unique (id, workspace_id);

alter table public.invites
  add column workspace_id uuid references public.workspaces (id) on delete cascade;

update public.invites i set workspace_id = p.workspace_id
from public.projects p where p.id = i.project_id;

alter table public.invites
  alter column workspace_id set not null,
  alter column project_id drop not null,
  add constraint invites_project_in_workspace foreign key (project_id, workspace_id)
    references public.projects (id, workspace_id) on delete cascade;

comment on table public.invites is 'Someone invited by email to a workspace: to all of it, as a member, or to one of its projects (project_id), with limited access. The email holds a code; only its hash is stored. Accepting lets them straight in.';
create index invites_workspace_id_idx on public.invites (workspace_id);

-- Members list who's invited, but nobody reads a code's hash through the API:
-- a short code could be worked out from it.
revoke select on public.invites from anon, authenticated;
grant select (id, workspace_id, project_id, email, invited_by, accepted_by, accepted_at, expires_at, created_at)
  on public.invites to authenticated;

-- An invite made the old way, for a project, knows its workspace.
create function private.invite_workspace() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.workspace_id is null and new.project_id is not null then
    new.workspace_id := private.project_workspace(new.project_id);
  end if;
  return new;
end;
$$;

create trigger invites_workspace before insert on public.invites
  for each row execute function private.invite_workspace();

-- An invite's code is the proof that whoever holds it reads that inbox: the join
-- function makes them an account for the address. So a code only ever travels in
-- the email. Members no longer get one back (create_invite is gone), can't write
-- invite rows themselves, and an invite made the old way stops working.
drop function public.create_invite(uuid, text);
update public.invites set expires_at = now() where accepted_at is null and expires_at > now();

drop policy "Members see invites" on public.invites;
drop policy "Members create invites" on public.invites;
-- A cancelled invite stays as a row that no longer works, so the daily limit
-- on invites still counts it.
drop policy "Inviters cancel their invites" on public.invites;

create policy "Members see invites" on public.invites
  for select to authenticated using (private.is_full_member(workspace_id));

-- Any member invites someone by email: to the whole workspace, as a member, or to
-- one project, with limited access. Someone with limited access who is invited to
-- another project goes straight into it instead (added), with no email. Otherwise
-- it returns the new invite, which has no code yet: the workspace Edge Function
-- asks for one (issue_invite_code) and emails it.
create function private.create_workspace_invite(p_workspace_id uuid, p_email text, p_project_id uuid)
returns table (invite_id uuid, added boolean)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_person uuid;
  v_limited boolean;
  v_id uuid;
begin
  if v_me is null or not private.is_full_member(p_workspace_id) then
    raise exception 'Only members of this workspace can invite people to it.' using errcode = '42501';
  end if;
  if p_project_id is not null
     and private.project_workspace(p_project_id) is distinct from p_workspace_id then
    raise exception 'That project isn''t in this workspace.' using errcode = '42501';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 254 then
    raise exception '% doesn''t look like an email.', coalesce(nullif(left(v_email, 60), ''), 'That')
      using errcode = '22023';
  end if;

  -- Someone with an account who's already here needs no email.
  select p.id, m.limited into v_person, v_limited
  from public.profiles p
  join public.workspace_members m on m.profile_id = p.id
  where p.email = v_email and p.user_id is not null
    and m.workspace_id = p_workspace_id and m.left_at is null;
  if found then
    if not v_limited then
      raise exception '% is already in this workspace.', v_email using errcode = '23505';
    end if;
    if p_project_id is null then
      raise exception '% has limited access here. The owner can make them a member in Settings.', v_email
        using errcode = '23505';
    end if;
    if exists (
      select 1 from public.project_members m where m.project_id = p_project_id and m.profile_id = v_person
    ) then
      raise exception '% is already in this project.', v_email using errcode = '23505';
    end if;
    insert into public.project_members (project_id, profile_id) values (p_project_id, v_person);
    return query select null::uuid, true;
    return;
  end if;

  -- An invite to the whole workspace that's still waiting covers every project.
  if p_project_id is not null and exists (
    select 1 from public.invites i
    where i.workspace_id = p_workspace_id and i.email = v_email and i.project_id is null
      and i.accepted_at is null and i.expires_at > now()
  ) then
    raise exception '% is already invited to the whole workspace.', v_email using errcode = '23505';
  end if;

  -- Each invite is an email to someone, so there's a limit on how many go out.
  if (
    select count(*) from public.invites i
    where i.invited_by = v_me and i.created_at > now() - interval '1 day'
  ) >= 40 then
    raise exception 'That''s a lot of invites for one day. Send more tomorrow.' using errcode = '54000';
  end if;
  if (
    select count(*) from public.invites i
    where i.workspace_id = p_workspace_id and i.email = v_email and i.created_at > now() - interval '1 day'
  ) >= 3 then
    raise exception '% was invited a few times today. Try again tomorrow.', v_email using errcode = '54000';
  end if;

  -- An earlier invite to the same place stops working. One to the whole workspace
  -- takes the place of every earlier invite, and invites to other projects wait
  -- together: using one of them uses them all (use_invite).
  update public.invites i set expires_at = now()
  where i.workspace_id = p_workspace_id and i.email = v_email
    and i.accepted_at is null and i.expires_at > now()
    and (p_project_id is null or i.project_id = p_project_id);

  -- The hash of a code nobody knows, until the server issues the real one.
  insert into public.invites (workspace_id, project_id, email, code_hash, invited_by)
  values (
    p_workspace_id, p_project_id, v_email,
    encode(sha256(extensions.gen_random_bytes(32)), 'hex'),
    v_me
  )
  returning id into v_id;
  return query select v_id, false;
end;
$$;

create function public.create_workspace_invite(
  p_workspace_id uuid, p_email text, p_project_id uuid default null
) returns table (invite_id uuid, added boolean)
language sql volatile security invoker set search_path = ''
as $$
  select * from private.create_workspace_invite(p_workspace_id, p_email, p_project_id)
$$;

comment on function public.create_workspace_invite(uuid, text, uuid) is 'Any member invites someone by email: to the whole workspace, as a member, or to one project, with limited access. Someone who already has limited access is added to the project instead (added). The invite has no code until the server issues one for the email.';

-- Gives an invite its code, for the email. Server only: the workspace Edge Function.
create function public.issue_invite_code(p_invite_id uuid) returns text
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_code text := private.new_invite_code() || '-' || private.new_invite_code();
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Only the server can issue invite codes.' using errcode = '42501';
  end if;
  update public.invites set code_hash = private.invite_code_hash(v_code)
  where id = p_invite_id and accepted_at is null and expires_at > now();
  if not found then
    raise exception 'This invite isn''t waiting anymore.' using errcode = 'P0002';
  end if;
  return v_code;
end;
$$;

comment on function public.issue_invite_code(uuid) is 'Gives a waiting invite its code (like K7QF-2MXP-9RTV-HB3D), which goes out in the invite email and nowhere else. Server only.';

-- Whoever sent an invite, or the owner, cancels it: its code stops working.
create function private.cancel_invite(p_invite_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_invite public.invites;
begin
  select * into v_invite from public.invites i where i.id = p_invite_id for update;
  if not found
     or not (v_invite.invited_by = private.my_profile_id() or private.is_workspace_owner(v_invite.workspace_id)) then
    raise exception 'Only the owner or whoever sent this invite can cancel it.' using errcode = '42501';
  end if;
  update public.invites i set expires_at = now()
  where i.id = p_invite_id and i.accepted_at is null and i.expires_at > now();
end;
$$;

create function public.cancel_invite(p_invite_id uuid) returns void
language sql volatile security invoker set search_path = ''
as $$
  select private.cancel_invite(p_invite_id)
$$;

comment on function public.cancel_invite(uuid) is 'Whoever sent an invite, or the workspace''s owner, cancels it. Its code stops working.';

-- Whether an email has an account, and whether it's confirmed. Server only.
create function private.account_of_email(p_email text)
returns table (user_id uuid, confirmed boolean)
language sql stable security definer set search_path = ''
as $$
  select u.id, u.email_confirmed_at is not null
  from auth.users u
  where lower(u.email) = lower(btrim(coalesce(p_email, '')))
    and coalesce(auth.jwt() ->> 'role', '') = 'service_role'
  limit 1
$$;

create function public.account_of_email(p_email text)
returns table (user_id uuid, confirmed boolean)
language sql stable security invoker set search_path = ''
as $$
  select * from private.account_of_email(p_email)
$$;

comment on function public.account_of_email(text) is 'The account behind an email, if there is one. Server only: called by the join Edge Function.';

-- What an invite code is for. Called by the join Edge Function.
drop function public.invite_preview(text);

create function public.invite_preview(p_code text)
returns table (
  email text,
  name text,
  title text,
  has_account boolean,
  project_name text,
  workspace_name text,
  invited_by_name text,
  expires_at timestamptz,
  workspace_id uuid,
  project_id uuid
)
language sql stable security invoker set search_path = ''
as $$
  select
    i.email,
    p.name,
    p.title,
    exists (select 1 from private.account_of_email(i.email) a where a.confirmed),
    pr.name,
    w.name,
    ib.name,
    i.expires_at,
    i.workspace_id,
    i.project_id
  from public.invites i
  join public.workspaces w on w.id = i.workspace_id
  left join public.projects pr on pr.id = i.project_id
  left join public.profiles p on p.email = i.email
  left join public.profiles ib on ib.id = i.invited_by
  where i.code_hash = private.invite_code_hash(p_code)
    and i.accepted_at is null
    and i.expires_at > now()
$$;

comment on function public.invite_preview(text) is 'What an invite code is for: the workspace, the project if any, who sent it and the email it was sent to. Server only.';

-- Lets a profile in with an invite: into the whole workspace as a member, or into
-- the invite's project with limited access. Every invite still waiting for that
-- address in the workspace is used with it, since they all went to the same inbox:
-- someone invited to two projects lands in both.
create function private.use_invite(p_invite public.invites, p_profile_id uuid) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_whole boolean;
begin
  select coalesce(bool_or(i.project_id is null), false) into v_whole
  from public.invites i
  where i.workspace_id = p_invite.workspace_id and i.email = p_invite.email
    and i.accepted_at is null and i.expires_at > now();

  perform private.add_to_workspace(p_invite.workspace_id, p_profile_id, not v_whole);

  -- A project you were invited to starts pinned.
  insert into public.project_members (project_id, profile_id)
  select i.project_id, p_profile_id
  from public.invites i
  where i.workspace_id = p_invite.workspace_id and i.email = p_invite.email
    and i.accepted_at is null and i.expires_at > now() and i.project_id is not null
  on conflict (project_id, profile_id) do update set pinned = true;

  update public.invites i
  set accepted_at = now(), accepted_by = p_profile_id
  where i.workspace_id = p_invite.workspace_id and i.email = p_invite.email
    and i.accepted_at is null and i.expires_at > now();
  return p_invite.workspace_id;
end;
$$;

-- Server only: the join Edge Function made or checked the account first.
-- Returns the workspace the invite was for.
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
    raise exception 'This invite doesn''t work anymore. It may be used or expired.' using errcode = 'P0002';
  end if;
  -- The join function looks the account up by the invite's email. Checked again here.
  if not exists (
    select 1 from private.account_of_email(v_invite.email) a where a.user_id = p_user_id
  ) then
    raise exception 'This invite is for a different email.' using errcode = '42501';
  end if;

  select * into v_profile from public.profiles where user_id = p_user_id for update;

  if not found then
    select * into v_profile from public.profiles where email = v_invite.email for update;

    if not found then
      if v_name = '' then
        raise exception 'Add your name.' using errcode = '22023';
      end if;
      insert into public.profiles (user_id, name, email)
      values (p_user_id, left(v_name, 80), v_invite.email)
      returning * into v_profile;
    elsif v_profile.user_id is null then
      update public.profiles
      set user_id = p_user_id, name = coalesce(nullif(left(v_name, 80), ''), name)
      where id = v_profile.id
      returning * into v_profile;
    else
      raise exception 'This email belongs to another account.' using errcode = '42501';
    end if;
  end if;

  return private.use_invite(v_invite, v_profile.id);
end;
$$;

comment on function public.accept_invite(text, uuid, text) is 'Links an account to its profile and puts it in the invite''s workspace and project. Server only: called by the join Edge Function. Returns the workspace.';

-- Invites waiting for you: someone who already has an account joins from the app too.
create function private.my_invites()
returns table (id uuid, workspace_id uuid, workspace_name text, project_name text, invited_by_name text)
language sql stable security definer set search_path = ''
as $$
  select distinct on (i.workspace_id) i.id, i.workspace_id, w.name, pr.name, ib.name
  from public.invites i
  join public.workspaces w on w.id = i.workspace_id
  left join public.projects pr on pr.id = i.project_id
  left join public.profiles ib on ib.id = i.invited_by
  where i.email = private.my_email()
    and i.accepted_at is null
    and i.expires_at > now()
    and not private.is_workspace_member(i.workspace_id)
  order by i.workspace_id, i.created_at desc
$$;

create function public.my_invites()
returns table (id uuid, workspace_id uuid, workspace_name text, project_name text, invited_by_name text)
language sql stable security invoker set search_path = ''
as $$
  select * from private.my_invites()
$$;

comment on function public.my_invites() is 'Invites sent to your email that you haven''t used yet.';

-- Accept an invite while signed in: from the list above (by id) or from the
-- link in the email (by code). Only works for the invite's email. The link in an
-- invite you already used opens its workspace again while you're still in it:
-- the email is how people find their way back.
create function private.accept_my_invite(p_invite_id uuid, p_code text) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_invite public.invites;
  v_email text := private.my_email();
  v_me uuid;
  v_workspace uuid;
begin
  if v_email is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;

  select * into v_invite
  from public.invites
  where ((p_invite_id is not null and id = p_invite_id)
         or (p_code is not null and code_hash = private.invite_code_hash(p_code)))
    and accepted_at is null
    and expires_at > now()
  for update;

  if not found and p_code is not null then
    select i.workspace_id into v_workspace
    from public.invites i
    where i.code_hash = private.invite_code_hash(p_code)
      and i.accepted_by = private.my_profile_id()
      and private.is_workspace_member(i.workspace_id);
    if found then
      return v_workspace;
    end if;
  end if;

  -- Someone else's invite, picked by its id, looks the same as none at all.
  if v_invite.id is null or (p_code is null and v_invite.email <> v_email) then
    raise exception 'This invite doesn''t work anymore. It may be used or expired.' using errcode = 'P0002';
  end if;
  if v_invite.email <> v_email then
    raise exception 'This invite is for %. Sign in with that email to use it.', v_invite.email
      using errcode = '42501';
  end if;

  v_me := private.ensure_my_profile(null);
  return private.use_invite(v_invite, v_me);
end;
$$;

create function public.accept_my_invite(p_invite_id uuid default null, p_code text default null)
returns uuid
language sql volatile security invoker set search_path = ''
as $$
  select private.accept_my_invite(p_invite_id, p_code)
$$;

comment on function public.accept_my_invite(uuid, text) is 'Uses an invite sent to your email, by its id or the code in the email. Returns the workspace.';

-- Creating a workspace -------------------------------------------------------------
-- Built, and closed for now (Keller, Nov 16): Whyspace is invite only, so nobody
-- signed in may call this yet (see "Who can call what"). Opening it is one line
-- in a later migration:
--   grant execute on function public.create_workspace(text, text) to authenticated;

create function private.create_workspace(p_name text, p_your_name text) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_me uuid;
  v_id uuid;
begin
  if char_length(v_name) not between 1 and 80 then
    raise exception 'Give your workspace a name, up to 80 characters.' using errcode = '22023';
  end if;
  v_me := private.ensure_my_profile(p_your_name);
  if (select count(*) from public.workspaces w where w.owner_id = v_me) >= 20 then
    raise exception 'You own a lot of workspaces. Delete one before making another.' using errcode = '54000';
  end if;
  -- Its owner becomes a member with it (owner_is_member).
  insert into public.workspaces (name, owner_id) values (v_name, v_me) returning id into v_id;
  return v_id;
end;
$$;

create function public.create_workspace(p_name text, p_your_name text default null) returns uuid
language sql volatile security invoker set search_path = ''
as $$
  select private.create_workspace(p_name, p_your_name)
$$;

comment on function public.create_workspace(text, text) is 'Creates a workspace with you as its owner. Makes your profile first if you just created your account. Returns the workspace. Closed for now: nobody signed in may call it until a later migration grants it.';

-- Projects ----------------------------------------------------------------------------

-- Starting a project is for members. Every member is in it from the start
-- (add_members_to_project), and it starts pinned for whoever made it.
create or replace function private.create_project(
  p_workspace_id uuid, p_name text, p_brief text, p_icon text, p_color public.mark_color
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_id uuid;
begin
  if v_me is null or not private.is_workspace_member(p_workspace_id) then
    raise exception 'Only people in this workspace can add a project to it.' using errcode = '42501';
  end if;
  if not private.is_full_member(p_workspace_id) then
    raise exception 'With limited access you can''t start a project. Ask the owner to make you a member.'
      using errcode = '42501';
  end if;

  insert into public.projects (workspace_id, name, brief, icon, color, created_by)
  values (
    p_workspace_id,
    btrim(coalesce(p_name, '')),
    nullif(btrim(coalesce(p_brief, '')), ''),
    coalesce(p_icon, 'star'),
    coalesce(p_color, 'apricot'),
    v_me
  )
  returning id into v_id;

  insert into public.project_members (project_id, profile_id) values (v_id, v_me)
  on conflict (project_id, profile_id) do update set pinned = true;
  return v_id;
end;
$$;

comment on function public.create_project(uuid, text, text, text, public.mark_color) is 'A member starts a project in their workspace. Every member is in it. Returns the new project''s id.';

-- Taking someone out of a workspace: out of its projects, and their Duet chats there
-- go. Their row stays, marked as left, so their name still shows on what they decided.
create function private.take_out_of_workspace(p_workspace_id uuid, p_profile_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  delete from public.project_members m
  using public.projects p
  where p.id = m.project_id and p.workspace_id = p_workspace_id and m.profile_id = p_profile_id;

  delete from public.duet_chats d where d.workspace_id = p_workspace_id and d.profile_id = p_profile_id;

  update public.workspace_members m set left_at = now()
  where m.workspace_id = p_workspace_id and m.profile_id = p_profile_id;
end;
$$;

-- A member adds someone with limited access to one more project. Members are in
-- every project already.
create function private.add_project_member(p_project_id uuid, p_profile_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ws uuid := private.project_workspace(p_project_id);
begin
  if v_ws is null or not private.is_full_member(v_ws) then
    raise exception 'Only members of this workspace can add people to a project.' using errcode = '42501';
  end if;
  if not private.in_workspace(v_ws, p_profile_id) then
    raise exception 'Invite them to the workspace first.' using errcode = '42501';
  end if;
  insert into public.project_members (project_id, profile_id)
  values (p_project_id, p_profile_id)
  on conflict do nothing;
end;
$$;

create function public.add_project_member(p_project_id uuid, p_profile_id uuid) returns void
language sql volatile security invoker set search_path = ''
as $$
  select private.add_project_member(p_project_id, p_profile_id)
$$;

comment on function public.add_project_member(uuid, uuid) is 'A member adds someone with limited access to one more project of the workspace.';

-- A member takes someone with limited access out of a project, and someone with
-- limited access leaves one themselves. Their last project takes them out of the
-- workspace too, since a project is all they had there. Members stay in every
-- project: only the owner changes that, by limiting them. What they decided stays.
create function private.remove_project_member(p_project_id uuid, p_profile_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_ws uuid := private.project_workspace(p_project_id);
  v_limited boolean;
begin
  if v_me is null or v_ws is null or not private.is_project_member(p_project_id) then
    raise exception 'Only people in this project can do that.' using errcode = '42501';
  end if;
  if p_profile_id <> v_me and not private.is_full_member(v_ws) then
    raise exception 'Only members of this workspace can remove people from a project.' using errcode = '42501';
  end if;
  -- One at a time, so someone's last project is counted right.
  perform 1 from public.workspaces w where w.id = v_ws for update;

  select m.limited into v_limited
  from public.workspace_members m
  where m.workspace_id = v_ws and m.profile_id = p_profile_id and m.left_at is null;
  if not found or not exists (
    select 1 from public.project_members m
    where m.project_id = p_project_id and m.profile_id = p_profile_id
  ) then
    raise exception 'They''re not in this project anymore.' using errcode = 'P0002';
  end if;
  if not v_limited then
    if p_profile_id = v_me then
      raise exception 'Members are in every project. You can leave the workspace instead.'
        using errcode = '42501';
    end if;
    raise exception 'Members are in every project. The owner can limit their access in Settings.'
      using errcode = '42501';
  end if;

  delete from public.project_members m
  where m.project_id = p_project_id and m.profile_id = p_profile_id;

  if not exists (
    select 1 from public.project_members m
    join public.projects p on p.id = m.project_id
    where p.workspace_id = v_ws and m.profile_id = p_profile_id
  ) then
    perform private.take_out_of_workspace(v_ws, p_profile_id);
  end if;
end;
$$;

create function public.remove_project_member(p_project_id uuid, p_profile_id uuid) returns void
language sql volatile security invoker set search_path = ''
as $$
  select private.remove_project_member(p_project_id, p_profile_id)
$$;

comment on function public.remove_project_member(uuid, uuid) is 'A member takes someone with limited access out of a project, or someone with limited access leaves one. Their last project takes them out of the workspace.';

-- Leaving, removing someone, changing access and handing over ---------------------------

create function private.leave_workspace(p_workspace_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_owner uuid;
begin
  if v_me is null or not private.is_workspace_member(p_workspace_id) then
    raise exception 'You''re not in this workspace.' using errcode = '42501';
  end if;
  select w.owner_id into v_owner from public.workspaces w where w.id = p_workspace_id for update;
  if v_owner = v_me then
    raise exception 'You own this workspace. Hand it to someone else first, or delete it.'
      using errcode = '42501';
  end if;
  perform private.take_out_of_workspace(p_workspace_id, v_me);
end;
$$;

create function public.leave_workspace(p_workspace_id uuid) returns void
language sql volatile security invoker set search_path = ''
as $$
  select private.leave_workspace(p_workspace_id)
$$;

comment on function public.leave_workspace(uuid) is 'Leave a workspace and all its projects. What you decided stays. The owner hands it over first.';

create function private.remove_member(p_workspace_id uuid, p_profile_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_owner uuid;
begin
  select w.owner_id into v_owner from public.workspaces w where w.id = p_workspace_id for update;
  if v_me is null or v_owner is distinct from v_me then
    raise exception 'Only the owner can remove people.' using errcode = '42501';
  end if;
  if p_profile_id = v_me then
    raise exception 'You own this workspace. Hand it to someone else first, or delete it.'
      using errcode = '42501';
  end if;
  if not private.in_workspace(p_workspace_id, p_profile_id) then
    raise exception 'They''re not in this workspace anymore.' using errcode = 'P0002';
  end if;
  perform private.take_out_of_workspace(p_workspace_id, p_profile_id);
end;
$$;

create function public.remove_member(p_workspace_id uuid, p_profile_id uuid) returns void
language sql volatile security invoker set search_path = ''
as $$
  select private.remove_member(p_workspace_id, p_profile_id)
$$;

comment on function public.remove_member(uuid, uuid) is 'The owner removes someone from the workspace and all its projects. What they decided stays.';

-- The owner gives someone with limited access the whole workspace: they become a
-- member, in every project.
create function private.make_member(p_workspace_id uuid, p_profile_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not private.is_workspace_owner(p_workspace_id) then
    raise exception 'Only the owner can change someone''s access.' using errcode = '42501';
  end if;
  if not private.in_workspace(p_workspace_id, p_profile_id) then
    raise exception 'They''re not in this workspace anymore.' using errcode = 'P0002';
  end if;
  perform private.add_to_workspace(p_workspace_id, p_profile_id, false);
end;
$$;

create function public.make_member(p_workspace_id uuid, p_profile_id uuid) returns void
language sql volatile security invoker set search_path = ''
as $$
  select private.make_member(p_workspace_id, p_profile_id)
$$;

comment on function public.make_member(uuid, uuid) is 'The owner makes someone with limited access a member. They join every project.';

-- The owner limits a member to one project. They leave the others, and any member
-- can add them to more.
create function private.limit_member(p_workspace_id uuid, p_profile_id uuid, p_project_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_owner uuid;
  v_limited boolean;
begin
  select w.owner_id into v_owner from public.workspaces w where w.id = p_workspace_id for update;
  if v_me is null or v_owner is distinct from v_me then
    raise exception 'Only the owner can change someone''s access.' using errcode = '42501';
  end if;
  if p_profile_id = v_me then
    raise exception 'The owner is always a member.' using errcode = '42501';
  end if;
  select m.limited into v_limited
  from public.workspace_members m
  where m.workspace_id = p_workspace_id and m.profile_id = p_profile_id and m.left_at is null;
  if not found then
    raise exception 'They''re not in this workspace anymore.' using errcode = 'P0002';
  end if;
  if private.project_workspace(p_project_id) is distinct from p_workspace_id then
    raise exception 'Pick a project in this workspace.' using errcode = '22023';
  end if;
  -- Someone who already has limited access keeps the projects they have.
  if v_limited then
    return;
  end if;

  update public.workspace_members m set limited = true
  where m.workspace_id = p_workspace_id and m.profile_id = p_profile_id;
  insert into public.project_members (project_id, profile_id)
  values (p_project_id, p_profile_id)
  on conflict do nothing;
  delete from public.project_members m
  using public.projects p
  where p.id = m.project_id and p.workspace_id = p_workspace_id
    and m.profile_id = p_profile_id and m.project_id <> p_project_id;
end;
$$;

create function public.limit_member(p_workspace_id uuid, p_profile_id uuid, p_project_id uuid) returns void
language sql volatile security invoker set search_path = ''
as $$
  select private.limit_member(p_workspace_id, p_profile_id, p_project_id)
$$;

comment on function public.limit_member(uuid, uuid, uuid) is 'The owner limits a member to one project. They leave the workspace''s other projects.';

-- The new owner becomes a member if they had limited access (owner_is_member).
create function private.transfer_workspace(p_workspace_id uuid, p_profile_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not private.is_workspace_owner(p_workspace_id) then
    raise exception 'Only the owner can hand the workspace over.' using errcode = '42501';
  end if;
  if p_profile_id = private.my_profile_id() then
    raise exception 'You already own this workspace.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_profile_id and p.user_id is not null and private.in_workspace(p_workspace_id, p.id)
  ) then
    raise exception 'Pick someone in this workspace who has signed in.' using errcode = '22023';
  end if;
  update public.workspaces set owner_id = p_profile_id where id = p_workspace_id;
end;
$$;

create function public.transfer_workspace(p_workspace_id uuid, p_profile_id uuid) returns void
language sql volatile security invoker set search_path = ''
as $$
  select private.transfer_workspace(p_workspace_id, p_profile_id)
$$;

comment on function public.transfer_workspace(uuid, uuid) is 'The owner hands the workspace to someone else in it, who becomes its owner.';

-- The files of a workspace's projects, so they can be removed with it. Server only.
create function private.workspace_files(p_workspace_id uuid)
returns table (bucket_id text, name text)
language sql stable security definer set search_path = ''
as $$
  select o.bucket_id, o.name
  from storage.objects o
  join public.projects p on p.id = private.try_uuid(split_part(o.name, '/', 1))
  where p.workspace_id = p_workspace_id
    and o.bucket_id in ('decision-files', 'project-covers', 'artifact-files')
    and coalesce(auth.jwt() ->> 'role', '') = 'service_role'
$$;

create function public.workspace_files(p_workspace_id uuid)
returns table (bucket_id text, name text)
language sql stable security invoker set search_path = ''
as $$
  select * from private.workspace_files(p_workspace_id)
$$;

comment on function public.workspace_files(uuid) is 'Every stored file in a workspace''s projects. Server only: the workspace Edge Function removes them when the owner deletes the workspace.';

-- Chats belong to a workspace ----------------------------------------------------------

alter table public.chats
  add column workspace_id uuid references public.workspaces (id) on delete cascade;
alter table public.duet_chats
  add column workspace_id uuid references public.workspaces (id) on delete cascade;

-- A chat goes to the workspace most of its people are in; a Duet chat to its person's.
update public.chats c set workspace_id = (
  select m.workspace_id
  from public.chat_members cm
  join public.workspace_members m on m.profile_id = cm.profile_id
  where cm.chat_id = c.id
  group by m.workspace_id
  order by count(*) desc, min(m.joined_at)
  limit 1
);

update public.chats c set workspace_id = (
  select m.workspace_id from public.workspace_members m
  where m.profile_id = c.created_by
  order by m.joined_at
  limit 1
)
where c.workspace_id is null;

update public.duet_chats d set workspace_id = (
  select m.workspace_id from public.workspace_members m
  where m.profile_id = d.profile_id
  order by m.joined_at
  limit 1
);

alter table public.chats alter column workspace_id set not null;
alter table public.duet_chats alter column workspace_id set not null;

comment on column public.chats.workspace_id is 'The workspace this chat is in. Its people are all in that workspace.';
comment on column public.duet_chats.workspace_id is 'The workspace this Duet chat is about.';
create index chats_workspace_id_idx on public.chats (workspace_id);
create index duet_chats_workspace_id_idx on public.duet_chats (workspace_id);

-- A chat started without saying where goes to its person's workspace, when they have just one.
-- The trigger names the column that holds that person.
create function private.fill_workspace() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_person uuid;
  v_found uuid[];
begin
  if new.workspace_id is not null then
    return new;
  end if;
  v_person := coalesce((to_jsonb(new) ->> tg_argv[0])::uuid, private.my_profile_id());
  select array_agg(m.workspace_id) into v_found
  from public.workspace_members m
  where m.profile_id = v_person and m.left_at is null;
  if coalesce(cardinality(v_found), 0) <> 1 then
    raise exception 'Say which workspace this is in.' using errcode = '22023';
  end if;
  new.workspace_id := v_found[1];
  return new;
end;
$$;

create trigger chats_fill_workspace before insert on public.chats
  for each row execute function private.fill_workspace('created_by');
create trigger duet_chats_fill_workspace before insert on public.duet_chats
  for each row execute function private.fill_workspace('profile_id');

create function private.chat_workspace(p_chat_id uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select workspace_id from public.chats where id = p_chat_id
$$;

-- Being in a chat only counts while you're in its workspace.
create or replace function private.is_chat_member(p_chat_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.chat_members m
    join public.chats c on c.id = m.chat_id
    where m.chat_id = p_chat_id
      and m.profile_id = private.my_profile_id()
      and private.is_workspace_member(c.workspace_id)
  )
$$;

create or replace function private.can_see_chat_message(p_message_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.chat_messages m
    join public.chat_members cm on cm.chat_id = m.chat_id and cm.profile_id = private.my_profile_id()
    join public.chats c on c.id = m.chat_id
    where m.id = p_message_id
      and (not m.only_for_author or m.author_id = private.my_profile_id())
      and private.is_workspace_member(c.workspace_id)
  )
$$;

-- The people you can chat with in a workspace are the ones in your projects there.
-- For a member that's everyone in it.
alter policy "Members add people they work with to groups" on public.chat_members
  with check (
    private.is_chat_member(chat_id)
    and private.chat_kind_of(chat_id) = 'group'
    and private.shares_project_in(private.chat_workspace(chat_id), profile_id)
  );

alter policy "Members link threads from their projects" on public.chat_threads
  with check (
    private.is_chat_member(chat_id)
    and private.is_project_member(private.thread_project(thread_id))
    and private.project_workspace(private.thread_project(thread_id)) = private.chat_workspace(chat_id)
  );

alter policy "See your Duet chats" on public.duet_chats
  using (profile_id = (select private.my_profile_id()) and private.is_workspace_member(workspace_id));

alter policy "Start Duet chats" on public.duet_chats
  with check (profile_id = (select private.my_profile_id()) and private.is_workspace_member(workspace_id));

-- Start a chat in a workspace: one person and no name is your DM with them there
-- (made once); anything else is a new group. Without a workspace it's the one the
-- linked threads are in, or your only one.
drop function public.start_chat(uuid[], text, uuid[]);
drop function private.start_chat(uuid[], text, uuid[]);

create function private.start_chat(p_people uuid[], p_name text, p_thread_ids uuid[], p_workspace_id uuid)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_ws uuid := p_workspace_id;
  v_mine uuid[];
  v_others uuid[];
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_person uuid;
  v_thread uuid;
  v_id uuid;
begin
  if v_me is null then
    raise exception 'Sign in to start a chat.' using errcode = '42501';
  end if;

  if v_ws is null and coalesce(cardinality(p_thread_ids), 0) > 0 then
    v_ws := private.project_workspace(private.thread_project(p_thread_ids[1]));
  end if;
  if v_ws is null then
    select array_agg(m.workspace_id) into v_mine
    from public.workspace_members m where m.profile_id = v_me and m.left_at is null;
    if coalesce(cardinality(v_mine), 0) <> 1 then
      raise exception 'Say which workspace this chat is in.' using errcode = '22023';
    end if;
    v_ws := v_mine[1];
  end if;
  if not private.is_workspace_member(v_ws) then
    raise exception 'You''re not in this workspace.' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct x), '{}') into v_others
  from unnest(coalesce(p_people, '{}'::uuid[])) as x
  where x is not null and x <> v_me;

  if cardinality(v_others) = 0 then
    raise exception 'Pick at least one person.' using errcode = '22023';
  end if;

  foreach v_person in array v_others loop
    if not private.shares_project_in(v_ws, v_person) then
      raise exception 'You can only chat with people in your projects.' using errcode = '42501';
    end if;
  end loop;

  foreach v_thread in array coalesce(p_thread_ids, '{}'::uuid[]) loop
    if not private.is_project_member(private.thread_project(v_thread))
       or private.project_workspace(private.thread_project(v_thread)) is distinct from v_ws then
      raise exception 'You can only link threads from your projects.' using errcode = '42501';
    end if;
  end loop;

  if cardinality(v_others) = 1 and v_name is null then
    select c.id into v_id
    from public.chats c
    where c.kind = 'dm'
      and c.workspace_id = v_ws
      and exists (select 1 from public.chat_members m where m.chat_id = c.id and m.profile_id = v_me)
      and exists (select 1 from public.chat_members m where m.chat_id = c.id and m.profile_id = v_others[1])
    limit 1;

    if v_id is null then
      insert into public.chats (kind, created_by, workspace_id) values ('dm', v_me, v_ws) returning id into v_id;
      insert into public.chat_members (chat_id, profile_id) values (v_id, v_me), (v_id, v_others[1]);
    end if;
  else
    if v_name is null then
      select left(string_agg(split_part(p.name, ' ', 1), ', ' order by p.name), 80) into v_name
      from public.profiles p where p.id = any (v_others);
    end if;
    insert into public.chats (kind, name, created_by, workspace_id)
    values ('group', v_name, v_me, v_ws) returning id into v_id;
    insert into public.chat_members (chat_id, profile_id)
    select v_id, x from unnest(array_append(v_others, v_me)) as x;
  end if;

  insert into public.chat_threads (chat_id, thread_id)
  select v_id, t from unnest(coalesce(p_thread_ids, '{}'::uuid[])) as t
  on conflict do nothing;

  return v_id;
end;
$$;

create function public.start_chat(
  p_people uuid[],
  p_name text default null,
  p_thread_ids uuid[] default null,
  p_workspace_id uuid default null
) returns uuid
language sql volatile security invoker set search_path = ''
as $$
  select private.start_chat(p_people, p_name, p_thread_ids, p_workspace_id)
$$;

comment on function public.start_chat(uuid[], text, uuid[], uuid) is 'Opens your DM with one person in a workspace, or starts a group with several (or a named one), linked to the threads given. Returns the chat''s id.';

-- Who can call what --------------------------------------------------------------------

revoke all on function public.create_workspace_invite(uuid, text, uuid) from public, anon;
revoke all on function public.cancel_invite(uuid) from public, anon;
revoke all on function public.my_invites() from public, anon;
revoke all on function public.accept_my_invite(uuid, text) from public, anon;
revoke all on function public.add_project_member(uuid, uuid) from public, anon;
revoke all on function public.remove_project_member(uuid, uuid) from public, anon;
revoke all on function public.leave_workspace(uuid) from public, anon;
revoke all on function public.remove_member(uuid, uuid) from public, anon;
revoke all on function public.make_member(uuid, uuid) from public, anon;
revoke all on function public.limit_member(uuid, uuid, uuid) from public, anon;
revoke all on function public.transfer_workspace(uuid, uuid) from public, anon;
revoke all on function public.start_chat(uuid[], text, uuid[], uuid) from public, anon;

grant execute on function public.create_workspace_invite(uuid, text, uuid) to authenticated, service_role;
grant execute on function public.cancel_invite(uuid) to authenticated, service_role;
grant execute on function public.my_invites() to authenticated, service_role;
grant execute on function public.accept_my_invite(uuid, text) to authenticated, service_role;
grant execute on function public.add_project_member(uuid, uuid) to authenticated, service_role;
grant execute on function public.remove_project_member(uuid, uuid) to authenticated, service_role;
grant execute on function public.leave_workspace(uuid) to authenticated, service_role;
grant execute on function public.remove_member(uuid, uuid) to authenticated, service_role;
grant execute on function public.make_member(uuid, uuid) to authenticated, service_role;
grant execute on function public.limit_member(uuid, uuid, uuid) to authenticated, service_role;
grant execute on function public.transfer_workspace(uuid, uuid) to authenticated, service_role;
grant execute on function public.start_chat(uuid[], text, uuid[], uuid) to authenticated, service_role;

-- Only the Edge Functions, with the server-side key, call these.
revoke all on function public.accept_invite(text, uuid, text) from public, anon, authenticated;
revoke all on function public.invite_preview(text) from public, anon, authenticated;
revoke all on function public.issue_invite_code(uuid) from public, anon, authenticated;
revoke all on function public.account_of_email(text) from public, anon, authenticated;
revoke all on function public.workspace_files(uuid) from public, anon, authenticated;

grant execute on function public.accept_invite(text, uuid, text) to service_role;
grant execute on function public.invite_preview(text) to service_role;
grant execute on function public.issue_invite_code(uuid) to service_role;
grant execute on function public.account_of_email(text) to service_role;
grant execute on function public.workspace_files(uuid) to service_role;

-- Closed for now: creating a workspace. Nobody signed in may call it until it opens.
revoke all on function public.create_workspace(text, text) from public, anon, authenticated;
grant execute on function public.create_workspace(text, text) to service_role;

grant execute on all functions in schema private to authenticated, service_role;
