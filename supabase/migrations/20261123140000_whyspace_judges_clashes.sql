-- Whyspace judges clashes (Keller, Nov 23 2026: the AI plan, wave 1).
--
-- Until now an AI tool decided what counted as a clash: log_decision handed it the
-- confirmed decisions that shared words with the new one, and the tool judged. A
-- decision made in Whyspace itself was never checked. Now Whyspace is the one judge,
-- for every decision, wherever it's made, and every place shows the same answer.
--
-- * The check runs in the duet Edge Function (supabase/functions/duet/clash). It
--   reads every confirmed decision in the project that still stands, closest first:
--   the same thread, then the ones linked to it, then the rest. Nothing is left out
--   for not sharing a word. Past 1,000 it reads the thread, the linked ones and the
--   200 closest in meaning (decision_meanings). Claude then says whether the new
--   decision goes against one of them, and why, in one sentence.
-- * A decision an AI tool logs is checked inside log_decision, so the tool passes the
--   answer on and asks its person. Until they answer, the clash is held: only they
--   see it. "Use mine" and "Ask them why" record it. "Use theirs" and "Not a clash"
--   never do.
-- * A decision made or confirmed in Whyspace has no moment to ask, so its clash is
--   recorded at once. So is a held one, when its decision is confirmed.
-- * A recorded clash shows once to each of the two people whose decisions clash
--   (clash_views). It blocks nothing.
-- * "Not a clash" closes it for both and counts as a wrong alarm. Every check is
--   kept (clash_checks), with what it read and what it found. What each check
--   cost, and which model and prompt wrote it, is in ai_usage under the same id.
--
-- Like the rest of the connector, an AI tool reaches this only through functions
-- named connector_..., as its member, under the member's own access rules.
--
-- Runs after duet_ai_foundation: it reads the owner's AI switch (private.ai_on) and
-- logs what a check an AI tool asked for cost through private.log_ai_usage.

-- What a decision says ----------------------------------------------------------------
-- A check is about two decisions' words. When either changes, they're read again.

