-- Archive artifacts (Keller, Dec 6: "not delete, but archive").
--
-- Anyone in an artifact's project archives it and restores it, someone with limited access too, as with
-- decisions. Archiving keeps who did it and when, tells nobody, and takes the artifact out of every list, your
-- Bobbin's answers, search and AI tools' searches, until someone restores it. An archived artifact stays as it
-- was: restore it to change it. Archiving or restoring isn't a change to the artifact itself, so it keeps its
-- time and is nobody's news. Nothing is deleted, its versions and what it was built from included.

alter table public.artifacts
  add column archived_at timestamptz,
  add column archived_by uuid references public.profiles (id) on delete set null;
comment on column public.artifacts.archived_at is 'When someone archived it. Archived artifacts leave every list, your Bobbin''s answers and AI tools'' searches, until someone restores them.';
comment on column public.artifacts.archived_by is 'Who archived it. Empty while it isn''t archived.';
create index artifacts_archived_by_idx on public.artifacts (archived_by);

-- Who archived it and when, written as it's saved, never by the app. A new artifact is never archived, and an
-- archived one can't change until it's restored. Archiving it again keeps who did it first, and when.
create function private.check_artifact_archive() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_app boolean := current_user in ('authenticated', 'anon');
  -- What may change while it's archived: whether it is, and what the database keeps up to date itself.
  v_kept constant text[] := array['archived_at', 'archived_by', 'updated_at', 'search'];
begin
  if tg_op = 'INSERT' then
    if v_app then
      new.archived_at := null;
      new.archived_by := null;
    end if;
    return new;
  end if;
  if v_app and old.archived_at is not null and new.archived_at is not null
     and (to_jsonb(new) - v_kept) is distinct from (to_jsonb(old) - v_kept) then
    raise exception 'It''s archived. Restore it first.' using errcode = '22023';
  end if;
  if new.archived_at is null then
    new.archived_by := null;
  elsif old.archived_at is null then
    if v_app then
      new.archived_at := now();
      new.archived_by := private.my_profile_id();
    end if;
  elsif v_app then
    new.archived_at := old.archived_at;
    new.archived_by := old.archived_by;
  end if;
  return new;
end;
$$;
comment on function private.check_artifact_archive() is 'Writes who archived an artifact and when. A new artifact is never archived, and an archived one can''t change until someone restores it.';

create trigger artifacts_archive before insert or update on public.artifacts
  for each row execute function private.check_artifact_archive();

-- Archiving or restoring keeps the artifact's own time (updated_at), so it isn't news: not in Latest updates, not
-- Changed on its tile, and an Undo leaves no trace. Every other change moves it, as before. It runs after
-- artifacts_archive (triggers run by name), so it sees who and when as they're saved.
create function private.touch_artifact() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_not_its_own constant text[] := array['archived_at', 'archived_by', 'updated_at', 'search'];
begin
  if (new.archived_at is distinct from old.archived_at or old.archived_at is not null)
     and (to_jsonb(new) - v_not_its_own) is not distinct from (to_jsonb(old) - v_not_its_own) then
    new.updated_at := old.updated_at;
  else
    new.updated_at := now();
  end if;
  return new;
end;
$$;
comment on function private.touch_artifact() is 'Keeps an artifact''s time up to date, except when it''s only archived or restored: that isn''t a change to the artifact itself.';

create or replace trigger artifacts_touch before update on public.artifacts
  for each row execute function private.touch_artifact();

-- What AI tools see: an archived artifact says so, and searches leave it out ---------------------------------

