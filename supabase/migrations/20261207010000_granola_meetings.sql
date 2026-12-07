-- Granola: your Bobbin reads your meetings and asks you to log what was decided (Keller, Dec 7 2026:
-- "Whyspace reads your meetings", then A, one card per meeting).
--
-- Granola can't add a connector like Whyspace, so it works the other way round: you connect Granola in
-- Settings › Connectors, and Whyspace signs in to Granola's MCP server for you (any Granola plan). From
-- then on, while Whyspace is open, your Bobbin looks at the meetings you had since you connected, finds
-- what was decided in each, and puts one card per meeting in Needs you. Nothing is logged until you say:
-- a meeting holds other people's words too. Each decision on the card has Log it, Edit and Not a
-- decision, with the project and thread your Bobbin picked.
--
-- Two Edge Functions share the work, as GitHub's and the duet function do:
-- - granola: signing in to Granola and reading your new meetings from it. It keeps your Granola sign-in
--   (granola_links), which only it reads, through the granola_* functions that only it can call. No
--   meeting's words are kept: only which meetings your Bobbin read (meeting_reads).
-- - duet, job meetings: the one door to Claude. It asks granola for your new meetings, asks Claude what
--   was decided, and saves what it found once per meeting (duet_meetings_start, duet_meetings_saved).
-- log_meeting_ask is Log it. The why is only what the notes say, and nothing asks for one.

-- Your Granola sign-in ---------------------------------------------------------------------------

create table private.granola_links (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  account text check (account is null or char_length(account) <= 320),
  client_id text not null check (char_length(client_id) between 1 and 400),
  access_token text not null check (char_length(access_token) between 1 and 8000),
  refresh_token text check (refresh_token is null or char_length(refresh_token) <= 8000),
  expires_at timestamptz,
  connected_at timestamptz not null default now(),
  -- Your Bobbin reads meetings from here on: a day before you connected.
  reads_from timestamptz not null default now() - interval '1 day',
  -- When your Bobbin last started a look, so two open apps don't look at once.
  looked_at timestamptz,
  -- Granola stopped taking the sign-in (you removed Whyspace there, or it expired): Reconnect.
  broken_at timestamptz
);
comment on table private.granola_links is 'Each person''s Granola sign-in, for the granola Edge Function only. Never readable by the app: my_granola says what Settings shows.';
alter table private.granola_links enable row level security;
revoke all on table private.granola_links from public, anon, authenticated;

-- Whyspace's own registration with Granola's sign-in server, made once (dynamic client registration).
create table private.granola_client (
  id boolean primary key default true check (id),
  client_id text not null check (char_length(client_id) between 1 and 400),
  redirect_uri text not null check (redirect_uri ~ '^https://'),
  registered_at timestamptz not null default now()
);
comment on table private.granola_client is 'Whyspace''s registration with Granola''s sign-in server: one row, made the first time someone connects.';
alter table private.granola_client enable row level security;
revoke all on table private.granola_client from public, anon, authenticated;

-- Which meetings your Bobbin read -------------------------------------------------------------------

create table public.meeting_reads (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  meeting_id text not null check (char_length(meeting_id) between 1 and 200),
  title text not null check (char_length(title) between 1 and 200),
  meeting_at timestamptz,
  workspace_id uuid references public.workspaces (id) on delete set null,
  asks integer not null default 0 check (asks >= 0),
  usage_id uuid references public.ai_usage (id) on delete set null,
  read_at timestamptz not null default now(),
  primary key (profile_id, meeting_id)
);
comment on table public.meeting_reads is 'The Granola meetings your Bobbin read, once each, and how many decisions it found. No meeting''s words are kept. Written by the duet function''s meetings job only.';
create index meeting_reads_workspace_idx on public.meeting_reads (workspace_id);
create index meeting_reads_usage_idx on public.meeting_reads (usage_id);
alter table public.meeting_reads enable row level security;
create policy "See the meetings your Bobbin read" on public.meeting_reads
  for select to authenticated
  using (profile_id = (select private.my_profile_id()));
