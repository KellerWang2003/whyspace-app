-- App build, part 5: chats and Duet.
-- Chats belong to people, not projects: DMs, and groups anyone starts and links
-- to the threads they talk about. Messages can quote another message, carry
-- decision cards, be written by someone's Duet, or be a note only their author
-- sees. A decision said in a group is caught as a guess from its message.
-- Duet: your private chats with your Duet, and the log of what your Duet did for
-- you (answered a teammate, took an earlier decision into your work, or was asked
-- something none of your decisions covers, which then waits for you).
-- Only a chat's members see it. Only you see your Duet chats and your Duet's log.
-- Your Duet's answers and questions are written by the server; you answer the
-- questions it passes on.

create type public.chat_kind as enum ('dm', 'group');
create type public.duet_sure as enum ('sure', 'fairly', 'unsure');
comment on type public.duet_sure is 'How sure a Duet was. sure: a decision says it outright. fairly: it applied a decision to a similar case. unsure: it stretched a decision to cover something further away.';
create type public.duet_action_kind as enum ('answered', 'precedent', 'asked');
comment on type public.duet_action_kind is 'answered: told a teammate, from a decision. precedent: applied an earlier decision while its person worked. asked: a teammate asked and no decision covered it, so the question waits for its person.';
create type public.duet_role as enum ('member', 'duet');

-- Chats --------------------------------------------------------------------------------

create table public.chats (
  id uuid primary key default gen_random_uuid(),
  kind public.chat_kind not null,
  name text check (name is null or char_length(btrim(name)) between 1 and 80),
  created_by uuid default private.my_profile_id() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint chats_dm_has_no_name check (kind = 'group' or name is null)
);
comment on table public.chats is 'A DM between two people, or a group anyone starts. A DM is named after the other person.';
create index chats_created_by_idx on public.chats (created_by);

create table public.chat_members (
  chat_id uuid not null references public.chats (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  primary key (chat_id, profile_id)
);
comment on table public.chat_members is 'Who is in a chat, and when they last read it.';
create index chat_members_profile_idx on public.chat_members (profile_id);

create function private.is_chat_member(p_chat_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.chat_members m
    where m.chat_id = p_chat_id and m.profile_id = private.my_profile_id()
  )
$$;

create function private.chat_kind_of(p_chat_id uuid) returns public.chat_kind
language sql stable security definer set search_path = ''
as $$
  select kind from public.chats where id = p_chat_id
$$;

create table public.chat_threads (
  chat_id uuid not null references public.chats (id) on delete cascade,
  thread_id uuid not null references public.threads (id) on delete cascade,
  linked_at timestamptz not null default now(),
  primary key (chat_id, thread_id)
);
comment on table public.chat_threads is 'The threads a chat talks about. A decision caught in a group is filed in its first linked thread.';
create index chat_threads_thread_idx on public.chat_threads (thread_id);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats (id) on delete cascade,
  author_id uuid not null default private.my_profile_id() references public.profiles (id) on delete restrict,
  by_duet boolean not null default false,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  quote_id uuid,
  reply_to_id uuid,
  answered_from_id uuid references public.decisions (id) on delete set null,
  sure public.duet_sure,
  caught_decision_id uuid references public.decisions (id) on delete set null,
  clash_id uuid references public.clashes (id) on delete set null,
  duet_action_id uuid,
  only_for_author boolean not null default false,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  unique (id, chat_id),
  constraint chat_messages_quote_fkey foreign key (quote_id, chat_id)
    references public.chat_messages (id, chat_id) on delete set null (quote_id),
  constraint chat_messages_reply_fkey foreign key (reply_to_id, chat_id)
    references public.chat_messages (id, chat_id) on delete set null (reply_to_id)
);
comment on table public.chat_messages is 'A message in a chat. by_duet: its author''s Duet wrote it, which happens while they''re away.';
comment on column public.chat_messages.quote_id is 'The message it quotes, in the same chat.';
comment on column public.chat_messages.reply_to_id is 'The question a Duet''s reply answers, in the same chat. The reply folds under it.';
comment on column public.chat_messages.answered_from_id is 'The decision a Duet answered from.';
comment on column public.chat_messages.caught_decision_id is 'The guess caught from this message.';
comment on column public.chat_messages.clash_id is 'The clash a Duet brought both people in for.';
comment on column public.chat_messages.duet_action_id is 'The question to a Duet this message asks. It waits until its person answers.';
comment on column public.chat_messages.only_for_author is 'A note only its author sees, like their Duet saying it saved an answer as a decision.';
create index chat_messages_chat_idx on public.chat_messages (chat_id, created_at);
create index chat_messages_author_idx on public.chat_messages (author_id);
create index chat_messages_quote_idx on public.chat_messages (quote_id, chat_id);
create index chat_messages_reply_idx on public.chat_messages (reply_to_id, chat_id);
create index chat_messages_answered_from_idx on public.chat_messages (answered_from_id);
create index chat_messages_caught_idx on public.chat_messages (caught_decision_id);
create index chat_messages_clash_idx on public.chat_messages (clash_id);
create index chat_messages_duet_action_idx on public.chat_messages (duet_action_id);

