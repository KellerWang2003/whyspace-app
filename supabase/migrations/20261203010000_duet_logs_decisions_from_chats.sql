-- Your Bobbin logs decisions from chats (Keller, Dec 2 2026: A and C; Dec 3: "Yes, start building").
--
-- A. You ask: a message of yours with @Bobbin in it, like "Then 8 a.m. local time. @Bobbin log this."
--    Your Bobbin logs what was decided right away, in your name, and its card shows under your message
--    for everyone in the chat who's in the decision's project. When nothing was decided yet, it logs the
--    open question. When it can't tell the project, it asks you which one, and only you see that.
-- C. It asks: when a message of yours says you decided something, your Bobbin asks under it, only for
--    you, "Log this decision?", with the decision as it would log it. You log it, change it first, or say
--    it's not a decision. Settings › Bobbin turns this off (member_settings.duet_asks_to_log).
-- The why is optional (Keller, Dec 3): your Bobbin fills it only from what was said in the chat, and
-- never asks for one. AI off for the workspace turns all of it off.
--
-- The duet function's log job reads and writes with Claude as the person who sent the message, since
-- they're the one signed in. Everything it reads and saves goes through these, with every rule checked
-- inside:
-- 1. duet_log_read: what the job reads for a message you sent. Whether your Bobbin looks at it, and
--    how (asked or noticed), the chat around it, and the live projects you're in with their threads.
-- 2. duet_log_saved: saves what it found, once per message. Asked, with a project: the decision, in your
--    name, from that message. Otherwise: an ask only you see (duet_log_asks).
-- 3. log_decision_ask: your answer to an ask, Log it, with the words, project and thread you chose.
--
-- A decision logged here is a decision like any other: anyone in its project sees it, edits it and
-- archives it, and its V1 is saved by you. The app checks it for clashes after it's saved, as it does
-- every decision saved in Whyspace.

-- The switch ----------------------------------------------------------------------------------------

alter table public.member_settings
  add column duet_asks_to_log boolean not null default true;
comment on column public.member_settings.duet_asks_to_log is 'When you decide something in a chat, your Bobbin asks under your message whether to log it (Settings › Bobbin). Asking your Bobbin with @Bobbin works either way.';

-- What your Bobbin asks you --------------------------------------------------------------------------

create table public.duet_log_asks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  chat_id uuid not null references public.chats (id) on delete cascade,
  message_id uuid not null unique,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  mode text not null check (mode in ('asked', 'noticed')),
  project_id uuid references public.projects (id) on delete set null,
  thread_id uuid references public.threads (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  why text check (why is null or char_length(btrim(why)) between 1 and 2000),
  decided boolean not null default true,
  deciders uuid[] not null default '{}' check (cardinality(deciders) <= 20),
  answer text check (answer is null or answer in ('logged', 'dismissed')),
  decision_id uuid references public.decisions (id) on delete set null,
  usage_id uuid references public.ai_usage (id) on delete set null,
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  constraint duet_log_asks_message_fkey foreign key (message_id, chat_id)
    references public.chat_messages (id, chat_id) on delete cascade,
  constraint duet_log_asks_noticed_are_decisions check (mode = 'asked' or decided),
  constraint duet_log_asks_decision_when_logged check (decision_id is null or answer = 'logged')
);
comment on table public.duet_log_asks is 'What your Bobbin asks you about logging a decision from a message of yours, only for you. noticed: "Log this decision?" under a message that says you decided something. asked: you asked with @Bobbin and it couldn''t tell the project. Written by the duet function''s log job only; you answer it.';
comment on column public.duet_log_asks.mode is 'noticed: your Bobbin noticed a decision in your message and asks whether to log it. asked: you asked it to log one, and it asks which project.';
comment on column public.duet_log_asks.project_id is 'The project it would log it in. Empty when it couldn''t tell, so you pick one.';
comment on column public.duet_log_asks.thread_id is 'The thread of that project it would log it in. Empty for none.';
comment on column public.duet_log_asks.title is 'The decision as your Bobbin would log it. You can change it before you log it.';
comment on column public.duet_log_asks.why is 'Why, only when someone said it in the chat. Never made up, and never asked for.';
comment on column public.duet_log_asks.decided is 'False for an open question: you asked it to log one and nothing was decided yet.';
comment on column public.duet_log_asks.deciders is 'Others in the chat who decided it with you.';
comment on column public.duet_log_asks.answer is 'logged: you logged it (decision_id). dismissed: not a decision. Empty while it waits.';
comment on column public.duet_log_asks.usage_id is 'The row of the usage log for the call to Claude that wrote it.';
create index duet_log_asks_workspace_idx on public.duet_log_asks (workspace_id);
create index duet_log_asks_chat_idx on public.duet_log_asks (chat_id);
create index duet_log_asks_message_chat_idx on public.duet_log_asks (message_id, chat_id);
create index duet_log_asks_owner_idx on public.duet_log_asks (owner_id, created_at desc);
create index duet_log_asks_project_idx on public.duet_log_asks (project_id);
create index duet_log_asks_thread_idx on public.duet_log_asks (thread_id);
create index duet_log_asks_decision_idx on public.duet_log_asks (decision_id);
create index duet_log_asks_usage_idx on public.duet_log_asks (usage_id);

