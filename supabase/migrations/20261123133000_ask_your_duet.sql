-- Ask your Duet: real answers, written by Claude from the decisions and docs the person can see.
--
-- 1. What an answer saves: how sure the Duet was, the row of the usage log that wrote it (so a bad
--    answer can be traced to its model and prompt), and, for a doc it cites, the version it read.
-- 2. duet_record: what the Duet reads before it answers. The projects, decisions and docs a person
--    can see in one workspace. Decisions and docs are described by the same functions that describe
--    them to connected AI tools, so a decision's mark is worked out in one place.
-- 3. duet_doc: one doc with its newest text, for the Duet's one tool.
-- 4. duet_save_answer: saves a question and its answer together, so a chat never keeps a question
--    whose answer failed.
--
-- All three functions run as the person asking, under their own access rules. An AI tool's token
-- can't call them: it only reaches the connector's own functions.

-- What an answer saves ------------------------------------------------------------------

alter table public.duet_messages
  add column sure public.duet_sure,
  add column usage_id uuid references public.ai_usage (id) on delete set null,
  add constraint duet_messages_sure_is_the_duets check (sure is null or role = 'duet');
comment on column public.duet_messages.sure is 'How sure the Duet was of this answer. Empty when nothing covered the question, and on lines the app wrote itself.';
comment on column public.duet_messages.usage_id is 'The row of the usage log for the call to Claude that wrote this answer: its model, its prompt version and its cost. Empty on lines the app wrote itself.';
create index duet_messages_usage_idx on public.duet_messages (usage_id);

alter table public.duet_message_refs
  add column version integer,
  add constraint duet_message_refs_version_of_a_doc
    check (version is null or (artifact_id is not null and version >= 1));
comment on column public.duet_message_refs.version is 'For a doc kept in Whyspace: the version the Duet read when it answered.';

-- What the Duet reads -------------------------------------------------------------------

create function public.duet_record(p_workspace_id uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'projects', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'id', p.id,
               'name', p.name,
               'about', nullif(btrim(p.brief), ''),
               'archived', case when p.archived_at is not null then true end,
               'threads', (
                 select jsonb_agg(t.name order by t.position, t.created_at, t.id)
                 from public.threads t
                 where t.project_id = p.id and t.archived_at is null
               )
             )) order by p.created_at, p.id)
      from public.projects p
      where p.workspace_id = p_workspace_id
    ), '[]'::jsonb),
    'decisions', coalesce((
      select jsonb_agg(
               private.decision_for_tools(d) || jsonb_strip_nulls(jsonb_build_object(
                 'decide_by', d.decide_by,
                 'replaces', (
                   select jsonb_build_object('id', o.id, 'title', o.title)
                   from public.decisions o
                   where o.id = d.replaces_id
                 ),
                 'builds_on', (
                   select jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title) order by l.created_at, f.id)
                   from public.decision_links l
                   join public.decisions f on f.id = l.follows_id
                   where l.decision_id = d.id and f.withdrawn_at is null
                 ),
                 'options', (
                   select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                            'title', o.title,
                            'why_not', nullif(btrim(o.why_not), '')
                          )) order by o.position, o.created_at, o.id)
                   from public.decision_options o
                   where o.decision_id = d.id
                 ),
                 'sources', (
                   select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                            'kind', s.kind,
                            'label', s.label,
                            'tool', s.tool,
                            'quote', nullif(btrim(s.quote), '')
                          )) order by s.created_at, s.id)
                   from public.decision_sources s
                   where s.decision_id = d.id
                 ),
                 'clashes_with', (
                   select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                            'id', w.id,
                            'title', w.title,
                            'note', nullif(btrim(c.note), '')
                          )) order by c.created_at, c.id)
                   from public.clashes c
                   join public.decisions w on w.id = c.clashes_with_id
                   where c.decision_id = d.id and c.state = 'open'
                 )
               ))
               order by d.created_at, d.id
             )
      from public.decisions d
      join public.projects p on p.id = d.project_id
      where p.workspace_id = p_workspace_id and d.withdrawn_at is null
    ), '[]'::jsonb),
    'docs', coalesce((
      select jsonb_agg(private.artifact_for_tools(a, false) - 'versions' order by a.created_at, a.id)
      from public.artifacts a
      join public.projects p on p.id = a.project_id
      where p.workspace_id = p_workspace_id
    ), '[]'::jsonb)
  )