create or replace function private.artifact_for_tools(p_artifact public.artifacts, p_with_text boolean) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p_artifact.id,
    'name', p_artifact.name,
    'kind', k.kind,
    'lives_in', case when k.kind = 'link' then p_artifact.source else 'Whyspace' end,
    'project_id', p_artifact.project_id,
    'project', (select pj.name from public.projects pj where pj.id = p_artifact.project_id),
    'thread_id', p_artifact.thread_id,
    'thread', (select t.name from public.threads t where t.id = p_artifact.thread_id),
    'link', p_artifact.url,
    'summary', nullif(btrim(p_artifact.summary), ''),
    'updated_at', p_artifact.updated_at,
    'archived', case when p_artifact.archived_at is not null then true end,
    'archived_on', to_char(p_artifact.archived_at, 'YYYY-MM-DD'),
    'archived_by', (select ab.name from public.profiles ab where ab.id = p_artifact.archived_by),
    'version', case when k.kind = 'doc' then (
      select max(v.number) from public.artifact_versions v where v.artifact_id = p_artifact.id
    ) end,
    'text', case when p_with_text and k.kind = 'doc' then p_artifact.body end,
    'versions', case when k.kind = 'doc' then (
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'version', v.number,
               'saved_by', pr.name,
               'tool', v.tool,
               'note', v.note,
               'saved_at', v.created_at
             )) order by v.number desc)
      from (
        select * from public.artifact_versions v
        where v.artifact_id = p_artifact.id
        order by v.number desc
        limit 5
      ) v
      left join public.profiles pr on pr.id = v.saved_by
    ) end
  ))
  from (
    select case
             when p_artifact.file_path is not null then 'upload'
             when p_artifact.url is null and p_artifact.body is not null then 'doc'
             else 'link'
           end as kind
  ) k
$$;
comment on function private.artifact_for_tools(public.artifacts, boolean) is 'An artifact as the connector sends it: its name and where it lives and, for a doc kept in Whyspace, its version, the latest five versions and, when asked, its newest text. An archived one says since when and who archived it.';

