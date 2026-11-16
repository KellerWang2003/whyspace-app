-- App build, part 2: artifacts, meetings and milestones.
-- Artifacts are links to the work wherever it lives (Figma, Drive, GitHub, an
-- AI chat), plus small uploads and pasted text kept in Whyspace. Meetings fill
-- the project calendar and Coming up; milestones fill Next on All projects.
-- Any member can add and change these. Whoever added an artifact or owns it can
-- remove it, and whoever scheduled a meeting can cancel it.

create type public.artifact_kind as enum ('prototype', 'design', 'repo', 'doc', 'ai_output', 'sheet', 'video');
comment on type public.artifact_kind is 'What kind of work an artifact is. design: a design file, like one in Figma. ai_output: something an AI tool wrote.';

create type public.meeting_response as enum ('invited', 'accepted', 'declined');

-- Artifacts --------------------------------------------------------------------------

create table public.artifacts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  thread_id uuid,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  kind public.artifact_kind not null default 'doc',
  source text not null default 'Link' check (char_length(btrim(source)) between 1 and 40),
  location text check (location is null or char_length(location) <= 120),
  url text check (url is null or url ~ '^https?://'),
  file_path text check (file_path is null or char_length(file_path) <= 300),
  body text check (body is null or char_length(body) <= 20000),
  summary text check (summary is null or char_length(summary) <= 200),
  version text check (version is null or char_length(version) <= 20),
  owner_id uuid default private.my_profile_id(),
  added_by uuid default private.my_profile_id() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, project_id),
  constraint artifacts_thread_fkey foreign key (thread_id, project_id)
    references public.threads (id, project_id) on delete set null (thread_id),
  constraint artifacts_owner_fkey foreign key (project_id, owner_id)
    references public.project_members (project_id, profile_id) on delete set null (owner_id),
  constraint artifacts_link_file_or_text check (url is not null or file_path is not null or body is not null)
);
comment on table public.artifacts is 'Work a thread produced, as a link to where it lives, a small upload, or pasted text. Decisions point at the artifacts that back them and the ones they reach.';
comment on column public.artifacts.source is 'Where it lives: Figma, Google Drive, GitHub, Runway, Claude, Notion, Link, or Whyspace for uploads and pasted text.';
comment on column public.artifacts.location is 'Where to find it there, like Whiskr / Brand or ai-studio/recall.';
comment on column public.artifacts.file_path is 'An upload in the artifact-files store: <project id>/<artifact id>/<file name>.';
comment on column public.artifacts.body is 'Pasted text, kept in Whyspace.';
comment on column public.artifacts.summary is 'One line on what it holds now, like 3 posters, still in red.';
create index artifacts_project_id_idx on public.artifacts (project_id, updated_at desc);
create index artifacts_thread_id_idx on public.artifacts (thread_id, project_id);
create index artifacts_owner_idx on public.artifacts (project_id, owner_id);
create index artifacts_added_by_idx on public.artifacts (added_by);

create trigger artifacts_touch before update on public.artifacts
  for each row execute function private.touch_updated_at();
create trigger artifacts_keep_project before update on public.artifacts
  for each row execute function private.keep_in_project();

create function private.artifact_project(p_artifact_id uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select project_id from public.artifacts where id = p_artifact_id
$$;

create function private.can_remove_artifact(p_artifact_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.artifacts a
    where a.id = p_artifact_id
      and (a.added_by = private.my_profile_id() or a.owner_id = private.my_profile_id())
  )
$$;

alter table public.artifacts enable row level security;

create policy "Members see artifacts" on public.artifacts
  for select to authenticated using (private.is_project_member(project_id));

create policy "Members add artifacts" on public.artifacts
  for insert to authenticated
  with check (private.is_project_member(project_id) and added_by = (select private.my_profile_id()));

create policy "Members update artifacts" on public.artifacts
  for update to authenticated
  using (private.is_project_member(project_id))
  with check (private.is_project_member(project_id));

create policy "Owners and adders remove artifacts" on public.artifacts
  for delete to authenticated
  using (added_by = (select private.my_profile_id()) or owner_id = (select private.my_profile_id()));

-- Meetings --------------------------------------------------------------------------

create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  agenda text check (agenda is null or char_length(agenda) <= 1000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  repeats text check (repeats is null or char_length(repeats) <= 60),
  host_id uuid default private.my_profile_id(),
  created_by uuid default private.my_profile_id() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, project_id),
  constraint meetings_end_after_start check (ends_at > starts_at),
  constraint meetings_host_fkey foreign key (project_id, host_id)
    references public.project_members (project_id, profile_id) on delete set null (host_id)
);
comment on table public.meetings is 'Meetings in a project''s calendar. Whether one is live, coming up or over follows from its times. Syncing from Google or Outlook comes later.';
comment on column public.meetings.repeats is 'How it repeats, like Every Monday. Each time it happens is its own row.';
create index meetings_project_starts_idx on public.meetings (project_id, starts_at);
create index meetings_host_idx on public.meetings (project_id, host_id);
create index meetings_created_by_idx on public.meetings (created_by);

