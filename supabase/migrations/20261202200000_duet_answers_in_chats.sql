-- Your Duet answers teammates in chats (Keller, Dec 2 2026: "Build it").
--
-- A teammate asks you something in a chat: in your DM, or in a group with @ and your first name. When
-- you haven't seen it a few seconds later, your Duet steps in the way your setting says (Settings ›
-- Duet, member_settings.duet_level):
-- * Answer from my decisions: when a decision of yours answers it, your Duet replies under the
--   question, in its own voice, with the decision's card. When none does, it passes the question to
--   you: it waits for you in Needs you, and the teammate sees it was passed on.
-- * Draft for me: your Duet writes a reply from your decisions for you to send, and only you see it.
--   The teammate sees it was passed on.
-- * Off: nothing. The question is just a message.
-- Something that isn't a question about the work (a hello, thanks, "are you free at 3?") gets nothing.
--
-- The duet function's reply job reads and writes with Claude, as the person who asked, since they're
-- the one signed in. So the two functions here run as the server, with every rule checked inside:
-- 1. duet_reply_read: what the job reads. Whose Duet the question is for, their setting, whether they
--    saw it, the chat around it, and the decisions of theirs it may answer from: ones that stand, that
--    they decided, with no open clash, in a live project that the asker and they are in (in a group,
--    everyone in it who's still in the workspace).
-- 2. duet_reply_saved: saves what the Duet did, once per question: the reply under the question with
--    its cards, or the passed-on note, and the line in its person's Duet log (duet_actions) with the
--    draft when there is one.
--
-- Through these, the person asking can't read a decision they couldn't read anyway, have a Duet answer
-- from a decision that isn't its person's, answer a question twice, answer one that isn't theirs, one
-- that's old, or one its person saw. What they could do, since the job runs as them, is call
-- duet_reply_saved with words of their own under the other person's Duet. That's the trust the clash
-- judge has too (clash_judged): the reply still shows the real decision's card, its person sees it in
-- Done for you, and every call to Claude is logged.
--
-- Runs after logged_means_decided: a decision that stands is decided ('confirmed') and not archived.

-- What a Duet's line keeps -------------------------------------------------------------------

alter table public.duet_actions
  add column draft text check (draft is null or char_length(btrim(draft)) between 1 and 2000),
  add column draft_from uuid,
  add column usage_id uuid references public.ai_usage (id) on delete set null,
  add constraint duet_actions_draft_from_fkey foreign key (draft_from, project_id)
    references public.decisions (id, project_id) on delete set null (draft_from),
  add constraint duet_actions_draft_is_for_a_question check (draft is null or kind = 'asked');
comment on column public.duet_actions.draft is 'A reply your Duet drafted for you to send, from your decisions, when your setting is Draft for me. Only you see it, and you change it as you like before you send it.';
comment on column public.duet_actions.draft_from is 'The decision of yours the draft came from.';
comment on column public.duet_actions.usage_id is 'The row of the usage log for the call to Claude that wrote this line: its model, its prompt version and its cost. Empty on lines nobody wrote with Claude.';
create index duet_actions_draft_from_idx on public.duet_actions (draft_from, project_id);
create index duet_actions_usage_idx on public.duet_actions (usage_id);

-- The draft, where it came from and the usage row are the Duet's too: only the answer changes here.
create or replace function private.guard_duet_action() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.project_id, new.owner_id, new.teammate_id, new.kind, new.summary, new.question,
          new.where_said, new.decision_id, new.touches_decision_id, new.thread_id, new.save_as,
          new.sure, new.happened_at, new.draft, new.draft_from, new.usage_id)
         is distinct from
         (old.project_id, old.owner_id, old.teammate_id, old.kind, old.summary, old.question,
          old.where_said, old.decision_id, old.touches_decision_id, old.thread_id, old.save_as,
          old.sure, old.happened_at, old.draft, old.draft_from, old.usage_id) then
    raise exception 'Only your answer can change here. Your Duet writes the rest.' using errcode = '42501';
  end if;
  if new.answer is distinct from old.answer then
    if new.answer is null then
      new.answered_at := null;
    elsif current_user in ('authenticated', 'anon') then
      new.answered_at := now();
    else
      new.answered_at := coalesce(new.answered_at, now());
    end if;
  end if;
  return new;
end;
$$;

-- Whose Duet a message asks -------------------------------------------------------------------

