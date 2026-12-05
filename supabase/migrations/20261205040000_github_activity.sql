-- GitHub activity (Dec 5 2026).
-- A project can link public GitHub repos, and everyone in the project sees their pull requests and
-- branches: who opened, pushed, reviewed or merged what, and when. Whyspace only reads. GitHub owns
-- the repos, nothing here keeps code, and nothing ever writes to GitHub (Keller, Dec 4).
--
-- * Repos link to projects, not to people. Anyone in a project can link one, limited access
--   included, and anyone in it can unlink one (Keller, Dec 4).
-- * Only public repos. The `github` Edge Function checks on GitHub before it links one, and every
--   event GitHub sends says again whether the repo is public. A linked repo that goes private is
--   unlinked at once: its pull requests and branches are deleted, and the link stays only as a
--   note that it went private, until someone in the project dismisses it.
-- * Whyspace's GitHub App reads a repo only where the repo's owner installed it, on GitHub's own
--   page. github_installs remembers which installs a workspace can pick repos from.
-- * People sign in to GitHub once, for their account. github_accounts says who they are there, so
--   their work on GitHub shows as theirs. No GitHub token is kept.
-- * A pull request goes on a thread when its description links to the thread, or when someone in
--   the project puts it on one. A later event never undoes what someone chose.
--
-- What GitHub sends arrives through the `github` Edge Function, which writes with the secret key
-- through the functions at the end of this file. People only read, unlink, dismiss a note,
-- disconnect their own GitHub and put a pull request on a thread. Nothing here changes a table,
-- rule or function that was there before.

-- Who people are on GitHub ----------------------------------------------------------------

create table public.github_accounts (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  github_id bigint not null unique,
  login text not null check (char_length(login) between 1 and 100),
  connected_at timestamptz not null default now()
);
comment on table public.github_accounts is 'Who someone is on GitHub, so their pull requests, pushes and reviews show as theirs. One GitHub account belongs to one person. No GitHub token is kept.';
comment on column public.github_accounts.github_id is 'GitHub''s own number for the account, which stays when the login changes.';

alter table public.github_accounts enable row level security;

create policy "See who people you work with are on GitHub" on public.github_accounts
  for select to authenticated using (
    profile_id = (select private.my_profile_id())
    or private.shares_project_with(profile_id)
    or private.shares_workspace_with(profile_id)
  );

create policy "Disconnect your own GitHub" on public.github_accounts
  for delete to authenticated using (profile_id = (select private.my_profile_id()));

revoke insert, update, truncate on table public.github_accounts from anon, authenticated;

-- Installs a workspace picks repos from ---------------------------------------------------

