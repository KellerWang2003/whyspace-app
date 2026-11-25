-- Logged means decided (Keller, Nov 25 2026): phase 1 of "Plan: decisions, context docs and the alert".
--
-- 1. A decision is decided, or it's an open question. Nothing waits to be confirmed any more: the
--    guesses already here become decided, and a decision is decided the moment it's logged, an AI
--    tool's too. The state keeps its stored name, 'confirmed', which the app now calls Decided. A guess
--    ('inferred') is never kept: one written by a copy of the app or the connector that hasn't caught
--    up is saved as decided, so the live connector keeps working until its own update.
-- 2. Every change to what a decision says is a version, V1, V2 and on (decision_versions), with who
--    made it, when, and the AI tool they made it through. The database writes them, never the app.
--    Bringing back an earlier version saves it again as the newest. An edit names the version it
--    started from, so two people editing at once can't save over each other (edit_decision). One
--    person's changes within ten minutes of their own last version fold into it, so a typo fixed a
--    minute later doesn't make a version of its own.
-- 3. Anyone in a decision's project can edit it, archive it and restore it. Archiving keeps who did it
--    and when (withdrawn_at, and the new withdrawn_by), isn't a version, and tells nobody.
-- 4. An AI tool still changes a decision it logged, until someone changes it in Whyspace. A clash
--    Whyspace finds for a decision an AI tool logged is still held for its person to answer, now that
--    the decision is decided from the start.

-- Decided or open ----------------------------------------------------------------------------------

comment on type public.decision_state is 'open: a question the team hasn''t decided yet. confirmed: decided, which the app calls Decided. inferred: no longer kept; a decision saved as one is saved as decided.';
comment on table public.decisions is 'What the team decided and why. A decision is decided the moment it''s logged, or it''s an open question until someone decides it. The why can come later, and the app shows that it''s missing.';
comment on column public.decisions.author_id is 'Who logged it, or whose AI tool did ("Decided by"). For an open question, who asked it.';
comment on column public.decisions.confirmed_by is 'Who decided it: whoever logged it, or whoever decided an open question.';
comment on column public.decisions.confirmed_at is 'When it was decided.';
comment on column public.decisions.withdrawn_at is 'When it was archived. Archived decisions leave every list, your Duet''s answers and AI tools'' searches, until someone restores them.';

alter table public.decisions
  add column version integer not null default 1 check (version >= 1),
  add column withdrawn_by uuid references public.profiles (id) on delete set null;
comment on column public.decisions.version is 'The number of its newest version (decision_versions). An edit names the version it started from.';
comment on column public.decisions.withdrawn_by is 'Who archived it. Empty when it isn''t archived, and for one archived before Whyspace kept who.';
create index decisions_withdrawn_by_idx on public.decisions (withdrawn_by);

-- Versions -------------------------------------------------------------------------------------------

create table public.decision_versions (
  id uuid primary key default gen_random_uuid(),
  decision_id uuid not null,
  project_id uuid not null,
  number integer not null check (number >= 1),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  why text check (why is null or char_length(why) <= 2000),
  state public.decision_state not null check (state <> 'inferred'),
  kind text not null check (kind in ('logged', 'edited', 'decided', 'restored')),
  restored_from integer check (restored_from is null or (kind = 'restored' and restored_from >= 1)),
  was_guess boolean not null default false,
  saved_by uuid references public.profiles (id) on delete set null,
  tool text check (tool is null or char_length(btrim(tool)) between 1 and 40),
  saved_at timestamptz not null default now(),
  unique (decision_id, number),
  constraint decision_versions_decision_fkey foreign key (decision_id, project_id)
    references public.decisions (id, project_id) on delete cascade
);
comment on table public.decision_versions is 'Every version of what a decision says, from V1: its title, its why and whether it was decided, who saved it, when, and the AI tool they saved it through. The database writes these as a decision is logged and changed; the app only reads them. Archiving isn''t a version.';
comment on column public.decision_versions.kind is 'logged: V1. edited: someone changed what it says. decided: an open question got its answer. restored: someone brought back an earlier version (restored_from).';
comment on column public.decision_versions.was_guess is 'V1 of a decision that was still a guess when every logged decision became decided (Nov 25 2026).';
comment on column public.decision_versions.saved_by is 'Who saved this version, or whose AI tool did.';
comment on column public.decision_versions.tool is 'The AI tool it was saved through, like Claude or ChatGPT. Empty when it was saved in Whyspace.';
comment on column public.decision_versions.saved_at is 'When this version was first saved. Changes folded into it keep this time.';
create index decision_versions_project_idx on public.decision_versions (project_id);
create index decision_versions_saved_by_idx on public.decision_versions (saved_by);

alter table public.decision_versions enable row level security;