create trigger meetings_touch before update on public.meetings
  for each row execute function private.touch_updated_at();
create trigger meetings_keep_project before update on public.meetings
  for each row execute function private.keep_in_project();

alter table public.meetings enable row level security;

create policy "Members see meetings" on public.meetings
  for select to authenticated using (private.is_project_member(project_id));

create policy "Members schedule meetings" on public.meetings
  for insert to authenticated
  with check (private.is_project_member(project_id) and created_by = (select private.my_profile_id()));

create policy "Members change meetings" on public.meetings
  for update to authenticated
  using (private.is_project_member(project_id))
  with check (private.is_project_member(project_id));

create policy "Schedulers cancel meetings" on public.meetings
  for delete to authenticated using (created_by = (select private.my_profile_id()));

create table public.meeting_attendees (
  meeting_id uuid not null,
  project_id uuid not null,
  profile_id uuid not null,
  response public.meeting_response not null default 'invited',
  responded_at timestamptz,
  primary key (meeting_id, profile_id),
  constraint meeting_attendees_meeting_fkey foreign key (meeting_id, project_id)
    references public.meetings (id, project_id) on delete cascade,
  constraint meeting_attendees_member_fkey foreign key (project_id, profile_id)
    references public.project_members (project_id, profile_id) on delete cascade
);
comment on table public.meeting_attendees is 'Who is invited to a meeting and whether they accepted. Only members of the meeting''s project can be invited.';
create index meeting_attendees_meeting_idx on public.meeting_attendees (meeting_id, project_id);
create index meeting_attendees_member_idx on public.meeting_attendees (project_id, profile_id);

create function private.guard_attendee() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.meeting_id is distinct from old.meeting_id
          or new.project_id is distinct from old.project_id
          or new.profile_id is distinct from old.profile_id) then
    raise exception 'Only the answer to an invite can change here.' using errcode = '42501';
  end if;
  if new.response is distinct from old.response then
    new.responded_at := case when new.response = 'invited' then null else now() end;
  end if;
  return new;
end;
$$;

create trigger meeting_attendees_guard before update on public.meeting_attendees
  for each row execute function private.guard_attendee();

alter table public.meeting_attendees enable row level security;

create policy "Members see who is invited" on public.meeting_attendees
  for select to authenticated using (private.is_project_member(project_id));

create policy "Members invite members" on public.meeting_attendees
  for insert to authenticated with check (private.is_project_member(project_id));

create policy "Attendees answer their invites" on public.meeting_attendees
  for update to authenticated
  using (profile_id = (select private.my_profile_id()))
  with check (profile_id = (select private.my_profile_id()));

create policy "Members take people off a meeting" on public.meeting_attendees
  for delete to authenticated using (private.is_project_member(project_id));

-- Milestones ------------------------------------------------------------------------

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  due_on date not null,
  done_at timestamptz,
  created_by uuid default private.my_profile_id() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on table public.milestones is 'A project''s milestones, like Prototype due. All projects shows the next one not done yet.';
create index milestones_project_due_idx on public.milestones (project_id, due_on);
create index milestones_created_by_idx on public.milestones (created_by);

create trigger milestones_keep_project before update on public.milestones
  for each row execute function private.keep_in_project();

alter table public.milestones enable row level security;

create policy "Members see milestones" on public.milestones
  for select to authenticated using (private.is_project_member(project_id));

create policy "Members add milestones" on public.milestones
  for insert to authenticated with check (private.is_project_member(project_id));

create policy "Members change milestones" on public.milestones
  for update to authenticated
  using (private.is_project_member(project_id))
  with check (private.is_project_member(project_id));

create policy "Members remove milestones" on public.milestones
  for delete to authenticated using (private.is_project_member(project_id));

grant execute on all functions in schema private to authenticated, service_role;