-- Only your answer changes here: "Not a decision", and Undo. Log it goes through log_decision_ask.
create function private.guard_duet_log_ask() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if old.answer = 'logged' then
      raise exception 'It''s logged. Archive the decision instead.' using errcode = '42501';
    elsif new.answer is not distinct from 'logged' then
      raise exception 'Log it from the ask, so the decision is saved with it.' using errcode = '42501';
    end if;
  end if;
  if new.answer is distinct from old.answer then
    new.answered_at := case when new.answer is null then null else now() end;
  end if;
  return new;
end;
$$;

create trigger duet_log_asks_guard before update on public.duet_log_asks
  for each row execute function private.guard_duet_log_ask();

alter table public.duet_log_asks enable row level security;

create policy "See what your Bobbin asks you" on public.duet_log_asks
  for select to authenticated
  using (owner_id = (select private.my_profile_id()) and private.is_chat_member(chat_id));

create policy "Answer what your Bobbin asks you" on public.duet_log_asks
  for update to authenticated
  using (owner_id = (select private.my_profile_id()) and private.is_chat_member(chat_id))
  with check (owner_id = (select private.my_profile_id()) and private.is_chat_member(chat_id));

revoke insert, update, delete, truncate on table public.duet_log_asks from anon, authenticated;
grant update (answer) on table public.duet_log_asks to authenticated;

-- How your Bobbin looks at a message ------------------------------------------------------------------

-- asked: the message names your Bobbin with @Bobbin, in any case. noticed: any other message.
create function private.duet_log_mode(p_body text) returns text
language sql immutable set search_path = ''
as $$
  select case when p_body ~* '(^|[^[:alnum:]_])@bobbin($|[^[:alnum:]_])' then 'asked' else 'noticed' end
$$;
comment on function private.duet_log_mode(text) is 'asked when a chat message names your Bobbin with @Bobbin, noticed otherwise.';

-- Why your Bobbin doesn't look at a message of yours, or nothing when it does. Your own sign-in decides
-- whether you may still write there.
create function private.duet_log_stop(p_m public.chat_messages, p_mode text) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_ws uuid := private.chat_workspace(p_m.chat_id);
begin
  if p_m.by_duet or p_m.only_for_author or btrim(p_m.body) !~ '[[:alpha:]]' then
    return 'not-a-message';
  end if;
  if p_m.created_at < now() - interval '15 minutes' then
    return 'old';
  end if;
  if not private.is_workspace_member(v_ws) or not private.can_write_in(p_m.chat_id) then
    return 'cant-write';
  end if;
  if not private.ai_on(v_ws) then
    return 'ai-off';
  end if;
  if p_mode = 'noticed'
     and not coalesce((select s.duet_asks_to_log from public.member_settings s where s.profile_id = p_m.author_id), true) then
    return 'off';
  end if;
  if p_m.caught_decision_id is not null
     or exists (select 1 from public.duet_log_asks a where a.message_id = p_m.id) then
    return 'done';
  end if;
  return null;
