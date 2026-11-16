-- App build, part 3: knots.
-- A knot gets its thread, a description, a priority, more than one person,
-- comments, the ready prompt and the tool to run it in, and links to the
-- decisions, meetings and artifacts it came from. A knot Whyspace made because a
-- decision changed someone's work is marked as an update.
-- Any member can move a knot along, as before; only its creator deletes it.

create type public.knot_priority as enum ('urgent', 'high', 'medium', 'low', 'none');

create function private.knot_project(p_knot_id uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select project_id from public.knots where id = p_knot_id
$$;

alter table public.knots
  add column thread_id uuid,
  add column description text check (description is null or char_length(description) <= 1000),
  add column priority public.knot_priority not null default 'none',
  add column prompt text check (prompt is null or char_length(prompt) <= 4000),
  add column tool text check (tool is null or char_length(btrim(tool)) between 1 and 40),
  add column is_update boolean not null default false,
  add constraint knots_id_project_key unique (id, project_id),
  add constraint knots_thread_fkey foreign key (thread_id, project_id)
    references public.threads (id, project_id) on delete set null (thread_id);

comment on column public.knots.assignee_id is 'Who owns the knot. More people can join it in knot_assignees.';
comment on column public.knots.prompt is 'A ready prompt to start the knot in an AI tool. It tells the tool to read the thread from Whyspace first.';
comment on column public.knots.tool is 'The tool the prompt is for, like Claude, Claude Code or Figma.';
comment on column public.knots.is_update is 'Whyspace made this knot because a decision changed work the assignee owns. It''s done once the work is updated.';
create index knots_thread_id_idx on public.knots (thread_id, project_id);

create trigger knots_keep_project before update on public.knots
  for each row execute function private.keep_in_project();

-- Knots logged before threads were on knots take their decision's thread.
alter table public.knots disable trigger knots_tied_at;
update public.knots k
set thread_id = d.thread_id
from public.decisions d
where d.id = k.decision_id and k.thread_id is null and d.thread_id is not null;
alter table public.knots enable trigger knots_tied_at;

-- More people on a knot ------------------------------------------------------------

create table public.knot_assignees (
  knot_id uuid not null,
  project_id uuid not null,
  profile_id uuid not null,
  added_at timestamptz not null default now(),
  primary key (knot_id, profile_id),
  constraint knot_assignees_knot_fkey foreign key (knot_id, project_id)
    references public.knots (id, project_id) on delete cascade,
  constraint knot_assignees_member_fkey foreign key (project_id, profile_id)
    references public.project_members (project_id, profile_id) on delete cascade
);
comment on table public.knot_assignees is 'People on a knot besides its owner. Only members of the knot''s project.';
create index knot_assignees_knot_idx on public.knot_assignees (knot_id, project_id);
create index knot_assignees_member_idx on public.knot_assignees (project_id, profile_id);

alter table public.knot_assignees enable row level security;

create policy "Members see who is on a knot" on public.knot_assignees
  for select to authenticated using (private.is_project_member(project_id));

create policy "Members add people to knots" on public.knot_assignees
  for insert to authenticated with check (private.is_project_member(project_id));

create policy "Members take people off knots" on public.knot_assignees
  for delete to authenticated using (private.is_project_member(project_id));

-- Comments ----------------------------------------------------------------------------

create table public.knot_comments (
  id uuid primary key default gen_random_uuid(),
  knot_id uuid not null references public.knots (id) on delete cascade,
  author_id uuid not null default private.my_profile_id() references public.profiles (id) on delete restrict,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.knot_comments is 'Comments on a knot.';
create index knot_comments_knot_idx on public.knot_comments (knot_id, created_at);
create index knot_comments_author_idx on public.knot_comments (author_id);

create function private.guard_comment() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and new.knot_id is distinct from old.knot_id then
    raise exception 'A comment stays on its knot.' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger knot_comments_guard before update on public.knot_comments
  for each row execute function private.guard_comment();

alter table public.knot_comments enable row level security;

create policy "Members see comments" on public.knot_comments
  for select to authenticated using (private.is_project_member(private.knot_project(knot_id)));

create policy "Members comment as themselves" on public.knot_comments
  for insert to authenticated
  with check (
    author_id = (select private.my_profile_id())
    and private.is_project_member(private.knot_project(knot_id))
  );

create policy "Authors edit their comments" on public.knot_comments
  for update to authenticated
  using (author_id = (select private.my_profile_id()))
  with check (author_id = (select private.my_profile_id()));

create policy "Authors delete their comments" on public.knot_comments
  for delete to authenticated using (author_id = (select private.my_profile_id()));

-- What a knot came from ----------------------------------------------------------------

create table public.knot_links (
  id uuid primary key default gen_random_uuid(),
  knot_id uuid not null,
  project_id uuid not null,
  decision_id uuid,
  meeting_id uuid,
  artifact_id uuid,
  created_at timestamptz not null default now(),
  constraint knot_links_knot_fkey foreign key (knot_id, project_id)
    references public.knots (id, project_id) on delete cascade,
  constraint knot_links_decision_fkey foreign key (decision_id, project_id)
    references public.decisions (id, project_id) on delete cascade,
  constraint knot_links_meeting_fkey foreign key (meeting_id, project_id)
    references public.meetings (id, project_id) on delete cascade,
  constraint knot_links_artifact_fkey foreign key (artifact_id, project_id)
    references public.artifacts (id, project_id) on delete cascade,
  constraint knot_links_one_thing check (num_nonnulls(decision_id, meeting_id, artifact_id) = 1)
);
comment on table public.knot_links is 'The decisions, meetings and artifacts a knot came from, all in the knot''s project. Hidden until someone opens the knot.';
create unique index knot_links_decision_key on public.knot_links (knot_id, decision_id) where decision_id is not null;
create unique index knot_links_meeting_key on public.knot_links (knot_id, meeting_id) where meeting_id is not null;
create unique index knot_links_artifact_key on public.knot_links (knot_id, artifact_id) where artifact_id is not null;
create index knot_links_knot_idx on public.knot_links (knot_id, project_id);
create index knot_links_decision_idx on public.knot_links (decision_id, project_id);
create index knot_links_meeting_idx on public.knot_links (meeting_id, project_id);
create index knot_links_artifact_idx on public.knot_links (artifact_id, project_id);

alter table public.knot_links enable row level security;

create policy "Members see what knots came from" on public.knot_links
  for select to authenticated using (private.is_project_member(project_id));

create policy "Members link knots" on public.knot_links
  for insert to authenticated with check (private.is_project_member(project_id));

create policy "Members unlink knots" on public.knot_links
  for delete to authenticated using (private.is_project_member(project_id));

grant execute on all functions in schema private to authenticated, service_role;
