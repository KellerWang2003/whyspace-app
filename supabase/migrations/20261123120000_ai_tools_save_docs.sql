-- AI tools save docs (Keller, Nov 23 2026).
--
-- A doc Claude, ChatGPT or any other AI tool writes in a session has no address a
-- teammate can open, so Whyspace keeps it, and every change to it is a new version.
-- Whyspace is the source of truth for it: a tool reads the newest version from here
-- before it edits, and an update says which version it started from, so a tool
-- never writes over a newer one with the old copy in its session.
--
-- * artifacts.body, the newest text, takes up to 200,000 characters (about 30,000
--   words) instead of 20,000.
-- * artifact_versions keeps every version of a doc's text, with who saved it, from
--   which AI tool and a note on what changed. A trigger adds one whenever the text
--   of a doc kept in Whyspace changes, so nothing has to remember to. Nobody writes
--   or deletes versions directly; they go when their artifact goes. A link's text,
--   a copy of what the work said, isn't a doc kept here, so it has no versions:
--   the work changes in its own tool.
-- * Four functions for the connector: save a doc or a link, update a doc, get one
--   (its newest text, or an older version) and find them. Like the connector's
--   other functions, they act as the member under the member's own access rules,
--   and none of them deletes anything.

-- The newest text -------------------------------------------------------------------

alter table public.artifacts drop constraint artifacts_body_check;
alter table public.artifacts
  add constraint artifacts_body_check check (body is null or char_length(body) <= 200000);
comment on column public.artifacts.body is 'Text kept in Whyspace, as Markdown: pasted, or saved by an AI tool. The newest version; artifact_versions keeps every one.';

-- Every version ---------------------------------------------------------------------

