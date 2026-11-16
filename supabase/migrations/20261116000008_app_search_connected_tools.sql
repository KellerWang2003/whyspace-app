-- App build, part 8: word search and connected AI tools.
-- Search finds decisions, knots, artifacts, threads and projects by their words,
-- including the start of a word ("purr" finds "purring"). It runs with your own
-- rights, so it only ever finds what the access rules let you see.
-- my_connected_tools lists the AI tools you connected through Supabase's sign-in
-- server, for Connectors in Settings.

alter table public.decisions add column search tsvector generated always as (
  setweight(to_tsvector('english', coalesce(title, '')), 'A')
  || setweight(to_tsvector('english', coalesce(why, '')), 'B')
) stored;

alter table public.knots add column search tsvector generated always as (
  setweight(to_tsvector('english', coalesce(title, '')), 'A')
  || setweight(to_tsvector('english', coalesce(description, '')), 'B')
) stored;

alter table public.artifacts add column search tsvector generated always as (
  setweight(to_tsvector('english', coalesce(name, '')), 'A')
  || setweight(to_tsvector('english', coalesce(summary, '') || ' ' || coalesce(source, '') || ' ' || coalesce(location, '')), 'B')
) stored;

alter table public.threads add column search tsvector generated always as (
  setweight(to_tsvector('english', coalesce(name, '')), 'A')
  || setweight(to_tsvector('english', coalesce(intent, '')), 'B')
) stored;

alter table public.projects add column search tsvector generated always as (
  setweight(to_tsvector('english', coalesce(name, '')), 'A')
  || setweight(to_tsvector('english', coalesce(brief, '')), 'B')
) stored;

create index decisions_search_idx on public.decisions using gin (search);
create index knots_search_idx on public.knots using gin (search);
create index artifacts_search_idx on public.artifacts using gin (search);
create index threads_search_idx on public.threads using gin (search);
create index projects_search_idx on public.projects using gin (search);

-- "cats can't see" becomes cat:* & see:* (stop words and one-letter scraps drop out).
create function private.words_query(p_text text) returns tsquery
language sql immutable set search_path = ''
as $$
  select case when count(*) = 0 then null
              else to_tsquery('english', string_agg(w || ':*', ' & ')) end
  from (
    select w
    from regexp_split_to_table(lower(coalesce(p_text, '')), '[^[:alnum:]]+') as w
    where w <> '' and (char_length(w) > 1 or w ~ '[0-9]')
    limit 12
  ) as words
$$;

create function public.search_all(p_query text, p_limit integer default 50)
returns table (
  kind text,
  id uuid,
  project_id uuid,
  thread_id uuid,
  title text,
  detail text,
  state text,
  rank real
)
language sql stable security invoker set search_path = ''
as $$
  with q as (select private.words_query(p_query) as query)
  select hits.*
  from (
    select 'decision'::text as kind, d.id, d.project_id, d.thread_id, d.title, d.why as detail,
           d.state::text as state, ts_rank(d.search, q.query) as rank
    from public.decisions d, q
    where q.query is not null and d.search @@ q.query and d.withdrawn_at is null
    union all
    select 'knot', k.id, k.project_id, k.thread_id, k.title, k.description, k.state::text, ts_rank(k.search, q.query)
    from public.knots k, q
    where q.query is not null and k.search @@ q.query
    union all
    select 'artifact', a.id, a.project_id, a.thread_id, a.name, a.summary, a.kind::text, ts_rank(a.search, q.query)
    from public.artifacts a, q
    where q.query is not null and a.search @@ q.query
    union all
    select 'thread', t.id, t.project_id, t.id, t.name, t.intent, null, ts_rank(t.search, q.query)
    from public.threads t, q
    where q.query is not null and t.search @@ q.query
    union all
    select 'project', p.id, p.id, null::uuid, p.name, p.brief, null, ts_rank(p.search, q.query)
    from public.projects p, q
    where q.query is not null and p.search @@ q.query
  ) as hits
  order by hits.rank desc, hits.title
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
$$;

comment on function public.search_all(text, integer) is 'Decisions, knots, artifacts, threads and projects whose words match, best first. Only what you can see. Withdrawn decisions are left out.';
revoke all on function public.search_all(text, integer) from public, anon;
grant execute on function public.search_all(text, integer) to authenticated, service_role;

-- Connected AI tools. Supabase's sign-in server keeps who allowed which tool;
-- this reads your own grants only.
create function private.my_connected_tools()
returns table (client_id uuid, name text, client_uri text, logo_uri text, scopes text, connected_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.client_name, c.client_uri, c.logo_uri, s.scopes, s.granted_at
  from auth.oauth_consents s
  join auth.oauth_clients c on c.id = s.client_id
  where s.user_id = (select auth.uid()) and s.revoked_at is null and c.deleted_at is null
  order by s.granted_at
$$;

create function public.my_connected_tools()
returns table (client_id uuid, name text, client_uri text, logo_uri text, scopes text, connected_at timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select * from private.my_connected_tools()
$$;

comment on function public.my_connected_tools() is 'The AI tools you connected to Whyspace, like Claude or ChatGPT, and when. Disconnecting happens in the tool''s own settings.';
revoke all on function public.my_connected_tools() from public, anon;
grant execute on function public.my_connected_tools() to authenticated, service_role;

grant execute on all functions in schema private to authenticated, service_role;
