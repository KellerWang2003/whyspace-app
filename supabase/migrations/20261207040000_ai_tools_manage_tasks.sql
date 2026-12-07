-- AI tools manage tasks (Dec 7 2026).
-- A connected AI tool can find a project's tasks, read one with its comments, add one,
-- and change one the way anyone in the project can in Whyspace: its title, description,
-- thread and due date, who it's on, To do, In progress or Done, and a comment. Nothing is
-- deleted, and no table or row changes here: five functions are added, and the access
-- rules on tasks (the knots tables) decide everything as before. Limited access included,
-- anyone in a project can add and change its tasks, as in Whyspace.
--
-- People are named, never sent as ids: a full name, a first name or an email of someone in
-- the project, or "me". In the database a task is still a knot, and Done is still tied.

-- A task as the connector sends it -------------------------------------------------------------

create function private.task_status(p_state public.knot_state) returns text
language sql immutable set search_path = ''
as $$
  select case p_state when 'open' then 'to_do' when 'in_progress' then 'in_progress' else 'done' end
$$;
comment on function private.task_status(public.knot_state) is 'A task''s state in the words an AI tool reads: to_do, in_progress or done (tied in the database).';

create function private.task_for_tools(p_task public.knots) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p_task.id,
    'title', p_task.title,
    'status', private.task_status(p_task.state),
    'project', (select p.name from public.projects p where p.id = p_task.project_id),
    'project_id', p_task.project_id,
    'thread', (select t.name from public.threads t where t.id = p_task.thread_id),
    'thread_id', p_task.thread_id,
    'description', nullif(btrim(p_task.description), ''),
    -- Who it's on comes first, then everyone else on it, in the order they joined.
    'assignees', (
      select jsonb_agg(pr.name order by on_it.n, on_it.added_at)
      from (
        select p_task.assignee_id as profile_id, 0 as n, null::timestamptz as added_at
        where p_task.assignee_id is not null
        union all
        select a.profile_id, 1, a.added_at
        from public.knot_assignees a
        where a.knot_id = p_task.id and a.profile_id is distinct from p_task.assignee_id
      ) on_it
      join public.profiles pr on pr.id = on_it.profile_id
    ),
    'due_on', to_char(p_task.due_on, 'YYYY-MM-DD'),
    'done_on', to_char(p_task.tied_at, 'YYYY-MM-DD'),
    'from_decision', (
      select jsonb_build_object('id', d.id, 'title', d.title)
      from public.decisions d
      where d.id = p_task.decision_id and d.withdrawn_at is null
    ),
    'added_by', (select pr.name from public.profiles pr where pr.id = p_task.created_by),
    'added_on', to_char(p_task.created_at, 'YYYY-MM-DD')
  ))
$$;
comment on function private.task_for_tools(public.knots) is 'A task as the connector sends it: its title, status, project and thread, description, who it''s on by name, due date, when it was done, the decision it came from, and who added it.';

-- Finding a person by name -------------------------------------------------------------------------
-- One of the people given (p_among), named by an AI tool: "me", their email, their full name,
-- or their first name when only one of them has it. It says who it could be when it can't tell.