create table public.github_installs (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  installation_id bigint not null,
  account_login text not null check (char_length(account_login) between 1 and 100),
  added_by uuid references public.profiles (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (workspace_id, installation_id)
);
comment on table public.github_installs is 'Where Whyspace''s GitHub App is installed (a person''s or an organization''s account) that someone in the workspace can reach on GitHub. Linking a repo suggests the public repos of these installs.';
comment on column public.github_installs.account_login is 'The GitHub account it''s installed on, like purrfect-co.';
create index github_installs_installation_idx on public.github_installs (installation_id);
create index github_installs_added_by_idx on public.github_installs (added_by);

alter table public.github_installs enable row level security;

create policy "Workspace people see its GitHub installs" on public.github_installs
  for select to authenticated using (private.is_workspace_member(workspace_id));

revoke insert, update, delete, truncate on table public.github_installs from anon, authenticated;

-- Repos linked to a project ---------------------------------------------------------------

create table public.project_repos (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  repo_id bigint not null,
  owner text not null check (char_length(owner) between 1 and 100),
  name text not null check (char_length(name) between 1 and 100),
  installation_id bigint,
  state text not null default 'linked' check (state in ('linked', 'paused', 'private')),
  linked_by uuid references public.profiles (id) on delete set null,
  linked_at timestamptz not null default now(),
  last_activity_at timestamptz,
  unique (project_id, repo_id),
  unique (id, project_id)
);
comment on table public.project_repos is 'A public GitHub repo linked to a project. Everyone in the project sees its pull requests and branches; nobody outside it does.';
comment on column public.project_repos.repo_id is 'GitHub''s own number for the repo, which stays when it''s renamed or moved.';
comment on column public.project_repos.state is 'linked: GitHub tells Whyspace what happens in it. paused: Whyspace can''t see it on GitHub right now (its install was removed or suspended, or the repo taken out of it); what was there stays and nothing new arrives until it''s back. private: it went private, so it was unlinked and its pull requests and branches deleted; the row stays only to say so until someone dismisses it.';
create index project_repos_repo_idx on public.project_repos (repo_id);
create index project_repos_installation_idx on public.project_repos (installation_id);
create index project_repos_linked_by_idx on public.project_repos (linked_by);

alter table public.project_repos enable row level security;

create policy "Members see their project's repos" on public.project_repos
  for select to authenticated using (private.is_project_member(project_id));

-- Unlinking, and dismissing the note left by a repo that went private.
create policy "Members unlink a repo" on public.project_repos
  for delete to authenticated using (private.is_project_member(project_id));

revoke insert, update, truncate on table public.project_repos from anon, authenticated;

-- Pull requests and branches ----------------------------------------------------------------

create table public.github_work (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  project_repo_id uuid not null,
  key text not null,
  kind text not null check (kind in ('pull', 'branch')),
  number integer check (number > 0),
  branch text check (char_length(branch) between 1 and 255),
  title text not null check (char_length(title) between 1 and 300),
  state text not null check (state in ('open', 'draft', 'merged', 'closed', 'active')),
  url text not null check (url like 'https://github.com/%'),
  author_github_id bigint,
  author_login text,
  last_github_id bigint,
  last_login text,
  last_action text not null check (last_action in (
    'opened', 'reopened', 'ready', 'draft', 'pushed', 'reviewed', 'approved', 'changes', 'merged', 'closed'
  )),
  last_at timestamptz not null,
  thread_id uuid,
  thread_from text check (thread_from in ('link', 'person')),
  decision_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_repo_id, key),
  constraint github_work_repo_fkey foreign key (project_repo_id, project_id)
    references public.project_repos (id, project_id) on delete cascade,
  constraint github_work_thread_fkey foreign key (thread_id, project_id)
    references public.threads (id, project_id) on delete set null (thread_id),
  constraint github_work_pull_or_branch check (
    case kind
      when 'pull' then number is not null and state <> 'active' and key = 'pull:' || number
      else number is null and branch is not null and state = 'active' and key = 'branch:' || branch
    end
  )
);
comment on table public.github_work is 'A pull request, or a branch someone pushed to that has no pull request yet, in a repo linked to the project. Written only from what GitHub sends.';
comment on column public.github_work.key is 'Which one it is in its repo: pull:<number> or branch:<name>.';
comment on column public.github_work.branch is 'The branch it''s on. Empty for a pull request from someone else''s copy of the repo.';
comment on column public.github_work.last_action is 'The newest thing that happened to it on GitHub, by last_login at last_at.';
comment on column public.github_work.thread_id is 'The thread it''s on: one its description links to, or one someone in the project put it on.';
comment on column public.github_work.thread_from is 'link: its description links to the thread. person: someone in the project chose, which no event from GitHub changes; with no thread, they took it off one.';
comment on column public.github_work.decision_ids is 'Decisions in the project its description links to: they were built in it.';
create index github_work_project_idx on public.github_work (project_id, last_at desc);
create index github_work_repo_idx on public.github_work (project_repo_id, project_id);
create index github_work_thread_idx on public.github_work (thread_id, project_id);
create index github_work_decisions_idx on public.github_work using gin (decision_ids);

alter table public.github_work enable row level security;

create policy "Members see their repos' pull requests and branches" on public.github_work
  for select to authenticated using (private.is_project_member(project_id));

-- Putting one on a thread, or taking it off: the only change people make.
create policy "Members put a pull request on a thread" on public.github_work
  for update to authenticated
  using (private.is_project_member(project_id))
  with check (private.is_project_member(project_id));

revoke insert, update, delete, truncate on table public.github_work from anon, authenticated;
grant update (thread_id) on table public.github_work to authenticated;

-- Someone's choice of thread is theirs: GitHub's events don't change it afterwards.
create function private.github_thread_chosen() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.thread_id is distinct from old.thread_id and private.my_profile_id() is not null then
    new.thread_from := 'person';
  end if;
  return new;
end;
$$;

create trigger github_work_thread_chosen
  before update of thread_id on public.github_work
  for each row execute function private.github_thread_chosen();

create trigger github_work_touch
  before update on public.github_work
  for each row execute function private.touch_updated_at();

grant execute on all functions in schema private to authenticated, service_role;

-- What the github Edge Function writes ----------------------------------------------------
-- Only the function calls these, with the secret key. Each one says who it's for where a person
-- is involved, and checks that person is allowed.