$$;
comment on function public.duet_record(uuid) is 'What a person''s Duet reads before it answers: the projects, decisions and docs they can see in a workspace, oldest first, so a new one is added at the end. A decision comes with its mark, who decided it, the options not taken, where it came from, what it builds on, replaces and clashes with. A doc comes with where it lives and, when Whyspace keeps it, its newest version''s number.';

create function public.duet_doc(p_artifact_id uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select private.artifact_for_tools(a, true) - 'versions'
  from public.artifacts a
  where a.id = p_artifact_id
$$;
comment on function public.duet_doc(uuid) is 'One doc as a person''s Duet opens it: its name, where it lives and, when Whyspace keeps it, its newest text with that version''s number. Nothing when they can''t see it.';

-- Saving an answer ----------------------------------------------------------------------

create function public.duet_save_answer(
  p_workspace_id uuid,
  p_chat_id uuid,
  p_question text,
  p_answer text,
  p_sure public.duet_sure default null,
  p_refs jsonb default '[]'::jsonb,
  p_usage_id uuid default null,
  p_asked_at timestamptz default null
) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_chat uuid := p_chat_id;
  v_now timestamptz := clock_timestamp();
  v_asked timestamptz;
  v_question uuid;
  v_answer uuid;
begin
  if private.my_profile_id() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if v_chat is null then
    insert into public.duet_chats (workspace_id, title) values (p_workspace_id, null)
      returning id into v_chat;
  elsif not exists (
    select 1 from public.duet_chats c where c.id = v_chat and c.workspace_id = p_workspace_id
  ) then
    raise exception 'That chat isn''t here anymore.' using errcode = 'P0002';
  end if;

  -- The question comes before its answer, at the time it was asked, give or take: never after
  -- the answer and never long before it.
  v_asked := least(
    greatest(coalesce(p_asked_at, v_now), v_now - interval '10 minutes'),
    v_now - interval '1 millisecond'
  );
  insert into public.duet_messages (chat_id, role, body, created_at)
    values (v_chat, 'member', btrim(p_question), v_asked)
    returning id into v_question;
  insert into public.duet_messages (chat_id, role, body, sure, usage_id, created_at)
    values (v_chat, 'duet', btrim(p_answer), p_sure, p_usage_id, v_now)
    returning id into v_answer;

  -- What the answer cites, in order. Only what the person can see is kept.
  insert into public.duet_message_refs (message_id, decision_id, artifact_id, version, position)
  select v_answer, x.decision_id, x.artifact_id,
         case when x.artifact_id is not null and x.version >= 1 then x.version end,
         (row_number() over (order by x.ord))::integer - 1
  from (
    select (r.value ->> 'decision_id')::uuid as decision_id,
           (r.value ->> 'artifact_id')::uuid as artifact_id,
           (r.value ->> 'version')::integer as version,
           r.ord
    from jsonb_array_elements(
           case when jsonb_typeof(p_refs) = 'array' then p_refs else '[]'::jsonb end
         ) with ordinality as r (value, ord)
  ) x
  where num_nonnulls(x.decision_id, x.artifact_id) = 1
    and (x.decision_id is null or exists (select 1 from public.decisions d where d.id = x.decision_id))
    and (x.artifact_id is null or exists (select 1 from public.artifacts a where a.id = x.artifact_id))
  order by x.ord
  limit 20;

  update public.duet_chats set updated_at = v_now where id = v_chat;
  return jsonb_build_object('chat_id', v_chat, 'question_id', v_question, 'answer_id', v_answer);
end;
$$;
comment on function public.duet_save_answer(uuid, uuid, text, text, public.duet_sure, jsonb, uuid, timestamptz) is 'Saves a question to your Duet and its answer together, in the chat given or in a new one, with how sure the Duet was, what it cites and the usage row that wrote it. Answers the chat''s id and both messages'' ids.';

revoke all on function public.duet_record(uuid) from public, anon;
revoke all on function public.duet_doc(uuid) from public, anon;
revoke all on function public.duet_save_answer(uuid, uuid, text, text, public.duet_sure, jsonb, uuid, timestamptz) from public, anon;
grant execute on function public.duet_record(uuid) to authenticated, service_role;
grant execute on function public.duet_doc(uuid) to authenticated, service_role;
grant execute on function public.duet_save_answer(uuid, uuid, text, text, public.duet_sure, jsonb, uuid, timestamptz) to authenticated, service_role;