create function private.decision_words(p_title text, p_why text) returns text
language sql immutable set search_path = ''
as $$
  select md5(
    lower(btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g')))
    || E'\n' ||
    lower(btrim(regexp_replace(coalesce(p_why, ''), '\s+', ' ', 'g')))
  )
$$;
comment on function private.decision_words(text, text) is 'A fingerprint of a decision''s title and why. A clash check is about these words: when they change, the decision is read again.';

-- A confirmed decision stands until it's withdrawn, or a newer confirmed one replaces it.
create function private.decision_stands(p_decision_id uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.decisions c
    where c.id = p_decision_id and c.state = 'confirmed' and c.withdrawn_at is null
      and not exists (
        select 1 from public.decisions n
        where n.replaces_id = c.id and n.state = 'confirmed' and n.withdrawn_at is null
      )
  )
$$;

-- What decisions mean -----------------------------------------------------------------
-- Only used to pick the closest ones once a project passes 1,000 confirmed decisions.

create extension if not exists vector with schema extensions;

create table public.decision_meanings (
  decision_id uuid primary key references public.decisions (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  words text not null,
  meaning extensions.vector(384) not null,
  made_at timestamptz not null default now()
);
comment on table public.decision_meanings is 'What each decision means, as numbers (gte-small), so the clash check can find the closest ones in a project with more than 1,000 confirmed decisions. Saved by the duet function as it checks, once a project passes 500. Members of the project can read them.';
comment on column public.decision_meanings.words is 'The fingerprint of the title and why it was made from. When they change, it''s made again.';
create index decision_meanings_project_idx on public.decision_meanings (project_id);

alter table public.decision_meanings enable row level security;
revoke insert, update, delete, truncate on table public.decision_meanings from anon, authenticated;

create policy "Members read what their decisions mean" on public.decision_meanings
  for select to authenticated using (private.is_project_member(project_id));

-- Every check ---------------------------------------------------------------------------

create table public.clash_checks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  decision_id uuid not null references public.decisions (id) on delete cascade,
  words text not null,
  asked_by uuid references public.profiles (id) on delete set null,
  tool text check (tool is null or char_length(btrim(tool)) between 1 and 40),
  standing integer not null default 0 check (standing >= 0),
  read integer not null default 0 check (read >= 0),
  listed integer not null default 0 check (listed >= 0),
  outcome text not null check (outcome in ('clear', 'clash', 'failed')),
  against_id uuid references public.decisions (id) on delete set null,
  against_words text,
  note text check (note is null or char_length(note) <= 500),
  ms integer check (ms is null or ms >= 0),
  created_at timestamptz not null default now()
);
comment on table public.clash_checks is 'Every time Whyspace checked a decision against the confirmed ones: what it read and what it found. Its id is the run_id of its rows in ai_usage, which hold the models, prompt versions and cost. Written by the duet function only. Members of the project can read them.';
comment on column public.clash_checks.words is 'The fingerprint of the title and why it read.';
comment on column public.clash_checks.asked_by is 'Whose save or log ran the check.';
comment on column public.clash_checks.tool is 'The AI tool whose log ran it, like Claude. Empty when the decision was made in Whyspace.';
comment on column public.clash_checks.standing is 'How many confirmed decisions still stood in the project.';
comment on column public.clash_checks.read is 'How many of them it read: all of them, up to 1,000.';
comment on column public.clash_checks.listed is 'How many the first read listed as possible clashes.';
comment on column public.clash_checks.outcome is 'clear: it goes against nothing. clash: it goes against against_id. failed: the check couldn''t finish.';
comment on column public.clash_checks.against_words is 'The fingerprint of the confirmed decision it goes against, as it read it.';
comment on column public.clash_checks.note is 'Why, in one sentence, when it found a clash.';
create index clash_checks_decision_idx on public.clash_checks (decision_id, created_at desc);
create index clash_checks_project_idx on public.clash_checks (project_id, created_at desc);
create index clash_checks_asked_by_idx on public.clash_checks (asked_by, created_at desc);
create index clash_checks_against_idx on public.clash_checks (against_id);

alter table public.clash_checks enable row level security;
revoke insert, update, delete, truncate on table public.clash_checks from anon, authenticated;

create policy "Members see checks" on public.clash_checks
  for select to authenticated using (private.is_project_member(project_id));

-- What a clash keeps now ----------------------------------------------------------------

alter table public.clashes
  add column by_whyspace boolean not null default false,
  add column held boolean not null default false,
  add column asked_at timestamptz,
  add column dismissed_by uuid references public.profiles (id) on delete set null,
  add column dismissed_at timestamptz,
  add column dismissed_words text,
  add column dismissed_against_words text,
  add column check_id uuid references public.clash_checks (id) on delete set null;

comment on column public.clashes.note is 'Why the two decisions clash, in one sentence a teammate would accept.';
comment on column public.clashes.raised_by is 'The member who raised it by hand. Empty when Whyspace caught it.';
comment on column public.clashes.by_whyspace is 'True when Whyspace''s check found it. Nobody can set this by hand.';
comment on column public.clashes.held is 'True while an AI tool is still asking its person what to do. Only the person whose decision clashes sees a held clash. Keeping theirs, asking why, or confirming the decision records it, and then everyone in the project sees it.';
comment on column public.clashes.asked_at is 'When the person whose decision clashes asked the other why.';
comment on column public.clashes.dismissed_at is 'When one of the two people said it isn''t a clash. It counts as a wrong alarm.';
comment on column public.clashes.dismissed_words is 'The fingerprint of the decision that clashes, as it read when it was dismissed. With dismissed_against_words, it keeps a wrong alarm closed until one of the two decisions changes.';
comment on column public.clashes.dismissed_against_words is 'The fingerprint of the confirmed decision it went against, as it read when it was dismissed.';
comment on column public.clashes.check_id is 'The check that found it.';
create index clashes_dismissed_by_idx on public.clashes (dismissed_by);
create index clashes_check_idx on public.clashes (check_id);

-- A held clash is its author's alone, and nobody raises one in Whyspace's name.
alter policy "Members see clashes" on public.clashes
  using (
    private.is_project_member(project_id)
    and (not held or private.is_decision_author(decision_id))
  );

alter policy "Members raise clashes" on public.clashes
  with check (
    private.is_project_member(project_id)
    and raised_by = private.my_profile_id()
    and not by_whyspace
    and not held
    and check_id is null
    and asked_at is null
    and dismissed_at is null
  );

-- What a member can change on a clash by hand. The functions below do the rest.
create function private.guard_clash() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    -- What Whyspace found stays as it found it.
    new.by_whyspace := old.by_whyspace;
    new.check_id := old.check_id;
    new.dismissed_by := old.dismissed_by;
    new.dismissed_at := old.dismissed_at;
    new.dismissed_words := old.dismissed_words;
    new.dismissed_against_words := old.dismissed_against_words;
    if old.by_whyspace then
      new.decision_id := old.decision_id;
      new.clashes_with_id := old.clashes_with_id;
      new.note := old.note;
      new.raised_by := old.raised_by;
    end if;
    -- A wrong alarm stays closed until Whyspace finds the pair again on new words.
    if old.dismissed_at is not null then
      new.state := old.state;
    end if;
    if new.held is distinct from old.held or new.asked_at is distinct from old.asked_at then
      if not private.is_decision_author(old.decision_id) then
        raise exception 'Only the person whose decision clashes can do that.' using errcode = '42501';
      end if;
      -- A held clash can be recorded, never held again. Once asked, it stays asked.
      new.held := old.held and new.held;
      new.asked_at := case when new.asked_at is null then old.asked_at else coalesce(old.asked_at, now()) end;
    end if;
  end if;
  -- Keeping theirs, or asking the other person why, records a held clash.
  if new.held and new.state = 'open' and (new.answer = 'kept_mine' or new.asked_at is not null) then
    new.held := false;
  end if;
  return new;
end;
$$;

-- After clashes_answered, which sets the state an answer brings.
create trigger clashes_guard before update on public.clashes
  for each row execute function private.guard_clash();

-- A pair its person already answered on these same words. A clash Whyspace found is held to
-- the words its check read, and a wrong alarm to the words both decisions said when one of
-- the two people dismissed it, so "Not a clash" also sticks for a clash raised by hand.
create function private.clash_answered_on(p_clash public.clashes, p_words text, p_against_words text) returns boolean
language sql stable set search_path = ''
as $$
  select p_clash.state = 'resolved' and (
    (
      p_clash.dismissed_at is not null
      and p_clash.dismissed_words = p_words
      and p_clash.dismissed_against_words = p_against_words
    )
    or exists (
      select 1 from public.clash_checks k
      where k.id = p_clash.check_id and k.words = p_words and k.against_words = p_against_words
    )
  )
$$;

-- Who has seen a clash ------------------------------------------------------------------

create table public.clash_views (
  clash_id uuid not null references public.clashes (id) on delete cascade,
  profile_id uuid not null default private.my_profile_id() references public.profiles (id) on delete cascade,
  seen_at timestamptz not null default now(),
  done_at timestamptz,
  primary key (clash_id, profile_id)
);
comment on table public.clash_views is 'Who has seen a clash, so it shows once to each of the two people: in Needs you, or in the overlay for whoever hasn''t seen it yet. Yours only.';
comment on column public.clash_views.seen_at is 'When its card first showed to them.';
comment on column public.clash_views.done_at is 'When they were done with the card: they talked it over, or said "Got it".';
create index clash_views_profile_idx on public.clash_views (profile_id);

alter table public.clash_views enable row level security;

create policy "See what you've seen" on public.clash_views
  for select to authenticated using (profile_id = (select private.my_profile_id()));

create policy "Mark a clash you can see" on public.clash_views
  for insert to authenticated
  with check (
    profile_id = (select private.my_profile_id())
    and exists (select 1 from public.clashes x where x.id = clash_id)
  );

create policy "Change your own mark" on public.clash_views
  for update to authenticated
  using (profile_id = (select private.my_profile_id()))
  with check (profile_id = (select private.my_profile_id()));

create function public.see_clash(p_clash_id uuid, p_done boolean default false) returns void
language sql volatile security invoker set search_path = ''
as $$
  insert into public.clash_views (clash_id, done_at)
  values (p_clash_id, case when p_done then now() end)
  on conflict (clash_id, profile_id) do update
  set done_at = coalesce(public.clash_views.done_at, excluded.done_at)
$$;
comment on function public.see_clash(uuid, boolean) is 'Marks a clash as seen by you, so the overlay doesn''t show it again. With p_done, you''re done with its card and it leaves Needs you.';
revoke all on function public.see_clash(uuid, boolean) from public, anon;
grant execute on function public.see_clash(uuid, boolean) to authenticated, service_role;

-- A decision changes, and its clashes follow ---------------------------------------------

create function private.clashes_follow_decision() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Confirming a decision records the clash an AI tool was still asking about.
  if new.state = 'confirmed' and old.state is distinct from 'confirmed' then
    update public.clashes set held = false
    where decision_id = new.id and held and state = 'open';
  end if;
  -- A withdrawn decision clashes with nothing, and nothing clashes with it.
  if new.withdrawn_at is not null and old.withdrawn_at is null then
    update public.clashes set state = 'resolved'
    where state = 'open' and (decision_id = new.id or clashes_with_id = new.id);
  end if;
  return null;
end;
$$;

create trigger decisions_clashes_follow after update on public.decisions
  for each row execute function private.clashes_follow_decision();

-- What the check reads ------------------------------------------------------------------
-- Every confirmed decision in the project that still stands, closest first. It runs as
-- the member, so the access rules decide what it can read.

create function private.clash_read(
  p_decision_id uuid,
  p_meaning extensions.vector,
  p_everything boolean,
  p_tool text
) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  -- Past this many confirmed decisions it reads the thread, the linked ones and the
  -- closest in meaning. Meanings are saved from half that, so they're there by then.
  c_all constant integer := 1000;
  c_closest constant integer := 200;
  v_me uuid := private.my_profile_id();
  v_d public.decisions;
  v_words text;
  v_workspace uuid;
  v_standing integer;
  v_candidates jsonb;
  v_needs_meaning boolean;
  v_open jsonb;
  v_owed jsonb := '[]'::jsonb;
  v_again jsonb;
begin
  select d.* into v_d from public.decisions d where d.id = p_decision_id and d.withdrawn_at is null;
  if not found then
    raise exception 'That decision isn''t in your projects, or it was withdrawn.' using errcode = 'P0002';
  end if;
  v_words := private.decision_words(v_d.title, v_d.why);
  v_workspace := private.project_workspace(v_d.project_id);

  if (select count(*) from public.clash_checks k
      where k.asked_by = v_me and k.created_at > now() - interval '1 hour') >= 300 then
    raise exception 'That''s 300 checks in an hour. Try again later.' using errcode = '54000';
  end if;

  with standing as (
    select c.id, c.title, c.why, c.thread_id, c.author_id,
      coalesce(c.confirmed_at, c.decided_at) as at,
      case
        when v_d.thread_id is not null and c.thread_id = v_d.thread_id then 0
        -- It builds on this one, this one builds on it, or the same with the decision it replaces.
        when exists (
          select 1 from public.decision_links l
          where (l.decision_id in (v_d.id, v_d.replaces_id) and l.follows_id = c.id)
             or (l.decision_id = c.id and l.follows_id in (v_d.id, v_d.replaces_id))
        ) then 1
        -- They reach the same doc or the same knot.
        when exists (
          select 1 from public.decision_artifacts a
          join public.decision_artifacts b
            on b.artifact_id = a.artifact_id or b.knot_id = a.knot_id
          where a.decision_id in (v_d.id, v_d.replaces_id) and b.decision_id = c.id
        ) then 1
        -- They came from the same doc.
        when exists (
          select 1 from public.decision_sources a
          join public.decision_sources b on b.artifact_id = a.artifact_id
          where a.decision_id in (v_d.id, v_d.replaces_id) and b.decision_id = c.id
        ) then 1
        -- One reaches the knot the other made.
        when exists (
          select 1 from public.knots k
          join public.decision_artifacts a on a.knot_id = k.id
          where (k.decision_id in (v_d.id, v_d.replaces_id) and a.decision_id = c.id)
             or (k.decision_id = c.id and a.decision_id in (v_d.id, v_d.replaces_id))
        ) then 1
        else 2
      end as tier,
      case when p_meaning is not null then (
        select m.meaning operator(extensions.<=>) p_meaning
        from public.decision_meanings m
        where m.decision_id = c.id and m.words = private.decision_words(c.title, c.why)
      ) end as far
    from public.decisions c
    where c.project_id = v_d.project_id
      and c.id <> v_d.id
      and c.state = 'confirmed'
      and c.withdrawn_at is null
      -- The one it replaces on purpose, and any that a newer confirmed decision replaced, don't stand.
      and c.id is distinct from v_d.replaces_id
      and not exists (
        select 1 from public.decisions n
        where n.replaces_id = c.id and n.state = 'confirmed' and n.withdrawn_at is null
      )
      -- A pair its person already answered on these same words isn't asked again.
      and not exists (
        select 1 from public.clashes x
        where x.decision_id = v_d.id and x.clashes_with_id = c.id
          and private.clash_answered_on(x, v_words, private.decision_words(c.title, c.why))
      )
  ),
  ranked as (
    select s.*,
      count(*) over () as total,
      case when s.tier = 2 and s.far is not null then
        row_number() over (partition by (s.tier = 2 and s.far is not null) order by s.far)
      end as nearness
    from standing s
  ),
  kept as (
    -- Nothing is left out for having no meaning saved yet: it's read until it has one.
    select r.* from ranked r
    where r.total <= c_all or coalesce(p_everything, false)
       or r.tier < 2 or r.far is null or r.nearness <= c_closest
  )
  select
    coalesce((select max(r.total) from ranked r), 0),
    coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', k.id,
      'title', k.title,
      'why', nullif(btrim(k.why), ''),
      'thread', (select t.name from public.threads t where t.id = k.thread_id),
      'by', (select p.name from public.profiles p where p.id = k.author_id),
      'author_id', k.author_id,
      'on', to_char(k.at, 'YYYY-MM-DD'),
      'near', case k.tier when 0 then 'thread' when 1 then 'linked' else 'rest' end
    )) order by k.tier, k.far nulls last, k.at desc), '[]'::jsonb)
  into v_standing, v_candidates
  from kept k;

  -- Too many to read whole, and no meaning to pick the closest by: say so, and send none.
  v_needs_meaning := v_standing > c_all and p_meaning is null and not coalesce(p_everything, false);
  if v_needs_meaning then
    v_candidates := '[]'::jsonb;
  end if;

  -- The clash it already has. One a member raised by hand stands as it is. One Whyspace
  -- found stands while both decisions say what they said and the other still stands.
  select jsonb_strip_nulls(jsonb_build_object(
    'id', x.id,
    'with', x.clashes_with_id,
    'against', jsonb_strip_nulls(jsonb_build_object(
      'id', o.id,
      'title', o.title,
      'why', nullif(btrim(o.why), ''),
      'thread', (select t.name from public.threads t where t.id = o.thread_id),
      'by', (select p.name from public.profiles p where p.id = o.author_id),
      'author_id', o.author_id,
      'on', to_char(coalesce(o.confirmed_at, o.decided_at), 'YYYY-MM-DD')
    )),
    'note', x.note,
    'held', x.held,
    'answer', x.answer,
    'same_words', not x.by_whyspace or (
      private.decision_stands(o.id)
      and coalesce((
        select k.words = v_words and k.against_words = private.decision_words(o.title, o.why)
        from public.clash_checks k where k.id = x.check_id
      ), false)
    )
  ))
  into v_open
  from public.clashes x
  join public.decisions o on o.id = x.clashes_with_id
  where x.decision_id = v_d.id and x.state = 'open'
  order by x.created_at
  limit 1;

  -- Decisions with no meaning saved yet, this one first, for the check to fill in as it goes.
  if v_standing > c_all / 2 then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', o.id,
      'words', private.decision_words(o.title, o.why),
      'text', o.title || coalesce(E'\n' || nullif(btrim(o.why), ''), '')
    )), '[]'::jsonb)
    into v_owed
    from (
      select c.id, c.title, c.why
      from public.decisions c
      where c.project_id = v_d.project_id and c.withdrawn_at is null
        and (c.state = 'confirmed' or c.id = v_d.id)
        and not exists (
          select 1 from public.decision_meanings m
          where m.decision_id = c.id and m.words = private.decision_words(c.title, c.why)
        )
      order by (c.id = v_d.id) desc, c.decided_at desc
      limit 25
    ) o;
  end if;

  -- Decisions whose clash was found against this one as it used to read, or against the
  -- one it now replaces: they're read again.
  select coalesce(jsonb_agg(a.decision_id), '[]'::jsonb)
  into v_again
  from (
    select distinct x.decision_id
    from public.clashes x
    left join public.clash_checks k on k.id = x.check_id
    where x.project_id = v_d.project_id and x.state = 'open' and x.by_whyspace
      and x.decision_id <> v_d.id
      and (
        (x.clashes_with_id = v_d.id and k.against_words is distinct from v_words)
        or (x.clashes_with_id = v_d.replaces_id and v_d.state = 'confirmed')
      )
    limit 5
  ) a;

  return jsonb_build_object(
    'decision', jsonb_strip_nulls(jsonb_build_object(
      'id', v_d.id,
      'title', v_d.title,
      'why', nullif(btrim(v_d.why), ''),
      'state', v_d.state,
      'thread', (select t.name from public.threads t where t.id = v_d.thread_id),
      'by', (select p.name from public.profiles p where p.id = v_d.author_id),
      'author_id', v_d.author_id,
      'project', (select pj.name from public.projects pj where pj.id = v_d.project_id),
      'project_id', v_d.project_id,
      'replaces', (
        select jsonb_strip_nulls(jsonb_build_object('title', o.title, 'why', nullif(btrim(o.why), '')))
        from public.decisions o where o.id = v_d.replaces_id
      ),
      'builds_on', (
        select jsonb_agg(f.title order by f.decided_at)
        from public.decision_links l
        join public.decisions f on f.id = l.follows_id
        where l.decision_id = v_d.id and f.withdrawn_at is null
      )
    )),
    'words', v_words,
    'workspace_id', v_workspace,
    'ai_on', coalesce(private.ai_on(v_workspace), false),
    'asked_by', v_me,
    'tool', p_tool,
    'standing', v_standing,
    'needs_meaning', v_needs_meaning,
    'narrowed', v_standing > c_all and jsonb_array_length(v_candidates) < v_standing,
    'candidates', v_candidates,
    'open', v_open,
    'owed', v_owed,
    'again', v_again
  );