-- In a DM, the other person's. In a group, the one person the message names with @ and their first
-- name: nobody's when it names more than one, since then people answer for themselves. Nobody's for
-- a Duet's message, a note only its author sees, or someone who left the workspace.
create function private.duet_reply_owner(p_message_id uuid) returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_m public.chat_messages;
  v_kind public.chat_kind;
  v_ws uuid;
  v_owner uuid;
  v_count integer;
begin
  select * into v_m from public.chat_messages where id = p_message_id;
  if not found or v_m.by_duet or v_m.only_for_author then
    return null;
  end if;
  select c.kind, c.workspace_id into v_kind, v_ws from public.chats c where c.id = v_m.chat_id;
  if v_kind = 'dm' then
    select m.profile_id into v_owner
    from public.chat_members m
    where m.chat_id = v_m.chat_id and m.profile_id <> v_m.author_id
    order by m.joined_at
    limit 1;
  else
    select count(distinct m.profile_id), min(m.profile_id::text)::uuid into v_count, v_owner
    from public.chat_members m
    join public.profiles p on p.id = m.profile_id
    where m.chat_id = v_m.chat_id and m.profile_id <> v_m.author_id
      and lower(split_part(btrim(p.name), ' ', 1)) in (
        select lower(x.found[1]) from regexp_matches(v_m.body, '@([[:alnum:]_]+)', 'g') as x (found)
      );
    if v_count <> 1 then
      v_owner := null;
    end if;
  end if;
  if v_owner is null or not private.in_workspace(v_ws, v_owner) then
    return null;
  end if;
  return v_owner;
end;
$$;
comment on function private.duet_reply_owner(uuid) is 'Whose Duet a chat message asks: the other person in a DM, or the one person a group message names with @ and their first name. Nobody''s when it names more than one, for a Duet''s message, a note only its author sees, or someone who left the workspace.';

-- Whether someone's Duet may answer from a decision in a chat: one that stands, that they decided,
-- with no open clash, in a live project of the chat's workspace that both they and the asker are in.
-- In a group, everyone in it who's still in the workspace is in that project too, since everyone
-- there reads the answer.
create function private.duet_may_answer_from(
  p_decision_id uuid,
  p_chat_id uuid,
  p_owner uuid,
  p_asker uuid
) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.decisions d
    join public.projects p on p.id = d.project_id and p.archived_at is null
    join public.chats c on c.id = p_chat_id and c.workspace_id = p.workspace_id
    where d.id = p_decision_id
      and d.state = 'confirmed'
      and private.decision_stands(d.id)
      and (
        d.author_id = p_owner
        or d.confirmed_by = p_owner
        or exists (
          select 1 from public.decision_deciders dd
          where dd.decision_id = d.id and dd.profile_id = p_owner
        )
      )
      and not exists (
        select 1 from public.clashes x where x.decision_id = d.id and x.state = 'open'
      )
      and private.in_project(d.project_id, p_owner)
      and private.in_project(d.project_id, p_asker)
      and (
        c.kind = 'dm'
        or not exists (
          select 1 from public.chat_members cm
          where cm.chat_id = c.id
            and private.in_workspace(c.workspace_id, cm.profile_id)
            and not private.in_project(d.project_id, cm.profile_id)
        )
      )
  )
$$;
comment on function private.duet_may_answer_from(uuid, uuid, uuid, uuid) is 'Whether a person''s Duet may answer from this decision in this chat: it stands, they decided it, it has no open clash, and its project is live and has them, the asker and, in a group, everyone in it who''s still in the workspace.';

-- Why a Duet doesn't step in for a message, or nothing when it does. The asker's own sign-in decides
-- whether they may still write there.
create function private.duet_reply_stop(p_m public.chat_messages, p_owner uuid) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_ws uuid := private.chat_workspace(p_m.chat_id);
  v_level public.duet_level;
begin
  if p_m.by_duet or p_m.only_for_author or btrim(p_m.body) !~ '[[:alpha:]]' then
    return 'not-a-question';
  end if;
  if p_m.created_at < now() - interval '15 minutes' then
    return 'old';
  end if;
  if not private.is_workspace_member(v_ws) or not private.can_write_in(p_m.chat_id) then
    return 'cant-write';
  end if;
  if p_owner is null then
    return 'nobody';
  end if;
  if not private.ai_on(v_ws) then
    return 'ai-off';
  end if;
  select coalesce((select s.duet_level from public.member_settings s where s.profile_id = p_owner), 'answer')
  into v_level;
  if v_level = 'off' then
    return 'off';
  end if;
  if p_m.duet_action_id is not null
     or exists (select 1 from public.chat_messages r where r.reply_to_id = p_m.id and r.by_duet) then
    return 'done';
  end if;
  -- They saw it: they read the chat since, or wrote in it.
  if exists (
       select 1 from public.chat_members m
       where m.chat_id = p_m.chat_id and m.profile_id = p_owner and m.last_read_at >= p_m.created_at
     )
     or exists (
       select 1 from public.chat_messages w
       where w.chat_id = p_m.chat_id and w.author_id = p_owner and not w.by_duet
         and w.created_at > p_m.created_at
     ) then
    return 'seen';
  end if;
  return null;
