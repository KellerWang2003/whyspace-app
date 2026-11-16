-- Connect Claude and ChatGPT: what the connector at mcp.whyspace.app needs.
--
-- A member adds Whyspace in their AI tool and allows it on Whyspace's sign-in
-- page. Supabase's sign-in server then gives the tool a token for that member,
-- and the token names the tool in its client_id. Supabase treats that token like
-- the member's own session, so this migration closes the database to it and
-- opens only what the connector offers: list projects, find decisions, get one
-- decision and log a decision. An AI tool can't confirm, delete, read chats or
-- change anything else, even with a valid token.
--
-- How it is closed:
-- * private.my_profile_id() answers nobody for an AI tool's token, so every
--   access rule built on it turns the tool away. Keep building rules on it.
-- * public.check_request() runs before every API request (the next migration
--   switches it on). An AI tool's token can call the functions named
--   connector_... and nothing else.
-- * Inside those functions the tool acts as its member, under the member's own
--   access rules, for that one request. The functions never check who may see
--   what themselves.
-- * Storage follows the same rules. Realtime has no tables yet. An Edge Function
--   that acts for the signed-in caller has to turn away a token with client_id.

-- Who is asking ---------------------------------------------------------------------

create function private.tool_client() returns uuid
language sql stable set search_path = ''
as $$
  select private.try_uuid((select auth.jwt()) ->> 'client_id')
$$;
comment on function private.tool_client() is 'The connected AI tool this request comes from: its client in Supabase''s sign-in server. Empty for a person signed in to Whyspace.';

create function private.acting_as_member() returns boolean
language sql stable set search_path = ''
as $$
  select ((select auth.jwt()) ->> 'client_id') is null
      or coalesce(current_setting('whyspace.connector', true), '') = 'on'
$$;
comment on function private.acting_as_member() is 'True for a person signed in to Whyspace. For an AI tool''s token, true only inside one of the connector''s functions.';

-- Every access rule asks this who you are. An AI tool is nobody outside the connector.
create or replace function private.my_profile_id() returns uuid
language sql stable security definer set search_path = ''
as $$
  select id from public.profiles
  where user_id = (select auth.uid()) and (select private.acting_as_member())
$$;

-- The rules on profiles read the sign-in directly, so they get the same check.
create policy "AI tools come through the connector" on public.profiles
  as restrictive for all to authenticated
  using ((select private.acting_as_member()))
  with check ((select private.acting_as_member()));

-- The tool's name ------------------------------------------------------------------
-- Anyone can register a client and call it "Claude". What can't be faked is where
-- the sign-in sends people back to, so the name comes from that address.