revoke insert, update, delete, truncate on table public.meeting_reads from anon, authenticated;

-- What your Bobbin asks you ------------------------------------------------------------------------

create table public.meeting_asks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  meeting_id text not null check (char_length(meeting_id) between 1 and 200),
  meeting_title text not null check (char_length(meeting_title) between 1 and 200),
  meeting_at timestamptz,
  people text check (people is null or char_length(people) <= 300),
  position smallint not null default 0,
  project_id uuid references public.projects (id) on delete set null,
  thread_id uuid references public.threads (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  why text check (why is null or char_length(btrim(why)) between 1 and 2000),
  answer text check (answer is null or answer in ('logged', 'dismissed')),
  decision_id uuid references public.decisions (id) on delete set null,
  usage_id uuid references public.ai_usage (id) on delete set null,
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  constraint meeting_asks_decision_when_logged check (decision_id is null or answer = 'logged'),
  constraint meeting_asks_read_fkey foreign key (owner_id, meeting_id)
    references public.meeting_reads (profile_id, meeting_id) on delete cascade
);
comment on table public.meeting_asks is 'A decision your Bobbin found in one of your Granola meetings, waiting for you on that meeting''s card in Needs you, only for you. Written by the duet function''s meetings job only; you answer it.';
comment on column public.meeting_asks.workspace_id is 'The workspace that was showing when your Bobbin read the meeting: its card shows there, and its AI credits paid.';
comment on column public.meeting_asks.people is 'Who was in the meeting, as Granola names them, for the card.';
comment on column public.meeting_asks.project_id is 'The project it would log it in. Empty when it couldn''t tell, so you pick one.';
comment on column public.meeting_asks.why is 'Why, only when the meeting''s notes say it. Never made up, and never asked for.';
comment on column public.meeting_asks.answer is 'logged: you logged it (decision_id). dismissed: not a decision. Empty while it waits.';
create index meeting_asks_owner_idx on public.meeting_asks (owner_id, created_at desc);
create index meeting_asks_workspace_idx on public.meeting_asks (workspace_id);
create index meeting_asks_read_idx on public.meeting_asks (owner_id, meeting_id);
create index meeting_asks_project_idx on public.meeting_asks (project_id);
create index meeting_asks_thread_idx on public.meeting_asks (thread_id);
create index meeting_asks_decision_idx on public.meeting_asks (decision_id);
create index meeting_asks_usage_idx on public.meeting_asks (usage_id);

-- Only your answer changes here: Not a decision, and Undo. Log it goes through log_meeting_ask.
create function private.guard_meeting_ask() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if old.answer = 'logged' then
      raise exception 'It''s logged. Archive the decision instead.' using errcode = '42501';
    elsif new.answer is not distinct from 'logged' then
      raise exception 'Log it from the card, so the decision is saved with it.' using errcode = '42501';
    end if;
  end if;
  if new.answer is distinct from old.answer then
    new.answered_at := case when new.answer is null then null else now() end;
  end if;
  return new;
end;
$$;

create trigger meeting_asks_guard before update on public.meeting_asks
  for each row execute function private.guard_meeting_ask();

alter table public.meeting_asks enable row level security;

create policy "See what your Bobbin asks you about your meetings" on public.meeting_asks
  for select to authenticated
  using (owner_id = (select private.my_profile_id()) and private.is_workspace_member(workspace_id));

create policy "Answer what your Bobbin asks you about your meetings" on public.meeting_asks
  for update to authenticated
  using (owner_id = (select private.my_profile_id()) and private.is_workspace_member(workspace_id))
  with check (owner_id = (select private.my_profile_id()) and private.is_workspace_member(workspace_id));

revoke insert, update, delete, truncate on table public.meeting_asks from anon, authenticated;
grant update (answer) on table public.meeting_asks to authenticated;

-- What Settings shows ------------------------------------------------------------------------------

create function public.my_granola() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'account', l.account,
    'connected_at', l.connected_at,
    'broken', l.broken_at is not null,
    'read', (select count(*) from public.meeting_reads r where r.profile_id = l.profile_id)
  )
  from private.granola_links l
  where l.profile_id = private.my_profile_id()