end;
$$;
comment on function private.duet_reply_stop(public.chat_messages, uuid) is 'Why a person''s Duet doesn''t step in for a chat message: not-a-question, old, cant-write, nobody, ai-off, off, done or seen. Nothing when it does.';

-- What the reply job reads ----------------------------------------------------------------------

create function private.duet_reply_read(p_message_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_m public.chat_messages;
  v_chat public.chats;
  v_owner uuid;
  v_stop text;
begin
  select * into v_m from public.chat_messages where id = p_message_id;
  if v_me is null or not found or v_m.author_id <> v_me or not private.is_chat_member(v_m.chat_id) then
    raise exception 'That message isn''t yours.' using errcode = 'P0002';
  end if;
  select * into v_chat from public.chats where id = v_m.chat_id;
  v_owner := private.duet_reply_owner(v_m.id);
  v_stop := private.duet_reply_stop(v_m, v_owner);
  if v_stop is not null then
    return jsonb_build_object('act', false, 'why', v_stop);
  end if;

  return jsonb_build_object(
    'act', true,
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
    'asker', (select jsonb_build_object('id', p.id, 'name', p.name) from public.profiles p where p.id = v_me),
    'owner', (
      select jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'level', coalesce((select s.duet_level from public.member_settings s where s.profile_id = p.id), 'answer')
      )
      from public.profiles p where p.id = v_owner
    ),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name)
      from public.chat_members m join public.profiles p on p.id = m.profile_id
      where m.chat_id = v_chat.id
    ), '[]'::jsonb),
    -- What was said just before, oldest first.
    'before', coalesce((
      select jsonb_agg(jsonb_build_object('who', b.author_id, 'duet', b.by_duet, 'body', b.body, 'at', b.created_at)
                       order by b.created_at)
      from (
        select x.author_id, x.by_duet, left(x.body, 400) as body, x.created_at
        from public.chat_messages x
        where x.chat_id = v_chat.id and x.created_at < v_m.created_at and not x.only_for_author
        order by x.created_at desc
        limit 8
      ) b
    ), '[]'::jsonb),
    -- The live projects both are in, the ones this chat talks about first.
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'linked', l.linked)
                       order by l.linked desc, p.name)
      from public.projects p
      cross join lateral (
        select exists (
          select 1 from public.chat_threads ct join public.threads t on t.id = ct.thread_id
          where ct.chat_id = v_chat.id and t.project_id = p.id
        ) as linked
      ) l
      where p.workspace_id = v_chat.workspace_id and p.archived_at is null
        and private.in_project(p.id, v_owner) and private.in_project(p.id, v_me)
    ), '[]'::jsonb),
    -- The decisions its Duet may answer from, newest first. Past 300, the oldest are left out.
    'decisions', coalesce((
      select jsonb_agg(private.decision_for_tools(d) order by d.decided_at desc nulls last, d.id)
      from public.decisions d
      where d.id in (
        select n.id
        from public.decisions n
        join public.projects p on p.id = n.project_id
        where p.workspace_id = v_chat.workspace_id
          and private.duet_may_answer_from(n.id, v_chat.id, v_owner, v_me)
        order by n.decided_at desc nulls last, n.id
        limit 300
      )
    ), '[]'::jsonb)
  );
end;
$$;
comment on function private.duet_reply_read(uuid) is 'What the duet function''s reply job reads for a message the caller sent in a chat: whose Duet it asks and their setting, the chat around it, the projects both are in, and the decisions that Duet may answer from. Or why that Duet doesn''t step in.';

create function public.duet_reply_read(p_message_id uuid) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select private.duet_reply_read(p_message_id)
$$;
comment on function public.duet_reply_read(uuid) is 'For the duet function''s reply job: what a teammate''s Duet reads before it answers a message you sent in a chat, or why it doesn''t step in.';
revoke all on function public.duet_reply_read(uuid) from public, anon;
grant execute on function public.duet_reply_read(uuid) to authenticated, service_role;

-- What the reply job saves ----------------------------------------------------------------------

