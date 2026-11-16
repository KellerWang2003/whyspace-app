-- App build, part 4: decisions from AI tools and a decision's details.
-- This is also the connector's migration from the build plan:
-- * An AI tool can log a guess without a why. A confirmed decision still needs one.
-- * Each decision keeps who confirmed it and when, so the app shows "Decided by"
--   until it reads "Confirmed by".
-- * Each decision keeps the AI tool that logged it and the chat it came from,
--   so the summary card can list what you decided in each chat.
-- A decision also gets replies, the options the team weighed, the earlier
-- decisions it builds on (the ◉ From precedent mark), the people who decided it
-- with its author, a decide-by date for open questions, and the artifacts it
-- reaches. Sources can be a clip or feedback and point at an artifact. A clash
-- records how it was answered, and taking theirs withdraws the clashing decision.

alter type public.source_kind add value if not exists 'clip';
alter type public.source_kind add value if not exists 'feedback';

create type public.clash_answer as enum ('took_theirs', 'kept_mine', 'settled_together');
comment on type public.clash_answer is 'How the person whose decision clashed answered. took_theirs and settled_together withdraw their decision and resolve the clash. kept_mine keeps it, with their reason, and the clash stays until one side changes.';

-- The AI chats decisions come from --------------------------------------------------

create table public.tool_chats (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null default private.my_profile_id() references public.profiles (id) on delete cascade,
  tool text not null check (char_length(btrim(tool)) between 1 and 40),
  oauth_client_id uuid,
  external_id text check (external_id is null or char_length(external_id) <= 200),
  title text check (title is null or char_length(title) <= 120),
  started_at timestamptz not null default now(),
  last_logged_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (profile_id, tool, external_id)
);
comment on table public.tool_chats is 'A member''s chat in an AI tool, like Claude or ChatGPT, that logged decisions through the connector. The summary card lists each chat''s decisions to confirm. Only the member sees their chats.';
comment on column public.tool_chats.oauth_client_id is 'The connected tool''s client in Supabase''s sign-in server.';
comment on column public.tool_chats.external_id is 'The tool''s own id for the conversation, when it sends one.';
comment on column public.tool_chats.reviewed_at is 'When the member went through the summary card for this chat.';
create index tool_chats_profile_idx on public.tool_chats (profile_id, last_logged_at desc);

create function private.owns_tool_chat(p_tool_chat_id uuid, p_profile_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.tool_chats where id = p_tool_chat_id and profile_id = p_profile_id)
$$;

alter table public.tool_chats enable row level security;

create policy "See your own AI chats" on public.tool_chats
  for select to authenticated using (profile_id = (select private.my_profile_id()));

create policy "Add your own AI chats" on public.tool_chats
  for insert to authenticated with check (profile_id = (select private.my_profile_id()));

create policy "Update your own AI chats" on public.tool_chats
  for update to authenticated
  using (profile_id = (select private.my_profile_id()))
  with check (profile_id = (select private.my_profile_id()));

create policy "Remove your own AI chats" on public.tool_chats
  for delete to authenticated using (profile_id = (select private.my_profile_id()));

-- Decisions ---------------------------------------------------------------------------

alter table public.decisions
  add column confirmed_by uuid references public.profiles (id) on delete set null,
  add column confirmed_at timestamptz,
  add column logged_by_tool text check (logged_by_tool is null or char_length(btrim(logged_by_tool)) between 1 and 40),
  add column tool_chat_id uuid references public.tool_chats (id) on delete set null,
  add column decide_by date,
  add column withdrawn_at timestamptz;

comment on column public.decisions.author_id is 'Who decided it, or whose AI tool logged it: "Decided by" until it''s confirmed.';
comment on column public.decisions.confirmed_by is 'Who confirmed it: "Confirmed by". Set when the state turns confirmed.';
comment on column public.decisions.confirmed_at is 'When it was confirmed.';
comment on column public.decisions.logged_by_tool is 'The tool that logged it, like Claude, ChatGPT or Cursor. Empty when a member logged it in Whyspace.';
comment on column public.decisions.tool_chat_id is 'The AI chat it was logged from, for the summary card.';
comment on column public.decisions.decide_by is 'When an open question should be decided.';
comment on column public.decisions.withdrawn_at is 'When its author withdrew it, like after taking the other side of a clash. Withdrawn decisions leave every list.';
create index decisions_confirmed_by_idx on public.decisions (confirmed_by);
create index decisions_tool_chat_idx on public.decisions (tool_chat_id);