-- Someone signed in to GitHub: they are that account now. 'taken' when the account is someone else's.
create function public.github_connect(p_profile uuid, p_github_id bigint, p_login text) returns text
language plpgsql set search_path = ''
as $$
begin
  if exists (select 1 from public.github_accounts where github_id = p_github_id and profile_id <> p_profile) then
    return 'taken';
  end if;
  insert into public.github_accounts (profile_id, github_id, login)
  values (p_profile, p_github_id, p_login)
  on conflict (profile_id) do update
    set github_id = excluded.github_id, login = excluded.login, connected_at = now();
  return 'connected';
exception when unique_violation then
  return 'taken';
end;
$$;
comment on function public.github_connect(uuid, bigint, text) is 'Saves who someone is on GitHub, after they signed in there. Returns connected, or taken when that GitHub account is someone else''s.';

-- Someone in a workspace reached an install on GitHub (they installed it, or can see it).
create function public.github_add_install(
  p_workspace uuid, p_profile uuid, p_installation bigint, p_login text
) returns void
language plpgsql set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace and m.profile_id = p_profile and m.left_at is null
  ) then
    raise exception 'Only people in this workspace can add GitHub to it.' using errcode = '42501';
  end if;
  insert into public.github_installs (workspace_id, installation_id, account_login, added_by)
  values (p_workspace, p_installation, p_login, p_profile)
  on conflict (workspace_id, installation_id) do update set account_login = excluded.account_login;
end;
$$;
comment on function public.github_add_install(uuid, uuid, bigint, text) is 'Remembers an install of Whyspace''s GitHub App that someone in the workspace reached on GitHub.';

-- Someone in a project links a repo the function found public, with Whyspace installed on it.
create function public.github_link(
  p_profile uuid, p_project uuid, p_repo_id bigint, p_owner text, p_name text, p_installation bigint
) returns public.project_repos
language plpgsql set search_path = ''
as $$
declare
  v_project public.projects;
  v_row public.project_repos;
begin
  select * into v_project from public.projects where id = p_project;
  if not found or not private.in_project(p_project, p_profile) then
    raise exception 'Only people in this project can link a repo to it.' using errcode = '42501';
  end if;
  if v_project.archived_at is not null then
    raise exception '% is archived.', v_project.name using errcode = '42501';
  end if;
  if exists (select 1 from public.project_repos
             where project_id = p_project and repo_id = p_repo_id and state = 'linked') then
    raise exception '% is already in %.', p_name, v_project.name using errcode = '23505';
  end if;
  insert into public.project_repos (project_id, repo_id, owner, name, installation_id, linked_by)
  values (p_project, p_repo_id, p_owner, p_name, p_installation, p_profile)
  on conflict (project_id, repo_id) do update
    set owner = excluded.owner, name = excluded.name, installation_id = excluded.installation_id,
        state = 'linked', linked_by = excluded.linked_by, linked_at = now()
  returning * into v_row;
  return v_row;
end;
$$;
comment on function public.github_link(uuid, uuid, bigint, text, text, bigint) is 'Links a public repo to a project for someone in it. A repo that was paused or went private is linked again.';

-- Every event GitHub sends about a repo says what it's called now and whether it's public.
-- Returns how many projects still take its events.
create function public.github_repo_seen(
  p_repo_id bigint, p_owner text, p_name text, p_private boolean, p_installation bigint
) returns integer
language plpgsql set search_path = ''
as $$
declare
  n integer;
begin
  if p_private then
    delete from public.github_work w
      using public.project_repos r
      where w.project_repo_id = r.id and r.repo_id = p_repo_id;
    update public.project_repos set state = 'private', owner = p_owner, name = p_name
      where repo_id = p_repo_id and state <> 'private';
    return 0;
  end if;
  update public.project_repos
    set owner = p_owner, name = p_name,
        state = case when state = 'paused' and p_installation is not null then 'linked' else state end,
        installation_id = case when state = 'paused' and p_installation is not null
                               then p_installation else installation_id end
    where repo_id = p_repo_id
      and (owner <> p_owner or name <> p_name or (state = 'paused' and p_installation is not null));
  select count(*) into n from public.project_repos where repo_id = p_repo_id and state = 'linked';
  return n;
end;
$$;
comment on function public.github_repo_seen(bigint, text, text, boolean, bigint) is 'Keeps a linked repo''s name, and unlinks it at once when it went private, deleting its pull requests and branches. An event from an install also brings a paused repo back.';