end;
$$;
comment on function private.clash_read(uuid, extensions.vector, boolean, text) is 'What the clash check reads for one decision: the decision, and every confirmed decision in its project that still stands, closest first (the same thread, then the linked ones, then the rest). Past 1,000 it asks for the decision''s meaning, then keeps the thread, the linked ones, the 200 closest in meaning and any with no meaning saved yet. Nothing is left out for not sharing a word.';

create function public.clash_read(
  p_decision_id uuid,
  p_meaning text default null,
  p_everything boolean default false
) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select private.clash_read(p_decision_id, p_meaning::extensions.vector, p_everything, null)
$$;
comment on function public.clash_read(uuid, text, boolean) is 'For the duet function: what a clash check reads for a decision made in Whyspace, as the member who saved it. p_meaning picks the closest once a project passes 1,000 confirmed decisions; p_everything reads them all when no meaning can be made.';
revoke all on function public.clash_read(uuid, text, boolean) from public, anon;
grant execute on function public.clash_read(uuid, text, boolean) to authenticated, service_role;

-- An AI tool only checks a decision it logged for its member.
create function private.connector_owns_decision(p_decision_id uuid, p_client uuid, p_me uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1
    from public.decisions d
    join public.tool_chats c on c.id = d.tool_chat_id
    where d.id = p_decision_id and d.author_id = p_me and d.logged_by_tool is not null
      and c.oauth_client_id = p_client
  )