create function private.can_see_chat_message(p_message_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.chat_messages m
    join public.chat_members cm on cm.chat_id = m.chat_id and cm.profile_id = private.my_profile_id()
    where m.id = p_message_id and (not m.only_for_author or m.author_id = private.my_profile_id())
  )
$$;

create function private.is_chat_message_author(p_message_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.chat_messages m
    where m.id = p_message_id and m.author_id = private.my_profile_id()
  )
$$;

create table public.chat_message_decisions (
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  decision_id uuid not null references public.decisions (id) on delete cascade,
  position integer not null default 0,
  primary key (message_id, decision_id)
);
comment on table public.chat_message_decisions is 'Decision cards shown under a message. A card shows only to people in the decision''s project.';
create index chat_message_decisions_decision_idx on public.chat_message_decisions (decision_id);

-- A decision source can be a chat message.
alter table public.decision_sources
  add column chat_message_id uuid references public.chat_messages (id) on delete set null;
comment on column public.decision_sources.chat_message_id is 'The chat message this decision was caught from.';
create index decision_sources_chat_message_idx on public.decision_sources (chat_message_id);

create function private.guard_chat_member() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.chat_id is distinct from old.chat_id
          or new.profile_id is distinct from old.profile_id
          or new.joined_at is distinct from old.joined_at) then
    raise exception 'Only when you last read the chat can change here.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger chat_members_guard before update on public.chat_members
  for each row execute function private.guard_chat_member();

create function private.guard_chat_message() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.chat_id is distinct from old.chat_id
          or new.author_id is distinct from old.author_id
          or new.by_duet is distinct from old.by_duet
          or new.created_at is distinct from old.created_at) then
    raise exception 'Only a message''s words can change.' using errcode = '42501';
  end if;
  if new.body is distinct from old.body then
    new.edited_at := now();
  end if;
  return new;
end;
$$;

create trigger chat_messages_guard before update on public.chat_messages
  for each row execute function private.guard_chat_message();

alter table public.chats enable row level security;
alter table public.chat_members enable row level security;
alter table public.chat_threads enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_message_decisions enable row level security;

create policy "Members see their chats" on public.chats
  for select to authenticated using (private.is_chat_member(id));

create policy "Members rename group chats" on public.chats
  for update to authenticated
  using (private.is_chat_member(id) and kind = 'group')
  with check (private.is_chat_member(id) and kind = 'group');

create policy "Members see who is in their chats" on public.chat_members
  for select to authenticated using (private.is_chat_member(chat_id));

create policy "Members add people they work with to groups" on public.chat_members
  for insert to authenticated
  with check (
    private.is_chat_member(chat_id)
    and private.chat_kind_of(chat_id) = 'group'
    and private.shares_project_with(profile_id)
  );

create policy "Members mark chats read" on public.chat_members
  for update to authenticated
  using (profile_id = (select private.my_profile_id()))
  with check (profile_id = (select private.my_profile_id()));

create policy "Members leave groups" on public.chat_members
  for delete to authenticated
  using (profile_id = (select private.my_profile_id()) and private.chat_kind_of(chat_id) = 'group');

create policy "Members see a chat's threads" on public.chat_threads
  for select to authenticated using (private.is_chat_member(chat_id));

create policy "Members link threads from their projects" on public.chat_threads
  for insert to authenticated
  with check (private.is_chat_member(chat_id) and private.is_project_member(private.thread_project(thread_id)));

