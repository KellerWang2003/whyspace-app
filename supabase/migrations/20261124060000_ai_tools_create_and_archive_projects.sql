-- AI tools create and archive projects (Nov 24 2026).
-- A connected AI tool can start a project for its member, archive one, or bring one
-- back, and only when that member could do the same in Whyspace: both are for members
-- of the workspace, never for someone with limited access. That now holds in Whyspace
-- itself too: someone with limited access can't archive or bring back a project any
-- more. Each project keeps who archived it, and which AI tool did it for them, so the
-- team can see it on All projects and on the project's own page.

-- Who archived a project -----------------------------------------------------------------

alter table public.projects
  add column archived_by uuid references public.profiles (id) on delete set null,
  add column archived_tool text check (archived_tool is null or char_length(btrim(archived_tool)) between 1 and 40);

comment on column public.projects.archived_by is 'Who archived the project. Empty while it isn''t archived, and for projects archived before Whyspace kept this.';
comment on column public.projects.archived_tool is 'The AI tool that archived the project for them, like Claude. Empty when they archived it in Whyspace.';
create index projects_archived_by_idx on public.projects (archived_by);

-- Archiving and bringing back are for members of the workspace, like starting a project.
-- Whyspace notes when, who and through which AI tool itself, so nothing the app or a tool
-- sends for those is taken. The database's own work (the seed, migrations, functions that
-- run as their owner) is taken as it is.
create or replace function private.guard_project() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if new.workspace_id is distinct from old.workspace_id then
    raise exception 'A project stays in its workspace.' using errcode = '42501';
  end if;

  -- Neither archived nor brought back: when, who and which tool stay as they were.
  if (new.archived_at is null) = (old.archived_at is null) then
    new.archived_at := old.archived_at;
    new.archived_by := old.archived_by;
    new.archived_tool := old.archived_tool;
    return new;
  end if;

  if not private.is_full_member(old.workspace_id) then
    if new.archived_at is null then
      raise exception 'With limited access you can''t bring a project back. Ask a member of the workspace.'
        using errcode = '42501';
    end if;
    raise exception 'With limited access you can''t archive a project. Ask a member of the workspace.'
      using errcode = '42501';
  end if;

  if new.archived_at is null then
    new.archived_by := null;
    new.archived_tool := null;
  else
    new.archived_at := now();
    new.archived_by := private.my_profile_id();
    -- Set by connector_archive_project for this request only.
    new.archived_tool := nullif(left(btrim(coalesce(current_setting('whyspace.archive_tool', true), '')), 40), '');
  end if;
  return new;
end;
$$;

-- A project as the connector sends it.
create function private.project_for_tools(p_project public.projects) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p_project.id,
    'name', p_project.name,
    'workspace', (select w.name from public.workspaces w where w.id = p_project.workspace_id),
    'workspace_id', p_project.workspace_id,
    'brief', nullif(btrim(p_project.brief), ''),
    'archived', case when p_project.archived_at is not null then true end,
    'archived_on', to_char(p_project.archived_at, 'YYYY-MM-DD'),
    'archived_by', (select pr.name from public.profiles pr where pr.id = p_project.archived_by),
    'archived_with', p_project.archived_tool
  ))
$$;
comment on function private.project_for_tools(public.projects) is 'A project as the connector sends it: its name, workspace and brief and, when it''s archived, since when, by whom and through which AI tool.';

-- What the connector lists -------------------------------------------------------------------
-- The member's workspaces, with what they may do in each, so a tool knows where it can
-- start a project. Archived projects come apart from the rest, only so a tool can bring
-- one back when its member asks.

create or replace function public.connector_projects() returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_me uuid;
  v_projects jsonb;
