-- Context docs (Nov 25 2026).
-- Each thread, and each project, opens with a short context doc: what it's for, where it
-- stands and what's still open. Whyspace writes it from the thread's decisions, docs and
-- knots (the context job of the duet Edge Function) and rewrites it a couple of minutes
-- after people change something. Anyone in the project can edit it. Whyspace keeps their
-- words when it next rewrites it, and every version is kept, so a bad rewrite can be undone.
--
-- A doc is one row in context_docs that holds its newest text. context_versions keeps every
-- version. Both are read by everyone in the project and written only through the functions
-- below. Nothing here changes a table, rule or function that was there before.

-- The docs ---------------------------------------------------------------------------------

create table public.context_docs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  thread_id uuid,
  body text check (body is null or char_length(btrim(body)) between 1 and 2000),
  number integer not null default 0 check (number >= 0),
  by_whyspace boolean not null default false,
  written_by uuid references public.profiles (id) on delete set null,
  written_at timestamptz,
  covers_at timestamptz not null default '-infinity',
  writing_until timestamptz,
  created_at timestamptz not null default now(),
  constraint context_docs_thread_fkey foreign key (thread_id, project_id)
    references public.threads (id, project_id) on delete cascade,
  constraint context_docs_one_each unique nulls not distinct (project_id, thread_id)
);
comment on table public.context_docs is 'The context doc at the top of a thread, or of a project when it has no thread: what it''s for, where it stands and what''s still open. One for each thread and one for each project. It holds the newest version; context_versions keeps them all.';
comment on column public.context_docs.thread_id is 'The thread it''s about. Empty for the project''s own doc.';
comment on column public.context_docs.body is 'The newest text, as short plain paragraphs. Empty until someone or Whyspace writes the first version.';
comment on column public.context_docs.number is 'The newest version''s number, from 1. 0 while nothing is written.';
comment on column public.context_docs.by_whyspace is 'Whyspace wrote the newest version. Otherwise a person did, and Whyspace keeps their words when it rewrites it.';
comment on column public.context_docs.written_by is 'Who wrote the newest version, or whose sign-in asked Whyspace to write it.';
comment on column public.context_docs.covers_at is 'Every change in the thread (or for a project, every thread''s doc) up to this moment is in the text. A change after it makes the doc due for a rewrite.';
comment on column public.context_docs.writing_until is 'Whyspace is writing a new version until then, so a second ask waits instead of writing it twice.';
create index context_docs_thread_idx on public.context_docs (thread_id, project_id);
create index context_docs_written_by_idx on public.context_docs (written_by);

create table public.context_versions (
  id uuid primary key default gen_random_uuid(),
  doc_id uuid not null references public.context_docs (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  number integer not null check (number > 0),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  by_whyspace boolean not null default false,
  written_by uuid references public.profiles (id) on delete set null,
  restored_from integer check (restored_from is null or restored_from > 0),
  note text check (note is null or char_length(btrim(note)) between 1 and 200),
  covers_at timestamptz not null default '-infinity',
  written_at timestamptz not null default now(),
  unique (doc_id, number)
);
comment on table public.context_versions is 'Every version of every context doc, so any of them can be read again or brought back.';
comment on column public.context_versions.by_whyspace is 'Whyspace wrote this version. Otherwise written_by did.';
comment on column public.context_versions.written_by is 'Who wrote it, or whose sign-in asked Whyspace to write it.';
comment on column public.context_versions.restored_from is 'The older version this one brought back, when it did.';
comment on column public.context_versions.note is 'What Whyspace wrote it after, in a few words, like "2 new decisions".';
comment on column public.context_versions.covers_at is 'The changes up to this moment are in it. An edit of an older version covers only what that version did.';
create index context_versions_project_idx on public.context_versions (project_id);
create index context_versions_written_by_idx on public.context_versions (written_by);

alter table public.context_docs enable row level security;
alter table public.context_versions enable row level security;
revoke insert, update, delete, truncate on table public.context_docs from anon, authenticated;
revoke insert, update, delete, truncate on table public.context_versions from anon, authenticated;

create policy "Members read their projects' context docs" on public.context_docs
  for select to authenticated using (private.is_project_member(project_id));

create policy "Members read every version of a context doc" on public.context_versions
  for select to authenticated using (private.is_project_member(project_id));

-- Finding a doc ------------------------------------------------------------------------------

-- The doc of a thread, or of the project with no thread, made the first time it's asked for.
-- Locked until the end of the caller's transaction, so two saves take turns.
create function private.context_doc_for(p_project_id uuid, p_thread_id uuid)
returns public.context_docs
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_doc public.context_docs;
begin
  if p_thread_id is not null and not exists (
    select 1 from public.threads t where t.id = p_thread_id and t.project_id = p_project_id
  ) then
    raise exception 'That thread isn''t in this project.' using errcode = '22023';
  end if;
  insert into public.context_docs (project_id, thread_id)
  values (p_project_id, p_thread_id)
  on conflict (project_id, thread_id) do nothing;
  select * into v_doc
  from public.context_docs d
  where d.project_id = p_project_id and d.thread_id is not distinct from p_thread_id
  for update;
  return v_doc;
end;
$$;
comment on function private.context_doc_for(uuid, uuid) is 'The context doc of a thread, or of the project when there''s no thread. Made the first time it''s asked for, and locked for the rest of the transaction.';

-- Who may change a doc: people in the project, while the project and the thread are open.
create function private.check_context_change(p_project_id uuid, p_thread_id uuid)
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if not private.is_project_member(p_project_id) then
    raise exception 'Only people in this project can do that.' using errcode = '42501';
  end if;
  if exists (select 1 from public.projects p where p.id = p_project_id and p.archived_at is not null) then
    raise exception 'This project is archived. Bring it back to change it.' using errcode = '22023';
  end if;
  if p_thread_id is not null and exists (
    select 1 from public.threads t where t.id = p_thread_id and t.archived_at is not null
  ) then
    raise exception 'This thread is archived. Restore it to change it.' using errcode = '22023';
  end if;
  return v_me;
end;
$$;
comment on function private.check_context_change(uuid, uuid) is 'Answers who you are when you may change this context doc: you''re in the project, and neither it nor the thread is archived. Raises otherwise.';

-- What people save ---------------------------------------------------------------------------

-- A person's edit, or a version they bring back. p_based_on is the version they were looking at.
-- When a teammate saved a version after it, nothing is saved (PT409, which PostgREST answers as
-- 409): the app shows theirs and lets them keep their own on top. A rewrite Whyspace saved after
-- it doesn't stop them: their words win, and the doc covers only what the version they started
-- from covered, so Whyspace writes the rest back in at its next rewrite, around their words.
create function private.save_context(
  p_project_id uuid,
  p_thread_id uuid,
  p_body text,
  p_based_on integer,
  p_restored_from integer
) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.check_context_change(p_project_id, p_thread_id);
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), E'\r\n?', E'\n', 'g'));
  v_doc public.context_docs;
  v_covers timestamptz;