$$;

create function public.connector_clash_read(
  p_decision_id uuid,
  p_meaning text default null,
  p_everything boolean default false
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
begin
  select * into v_client, v_tool, v_me from private.connector_enter();
  if not private.connector_owns_decision(p_decision_id, v_client, v_me) then
    raise exception 'An AI tool can only check a decision it logged for you.' using errcode = '42501';
  end if;
  return private.clash_read(p_decision_id, p_meaning::extensions.vector, p_everything, v_tool);
end;
$$;
comment on function public.connector_clash_read(uuid, text, boolean) is 'For the duet function, when the connector asks: what a clash check reads for a decision this AI tool just logged for its member.';
revoke all on function public.connector_clash_read(uuid, text, boolean) from public, anon;
grant execute on function public.connector_clash_read(uuid, text, boolean) to authenticated, service_role;

-- What the check found ------------------------------------------------------------------

create function private.clash_judged(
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

  -- An AI tool's person gets asked first. In Whyspace there's no moment to ask.
  v_hold := p_tool is not null and v_d.state <> 'confirmed';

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

create function public.clash_judged(
  p_check_id uuid,
  p_decision_id uuid,
  p_words text,
  p_outcome text,
  p_against_id uuid default null,
  p_note text default null,
  p_standing integer default 0,
  p_read integer default 0,
  p_listed integer default 0,
  p_ms integer default null
) returns jsonb
language sql volatile security invoker set search_path = ''
as $$
  select private.clash_judged(p_check_id, p_decision_id, p_words, null, p_outcome, p_against_id, p_note,
                              p_standing, p_read, p_listed, p_ms)
$$;
comment on function public.clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer) is 'For the duet function: saves what the clash check found for a decision made in Whyspace. A clash is recorded at once.';
revoke all on function public.clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer) from public, anon;
grant execute on function public.clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer) to authenticated, service_role;