create function private.task_person(
  p_name text,
  p_among uuid[],
  p_me uuid,
  p_where text
) returns uuid
language plpgsql stable set search_path = ''
as $$
declare
  v_name text := lower(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')));
  v_found uuid[];
  v_names text;
begin
  if v_name = '' then
    raise exception 'Name each person, or send me for the person you''re chatting with.' using errcode = '22023';
  end if;
  if v_name in ('me', 'myself', 'i') then
    if p_me = any (p_among) then
      return p_me;
    end if;
    raise exception 'You aren''t %.', p_where using errcode = '22023';
  end if;

  select array_agg(pr.id) into v_found
  from public.profiles pr
  where pr.id = any (p_among) and (lower(pr.email) = v_name or lower(btrim(pr.name)) = v_name);
  if coalesce(cardinality(v_found), 0) = 0 then
    select array_agg(pr.id) into v_found
    from public.profiles pr
    where pr.id = any (p_among) and lower(split_part(btrim(pr.name), ' ', 1)) = v_name;
  end if;

  if cardinality(v_found) = 1 then
    return v_found[1];
  end if;
  if cardinality(v_found) > 1 then
    select string_agg(pr.name, ', ' order by pr.name) into v_names
    from public.profiles pr where pr.id = any (v_found);
    raise exception 'More than one person % goes by %: %. Send the full name.', p_where, btrim(p_name), v_names
      using errcode = '22023';
  end if;
  select string_agg(listed.name, ', ' order by listed.name) into v_names
  from (select pr.name from public.profiles pr where pr.id = any (p_among) order by pr.name limit 30) listed;
  raise exception 'Nobody % goes by %.%', p_where, btrim(p_name),
    case when v_names is null then '' else ' People ' || p_where || ': ' || v_names || '.' end
    using errcode = '22023';
end;
$$;
comment on function private.task_person(text, uuid[], uuid, text) is 'One of the given people, named by an AI tool: me, an email, a full name, or a first name only one of them has. When it can''t tell, it says who they are.';

-- Finding tasks ---------------------------------------------------------------------------------------
-- Like a project's Tasks page, across every project the member is in, or one project or
-- thread. Open tasks by default (To do and In progress), soonest due first. With words, the
-- tasks whose title or description has the most of them. With a person, the tasks they're on.

create function public.connector_find_tasks(
  p_query text default null,
  p_project_id uuid default null,
  p_thread_id uuid default null,
  p_assignee text default null,
  p_status text default null,
  p_due_by date default null,
  p_limit integer default 15
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
  v_limit integer := least(greatest(coalesce(p_limit, 15), 1), 50);
  v_status text := lower(btrim(coalesce(p_status, 'open')));
  v_who text := lower(btrim(regexp_replace(coalesce(p_assignee, ''), '\s+', ' ', 'g')));
  v_person uuid;
  v_nobody boolean := false;
  v_terms tsquery[];
  v_found jsonb;
begin
  select * into v_client, v_tool, v_me from private.connector_enter();

  if v_status not in ('open', 'to_do', 'in_progress', 'done', 'all') then
    raise exception 'Send status as open, to_do, in_progress, done or all.' using errcode = '22023';
  end if;
  if p_project_id is not null and not exists (select 1 from public.projects p where p.id = p_project_id) then
    raise exception 'That project isn''t one of yours.' using errcode = '42501';
  end if;
  if p_thread_id is not null and not exists (
    select 1 from public.threads t
    where t.id = p_thread_id and (p_project_id is null or t.project_id = p_project_id)
  ) then
    raise exception 'That thread isn''t in one of your projects.' using errcode = '42501';
  end if;

  -- Whose tasks: me, nobody's, or someone named. In one project, the name has to be someone
  -- in it; across projects, anyone they share a project with who goes by it.
  if v_who in ('nobody', 'no one', 'none', 'unassigned') then
    v_nobody := true;
  elsif v_who <> '' and p_project_id is not null then
    v_person := private.task_person(
      p_assignee,
      array(select m.profile_id from public.project_members m where m.project_id = p_project_id),
      v_me,
      'in ' || (select p.name from public.projects p where p.id = p_project_id)
    );
  elsif v_who <> '' then
    v_person := private.task_person(
      p_assignee,
      array(select distinct m.profile_id from public.project_members m
            join public.projects p on p.id = m.project_id where p.archived_at is null),
      v_me,
      'in your projects'
    );
  end if;

  select array_agg(term) into v_terms from private.search_terms(p_query) as term;

  select coalesce(jsonb_agg(private.task_for_tools(k) order by f.score desc, f.rank, f.due, f.newest desc), '[]'::jsonb)
  into v_found
  from (
    select k.id,
           coalesce((select count(*) from unnest(v_terms) as t(term) where k.search @@ t.term), 0) as score,
           case k.state when 'in_progress' then 0 when 'open' then 1 else 2 end as rank,
           case when k.state = 'tied' then null else coalesce(k.due_on, 'infinity'::date) end as due,
           coalesce(k.tied_at, k.created_at) as newest
    from public.knots k
    join public.projects p on p.id = k.project_id
    where p.archived_at is null
      and (p_project_id is null or k.project_id = p_project_id)
      and (p_thread_id is null or k.thread_id = p_thread_id)
      and case v_status
            when 'open' then k.state <> 'tied'
            when 'to_do' then k.state = 'open'
            when 'in_progress' then k.state = 'in_progress'
            when 'done' then k.state = 'tied'
            else true
          end
      and (p_due_by is null or k.due_on <= p_due_by)
      and (not v_nobody or (k.assignee_id is null
           and not exists (select 1 from public.knot_assignees a where a.knot_id = k.id)))
      and (v_person is null or k.assignee_id = v_person
           or exists (select 1 from public.knot_assignees a where a.knot_id = k.id and a.profile_id = v_person))
      and (v_terms is null or exists (select 1 from unnest(v_terms) as t(term) where k.search @@ t.term))
    order by 2 desc, 3, 4, 5 desc
    limit v_limit
  ) f
  join public.knots k on k.id = f.id;

  return jsonb_build_object('tasks', v_found);
end;
$$;
comment on function public.connector_find_tasks(text, uuid, uuid, text, text, date, integer) is 'For the connector: the member''s tasks, in one project or thread or across all of them, open ones by default, soonest due first. Words, a person (me, nobody or a name), a status and a due date narrow it. Archived projects are left out.';
revoke all on function public.connector_find_tasks(text, uuid, uuid, text, text, date, integer) from public, anon;
grant execute on function public.connector_find_tasks(text, uuid, uuid, text, text, date, integer) to authenticated, service_role;

-- One task in full ----------------------------------------------------------------------------------

create function public.connector_task(p_task_id uuid) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_task public.knots;
begin
  perform private.connector_enter();

  select k.* into v_task from public.knots k where k.id = p_task_id;
  if not found then
    raise exception 'That task isn''t in one of your projects.' using errcode = '42501';
  end if;

  return private.task_for_tools(v_task) || jsonb_strip_nulls(jsonb_build_object(
    'comments', (
      select jsonb_agg(jsonb_build_object(
               'by', pr.name, 'on', to_char(c.created_at, 'YYYY-MM-DD'), 'text', c.body) order by c.created_at)
      from public.knot_comments c
      join public.profiles pr on pr.id = c.author_id
      where c.knot_id = v_task.id
    ),
    'came_from', (
      select jsonb_agg(item order by kind, title)
      from (
        select 'decision' as kind, d.title, jsonb_build_object('kind', 'decision', 'id', d.id, 'title', d.title) as item
        from public.knot_links l join public.decisions d on d.id = l.decision_id
        where l.knot_id = v_task.id and d.withdrawn_at is null
        union all
        select 'doc', a.name, jsonb_build_object('kind', 'doc', 'id', a.id, 'title', a.name)
        from public.knot_links l join public.artifacts a on a.id = l.artifact_id
        where l.knot_id = v_task.id and a.archived_at is null
      ) linked
    ),
    'start_with', case when v_task.prompt is not null then
      jsonb_strip_nulls(jsonb_build_object('tool', v_task.tool, 'prompt', v_task.prompt)) end
  ));
end;
$$;
comment on function public.connector_task(uuid) is 'For the connector: one of the member''s tasks in full, with its comments, the decisions and docs it came from, and its ready prompt when it has one.';
revoke all on function public.connector_task(uuid) from public, anon;
grant execute on function public.connector_task(uuid) to authenticated, service_role;

-- Adding a task ---------------------------------------------------------------------------------------
-- Like New task in Whyspace: anyone in the project can add one, limited access included. It's
-- on the member unless the tool names other people, or sends nobody. The same title still open
-- in the same place comes back instead of a second one. Not in an archived project or thread.

create function public.connector_create_task(
  p_project_id uuid,
  p_title text,
  p_thread_id uuid default null,
  p_description text default null,
  p_assignees text[] default null,
  p_due_on date default null,
  p_decision_id uuid default null
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
  v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_project public.projects;
  v_thread public.threads;
  v_members uuid[];
  v_people uuid[] := '{}';
  v_person uuid;
  v_name text;
  v_found public.knots;
begin
  select * into v_client, v_tool, v_me from private.connector_enter();
  if v_me is null then
    raise exception 'You aren''t in a workspace yet. Create or join one in Whyspace first.' using errcode = '42501';
  end if;

  if v_title = '' then
    raise exception 'A task needs a title.' using errcode = '22023';
  end if;
  if char_length(v_title) > 200 then
    raise exception 'Keep the title under 200 characters, and put the rest in the description.' using errcode = '22023';
  end if;
  if char_length(v_description) > 1000 then
    raise exception 'Keep the description under 1,000 characters.' using errcode = '22023';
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
  if p_thread_id is not null then
    select t.* into v_thread from public.threads t where t.id = p_thread_id and t.project_id = v_project.id;
    if not found then
      raise exception 'That thread isn''t in this project. Use a thread_id from its threads in list_projects.'
        using errcode = '22023';
    end if;
    if v_thread.archived_at is not null then
      raise exception 'That thread is archived. Restore it first, with archive_thread and restore, or pick another.'
        using errcode = '22023';
    end if;
  end if;
  if p_decision_id is not null and not exists (
    select 1 from public.decisions d
    where d.id = p_decision_id and d.project_id = v_project.id and d.withdrawn_at is null
  ) then
    raise exception 'That decision isn''t in this project.' using errcode = '22023';
  end if;

  -- Who it's on: the member when the tool names nobody, else the people it names, in that order.
  v_members := array(select m.profile_id from public.project_members m where m.project_id = v_project.id);
  if p_assignees is null then
    v_people := array[v_me];
  else
    if cardinality(p_assignees) > 10 then
      raise exception 'Put ten people on a task at most.' using errcode = '22023';
    end if;
    foreach v_name in array p_assignees loop
      v_person := private.task_person(v_name, v_members, v_me, 'in ' || v_project.name);
      if not v_person = any (v_people) then
        v_people := v_people || v_person;
      end if;
    end loop;
  end if;

  -- One new task at a time in each project, so the same title sent twice in a row is found
  -- the second time.
  perform pg_advisory_xact_lock(hashtextextended('connector_task:' || v_project.id::text, 0));

  -- Already there and still open, in the same place, whatever its case.
  select k.* into v_found
  from public.knots k
  where k.project_id = v_project.id and k.thread_id is not distinct from p_thread_id
    and k.state <> 'tied' and lower(k.title) = lower(v_title)
  order by k.created_at
  limit 1;
  if found then
    return jsonb_build_object('saved', 'exists', 'task', private.task_for_tools(v_found));
  end if;

  if (select count(*) from public.knots k
      where k.created_by = v_me and k.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'That''s 60 new tasks in an hour. Add the rest in a while.';
  end if;

  insert into public.knots (project_id, thread_id, title, description, assignee_id, due_on, decision_id)
  values (v_project.id, p_thread_id, v_title, v_description, v_people[1], p_due_on, p_decision_id)
  returning * into v_found;

  if cardinality(v_people) > 1 then
    insert into public.knot_assignees (knot_id, project_id, profile_id)
    select v_found.id, v_project.id, person
    from unnest(v_people[2:]) as person;
  end if;

  return jsonb_build_object('saved', 'new', 'task', private.task_for_tools(v_found));
end;
$$;
comment on function public.connector_create_task(uuid, text, uuid, text, text[], date, uuid) is 'For the connector: adds a task to one of the member''s projects, as New task does in Whyspace, on the member unless the tool names who it''s on. Anyone in the project can. The same title still open in the same place comes back instead of a second one.';
revoke all on function public.connector_create_task(uuid, text, uuid, text, text[], date, uuid) from public, anon;
grant execute on function public.connector_create_task(uuid, text, uuid, text, text[], date, uuid) to authenticated, service_role;

-- Changing a task -------------------------------------------------------------------------------------
-- Like the task window in Whyspace: anyone in the project can change a task's title,
-- description, thread and due date, put people on it or take them off, move it between To do,
-- In progress and Done, and comment on it. What the tool leaves out stays as it is. An empty
-- description, or a due date of none, clears it. Not in an archived project.
--
-- Who it's on stays the same while they're still on it. Taken off, it moves to the first person
-- still on it who is in the project, as the task window does.

create function public.connector_update_task(
  p_task_id uuid,
  p_title text default null,
  p_description text default null,
  p_status text default null,
  p_due_on text default null,
  p_assign text[] default null,
  p_unassign text[] default null,
  p_thread_id uuid default null,
  p_comment text default null
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
  v_task public.knots;
  v_project public.projects;
  v_thread public.threads;
  v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  v_status text := lower(btrim(coalesce(p_status, '')));
  v_state public.knot_state;
  v_due_text text := lower(btrim(coalesce(p_due_on, '')));
  v_due date;
  v_comment text := btrim(coalesce(p_comment, ''));
  v_members uuid[];
  v_had uuid[];
  v_people uuid[];
  v_owner uuid;
  v_person uuid;
  v_name text;
  v_changed text[] := '{}';
begin
  select * into v_client, v_tool, v_me from private.connector_enter();
  if v_me is null then
    raise exception 'You aren''t in a workspace yet. Create or join one in Whyspace first.' using errcode = '42501';
  end if;

  -- The access rules show only the tasks of projects the member is in.
  select k.* into v_task from public.knots k where k.id = p_task_id;
  if not found then
    raise exception 'That task isn''t in one of your projects.' using errcode = '42501';
  end if;
  select p.* into v_project from public.projects p where p.id = v_task.project_id;
  if v_project.archived_at is not null then
    raise exception 'That task''s project is archived. Bring the project back first, with archive_project and bring_back.'
      using errcode = '22023';
  end if;

  -- Check everything first, so a change happens whole or not at all.
  if p_title is not null and v_title = '' then
    raise exception 'A task needs a title. Leave title out to keep it.' using errcode = '22023';
  end if;
  if char_length(v_title) > 200 then
    raise exception 'Keep the title under 200 characters, and put the rest in the description.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_description, ''))) > 1000 then
    raise exception 'Keep the description under 1,000 characters.' using errcode = '22023';
  end if;
  if v_status <> '' then
    v_state := case v_status when 'to_do' then 'open' when 'in_progress' then 'in_progress' when 'done' then 'tied' end;
    if v_state is null then
      raise exception 'Send status as to_do, in_progress or done.' using errcode = '22023';
    end if;
  end if;
  if p_due_on is not null and v_due_text not in ('', 'none') then
    if v_due_text !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Send the due date as YYYY-MM-DD, like 2026-12-18, or none to clear it.' using errcode = '22023';
    end if;
    begin
      v_due := v_due_text::date;
    exception when others then
      raise exception 'Send the due date as YYYY-MM-DD, like 2026-12-18, or none to clear it.' using errcode = '22023';
    end;
  end if;
  if char_length(v_comment) > 2000 then
    raise exception 'Keep the comment under 2,000 characters.' using errcode = '22023';
  end if;
  if p_thread_id is not null then
    select t.* into v_thread from public.threads t where t.id = p_thread_id and t.project_id = v_task.project_id;
    if not found then
      raise exception 'That thread isn''t in this task''s project. Use a thread_id from its threads in list_projects.'
        using errcode = '22023';
    end if;
    if v_thread.archived_at is not null and p_thread_id is distinct from v_task.thread_id then
      raise exception 'That thread is archived. Restore it first, with archive_thread and restore, or pick another.'
        using errcode = '22023';
    end if;
  end if;

  -- Who it's on now: the person it's on first, then the rest in the order they joined.
  v_had := array(
    select on_it.profile_id from (
      select v_task.assignee_id as profile_id, 0 as n, null::timestamptz as added_at where v_task.assignee_id is not null
      union all
      select a.profile_id, 1, a.added_at from public.knot_assignees a
      where a.knot_id = v_task.id and a.profile_id is distinct from v_task.assignee_id
    ) on_it order by on_it.n, on_it.added_at
  );
  v_people := v_had;
  if p_unassign is not null then
    foreach v_name in array p_unassign loop
      v_person := private.task_person(v_name, v_had, v_me, 'on this task');
      v_people := array_remove(v_people, v_person);
    end loop;
  end if;
  if p_assign is not null then
    v_members := array(select m.profile_id from public.project_members m where m.project_id = v_task.project_id);
    foreach v_name in array p_assign loop
      v_person := private.task_person(v_name, v_members, v_me, 'in ' || v_project.name);
      if not v_person = any (v_people) then
        v_people := v_people || v_person;
      end if;
    end loop;
  end if;
  if cardinality(v_people) > 10 then
    raise exception 'Put ten people on a task at most.' using errcode = '22023';
  end if;
  v_owner := case
    when v_task.assignee_id = any (v_people) then v_task.assignee_id
    else coalesce(
      (select p from unnest(v_people) with ordinality as u(p, n) where private.in_project(v_task.project_id, p) order by n limit 1),
      v_people[1])
  end;

  -- The task's own fields.
  if p_title is not null and v_title is distinct from v_task.title then
    v_changed := v_changed || 'title'::text;
  end if;
  if p_description is not null and nullif(btrim(p_description), '') is distinct from v_task.description then
    v_changed := v_changed || 'description'::text;
  end if;
  if v_state is not null and v_state is distinct from v_task.state then
    v_changed := v_changed || 'status'::text;
  end if;
  if p_due_on is not null and v_due is distinct from v_task.due_on then
    v_changed := v_changed || 'due_on'::text;
  end if;
  if p_thread_id is not null and p_thread_id is distinct from v_task.thread_id then
    v_changed := v_changed || 'thread'::text;
  end if;
  if v_owner is distinct from v_task.assignee_id
     or (select coalesce(array_agg(x order by x), '{}') from unnest(v_people) x)
        is distinct from (select coalesce(array_agg(x order by x), '{}') from unnest(v_had) x) then
    v_changed := v_changed || 'assignees'::text;
  end if;

  if v_changed && array['title', 'description', 'status', 'due_on', 'thread', 'assignees'] then
    update public.knots k
    set title = case when 'title' = any (v_changed) then v_title else k.title end,
        description = case when 'description' = any (v_changed) then nullif(btrim(p_description), '') else k.description end,
        state = case when 'status' = any (v_changed) then v_state else k.state end,
        due_on = case when 'due_on' = any (v_changed) then v_due else k.due_on end,
        thread_id = case when 'thread' = any (v_changed) then p_thread_id else k.thread_id end,
        assignee_id = v_owner
    where k.id = v_task.id;

    if 'assignees' = any (v_changed) then
      delete from public.knot_assignees a
      where a.knot_id = v_task.id
        and (a.profile_id = v_owner or not (a.profile_id = any (v_people)));
      insert into public.knot_assignees (knot_id, project_id, profile_id)
      select v_task.id, v_task.project_id, person
      from unnest(v_people) with ordinality as u(person, n)
      where person is distinct from v_owner
        and not exists (select 1 from public.knot_assignees a where a.knot_id = v_task.id and a.profile_id = person)
      order by n;
    end if;
  end if;

  if v_comment <> '' then
    insert into public.knot_comments (knot_id, body) values (v_task.id, v_comment);
    v_changed := v_changed || 'comment'::text;
  end if;

  select k.* into v_task from public.knots k where k.id = v_task.id;
  return jsonb_build_object(
    'did', case when cardinality(v_changed) = 0 then 'unchanged' else 'updated' end,
    'changed', to_jsonb(v_changed),
    'task', private.task_for_tools(v_task)
  );
end;
$$;
comment on function public.connector_update_task(uuid, text, text, text, text, text[], text[], uuid, text) is 'For the connector: changes one of the member''s tasks as the task window does in Whyspace: title, description, status, due date, thread, who it''s on, and a comment. Anyone in the project can. What the tool leaves out stays as it is.';
revoke all on function public.connector_update_task(uuid, text, text, text, text, text[], text[], uuid, text) from public, anon;
grant execute on function public.connector_update_task(uuid, text, text, text, text, text[], text[], uuid, text) to authenticated, service_role;
