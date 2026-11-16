-- App build, part 1: projects, threads and people.
-- What the rail, All projects, a project's Home and Settings need beyond the
-- core: a project's icon, color, cover and archiving; a thread's color, icon,
-- what it's for and archiving; each member's pinned projects and last visit;
-- profile photos; each member's own settings; and threads someone chose to hide.
-- Everyone is still a member with the same rights: any member can change a
-- project's or a thread's look, and settings are yours alone.

create type public.mark_color as enum ('apricot', 'rose', 'sky', 'leaf', 'forest', 'gray');
comment on type public.mark_color is 'A project''s color, one of the brand pigments. The app maps each to a token.';

create type public.thread_color as enum ('orange', 'blue', 'yellow', 'green', 'purple', 'pink', 'teal', 'gray');
comment on type public.thread_color is 'A thread''s strand color, only ever shown on a small icon, dot or line. The app maps each to a token.';

create type public.duet_level as enum ('answer', 'draft', 'off');
comment on type public.duet_level is 'How your Duet treats a teammate''s question. answer: it answers from your confirmed decisions and anything else waits for you. draft: it writes a reply from your decisions and you send it. off: questions come straight to you.';

-- More helpers for the rules. Like the core ones, they run as their owner so a
-- rule can look things up without tripping over other tables' rules.