begin
  if v_body = '' then
    raise exception 'Write something first.' using errcode = '22023';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'Keep it under 2,000 characters.' using errcode = '22023';
  end if;
  v_doc := private.context_doc_for(p_project_id, p_thread_id);
  -- The same words make no new version.
  if v_body = v_doc.body then
    return v_doc.number;
  end if;
  if p_based_on is not null and exists (
    select 1 from public.context_versions v
    where v.doc_id = v_doc.id and v.number > p_based_on and not v.by_whyspace
  ) then
    raise exception 'Someone changed this while you were editing.' using errcode = 'PT409';
  end if;
  if p_restored_from is not null and not exists (
    select 1 from public.context_versions v where v.doc_id = v_doc.id and v.number = p_restored_from
  ) then
    raise exception 'That version isn''t here anymore.' using errcode = '22023';
  end if;
  v_covers := v_doc.covers_at;
  if p_based_on is not null and p_based_on < v_doc.number then
    select least(v.covers_at, v_doc.covers_at) into v_covers
    from public.context_versions v
    where v.doc_id = v_doc.id and v.number = p_based_on;
    v_covers := coalesce(v_covers, '-infinity');
  end if;
  insert into public.context_versions (doc_id, project_id, number, body, by_whyspace, written_by, restored_from, covers_at)
  values (v_doc.id, p_project_id, v_doc.number + 1, v_body, false, v_me, p_restored_from, v_covers);
  update public.context_docs
  set body = v_body,
      number = v_doc.number + 1,
      by_whyspace = false,
      written_by = v_me,
      written_at = now(),
      covers_at = v_covers
  where id = v_doc.id;
  return v_doc.number + 1;
end;
$$;
comment on function private.save_context(uuid, uuid, text, integer, integer) is 'Saves a person''s new version of a context doc and answers its number. p_based_on is the version they started from; p_restored_from the version they brought back.';

create function public.save_context(
  p_project_id uuid,
  p_thread_id uuid,
  p_body text,
  p_based_on integer default null,
  p_restored_from integer default null
) returns integer
language sql volatile set search_path = ''
as $$
  select private.save_context(p_project_id, p_thread_id, p_body, p_based_on, p_restored_from)
$$;
comment on function public.save_context(uuid, uuid, text, integer, integer) is 'Saves your edit of a thread''s context doc, or the project''s with no thread, as its next version. Bring an older version back by sending its text with p_restored_from.';
revoke all on function public.save_context(uuid, uuid, text, integer, integer) from public, anon;
grant execute on function public.save_context(uuid, uuid, text, integer, integer) to authenticated, service_role;

-- What Whyspace writes -----------------------------------------------------------------------
-- The duet function writes as the person whose app asked, with their sign-in. These take turns
-- through writing_until, so a doc two people open at once is written once.