create function private.tool_name(p_client_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select case
           when hosts.total > 0 and hosts.claude = hosts.total then 'Claude'
           when hosts.total > 0 and hosts.chatgpt = hosts.total then 'ChatGPT'
           -- Their two names stay theirs: a tool from anywhere else can't take them.
           when lower(btrim(coalesce(c.client_name, ''))) in ('', 'claude', 'chatgpt') then 'AI tool'
           else left(btrim(c.client_name), 40)
         end
  from auth.oauth_clients c
  cross join lateral (
    select count(*) as total,
           count(*) filter (where host in ('claude.ai', 'claude.com')) as claude,
           count(*) filter (where host in ('chatgpt.com', 'chat.openai.com')) as chatgpt
    from (
      select case when site like '%@%' then null else regexp_replace(lower(site), ':[0-9]+$', '') end as host
      from (
        select substring(uri from '^https://([^/?#]+)') as site
        from regexp_split_to_table(translate(coalesce(c.redirect_uris, ''), '[]"', ''), '[[:space:],]+') as uri
        where uri <> ''
      ) sites
    ) names
  ) hosts
  where c.id = p_client_id
$$;
comment on function private.tool_name(uuid) is 'Claude or ChatGPT when every address the tool returns people to is theirs. Otherwise the name the tool registered with, like Claude Code or Cursor, and never one of those two.';

-- The connector's way in -----------------------------------------------------------

create function private.connector_enter(out o_client uuid, out o_tool text, out o_profile uuid)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  o_client := private.tool_client();
  if v_user is null or o_client is null then
    raise exception 'Only a connected AI tool can use this.' using errcode = '42501';
  end if;
  if not exists (
    select 1
    from auth.oauth_consents s
    join auth.oauth_clients c on c.id = s.client_id
    where s.user_id = v_user and s.client_id = o_client and s.revoked_at is null and c.deleted_at is null
  ) then
    raise exception 'This tool isn''t connected to Whyspace any more.' using errcode = '28000';
  end if;
  o_tool := private.tool_name(o_client);
  select p.id into o_profile from public.profiles p where p.user_id = v_user;
  perform set_config('whyspace.connector', 'on', true);
end;
$$;
comment on function private.connector_enter() is 'Every connector function starts here. It checks the member still allows this tool (so Disconnect works at once), names the tool, and lets the rest of this one request act as the member.';

-- Runs before every API request, once the next migration switches it on.
create function public.check_request() returns void
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if ((select auth.jwt()) ->> 'client_id') is not null
     and coalesce(current_setting('request.path', true), '') !~ '(^|/)rpc/connector_[a-z_]+$' then
    raise exception 'AI tools reach Whyspace through its connector only.' using errcode = '42501';
  end if;
end;
$$;
comment on function public.check_request() is 'Runs before every API request. A token from a connected AI tool can call the connector''s functions (connector_...) and nothing else. Don''t drop or rename it: the API calls it by name, and every request fails without it.';
revoke all on function public.check_request() from public;
grant execute on function public.check_request() to anon, authenticated, service_role;

-- When a tool first uses its connection ---------------------------------------------

create table public.tool_connections (
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id uuid not null,
  connected_at timestamptz not null,
  tool text not null check (char_length(btrim(tool)) between 1 and 40),
  first_used_at timestamptz not null default now(),
  emailed_at timestamptz,
  primary key (user_id, client_id, connected_at)
);
comment on table public.tool_connections is 'Each time a member connected an AI tool and the tool first used it. Kept so the "can now use your Whyspace" email goes out once per connection. Only the connector''s functions read and write it.';
comment on column public.tool_connections.connected_at is 'When the member allowed the tool. Connecting again later is a new row.';
comment on column public.tool_connections.emailed_at is 'When the email was claimed for sending.';
alter table public.tool_connections enable row level security;
revoke all on table public.tool_connections from anon, authenticated;

create function private.connector_hello(p_claim_email boolean) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_client uuid;
  v_tool text;
  v_profile uuid;
  v_connected timestamptz;
  v_owed boolean;
  v_claimed boolean := false;
  v_name text;
  v_email text;
begin
  select * into v_client, v_tool, v_profile from private.connector_enter();

  select coalesce(max(s.granted_at), 'epoch'::timestamptz) into v_connected
  from auth.oauth_consents s
  where s.user_id = v_user and s.client_id = v_client and s.revoked_at is null;

  insert into public.tool_connections (user_id, client_id, connected_at, tool)
  values (v_user, v_client, v_connected, v_tool)
  on conflict (user_id, client_id, connected_at) do nothing;

  if p_claim_email then
    update public.tool_connections set emailed_at = now()
    where user_id = v_user and client_id = v_client and connected_at = v_connected and emailed_at is null;
    v_claimed := found;
  end if;

  select emailed_at is null into v_owed
  from public.tool_connections
  where user_id = v_user and client_id = v_client and connected_at = v_connected;

  select u.email,
         coalesce(
           (select nullif(btrim(p.name), '') from public.profiles p where p.id = v_profile),
           nullif(btrim(u.raw_user_meta_data ->> 'name'), '')
         )
  into v_email, v_name
  from auth.users u where u.id = v_user;

  return jsonb_strip_nulls(jsonb_build_object(
    'tool', v_tool,
    'name', v_name,
    'email_owed', v_owed,
    'claimed', v_claimed,
    'email', case when v_claimed then v_email end
  ));
end;
$$;

create function public.connector_hello() returns jsonb
language sql volatile security invoker set search_path = ''
as $$
  select private.connector_hello(false)
$$;
comment on function public.connector_hello() is 'For the connector: which tool this is, whose it is, and whether the "can now use your Whyspace" email still has to go out.';
revoke all on function public.connector_hello() from public, anon;
grant execute on function public.connector_hello() to authenticated, service_role;

create function public.connector_claim_email() returns jsonb
language sql volatile security invoker set search_path = ''
as $$
  select private.connector_hello(true)
$$;
comment on function public.connector_claim_email() is 'For the connector''s email: claims the "can now use your Whyspace" email for this connection. Only the first call gets the address, so it goes out once.';
revoke all on function public.connector_claim_email() from public, anon;
grant execute on function public.connector_claim_email() to authenticated, service_role;

-- A decision, the way an AI tool reads it ---------------------------------------------

-- The same mark the app shows: a clash first, then confirmed, open, from precedent, guess.
create function private.decision_mark(p_decision public.decisions) returns text
language sql stable set search_path = ''
as $$
  select case
    when exists (select 1 from public.clashes c where c.decision_id = p_decision.id and c.state = 'open') then 'Clash'
    when p_decision.state = 'confirmed' then 'Confirmed'
    when p_decision.state = 'open' then 'Open'
    when exists (
      select 1
      from public.decision_links l
      join public.decisions f on f.id = l.follows_id
      where l.decision_id = p_decision.id and f.state = 'confirmed' and f.withdrawn_at is null
        and not exists (select 1 from public.clashes c where c.decision_id = f.id and c.state = 'open')
    ) then 'From precedent'
    else 'Guess'
  end
$$;
comment on function private.decision_mark(public.decisions) is 'A decision''s mark in words: Confirmed, From precedent, Guess, Open or Clash.';

create function private.decision_for_tools(p_decision public.decisions) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p_decision.id,
    'title', p_decision.title,
    'why', nullif(btrim(p_decision.why), ''),
    'mark', private.decision_mark(p_decision),
    'decided_by', (
      select string_agg(pr.name, ' and ' order by who.ord)
      from (
        select p_decision.author_id as profile_id, 0 as ord
        union all
        select dd.profile_id, 1
        from public.decision_deciders dd
        where dd.decision_id = p_decision.id and dd.profile_id <> p_decision.author_id
      ) who
      join public.profiles pr on pr.id = who.profile_id
    ),
    'confirmed_by', (select pr.name from public.profiles pr where pr.id = p_decision.confirmed_by),
    'decided_at', p_decision.decided_at,
    'logged_by_tool', p_decision.logged_by_tool,
    'project_id', p_decision.project_id,
    'project', (select pj.name from public.projects pj where pj.id = p_decision.project_id),
    'thread_id', p_decision.thread_id,
    'thread', (select t.name from public.threads t where t.id = p_decision.thread_id),
    'replaced_by', (
      select jsonb_build_object('id', n.id, 'title', n.title)
      from public.decisions n
      where n.replaces_id = p_decision.id and n.withdrawn_at is null
      order by n.decided_at desc
      limit 1
    )
  ))
