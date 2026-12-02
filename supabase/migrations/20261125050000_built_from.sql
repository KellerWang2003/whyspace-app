-- Built from (Nov 25 2026).
-- An artifact can say what it was built from: other artifacts in the same project, like a prototype
-- built from the script and the brand brief. It's a plain link, not a folder: each artifact stays in
-- its own thread. The context doc of the artifact's thread says so, and says when something it was
-- built from has changed since (the context job of the duet Edge Function).
--
-- Anyone in the project can add or take away a link, as anyone can change an artifact. Nothing here
-- changes a table, rule or function that was there before.

create table public.artifact_sources (
  project_id uuid not null,
  artifact_id uuid not null,
  source_id uuid not null,
  added_by uuid default private.my_profile_id() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (artifact_id, source_id),
  constraint artifact_sources_artifact_fkey foreign key (artifact_id, project_id)
    references public.artifacts (id, project_id) on delete cascade,
  constraint artifact_sources_source_fkey foreign key (source_id, project_id)
    references public.artifacts (id, project_id) on delete cascade,
  constraint artifact_sources_two_artifacts check (artifact_id <> source_id)
);
comment on table public.artifact_sources is 'What an artifact was built from: another artifact in the same project. A plain link, shown as "Built from" on the artifact; both stay where they are.';
comment on column public.artifact_sources.artifact_id is 'The artifact that was built from the other one.';
comment on column public.artifact_sources.source_id is 'The artifact it was built from.';
comment on column public.artifact_sources.added_by is 'Who said so.';
create index artifact_sources_source_idx on public.artifact_sources (source_id, project_id);
create index artifact_sources_artifact_idx on public.artifact_sources (artifact_id, project_id);
create index artifact_sources_added_by_idx on public.artifact_sources (added_by);

alter table public.artifact_sources enable row level security;

create policy "Members see what artifacts were built from" on public.artifact_sources
  for select to authenticated using (private.is_project_member(project_id));

create policy "Members say what an artifact was built from" on public.artifact_sources
  for insert to authenticated
  with check (private.is_project_member(project_id) and added_by = (select private.my_profile_id()));

create policy "Members take a Built from link away" on public.artifact_sources
  for delete to authenticated using (private.is_project_member(project_id));

revoke update, truncate on table public.artifact_sources from anon, authenticated;