alter table public.decisions drop constraint decisions_need_a_why;
alter table public.decisions add constraint decisions_confirmed_need_a_why
  check (state <> 'confirmed' or char_length(btrim(coalesce(why, ''))) > 0);

comment on table public.decisions is 'What the team decided and why. A confirmed decision needs its why. A guess an AI tool logged, and an open question, can wait for one.';

-- Who confirmed it and when is written here, never by the app. An AI chat on a
-- decision has to be its author's own.
create function private.check_decision() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_app boolean := current_user in ('authenticated', 'anon');
begin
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

  if v_app and new.tool_chat_id is not null
     and (tg_op = 'INSERT' or new.tool_chat_id is distinct from old.tool_chat_id)
     and not private.owns_tool_chat(new.tool_chat_id, new.author_id) then
    raise exception 'A decision can only come from its author''s own AI chat.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger decisions_check before insert or update on public.decisions
  for each row execute function private.check_decision();

-- Decisions confirmed before this migration: their author confirmed them when
-- they decided.
alter table public.decisions disable trigger decisions_touch;
update public.decisions
set confirmed_by = author_id, confirmed_at = decided_at
where state = 'confirmed' and confirmed_at is null;
alter table public.decisions enable trigger decisions_touch;

-- Replies -----------------------------------------------------------------------------