$$;
comment on function public.my_granola() is 'Your Granola connection for Settings › Connectors: the Granola account, when you connected, whether Granola stopped taking it, and how many meetings your Bobbin read. Nothing when you haven''t connected.';
revoke all on function public.my_granola() from public, anon;
grant execute on function public.my_granola() to authenticated, service_role;

-- Disconnect: Whyspace forgets your Granola sign-in, and the cards still waiting go with it.
create function public.disconnect_granola() returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  delete from private.granola_links where profile_id = v_me;
  delete from public.meeting_asks where owner_id = v_me and answer is null;
end;
$$;
comment on function public.disconnect_granola() is 'Disconnects your Granola: Whyspace forgets the sign-in, and the meeting cards still waiting for you go.';
revoke all on function public.disconnect_granola() from public, anon;
grant execute on function public.disconnect_granola() to authenticated, service_role;

-- For the granola Edge Function only ----------------------------------------------------------------

create function public.granola_client() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('client_id', c.client_id, 'redirect_uri', c.redirect_uri)
  from private.granola_client c
$$;
comment on function public.granola_client() is 'Whyspace''s registration with Granola''s sign-in server, or nothing before the first one. For the granola Edge Function.';

create function public.granola_client_saved(p_client_id text, p_redirect_uri text) returns void
language sql volatile security definer set search_path = ''
as $$
  insert into private.granola_client (client_id, redirect_uri) values (p_client_id, p_redirect_uri)
  on conflict (id) do update set client_id = excluded.client_id, redirect_uri = excluded.redirect_uri,
    registered_at = now()
$$;
comment on function public.granola_client_saved(text, text) is 'Saves Whyspace''s registration with Granola''s sign-in server. For the granola Edge Function.';

-- Saves someone's Granola sign-in after they signed in there. Connecting again keeps where reading
-- started, unless it was broken.
create function public.granola_connect(
  p_profile uuid,
  p_account text,
  p_client_id text,
  p_access_token text,
  p_refresh_token text,
  p_expires_at timestamptz
) returns void
language sql volatile security definer set search_path = ''
as $$
  insert into private.granola_links (profile_id, account, client_id, access_token, refresh_token, expires_at)
  values (p_profile, nullif(left(btrim(coalesce(p_account, '')), 320), ''), p_client_id, p_access_token,
          p_refresh_token, p_expires_at)
  on conflict (profile_id) do update set
    account = coalesce(excluded.account, private.granola_links.account),
    client_id = excluded.client_id,
    access_token = excluded.access_token,
    refresh_token = excluded.refresh_token,
    expires_at = excluded.expires_at,
    connected_at = now(),
    broken_at = null
$$;
comment on function public.granola_connect(uuid, text, text, text, text, timestamptz) is 'Saves someone''s Granola sign-in after they signed in there. For the granola Edge Function.';

create function public.granola_tokens(p_profile uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'client_id', l.client_id,
    'access_token', l.access_token,
    'refresh_token', l.refresh_token,
    'expires_at', l.expires_at,
    'reads_from', l.reads_from,
    'broken', l.broken_at is not null,
    -- The meetings read in the last three weeks, so they're never read twice.
    'read', coalesce((
      select jsonb_agg(r.meeting_id)
      from public.meeting_reads r
      where r.profile_id = l.profile_id and r.read_at > now() - interval '21 days'
    ), '[]'::jsonb)
  )
  from private.granola_links l
  where l.profile_id = p_profile
$$;
comment on function public.granola_tokens(uuid) is 'Someone''s Granola sign-in, where reading starts and the meetings already read. For the granola Edge Function.';

create function public.granola_tokens_saved(
  p_profile uuid,
  p_access_token text,
  p_refresh_token text,
  p_expires_at timestamptz
) returns void
language sql volatile security definer set search_path = ''
as $$
  update private.granola_links
  set access_token = p_access_token,
      refresh_token = coalesce(p_refresh_token, refresh_token),
      expires_at = p_expires_at
  where profile_id = p_profile
