-- Docs follow decisions (Keller, Dec 8 2026, from the UX audit: findings 2 and 7).
--
-- When a decision changed, the docs it reaches went on saying the old thing, and nothing said so:
-- the pricing page copy still said $12 a month after the team settled on $15. And Artifacts
-- affected on Decisions only filled in for the sample team, since nothing linked a decision to the
-- docs it reaches.
--
-- Now Whyspace links them where it already knows, and reads the rest:
-- * A doc an AI tool saves in the session it logged a decision in reaches that decision
--   (found_by 'chat'). The links earlier sessions already made are added now.
-- * After a decision is decided or changed, Whyspace's AI reads it against the project's docs kept
--   in Whyspace (the duet function's docs job, which the app asks for from docs_behind). A doc
--   that talks about it reaches it (found_by 'whyspace'), and one that still says what the
--   decision changed is out of date, with the words it still says, like "Still says $12 a month".
--   That doc opens with a card that says so, and counts as needing an update on Decisions.
-- * Update with Bobbin (the fix-doc job) changes only what the decisions make wrong and saves it
--   as the doc's next version (doc_fixed), which takes the card away. Its Undo (undo_doc_fix)
--   puts the words back and the card with them.
-- * When someone changes a doc that's out of date, or one Bobbin updated, the decisions it was
--   behind are read again once they've been quiet, so the card goes once the doc follows them, and
--   comes back if the old words do. With AI off, nothing would read it again, so the card goes at
--   once.
-- * Only decisions changed from now on are read, so no team's history is read all at once.
--
-- What Whyspace found is its own: people and AI tools still link a decision to an artifact, but
-- only Whyspace writes out_of_date, found_by and checked_at, through steps that need its proof.

-- What a link says ----------------------------------------------------------------------------------

alter table public.decision_artifacts
  add column out_of_date text
    check (out_of_date is null or char_length(btrim(out_of_date)) between 1 and 160),
  add column found_by text check (found_by is null or found_by in ('chat', 'whyspace')),
  add column checked_at timestamptz;
comment on table public.decision_artifacts is 'The artifacts a decision reaches. One needs an update while a knot on it is untied, or while Whyspace finds it out of date.';
comment on column public.decision_artifacts.out_of_date is 'What the doc still says that the decision changed, like "Still says $12 a month", as Whyspace read it. Empty when the doc follows the decision.';
comment on column public.decision_artifacts.found_by is 'chat: an AI tool saved the doc in the session it logged the decision in. whyspace: Whyspace read the doc and found it talks about the decision. Empty when a person or an AI tool linked them.';
comment on column public.decision_artifacts.checked_at is 'When Whyspace last read the doc against the decision.';

-- People still add links and their knots; what Whyspace found is written only by the steps below.
revoke insert, update on table public.decision_artifacts from anon, authenticated;
grant insert (project_id, decision_id, artifact_id, knot_id) on table public.decision_artifacts to authenticated;
grant update (knot_id) on table public.decision_artifacts to authenticated;

-- When each decision was read against the docs ------------------------------------------------------

create table public.decision_doc_checks (
  decision_id uuid primary key,
  project_id uuid not null,
  -- What the decision said when its docs were last read (private.decision_said), so any change to
  -- its words reads them again, an edit folded into the version before it too. Empty: not yet.
  said text,
  checked_at timestamptz,
  -- A doc it found out of date changed since: read it again once that's quiet.
  again_at timestamptz,
  -- A check is under way until then, so two apps don't read the same decision twice.
  held_until timestamptz,
  constraint decision_doc_checks_decision_fkey foreign key (decision_id, project_id)
    references public.decisions (id, project_id) on delete cascade
);
comment on table public.decision_doc_checks is 'When Whyspace last read each decision against its project''s docs, and what it said then. Written only by the duet function''s docs job; members of the project see it.';
create index decision_doc_checks_project_idx on public.decision_doc_checks (project_id);

alter table public.decision_doc_checks enable row level security;
revoke insert, update, delete, truncate on table public.decision_doc_checks from anon, authenticated;

create policy "Members see when docs were read" on public.decision_doc_checks
  for select to authenticated using (private.is_project_member(project_id));

-- What a decision says, in short: its words change, this changes.
create function private.decision_said(p_title text, p_why text) returns text
language sql immutable set search_path = ''
as $$
  select md5(coalesce(p_title, '') || E'\n' || coalesce(p_why, ''))
$$;
comment on function private.decision_said(text, text) is 'A short fingerprint of what a decision says (its title and why), to tell when its words changed.';

-- Decisions changed before this aren't read: one row, the moment reading starts.
create table private.doc_checks_from (
  only_row boolean primary key default true check (only_row),
  at timestamptz not null default now()
);
comment on table private.doc_checks_from is 'Whyspace reads decisions against docs only when they changed after this, so a team''s history isn''t read all at once.';
insert into private.doc_checks_from default values;
alter table private.doc_checks_from enable row level security;
revoke all on table private.doc_checks_from from public, anon, authenticated;

-- What Update with Bobbin took away, so its Undo can put it back, and so a person's later edit of the
-- doc is read against those decisions again. A read of the doc against the decision ends it.
create table private.doc_fixes (
  artifact_id uuid not null references public.artifacts (id) on delete cascade,
  decision_id uuid not null references public.decisions (id) on delete cascade,
  -- The version Bobbin's update saved.
  number integer not null,
  out_of_date text not null,
  checked_at timestamptz,
  fixed_at timestamptz not null default now(),
  primary key (artifact_id, decision_id)
);
comment on table private.doc_fixes is 'The out-of-date marks Update with Bobbin took away, per doc and decision, with the version it saved, for its Undo.';
alter table private.doc_fixes enable row level security;
revoke all on table private.doc_fixes from public, anon, authenticated;

-- What a session already says -----------------------------------------------------------------------
-- A doc an AI tool saves in a session reaches the decisions it logged in that session, whichever
-- came first.

create function private.link_chat_docs() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if tg_table_name = 'artifact_versions' then
    if new.tool_chat_id is null then
      return null;
    end if;
    insert into public.decision_artifacts (project_id, decision_id, artifact_id, found_by)
    select d.project_id, d.id, new.artifact_id, 'chat'
    from public.decisions d
    where d.tool_chat_id = new.tool_chat_id and d.project_id = new.project_id
    on conflict (decision_id, artifact_id) do nothing;
  else
    if new.tool_chat_id is null
       or (tg_op = 'UPDATE' and new.tool_chat_id is not distinct from old.tool_chat_id) then
      return null;
    end if;
    insert into public.decision_artifacts (project_id, decision_id, artifact_id, found_by)
    select distinct new.project_id, new.id, v.artifact_id, 'chat'
    from public.artifact_versions v
    where v.tool_chat_id = new.tool_chat_id and v.project_id = new.project_id
    on conflict (decision_id, artifact_id) do nothing;
  end if;
  return null;
end;
$$;
comment on function private.link_chat_docs() is 'Links a doc an AI tool saved in a session to the decisions it logged in the same session.';

create trigger artifact_versions_link_chat_docs after insert on public.artifact_versions
  for each row execute function private.link_chat_docs();
create trigger decisions_link_chat_docs after insert or update of tool_chat_id on public.decisions
  for each row execute function private.link_chat_docs();

insert into public.decision_artifacts (project_id, decision_id, artifact_id, found_by)
select distinct d.project_id, d.id, v.artifact_id, 'chat'
from public.decisions d
join public.artifact_versions v on v.tool_chat_id = d.tool_chat_id and v.project_id = d.project_id
on conflict (decision_id, artifact_id) do nothing;

-- Someone changed a doc that's behind a decision ------------------------------------------------------

create function private.docs_changed() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
begin
  -- Bobbin's own update (doc_fixed) says what it fixed itself.
  if new.body is not distinct from old.body
     or coalesce(current_setting('whyspace.doc_fixed', true), '') = 'on' then
    return null;
  end if;
  if exists (
    select 1 from public.projects p
    join public.workspaces w on w.id = p.workspace_id
    where p.id = new.project_id and w.ai_on
  ) then
    update public.decision_doc_checks c set again_at = now()
    where c.decision_id in (
      select l.decision_id from public.decision_artifacts l
      where l.artifact_id = new.id and l.out_of_date is not null
      union
      select f.decision_id from private.doc_fixes f where f.artifact_id = new.id
    );
  else
    update public.decision_artifacts l set out_of_date = null
    where l.artifact_id = new.id and l.out_of_date is not null;
    delete from private.doc_fixes f where f.artifact_id = new.id;
  end if;
  return null;
end;
$$;
comment on function private.docs_changed() is 'When a doc that''s out of date, or one Bobbin updated, changes, the decisions it was behind are read again once that''s quiet. With AI off, its card goes at once.';

create trigger artifacts_docs_changed after update of body on public.artifacts
  for each row execute function private.docs_changed();

-- The decisions to read -------------------------------------------------------------------------------
-- For the app, which asks the duet function's docs job for each in turn, oldest change first, once
-- it has been quiet for a little while.

create function private.docs_behind(p_workspace_id uuid)
returns table (decision_id uuid, project_id uuid, changed_at timestamptz, held_until timestamptz)
language sql stable security definer set search_path = ''
as $$
  select d.id, d.project_id, greatest(d.updated_at, c.again_at), c.held_until
  from public.decisions d
  join public.projects p on p.id = d.project_id
  left join public.decision_doc_checks c on c.decision_id = d.id
  where p.workspace_id = p_workspace_id
    and p.archived_at is null
    and private.is_project_member(d.project_id)
    and d.state = 'confirmed'
    and d.withdrawn_at is null
    and (
      case
        when c.said is null then d.updated_at >= (select f.at from private.doc_checks_from f)
        else c.said <> private.decision_said(d.title, d.why) or c.again_at is not null
      end
    )
    and exists (
      select 1 from public.artifacts a
      where a.project_id = d.project_id
        and a.body is not null and a.url is null and a.file_path is null
        and a.archived_at is null
    )
  order by 3
  limit 50
$$;
comment on function private.docs_behind(uuid) is 'The decided decisions in a workspace''s projects whose docs Whyspace hasn''t read since they changed, oldest change first.';
revoke all on function private.docs_behind(uuid) from public, anon;
grant execute on function private.docs_behind(uuid) to authenticated, service_role;

create function public.docs_behind(p_workspace_id uuid)
returns table (decision_id uuid, project_id uuid, changed_at timestamptz, held_until timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select * from private.docs_behind(p_workspace_id)
$$;
comment on function public.docs_behind(uuid) is 'For the app: the decisions whose docs Whyspace should read, in the projects of this workspace you''re in.';
revoke all on function public.docs_behind(uuid) from public, anon;
grant execute on function public.docs_behind(uuid) to authenticated, service_role;

-- Reading one decision ----------------------------------------------------------------------------------

-- { state: 'held', said, title, why }: go ahead with these words, they're yours for 90 seconds.
-- busy: another app is reading it. fresh: these words were read already. gone: it's no longer a
-- decided decision that stands, so there's nothing to read.
create function private.doc_check_claim(p_decision_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_decision public.decisions;
  v_said text;
  v_check public.decision_doc_checks;
begin
  select * into v_decision from public.decisions d where d.id = p_decision_id;
  if not found or not private.is_project_member(v_decision.project_id) then
    raise exception 'That decision isn''t here anymore.' using errcode = '22023';
  end if;
  if v_decision.state <> 'confirmed' or v_decision.withdrawn_at is not null then
    return jsonb_build_object('state', 'gone');
  end if;
  v_said := private.decision_said(v_decision.title, v_decision.why);
  insert into public.decision_doc_checks (decision_id, project_id)
  values (p_decision_id, v_decision.project_id)
  on conflict (decision_id) do nothing;
  select * into v_check from public.decision_doc_checks c where c.decision_id = p_decision_id for update;
  if v_check.held_until > now() then
    return jsonb_build_object('state', 'busy');
  end if;
  if v_check.said = v_said and v_check.again_at is null then
    return jsonb_build_object('state', 'fresh');
  end if;
  update public.decision_doc_checks c
  set held_until = now() + interval '90 seconds'
  where c.decision_id = p_decision_id;
  return jsonb_build_object(
    'state', 'held',
    'said', v_said,
    'title', v_decision.title,
    'why', v_decision.why
  );
end;
$$;
comment on function private.doc_check_claim(uuid) is 'Starts reading a decision against its project''s docs: held, with the words to read, busy while another read runs, fresh when these words were read already, or gone.';
revoke all on function private.doc_check_claim(uuid) from public, anon;
grant execute on function private.doc_check_claim(uuid) to authenticated, service_role;

create function public.doc_check_claim(p_decision_id uuid)
returns jsonb
language plpgsql set search_path = ''
as $$
begin
  perform private.from_whyspace();
  return private.doc_check_claim(p_decision_id);
end;
$$;
comment on function public.doc_check_claim(uuid) is 'For the duet function: starts reading a decision against its project''s docs.';
revoke all on function public.doc_check_claim(uuid) from public, anon;
grant execute on function public.doc_check_claim(uuid) to authenticated, service_role;

create function private.doc_check_release(p_decision_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.decision_doc_checks c
  set held_until = null
  where c.decision_id = p_decision_id and private.is_project_member(c.project_id);
end;
$$;
comment on function private.doc_check_release(uuid) is 'Ends a read of a decision against its docs that couldn''t finish.';
revoke all on function private.doc_check_release(uuid) from public, anon;
grant execute on function private.doc_check_release(uuid) to authenticated, service_role;

create function public.doc_check_release(p_decision_id uuid)
returns void
language plpgsql set search_path = ''
as $$
begin
  perform private.from_whyspace();
  perform private.doc_check_release(p_decision_id);
end;
$$;
comment on function public.doc_check_release(uuid) is 'For the duet function: ends a read of a decision against its docs that couldn''t finish.';
revoke all on function public.doc_check_release(uuid) from public, anon;
grant execute on function public.doc_check_release(uuid) to authenticated, service_role;

-- Saves what one read found, for every doc it read: [{ artifact_id, read_at, reaches, still_says }].
-- A doc that reaches the decision is linked to it, out of date with still_says or following it
-- without. One that doesn't reach it loses a link Whyspace made, and is no longer out of date. A
-- doc that changed after it was read is left as it was and read again. p_said is what the claim
-- gave. Answers how many docs reach the decision, or null when its words changed meanwhile
-- (nothing is saved, and it's read again).
create function private.docs_checked(p_decision_id uuid, p_said text, p_read jsonb)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_check public.decision_doc_checks;
  v_from timestamptz;
  v_doc jsonb;
  v_artifact uuid;
  v_says text;
  v_read_at timestamptz;
  v_again boolean := false;
  v_found integer := 0;
begin
  select * into v_check from public.decision_doc_checks c where c.decision_id = p_decision_id for update;
  if not found or not private.is_project_member(v_check.project_id) then
    raise exception 'That decision isn''t here anymore.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_read) is distinct from 'array' then
    raise exception 'Say which docs were read.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.decisions d
    where d.id = p_decision_id and private.decision_said(d.title, d.why) = p_said
  ) then
    update public.decision_doc_checks c set held_until = null where c.decision_id = p_decision_id;
    return null;
  end if;
  -- When this read started.
  v_from := coalesce(v_check.held_until - interval '90 seconds', now());

  for v_doc in select e from jsonb_array_elements(p_read) e loop
    v_artifact := private.try_uuid(v_doc ->> 'artifact_id');
    continue when v_artifact is null or not exists (
      select 1 from public.artifacts a
      where a.id = v_artifact and a.project_id = v_check.project_id
    );
    v_read_at := case when pg_catalog.pg_input_is_valid(v_doc ->> 'read_at', 'timestamptz')
                      then (v_doc ->> 'read_at')::timestamptz end;
    if v_read_at is not null and exists (
      select 1 from public.artifacts a where a.id = v_artifact and a.updated_at > v_read_at
    ) then
      v_again := true;
      continue;
    end if;
    delete from private.doc_fixes f where f.artifact_id = v_artifact and f.decision_id = p_decision_id;
    if v_doc -> 'reaches' = 'true'::jsonb then
      v_found := v_found + 1;
      v_says := nullif(left(btrim(coalesce(v_doc ->> 'still_says', '')), 160), '');
      insert into public.decision_artifacts (project_id, decision_id, artifact_id, found_by, out_of_date, checked_at)
      values (v_check.project_id, p_decision_id, v_artifact, 'whyspace', v_says, now())
      on conflict (decision_id, artifact_id) do update
        set out_of_date = excluded.out_of_date, checked_at = excluded.checked_at;
    else
      delete from public.decision_artifacts l
      where l.decision_id = p_decision_id and l.artifact_id = v_artifact
        and l.found_by is not null and l.knot_id is null;
      update public.decision_artifacts l
      set out_of_date = null, checked_at = now()
      where l.decision_id = p_decision_id and l.artifact_id = v_artifact;
    end if;
  end loop;

  update public.decision_doc_checks c
  set said = p_said,
      checked_at = now(),
      held_until = null,
      again_at = case when v_again then now() when c.again_at > v_from then c.again_at end
  where c.decision_id = p_decision_id;
  return v_found;
end;
$$;
comment on function private.docs_checked(uuid, text, jsonb) is 'Saves what Whyspace found reading a decision against its project''s docs: which docs reach it, and which are out of date.';
revoke all on function private.docs_checked(uuid, text, jsonb) from public, anon;
grant execute on function private.docs_checked(uuid, text, jsonb) to authenticated, service_role;

create function public.docs_checked(p_decision_id uuid, p_said text, p_read jsonb)
returns integer
language plpgsql set search_path = ''
as $$
begin
  perform private.from_whyspace();
  return private.docs_checked(p_decision_id, p_said, p_read);
end;
$$;
comment on function public.docs_checked(uuid, text, jsonb) is 'For the duet function: saves what Whyspace found reading a decision against its project''s docs.';
revoke all on function public.docs_checked(uuid, text, jsonb) from public, anon;
grant execute on function public.docs_checked(uuid, text, jsonb) to authenticated, service_role;

-- Update with Bobbin ------------------------------------------------------------------------------------
-- Saves Bobbin's update of a doc as its next version, by the person who asked, through Bobbin, and
-- takes away the marks of the decisions it was given. Answers the new version's number, or null
-- when someone saved a version since p_based_on (nothing is saved).

create function private.doc_fixed(
  p_artifact_id uuid,
  p_based_on integer,
  p_body text,
  p_note text,
  p_decisions uuid[]
) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_art public.artifacts;
  v_newest integer;
begin
  select * into v_art from public.artifacts a where a.id = p_artifact_id for update;
  if not found or not private.is_project_member(v_art.project_id) then
    raise exception 'That doc isn''t here anymore.' using errcode = '22023';
  end if;
  if v_art.body is null or v_art.url is not null or v_art.file_path is not null then
    raise exception 'Only a doc kept in Whyspace can be updated here.' using errcode = '22023';
  end if;
  if v_art.archived_at is not null then
    raise exception 'That doc is archived.' using errcode = '22023';
  end if;
  if btrim(coalesce(p_body, '')) = '' then
    raise exception 'An update has words in it.' using errcode = '22023';
  end if;
  select coalesce(max(v.number), 0) into v_newest
  from public.artifact_versions v
  where v.artifact_id = p_artifact_id;
  if v_newest <> coalesce(p_based_on, -1) then
    return null;
  end if;
  perform set_config('whyspace.version_tool', 'Bobbin', true);
  perform set_config('whyspace.version_note', coalesce(p_note, ''), true);
  perform set_config('whyspace.version_chat', '', true);
  perform set_config('whyspace.doc_fixed', 'on', true);
  update public.artifacts a set body = p_body where a.id = p_artifact_id;
  perform set_config('whyspace.doc_fixed', '', true);
  perform set_config('whyspace.version_tool', '', true);
  perform set_config('whyspace.version_note', '', true);
  -- Kept for Undo, while the update is a version of its own.
  if p_body is distinct from v_art.body then
    insert into private.doc_fixes (artifact_id, decision_id, number, out_of_date, checked_at)
    select l.artifact_id, l.decision_id, v_newest + 1, l.out_of_date, l.checked_at
    from public.decision_artifacts l
    where l.artifact_id = p_artifact_id and l.out_of_date is not null
      and l.decision_id = any (coalesce(p_decisions, '{}'::uuid[]))
    on conflict (artifact_id, decision_id) do update
      set number = excluded.number, out_of_date = excluded.out_of_date,
          checked_at = excluded.checked_at, fixed_at = now();
  end if;
  update public.decision_artifacts l
  set out_of_date = null, checked_at = now()
  where l.artifact_id = p_artifact_id and l.decision_id = any (coalesce(p_decisions, '{}'::uuid[]));
  return case when p_body is distinct from v_art.body then v_newest + 1 else v_newest end;
end;
$$;
comment on function private.doc_fixed(uuid, integer, text, text, uuid[]) is 'Saves Bobbin''s update of a doc kept in Whyspace as its next version, unless someone saved a newer one, and clears the out-of-date marks it fixed.';
revoke all on function private.doc_fixed(uuid, integer, text, text, uuid[]) from public, anon;
grant execute on function private.doc_fixed(uuid, integer, text, text, uuid[]) to authenticated, service_role;

create function public.doc_fixed(
  p_artifact_id uuid,
  p_based_on integer,
  p_body text,
  p_note text,
  p_decisions uuid[]
) returns integer
language plpgsql set search_path = ''
as $$
begin
  perform private.from_whyspace();
  return private.doc_fixed(p_artifact_id, p_based_on, p_body, p_note, p_decisions);
end;
$$;
comment on function public.doc_fixed(uuid, integer, text, text, uuid[]) is 'For the duet function: saves Update with Bobbin as the doc''s next version, in the name of the person who asked.';
revoke all on function public.doc_fixed(uuid, integer, text, text, uuid[]) from public, anon;
grant execute on function public.doc_fixed(uuid, integer, text, text, uuid[]) to authenticated, service_role;

-- Undo ---------------------------------------------------------------------------------------------------
-- Takes back Update with Bobbin: the words from before it as the doc's next version, by the person
-- who asked, and the out-of-date marks it took away. Only while Bobbin's update is the newest
-- version: answers the new version's number, or null when someone saved a version since (nothing
-- changes).

create function private.undo_doc_fix(p_artifact_id uuid, p_number integer)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_art public.artifacts;
  v_newest integer;
  v_body text;
begin
  select * into v_art from public.artifacts a where a.id = p_artifact_id for update;
  if not found or not private.is_project_member(v_art.project_id) then
    raise exception 'That doc isn''t here anymore.' using errcode = 'P0002';
  end if;
  if v_art.archived_at is not null then
    raise exception 'That doc is archived.' using errcode = '22023';
  end if;
  select coalesce(max(v.number), 0) into v_newest
  from public.artifact_versions v
  where v.artifact_id = p_artifact_id;
  if v_newest <> coalesce(p_number, -1) or not exists (
    select 1 from public.artifact_versions v
    where v.artifact_id = p_artifact_id and v.number = p_number and v.tool = 'Bobbin'
  ) then
    return null;
  end if;
  select v.body into v_body
  from public.artifact_versions v
  where v.artifact_id = p_artifact_id and v.number < p_number
  order by v.number desc
  limit 1;
  if v_body is null then
    return null;
  end if;
  perform set_config('whyspace.version_tool', '', true);
  perform set_config('whyspace.version_note', 'Took back Bobbin’s update', true);
  perform set_config('whyspace.version_chat', '', true);
  perform set_config('whyspace.doc_fixed', 'on', true);
  update public.artifacts a set body = v_body where a.id = p_artifact_id;
  perform set_config('whyspace.doc_fixed', '', true);
  perform set_config('whyspace.version_note', '', true);
  update public.decision_artifacts l
  set out_of_date = f.out_of_date, checked_at = f.checked_at
  from private.doc_fixes f
  where f.artifact_id = p_artifact_id and f.number = p_number
    and l.artifact_id = f.artifact_id and l.decision_id = f.decision_id;
  delete from private.doc_fixes f where f.artifact_id = p_artifact_id and f.number = p_number;
  return case when v_body is distinct from v_art.body then v_newest + 1 else v_newest end;
end;
$$;
comment on function private.undo_doc_fix(uuid, integer) is 'Takes back Update with Bobbin while it''s the doc''s newest version: the words before it as the next version, and the out-of-date marks it took away.';
revoke all on function private.undo_doc_fix(uuid, integer) from public, anon;
grant execute on function private.undo_doc_fix(uuid, integer) to authenticated, service_role;

create function public.undo_doc_fix(p_artifact_id uuid, p_number integer)
returns integer
language sql set search_path = ''
as $$
  select private.undo_doc_fix(p_artifact_id, p_number)
$$;
comment on function public.undo_doc_fix(uuid, integer) is 'Undo on Update with Bobbin: puts back the doc''s words from before it, and its out-of-date marks.';
revoke all on function public.undo_doc_fix(uuid, integer) from public, anon;
grant execute on function public.undo_doc_fix(uuid, integer) to authenticated, service_role;