create function public.connector_clash_judged(
  p_check_id uuid,
  p_decision_id uuid,
  p_words text,
  p_outcome text,
  p_against_id uuid default null,
  p_note text default null,
  p_standing integer default 0,
  p_read integer default 0,
  p_listed integer default 0,
  p_ms integer default null
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
begin
  select * into v_client, v_tool, v_me from private.connector_enter();
  if not private.connector_owns_decision(p_decision_id, v_client, v_me) then
    raise exception 'An AI tool can only check a decision it logged for you.' using errcode = '42501';
  end if;
  return private.clash_judged(p_check_id, p_decision_id, p_words, v_tool, p_outcome, p_against_id, p_note,
                              p_standing, p_read, p_listed, p_ms);
end;
$$;
comment on function public.connector_clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer) is 'For the duet function, when the connector asks: saves what the clash check found for a decision this AI tool just logged. A clash is held until the tool''s person answers.';
revoke all on function public.connector_clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer) from public, anon;
grant execute on function public.connector_clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer) to authenticated, service_role;

-- What decisions mean, saved as the check goes.
create function private.save_meanings(p_rows jsonb) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_saved integer;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 50 then
    raise exception 'Send up to 50 meanings at a time.' using errcode = '22023';
  end if;
  insert into public.decision_meanings (decision_id, project_id, words, meaning)
  select d.id, d.project_id, r.words, r.meaning::extensions.vector
  from jsonb_to_recordset(p_rows) as r (id uuid, words text, meaning text)
  join public.decisions d on d.id = r.id
  where private.is_project_member(d.project_id)
    and private.decision_words(d.title, d.why) = r.words
  on conflict (decision_id) do update
  set words = excluded.words, meaning = excluded.meaning, made_at = now();
  get diagnostics v_saved = row_count;
  return v_saved;