$$;
comment on function public.granola_tokens_saved(uuid, text, text, timestamptz) is 'Saves a renewed Granola sign-in. For the granola Edge Function.';

create function public.granola_broken(p_profile uuid) returns void
language sql volatile security definer set search_path = ''
as $$
  update private.granola_links set broken_at = coalesce(broken_at, now()) where profile_id = p_profile
$$;
comment on function public.granola_broken(uuid) is 'Granola stopped taking someone''s sign-in, so Settings asks them to reconnect. For the granola Edge Function.';

revoke all on function public.granola_client() from public, anon, authenticated;
revoke all on function public.granola_client_saved(text, text) from public, anon, authenticated;
revoke all on function public.granola_connect(uuid, text, text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.granola_tokens(uuid) from public, anon, authenticated;
revoke all on function public.granola_tokens_saved(uuid, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.granola_broken(uuid) from public, anon, authenticated;
grant execute on function public.granola_client() to service_role;
grant execute on function public.granola_client_saved(text, text) to service_role;
grant execute on function public.granola_connect(uuid, text, text, text, text, timestamptz) to service_role;
grant execute on function public.granola_tokens(uuid) to service_role;
grant execute on function public.granola_tokens_saved(uuid, text, text, timestamptz) to service_role;
grant execute on function public.granola_broken(uuid) to service_role;

-- What the meetings job reads ----------------------------------------------------------------------

-- A project the caller may log a meeting's decision in: live, in that workspace, and theirs.
create function private.may_log_meeting_in(p_project_id uuid, p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project_id and p.archived_at is null and p.workspace_id = p_workspace_id
      and private.in_project(p.id, private.my_profile_id())
  )
$$;

-- Starts a look at your new meetings, for the workspace that's showing: whether your Bobbin looks now,
-- and the live projects you're in there with their threads. At most one look every ten minutes, so
-- every open app can ask.
create function private.duet_meetings_start(p_workspace_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_link private.granola_links;
begin
  if v_me is null or not private.is_workspace_member(p_workspace_id) then
    raise exception 'Only people in a workspace use its AI.' using errcode = '42501';
  end if;
  select * into v_link from private.granola_links where profile_id = v_me for update;
  if not found then
    return jsonb_build_object('act', false, 'why', 'not-connected');
  end if;
  if v_link.broken_at is not null then
    return jsonb_build_object('act', false, 'why', 'broken');
  end if;
  if not private.ai_on(p_workspace_id) then
    return jsonb_build_object('act', false, 'why', 'ai-off');
  end if;
  if v_link.looked_at > now() - interval '10 minutes' then
    return jsonb_build_object('act', false, 'why', 'soon');
  end if;
  update private.granola_links set looked_at = now() where profile_id = v_me;

  return jsonb_build_object(
    'act', true,
    'person', (select jsonb_build_object('id', p.id, 'name', p.name) from public.profiles p where p.id = v_me),
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id,
               'name', p.name,
               'brief', left(coalesce(p.brief, ''), 200),
               'threads', coalesce((
                 select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by t.position, t.name)
                 from (
                   select th.id, th.name, th.position
                   from public.threads th
                   where th.project_id = p.id and th.archived_at is null
                   order by th.position, th.name
                   limit 40
                 ) t
               ), '[]'::jsonb)
             ) order by p.name)
      from public.projects p
      where p.workspace_id = p_workspace_id and p.archived_at is null
        and private.in_project(p.id, v_me)
    ), '[]'::jsonb)
  );
end;
$$;
comment on function private.duet_meetings_start(uuid) is 'Starts a look at the caller''s new Granola meetings for a workspace: whether their Bobbin looks now (not-connected, broken, ai-off, soon), and the live projects they''re in there with their threads.';

create function public.duet_meetings_start(p_workspace_id uuid) returns jsonb
language sql volatile security invoker set search_path = ''
as $$
  select private.duet_meetings_start(p_workspace_id)