create policy "Members unlink threads" on public.chat_threads
  for delete to authenticated using (private.is_chat_member(chat_id));

create policy "Members read messages" on public.chat_messages
  for select to authenticated
  using (
    private.is_chat_member(chat_id)
    and (not only_for_author or author_id = (select private.my_profile_id()))
  );

create policy "Members write as themselves" on public.chat_messages
  for insert to authenticated
  with check (private.is_chat_member(chat_id) and author_id = (select private.my_profile_id()));

create policy "Authors edit their messages" on public.chat_messages
  for update to authenticated
  using (author_id = (select private.my_profile_id()))
  with check (author_id = (select private.my_profile_id()));

create policy "Authors delete their messages" on public.chat_messages
  for delete to authenticated using (author_id = (select private.my_profile_id()));

create policy "Members see cards on messages" on public.chat_message_decisions
  for select to authenticated using (private.can_see_chat_message(message_id));

create policy "Authors add cards to their messages" on public.chat_message_decisions
  for insert to authenticated
  with check (
    private.is_chat_message_author(message_id)
    and private.is_project_member(private.decision_project(decision_id))
  );

create policy "Authors remove cards from their messages" on public.chat_message_decisions
  for delete to authenticated using (private.is_chat_message_author(message_id));

-- Start a chat: one person and no name is your DM with them (made once);
-- anything else is a new group. You can only chat with people you share a
-- project with, and link threads from your own projects.
create function private.start_chat(p_people uuid[], p_name text, p_thread_ids uuid[]) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_others uuid[];
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_person uuid;
  v_thread uuid;
  v_id uuid;
begin
  if v_me is null then
    raise exception 'Sign in to start a chat.' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct x), '{}') into v_others
  from unnest(coalesce(p_people, '{}'::uuid[])) as x
  where x is not null and x <> v_me;

  if cardinality(v_others) = 0 then
    raise exception 'Pick at least one person.' using errcode = '22023';
  end if;

  foreach v_person in array v_others loop
    if not private.shares_project_with(v_person) then
      raise exception 'You can only chat with people in your projects.' using errcode = '42501';
    end if;
  end loop;

  foreach v_thread in array coalesce(p_thread_ids, '{}'::uuid[]) loop
    if not private.is_project_member(private.thread_project(v_thread)) then
      raise exception 'You can only link threads from your projects.' using errcode = '42501';
    end if;
  end loop;

  if cardinality(v_others) = 1 and v_name is null then
    select c.id into v_id
    from public.chats c
    where c.kind = 'dm'
      and exists (select 1 from public.chat_members m where m.chat_id = c.id and m.profile_id = v_me)
      and exists (select 1 from public.chat_members m where m.chat_id = c.id and m.profile_id = v_others[1])
    limit 1;

    if v_id is null then
      insert into public.chats (kind, created_by) values ('dm', v_me) returning id into v_id;
      insert into public.chat_members (chat_id, profile_id) values (v_id, v_me), (v_id, v_others[1]);
    end if;
  else
    if v_name is null then
      select left(string_agg(split_part(p.name, ' ', 1), ', ' order by p.name), 80) into v_name
      from public.profiles p where p.id = any (v_others);
    end if;
    insert into public.chats (kind, name, created_by) values ('group', v_name, v_me) returning id into v_id;
    insert into public.chat_members (chat_id, profile_id)
    select v_id, x from unnest(array_append(v_others, v_me)) as x;
  end if;

  insert into public.chat_threads (chat_id, thread_id)
  select v_id, t from unnest(coalesce(p_thread_ids, '{}'::uuid[])) as t
  on conflict do nothing;

  return v_id;
end;
$$;

create function public.start_chat(p_people uuid[], p_name text default null, p_thread_ids uuid[] default null)
returns uuid
language sql volatile security invoker set search_path = ''
as $$
  select private.start_chat(p_people, p_name, p_thread_ids)
$$;

comment on function public.start_chat(uuid[], text, uuid[]) is 'Opens your DM with one person, or starts a group with several (or a named one), linked to the threads given. Returns the chat''s id.';
revoke all on function public.start_chat(uuid[], text, uuid[]) from public, anon;
grant execute on function public.start_chat(uuid[], text, uuid[]) to authenticated, service_role;