$$;
comment on function private.decision_for_tools(public.decisions) is 'A decision as the connector sends it: title, why, mark, who decided and confirmed it, where it lives, and what replaced it.';

-- Finding decisions by their words ------------------------------------------------------
-- An AI tool asks in whole sentences, so a decision matches when it shares any
-- word, and the rarer the shared words the better the match.

create function private.search_terms(p_text text) returns setof tsquery
language sql stable set search_path = ''
as $$
  select term
  from (
    select distinct on (term::text) term, ord
    from (
      select to_tsquery('english', word) as term, ord
      from regexp_split_to_table(lower(coalesce(p_text, '')), '[^[:alnum:]]+') with ordinality as words (word, ord)
      where word <> '' and to_tsvector('english', word) <> ''::tsvector
    ) stems
    order by term::text, ord
  ) unique_terms
  order by ord
  limit 24
$$;
comment on function private.search_terms(text) is 'The words of a sentence as search terms, without filler words like "the", each once.';

create function private.rank_decisions(p_text text, p_project_id uuid, p_thread_id uuid default null)
returns table (decision_id uuid, score double precision)
language sql stable set search_path = ''
as $$
  with terms as (
    select term from private.search_terms(p_text) as term
  ),
  pool as (
    select d.id, d.search
    from public.decisions d
    where d.withdrawn_at is null
      and (p_project_id is null or d.project_id = p_project_id)
      and (p_thread_id is null or d.thread_id = p_thread_id)
  ),
  hits as (
    select d.id, t.term::text as term, ts_rank('{0,0,0,1}'::real[], d.search, t.term) > 0 as in_title
    from pool d
    join terms t on d.search @@ t.term
  ),
  spread as (
    select term, count(*)::double precision as decisions from hits group by term
  )
  select h.id,
         sum(ln(1 + (select count(*) from pool)::double precision / s.decisions) * case when h.in_title then 2 else 1 end)
  from hits h
  join spread s using (term)
  group by h.id
$$;
comment on function private.rank_decisions(text, uuid, uuid) is 'The decisions you can see that share words with a sentence, each with a score. A word few decisions use counts for more, and a word in the title counts double.';

-- What the connector offers -------------------------------------------------------------

create function public.connector_projects() returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_me uuid;
  v_projects jsonb;