end;
$$;
comment on function private.duet_log_stop(public.chat_messages, text) is 'Why your Bobbin doesn''t look at a chat message of yours to log a decision: not-a-message, old, cant-write, ai-off, off (your setting, for one you didn''t ask about) or done. Nothing when it does.';

-- Where a decision logged from a chat was said: a group's name, or "Maya’s chat with Leo and Priya".
create function private.chat_source_label(p_chat_id uuid, p_me uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select left(coalesce(
    nullif(btrim(c.name), ''),
    coalesce(nullif((select split_part(btrim(p.name), ' ', 1) from public.profiles p where p.id = p_me), ''), 'Someone')
      || '’s chat with '
      || coalesce((
        select case when count(*) = 1 then max(o.first)
                    else string_agg(o.first, ', ' order by o.n) filter (where o.n < o.total)
                         || ' and ' || max(o.first) filter (where o.n = o.total) end
        from (
          select split_part(btrim(p.name), ' ', 1) as first,
                 row_number() over (order by p.name, p.id) as n,
                 count(*) over () as total
          from public.chat_members m
          join public.profiles p on p.id = m.profile_id
          where m.chat_id = c.id and m.profile_id <> p_me
        ) o
      ), 'a teammate')
  ), 120)
  from public.chats c
  where c.id = p_chat_id
$$;
comment on function private.chat_source_label(uuid, uuid) is 'How a decision logged from a chat names where it was said: the group''s name, or whose chat it was and with whom.';

-- What the log job reads -----------------------------------------------------------------------------

create function private.duet_log_read(p_message_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_m public.chat_messages;
  v_chat public.chats;
  v_mode text;
  v_stop text;
begin
  select * into v_m from public.chat_messages where id = p_message_id;
  if v_me is null or not found or v_m.author_id <> v_me or not private.is_chat_member(v_m.chat_id) then
    raise exception 'That message isn''t yours.' using errcode = 'P0002';
  end if;
  select * into v_chat from public.chats where id = v_m.chat_id;
  v_mode := private.duet_log_mode(v_m.body);
  v_stop := private.duet_log_stop(v_m, v_mode);
  if v_stop is not null then
    return jsonb_build_object('act', false, 'why', v_stop, 'mode', v_mode);
  end if;

  return jsonb_build_object(
    'act', true,
    'mode', v_mode,
    'message', jsonb_strip_nulls(jsonb_build_object(
      'id', v_m.id,
      'body', v_m.body,
      'at', v_m.created_at,
      'quote', (
        select jsonb_build_object('who', q.author_id, 'duet', q.by_duet, 'body', left(q.body, 400))
        from public.chat_messages q
        where q.id = v_m.quote_id and not q.only_for_author
      )
    )),
    'chat', jsonb_build_object('id', v_chat.id, 'kind', v_chat.kind, 'workspace_id', v_chat.workspace_id),
    'person', (select jsonb_build_object('id', p.id, 'name', p.name) from public.profiles p where p.id = v_me),
    -- Everyone else in the chat.
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name, p.id)
      from public.chat_members m join public.profiles p on p.id = m.profile_id
      where m.chat_id = v_chat.id and m.profile_id <> v_me
    ), '[]'::jsonb),
    -- What was said just before, oldest first.
    'before', coalesce((
      select jsonb_agg(jsonb_build_object('who', b.author_id, 'duet', b.by_duet, 'body', b.body)
                       order by b.created_at)
      from (
        select x.author_id, x.by_duet, left(x.body, 400) as body, x.created_at
        from public.chat_messages x
        where x.chat_id = v_chat.id and x.created_at < v_m.created_at and not x.only_for_author
        order by x.created_at desc
        limit 8
      ) b
    ), '[]'::jsonb),
    -- The live projects you're in, the ones this chat talks about first, each with its live threads.
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id,
               'name', p.name,
               'linked', l.linked,
               'threads', coalesce((
                 select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'linked', t.linked) order by t.position, t.name)
                 from (
                   select th.id, th.name, th.position,
                          exists (select 1 from public.chat_threads ct where ct.chat_id = v_chat.id and ct.thread_id = th.id) as linked
                   from public.threads th
                   where th.project_id = p.id and th.archived_at is null
                   order by th.position, th.name
                   limit 40
                 ) t
               ), '[]'::jsonb)
             ) order by l.linked desc, p.name)
      from public.projects p
      cross join lateral (
        select exists (
          select 1 from public.chat_threads ct join public.threads t on t.id = ct.thread_id
          where ct.chat_id = v_chat.id and t.project_id = p.id
        ) as linked
      ) l
      where p.workspace_id = v_chat.workspace_id and p.archived_at is null
        and private.in_project(p.id, v_me)
    ), '[]'::jsonb)
  );