begin
  select o_profile into v_me from private.connector_enter();

  select coalesce(jsonb_agg(listed.project order by listed.name), '[]'::jsonb) into v_projects
  from (
    select p.name,
           jsonb_strip_nulls(jsonb_build_object(
             'id', p.id,
             'name', p.name,
             'workspace', w.name,
             'brief', nullif(btrim(p.brief), ''),
             'threads', coalesce((
               select jsonb_agg(
                 jsonb_strip_nulls(jsonb_build_object('id', t.id, 'name', t.name, 'about', nullif(btrim(t.intent), '')))
                 order by t.position, t.name)
               from public.threads t
               where t.project_id = p.id and t.archived_at is null
             ), '[]'::jsonb)
           )) as project
    from public.projects p
    left join public.workspaces w on w.id = p.workspace_id
    where p.archived_at is null
  ) listed;

  return jsonb_strip_nulls(jsonb_build_object(
    'member', (select pr.name from public.profiles pr where pr.id = v_me),
    'workspaces', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', w.id,
               'name', w.name,
               'access', case when w.owner_id = v_me then 'owner' when m.limited then 'limited' else 'member' end
             ) order by w.name, w.id), '[]'::jsonb)
      from public.workspace_members m
      join public.workspaces w on w.id = m.workspace_id
      where m.profile_id = v_me and m.left_at is null
    ),
    'projects', v_projects,
    'archived', (
      select jsonb_agg(private.project_for_tools(a) order by a.archived_at desc, a.id)
      from (
        select p.* from public.projects p
        where p.archived_at is not null
        order by p.archived_at desc, p.id
        limit 50
      ) a
    )
  ));
end;
$$;
comment on function public.connector_projects() is 'For the connector: the member''s workspaces with their access in each, their projects with each one''s threads, so the AI tool picks the right place, and their archived projects apart, latest first.';

-- Starting a project --------------------------------------------------------------------------
-- Like New project in Whyspace: every member of the workspace is in it, and it's pinned
-- in the sidebar of the member whose tool started it. Someone with limited access can't
-- start one. A project with the same name in the workspace comes back instead of a
-- second one, archived or not.