begin
  select o_profile into v_me from private.connector_enter();

  select coalesce(jsonb_agg(listed.project order by listed.name), '[]'::jsonb) into v_projects
  from (
    select p.name,
           jsonb_strip_nulls(jsonb_build_object(
             'id', p.id,
             'name', p.name,
             'workspace', w.name,
             'brief', nullif(btrim(p.brief), ''),
             'threads', coalesce((
               select jsonb_agg(
                 jsonb_strip_nulls(jsonb_build_object('id', t.id, 'name', t.name, 'about', nullif(btrim(t.intent), '')))
                 order by t.position, t.name)
               from public.threads t
               where t.project_id = p.id and t.archived_at is null
             ), '[]'::jsonb)
           )) as project
    from public.projects p
    left join public.workspaces w on w.id = p.workspace_id
    where p.archived_at is null
  ) listed;

  return jsonb_strip_nulls(jsonb_build_object(
    'member', (select pr.name from public.profiles pr where pr.id = v_me),
    'projects', v_projects
  ));
end;
$$;
comment on function public.connector_projects() is 'For the connector: the member''s projects and each one''s threads, so the AI tool picks the right place. Archived ones are left out.';
revoke all on function public.connector_projects() from public, anon;
grant execute on function public.connector_projects() to authenticated, service_role;

create function public.connector_find_decisions(
  p_query text default null,
  p_project_id uuid default null,
  p_thread_id uuid default null,
  p_limit integer default 8
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 8), 1), 25);
  v_found jsonb;
begin
  perform private.connector_enter();

  if p_project_id is not null and not exists (select 1 from public.projects p where p.id = p_project_id) then
    raise exception 'That project isn''t one of yours.' using errcode = '42501';
  end if;

  if not exists (select 1 from private.search_terms(p_query)) then
    -- No words to go on: the latest decisions there.
    select coalesce(jsonb_agg(private.decision_for_tools(d) order by d.decided_at desc), '[]'::jsonb) into v_found
    from (
      select d.*
      from public.decisions d
      where d.withdrawn_at is null
        and (p_project_id is null or d.project_id = p_project_id)
        and (p_thread_id is null or d.thread_id = p_thread_id)
      order by d.decided_at desc
      limit v_limit
    ) d;
  else
    with ranked as (
      select r.decision_id,
             -- A decision something newer replaced still shows, lower down.
             r.score * case when exists (
               select 1 from public.decisions n where n.replaces_id = r.decision_id and n.withdrawn_at is null
             ) then 0.5 else 1 end as score
      from private.rank_decisions(p_query, p_project_id, p_thread_id) r
    ),
    best as (
      select * from ranked
      where score >= 0.25 * (select max(score) from ranked)
      order by score desc
      limit v_limit
    )
    select coalesce(jsonb_agg(private.decision_for_tools(d)
             order by (d.state = 'confirmed') desc, b.score desc, d.decided_at desc), '[]'::jsonb) into v_found
    from best b
    join public.decisions d on d.id = b.decision_id;
  end if;

  return jsonb_build_object('decisions', v_found);
end;
$$;
comment on function public.connector_find_decisions(text, uuid, uuid, integer) is 'For the connector: the member''s decisions that share words with a question, in one project and thread or across all of them. Confirmed ones come first. With no words, the latest ones. Withdrawn decisions are left out.';
revoke all on function public.connector_find_decisions(text, uuid, uuid, integer) from public, anon;
grant execute on function public.connector_find_decisions(text, uuid, uuid, integer) to authenticated, service_role;

create function public.connector_decision(p_decision_id uuid) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_decision public.decisions;
begin
  perform private.connector_enter();

  select d.* into v_decision from public.decisions d where d.id = p_decision_id and d.withdrawn_at is null;
  if not found then
    raise exception 'That decision isn''t in your projects, or it was withdrawn.' using errcode = '42501';
  end if;

  return private.decision_for_tools(v_decision) || jsonb_strip_nulls(jsonb_build_object(
    'decide_by', v_decision.decide_by,
    'sources', (
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'kind', s.kind, 'label', s.label, 'tool', s.tool, 'quote', s.quote, 'url', s.url)) order by s.kind, s.label)
      from public.decision_sources s
      where s.decision_id = v_decision.id
    ),
    'options_weighed', (
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('title', o.title, 'why_not', o.why_not)) order by o.position)
      from public.decision_options o
      where o.decision_id = v_decision.id
    ),
    'replaces', (
      select jsonb_strip_nulls(jsonb_build_object('id', o.id, 'title', o.title, 'why', o.why))
      from public.decisions o
      where o.id = v_decision.replaces_id
    ),
    'builds_on', (
      select jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title, 'mark', private.decision_mark(f)) order by f.decided_at)
      from public.decision_links l
      join public.decisions f on f.id = l.follows_id
      where l.decision_id = v_decision.id and f.withdrawn_at is null
    ),
    'clashes_with', (
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'decision', private.decision_for_tools(o),
        'note', c.note,
        'answer', c.answer,
        'answer_note', c.answer_note)) order by c.created_at)
      from public.clashes c
      join public.decisions o on o.id = c.clashes_with_id
      where c.decision_id = v_decision.id and c.state = 'open'
    )
  ));