end;
$$;

create function public.clash_meanings(p_rows jsonb) returns integer
language sql volatile security invoker set search_path = ''
as $$
  select private.save_meanings(p_rows)
$$;
comment on function public.clash_meanings(jsonb) is 'For the duet function: saves what decisions in your projects mean, as [{ id, words, meaning }]. One whose words changed since is left out.';
revoke all on function public.clash_meanings(jsonb) from public, anon;
grant execute on function public.clash_meanings(jsonb) to authenticated, service_role;

create function public.connector_clash_meanings(p_rows jsonb) returns integer
language plpgsql volatile security invoker set search_path = ''
as $$
begin
  perform private.connector_enter();
  return private.save_meanings(p_rows);
end;
$$;
comment on function public.connector_clash_meanings(jsonb) is 'For the duet function, when the connector asks: saves what decisions in the member''s projects mean.';
revoke all on function public.connector_clash_meanings(jsonb) from public, anon;
grant execute on function public.connector_clash_meanings(jsonb) to authenticated, service_role;

-- What a check an AI tool asked for cost. A tool's token doesn't reach log_ai_usage, so
-- the duet function logs through here, as the tool's member.
create function public.connector_log_ai_usage(
  p_workspace_id uuid,
  p_job text,
  p_model text,
  p_prompt_version text,
  p_input_tokens integer,
  p_cache_write_tokens integer,
  p_cache_read_tokens integer,
  p_output_tokens integer,
  p_requests integer,
  p_cost_usd numeric,
  p_outcome text,
  p_run_id uuid
) returns uuid
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
begin
  select * into v_client, v_tool, v_me from private.connector_enter();
  if p_job is distinct from 'clash' then
    raise exception 'An AI tool only asks for the clash check.' using errcode = '42501';
  end if;
  return private.log_ai_usage(
    p_workspace_id, v_me, p_job, p_model, p_prompt_version,
    p_input_tokens, p_cache_write_tokens, p_cache_read_tokens, p_output_tokens,
    p_requests, p_cost_usd, p_outcome, p_run_id
  );