create function public.connector_create_project(
  p_name text,
  p_brief text default null,
  p_workspace_id uuid default null,
  p_icon text default null
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_brief text := nullif(btrim(coalesce(p_brief, '')), '');
  v_icon text := nullif(lower(btrim(coalesce(p_icon, ''))), '');
  v_workspace uuid := p_workspace_id;
  v_workspaces integer;
  v_found public.projects;
  v_hash bigint;
  v_id uuid;
begin
  select * into v_client, v_tool, v_me from private.connector_enter();
  if v_me is null then
    raise exception 'You aren''t in a workspace yet. Create or join one in Whyspace first.' using errcode = '42501';
  end if;

  if v_name = '' then
    raise exception 'A project needs a name.' using errcode = '22023';
  end if;
  if char_length(v_name) > 80 then
    raise exception 'Keep the name under 80 characters.' using errcode = '22023';
  end if;
  if char_length(v_brief) > 280 then
    raise exception 'Keep the brief under 280 characters.' using errcode = '22023';
  end if;

  if v_workspace is null then
    select count(*), (array_agg(m.workspace_id))[1] into v_workspaces, v_workspace
    from public.workspace_members m
    where m.profile_id = v_me and m.left_at is null;
    if v_workspaces = 0 then
      raise exception 'You aren''t in a workspace yet. Create or join one in Whyspace first.' using errcode = '42501';
    end if;
    if v_workspaces > 1 then
      raise exception 'Say which workspace it goes in. Call list_projects, then send that workspace_id.' using errcode = '22023';
    end if;
  elsif not private.is_workspace_member(v_workspace) then
    raise exception 'That workspace isn''t one of yours.' using errcode = '42501';
  end if;
  if not private.is_full_member(v_workspace) then
    raise exception 'With limited access you can''t start a project. Ask the owner to make you a member.'
      using errcode = '42501';
  end if;

  -- One new project at a time in each workspace, so the same name sent twice in a row
  -- is found the second time.
  perform pg_advisory_xact_lock(hashtextextended('connector_project:' || v_workspace::text, 0));

  -- Already there, whatever its case: members are in every project, so they see them all.
  select p.* into v_found
  from public.projects p
  where p.workspace_id = v_workspace and lower(p.name) = lower(v_name)
  order by p.archived_at is not null, p.created_at
  limit 1;
  if found then
    return jsonb_build_object(
      'saved', case when v_found.archived_at is null then 'exists' else 'archived' end,
      'project', private.project_for_tools(v_found)
    );
  end if;

  if (select count(*) from public.projects p
      where p.created_by = v_me and p.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'That''s 20 new projects in an hour. Start a project when the team needs one.';
  end if;

  -- An icon that fits, when the tool picked one the app has. Otherwise one and a pigment
  -- picked from the name, like the app's New project does.
  v_hash := hashtext(lower(v_name))::bigint & 2147483647;
  if v_icon is null or v_icon <> all (array[
    'cat', 'graduation', 'gift', 'sprout', 'users', 'phone', 'rocket', 'megaphone', 'palette',
    'flask', 'briefcase', 'book', 'camera', 'music', 'heart', 'star', 'leaf', 'globe', 'coffee',
    'code', 'pen', 'bulb', 'target'
  ]) then
    v_icon := (array['star', 'rocket', 'target', 'bulb', 'globe', 'book', 'leaf', 'heart'])[1 + ((v_hash >> 3) % 8)::integer];
  end if;

  begin
    v_id := private.create_project(
      v_workspace, v_name, v_brief, v_icon,
      ((array['apricot', 'sky', 'rose', 'leaf'])[1 + (v_hash % 4)::integer])::public.mark_color
    );
  exception when unique_violation then
    -- Someone started it in Whyspace at the same moment.
    select p.* into v_found from public.projects p
    where p.workspace_id = v_workspace and p.name = v_name;
    return jsonb_build_object(
      'saved', case when v_found.archived_at is null then 'exists' else 'archived' end,
      'project', private.project_for_tools(v_found)
    );
  end;

  select p.* into v_found from public.projects p where p.id = v_id;
  return jsonb_build_object('saved', 'new', 'project', private.project_for_tools(v_found));
end;
$$;
comment on function public.connector_create_project(text, text, uuid, text) is 'For the connector: starts a project in one of the member''s workspaces, as New project does in Whyspace. Every member is in it. Not for someone with limited access. A project with the same name in that workspace comes back instead of a second one.';
revoke all on function public.connector_create_project(text, text, uuid, text) from public, anon;
grant execute on function public.connector_create_project(text, text, uuid, text) to authenticated, service_role;

-- Archiving, and bringing back ------------------------------------------------------------------
-- Takes the project out of everyone's sidebar and lists, with everything in it kept, or
-- brings it back. For members of the workspace only. Whyspace notes who did it and
-- through which tool (guard_project).

create function public.connector_archive_project(
  p_project_id uuid,
  p_bring_back boolean default false
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
  v_back boolean := coalesce(p_bring_back, false);
  v_project public.projects;
begin
  select * into v_client, v_tool, v_me from private.connector_enter();
  if v_me is null then
    raise exception 'You aren''t in a workspace yet. Create or join one in Whyspace first.' using errcode = '42501';
  end if;

  select p.* into v_project from public.projects p where p.id = p_project_id;
  if not found then
    raise exception 'That project isn''t one of yours.' using errcode = '42501';
  end if;
  if not private.is_full_member(v_project.workspace_id) then
    if v_back then
      raise exception 'With limited access you can''t bring a project back. Ask a member of the workspace.'
        using errcode = '42501';
    end if;
    raise exception 'With limited access you can''t archive a project. Ask a member of the workspace.'
      using errcode = '42501';
  end if;

  -- Already as asked.
  if (v_project.archived_at is not null) = not v_back then
    return jsonb_build_object('did', 'unchanged', 'project', private.project_for_tools(v_project));
  end if;

  if not v_back and (select count(*) from public.projects p
      where p.archived_by = v_me and p.archived_tool is not null
        and p.archived_at > now() - interval '1 hour') >= 10 then
    raise exception 'That''s 10 projects archived in an hour. Archive a project only when the person asks.';
  end if;

  perform set_config('whyspace.archive_tool', coalesce(v_tool, 'AI tool'), true);
  update public.projects p
  set archived_at = case when v_back then null else now() end
  where p.id = v_project.id
  returning p.* into v_project;
  perform set_config('whyspace.archive_tool', '', true);

  return jsonb_build_object(
    'did', case when v_back then 'brought_back' else 'archived' end,
    'project', private.project_for_tools(v_project)
  );
end;
$$;
comment on function public.connector_archive_project(uuid, boolean) is 'For the connector: archives one of the member''s projects, or brings an archived one back. For members of the workspace only, never someone with limited access. Nothing in the project is deleted.';
revoke all on function public.connector_archive_project(uuid, boolean) from public, anon;
grant execute on function public.connector_archive_project(uuid, boolean) to authenticated, service_role;