-- Pull requests and branches as GitHub tells them, for every project the repo is linked to.
-- Each item: key, kind, number, branch, title, state, url, author_id, author_login, actor_id,
-- actor_login, action, at; links (threads its description links to, [{project, thread}]) and
-- decisions ([{project, decision}]) when the event carries the description; replaces (the key of
-- the branch a new pull request takes over).
create function public.github_save(p_repo_id bigint, p_items jsonb) returns integer
language plpgsql set search_path = ''
as $$
declare
  r public.project_repos;
  item jsonb;
  v_thread uuid;
  v_decisions uuid[];
  v_kept public.github_work;
  n integer := 0;
begin
  for r in select * from public.project_repos where repo_id = p_repo_id and state = 'linked' loop
    for item in select value from jsonb_array_elements(p_items) loop
      -- A push to a branch with a pull request open shows on the pull request instead.
      if item->>'kind' = 'branch' and exists (
        select 1 from public.github_work w
        where w.project_repo_id = r.id and w.kind = 'pull' and w.branch = item->>'branch'
          and w.state in ('open', 'draft')
      ) then
        continue;
      end if;

      v_thread := null;
      v_decisions := null;
      if item ? 'links' then
        select t.id into v_thread
          from jsonb_array_elements(item->'links') l
          join public.threads t on t.id = private.try_uuid(l->>'thread') and t.project_id = r.project_id
          where private.try_uuid(l->>'project') = r.project_id
          limit 1;
        select coalesce(array_agg(distinct d.id), '{}') into v_decisions
          from jsonb_array_elements(coalesce(item->'decisions', '[]')) x
          join public.decisions d on d.id = private.try_uuid(x->>'decision') and d.project_id = r.project_id
          where private.try_uuid(x->>'project') = r.project_id;
      end if;

      -- A new pull request takes over its branch, and the thread someone put the branch on.
      v_kept := null;
      if item->>'replaces' is not null then
        delete from public.github_work
          where project_repo_id = r.id and key = item->>'replaces'
          returning * into v_kept;
      end if;

      insert into public.github_work as w (
        project_id, project_repo_id, key, kind, number, branch, title, state, url,
        author_github_id, author_login, last_github_id, last_login, last_action, last_at,
        thread_id, thread_from, decision_ids
      ) values (
        r.project_id, r.id, item->>'key', item->>'kind', (item->>'number')::integer, item->>'branch',
        left(item->>'title', 300), item->>'state', item->>'url',
        (item->>'author_id')::bigint, item->>'author_login',
        (item->>'actor_id')::bigint, item->>'actor_login', item->>'action',
        coalesce((item->>'at')::timestamptz, now()),
        case when v_kept.thread_from = 'person' then v_kept.thread_id else v_thread end,
        case when v_kept.thread_from = 'person' then 'person'
             when v_thread is not null then 'link' end,
        coalesce(v_decisions, '{}')
      )
      on conflict (project_repo_id, key) do update set
        title = excluded.title,
        url = excluded.url,
        branch = excluded.branch,
        state = case when excluded.last_at >= w.last_at then excluded.state else w.state end,
        author_github_id = coalesce(w.author_github_id, excluded.author_github_id),
        author_login = coalesce(excluded.author_login, w.author_login),
        last_github_id = case when excluded.last_at >= w.last_at then excluded.last_github_id else w.last_github_id end,
        last_login = case when excluded.last_at >= w.last_at then excluded.last_login else w.last_login end,
        last_action = case when excluded.last_at >= w.last_at then excluded.last_action else w.last_action end,
        last_at = greatest(w.last_at, excluded.last_at),
        thread_id = case when w.thread_from = 'person' or not (item ? 'links') then w.thread_id
                         else excluded.thread_id end,
        thread_from = case when w.thread_from = 'person' or not (item ? 'links') then w.thread_from
                           else excluded.thread_from end,
        decision_ids = case when item ? 'links' then excluded.decision_ids else w.decision_ids end;
      n := n + 1;
    end loop;

    update public.project_repos
      set last_activity_at = greatest(coalesce(last_activity_at, '-infinity'),
        (select max(coalesce((value->>'at')::timestamptz, now())) from jsonb_array_elements(p_items)))
      where id = r.id;
  end loop;

  -- Logins change; GitHub's number for the account doesn't.
  update public.github_accounts a set login = x.login
    from (select distinct (value->>'actor_id')::bigint as id, value->>'actor_login' as login
          from jsonb_array_elements(p_items)
          where value->>'actor_id' is not null and value->>'actor_login' is not null) x
    where a.github_id = x.id and a.login <> x.login;
  return n;