create function private.thread_project(p_thread_id uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select project_id from public.threads where id = p_thread_id
$$;

-- A member can't move a row to another project from the app. Used on every
-- table whose rows belong to a project.
create function private.keep_in_project() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and new.project_id is distinct from old.project_id then
    raise exception 'This stays in the project it belongs to.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Projects ------------------------------------------------------------------------

alter table public.projects
  add column icon text not null default 'star' check (icon ~ '^[a-z-]{1,30}$'),
  add column color public.mark_color not null default 'apricot',
  add column cover_path text check (cover_path is null or char_length(cover_path) <= 300),
  add column archived_at timestamptz,
  add column created_by uuid default private.my_profile_id() references public.profiles (id) on delete set null;

comment on column public.projects.icon is 'The project''s icon, by name, like cat or graduation. Anyone in the project can change it.';
comment on column public.projects.color is 'The pigment the icon and the default cover are drawn in.';
comment on column public.projects.cover_path is 'A picture the team uploaded for the cover on All projects, in the project-covers store. Empty: the painted default in the project''s color.';
comment on column public.projects.archived_at is 'When someone archived the project. Archived projects keep everything and leave the rail.';
create index projects_created_by_idx on public.projects (created_by);

create function private.guard_project() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and new.workspace_id is distinct from old.workspace_id then
    raise exception 'A project stays in its workspace.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger projects_guard before update on public.projects
  for each row execute function private.guard_project();

create policy "Members edit their projects" on public.projects
  for update to authenticated
  using (private.is_project_member(id))
  with check (private.is_project_member(id));

-- New project: anyone in the workspace can start one, and joins it as its first
-- member. A function does both at once, since nobody can see a project before
-- they're in it.
create function private.create_project(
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

  insert into public.project_members (project_id, profile_id) values (v_id, v_me);
  return v_id;
end;
$$;

create function public.create_project(
  p_workspace_id uuid,
  p_name text,
  p_brief text default null,
  p_icon text default null,
  p_color public.mark_color default null
) returns uuid
language sql volatile security invoker set search_path = ''
as $$
  select private.create_project(p_workspace_id, p_name, p_brief, p_icon, p_color)
$$;

comment on function public.create_project(uuid, text, text, text, public.mark_color) is 'Starts a project in your workspace with you as its first member. Returns the new project''s id.';
revoke all on function public.create_project(uuid, text, text, text, public.mark_color) from public, anon;
grant execute on function public.create_project(uuid, text, text, text, public.mark_color) to authenticated, service_role;

-- Workspaces -------------------------------------------------------------------------

create policy "Members rename their workspace" on public.workspaces
  for update to authenticated
  using (private.is_workspace_member(id))
  with check (private.is_workspace_member(id));

-- Threads ------------------------------------------------------------------------------

alter table public.threads
  add column color public.thread_color not null default 'gray',
  add column icon text not null default 'hash' check (icon ~ '^[a-z-]{1,30}$'),
  add column intent text check (intent is null or char_length(intent) <= 280),
  add column archived_at timestamptz,
  add column created_by uuid default private.my_profile_id() references public.profiles (id) on delete set null;

comment on column public.threads.icon is 'The icon the team picked, by name, drawn in the thread''s color. A new thread starts on a hash.';
comment on column public.threads.intent is 'What the thread is for, in the team''s own words. AI tools read it before they build.';
comment on column public.threads.archived_at is 'When someone archived the thread. Its page and its work stay, read only.';
create index threads_created_by_idx on public.threads (created_by);

create trigger threads_keep_project before update on public.threads
  for each row execute function private.keep_in_project();

create policy "Members edit threads" on public.threads
  for update to authenticated
  using (private.is_project_member(project_id))
  with check (private.is_project_member(project_id));

-- Members: pins and last visit -------------------------------------------------------

alter table public.project_members
  add column pinned boolean not null default true,
  add column last_seen_at timestamptz;

comment on column public.project_members.pinned is 'Whether the project sits in this member''s rail. A new project starts pinned.';
comment on column public.project_members.last_seen_at is 'When this member last opened the project, for While you were away.';

create function private.guard_membership() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.project_id is distinct from old.project_id
          or new.profile_id is distinct from old.profile_id
          or new.joined_at is distinct from old.joined_at) then
    raise exception 'Only your pin and last visit can change here.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger project_members_guard before update on public.project_members
  for each row execute function private.guard_membership();

create policy "Members update their own pin and last visit" on public.project_members
  for update to authenticated
  using (profile_id = (select private.my_profile_id()))
  with check (profile_id = (select private.my_profile_id()));

-- Profile photos -----------------------------------------------------------------------

alter table public.profiles
  add column avatar_path text check (avatar_path is null or char_length(avatar_path) <= 300);

comment on column public.profiles.avatar_path is 'Their photo in the avatars store. Empty: their initials.';

-- Your settings ------------------------------------------------------------------------

create table public.member_settings (
  profile_id uuid primary key default private.my_profile_id() references public.profiles (id) on delete cascade,
  duet_level public.duet_level not null default 'answer',
  duet_answers_in_slack boolean not null default false,
  email_decisions_to_confirm boolean not null default true,
  email_updates_to_make boolean not null default true,
  email_clashes boolean not null default true,
  email_meeting_invites boolean not null default true,
  email_mentions boolean not null default false,
  updated_at timestamptz not null default now()
);
comment on table public.member_settings is 'Each member''s own settings: how their Duet answers teammates, and what Whyspace emails them about. Only they see them.';
comment on column public.member_settings.duet_answers_in_slack is 'Their Duet also answers in Slack while they''re away. Comes with the Slack connection later.';

create trigger member_settings_touch before update on public.member_settings
  for each row execute function private.touch_updated_at();

alter table public.member_settings enable row level security;

create policy "See your own settings" on public.member_settings
  for select to authenticated using (profile_id = (select private.my_profile_id()));

create policy "Save your own settings" on public.member_settings
  for insert to authenticated with check (profile_id = (select private.my_profile_id()));

create policy "Change your own settings" on public.member_settings
  for update to authenticated
  using (profile_id = (select private.my_profile_id()))
  with check (profile_id = (select private.my_profile_id()));

-- Threads you hide ----------------------------------------------------------------------

create table public.hidden_threads (
  profile_id uuid not null default private.my_profile_id() references public.profiles (id) on delete cascade,
  thread_id uuid not null references public.threads (id) on delete cascade,
  hidden_at timestamptz not null default now(),
  primary key (profile_id, thread_id)
);
comment on table public.hidden_threads is 'Threads a member chose not to see in their sidebar and on Home. Theirs only; everyone else still sees them.';
create index hidden_threads_thread_id_idx on public.hidden_threads (thread_id);

alter table public.hidden_threads enable row level security;

create policy "See the threads you hid" on public.hidden_threads
  for select to authenticated using (profile_id = (select private.my_profile_id()));

create policy "Hide threads in your projects" on public.hidden_threads
  for insert to authenticated
  with check (
    profile_id = (select private.my_profile_id())
    and private.is_project_member(private.thread_project(thread_id))
  );

create policy "Show threads again" on public.hidden_threads
  for delete to authenticated using (profile_id = (select private.my_profile_id()));

grant execute on all functions in schema private to authenticated, service_role;