create policy "Members see decisions' versions" on public.decision_versions
  for select to authenticated using (private.is_project_member(project_id));

-- V1 of every decision already here, as it reads now. A guess is decided from today, and its V1 says it
-- was a guess.
insert into public.decision_versions (
  decision_id, project_id, number, title, why, state, kind, was_guess, saved_by, tool, saved_at
)
select d.id, d.project_id, 1, d.title, d.why,
       case when d.state = 'inferred' then 'confirmed'::public.decision_state else d.state end,
       'logged', d.state = 'inferred', d.author_id, d.logged_by_tool, d.created_at
from public.decisions d;

-- A notice that still asks someone to confirm their own guess has nothing left to ask, so it's
-- handled. One that asks a teammate to look a guess over stays: it's a decision to review now.
update public.notices n
set done_at = now()
where n.need = 'decide' and n.done_at is null
  and exists (
    select 1 from public.decisions d
    where d.id = n.decision_id and d.state = 'inferred' and d.author_id = n.recipient_id
  );

-- A saved "To confirm" view showed what had the empty mark, which is now only open questions, so it
-- takes the name of the built-in view that does the same. One you already have by that name keeps
-- yours as it is.
update public.saved_views v
set name = 'Open questions'
where v.page = 'decisions' and v.name = 'To confirm' and v.filters ->> 'state' = 'empty'
  and not exists (
    select 1 from public.saved_views o
    where o.profile_id = v.profile_id and o.project_id is not distinct from v.project_id
      and o.page = v.page and o.name = 'Open questions'
  );

-- The guesses become decided as they are: decided by whoever logged them, on the day they were decided.
-- This isn't an edit, so nothing reads as changed today, and a clash an AI tool is still asking its
-- person about stays theirs alone.
alter table public.decisions disable trigger decisions_touch;
alter table public.decisions disable trigger decisions_clashes_follow;
update public.decisions
set state = 'confirmed', confirmed_by = author_id, confirmed_at = decided_at
where state = 'inferred';
alter table public.decisions enable trigger decisions_clashes_follow;
alter table public.decisions enable trigger decisions_touch;

-- Who decided it and who archived it, written as it's saved ----------------------------------------
-- As before, who decided it and when is written here, never by the app, and an AI chat on a decision
-- has to be its author's own. A guess is saved as decided. Who archived it is written the same way.

create or replace function private.check_decision() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_app boolean := current_user in ('authenticated', 'anon');
begin
  -- Logged means decided.
  if new.state = 'inferred' then
    new.state := 'confirmed';
  end if;

  if new.state = 'confirmed' then
    if tg_op = 'INSERT' or old.state is distinct from 'confirmed' then
      if v_app then
        new.confirmed_by := private.my_profile_id();
        new.confirmed_at := now();
      else
        new.confirmed_by := coalesce(new.confirmed_by, new.author_id);
        new.confirmed_at := coalesce(new.confirmed_at, case when tg_op = 'INSERT' then new.decided_at else now() end);
      end if;
    elsif v_app then
      new.confirmed_by := old.confirmed_by;
      new.confirmed_at := old.confirmed_at;
    end if;
  else
    new.confirmed_by := null;
    new.confirmed_at := null;
  end if;

  if new.withdrawn_at is null then
    new.withdrawn_by := null;
  elsif tg_op = 'INSERT' or old.withdrawn_at is null then
    if v_app then
      new.withdrawn_at := now();
      new.withdrawn_by := private.my_profile_id();
    end if;
  elsif v_app then
    -- Archiving it again keeps when it was first archived, and by whom.
    new.withdrawn_at := old.withdrawn_at;
    new.withdrawn_by := old.withdrawn_by;
  end if;

  if v_app and new.tool_chat_id is not null
     and (tg_op = 'INSERT' or new.tool_chat_id is distinct from old.tool_chat_id)
     and not private.owns_tool_chat(new.tool_chat_id, new.author_id) then
    raise exception 'A decision can only come from its author''s own AI chat.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Anyone in its project edits, archives and restores a decision --------------------------------------
-- The rules before let only its author change a decision, and a member settle one whose author left.
-- Now anyone in its project can, someone with limited access too, since every change is a version that
-- can be brought back. What stays fixed: the project it's in, who logged it, the AI tool and chat it came
-- from, and when it was decided and logged. A decision can't go back to being an open question.

create policy "Members edit decisions" on public.decisions
  for update to authenticated
  using (private.is_project_member(project_id))
  with check (private.is_project_member(project_id));

create or replace function private.guard_decision() returns trigger
language plpgsql set search_path = ''
as $$
declare
  -- What a change can touch. The other triggers write who decided and archived it, when it last
  -- changed and its version, and search is made from the title and why.
  v_changes constant text[] := array[
    'title', 'why', 'state', 'thread_id', 'decide_by', 'replaces_id', 'withdrawn_at', 'withdrawn_by',
    'confirmed_by', 'confirmed_at', 'updated_at', 'version', 'search'
  ];
