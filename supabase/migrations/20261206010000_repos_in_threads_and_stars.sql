-- Repos live in a thread, among its artifacts, and each person stars the artifacts and repos they
-- come back to (Keller, Dec 6).
--
-- A repo is in line with the thread's artifacts, so it belongs to one thread, like an artifact does:
-- anyone in the project moves it to another thread or onto the project itself (no thread). Linking
-- still goes through the github Edge Function; the app puts the new repo on the thread it was added
-- from right after.
--
-- A star is yours alone, like pinning a project: it puts that artifact or repo first in its thread's
-- row for you, and nobody else sees it.

-- A repo's thread -------------------------------------------------------------------------------

alter table public.project_repos add column thread_id uuid;
alter table public.project_repos add constraint project_repos_thread_fkey
  foreign key (thread_id, project_id) references public.threads (id, project_id)
  on delete set null (thread_id);
comment on column public.project_repos.thread_id is 'The thread it''s in, among that thread''s artifacts. Empty: it''s on the project itself.';
create index project_repos_thread_idx on public.project_repos (thread_id, project_id);

-- Moving it to a thread, or onto the project: the only change people make to a repo's row.
create policy "Members put a repo on a thread" on public.project_repos
  for update to authenticated
  using (private.is_project_member(project_id))
  with check (private.is_project_member(project_id));

grant update (thread_id) on table public.project_repos to authenticated;

-- Your stars ------------------------------------------------------------------------------------

create table public.stars (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null default private.my_profile_id() references public.profiles (id) on delete cascade,
  artifact_id uuid references public.artifacts (id) on delete cascade,
  project_repo_id uuid references public.project_repos (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint stars_one_thing check (num_nonnulls(artifact_id, project_repo_id) = 1)
);
comment on table public.stars is 'An artifact or a repo someone starred: it comes first in its thread''s row for them. Only they see it.';
create unique index stars_artifact_idx on public.stars (profile_id, artifact_id) where artifact_id is not null;
create unique index stars_repo_idx on public.stars (profile_id, project_repo_id) where project_repo_id is not null;
create index stars_artifact_fk_idx on public.stars (artifact_id);
create index stars_repo_fk_idx on public.stars (project_repo_id);

alter table public.stars enable row level security;

create policy "See your own stars" on public.stars
  for select to authenticated using (profile_id = (select private.my_profile_id()));

-- Only something you can see: the artifact's and the repo's own access rules decide.
create policy "Star what you can see" on public.stars
  for insert to authenticated
  with check (
    profile_id = (select private.my_profile_id())
    and (artifact_id is null or exists (select 1 from public.artifacts a where a.id = artifact_id))
    and (project_repo_id is null or exists (select 1 from public.project_repos r where r.id = project_repo_id))
  );

create policy "Unstar" on public.stars
  for delete to authenticated using (profile_id = (select private.my_profile_id()));

revoke update, truncate on table public.stars from anon, authenticated;
revoke all on table public.stars from anon;