-- p_outcome: answered (a reply from the decisions given, the one it leaned on first), passed (nothing
-- of theirs answers it, so it waits for them), or drafted (a draft only they see, from at most one
-- decision). p_about is the line in their Duet log: what it told the asker, or what the asker asked.
-- p_project_id is where a passed or drafted question waits, when the job could tell.
create function private.duet_reply_saved(
  p_message_id uuid,
  p_outcome text,
  p_text text,
  p_decisions uuid[],
  p_sure public.duet_sure,
  p_about text,
  p_project_id uuid,
  p_usage_id uuid
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_m public.chat_messages;
  v_chat public.chats;
  v_owner uuid;
  v_stop text;
  v_text text := nullif(btrim(regexp_replace(coalesce(p_text, ''), '[ \t]+', ' ', 'g')), '');
  v_about text := nullif(left(btrim(regexp_replace(coalesce(p_about, ''), '\s+', ' ', 'g')), 300), '');
  v_ids uuid[];
  v_usage uuid;
  v_project uuid;
  v_thread uuid;
  v_first text;
  v_action uuid;
  v_reply uuid;
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if p_outcome is null or p_outcome not in ('answered', 'passed', 'drafted') then
    raise exception 'A Duet answers, passes a question on, or drafts a reply.' using errcode = '22023';
  end if;

  -- The question, held until this is saved, so two runs for it can't both answer.
  select * into v_m from public.chat_messages where id = p_message_id for update;
  if not found or v_m.author_id <> v_me or not private.is_chat_member(v_m.chat_id) then
    raise exception 'That message isn''t yours.' using errcode = 'P0002';
  end if;
  select * into v_chat from public.chats where id = v_m.chat_id;
  v_owner := private.duet_reply_owner(v_m.id);
  v_stop := private.duet_reply_stop(v_m, v_owner);
  if v_stop is null
     and ((p_outcome = 'answered' and (select coalesce((select s.duet_level from public.member_settings s where s.profile_id = v_owner), 'answer')) <> 'answer')
       or (p_outcome = 'drafted' and (select coalesce((select s.duet_level from public.member_settings s where s.profile_id = v_owner), 'answer')) <> 'draft')) then
    v_stop := 'setting';
  end if;
  if v_stop is not null then
    return jsonb_build_object('saved', false, 'why', v_stop);
  end if;

  -- The decisions given, in order and each once, that this Duet may answer from here.
  select array_agg(x.id order by x.ord) into v_ids
  from (
    select distinct on (u.id) u.id, u.ord
    from unnest(coalesce(p_decisions, '{}'::uuid[])) with ordinality as u (id, ord)
    where u.id is not null
    order by u.id, u.ord
  ) x
  where private.duet_may_answer_from(x.id, v_chat.id, v_owner, v_me);
  v_ids := coalesce(v_ids, '{}'::uuid[]);

  -- The usage row, when it's the asker's own, for this job, in this workspace, and just written.
  select u.id into v_usage
  from public.ai_usage u
  where u.id = p_usage_id and u.profile_id = v_me and u.workspace_id = v_chat.workspace_id
    and u.job = 'reply' and u.created_at > now() - interval '15 minutes';

  v_first := (select split_part(btrim(p.name), ' ', 1) from public.profiles p where p.id = v_owner);

  if p_outcome = 'answered' then
    if v_text is null or char_length(v_text) > 1000 then
      raise exception 'An answer is one or two sentences.' using errcode = '22023';
    end if;
    if cardinality(v_ids) = 0 then
      raise exception 'An answer comes from a decision its Duet may answer from here.' using errcode = '22023';
    end if;
    if p_sure is null or p_sure = 'unsure' then
      raise exception 'A Duet only answers when it''s sure or fairly sure.' using errcode = '22023';
    end if;
    v_ids := v_ids[1:3];
    v_project := private.decision_project(v_ids[1]);

    insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary, question, decision_id, sure, usage_id)
    values (v_project, v_owner, v_me, 'answered', coalesce(v_about, left(v_text, 300)), left(btrim(v_m.body), 1000),
            v_ids[1], p_sure, v_usage)
    returning id into v_action;

    insert into public.chat_messages (chat_id, author_id, by_duet, body, reply_to_id, answered_from_id, sure)
    values (v_m.chat_id, v_owner, true, v_text, v_m.id, v_ids[1], p_sure)
    returning id into v_reply;

    insert into public.chat_message_decisions (message_id, decision_id, position)
    select v_reply, x.id, (x.ord - 1)::integer
    from unnest(v_ids) with ordinality as x (id, ord);
  else
    if p_outcome = 'drafted' then
      if v_text is null or char_length(v_text) > 2000 then
        raise exception 'A draft is a short reply.' using errcode = '22023';
      end if;
      if cardinality(v_ids) = 0 then
        raise exception 'A draft comes from a decision its Duet may answer from here.' using errcode = '22023';
      end if;
      v_ids := v_ids[1:1];
      v_project := private.decision_project(v_ids[1]);
    end if;
    -- Where it waits: with the draft's decision, else where the job said, else a thread this chat
    -- talks about, else the project the two of them were in last.
    if v_project is null and p_project_id is not null
       and exists (
         select 1 from public.projects p
         where p.id = p_project_id and p.workspace_id = v_chat.workspace_id and p.archived_at is null
       )
       and private.in_project(p_project_id, v_owner) and private.in_project(p_project_id, v_me) then
      v_project := p_project_id;
    end if;
    if v_project is null then
      select t.project_id into v_project
      from public.chat_threads ct
      join public.threads t on t.id = ct.thread_id
      join public.projects p on p.id = t.project_id and p.archived_at is null
      where ct.chat_id = v_chat.id and private.in_project(t.project_id, v_owner) and private.in_project(t.project_id, v_me)
      order by ct.linked_at
      limit 1;
    end if;
    if v_project is null then
      select p.id into v_project
      from public.projects p
      join public.project_members mo on mo.project_id = p.id and mo.profile_id = v_owner
      join public.project_members ma on ma.project_id = p.id and ma.profile_id = v_me
      where p.workspace_id = v_chat.workspace_id and p.archived_at is null
      order by greatest(mo.last_seen_at, ma.last_seen_at) desc nulls last, p.created_at
      limit 1;
    end if;
    if v_project is null then
      return jsonb_build_object('saved', false, 'why', 'no-project');
    end if;
    select ct.thread_id into v_thread
    from public.chat_threads ct
    join public.threads t on t.id = ct.thread_id and t.archived_at is null
    where ct.chat_id = v_chat.id and t.project_id = v_project
    order by ct.linked_at
    limit 1;

    insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary, question, thread_id,
                                     draft, draft_from, sure, usage_id)
    values (v_project, v_owner, v_me, 'asked', coalesce(v_about, left(btrim(v_m.body), 300)), left(btrim(v_m.body), 1000),
            v_thread,
            case when p_outcome = 'drafted' then v_text end,
            case when p_outcome = 'drafted' then v_ids[1] end,
            case when p_outcome = 'drafted' then p_sure end,
            v_usage)
    returning id into v_action;

    -- The teammate hears it was passed on. A draft stays between the Duet and its person.
    insert into public.chat_messages (chat_id, author_id, by_duet, body, reply_to_id)
    values (v_m.chat_id, v_owner, true,
            case when p_outcome = 'drafted' then format('I passed it to %s.', v_first)
                 else format('No decision of %s’s covers this yet, so I passed it to %s.', v_first, v_first) end,
            v_m.id)
    returning id into v_reply;
  end if;

  update public.chat_messages set duet_action_id = v_action where id = v_m.id;
  return jsonb_build_object('saved', true, 'action_id', v_action, 'reply_id', v_reply);
