-- Tell your Bobbin what you decided (Keller, Dec 8 2026, UX audit fix 3: "Bobbin logs a decision right
-- away, no tap to confirm").
--
-- Alone, there was no way to write a decision down by just saying it: the Bobbin page answered
-- questions and couldn't log. Now a message on the Bobbin page that tells your Bobbin something you
-- decided is logged right away, in your name, and your Bobbin's reply is the decision's slip ("Logged
-- by your Bobbin", with Undo and Edit). When it can't tell the project, it asks which one, and you pick.
-- An open question you ask it to keep is logged as open. Anything else is answered as before.
--
-- The duet function's ask job reads such a message with the log job's reads (mode told), as the person
-- who sent it. Everything it reads and saves goes through these, with every rule checked inside:
-- 1. duet_told_read: the live projects you're in, with their threads, and which of them this chat
--    already logged in. Or why it doesn't look.
-- 2. duet_told_saved: saves your message and your Bobbin's reply together, with the decision when it
--    knows the project. Only Bobbin calls it (private.from_whyspace()).
-- 3. log_told: the project you picked, when your Bobbin asked which one.
--
-- A decision logged here is a decision like any other: anyone in its project sees it, edits it and
-- archives it, and its V1 is saved by you. Its source quotes what you told your Bobbin. The app checks
-- it for clashes once it's saved. Undo on the slip archives it, with Undo in the toast.

-- What your Bobbin logged from your chat with it

create table public.duet_logs (
  id uuid primary key default gen_random_uuid(),
  -- Your Bobbin's reply: the slip, or its question about the project.
  message_id uuid not null unique references public.duet_messages (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  why text check (why is null or char_length(btrim(why)) between 1 and 2000),
  decided boolean not null default true,
  decision_id uuid references public.decisions (id) on delete set null,
  usage_id uuid references public.ai_usage (id) on delete set null,
  created_at timestamptz not null default now(),
  logged_at timestamptz,
  constraint duet_logs_logged_has_a_time check (decision_id is null or logged_at is not null)
);
comment on table public.duet_logs is 'What your Bobbin logged from something you told it on the Bobbin page, only for you: the decision, or what it would log while it asks which project. Written by the duet function''s ask job and log_told only.';
comment on column public.duet_logs.message_id is 'Your Bobbin''s reply in the chat, where the slip shows.';
comment on column public.duet_logs.title is 'The decision as your Bobbin logged it, or would log it once you pick a project.';
comment on column public.duet_logs.why is 'Why, only when you said it. Never made up, and never asked for.';
comment on column public.duet_logs.decided is 'False for an open question you asked it to keep.';
comment on column public.duet_logs.decision_id is 'The decision it logged. Empty while it asks which project.';
comment on column public.duet_logs.usage_id is 'The row of the usage log for the call to Claude that wrote it.';
create index duet_logs_workspace_idx on public.duet_logs (workspace_id);
create index duet_logs_owner_idx on public.duet_logs (owner_id, created_at desc);
create index duet_logs_decision_idx on public.duet_logs (decision_id);
create index duet_logs_usage_idx on public.duet_logs (usage_id);

alter table public.duet_logs enable row level security;

create policy "See what your Bobbin logged for you" on public.duet_logs
  for select to authenticated
  using (owner_id = (select private.my_profile_id()));

revoke insert, update, delete, truncate on table public.duet_logs from anon, authenticated;

-- How it reads and writes

-- Where a decision told to your Bobbin was said, for its source: "Maya’s chat with their Bobbin".
create function private.told_source_label(p_me uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    nullif((select split_part(btrim(p.name), ' ', 1) from public.profiles p where p.id = p_me), ''),
    'Someone'
  ) || '’s chat with their Bobbin'
$$;

-- "Tally › Pricing", for your Bobbin's reply.
create function private.told_where(p_project_id uuid, p_thread_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select p.name || coalesce(' › ' || (select t.name from public.threads t where t.id = p_thread_id), '')
  from public.projects p
  where p.id = p_project_id
$$;

-- Your Bobbin's reply as words, for the chat's history: what it logged and where, or its question.
-- The app shows the slip in its place.
create function private.told_reply(p_title text, p_decided boolean, p_where text) returns text
language sql immutable set search_path = ''
as $$
  select case
    when p_where is null then 'Which project is this for? “' || p_title || '”'
    when p_decided then 'Logged in ' || p_where || ': “' || p_title || '”'
    else 'Logged the open question in ' || p_where || ': “' || p_title || '”'
  end
$$;

-- A project you may log in from your chat with your Bobbin: live, in that workspace, and yours.
create function private.may_tell_in(p_project_id uuid, p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project_id and p.archived_at is null and p.workspace_id = p_workspace_id
      and private.in_project(p.id, private.my_profile_id())
  )
$$;

-- Logs what your Bobbin found, in your name, with what you told it as the source. The caller checked
-- everything else.
create function private.log_told_decision(
  p_log public.duet_logs,
  p_project_id uuid,
  p_thread_id uuid,
  p_said text
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_id uuid;
begin
  insert into public.decisions (project_id, thread_id, title, why, state, author_id)
  values (p_project_id, p_thread_id, p_log.title, p_log.why,
          case when p_log.decided then 'confirmed'::public.decision_state else 'open'::public.decision_state end, v_me)
  returning id into v_id;

  insert into public.decision_sources (decision_id, kind, label, quote)
  values (v_id, 'chat', private.told_source_label(v_me), nullif(left(btrim(coalesce(p_said, '')), 500), ''));

  update public.duet_logs set decision_id = v_id, logged_at = now() where id = p_log.id;
  update public.duet_messages
    set body = private.told_reply(p_log.title, p_log.decided, private.told_where(p_project_id, p_thread_id))
    where id = p_log.message_id;
  return v_id;
end;
$$;
comment on function private.log_told_decision(public.duet_logs, uuid, uuid, text) is 'Logs a decision told to your Bobbin, in your name, with what you told it as the source, and marks it logged. For duet_told_saved and log_told, which check everything first.';

-- What the ask job reads

create function private.duet_told_read(p_workspace_id uuid, p_chat_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_on boolean;
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select w.ai_on into v_on from public.workspaces w where w.id = p_workspace_id;
  if not found or not private.is_workspace_member(p_workspace_id) then
    raise exception 'That workspace isn''t here anymore.' using errcode = 'P0002';
  end if;
  if p_chat_id is not null and not exists (
    select 1 from public.duet_chats c
    where c.id = p_chat_id and c.workspace_id = p_workspace_id and c.profile_id = v_me
  ) then
    raise exception 'That chat isn''t here anymore.' using errcode = 'P0002';
  end if;
  if not coalesce(v_on, false) then
    return jsonb_build_object('act', false, 'why', 'ai-off');
  end if;
  if not exists (
    select 1 from public.projects p
    where p.workspace_id = p_workspace_id and p.archived_at is null and private.in_project(p.id, v_me)
  ) then
    return jsonb_build_object('act', false, 'why', 'no-projects');
  end if;

  return jsonb_build_object(
    'act', true,
    'person', (select jsonb_build_object('id', p.id, 'name', p.name) from public.profiles p where p.id = v_me),
    -- The live projects you're in, the ones this chat already logged in first, each with its live threads.
    'projects', (
      select jsonb_agg(jsonb_build_object(
               'id', x.id,
               'name', x.name,
               'linked', x.linked,
               'threads', coalesce((
                 select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'linked', t.linked)
                     order by t.position, t.name)
                 from (
                   select th.id, th.name, th.position,
                       exists (
                         select 1 from public.duet_logs l
                         join public.duet_messages m on m.id = l.message_id
                         join public.decisions d on d.id = l.decision_id
                         where m.chat_id = p_chat_id and d.thread_id = th.id
                       ) as linked
                   from public.threads th
                   where th.project_id = x.id and th.archived_at is null
                   order by th.position, th.name
                   limit 40
                 ) t
               ), '[]'::jsonb)
             ) order by x.linked desc, x.name)
      from (
        select p.id, p.name,
            exists (
              select 1 from public.duet_logs l
              join public.duet_messages m on m.id = l.message_id
              join public.decisions d on d.id = l.decision_id
              where m.chat_id = p_chat_id and d.project_id = p.id
            ) as linked
        from public.projects p
        where p.workspace_id = p_workspace_id and p.archived_at is null and private.in_project(p.id, v_me)
        order by p.name
        limit 50
      ) x
    )
  );
end;
$$;
comment on function private.duet_told_read(uuid, uuid) is 'What the duet function''s ask job reads before it logs something you told your Bobbin: the live projects you''re in with their threads, and which of them this chat already logged in. Or why it doesn''t look: ai-off or no-projects.';

create function public.duet_told_read(p_workspace_id uuid, p_chat_id uuid default null) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select private.duet_told_read(p_workspace_id, p_chat_id)
$$;
comment on function public.duet_told_read(uuid, uuid) is 'For the duet function''s ask job: the projects you can log in from your chat with your Bobbin, or why it doesn''t look.';
revoke all on function public.duet_told_read(uuid, uuid) from public, anon;
grant execute on function public.duet_told_read(uuid, uuid) to authenticated, service_role;

-- What the ask job saves

-- p_message: what you told your Bobbin. p_decided: false for an open question. p_title and p_why: the
-- decision's words, the why only when you said one. p_project_id and p_thread_id: where the job said it
-- belongs, when it could tell. Saves your message and your Bobbin's reply together, in the chat given or
-- a new one, and the decision once it knows a project you may log in.
create function private.duet_told_saved(
  p_workspace_id uuid,
  p_chat_id uuid,
  p_message text,
  p_decided boolean,
  p_title text,
  p_why text,
  p_project_id uuid,
  p_thread_id uuid,
  p_usage_id uuid,
  p_asked_at timestamptz
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_chat uuid := p_chat_id;
  v_now timestamptz := clock_timestamp();
  v_asked timestamptz;
  v_said text := btrim(coalesce(p_message, ''));
  v_title text := nullif(btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g')), '');
  v_why text := nullif(btrim(coalesce(p_why, '')), '');
  v_decided boolean := coalesce(p_decided, true);
  v_project uuid;
  v_thread uuid;
  v_usage uuid;
  v_question uuid;
  v_answer uuid;
  v_log public.duet_logs;
  v_decision uuid;
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if not private.is_workspace_member(p_workspace_id) then
    raise exception 'That workspace isn''t here anymore.' using errcode = 'P0002';
  end if;
  if not coalesce((select w.ai_on from public.workspaces w where w.id = p_workspace_id), false) then
    raise exception 'AI is off for this workspace.' using errcode = '42501';
  end if;
  if char_length(v_said) not between 1 and 2000 then
    raise exception 'A message holds up to 2,000 characters.' using errcode = '22023';
  end if;
  if v_title is null or char_length(v_title) > 200 then
    raise exception 'A decision says what was chosen in one short sentence.' using errcode = '22023';
  end if;
  if v_why is not null and char_length(v_why) > 2000 then
    raise exception 'A why is a sentence or two.' using errcode = '22023';
  end if;
  if v_chat is null then
    insert into public.duet_chats (workspace_id, title) values (p_workspace_id, null) returning id into v_chat;
  elsif not exists (
    select 1 from public.duet_chats c
    where c.id = v_chat and c.workspace_id = p_workspace_id and c.profile_id = v_me
  ) then
    raise exception 'That chat isn''t here anymore.' using errcode = 'P0002';
  end if;

  if p_project_id is not null and private.may_tell_in(p_project_id, p_workspace_id) then
    v_project := p_project_id;
    v_thread := private.live_thread_of(p_thread_id, v_project);
  end if;

  -- The usage row, when it's yours, for the log job's reads, in this workspace, and just written.
  select u.id into v_usage
  from public.ai_usage u
  where u.id = p_usage_id and u.profile_id = v_me and u.workspace_id = p_workspace_id
    and u.job = 'log' and u.created_at > now() - interval '15 minutes';

  -- Your message comes before the reply, at the time you sent it, give or take: never after the reply
  -- and never long before it.
  v_asked := least(
    greatest(coalesce(p_asked_at, v_now), v_now - interval '10 minutes'),
    v_now - interval '1 millisecond'
  );
  insert into public.duet_messages (chat_id, role, body, created_at)
    values (v_chat, 'member', v_said, v_asked)
    returning id into v_question;
  insert into public.duet_messages (chat_id, role, body, usage_id, created_at)
    values (v_chat, 'duet', private.told_reply(v_title, v_decided, null), v_usage, v_now)
    returning id into v_answer;
  insert into public.duet_logs (message_id, workspace_id, owner_id, title, why, decided, usage_id, created_at)
    values (v_answer, p_workspace_id, v_me, v_title, v_why, v_decided, v_usage, v_now)
    returning * into v_log;

  -- It knows where: logged right away. Otherwise the reply asks which project.
  if v_project is not null then
    v_decision := private.log_told_decision(v_log, v_project, v_thread, v_said);
  end if;

  update public.duet_chats set updated_at = v_now where id = v_chat;
  return jsonb_strip_nulls(jsonb_build_object(
    'chat_id', v_chat,
    'question_id', v_question,
    'answer_id', v_answer,
    'log_id', v_log.id,
    'decision_id', v_decision,
    'text', (select m.body from public.duet_messages m where m.id = v_answer)
  ));
end;
$$;
comment on function private.duet_told_saved(uuid, uuid, text, boolean, text, text, uuid, uuid, uuid, timestamptz) is 'Saves something you told your Bobbin and its reply together, and the decision it found in your name when it knows a project you may log in. Otherwise the reply asks which project. Answers the chat''s id, both messages'' ids, the log''s id and the decision''s.';

create function public.duet_told_saved(
  p_workspace_id uuid,
  p_chat_id uuid,
  p_message text,
  p_decided boolean,
  p_title text,
  p_why text default null,
  p_project_id uuid default null,
  p_thread_id uuid default null,
  p_usage_id uuid default null,
  p_asked_at timestamptz default null
) returns jsonb
language plpgsql set search_path = ''
as $$
begin
  perform private.from_whyspace();
  return private.duet_told_saved(p_workspace_id, p_chat_id, p_message, p_decided, p_title, p_why,
      p_project_id, p_thread_id, p_usage_id, p_asked_at);
end;
$$;
comment on function public.duet_told_saved(uuid, uuid, text, boolean, text, text, uuid, uuid, uuid, timestamptz) is 'For the duet function''s ask job: saves what you told your Bobbin, its reply, and the decision it logged for you. Only Bobbin calls it.';
revoke all on function public.duet_told_saved(uuid, uuid, text, boolean, text, text, uuid, uuid, uuid, timestamptz) from public, anon;
grant execute on function public.duet_told_saved(uuid, uuid, text, boolean, text, text, uuid, uuid, uuid, timestamptz) to authenticated, service_role;

-- Which project

-- Your pick, when your Bobbin asked which project: it logs the decision there, in your name.
create function private.log_told(p_log_id uuid, p_project_id uuid, p_thread_id uuid) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_log public.duet_logs;
  v_reply public.duet_messages;
  v_said text;
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select * into v_log from public.duet_logs where id = p_log_id for update;
  if not found or v_log.owner_id <> v_me or not private.owns_duet_message(v_log.message_id) then
    raise exception 'That isn''t yours to log.' using errcode = 'P0002';
  end if;
  if v_log.logged_at is not null then
    raise exception 'It''s logged already.' using errcode = '55000';
  end if;
  if not private.is_workspace_member(v_log.workspace_id) then
    raise exception 'You''re not in this workspace anymore.' using errcode = '42501';
  end if;
  if p_project_id is null or not private.may_tell_in(p_project_id, v_log.workspace_id) then
    raise exception 'Pick a project you''re in.' using errcode = '22023';
  end if;

  -- What you told your Bobbin: your message just before its reply.
  select * into v_reply from public.duet_messages where id = v_log.message_id;
  select m.body into v_said
  from public.duet_messages m
  where m.chat_id = v_reply.chat_id and m.role = 'member' and m.created_at <= v_reply.created_at
  order by m.created_at desc
  limit 1;

  return private.log_told_decision(v_log, p_project_id, private.live_thread_of(p_thread_id, p_project_id), v_said);
end;
$$;
comment on function private.log_told(uuid, uuid, uuid) is 'Logs what your Bobbin asked you about in the project (and thread) you picked, in your name. Answers the decision''s id.';

create function public.log_told(p_log_id uuid, p_project_id uuid, p_thread_id uuid default null) returns uuid
language sql volatile security invoker set search_path = ''
as $$
  select private.log_told(p_log_id, p_project_id, p_thread_id)
$$;
comment on function public.log_told(uuid, uuid, uuid) is 'Which project: logs the decision your Bobbin asked you about in your chat with it, in the project you picked. Answers the decision''s id.';
revoke all on function public.log_told(uuid, uuid, uuid) from public, anon;
grant execute on function public.log_told(uuid, uuid, uuid) to authenticated, service_role;

-- The steps inside them, which only they use.
revoke all on function private.told_source_label(uuid) from public, anon, authenticated;
revoke all on function private.told_where(uuid, uuid) from public, anon, authenticated;
revoke all on function private.told_reply(text, boolean, text) from public, anon, authenticated;
revoke all on function private.may_tell_in(uuid, uuid) from public, anon, authenticated;
revoke all on function private.log_told_decision(public.duet_logs, uuid, uuid, text) from public, anon, authenticated;
-- The three the public functions call, as the person calling them.
revoke all on function private.duet_told_read(uuid, uuid) from public, anon;
revoke all on function private.duet_told_saved(uuid, uuid, text, boolean, text, text, uuid, uuid, uuid, timestamptz) from public, anon;
revoke all on function private.log_told(uuid, uuid, uuid) from public, anon;
grant execute on function private.duet_told_read(uuid, uuid) to authenticated, service_role;
grant execute on function private.duet_told_saved(uuid, uuid, text, boolean, text, text, uuid, uuid, uuid, timestamptz) to authenticated, service_role;
grant execute on function private.log_told(uuid, uuid, uuid) to authenticated, service_role;