-- Your chats with your Duet -------------------------------------------------------------

create table public.duet_chats (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null default private.my_profile_id() references public.profiles (id) on delete cascade,
  title text check (title is null or char_length(btrim(title)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.duet_chats is 'A member''s chat with their Duet, listed in the Duet tab. Named by its first question unless it has a title. Only they see it.';
create index duet_chats_profile_idx on public.duet_chats (profile_id, updated_at desc);

create trigger duet_chats_touch before update on public.duet_chats
  for each row execute function private.touch_updated_at();

create function private.owns_duet_chat(p_chat_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.duet_chats c where c.id = p_chat_id and c.profile_id = private.my_profile_id()
  )
$$;

create table public.duet_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.duet_chats (id) on delete cascade,
  role public.duet_role not null,
  body text not null check (char_length(btrim(body)) between 1 and 8000),
  caught boolean not null default false,
  caught_project_id uuid references public.projects (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on table public.duet_messages is 'A message in a Duet chat: the member''s question or their Duet''s answer.';
comment on column public.duet_messages.caught is 'The answer shows While you were away, for one project (caught_project_id) or all of them.';
create index duet_messages_chat_idx on public.duet_messages (chat_id, created_at);
create index duet_messages_project_idx on public.duet_messages (caught_project_id);

create function private.owns_duet_message(p_message_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.duet_messages m
    join public.duet_chats c on c.id = m.chat_id
    where m.id = p_message_id and c.profile_id = private.my_profile_id()
  )
$$;

create table public.duet_message_refs (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.duet_messages (id) on delete cascade,
  decision_id uuid references public.decisions (id) on delete cascade,
  artifact_id uuid references public.artifacts (id) on delete cascade,
  position integer not null default 0,
  constraint duet_message_refs_one_thing check (num_nonnulls(decision_id, artifact_id) = 1)
);
comment on table public.duet_message_refs is 'The decisions and artifacts a Duet answer cites.';
create index duet_message_refs_message_idx on public.duet_message_refs (message_id, position);
create index duet_message_refs_decision_idx on public.duet_message_refs (decision_id);
create index duet_message_refs_artifact_idx on public.duet_message_refs (artifact_id);

alter table public.duet_chats enable row level security;
alter table public.duet_messages enable row level security;
alter table public.duet_message_refs enable row level security;

create policy "See your Duet chats" on public.duet_chats
  for select to authenticated using (profile_id = (select private.my_profile_id()));

create policy "Start Duet chats" on public.duet_chats
  for insert to authenticated with check (profile_id = (select private.my_profile_id()));

create policy "Rename your Duet chats" on public.duet_chats
  for update to authenticated
  using (profile_id = (select private.my_profile_id()))
  with check (profile_id = (select private.my_profile_id()));

create policy "Delete your Duet chats" on public.duet_chats
  for delete to authenticated using (profile_id = (select private.my_profile_id()));

create policy "See your Duet messages" on public.duet_messages
  for select to authenticated using (private.owns_duet_chat(chat_id));

create policy "Write in your Duet chats" on public.duet_messages
  for insert to authenticated with check (private.owns_duet_chat(chat_id));

create policy "Delete your Duet messages" on public.duet_messages
  for delete to authenticated using (private.owns_duet_chat(chat_id));

create policy "See what your Duet cited" on public.duet_message_refs
  for select to authenticated using (private.owns_duet_message(message_id));

create policy "Add what your Duet cited" on public.duet_message_refs
  for insert to authenticated
  with check (
    private.owns_duet_message(message_id)
    and (decision_id is null or private.is_project_member(private.decision_project(decision_id)))
    and (artifact_id is null or private.is_project_member(private.artifact_project(artifact_id)))
  );

create policy "Remove what your Duet cited" on public.duet_message_refs
  for delete to authenticated using (private.owns_duet_message(message_id));

-- What your Duet did ----------------------------------------------------------------------

create table public.duet_actions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  owner_id uuid not null,
  teammate_id uuid,
  kind public.duet_action_kind not null,
  summary text not null check (char_length(btrim(summary)) between 1 and 300),
  question text check (question is null or char_length(question) <= 1000),
  where_said text check (where_said is null or char_length(where_said) <= 80),
  decision_id uuid,
  touches_decision_id uuid,
  thread_id uuid,
  save_as text check (save_as is null or char_length(save_as) <= 200),
  sure public.duet_sure,
  happened_at timestamptz not null default now(),
  answer text check (answer is null or char_length(answer) <= 2000),
  answered_at timestamptz,
  saved_decision_id uuid,
  constraint duet_actions_owner_fkey foreign key (project_id, owner_id)
    references public.project_members (project_id, profile_id) on delete cascade,
  constraint duet_actions_teammate_fkey foreign key (project_id, teammate_id)
    references public.project_members (project_id, profile_id) on delete set null (teammate_id),
  constraint duet_actions_decision_fkey foreign key (decision_id, project_id)
    references public.decisions (id, project_id) on delete set null (decision_id),
  constraint duet_actions_touches_fkey foreign key (touches_decision_id, project_id)
    references public.decisions (id, project_id) on delete set null (touches_decision_id),
  constraint duet_actions_thread_fkey foreign key (thread_id, project_id)
    references public.threads (id, project_id) on delete set null (thread_id),
  constraint duet_actions_saved_fkey foreign key (saved_decision_id, project_id)
    references public.decisions (id, project_id) on delete set null (saved_decision_id)
);
comment on table public.duet_actions is 'What a member''s Duet did for them: answered a teammate from a decision, took an earlier decision into their work, or was asked something none of their decisions covers. Only that member sees it.';
comment on column public.duet_actions.owner_id is 'Whose Duet it was.';
comment on column public.duet_actions.teammate_id is 'The teammate it spoke with. For precedent, the member themselves.';
comment on column public.duet_actions.summary is 'What it said, applied or was asked, as a clause after "told Kelly", "took" or "asked your Duet".';
comment on column public.duet_actions.question is 'The teammate''s question in their own words.';
comment on column public.duet_actions.where_said is 'Where it was said when not in Whyspace, like Slack · DM.';
comment on column public.duet_actions.decision_id is 'The decision it answered from or applied. For a question, the decision that would answer it.';
comment on column public.duet_actions.touches_decision_id is 'Someone else''s decision the question touches. The Duet brings that person in.';
comment on column public.duet_actions.thread_id is 'Where an answer saved as a decision goes.';
comment on column public.duet_actions.save_as is 'What to save the answer as, when the answer''s own words don''t read as a decision.';
comment on column public.duet_actions.answer is 'The member''s own answer to a question their Duet passed on.';
comment on column public.duet_actions.saved_decision_id is 'The decision the answer was saved as, so the Duet can answer it next time.';
create index duet_actions_owner_idx on public.duet_actions (project_id, owner_id, happened_at desc);
create index duet_actions_teammate_idx on public.duet_actions (project_id, teammate_id);
create index duet_actions_decision_idx on public.duet_actions (decision_id, project_id);
create index duet_actions_touches_idx on public.duet_actions (touches_decision_id, project_id);
create index duet_actions_thread_idx on public.duet_actions (thread_id, project_id);
create index duet_actions_saved_idx on public.duet_actions (saved_decision_id, project_id);

alter table public.chat_messages
  add constraint chat_messages_duet_action_fkey foreign key (duet_action_id)
    references public.duet_actions (id) on delete set null;

create function private.guard_duet_action() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.project_id, new.owner_id, new.teammate_id, new.kind, new.summary, new.question,
          new.where_said, new.decision_id, new.touches_decision_id, new.thread_id, new.save_as,
          new.sure, new.happened_at)
         is distinct from
         (old.project_id, old.owner_id, old.teammate_id, old.kind, old.summary, old.question,
          old.where_said, old.decision_id, old.touches_decision_id, old.thread_id, old.save_as,
          old.sure, old.happened_at) then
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

create trigger duet_actions_guard before update on public.duet_actions
  for each row execute function private.guard_duet_action();

alter table public.duet_actions enable row level security;

create policy "See what your Duet did" on public.duet_actions
  for select to authenticated
  using (owner_id = (select private.my_profile_id()) and private.is_project_member(project_id));

create policy "Answer what your Duet passed on" on public.duet_actions
  for update to authenticated
  using (owner_id = (select private.my_profile_id()))
  with check (owner_id = (select private.my_profile_id()) and private.is_project_member(project_id));

grant execute on all functions in schema private to authenticated, service_role;