begin
  if current_user in ('authenticated', 'anon') then
    if new.project_id is distinct from old.project_id then
      raise exception 'A decision stays in the project it was logged in.' using errcode = '42501';
    end if;
    if (to_jsonb(new) - v_changes) is distinct from (to_jsonb(old) - v_changes) then
      raise exception 'Who logged a decision, and where and when it came from, stay as they are.'
        using errcode = '42501';
    end if;
    if old.state <> 'open' and new.state = 'open' then
      raise exception 'A decision can''t go back to being an open question.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- Versions, continued: the database keeps them ----------------------------------------------------------

-- The AI tool a change comes through: inside one of the connector's functions, the tool's name.
create function private.change_tool() returns text
language sql stable set search_path = ''
as $$
  select case when coalesce(current_setting('whyspace.connector', true), '') = 'on'
              then private.tool_name(private.tool_client()) end
$$;
comment on function private.change_tool() is 'The AI tool the change being saved comes through, like Claude. Empty for a change made in Whyspace.';

-- Its version number, before it's saved. A change to what it says is the next version, unless the
-- same person saved the version it's at, through the same tool or none, as an edit in the last ten
-- minutes: then it folds into that one. Bringing a version back and deciding an open question are
-- always versions of their own.
create function private.number_decision_version() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_last public.decision_versions;
begin
  if tg_op = 'INSERT' then
    new.version := 1;
    return new;
  end if;
  new.version := old.version;
  if new.title is not distinct from old.title and new.why is not distinct from old.why
     and new.state is not distinct from old.state then
    return new;
  end if;
  select v.* into v_last from public.decision_versions v
  where v.decision_id = old.id and v.number = old.version;
  if found
     and coalesce(current_setting('whyspace.restoring', true), '') = ''
     and new.state = old.state
     and v_last.kind in ('logged', 'edited')
     and v_last.saved_by = private.my_profile_id()
     and v_last.tool is not distinct from private.change_tool()
     and v_last.saved_at > now() - interval '10 minutes' then
    return new;
  end if;
  new.version := old.version + 1;
  return new;
end;
$$;

-- Writes the version once the decision is saved.
create function private.keep_decision_version() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_restored integer := nullif(current_setting('whyspace.restoring', true), '')::integer;
  v_me uuid := private.my_profile_id();
  v_tool text := private.change_tool();
begin
  if tg_op = 'INSERT' then
    insert into public.decision_versions (decision_id, project_id, number, title, why, state, kind, saved_by, tool, saved_at)
    values (new.id, new.project_id, 1, new.title, new.why, new.state, 'logged',
            coalesce(v_me, new.author_id), coalesce(new.logged_by_tool, v_tool), new.created_at);
    return null;
  end if;
  if new.title is not distinct from old.title and new.why is not distinct from old.why
     and new.state is not distinct from old.state then
    return null;
  end if;
  if new.version = old.version then
    update public.decision_versions
    set title = new.title, why = new.why, state = new.state
    where decision_id = new.id and number = new.version;
  else
    insert into public.decision_versions (decision_id, project_id, number, title, why, state, kind, restored_from, saved_by, tool)
    values (new.id, new.project_id, new.version, new.title, new.why, new.state,
            case when v_restored is not null then 'restored'
                 when old.state = 'open' and new.state <> 'open' then 'decided'
                 else 'edited' end,
            v_restored, coalesce(v_me, new.author_id), v_tool);
  end if;
  return null;
end;
$$;

-- Before triggers run in name order, so the version is numbered last, once the state is decided.
create trigger decisions_version before insert or update on public.decisions
  for each row execute function private.number_decision_version();

create trigger decisions_versions_kept after insert or update on public.decisions
  for each row execute function private.keep_decision_version();

-- Changing what a decision says, from the version you started from. Someone else's newer version
-- turns it away (PT409, which the API answers as 409 Conflict), so nobody saves over a change they haven't seen. Answers with the version
-- it's at now, which is the same one when nothing changed.
create function public.edit_decision(p_decision_id uuid, p_title text, p_why text, p_based_on integer)
returns integer
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  v_why text := nullif(btrim(coalesce(p_why, '')), '');
  v_d public.decisions;
  v_now integer;
  v_rows integer;