create table public.artifact_versions (
  id uuid primary key default gen_random_uuid(),
  artifact_id uuid not null,
  project_id uuid not null,
  number integer not null check (number >= 1),
  body text not null check (char_length(body) <= 200000),
  note text check (note is null or char_length(note) <= 200),
  saved_by uuid references public.profiles (id) on delete set null,
  tool text check (tool is null or char_length(btrim(tool)) between 1 and 40),
  tool_chat_id uuid references public.tool_chats (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (artifact_id, number),
  constraint artifact_versions_artifact_fkey foreign key (artifact_id, project_id)
    references public.artifacts (id, project_id) on delete cascade
);
comment on table public.artifact_versions is 'Every version of a doc kept in Whyspace: its text, who saved it, from which AI tool, and what changed. Added by a trigger each time the doc''s text changes. Members of the project see them.';
comment on column public.artifact_versions.number is 'v1, v2, v3: in the order they were saved.';
comment on column public.artifact_versions.note is 'One line on what changed, from whoever saved it.';
comment on column public.artifact_versions.tool is 'The AI tool that saved it, like Claude or ChatGPT. Empty when a person saved it in Whyspace.';
comment on column public.artifact_versions.tool_chat_id is 'The session in the AI tool it came from, when the tool said.';
create index artifact_versions_project_idx on public.artifact_versions (project_id, created_at desc);
create index artifact_versions_saved_by_idx on public.artifact_versions (saved_by);
create index artifact_versions_tool_chat_idx on public.artifact_versions (tool_chat_id);

alter table public.artifact_versions enable row level security;
revoke insert, update, delete, truncate on table public.artifact_versions from anon, authenticated;

create policy "Members see versions" on public.artifact_versions
  for select to authenticated using (private.is_project_member(project_id));

-- The trigger that keeps them. The connector says which tool, session and note
-- through settings that last for its one request.
create function private.keep_artifact_version() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_number integer;
begin
  -- Only a doc kept here: text with no link or file. A link's text is a copy.
  if new.body is null or new.url is not null or new.file_path is not null
     or (tg_op = 'UPDATE' and new.body is not distinct from old.body) then
    return null;
  end if;
  select coalesce(max(v.number), 0) + 1 into v_number
  from public.artifact_versions v
  where v.artifact_id = new.id;
  insert into public.artifact_versions (artifact_id, project_id, number, body, note, saved_by, tool, tool_chat_id)
  values (
    new.id,
    new.project_id,
    v_number,
    new.body,
    nullif(left(btrim(coalesce(current_setting('whyspace.version_note', true), '')), 200), ''),
    coalesce(private.my_profile_id(), case when tg_op = 'INSERT' then new.added_by end),
    nullif(left(btrim(coalesce(current_setting('whyspace.version_tool', true), '')), 40), ''),
    private.try_uuid(nullif(current_setting('whyspace.version_chat', true), ''))
  );
  return null;
end;
$$;
comment on function private.keep_artifact_version() is 'Adds a version each time the text of a doc kept in Whyspace changes, numbered in order, with who saved it and, from the connector, which AI tool, session and note.';

create trigger artifacts_keep_version after insert or update of body on public.artifacts
  for each row execute function private.keep_artifact_version();

-- Docs saved before this keep their text as their first version. Their own rows
-- don't change, so nothing reads as edited today.
insert into public.artifact_versions (artifact_id, project_id, number, body, saved_by, created_at)
select a.id, a.project_id, 1, a.body, coalesce(a.owner_id, a.added_by), a.updated_at
from public.artifacts a
where a.body is not null and a.url is null and a.file_path is null;

-- For the connector -----------------------------------------------------------------

-- An artifact as the connector sends it. A doc kept here comes with its version,
-- the latest five versions (who saved each and what changed) and, for get and
-- update, its newest text. A link or an upload says where it lives instead.
create function private.artifact_for_tools(p_artifact public.artifacts, p_with_text boolean) returns jsonb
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
comment on function private.artifact_for_tools(public.artifacts, boolean) is 'An artifact as the connector sends it: its name and where it lives and, for a doc kept in Whyspace, its version, the latest five versions and, when asked, its newest text.';

-- The session a save belongs to: the one the tool named, if it's this member's and
-- this tool's. Saving never starts a session of its own: those hold decisions.
create function private.connector_session(p_chat_id uuid, p_client uuid, p_me uuid) returns uuid
language sql stable set search_path = ''
as $$
  select c.id from public.tool_chats c
  where c.id = p_chat_id and c.profile_id = p_me and c.oauth_client_id = p_client
$$;

-- Tells the version trigger which tool, session and note, for this request only.
create function private.connector_version_says(p_tool text, p_chat uuid, p_note text) returns void
language sql volatile set search_path = ''
as $$
  select set_config('whyspace.version_tool', coalesce(p_tool, ''), true),
         set_config('whyspace.version_chat', coalesce(p_chat::text, ''), true),
         set_config('whyspace.version_note', coalesce(p_note, ''), true)
$$;

-- Saving. Text becomes a doc kept in Whyspace (version 1); a link to work that
-- lives in another tool is saved as a link. The same doc saved twice is one doc.
create function public.connector_save_artifact(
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

  -- Already here: a doc kept here with the same name, or the same link, in this project.
  select a.* into v_found
  from public.artifacts a
  where a.project_id = p_project_id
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
comment on function public.connector_save_artifact(uuid, text, text, text, uuid, text, text, uuid) is 'For the connector: saves a doc an AI tool wrote as text kept in Whyspace (its first version), or a link to work that lives in another tool. A doc with the same name, or the same link, already in the project comes back instead of a second one. It never deletes.';
revoke all on function public.connector_save_artifact(uuid, text, text, text, uuid, text, text, uuid) from public, anon;
grant execute on function public.connector_save_artifact(uuid, text, text, text, uuid, text, text, uuid) to authenticated, service_role;

-- Updating. The tool says which version it started from. When someone saved a
-- newer one since, nothing changes and the newest text comes back to start again
-- from: Whyspace's copy wins over the one in the tool's session.
create function public.connector_update_artifact(
  p_artifact_id uuid,
  p_text text,
  p_based_on integer,
  p_note text default null,
  p_chat_id uuid default null
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
  v_text text := nullif(p_text, '');
  v_note text := nullif(left(btrim(regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g')), 200), '');
  v_artifact public.artifacts;
  v_newest integer;
begin
  select * into v_client, v_tool, v_me from private.connector_enter();
  if v_me is null then
    raise exception 'You aren''t in a workspace yet. Create or join one in Whyspace first.' using errcode = '42501';
  end if;

  select a.* into v_artifact from public.artifacts a where a.id = p_artifact_id for update;
  if not found then
    raise exception 'That doc isn''t in any of your projects.' using errcode = '42501';
  end if;
  if v_artifact.file_path is not null then
    raise exception 'That one is an uploaded file. Save your version as a new doc with save_artifact.' using errcode = '22023';
  end if;
  if v_artifact.url is not null or v_artifact.body is null then
    raise exception 'That one lives at its link, in its own tool. Change it there.' using errcode = '22023';
  end if;
  if v_text is null then
    raise exception 'Send the whole doc''s new text.' using errcode = '22023';
  end if;
  if char_length(v_text) > 200000 then
    raise exception 'Keep a doc under 200,000 characters.' using errcode = '22023';
  end if;

  select coalesce(max(v.number), 0) into v_newest from public.artifact_versions v where v.artifact_id = v_artifact.id;
  if p_based_on is null then
    raise exception 'Say which version you started from. Call get_artifact for the newest text, change that, then send its version.' using errcode = '22023';
  end if;
  if p_based_on <> v_newest then
    return jsonb_build_object('saved', 'stale', 'artifact', private.artifact_for_tools(v_artifact, true));
  end if;
  if v_text = v_artifact.body then
    return jsonb_build_object('saved', 'unchanged', 'artifact', private.artifact_for_tools(v_artifact, false));
  end if;

  if (select count(*) from public.artifact_versions v
      where v.saved_by = v_me and v.tool is not null and v.created_at > now() - interval '1 hour') >= 120 then
    raise exception 'That''s 120 saves in an hour. Save a doc when it changes, not every step.';
  end if;

  perform private.connector_version_says(v_tool, private.connector_session(p_chat_id, v_client, v_me), v_note);
  update public.artifacts set body = v_text where id = v_artifact.id
  returning * into v_artifact;
  perform private.connector_version_says(null, null, null);
  return jsonb_build_object('saved', 'updated', 'artifact', private.artifact_for_tools(v_artifact, false));
end;
$$;
comment on function public.connector_update_artifact(uuid, text, integer, text, uuid) is 'For the connector: saves a new version of a doc kept in Whyspace. The tool says which version it started from; when a newer one was saved since, nothing changes and the newest text comes back. It never deletes.';
revoke all on function public.connector_update_artifact(uuid, text, integer, text, uuid) from public, anon;
grant execute on function public.connector_update_artifact(uuid, text, integer, text, uuid) to authenticated, service_role;

-- Getting one: the newest text, or an older version's.
create function public.connector_artifact(p_artifact_id uuid, p_version integer default null) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_artifact public.artifacts;
  v_old public.artifact_versions;
  v_found jsonb;
begin
  perform private.connector_enter();
  select a.* into v_artifact from public.artifacts a where a.id = p_artifact_id;
  if not found then
    raise exception 'That doc isn''t in any of your projects.' using errcode = '42501';
  end if;
  v_found := private.artifact_for_tools(v_artifact, true);
  if p_version is not null then
    select v.* into v_old from public.artifact_versions v where v.artifact_id = v_artifact.id and v.number = p_version;
    if not found then
      raise exception 'That doc has no version %.', p_version using errcode = '22023';
    end if;
    v_found := v_found || jsonb_build_object('text', v_old.body, 'showing_version', v_old.number);
  end if;
  return v_found;
end;
$$;
comment on function public.connector_artifact(uuid, integer) is 'For the connector: one artifact with its newest text (or an older version''s) and its latest versions.';
revoke all on function public.connector_artifact(uuid, integer) from public, anon;
grant execute on function public.connector_artifact(uuid, integer) to authenticated, service_role;

-- Finding them: by the words in their name and summary, newest first.
create function public.connector_find_artifacts(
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
    where (p_project_id is null or a.project_id = p_project_id)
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
comment on function public.connector_find_artifacts(text, uuid, uuid, integer) is 'For the connector: the member''s artifacts whose name or summary has every word asked for, newest first, in one project and thread or across all of them.';
revoke all on function public.connector_find_artifacts(text, uuid, uuid, integer) from public, anon;
grant execute on function public.connector_find_artifacts(text, uuid, uuid, integer) to authenticated, service_role;

grant execute on all functions in schema private to authenticated, service_role;