end;
$$;
comment on function public.github_save(bigint, jsonb) is 'Saves pull requests and branches from what GitHub sent, for every project the repo is linked to. Threads and decisions come only from links in the description that point inside that project, and a thread someone chose stays.';

-- A branch was deleted on GitHub.
create function public.github_drop(p_repo_id bigint, p_key text) returns integer
language plpgsql set search_path = ''
as $$
declare
  n integer;
begin
  delete from public.github_work w
    using public.project_repos r
    where w.project_repo_id = r.id and r.repo_id = p_repo_id and w.key = p_key and w.kind = 'branch';
  get diagnostics n = row_count;
  return n;
end;
$$;
comment on function public.github_drop(bigint, text) is 'Takes away a branch that was deleted on GitHub. Pull requests stay.';

-- A repo was deleted on GitHub: it leaves every project, with its pull requests and branches.
create function public.github_repo_gone(p_repo_id bigint) returns integer
language plpgsql set search_path = ''
as $$
declare
  n integer;
begin
  delete from public.project_repos where repo_id = p_repo_id;
  get diagnostics n = row_count;
  return n;
end;
$$;
comment on function public.github_repo_gone(bigint) is 'Unlinks a repo that was deleted on GitHub, from every project.';

-- Whyspace can't see some repos on GitHub anymore: their install was removed or suspended, or
-- they were taken out of it. All of the install's repos when p_repo_ids is null. A removed
-- install is forgotten too.
create function public.github_paused(p_installation bigint, p_repo_ids bigint[], p_forget boolean)
returns integer
language plpgsql set search_path = ''
as $$
declare
  n integer;
begin
  update public.project_repos set state = 'paused'
    where installation_id = p_installation and state = 'linked'
      and (p_repo_ids is null or repo_id = any (p_repo_ids));
  get diagnostics n = row_count;
  if p_forget then
    delete from public.github_installs where installation_id = p_installation;
  end if;
  return n;
end;
$$;
comment on function public.github_paused(bigint, bigint[], boolean) is 'Pauses linked repos Whyspace can''t see on GitHub anymore, and forgets an install that was removed.';

-- Whyspace can see some repos again: an install came back, or repos were added to it. All the
-- repos paused under the install when p_repo_ids is null.
create function public.github_resumed(p_installation bigint, p_repo_ids bigint[]) returns integer
language plpgsql set search_path = ''
as $$
declare
  n integer;
begin
  update public.project_repos set state = 'linked', installation_id = p_installation
    where state = 'paused'
      and (case when p_repo_ids is null then installation_id = p_installation
                else repo_id = any (p_repo_ids) end);
  get diagnostics n = row_count;
  return n;
end;
$$;
comment on function public.github_resumed(bigint, bigint[]) is 'Links paused repos again once Whyspace can see them on GitHub.';

revoke execute on function public.github_connect(uuid, bigint, text) from public, anon, authenticated;
revoke execute on function public.github_add_install(uuid, uuid, bigint, text) from public, anon, authenticated;
revoke execute on function public.github_link(uuid, uuid, bigint, text, text, bigint) from public, anon, authenticated;
revoke execute on function public.github_repo_seen(bigint, text, text, boolean, bigint) from public, anon, authenticated;
revoke execute on function public.github_save(bigint, jsonb) from public, anon, authenticated;
revoke execute on function public.github_drop(bigint, text) from public, anon, authenticated;
revoke execute on function public.github_repo_gone(bigint) from public, anon, authenticated;
revoke execute on function public.github_paused(bigint, bigint[], boolean) from public, anon, authenticated;
revoke execute on function public.github_resumed(bigint, bigint[]) from public, anon, authenticated;
grant execute on function public.github_connect(uuid, bigint, text) to service_role;
grant execute on function public.github_add_install(uuid, uuid, bigint, text) to service_role;
grant execute on function public.github_link(uuid, uuid, bigint, text, text, bigint) to service_role;
grant execute on function public.github_repo_seen(bigint, text, text, boolean, bigint) to service_role;
grant execute on function public.github_save(bigint, jsonb) to service_role;
grant execute on function public.github_drop(bigint, text) to service_role;
grant execute on function public.github_repo_gone(bigint) to service_role;
grant execute on function public.github_paused(bigint, bigint[], boolean) to service_role;
grant execute on function public.github_resumed(bigint, bigint[]) to service_role;