end;
$$;
comment on function public.connector_decision(uuid) is 'For the connector: one decision with its sources, the options the team weighed, what it replaced, what it builds on and any open clash.';
revoke all on function public.connector_decision(uuid) from public, anon;
grant execute on function public.connector_decision(uuid) to authenticated, service_role;

-- Logging. The decision is saved as a guess by the member ("Decided by"), from
-- their own AI chat. Only the member confirms it, in Whyspace. The answer always
-- carries the confirmed decisions that share its words, so the AI tool can stop
-- and ask about a clash: that part never depends on the tool remembering to look.
create function public.connector_log_decision(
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

  -- Changing one this tool logged earlier, while it's still unconfirmed.
  if p_decision_id is not null then
    select d.* into v_old
    from public.decisions d
    where d.id = p_decision_id and d.author_id = v_me and d.logged_by_tool is not null
      and d.state <> 'confirmed' and d.withdrawn_at is null
      and exists (select 1 from public.tool_chats c where c.id = d.tool_chat_id and c.oauth_client_id = v_client);
    if not found then
      raise exception 'You can only change a decision this tool logged for you that isn''t confirmed yet.' using errcode = '42501';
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
    -- New decisions bring the chat's summary card back.
    update public.tool_chats
    set last_logged_at = now(), reviewed_at = null, title = coalesce(v_chat_title, title)
    where id = v_chat;
  end if;

  -- The same decision logged twice in one chat is one decision.
  if v_old.id is null then
    select d.* into v_old
    from public.decisions d
    where d.tool_chat_id = v_chat and d.author_id = v_me and d.state <> 'confirmed'
      and d.withdrawn_at is null and lower(d.title) = lower(v_title)
    order by d.created_at desc
    limit 1;
  end if;

  if v_old.id is null then
    if (select count(*) from public.decisions d
        where d.author_id = v_me and d.logged_by_tool is not null and d.created_at > now() - interval '1 hour') >= 60 then
      raise exception 'That''s 60 decisions in an hour. Log only what was really decided.';
    end if;
    insert into public.decisions (project_id, thread_id, title, why, state, logged_by_tool, tool_chat_id)
    values (v_project, p_thread_id, v_title, v_why, 'inferred', v_tool, v_chat)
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

  -- Earlier decisions it builds on. On a confirmed one, it reads From precedent.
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

  -- A clash the member chose to log: this decision gets the ▲ mark.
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

  -- Confirmed decisions that share its words, for the tool to check for a clash.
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
comment on function public.connector_log_decision(uuid, text, text, uuid, text, uuid, text, uuid, uuid, text, uuid[], text) is 'For the connector: saves a decision from the member''s AI chat as a guess they decided, with its why, thread and their own words. It can also change one the same tool logged that isn''t confirmed yet, say what it builds on, or log a clash with a confirmed decision. It answers with the confirmed decisions that share its words. It never confirms or deletes.';
revoke all on function public.connector_log_decision(uuid, text, text, uuid, text, uuid, text, uuid, uuid, text, uuid[], text) from public, anon;
grant execute on function public.connector_log_decision(uuid, text, text, uuid, text, uuid, text, uuid, uuid, text, uuid[], text) to authenticated, service_role;

-- Connectors in Settings: name each tool by where it really sends people back to.
create or replace function private.my_connected_tools()
returns table (client_id uuid, name text, client_uri text, logo_uri text, scopes text, connected_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select c.id, private.tool_name(c.id), c.client_uri, c.logo_uri, s.scopes, s.granted_at
  from auth.oauth_consents s
  join auth.oauth_clients c on c.id = s.client_id
  where s.user_id = (select auth.uid()) and s.revoked_at is null and c.deleted_at is null
    and (select private.acting_as_member())
  order by s.granted_at
$$;

grant execute on all functions in schema private to authenticated, service_role;