$$;
comment on function public.duet_meetings_start(uuid) is 'For the duet function''s meetings job: starts a look at your new Granola meetings, or says why not.';
revoke all on function public.duet_meetings_start(uuid) from public, anon;
grant execute on function public.duet_meetings_start(uuid) to authenticated, service_role;

-- What the meetings job saves ----------------------------------------------------------------------

-- Saves what your Bobbin found in one meeting, once: that it read it, and a card's worth of asks.
-- p_asks: [{ title, why, project_id, thread_id }], at most eight. A project you can't log in there, or
-- a thread not in it, is left empty for you to pick.
create function private.duet_meetings_saved(
  p_workspace_id uuid,
  p_meeting_id text,
  p_title text,
  p_meeting_at timestamptz,
  p_people text,
  p_asks jsonb,
  p_usage_id uuid
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_title text := left(nullif(btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g')), ''), 200);
  v_people text := left(nullif(btrim(coalesce(p_people, '')), ''), 300);
  v_usage uuid;
  v_ask jsonb;
  v_n integer := 0;
  v_ask_title text;
  v_ask_why text;
  v_project uuid;
  v_thread uuid;
begin
  if v_me is null or not private.is_workspace_member(p_workspace_id) then
    raise exception 'Only people in a workspace use its AI.' using errcode = '42501';
  end if;
  if not exists (select 1 from private.granola_links l where l.profile_id = v_me) then
    return jsonb_build_object('saved', false, 'why', 'not-connected');
  end if;
  if coalesce(btrim(p_meeting_id), '') = '' or char_length(p_meeting_id) > 200 then
    raise exception 'Say which meeting.' using errcode = '22023';
  end if;
  if p_asks is not null and jsonb_typeof(p_asks) <> 'array' then
    raise exception 'Send the decisions as a list.' using errcode = '22023';
  end if;
  select u.id into v_usage
  from public.ai_usage u
  where u.id = p_usage_id and u.profile_id = v_me and u.workspace_id = p_workspace_id
    and u.job = 'meetings' and u.created_at > now() - interval '15 minutes';

  insert into public.meeting_reads (profile_id, meeting_id, title, meeting_at, workspace_id, usage_id)
  values (v_me, p_meeting_id, coalesce(v_title, 'A meeting'), p_meeting_at, p_workspace_id, v_usage)
  on conflict (profile_id, meeting_id) do nothing;
  if not found then
    return jsonb_build_object('saved', false, 'why', 'done');
  end if;

  for v_ask in select value from jsonb_array_elements(coalesce(p_asks, '[]'::jsonb)) loop
    exit when v_n >= 8;
    v_ask_title := left(nullif(btrim(regexp_replace(coalesce(v_ask->>'title', ''), '\s+', ' ', 'g')), ''), 200);
    continue when v_ask_title is null;
    v_ask_why := left(nullif(btrim(coalesce(v_ask->>'why', '')), ''), 2000);
    v_project := null;
    v_thread := null;
    begin
      v_project := nullif(v_ask->>'project_id', '')::uuid;
      v_thread := nullif(v_ask->>'thread_id', '')::uuid;
    exception when invalid_text_representation then
      v_project := null;
      v_thread := null;
    end;
    if v_project is not null and not private.may_log_meeting_in(v_project, p_workspace_id) then
      v_project := null;
    end if;
    v_thread := case when v_project is null then null else private.live_thread_of(v_thread, v_project) end;
    insert into public.meeting_asks (owner_id, workspace_id, meeting_id, meeting_title, meeting_at, people,
        position, project_id, thread_id, title, why, usage_id)
    values (v_me, p_workspace_id, p_meeting_id, coalesce(v_title, 'A meeting'), p_meeting_at, v_people,
            v_n, v_project, v_thread, v_ask_title, v_ask_why, v_usage);
    v_n := v_n + 1;
  end loop;
  update public.meeting_reads set asks = v_n where profile_id = v_me and meeting_id = p_meeting_id;
  return jsonb_build_object('saved', true, 'asks', v_n);
end;
$$;
comment on function private.duet_meetings_saved(uuid, text, text, timestamptz, text, jsonb, uuid) is 'Saves what the caller''s Bobbin found in one of their Granola meetings, once: that it read it, and the decisions it asks them about on that meeting''s card.';

create function public.duet_meetings_saved(
  p_workspace_id uuid,
  p_meeting_id text,
  p_title text,
  p_meeting_at timestamptz default null,
  p_people text default null,
  p_asks jsonb default '[]'::jsonb,
  p_usage_id uuid default null
) returns jsonb
language sql volatile security invoker set search_path = ''
as $$
  select private.duet_meetings_saved(p_workspace_id, p_meeting_id, p_title, p_meeting_at, p_people, p_asks, p_usage_id)
$$;
comment on function public.duet_meetings_saved(uuid, text, text, timestamptz, text, jsonb, uuid) is 'For the duet function''s meetings job: saves what your Bobbin found in one of your Granola meetings, once.';
revoke all on function public.duet_meetings_saved(uuid, text, text, timestamptz, text, jsonb, uuid) from public, anon;
grant execute on function public.duet_meetings_saved(uuid, text, text, timestamptz, text, jsonb, uuid) to authenticated, service_role;

-- Log it ---------------------------------------------------------------------------------------------

-- Your answer to one decision on a meeting's card: logged in your name, with the words, project and
-- thread you chose, and the meeting as where it came from.
create function private.log_meeting_ask(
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
  v_ask public.meeting_asks;
  v_title text := nullif(btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g')), '');
  v_why text := nullif(btrim(coalesce(p_why, '')), '');
  v_decision uuid;
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select * into v_ask from public.meeting_asks where id = p_ask_id for update;
  if not found or v_ask.owner_id <> v_me then
    raise exception 'That isn''t yours to log.' using errcode = 'P0002';
  end if;
  if v_ask.answer is not null then
    raise exception 'You already answered this.' using errcode = '55000';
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
  if p_project_id is null or not private.may_log_meeting_in(p_project_id, v_ask.workspace_id) then
    raise exception 'Pick a project you''re in.' using errcode = '22023';
  end if;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id)
  values (p_project_id, private.live_thread_of(p_thread_id, p_project_id), v_title, v_why,
          'confirmed'::public.decision_state, v_me)
  returning id into v_decision;
  insert into public.decision_sources (decision_id, kind, label, tool)
  values (v_decision, 'meeting', left(v_ask.meeting_title, 120), 'Granola');

  update public.meeting_asks set answer = 'logged', decision_id = v_decision where id = v_ask.id;
  return v_decision;
end;
$$;
comment on function private.log_meeting_ask(uuid, text, text, uuid, uuid) is 'Logs a decision your Bobbin found in one of your Granola meetings, with the words, project and thread you chose, and marks it logged. Answers the decision''s id.';

create function public.log_meeting_ask(
  p_ask_id uuid,
  p_title text,
  p_why text,
  p_project_id uuid,
  p_thread_id uuid default null
) returns uuid
language sql volatile security invoker set search_path = ''
as $$
  select private.log_meeting_ask(p_ask_id, p_title, p_why, p_project_id, p_thread_id)
$$;
comment on function public.log_meeting_ask(uuid, text, text, uuid, uuid) is 'Log it: logs a decision from one of your Granola meetings, with the words, project and thread you chose. Answers the decision''s id.';
revoke all on function public.log_meeting_ask(uuid, text, text, uuid, uuid) from public, anon;
grant execute on function public.log_meeting_ask(uuid, text, text, uuid, uuid) to authenticated, service_role;

revoke all on function private.guard_meeting_ask() from public, anon, authenticated;
grant execute on function private.may_log_meeting_in(uuid, uuid) to authenticated, service_role;
grant execute on function private.duet_meetings_start(uuid) to authenticated, service_role;
grant execute on function private.duet_meetings_saved(uuid, text, text, timestamptz, text, jsonb, uuid) to authenticated, service_role;
grant execute on function private.log_meeting_ask(uuid, text, text, uuid, uuid) to authenticated, service_role;