begin
  select d.* into v_d from public.decisions d where d.id = p_decision_id for update;
  if not found then
    raise exception 'That decision isn''t in your projects.' using errcode = 'P0002';
  end if;
  if v_d.withdrawn_at is not null then
    raise exception 'It''s archived. Restore it first.' using errcode = '22023';
  end if;
  if p_based_on is distinct from v_d.version then
    raise exception 'Someone changed this decision a moment ago.' using errcode = 'PT409';
  end if;
  if v_title = '' then
    raise exception 'A decision needs a title.' using errcode = '22023';
  end if;
  if char_length(v_title) > 200 then
    raise exception 'Keep the title under 200 characters, and put the reasons in the why.' using errcode = '22023';
  end if;
  if char_length(coalesce(v_why, '')) > 2000 then
    raise exception 'Keep the why under 2,000 characters.' using errcode = '22023';
  end if;
  update public.decisions set title = v_title, why = v_why where id = v_d.id
  returning version into v_now;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'You can''t change this decision.' using errcode = '42501';
  end if;
  return v_now;
end;
$$;
comment on function public.edit_decision(uuid, text, text, integer) is 'Changes what a decision says, as the member, from the version they started from (p_based_on). A newer version turns it away with PT409 (409 Conflict). Answers with the version the decision is at now.';
revoke all on function public.edit_decision(uuid, text, text, integer) from public, anon;
grant execute on function public.edit_decision(uuid, text, text, integer) to authenticated, service_role;

-- Bringing back an earlier version: its title and why become the newest version. An open question's
-- version can't come back on a decision that has been decided since.
create function public.restore_decision_version(p_decision_id uuid, p_number integer, p_based_on integer)
returns integer
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_d public.decisions;
  v_v public.decision_versions;
  v_now integer;
  v_rows integer;
begin
  select d.* into v_d from public.decisions d where d.id = p_decision_id for update;
  if not found then
    raise exception 'That decision isn''t in your projects.' using errcode = 'P0002';
  end if;
  if v_d.withdrawn_at is not null then
    raise exception 'It''s archived. Restore it first.' using errcode = '22023';
  end if;
  if p_based_on is distinct from v_d.version then
    raise exception 'Someone changed this decision a moment ago.' using errcode = 'PT409';
  end if;
  select v.* into v_v from public.decision_versions v where v.decision_id = v_d.id and v.number = p_number;
  if not found then
    raise exception 'That version isn''t there.' using errcode = 'P0002';
  end if;
  if v_v.state = 'open' and v_d.state <> 'open' then
    raise exception 'That version was still an open question.' using errcode = '22023';
  end if;
  perform set_config('whyspace.restoring', p_number::text, true);
  update public.decisions set title = v_v.title, why = v_v.why where id = v_d.id
  returning version into v_now;
  get diagnostics v_rows = row_count;
  perform set_config('whyspace.restoring', '', true);
  if v_rows = 0 then
    raise exception 'You can''t change this decision.' using errcode = '42501';
  end if;
  return v_now;
end;
$$;
comment on function public.restore_decision_version(uuid, integer, integer) is 'Brings back an earlier version of a decision as its newest, as the member, from the version they were looking at (p_based_on). A newer version turns it away with PT409 (409 Conflict). Answers with the version the decision is at now.';
revoke all on function public.restore_decision_version(uuid, integer, integer) from public, anon;
grant execute on function public.restore_decision_version(uuid, integer, integer) to authenticated, service_role;

-- AI tools ----------------------------------------------------------------------------------------
-- An AI tool changes a decision it logged, as before, but no longer only while it's a guess: until
-- someone changes it in Whyspace. That is, while its newest version is one this member saved through
-- this same tool. The same decision logged twice in one chat is still one decision.

create function private.tool_still_owns(p_decision public.decisions, p_me uuid, p_tool text) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.decision_versions v
    where v.decision_id = p_decision.id and v.number = p_decision.version
      and v.saved_by = p_me and v.tool = p_tool
  )
$$;
comment on function private.tool_still_owns(public.decisions, uuid, text) is 'True while the newest version of a decision is one this member saved through this AI tool: nobody has changed it in Whyspace since.';

-- Logging. The decision is saved as decided by the member ("Decided by"), from their own AI chat. The
-- answer still carries the decisions that share its words, under the name the connector reads
-- (related_confirmed), and the chat's summary card in Whyspace lists what came in since its person last
-- went through it.

