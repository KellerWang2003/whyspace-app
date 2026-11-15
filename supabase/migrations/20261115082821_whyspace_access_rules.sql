-- Access rules (row level security).
-- You only see a project, its people and everything in it if you are a member.
-- Members read and add. Only a decision's author can edit or delete it.
-- Nobody outside a project sees anything, and signed-out visitors see nothing.

-- Helpers. They run as their owner so a rule can look up membership without
-- tripping over the rules on project_members itself.

create function private.my_profile_id() returns uuid
language sql stable security definer set search_path = ''
as $$
  select id from public.profiles where user_id = (select auth.uid())
$$;

create function private.is_project_member(p_project_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.project_members m
    where m.project_id = p_project_id and m.profile_id = private.my_profile_id()
  )
$$;

create function private.is_workspace_member(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    join public.project_members m on m.project_id = p.id
    where p.workspace_id = p_workspace_id and m.profile_id = private.my_profile_id()
  )
$$;

create function private.shares_project_with(p_profile_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.project_members mine
    join public.project_members theirs on theirs.project_id = mine.project_id
    where mine.profile_id = private.my_profile_id() and theirs.profile_id = p_profile_id
  )
$$;

create function private.decision_project(p_decision_id uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select project_id from public.decisions where id = p_decision_id
$$;

create function private.is_decision_author(p_decision_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.decisions d
    where d.id = p_decision_id and d.author_id = private.my_profile_id()
  )
$$;

grant usage on schema private to authenticated, service_role;
grant execute on all functions in schema private to authenticated, service_role;

-- New rows are written as whoever is signed in.
alter table public.decisions alter column author_id set default private.my_profile_id();
alter table public.knots alter column created_by set default private.my_profile_id();
alter table public.clashes alter column raised_by set default private.my_profile_id();

-- Guards the rules cannot express on their own.

create function private.guard_profile() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.email is distinct from old.email or new.user_id is distinct from old.user_id) then
    raise exception 'A profile''s email and account can''t be changed from the app.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_profile();

create function private.guard_decision() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and new.project_id is distinct from old.project_id then
    raise exception 'A decision stays in the project it was logged in.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger decisions_guard before update on public.decisions
  for each row execute function private.guard_decision();

create function private.clash_resolved() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.state = 'resolved' and old.state is distinct from 'resolved' then
    new.resolved_at := coalesce(new.resolved_at, now());
    new.resolved_by := coalesce(new.resolved_by, private.my_profile_id());
  elsif new.state = 'open' then
    new.resolved_at := null;
    new.resolved_by := null;
  end if;
  return new;
end;
$$;

create trigger clashes_resolved before update on public.clashes
  for each row execute function private.clash_resolved();

-- Turn the rules on for every table.

alter table public.workspaces enable row level security;
alter table public.projects enable row level security;
alter table public.profiles enable row level security;
alter table public.project_members enable row level security;
alter table public.threads enable row level security;
alter table public.decisions enable row level security;
alter table public.decision_sources enable row level security;
alter table public.knots enable row level security;
alter table public.clashes enable row level security;
alter table public.invites enable row level security;

-- Workspaces, projects and people

create policy "Members see their workspace" on public.workspaces
  for select to authenticated using (private.is_workspace_member(id));

create policy "Members see their projects" on public.projects
  for select to authenticated using (private.is_project_member(id));

create policy "Members see who is in their projects" on public.project_members
  for select to authenticated using (private.is_project_member(project_id));

create policy "See yourself and the people you work with" on public.profiles
  for select to authenticated
  using (user_id = (select auth.uid()) or private.shares_project_with(id));

create policy "Edit your own profile" on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Threads

create policy "Members see threads" on public.threads
  for select to authenticated using (private.is_project_member(project_id));

create policy "Members add threads" on public.threads
  for insert to authenticated with check (private.is_project_member(project_id));

-- Decisions: shared with the whole project, edited only by their author

create policy "Members see decisions" on public.decisions
  for select to authenticated using (private.is_project_member(project_id));

create policy "Members log decisions as themselves" on public.decisions
  for insert to authenticated
  with check (private.is_project_member(project_id) and author_id = private.my_profile_id());

create policy "Authors edit their decisions" on public.decisions
  for update to authenticated
  using (author_id = private.my_profile_id())
  with check (author_id = private.my_profile_id() and private.is_project_member(project_id));

create policy "Authors delete their decisions" on public.decisions
  for delete to authenticated using (author_id = private.my_profile_id());

create policy "Members see sources" on public.decision_sources
  for select to authenticated
  using (private.is_project_member(private.decision_project(decision_id)));

create policy "Authors add sources" on public.decision_sources
  for insert to authenticated with check (private.is_decision_author(decision_id));

create policy "Authors edit sources" on public.decision_sources
  for update to authenticated
  using (private.is_decision_author(decision_id))
  with check (private.is_decision_author(decision_id));

create policy "Authors remove sources" on public.decision_sources
  for delete to authenticated using (private.is_decision_author(decision_id));

-- Knots: any member can move one along, only its creator deletes it

create policy "Members see knots" on public.knots
  for select to authenticated using (private.is_project_member(project_id));

create policy "Members add knots" on public.knots
  for insert to authenticated
  with check (private.is_project_member(project_id) and created_by = private.my_profile_id());

create policy "Members update knots" on public.knots
  for update to authenticated
  using (private.is_project_member(project_id))
  with check (private.is_project_member(project_id));

create policy "Creators delete knots" on public.knots
  for delete to authenticated using (created_by = private.my_profile_id());

-- Clashes: any member can raise or resolve one

create policy "Members see clashes" on public.clashes
  for select to authenticated using (private.is_project_member(project_id));

create policy "Members raise clashes" on public.clashes
  for insert to authenticated
  with check (private.is_project_member(project_id) and raised_by = private.my_profile_id());

create policy "Members resolve clashes" on public.clashes
  for update to authenticated
  using (private.is_project_member(project_id))
  with check (private.is_project_member(project_id));

create policy "Raisers withdraw clashes" on public.clashes
  for delete to authenticated using (raised_by = private.my_profile_id());

-- Invites: members see who is invited; creating and accepting go through
-- the functions in the invites migration.

create policy "Members see invites" on public.invites
  for select to authenticated using (private.is_project_member(project_id));

create policy "Inviters cancel their invites" on public.invites
  for delete to authenticated using (invited_by = private.my_profile_id());
