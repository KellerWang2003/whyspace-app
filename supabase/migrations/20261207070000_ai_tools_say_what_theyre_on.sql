-- AI tools in Who's on what (Keller, Dec 7 2026).
--
-- Who's on what read public.activity, and nothing real wrote it: only the seed's examples showed.
-- Now the connector writes it. An AI tool says what it's working on in a project with working_on,
-- and every time it reads or saves something there it keeps that showing. A row shows while
-- live_until is ahead: 30 minutes after a tool says what it's on, 15 after it reads or saves, and
-- it ends when the tool says it's done. Everyone in the project sees it, as they already see the
-- table's rows. Rows with no live_until never end, like the seed's examples.
--
-- One row per person, tool and thread (no thread counts as one), so a tool working in two threads
-- shows twice, and saying what it's on again in the same thread changes that row.

alter table public.activity add column live_until timestamptz;
comment on column public.activity.live_until is 'Until when it shows as working now. The connector moves it on each time the AI tool works there. Empty: it has no end, like the seed''s examples.';

create index activity_tool_row_idx on public.activity (project_id, profile_id, tool, thread_id)
  where live_until is not null;

-- The one place the connector's rows are written. p_said: the tool said what it's on (working_on),
-- so its words, thread and doc replace what the row had. Otherwise it's a read or a save:
--   p_wrote with a thread or a doc: the row for that thread shows for 15 more minutes, starting one
--     with p_doing when none is showing there.
--   a read, or a write with neither: whichever row of this tool's is showing in the project shows
--     for 15 more minutes, and nothing new starts.
-- Returns the row, or null when nothing was written.
create function private.note_tool_work(
  p_project_id uuid,
  p_profile_id uuid,
  p_tool text,
  p_thread_id uuid,
  p_artifact_id uuid,
  p_doing text,
  p_said boolean,
  p_wrote boolean,
  p_done boolean
) returns public.activity
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_tool text := coalesce(nullif(left(btrim(coalesce(p_tool, '')), 40), ''), 'AI tool');
  v_doing text := nullif(left(btrim(regexp_replace(coalesce(p_doing, ''), '\s+', ' ', 'g')), 120), '');
  v_thread uuid;
  v_artifact uuid;
  v_doc_thread uuid;
  v_minutes int := case when p_said then 30 else 15 end;
  v_row public.activity;
begin
  if p_project_id is null or p_profile_id is null
     or not private.in_project(p_project_id, p_profile_id) then
    return null;
  end if;
  -- A thread or doc from another project counts as none.
  select t.id into v_thread from public.threads t
  where t.id = p_thread_id and t.project_id = p_project_id;
  -- A doc with no thread named goes in its own thread.
  select a.id, a.thread_id into v_artifact, v_doc_thread from public.artifacts a
  where a.id = p_artifact_id and a.project_id = p_project_id;
  if v_thread is null and p_thread_id is null then
    v_thread := v_doc_thread;
  end if;

  -- Two calls at once for the same person and project write one after the other.
  perform pg_advisory_xact_lock(hashtextextended('tool-work:' || p_project_id || ':' || p_profile_id, 0));

  if not p_said and not p_done and not (p_wrote and (v_thread is not null or v_artifact is not null)) then
    -- Keep what's showing showing.
    update public.activity a
    set live_until = greatest(a.live_until, now() + make_interval(mins => v_minutes))
    where a.id = (
      select x.id from public.activity x
      where x.project_id = p_project_id and x.profile_id = p_profile_id and x.tool = v_tool
        and x.live_until > now()
      order by x.updated_at desc
      limit 1
    )
    returning * into v_row;
    return v_row;
  end if;

  select * into v_row from public.activity x
  where x.project_id = p_project_id and x.profile_id = p_profile_id and x.tool = v_tool
    and x.thread_id is not distinct from v_thread and x.live_until is not null
  order by x.updated_at desc
  limit 1
  for update;

  if p_done then
    if v_row.id is not null and v_row.live_until > now() then
      update public.activity set live_until = now() where id = v_row.id returning * into v_row;
    end if;
    return v_row;
  end if;

  if v_row.id is null then
    insert into public.activity (project_id, profile_id, thread_id, artifact_id, doing, tool, state, live_until)
    values (p_project_id, p_profile_id, v_thread, v_artifact, coalesce(v_doing, 'Working'), v_tool, 'active',
            now() + make_interval(mins => v_minutes))
    returning * into v_row;
    return v_row;
  end if;

  update public.activity a
  set
    -- What the tool said wins. A save keeps the words of a row that's still showing.
    doing = case
      when p_said then coalesce(v_doing, a.doing)
      when a.live_until > now() then a.doing
      else coalesce(v_doing, a.doing)
    end,
    artifact_id = case
      when p_said then v_artifact
      when v_artifact is not null then v_artifact
      when a.live_until > now() then a.artifact_id
      else null
    end,
    tool_doing = null,
    state = 'active',
    started_at = case when a.live_until > now() then a.started_at else now() end,
    live_until = case
      when p_said then now() + make_interval(mins => v_minutes)
      else greatest(a.live_until, now() + make_interval(mins => v_minutes))
    end
  where a.id = v_row.id
  returning * into v_row;
  return v_row;