create or replace function public.connector_find_artifacts(
  p_query text default null,
  p_project_id uuid default null,
  p_thread_id uuid default null,
  p_limit integer default 10
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_words text[];
  v_found jsonb;
begin
  perform private.connector_enter();
  select coalesce(array_agg(w), '{}') into v_words
  from regexp_split_to_table(lower(btrim(coalesce(p_query, ''))), '[^[:alnum:]]+') w
  where char_length(w) > 1;

  select coalesce(jsonb_agg(private.artifact_for_tools(listed, false) order by listed.updated_at desc), '[]'::jsonb)
  into v_found
  from (
    select a.*
    from public.artifacts a
    join public.projects p on p.id = a.project_id and p.archived_at is null
    where a.archived_at is null
      and (p_project_id is null or a.project_id = p_project_id)
      and (p_thread_id is null or a.thread_id = p_thread_id)
      and not exists (
        select 1 from unnest(v_words) w
        where position(w in lower(a.name || ' ' || coalesce(a.summary, '') || ' ' || coalesce(a.location, ''))) = 0
      )
    order by a.updated_at desc
    limit least(greatest(coalesce(p_limit, 10), 1), 25)
  ) listed;
  return jsonb_build_object('artifacts', v_found);
end;
$$;
comment on function public.connector_find_artifacts(text, uuid, uuid, integer) is 'For the connector: the member''s artifacts whose name or summary has every word asked for, newest first, in one project and thread or across all of them. Archived ones are left out.';

create or replace function public.connector_save_artifact(
  p_project_id uuid,
  p_name text,
  p_text text default null,
  p_link text default null,
  p_thread_id uuid default null,
  p_summary text default null,
  p_note text default null,
  p_chat_id uuid default null
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_text text := nullif(p_text, '');
  v_link text := nullif(btrim(coalesce(p_link, '')), '');
  v_summary text := nullif(left(btrim(regexp_replace(coalesce(p_summary, ''), '\s+', ' ', 'g')), 200), '');
  v_note text := nullif(left(btrim(regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g')), 200), '');
  v_chat uuid;
  v_host text;
  v_found public.artifacts;
  v_artifact public.artifacts;
begin
  select * into v_client, v_tool, v_me from private.connector_enter();
  if v_me is null then
    raise exception 'You aren''t in a workspace yet. Create or join one in Whyspace first.' using errcode = '42501';
  end if;

  if v_name = '' then
    raise exception 'A doc needs a name.' using errcode = '22023';
  end if;
  if char_length(v_name) > 120 then
    raise exception 'Keep the name under 120 characters.' using errcode = '22023';
  end if;
  if (v_text is null) = (v_link is null) then
    raise exception 'Send the doc''s text, or a link to where it lives, not both.' using errcode = '22023';
  end if;
  if char_length(v_text) > 200000 then
    raise exception 'Keep a doc under 200,000 characters.' using errcode = '22023';
  end if;
  if v_link is not null and (v_link !~* '^https://[^\s/]+\.[^\s/]+' or char_length(v_link) > 2000) then
    raise exception 'A link starts with https:// and is the address of the work itself.' using errcode = '22023';
  end if;

  if p_project_id is null
     or not exists (select 1 from public.projects p where p.id = p_project_id and p.archived_at is null) then
    raise exception 'That project isn''t one of yours.' using errcode = '42501';
  end if;
  if p_thread_id is not null and not exists (
    select 1 from public.threads t where t.id = p_thread_id and t.project_id = p_project_id and t.archived_at is null
  ) then
    raise exception 'That thread isn''t in this project.' using errcode = '22023';
  end if;

  -- One save at a time for each member and tool, so the same doc saved twice in a
  -- row is found the second time.
  perform pg_advisory_xact_lock(hashtextextended('connector_save:' || v_me::text || ':' || v_client::text, 0));

  -- Already here: a doc kept here with the same name, or the same link, in this project. An archived
  -- one doesn't count: the tool saves a new one.
  select a.* into v_found
  from public.artifacts a
  where a.project_id = p_project_id
    and a.archived_at is null
    and ((v_text is not null and a.body is not null and a.url is null and a.file_path is null
          and lower(a.name) = lower(v_name))
      or (v_link is not null and a.url = v_link))
  order by a.updated_at desc
  limit 1;
  if found then
    return jsonb_build_object('saved', 'exists', 'artifact', private.artifact_for_tools(v_found, false));
  end if;

  if (select count(*) from public.artifact_versions v
      where v.saved_by = v_me and v.tool is not null and v.created_at > now() - interval '1 hour') >= 120 then
    raise exception 'That''s 120 saves in an hour. Save a doc when it changes, not every step.';
  end if;

  v_chat := private.connector_session(p_chat_id, v_client, v_me);
  perform private.connector_version_says(v_tool, v_chat, coalesce(v_note, 'First version.'));

  -- A link is drawn as what its site holds; Whyspace reads which tool from the address.
  v_host := lower(substring(v_link from '^https://([^/?#:]+)'));
  insert into public.artifacts (project_id, thread_id, name, kind, source, location, url, body, summary)
  values (
    p_project_id,
    p_thread_id,
    v_name,
    case
      when v_link is null then 'doc'
      when v_host ~ '(^|\.)(figma|miro|canva)\.com$' then 'design'
      when v_host ~ '(^|\.)github\.com$' then 'repo'
      when v_link ~* '^https://docs\.google\.com/spreadsheets' then 'sheet'
      when v_host ~ '(^|\.)(loom\.com|runwayml\.com|youtube\.com|youtu\.be|vimeo\.com)$' then 'video'
      when v_host ~ '(^|\.)vercel\.app$' then 'prototype'
      else 'doc'
    end::public.artifact_kind,
    case
      when v_link is not null then 'Link'
      when v_tool in ('Claude', 'ChatGPT') then v_tool
      else 'Whyspace'
    end,
    left(case when v_link is not null then v_host else 'From ' || v_tool end, 120),
    v_link,
    v_text,
    v_summary
  )
  returning * into v_artifact;

  perform private.connector_version_says(null, null, null);
  return jsonb_build_object('saved', 'new', 'artifact', private.artifact_for_tools(v_artifact, false));
end;
$$;
comment on function public.connector_save_artifact(uuid, text, text, text, uuid, text, text, uuid) is 'For the connector: saves a doc an AI tool wrote as text kept in Whyspace (its first version), or a link to work that lives in another tool. A doc with the same name, or the same link, already in the project comes back instead of a second one, unless that one is archived. It never deletes.';

-- Search and your Bobbin leave archived artifacts out --------------------------------------------------------

create or replace function public.search_all(p_query text, p_limit integer default 50)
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
    where q.query is not null and a.search @@ q.query and a.archived_at is null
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
comment on function public.search_all(text, integer) is 'Decisions, knots, artifacts, threads and projects whose words match, best first. Only what you can see. Archived decisions and artifacts are left out.';

create or replace function public.duet_record(p_workspace_id uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'projects', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'id', p.id,
               'name', p.name,
               'about', nullif(btrim(p.brief), ''),
               'archived', case when p.archived_at is not null then true end,
               'threads', (
                 select jsonb_agg(t.name order by t.position, t.created_at, t.id)
                 from public.threads t
                 where t.project_id = p.id and t.archived_at is null
               )
             )) order by p.created_at, p.id)
      from public.projects p
      where p.workspace_id = p_workspace_id
    ), '[]'::jsonb),
    'decisions', coalesce((
      select jsonb_agg(
               private.decision_for_tools(d) || jsonb_strip_nulls(jsonb_build_object(
                 'decide_by', d.decide_by,
                 'replaces', (
                   select jsonb_build_object('id', o.id, 'title', o.title)
                   from public.decisions o
                   where o.id = d.replaces_id
                 ),
                 'builds_on', (
                   select jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title) order by l.created_at, f.id)
                   from public.decision_links l
                   join public.decisions f on f.id = l.follows_id
                   where l.decision_id = d.id and f.withdrawn_at is null
                 ),
                 'options', (
                   select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                            'title', o.title,
                            'why_not', nullif(btrim(o.why_not), '')
                          )) order by o.position, o.created_at, o.id)
                   from public.decision_options o
                   where o.decision_id = d.id
                 ),
                 'sources', (
                   select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                            'kind', s.kind,
                            'label', s.label,
                            'tool', s.tool,
                            'quote', nullif(btrim(s.quote), '')
                          )) order by s.created_at, s.id)
                   from public.decision_sources s
                   where s.decision_id = d.id
                 ),
                 'clashes_with', (
                   select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                            'id', w.id,
                            'title', w.title,
                            'note', nullif(btrim(c.note), '')
                          )) order by c.created_at, c.id)
                   from public.clashes c
                   join public.decisions w on w.id = c.clashes_with_id
                   where c.decision_id = d.id and c.state = 'open'
                 )
               ))
               order by d.created_at, d.id
             )
      from public.decisions d
      join public.projects p on p.id = d.project_id
      where p.workspace_id = p_workspace_id and d.withdrawn_at is null
    ), '[]'::jsonb),
    'docs', coalesce((
      select jsonb_agg(private.artifact_for_tools(a, false) - 'versions' order by a.created_at, a.id)
      from public.artifacts a
      join public.projects p on p.id = a.project_id
      where p.workspace_id = p_workspace_id and a.archived_at is null
    ), '[]'::jsonb)
  )
$$;
comment on function public.duet_record(uuid) is 'What a person''s Duet reads before it answers: the projects, decisions and docs they can see in a workspace, oldest first, so a new one is added at the end. A decision comes with its mark, who decided it, the options not taken, where it came from, what it builds on, replaces and clashes with. A doc comes with where it lives and, when Whyspace keeps it, its newest version''s number. Archived decisions and docs are left out.';