end;
$$;
comment on function public.connector_log_ai_usage(uuid, text, text, text, integer, integer, integer, integer, integer, numeric, text, uuid) is 'For the duet function, when the connector asks: logs what a clash check cost, as the AI tool''s member, in a workspace they''re in.';
revoke all on function public.connector_log_ai_usage(uuid, text, text, text, integer, integer, integer, integer, integer, numeric, text, uuid) from public, anon;
grant execute on function public.connector_log_ai_usage(uuid, text, text, text, integer, integer, integer, integer, integer, numeric, text, uuid) to authenticated, service_role;

-- Answering -----------------------------------------------------------------------------

-- "Not a clash": either of the two people closes it for both. It counts as a wrong
-- alarm. When the person whose decision clashes has left, any member can.
create function public.dismiss_clash(p_clash_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_c public.clashes;
begin
  select x.* into v_c from public.clashes x where x.id = p_clash_id;
  if v_me is null or not found or not private.is_project_member(v_c.project_id)
     or (v_c.held and not private.is_decision_author(v_c.decision_id)) then
    raise exception 'This clash isn''t in your projects.' using errcode = 'P0002';
  end if;
  if not (
    private.is_decision_author(v_c.decision_id)
    or private.is_decision_author(v_c.clashes_with_id)
    or not private.in_project(v_c.project_id, (select d.author_id from public.decisions d where d.id = v_c.decision_id))
  ) then
    raise exception 'Only the two people whose decisions clash can say it isn''t one.' using errcode = '42501';
  end if;
  update public.clashes x
  set state = 'resolved', dismissed_by = v_me, dismissed_at = now(), resolved_by = v_me,
      dismissed_words = private.decision_words(d.title, d.why),
      dismissed_against_words = private.decision_words(o.title, o.why)
  from public.decisions d, public.decisions o
  where x.id = p_clash_id and x.state = 'open' and d.id = x.decision_id and o.id = x.clashes_with_id;
end;
$$;
comment on function public.dismiss_clash(uuid) is '"Not a clash": one of the two people whose decisions clash closes it for both. It counts as a wrong alarm, and Whyspace doesn''t raise the pair again unless one of the decisions changes.';
revoke all on function public.dismiss_clash(uuid) from public, anon;
grant execute on function public.dismiss_clash(uuid) to authenticated, service_role;

-- "Ask them why" and "Talk with them": your DM with the other person, where your Duet
-- brings you both in with the two decisions. Asking records a held clash.
create function public.talk_about_clash(p_clash_id uuid) returns uuid
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_c public.clashes;
  v_mine public.decisions;
  v_theirs public.decisions;
  v_other uuid;
  v_chat uuid;
  v_message uuid;
begin
  select x.* into v_c from public.clashes x where x.id = p_clash_id and x.state = 'open';
  if not found then
    raise exception 'This clash isn''t open any more.' using errcode = 'P0002';
  end if;
  select d.* into v_mine from public.decisions d where d.id = v_c.decision_id;
  select d.* into v_theirs from public.decisions d where d.id = v_c.clashes_with_id;
  if v_me = v_mine.author_id and v_me is distinct from v_theirs.author_id then
    v_other := v_theirs.author_id;
  elsif v_me = v_theirs.author_id and v_me is distinct from v_mine.author_id then
    v_other := v_mine.author_id;
  else
    raise exception 'Only the two people whose decisions clash can talk it over here.' using errcode = '42501';
  end if;
  if v_other is null or not private.in_project(v_c.project_id, v_other) then
    raise exception 'They''ve left this project, so there''s nobody to ask.' using errcode = '22023';
  end if;

  if v_me = v_mine.author_id and v_c.asked_at is null then
    update public.clashes set asked_at = now() where id = v_c.id;
  end if;

  select m.chat_id into v_chat from public.chat_messages m
  where m.clash_id = v_c.id order by m.created_at limit 1;
  if v_chat is null then
    v_chat := private.start_chat(array[v_other], null, null, private.project_workspace(v_c.project_id));
    insert into public.chat_messages (chat_id, body, by_duet, clash_id)
    values (
      v_chat,
      (select split_part(btrim(p.name), ' ', 1) from public.profiles p where p.id = v_mine.author_id)
        || '’s decision clashes with '
        || (select split_part(btrim(p.name), ' ', 1) from public.profiles p where p.id = v_theirs.author_id)
        || '’s, so I brought you both in.',
      true,
      v_c.id
    )
    returning id into v_message;
    insert into public.chat_message_decisions (message_id, decision_id, position)
    values (v_message, v_mine.id, 0), (v_message, v_theirs.id, 1);
  end if;

  insert into public.clash_views (clash_id, done_at) values (v_c.id, now())
  on conflict (clash_id, profile_id) do update
  set done_at = coalesce(public.clash_views.done_at, excluded.done_at);
  return v_chat;
end;
$$;
comment on function public.talk_about_clash(uuid) is 'Opens your DM with the other person a clash is with, where your Duet brings you both in with the two decisions. From the person whose decision clashes it''s "Ask them why", which records a held clash. Returns the chat''s id.';
revoke all on function public.talk_about_clash(uuid) from public, anon;
grant execute on function public.talk_about_clash(uuid) to authenticated, service_role;

-- Keeping yours against a decision you confirmed yourself isn't a clash with anyone:
-- the new one replaces the old. The rest is as it was.
create or replace function public.answer_clash(p_clash_id uuid, p_answer public.clash_answer, p_note text default null)
returns void
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_decision uuid;
  v_with uuid;
begin
  select decision_id, clashes_with_id into v_decision, v_with from public.clashes where id = p_clash_id;
  if not found then
    raise exception 'This clash isn''t in your projects.' using errcode = 'P0002';
  end if;
  if not private.is_decision_author(v_decision) then
    raise exception 'Only the person whose decision clashes can answer it.' using errcode = '42501';
  end if;

  if p_answer = 'kept_mine' and private.is_decision_author(v_with) then
    update public.decisions set replaces_id = v_with where id = v_decision and replaces_id is null;
    update public.clashes
    set answer = p_answer, answer_note = nullif(btrim(coalesce(p_note, '')), ''), state = 'resolved'
    where id = p_clash_id;
    return;
  end if;

  update public.clashes
  set answer = p_answer, answer_note = nullif(btrim(coalesce(p_note, '')), '')
  where id = p_clash_id;

  if p_answer in ('took_theirs', 'settled_together') then
    update public.decisions set withdrawn_at = coalesce(withdrawn_at, now()) where id = v_decision;
  end if;
end;
$$;
comment on function public.answer_clash(uuid, public.clash_answer, text) is 'The person whose decision clashes answers it: take theirs, keep mine (with a reason), or settled together. Taking theirs or settling withdraws their decision. Keeping theirs against a decision they confirmed themselves replaces that one.';

-- What the person told their AI tool, when it passed a clash on.
create function public.connector_answer_clash(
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
      if v_d.state = 'confirmed' then
        raise exception 'It''s confirmed now, so it changes in Whyspace.' using errcode = '42501';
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
comment on function public.connector_answer_clash(uuid, text, text, text, text) is 'For the connector: what the member told their AI tool when it passed a clash on. use_theirs changes the decision to follow the confirmed one (with a new title) or withdraws it, and no clash is recorded. use_mine records the clash, with their reason. ask_why records it and opens their DM with the other person. not_a_clash closes it as a wrong alarm.';
revoke all on function public.connector_answer_clash(uuid, text, text, text, text) from public, anon;
grant execute on function public.connector_answer_clash(uuid, text, text, text, text) to authenticated, service_role;

grant execute on all functions in schema private to authenticated, service_role;
