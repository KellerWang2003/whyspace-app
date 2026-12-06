-- AI tools create and archive threads (Dec 6 2026).
-- A connected AI tool can add a thread to a project, archive one, or restore one, the
-- same way anyone in the project can in Whyspace: a new thread goes at the end with the
-- next color nobody in the project uses yet, and archiving keeps the thread's page and
-- everything in it. Nothing is deleted, and no table or row changes here: three
-- functions are added and the connector's list gains each project's archived threads,
-- so a tool can restore one when its member asks.

-- A thread as the connector sends it ---------------------------------------------------------

create function private.thread_for_tools(p_thread public.threads) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p_thread.id,
    'name', p_thread.name,
    'project', (select p.name from public.projects p where p.id = p_thread.project_id),
    'project_id', p_thread.project_id,
    'about', nullif(btrim(p_thread.intent), ''),
    'archived', case when p_thread.archived_at is not null then true end,
    'archived_on', to_char(p_thread.archived_at, 'YYYY-MM-DD')
  ))
$$;
comment on function private.thread_for_tools(public.threads) is 'A thread as the connector sends it: its name, its project, what it''s for and, when it''s archived, since when.';

-- What the connector lists -------------------------------------------------------------------
-- As before, with each project's archived threads apart from its live ones, so a tool can
-- restore one when its member asks.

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
             ), '[]'::jsonb),
             'archived_threads', (
               select jsonb_agg(
                 jsonb_build_object('id', t.id, 'name', t.name, 'archived_on', to_char(t.archived_at, 'YYYY-MM-DD'))
                 order by t.archived_at desc, t.name)
               from public.threads t
               where t.project_id = p.id and t.archived_at is not null
             )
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
comment on function public.connector_projects() is 'For the connector: the member''s workspaces with their access in each, their projects with each one''s threads and archived threads, so the AI tool picks the right place, and their archived projects apart, latest first.';

-- Adding a thread -------------------------------------------------------------------------------
-- Like the + beside a project's threads in Whyspace: anyone in the project can add one,
-- limited access included. It goes at the end, with the next color nobody in the project
-- uses yet. A thread with the same name in the project comes back instead of a second
-- one, archived or not. Not in an archived project.