create or replace function public.connector_log_decision(
  p_project_id uuid,
  p_title text,
  p_why text default null,
  p_thread_id uuid default null,
  p_quote text default null,
  p_chat_id uuid default null,
  p_chat_title text default null,
  p_decision_id uuid default null,
  p_clashes_with uuid default null,
  p_clash_note text default null,
  p_builds_on uuid[] default null,
  p_external_chat_id text default null
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
  v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  v_why text := nullif(btrim(coalesce(p_why, '')), '');
  v_quote text := nullif(left(btrim(coalesce(p_quote, '')), 500), '');
  v_chat_title text := nullif(left(btrim(regexp_replace(coalesce(p_chat_title, ''), '\s+', ' ', 'g')), 120), '');
  v_note text := nullif(left(btrim(coalesce(p_clash_note, '')), 500), '');
  v_external text := nullif(left(btrim(coalesce(p_external_chat_id, '')), 200), '');
  v_old public.decisions;
  v_decision public.decisions;
  v_project uuid;
  v_chat uuid;
  v_saved text;
  v_first_name text;
  v_follows uuid;
  v_related jsonb;
begin
  select * into v_client, v_tool, v_me from private.connector_enter();
  if v_me is null then
    raise exception 'You aren''t in a workspace yet. Create or join one in Whyspace first.' using errcode = '42501';
  end if;

  if v_title = '' then
    raise exception 'A decision needs a title.' using errcode = '22023';
  end if;
  if char_length(v_title) > 200 then
    raise exception 'Keep the title under 200 characters, and put the reasons in the why.' using errcode = '22023';
  end if;
  if char_length(v_why) > 2000 then
    raise exception 'Keep the why under 2,000 characters.' using errcode = '22023';
  end if;
  if coalesce(array_length(p_builds_on, 1), 0) > 5 then
    raise exception 'A decision builds on five earlier ones at most.' using errcode = '22023';
  end if;

  -- Changing one this tool logged earlier, until someone changes it in Whyspace.
  if p_decision_id is not null then
    select d.* into v_old
    from public.decisions d
    where d.id = p_decision_id and d.author_id = v_me and d.logged_by_tool is not null
      and d.withdrawn_at is null
      and exists (select 1 from public.tool_chats c where c.id = d.tool_chat_id and c.oauth_client_id = v_client);
    if not found then
      raise exception 'You can only change a decision this tool logged for you.' using errcode = '42501';
    end if;
    if not private.tool_still_owns(v_old, v_me, v_tool) then
      raise exception 'It changed in Whyspace since you logged it, so it changes there now.' using errcode = '42501';
    end if;
    if p_project_id is not null and p_project_id <> v_old.project_id then
      raise exception 'A decision stays in the project it was logged in.' using errcode = '42501';
    end if;
    v_project := v_old.project_id;
    v_chat := v_old.tool_chat_id;
  else
    v_project := p_project_id;
    if v_project is null
       or not exists (select 1 from public.projects p where p.id = v_project and p.archived_at is null) then
      raise exception 'That project isn''t one of yours.' using errcode = '42501';
    end if;
  end if;

  if p_thread_id is not null and not exists (
    select 1 from public.threads t where t.id = p_thread_id and t.project_id = v_project and t.archived_at is null
  ) then
    raise exception 'That thread isn''t in this project.' using errcode = '22023';
  end if;

  -- One log at a time for each member and tool. An AI tool often logs a few
  -- decisions side by side, and they have to land in the same chat.
  perform pg_advisory_xact_lock(hashtextextended('connector_log:' || v_me::text || ':' || v_client::text, 0));

  -- The chat it comes from: the one named, the tool's own id for it, or the one
  -- this tool logged to in the last half hour. Otherwise a new one.
  if v_chat is null and p_chat_id is not null then
    select c.id into v_chat from public.tool_chats c
    where c.id = p_chat_id and c.profile_id = v_me and c.oauth_client_id = v_client;
  end if;
  if v_chat is null and v_external is not null then
    select c.id into v_chat from public.tool_chats c
    where c.profile_id = v_me and c.tool = v_tool and c.external_id = v_external;
  end if;
  if v_chat is null and v_external is null then
    select c.id into v_chat from public.tool_chats c
    where c.profile_id = v_me and c.oauth_client_id = v_client
      and c.last_logged_at > now() - interval '30 minutes'
    order by c.last_logged_at desc
    limit 1;
  end if;
  if v_chat is null then
    insert into public.tool_chats (tool, oauth_client_id, external_id, title)
    values (v_tool, v_client, v_external, v_chat_title)
    returning id into v_chat;
  else
    -- The summary card lists what came in after its person last went through it (reviewed_at).
    update public.tool_chats
    set last_logged_at = now(), title = coalesce(v_chat_title, title)
    where id = v_chat;
  end if;

  -- The same decision logged twice in one chat is one decision.
  if v_old.id is null then
    select d.* into v_old
    from public.decisions d
    where d.tool_chat_id = v_chat and d.author_id = v_me
      and d.withdrawn_at is null and lower(d.title) = lower(v_title)
      and private.tool_still_owns(d, v_me, v_tool)
    order by d.created_at desc
    limit 1;
  end if;

  if v_old.id is null then
    if (select count(*) from public.decisions d
        where d.author_id = v_me and d.logged_by_tool is not null and d.created_at > now() - interval '1 hour') >= 60 then
      raise exception 'That''s 60 decisions in an hour. Log only what was really decided.';
    end if;
    insert into public.decisions (project_id, thread_id, title, why, state, logged_by_tool, tool_chat_id)
    values (v_project, p_thread_id, v_title, v_why, 'confirmed', v_tool, v_chat)
    returning * into v_decision;
    v_saved := 'new';
  else
    update public.decisions
    set title = v_title, why = coalesce(v_why, why), thread_id = coalesce(p_thread_id, thread_id)
    where id = v_old.id
    returning * into v_decision;
    v_saved := 'updated';
  end if;

  -- Where it came from: the member's chat, with their own words when the tool sends them.
  update public.decision_sources s
  set quote = coalesce(v_quote, s.quote)
  where s.decision_id = v_decision.id and s.kind = 'chat' and s.tool = v_tool;
  if not found then
    select split_part(btrim(pr.name), ' ', 1) into v_first_name from public.profiles pr where pr.id = v_me;
    insert into public.decision_sources (decision_id, kind, label, tool, quote)
    values (v_decision.id, 'chat',
            left(coalesce(nullif(v_first_name, ''), 'A member') || '''s chat with ' || v_tool, 120), v_tool, v_quote);
  end if;

  -- Earlier decisions it builds on.
  if p_builds_on is not null then
    foreach v_follows in array p_builds_on loop
      if v_follows = v_decision.id or not exists (
        select 1 from public.decisions f where f.id = v_follows and f.project_id = v_project and f.withdrawn_at is null
      ) then
        raise exception 'A decision it builds on isn''t in this project.' using errcode = '22023';
      end if;
      insert into public.decision_links (project_id, decision_id, follows_id)
      values (v_project, v_decision.id, v_follows)
      on conflict (decision_id, follows_id) do nothing;
    end loop;
  end if;

  -- A clash the member chose to log: this decision says what it goes against.
  if p_clashes_with is not null then
    if p_clashes_with = v_decision.id or not exists (
      select 1 from public.decisions f
      where f.id = p_clashes_with and f.project_id = v_project and f.state = 'confirmed' and f.withdrawn_at is null
    ) then
      raise exception 'A clash is with a confirmed decision in the same project.' using errcode = '22023';
    end if;
    insert into public.clashes (project_id, decision_id, clashes_with_id, note)
    values (v_project, v_decision.id, p_clashes_with, coalesce(v_note, 'It goes against this confirmed decision.'))
    on conflict (decision_id, clashes_with_id) do nothing;
  end if;

  -- Decisions that share its words, for the tool to read beside it.
  select coalesce(jsonb_agg(private.decision_for_tools(d) order by r.score desc), '[]'::jsonb) into v_related
  from (
    select r.decision_id, r.score
    from private.rank_decisions(v_decision.title || ' ' || coalesce(v_decision.why, ''), v_project) r
    join public.decisions d on d.id = r.decision_id
    where d.id <> v_decision.id and d.state = 'confirmed'
      and not exists (select 1 from public.decisions n where n.replaces_id = d.id and n.withdrawn_at is null)
      and not exists (select 1 from public.clashes c where c.decision_id = v_decision.id and c.clashes_with_id = d.id)
      and not exists (select 1 from public.decision_links l where l.decision_id = v_decision.id and l.follows_id = d.id)
    order by r.score desc
    limit 5
  ) r
  join public.decisions d on d.id = r.decision_id;

  return jsonb_build_object(
    'saved', v_saved,
    'decision', private.decision_for_tools(v_decision),
    'chat_id', v_chat,
    'needs_why', v_decision.why is null,
    'related_confirmed', v_related
  );
end;
$$;

comment on function public.connector_log_decision(uuid, text, text, uuid, text, uuid, text, uuid, uuid, text, uuid[], text) is 'For the connector: saves a decision from the member''s AI chat as decided by them, with its why, thread and their own words. It can also change one the same tool logged, until someone changes it in Whyspace, and say what it builds on. It answers with the decisions that share its words. It never deletes.';

create or replace function public.connector_answer_clash(
  p_decision_id uuid,
  p_answer text,
  p_reason text default null,
  p_title text default null,
  p_why text default null
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
  v_reason text := nullif(left(btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g')), 500), '');
  v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  v_why text := nullif(btrim(coalesce(p_why, '')), '');
  v_d public.decisions;
  v_other public.decisions;
  v_c public.clashes;
  v_did text;
  v_chat uuid;
begin
  select * into v_client, v_tool, v_me from private.connector_enter();
  if not private.connector_owns_decision(p_decision_id, v_client, v_me) then
    raise exception 'You can only answer for a decision this tool logged for you.' using errcode = '42501';
  end if;
  select d.* into v_d from public.decisions d where d.id = p_decision_id;

  select x.* into v_c from public.clashes x
  where x.decision_id = v_d.id and x.state = 'open'
  order by x.held desc, x.created_at desc
  limit 1;
  if not found then
    raise exception 'That decision has no clash waiting for an answer.' using errcode = '22023';
  end if;
  select o.* into v_other from public.decisions o where o.id = v_c.clashes_with_id;

  if p_answer = 'use_theirs' then
    if v_title <> '' and lower(v_title) <> lower(v_d.title) then
      -- The decision changes to follow theirs, and builds on it.
      if not private.tool_still_owns(v_d, v_me, v_tool) then
        raise exception 'It changed in Whyspace since you logged it, so it changes there now.' using errcode = '42501';
      end if;
      if char_length(v_title) > 200 then
        raise exception 'Keep the title under 200 characters, and put the reasons in the why.' using errcode = '22023';
      end if;
      if char_length(v_why) > 2000 then
        raise exception 'Keep the why under 2,000 characters.' using errcode = '22023';
      end if;
      update public.clashes set answer = 'took_theirs' where id = v_c.id;
      update public.decisions set title = v_title, why = coalesce(v_why, why) where id = v_d.id;
      insert into public.decision_links (project_id, decision_id, follows_id)
      values (v_d.project_id, v_d.id, v_other.id)
      on conflict (decision_id, follows_id) do nothing;
      v_did := 'changed';
    else
      perform public.answer_clash(v_c.id, 'took_theirs', null);
      v_did := 'withdrawn';
    end if;
  elsif p_answer = 'use_mine' then
    perform public.answer_clash(v_c.id, 'kept_mine', v_reason);
    v_did := case when v_other.author_id = v_me then 'replaced' else 'kept' end;
  elsif p_answer = 'ask_why' then
    if v_other.author_id = v_me then
      raise exception 'It''s their own decision, so there''s nobody to ask.' using errcode = '22023';
    end if;
    v_chat := public.talk_about_clash(v_c.id);
    v_did := 'asked';
  elsif p_answer = 'not_a_clash' then
    perform public.dismiss_clash(v_c.id);
    v_did := 'dismissed';
  else
    raise exception 'Answer use_theirs, use_mine, ask_why or not_a_clash.' using errcode = '22023';
  end if;

  select d.* into v_d from public.decisions d where d.id = p_decision_id;
  return jsonb_strip_nulls(jsonb_build_object(
    'did', v_did,
    'decision', private.decision_for_tools(v_d),
    'with', private.decision_for_tools(v_other),
    'same_person', v_other.author_id = v_me,
    'chat_id', v_chat
  ));
end;
$$;

comment on function public.connector_answer_clash(uuid, text, text, text, text) is 'For the connector: what the member told their AI tool when it passed a clash on. use_theirs changes the decision to follow the other one (with a new title), unless someone changed it in Whyspace since, or archives it, and no clash is recorded. use_mine records the clash, with their reason. ask_why records it and opens their DM with the other person. not_a_clash closes it as a wrong alarm.';

-- Whyspace's judge ----------------------------------------------------------------------------------------
-- The judge already reads every decision that stands, now that every logged decision is decided. A
-- clash it finds for a decision an AI tool logged is held for that tool's person to answer, as before:
-- it no longer waits on whether the decision is confirmed, since every one is.

create or replace function private.clash_judged(
  p_check_id uuid,
  p_decision_id uuid,
  p_words text,
  p_tool text,
  p_outcome text,
  p_against_id uuid,
  p_note text,
  p_standing integer,
  p_read integer,
  p_listed integer,
  p_ms integer
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_note text := nullif(left(btrim(regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g')), 500), '');
  v_outcome text := p_outcome;
  v_d public.decisions;
  v_other public.decisions;
  v_against_words text;
  v_old public.clashes;
  v_clash public.clashes;
  v_check uuid;
  v_same boolean;
  v_hold boolean;
  v_state text;
begin
  select d.* into v_d from public.decisions d where d.id = p_decision_id;
  if v_me is null or not found or not private.is_project_member(v_d.project_id) then
    raise exception 'That decision isn''t in your projects.' using errcode = 'P0002';
  end if;
  if v_outcome is null or v_outcome not in ('clear', 'clash', 'failed') then
    raise exception 'A check ends clear, clash or failed.' using errcode = '22023';
  end if;

  -- A clash is with a confirmed decision that stands in the same project, and comes with its reason.
  if v_outcome = 'clash' then
    select o.* into v_other
    from public.decisions o
    where o.id = p_against_id and o.project_id = v_d.project_id and o.id <> v_d.id
      and o.id is distinct from v_d.replaces_id and private.decision_stands(o.id);
    if not found or v_note is null then
      v_outcome := 'failed';
    else
      v_against_words := private.decision_words(v_other.title, v_other.why);
    end if;
  end if;

  insert into public.clash_checks (
    id, project_id, decision_id, words, asked_by, tool, standing, read, listed,
    outcome, against_id, against_words, note, ms
  ) values (
    coalesce(p_check_id, gen_random_uuid()), v_d.project_id, v_d.id, coalesce(p_words, ''), v_me, p_tool,
    greatest(coalesce(p_standing, 0), 0), greatest(coalesce(p_read, 0), 0), greatest(coalesce(p_listed, 0), 0),
    v_outcome,
    case when v_outcome = 'clash' then v_other.id end,
    case when v_outcome = 'clash' then v_against_words end,
    case when v_outcome = 'clash' then v_note end,
    case when p_ms >= 0 then p_ms end
  )
  returning id into v_check;

  -- Its words changed while it was read, or it was withdrawn: this finding is about the old ones.
  v_same := v_d.withdrawn_at is null and private.decision_words(v_d.title, v_d.why) = coalesce(p_words, '');
  if not v_same or v_outcome = 'failed' then
    return jsonb_build_object('check_id', v_check, 'outcome', v_outcome, 'state', case when v_same then 'failed' else 'stale' end);
  end if;

  -- A clash Whyspace found before, and didn't find again now that one of the two decisions
  -- reads differently or the other no longer stands, is over.
  update public.clashes x set state = 'resolved'
  where x.decision_id = v_d.id and x.state = 'open' and x.by_whyspace
    and (v_outcome = 'clear' or x.clashes_with_id <> v_other.id)
    and (
      not private.decision_stands(x.clashes_with_id)
      or not coalesce((
        select k.words = p_words and k.against_words = private.decision_words(o.title, o.why)
        from public.clash_checks k, public.decisions o
        where k.id = x.check_id and o.id = x.clashes_with_id
      ), false)
    );

  if v_outcome = 'clear' then
    return jsonb_build_object('check_id', v_check, 'outcome', v_outcome, 'state', 'clear');
  end if;

  -- An AI tool's person gets asked first. In Whyspace there's no moment to ask. A decision an AI tool
  -- logs is decided from the start now, so this no longer waits on whether it's confirmed.
  v_hold := p_tool is not null;

  select x.* into v_old from public.clashes x
  where x.decision_id = v_d.id and x.clashes_with_id = v_other.id;
  if found and v_old.state = 'open' then
    -- Already known. One Whyspace found now stands on these words.
    update public.clashes set check_id = v_check, note = v_note
    where id = v_old.id and by_whyspace
    returning * into v_clash;
    if not found then
      v_clash := v_old;
    end if;
    v_state := 'known';
  elsif found and private.clash_answered_on(v_old, p_words, v_against_words) then
    -- Its person already answered this pair on these words.
    v_state := 'answered';
  elsif found then
    -- Answered on other words, and found again on these: both people see it anew.
    delete from public.clash_views where clash_id = v_old.id;
    update public.clashes
    set state = 'open', note = v_note, by_whyspace = true, held = v_hold, check_id = v_check,
        answer = null, answer_note = null, asked_at = null, dismissed_by = null, dismissed_at = null,
        dismissed_words = null, dismissed_against_words = null, created_at = now()
    where id = v_old.id
    returning * into v_clash;
    v_state := 'new';
  else
    insert into public.clashes (project_id, decision_id, clashes_with_id, note, raised_by, by_whyspace, held, check_id)
    values (v_d.project_id, v_d.id, v_other.id, v_note, null, true, v_hold, v_check)
    returning * into v_clash;
    v_state := 'new';
  end if;

  return jsonb_strip_nulls(jsonb_build_object(
    'check_id', v_check,
    'outcome', v_outcome,
    'state', v_state,
    'clash', case when v_clash.id is not null then jsonb_strip_nulls(jsonb_build_object(
      'id', v_clash.id,
      'with', v_clash.clashes_with_id,
      'note', v_clash.note,
      'held', v_clash.held,
      'answer', v_clash.answer
    )) end
  ));
end;
$$;

comment on function private.clash_judged(uuid, uuid, text, text, text, uuid, text, integer, integer, integer, integer) is 'Saves what a clash check found. Clear closes a clash Whyspace had found before one of the two decisions changed. A clash is recorded at once for a decision made in Whyspace, and held for its person to answer when an AI tool logged it.';
comment on function private.decision_mark(public.decisions) is 'A decision''s mark in words for AI tools: Clash, Confirmed (decided) or Open. A decision is never a guess any more, so From precedent and Guess no longer come out. The connector''s next update calls Confirmed Decided.';

grant execute on all functions in schema private to authenticated, service_role;