create table public.decision_replies (
  id uuid primary key default gen_random_uuid(),
  decision_id uuid not null references public.decisions (id) on delete cascade,
  author_id uuid not null default private.my_profile_id() references public.profiles (id) on delete restrict,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.decision_replies is 'Replies on a decision''s sheet.';
create index decision_replies_decision_idx on public.decision_replies (decision_id, created_at);
create index decision_replies_author_idx on public.decision_replies (author_id);

create function private.guard_reply() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and new.decision_id is distinct from old.decision_id then
    raise exception 'A reply stays on its decision.' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger decision_replies_guard before update on public.decision_replies
  for each row execute function private.guard_reply();

alter table public.decision_replies enable row level security;

create policy "Members see replies" on public.decision_replies
  for select to authenticated using (private.is_project_member(private.decision_project(decision_id)));

create policy "Members reply as themselves" on public.decision_replies
  for insert to authenticated
  with check (
    author_id = (select private.my_profile_id())
    and private.is_project_member(private.decision_project(decision_id))
  );

create policy "Authors edit their replies" on public.decision_replies
  for update to authenticated
  using (author_id = (select private.my_profile_id()))
  with check (author_id = (select private.my_profile_id()));

create policy "Authors delete their replies" on public.decision_replies
  for delete to authenticated using (author_id = (select private.my_profile_id()));

-- Options the team weighed ----------------------------------------------------------

create table public.decision_options (
  id uuid primary key default gen_random_uuid(),
  decision_id uuid not null references public.decisions (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  why_not text check (why_not is null or char_length(why_not) <= 500),
  position integer not null default 0,
  created_at timestamptz not null default now()
);
comment on table public.decision_options is 'Options the team weighed and didn''t pick, each with the reason.';
create index decision_options_decision_idx on public.decision_options (decision_id, position);

alter table public.decision_options enable row level security;

create policy "Members see options" on public.decision_options
  for select to authenticated using (private.is_project_member(private.decision_project(decision_id)));

create policy "Authors add options" on public.decision_options
  for insert to authenticated with check (private.is_decision_author(decision_id));

create policy "Authors edit options" on public.decision_options
  for update to authenticated
  using (private.is_decision_author(decision_id))
  with check (private.is_decision_author(decision_id));

create policy "Authors remove options" on public.decision_options
  for delete to authenticated using (private.is_decision_author(decision_id));

-- What a decision builds on -----------------------------------------------------------

create table public.decision_links (
  project_id uuid not null,
  decision_id uuid not null,
  follows_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (decision_id, follows_id),
  constraint decision_links_decision_fkey foreign key (decision_id, project_id)
    references public.decisions (id, project_id) on delete cascade,
  constraint decision_links_follows_fkey foreign key (follows_id, project_id)
    references public.decisions (id, project_id) on delete cascade,
  constraint decision_links_two_decisions check (decision_id <> follows_id)
);
comment on table public.decision_links is 'An earlier decision this one builds on, in the same project. A guess that builds on a confirmed decision reads ◉ From precedent, and the map draws these as lines.';
create index decision_links_decision_idx on public.decision_links (decision_id, project_id);
create index decision_links_follows_idx on public.decision_links (follows_id, project_id);

alter table public.decision_links enable row level security;

create policy "Members see what decisions build on" on public.decision_links
  for select to authenticated using (private.is_project_member(project_id));

create policy "Authors say what their decision builds on" on public.decision_links
  for insert to authenticated with check (private.is_decision_author(decision_id));

create policy "Authors remove what their decision builds on" on public.decision_links
  for delete to authenticated using (private.is_decision_author(decision_id));

-- People who decided it with its author ---------------------------------------------

create table public.decision_deciders (
  decision_id uuid not null,
  project_id uuid not null,
  profile_id uuid not null,
  primary key (decision_id, profile_id),
  constraint decision_deciders_decision_fkey foreign key (decision_id, project_id)
    references public.decisions (id, project_id) on delete cascade,
  constraint decision_deciders_member_fkey foreign key (project_id, profile_id)
    references public.project_members (project_id, profile_id) on delete cascade
);
comment on table public.decision_deciders is 'Others who decided it with its author, like two people who settled a clash together. The decision shows both names.';
create index decision_deciders_decision_idx on public.decision_deciders (decision_id, project_id);
create index decision_deciders_member_idx on public.decision_deciders (project_id, profile_id);

alter table public.decision_deciders enable row level security;

create policy "Members see who decided" on public.decision_deciders
  for select to authenticated using (private.is_project_member(project_id));

create policy "Authors add who decided with them" on public.decision_deciders
  for insert to authenticated with check (private.is_decision_author(decision_id));

create policy "Authors remove who decided with them" on public.decision_deciders
  for delete to authenticated using (private.is_decision_author(decision_id));

-- The artifacts a decision reaches -----------------------------------------------------

create table public.decision_artifacts (
  project_id uuid not null,
  decision_id uuid not null,
  artifact_id uuid not null,
  knot_id uuid,
  created_at timestamptz not null default now(),
  primary key (decision_id, artifact_id),
  constraint decision_artifacts_decision_fkey foreign key (decision_id, project_id)
    references public.decisions (id, project_id) on delete cascade,
  constraint decision_artifacts_artifact_fkey foreign key (artifact_id, project_id)
    references public.artifacts (id, project_id) on delete cascade,
  constraint decision_artifacts_knot_fkey foreign key (knot_id, project_id)
    references public.knots (id, project_id) on delete set null (knot_id)
);
comment on table public.decision_artifacts is 'The artifacts a decision reaches. With a knot, the artifact needs an update until that knot is tied; without one, it already follows the decision.';
create index decision_artifacts_decision_idx on public.decision_artifacts (decision_id, project_id);
create index decision_artifacts_artifact_idx on public.decision_artifacts (artifact_id, project_id);
create index decision_artifacts_knot_idx on public.decision_artifacts (knot_id, project_id);

alter table public.decision_artifacts enable row level security;

create policy "Members see what decisions reach" on public.decision_artifacts
  for select to authenticated using (private.is_project_member(project_id));

create policy "Members link decisions to artifacts" on public.decision_artifacts
  for insert to authenticated with check (private.is_project_member(project_id));

create policy "Members change what decisions reach" on public.decision_artifacts
  for update to authenticated
  using (private.is_project_member(project_id))
  with check (private.is_project_member(project_id));

create policy "Members unlink decisions from artifacts" on public.decision_artifacts
  for delete to authenticated using (private.is_project_member(project_id));

create trigger decision_artifacts_keep_project before update on public.decision_artifacts
  for each row execute function private.keep_in_project();

-- Sources that point at an artifact -----------------------------------------------------

alter table public.decision_sources
  add column artifact_id uuid references public.artifacts (id) on delete set null;
comment on column public.decision_sources.artifact_id is 'The artifact this source is, like the clip of Luna pouncing. Always in the decision''s project.';
create index decision_sources_artifact_idx on public.decision_sources (artifact_id);

create function private.check_source() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.artifact_id is not null
     and private.artifact_project(new.artifact_id) is distinct from private.decision_project(new.decision_id) then
    raise exception 'A source has to come from the decision''s own project.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger decision_sources_check before insert or update on public.decision_sources
  for each row execute function private.check_source();

-- How a clash was answered --------------------------------------------------------------

alter table public.clashes
  add column answer public.clash_answer,
  add column answer_note text check (answer_note is null or char_length(answer_note) <= 500),
  add column answered_by uuid references public.profiles (id) on delete set null,
  add column answered_at timestamptz;

comment on column public.clashes.decision_id is 'The decision that clashes. Its mark turns into ▲, and only its author answers the clash.';
comment on column public.clashes.clashes_with_id is 'The confirmed decision it clashes with.';
comment on column public.clashes.answer_note is 'Why they kept theirs, which the other side sees.';
create index clashes_answered_by_idx on public.clashes (answered_by);

create function private.clash_answered() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.answer is distinct from old.answer or new.answer_note is distinct from old.answer_note then
    if current_user in ('authenticated', 'anon') then
      if not private.is_decision_author(new.decision_id) then
        raise exception 'Only the person whose decision clashes can answer it.' using errcode = '42501';
      end if;
      new.answered_by := private.my_profile_id();
      new.answered_at := now();
    else
      new.answered_by := coalesce(new.answered_by, old.answered_by);
      new.answered_at := coalesce(new.answered_at, now());
    end if;
    if new.answer is null then
      new.answered_by := null;
      new.answered_at := null;
    elsif new.answer in ('took_theirs', 'settled_together') then
      new.state := 'resolved';
    end if;
  end if;
  return new;
end;
$$;

create trigger clashes_answered before update on public.clashes
  for each row execute function private.clash_answered();

create trigger clashes_keep_project before update on public.clashes
  for each row execute function private.keep_in_project();

-- Answer a clash in one step: record the answer, and when they take the other
-- side or settled it together, withdraw their decision.
create function public.answer_clash(p_clash_id uuid, p_answer public.clash_answer, p_note text default null)
returns void
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_decision uuid;
begin
  select decision_id into v_decision from public.clashes where id = p_clash_id;
  if not found then
    raise exception 'This clash isn''t in your projects.' using errcode = 'P0002';
  end if;
  if not private.is_decision_author(v_decision) then
    raise exception 'Only the person whose decision clashes can answer it.' using errcode = '42501';
  end if;

  update public.clashes
  set answer = p_answer, answer_note = nullif(btrim(coalesce(p_note, '')), '')
  where id = p_clash_id;

  if p_answer in ('took_theirs', 'settled_together') then
    update public.decisions set withdrawn_at = coalesce(withdrawn_at, now()) where id = v_decision;
  end if;
end;
$$;

comment on function public.answer_clash(uuid, public.clash_answer, text) is 'The person whose decision clashes answers it: take theirs, keep mine (with a reason), or settled together. Taking theirs or settling withdraws their decision.';
revoke all on function public.answer_clash(uuid, public.clash_answer, text) from public, anon;
grant execute on function public.answer_clash(uuid, public.clash_answer, text) to authenticated, service_role;

grant execute on all functions in schema private to authenticated, service_role;