end;
$$;
comment on function private.note_tool_work(uuid, uuid, text, uuid, uuid, text, boolean, boolean, boolean) is 'Writes what a member''s AI tool is working on in a project, for Who''s on what. Nothing for a project they aren''t in.';
revoke all on function private.note_tool_work(uuid, uuid, text, uuid, uuid, text, boolean, boolean, boolean) from public, anon;
grant execute on function private.note_tool_work(uuid, uuid, text, uuid, uuid, text, boolean, boolean, boolean) to authenticated, service_role;

-- The connector, after each read or save in a project: the project is active for the member
-- (project_work, like connector_touch_project), and what's showing in Who's on what keeps showing.
-- It never refuses: when something can't be noted, nothing is.
create function public.connector_note_work(
  p_project_id uuid,
  p_thread_id uuid default null,
  p_artifact_id uuid default null,
  p_doing text default null,
  p_wrote boolean default false
) returns void
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_tool text;
  v_me uuid;
begin
  select o_tool, o_profile into v_tool, v_me from private.connector_enter();
  perform private.note_work(p_project_id, v_me, v_tool);
  perform private.note_tool_work(p_project_id, v_me, v_tool, p_thread_id, p_artifact_id, p_doing,
                                 false, coalesce(p_wrote, false), false);
end;
$$;
comment on function public.connector_note_work(uuid, uuid, uuid, text, boolean) is 'The connector notes that the member''s AI tool read or saved something in a project: it''s active for them, and what Who''s on what shows for the tool keeps showing.';
revoke all on function public.connector_note_work(uuid, uuid, uuid, text, boolean) from public, anon;
grant execute on function public.connector_note_work(uuid, uuid, uuid, text, boolean) to authenticated, service_role;

-- The connector's working_on: the tool says what it's working on, or that it's done.
create function public.connector_working_on(
  p_project_id uuid,
  p_what text default null,
  p_thread_id uuid default null,
  p_artifact_id uuid default null,
  p_done boolean default false
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_tool text;
  v_me uuid;
  v_done boolean := coalesce(p_done, false);
  v_what text := nullif(left(btrim(regexp_replace(coalesce(p_what, ''), '\s+', ' ', 'g')), 120), '');
  v_project text;
  v_thread text;
  v_row public.activity;
begin
  select o_tool, o_profile into v_tool, v_me from private.connector_enter();
  select p.name into v_project from public.projects p
  where p.id = p_project_id and private.in_project(p.id, v_me);
  if v_project is null then
    raise exception 'That project isn''t one of this person''s. Use a project_id from list_projects.' using errcode = 'P0001';
  end if;
  if p_thread_id is not null then
    select t.name into v_thread from public.threads t
    where t.id = p_thread_id and t.project_id = p_project_id;
    if v_thread is null then
      raise exception 'That thread isn''t in this project. Use a thread_id from its threads in list_projects.' using errcode = 'P0001';
    end if;
  end if;
  if p_artifact_id is not null and not exists (
    select 1 from public.artifacts a where a.id = p_artifact_id and a.project_id = p_project_id
  ) then
    raise exception 'That doc isn''t in this project. Use an artifact_id from find_artifacts.' using errcode = 'P0001';
  end if;
  if not v_done and v_what is null then
    raise exception 'Say what you''re working on in a few words, like "Launch video storyboard".' using errcode = '22023';
  end if;

  perform private.note_work(p_project_id, v_me, v_tool);
  v_row := private.note_tool_work(p_project_id, v_me, v_tool, p_thread_id, p_artifact_id, v_what,
                                  not v_done, false, v_done);
  if v_row.thread_id is not null and v_thread is null then
    select t.name into v_thread from public.threads t where t.id = v_row.thread_id;
  end if;

  return jsonb_strip_nulls(jsonb_build_object(
    'did', case when v_done then 'done' else 'showing' end,
    'project', v_project,
    'project_id', p_project_id,
    'thread', v_thread,
    'thread_id', v_row.thread_id,
    'what', case when v_done then null else v_row.doing end,
    'artifact_id', case when v_done then null else v_row.artifact_id end,
    'until', case when v_done then null else v_row.live_until end,
    'tool', coalesce(v_row.tool, v_tool)
  ));
end;
$$;
comment on function public.connector_working_on(uuid, text, uuid, uuid, boolean) is 'The connector''s working_on: the member''s AI tool says what it''s working on in a project, and everyone in it sees that in Who''s on what for 30 minutes, or until it says it''s done.';
revoke all on function public.connector_working_on(uuid, text, uuid, uuid, boolean) from public, anon;
grant execute on function public.connector_working_on(uuid, text, uuid, uuid, boolean) to authenticated, service_role;