create function private.context_claim(p_project_id uuid, p_thread_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_doc public.context_docs;
begin
  perform private.check_context_change(p_project_id, p_thread_id);
  v_doc := private.context_doc_for(p_project_id, p_thread_id);
  if v_doc.writing_until > now() then
    return jsonb_build_object('busy', true, 'doc_id', v_doc.id);
  end if;
  update public.context_docs set writing_until = now() + interval '90 seconds' where id = v_doc.id;
  return jsonb_build_object(
    'busy', false,
    'doc_id', v_doc.id,
    'number', v_doc.number,
    'body', v_doc.body,
    'by_whyspace', v_doc.by_whyspace,
    'written_by', v_doc.written_by,
    'written_at', v_doc.written_at,
    'covers_at', case when v_doc.covers_at = '-infinity' then null else v_doc.covers_at end
  );
end;
$$;
comment on function private.context_claim(uuid, uuid) is 'Starts a rewrite of a context doc: answers its newest version and holds it for 90 seconds, or answers busy while another rewrite holds it.';

create function public.context_claim(p_project_id uuid, p_thread_id uuid default null)
returns jsonb
language sql volatile set search_path = ''
as $$
  select private.context_claim(p_project_id, p_thread_id)
$$;
comment on function public.context_claim(uuid, uuid) is 'For the duet function: starts a rewrite of a thread''s context doc, or the project''s with no thread.';
revoke all on function public.context_claim(uuid, uuid) from public, anon;
grant execute on function public.context_claim(uuid, uuid) to authenticated, service_role;

-- Saves what Whyspace wrote, only if nobody saved a version since it read the doc: a person's
-- edit is never written over. The same words make no new version; the doc just covers more.
create function private.context_written(
  p_doc_id uuid,
  p_based_on integer,
  p_body text,
  p_covers_at timestamptz,
  p_note text
) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_doc public.context_docs;
  v_me uuid;
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), E'\r\n?', E'\n', 'g'));
  v_covers timestamptz := least(coalesce(p_covers_at, now()), now());
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 200), '');
begin
  select * into v_doc from public.context_docs d where d.id = p_doc_id for update;
  if not found then
    raise exception 'That context doc isn''t here anymore.' using errcode = '22023';
  end if;
  v_me := private.check_context_change(v_doc.project_id, v_doc.thread_id);
  if v_doc.number <> coalesce(p_based_on, -1) then
    update public.context_docs set writing_until = null where id = v_doc.id;
    return null;
  end if;
  if v_body = '' or v_body = v_doc.body then
    update public.context_docs
    set writing_until = null, covers_at = greatest(covers_at, v_covers)
    where id = v_doc.id;
    return v_doc.number;
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'A context doc is under 2,000 characters.' using errcode = '22023';
  end if;
  insert into public.context_versions (doc_id, project_id, number, body, by_whyspace, written_by, note, covers_at)
  values (v_doc.id, v_doc.project_id, v_doc.number + 1, v_body, true, v_me, v_note, v_covers);
  update public.context_docs
  set body = v_body,
      number = v_doc.number + 1,
      by_whyspace = true,
      written_by = v_me,
      written_at = now(),
      covers_at = v_covers,
      writing_until = null
  where id = v_doc.id;
  return v_doc.number + 1;
end;
$$;
comment on function private.context_written(uuid, integer, text, timestamptz, text) is 'Saves Whyspace''s rewrite of a context doc as its next version and answers its number, or null when someone saved a version since p_based_on.';

create function public.context_written(
  p_doc_id uuid,
  p_based_on integer,
  p_body text,
  p_covers_at timestamptz,
  p_note text default null
) returns integer
language sql volatile set search_path = ''
as $$
  select private.context_written(p_doc_id, p_based_on, p_body, p_covers_at, p_note)
$$;
comment on function public.context_written(uuid, integer, text, timestamptz, text) is 'For the duet function: saves what Whyspace wrote for a context doc, unless someone saved a newer version meanwhile. Saved under the name of whoever''s sign-in asked, marked as Whyspace''s; anyone in the project could edit the doc as themselves anyway.';
revoke all on function public.context_written(uuid, integer, text, timestamptz, text) from public, anon;
grant execute on function public.context_written(uuid, integer, text, timestamptz, text) to authenticated, service_role;

-- Lets go of a rewrite that couldn't finish, so the next ask doesn't wait for it.
create function private.context_release(p_doc_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.context_docs d
  set writing_until = null
  where d.id = p_doc_id and private.is_project_member(d.project_id);
end;
$$;
comment on function private.context_release(uuid) is 'Ends a rewrite of a context doc that couldn''t finish.';

create function public.context_release(p_doc_id uuid)
returns void
language sql volatile set search_path = ''
as $$
  select private.context_release(p_doc_id)
$$;
comment on function public.context_release(uuid) is 'For the duet function: ends a rewrite of a context doc that couldn''t finish.';
revoke all on function public.context_release(uuid) from public, anon;
grant execute on function public.context_release(uuid) to authenticated, service_role;

grant execute on all functions in schema private to authenticated, service_role;