end;
$$;
comment on function private.duet_reply_saved(uuid, text, text, uuid[], public.duet_sure, text, uuid, uuid) is 'Saves what a teammate''s Duet did with a message the caller sent in a chat, once: its answer under the question with the decisions'' cards, or the passed-on note, and the line in its person''s Duet log with the draft when there is one. Answers whether it saved, and why not.';

create function public.duet_reply_saved(
  p_message_id uuid,
  p_outcome text,
  p_text text default null,
  p_decisions uuid[] default null,
  p_sure public.duet_sure default null,
  p_about text default null,
  p_project_id uuid default null,
  p_usage_id uuid default null
) returns jsonb
language sql volatile security invoker set search_path = ''
as $$
  select private.duet_reply_saved(p_message_id, p_outcome, p_text, p_decisions, p_sure, p_about, p_project_id, p_usage_id)
$$;
comment on function public.duet_reply_saved(uuid, text, text, uuid[], public.duet_sure, text, uuid, uuid) is 'For the duet function''s reply job: saves what a teammate''s Duet did with a message you sent in a chat. Answers whether it saved, and why not.';
revoke all on function public.duet_reply_saved(uuid, text, text, uuid[], public.duet_sure, text, uuid, uuid) from public, anon;
grant execute on function public.duet_reply_saved(uuid, text, text, uuid[], public.duet_sure, text, uuid, uuid) to authenticated, service_role;

grant execute on all functions in schema private to authenticated, service_role;