end;
$$;
comment on function private.duet_log_read(uuid) is 'What the duet function''s log job reads for a chat message the caller sent: whether their Bobbin looks at it and how, the chat around it, and the live projects they''re in with their threads. Or why it doesn''t look.';

create function public.duet_log_read(p_message_id uuid) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select private.duet_log_read(p_message_id)
$$;
comment on function public.duet_log_read(uuid) is 'For the duet function''s log job: what your Bobbin reads before it logs a decision from a message you sent in a chat, or why it doesn''t look.';
revoke all on function public.duet_log_read(uuid) from public, anon;
grant execute on function public.duet_log_read(uuid) to authenticated, service_role;

-- Logging one --------------------------------------------------------------------------------------------

-- Logs a decision from a message of the caller's, in their name: its source is that message, the
-- deciders are the people given who are in the chat and the project, and its card shows under the
-- message. The caller checked everything else.
create function private.log_from_chat(
  p_m public.chat_messages,
  p_project_id uuid,
  p_thread_id uuid,
  p_title text,
  p_why text,
  p_decided boolean,
  p_by uuid[]
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_id uuid;
begin
  insert into public.decisions (project_id, thread_id, title, why, state, author_id)
  values (p_project_id, p_thread_id, p_title, p_why,
          case when p_decided then 'confirmed'::public.decision_state else 'open'::public.decision_state end, v_me)
  returning id into v_id;

  insert into public.decision_sources (decision_id, kind, label, quote, chat_message_id)
  values (v_id, 'chat', private.chat_source_label(p_m.chat_id, v_me), left(btrim(p_m.body), 500), p_m.id);

  insert into public.decision_deciders (decision_id, project_id, profile_id)
  select distinct v_id, p_project_id, b.id
  from unnest(coalesce(p_by, '{}'::uuid[])) as b (id)
  where b.id is not null and b.id <> v_me
    and exists (select 1 from public.chat_members cm where cm.chat_id = p_m.chat_id and cm.profile_id = b.id)
    and private.in_workspace(private.chat_workspace(p_m.chat_id), b.id)
    and private.in_project(p_project_id, b.id);

  update public.chat_messages set caught_decision_id = v_id where id = p_m.id;
  return v_id;
end;
$$;
comment on function private.log_from_chat(public.chat_messages, uuid, uuid, text, text, boolean, uuid[]) is 'Logs a decision from a chat message of the caller''s, in their name, with the message as its source and its card under the message. For duet_log_saved and log_decision_ask, which check everything first.';

-- A project the caller may log in from a chat: live, in the chat's workspace, and theirs.
create function private.may_log_in(p_project_id uuid, p_chat_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project_id and p.archived_at is null
      and p.workspace_id = private.chat_workspace(p_chat_id)
      and private.in_project(p.id, private.my_profile_id())
  )
$$;

-- A thread of that project, live, or nothing.
create function private.live_thread_of(p_thread_id uuid, p_project_id uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select t.id from public.threads t
  where t.id = p_thread_id and t.project_id = p_project_id and t.archived_at is null
$$;

-- What the log job saves ----------------------------------------------------------------------------------

-- p_decided: false for an open question, which only a message that asked can log. p_title and p_why are
-- the decision's words, the why only when someone said it. p_project_id and p_thread_id are where the job
-- said it belongs, when it could tell. p_by: others in the chat who decided it with the caller.
create function private.duet_log_saved(
  p_message_id uuid,
  p_decided boolean,
  p_title text,
  p_why text,
  p_project_id uuid,
  p_thread_id uuid,
  p_by uuid[],
  p_usage_id uuid
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_m public.chat_messages;
  v_chat public.chats;
  v_mode text;
  v_stop text;
  v_title text := nullif(btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g')), '');
  v_why text := nullif(btrim(coalesce(p_why, '')), '');
  v_project uuid;
  v_thread uuid;
  v_by uuid[];
  v_usage uuid;
  v_decision uuid;
  v_ask public.duet_log_asks;
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if v_title is null or char_length(v_title) > 200 then
    raise exception 'A decision says what was chosen in one short sentence.' using errcode = '22023';
  end if;
  if v_why is not null and char_length(v_why) > 2000 then
    raise exception 'A why is a sentence or two.' using errcode = '22023';
  end if;

  -- The message, held until this is saved, so two runs for it can't both log.
  select * into v_m from public.chat_messages where id = p_message_id for update;
  if not found or v_m.author_id <> v_me or not private.is_chat_member(v_m.chat_id) then
    raise exception 'That message isn''t yours.' using errcode = 'P0002';
  end if;
  select * into v_chat from public.chats where id = v_m.chat_id;
  v_mode := private.duet_log_mode(v_m.body);
  v_stop := private.duet_log_stop(v_m, v_mode);
  if v_stop is not null then
    return jsonb_build_object('saved', false, 'why', v_stop);
  end if;
  if v_mode = 'noticed' and not coalesce(p_decided, true) then
    raise exception 'Your Bobbin only asks about a decision you made.' using errcode = '22023';
  end if;

  if p_project_id is not null and private.may_log_in(p_project_id, v_chat.id) then
    v_project := p_project_id;
    -- The thread it said, else the first one this chat talks about in that project.
    v_thread := coalesce(
      private.live_thread_of(p_thread_id, v_project),
      (select ct.thread_id
       from public.chat_threads ct
       join public.threads t on t.id = ct.thread_id and t.project_id = v_project and t.archived_at is null
       where ct.chat_id = v_chat.id
       order by ct.linked_at
       limit 1)
    );
  end if;

  -- Who decided it with them: people in the chat, still in the workspace, and in the project when there is one.
  select coalesce(array_agg(distinct b.id), '{}'::uuid[]) into v_by
  from unnest(coalesce(p_by, '{}'::uuid[])) as b (id)
  where b.id is not null and b.id <> v_me
    and exists (select 1 from public.chat_members cm where cm.chat_id = v_chat.id and cm.profile_id = b.id)
    and private.in_workspace(v_chat.workspace_id, b.id)
    and (v_project is null or private.in_project(v_project, b.id));
  v_by := v_by[1:20];

  -- The usage row, when it's the caller's own, for this job, in this workspace, and just written.
  select u.id into v_usage
  from public.ai_usage u
  where u.id = p_usage_id and u.profile_id = v_me and u.workspace_id = v_chat.workspace_id
    and u.job = 'log' and u.created_at > now() - interval '15 minutes';

  -- Asked, and it knows where: logged right away.
  if v_mode = 'asked' and v_project is not null then
    v_decision := private.log_from_chat(v_m, v_project, v_thread, v_title, v_why, coalesce(p_decided, true), v_by);
    return jsonb_build_object('saved', true, 'decision_id', v_decision);
  end if;

  -- Otherwise it asks: whether to log it, or which project.
  insert into public.duet_log_asks (workspace_id, chat_id, message_id, owner_id, mode, project_id, thread_id,
                                    title, why, decided, deciders, usage_id)
  values (v_chat.workspace_id, v_chat.id, v_m.id, v_me, v_mode, v_project, v_thread,
          v_title, v_why, coalesce(p_decided, true), v_by, v_usage)
  returning * into v_ask;
  return jsonb_build_object('saved', true, 'ask', to_jsonb(v_ask));
end;
$$;
comment on function private.duet_log_saved(uuid, boolean, text, text, uuid, uuid, uuid[], uuid) is 'Saves what the caller''s Bobbin found in a chat message of theirs, once: the decision itself when they asked and it could tell the project, or an ask only they see. Answers whether it saved, and why not.';

create function public.duet_log_saved(
  p_message_id uuid,
  p_decided boolean,
  p_title text,
  p_why text default null,
  p_project_id uuid default null,
  p_thread_id uuid default null,
  p_by uuid[] default null,
  p_usage_id uuid default null
) returns jsonb
language sql volatile security invoker set search_path = ''
as $$
  select private.duet_log_saved(p_message_id, p_decided, p_title, p_why, p_project_id, p_thread_id, p_by, p_usage_id)
$$;
comment on function public.duet_log_saved(uuid, boolean, text, text, uuid, uuid, uuid[], uuid) is 'For the duet function''s log job: saves the decision your Bobbin found in a message you sent in a chat, or what it asks you about it. Answers whether it saved, and why not.';
revoke all on function public.duet_log_saved(uuid, boolean, text, text, uuid, uuid, uuid[], uuid) from public, anon;
grant execute on function public.duet_log_saved(uuid, boolean, text, text, uuid, uuid, uuid[], uuid) to authenticated, service_role;

-- Log it ---------------------------------------------------------------------------------------------------

-- Your answer to an ask: the decision as you chose to log it, in the project and thread you chose.
create function private.log_decision_ask(
  p_ask_id uuid,
  p_title text,
  p_why text,
  p_project_id uuid,
  p_thread_id uuid
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_ask public.duet_log_asks;
  v_m public.chat_messages;
  v_title text := nullif(btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g')), '');
  v_why text := nullif(btrim(coalesce(p_why, '')), '');
  v_decision uuid;
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select * into v_ask from public.duet_log_asks where id = p_ask_id for update;
  if not found or v_ask.owner_id <> v_me or not private.is_chat_member(v_ask.chat_id) then
    raise exception 'That isn''t yours to log.' using errcode = 'P0002';
  end if;
  if v_ask.answer is not null then
    raise exception 'You already answered this.' using errcode = '55000';
  end if;
  select * into v_m from public.chat_messages where id = v_ask.message_id for update;
  if v_m.caught_decision_id is not null then
    raise exception 'This message already has its decision.' using errcode = '55000';
  end if;
  if not private.is_workspace_member(v_ask.workspace_id) then
    raise exception 'You''re not in this workspace anymore.' using errcode = '42501';
  end if;
  if v_title is null or char_length(v_title) > 200 then
    raise exception 'Say what was decided in one short sentence.' using errcode = '22023';
  end if;
  if v_why is not null and char_length(v_why) > 2000 then
    raise exception 'Keep the why to a sentence or two.' using errcode = '22023';
  end if;
  if p_project_id is null or not private.may_log_in(p_project_id, v_ask.chat_id) then
    raise exception 'Pick a project you''re in.' using errcode = '22023';
  end if;

  v_decision := private.log_from_chat(v_m, p_project_id, private.live_thread_of(p_thread_id, p_project_id),
                                      v_title, v_why, v_ask.decided, v_ask.deciders);
  update public.duet_log_asks set answer = 'logged', decision_id = v_decision where id = v_ask.id;
  return v_decision;
end;
$$;
comment on function private.log_decision_ask(uuid, text, text, uuid, uuid) is 'Logs the decision your Bobbin asked you about, with the words, project and thread you chose, from your message, and marks the ask logged. Answers the decision''s id.';

create function public.log_decision_ask(
  p_ask_id uuid,
  p_title text,
  p_why text,
  p_project_id uuid,
  p_thread_id uuid default null
) returns uuid
language sql volatile security invoker set search_path = ''
as $$
  select private.log_decision_ask(p_ask_id, p_title, p_why, p_project_id, p_thread_id)
$$;
comment on function public.log_decision_ask(uuid, text, text, uuid, uuid) is 'Log it: logs the decision your Bobbin asked you about under your message, with the words, project and thread you chose. Answers the decision''s id.';
revoke all on function public.log_decision_ask(uuid, text, text, uuid, uuid) from public, anon;
grant execute on function public.log_decision_ask(uuid, text, text, uuid, uuid) to authenticated, service_role;

grant execute on all functions in schema private to authenticated, service_role;