create function public.connector_create_thread(
  p_project_id uuid,
  p_name text,
  p_about text default null,
  p_icon text default null
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_about text := nullif(btrim(coalesce(p_about, '')), '');
  v_icon text := nullif(lower(btrim(coalesce(p_icon, ''))), '');
  v_project public.projects;
  v_found public.threads;
  v_color public.thread_color;
begin
  select * into v_client, v_tool, v_me from private.connector_enter();
  if v_me is null then
    raise exception 'You aren''t in a workspace yet. Create or join one in Whyspace first.' using errcode = '42501';
  end if;

  if v_name = '' then
    raise exception 'A thread needs a name.' using errcode = '22023';
  end if;
  if char_length(v_name) > 60 then
    raise exception 'Keep the name under 60 characters.' using errcode = '22023';
  end if;
  if char_length(v_about) > 280 then
    raise exception 'Keep what it''s about under 280 characters.' using errcode = '22023';
  end if;

  -- The access rules show only the projects the member is in.
  select p.* into v_project from public.projects p where p.id = p_project_id;
  if not found then
    raise exception 'That project isn''t one of yours.' using errcode = '42501';
  end if;
  if v_project.archived_at is not null then
    raise exception 'That project is archived. Bring it back first, with archive_project and bring_back.'
      using errcode = '22023';
  end if;

  -- One new thread at a time in each project, so the same name sent twice in a row is
  -- found the second time, and two new threads never take the same place.
  perform pg_advisory_xact_lock(hashtextextended('connector_thread:' || v_project.id::text, 0));

  -- Already there, whatever its case.
  select t.* into v_found
  from public.threads t
  where t.project_id = v_project.id and lower(t.name) = lower(v_name)
  order by t.archived_at is not null, t.created_at
  limit 1;
  if found then
    return jsonb_build_object(
      'saved', case when v_found.archived_at is null then 'exists' else 'archived' end,
      'thread', private.thread_for_tools(v_found)
    );
  end if;

  if (select count(*) from public.threads t
      where t.created_by = v_me and t.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'That''s 20 new threads in an hour. Add a thread when the work needs one.';
  end if;

  -- An icon the app has, when the tool picked one. Otherwise a hash, like a new thread in Whyspace.
  if v_icon is null or v_icon <> all (array[
    'hash', 'flask', 'messages', 'bulb', 'palette', 'pen', 'phone', 'code', 'wrench', 'megaphone',
    'film', 'camera', 'music', 'mic', 'presentation', 'book', 'users', 'chart', 'target', 'rocket',
    'calendar', 'globe', 'sparkles', 'heart'
  ]) then
    v_icon := 'hash';
  end if;

  -- The next color nobody in the project uses yet, in the app's order, else the first.
  select c into v_color
  from unnest(enum_range(null::public.thread_color)) with ordinality as e(c, n)
  where not exists (
    select 1 from public.threads t
    where t.project_id = v_project.id and t.archived_at is null and t.color = e.c
  )
  order by e.n
  limit 1;

  begin
    insert into public.threads (project_id, name, color, icon, intent, position)
    values (
      v_project.id, v_name, coalesce(v_color, 'orange'), v_icon, v_about,
      (select coalesce(max(t.position) + 1, 0) from public.threads t where t.project_id = v_project.id)
    )
    returning * into v_found;
  exception when unique_violation then
    -- Someone added it in Whyspace at the same moment.
    select t.* into v_found from public.threads t
    where t.project_id = v_project.id and t.name = v_name;
    return jsonb_build_object(
      'saved', case when v_found.archived_at is null then 'exists' else 'archived' end,
      'thread', private.thread_for_tools(v_found)
    );
  end;

  return jsonb_build_object('saved', 'new', 'thread', private.thread_for_tools(v_found));
end;
$$;
comment on function public.connector_create_thread(uuid, text, text, text) is 'For the connector: adds a thread at the end of one of the member''s projects, as the + beside its threads does in Whyspace. Anyone in the project can. A thread with the same name in that project comes back instead of a second one.';
revoke all on function public.connector_create_thread(uuid, text, text, text) from public, anon;
grant execute on function public.connector_create_thread(uuid, text, text, text) to authenticated, service_role;

-- Archiving, and restoring ------------------------------------------------------------------------
-- Like Archive and Restore in a thread's menu: the thread leaves the sidebar and Home's
-- list, and its page and everything in it stay. Anyone in the project can. Not in an
-- archived project, where everything stays as it is until the project is brought back.

create function public.connector_archive_thread(
  p_thread_id uuid,
  p_restore boolean default false
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
  v_back boolean := coalesce(p_restore, false);
  v_thread public.threads;
begin
  select * into v_client, v_tool, v_me from private.connector_enter();
  if v_me is null then
    raise exception 'You aren''t in a workspace yet. Create or join one in Whyspace first.' using errcode = '42501';
  end if;

  -- The access rules show only the threads of projects the member is in.
  select t.* into v_thread from public.threads t where t.id = p_thread_id;
  if not found then
    raise exception 'That thread isn''t in one of your projects.' using errcode = '42501';
  end if;
  if exists (select 1 from public.projects p where p.id = v_thread.project_id and p.archived_at is not null) then
    raise exception 'That thread''s project is archived. Bring the project back first, with archive_project and bring_back.'
      using errcode = '22023';
  end if;

  -- Already as asked.
  if (v_thread.archived_at is not null) = not v_back then
    return jsonb_build_object('did', 'unchanged', 'thread', private.thread_for_tools(v_thread));
  end if;

  update public.threads t
  set archived_at = case when v_back then null else now() end
  where t.id = v_thread.id
  returning t.* into v_thread;

  return jsonb_build_object(
    'did', case when v_back then 'restored' else 'archived' end,
    'thread', private.thread_for_tools(v_thread)
  );
end;
$$;
comment on function public.connector_archive_thread(uuid, boolean) is 'For the connector: archives a thread in one of the member''s projects, or restores an archived one. Anyone in the project can. Nothing in the thread is deleted.';
revoke all on function public.connector_archive_thread(uuid, boolean) from public, anon;
grant execute on function public.connector_archive_thread(uuid, boolean) to authenticated, service_role;
