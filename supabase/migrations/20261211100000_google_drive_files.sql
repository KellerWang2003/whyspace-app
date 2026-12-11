-- Google Drive files in Whyspace (Keller, Dec 8 and Dec 11 2026, "Add Google Drive items to Whyspace").
--
-- Each person connects their own Google Drive in Settings › Connectors. Add artifact › Files from Google
-- Drive opens Google's own picker, and only the files someone picks there are open to Whyspace (Google's
-- drive.file permission: Whyspace never sees the rest of anyone's Drive, and a picked folder doesn't open
-- its files, so the picker selects every file in it instead). A picked file becomes an artifact on the
-- thread's shelf, a link to the file with a copy of its text in artifacts.body, so the team reads it in
-- Whyspace and their Bobbin can answer from it. Whyspace reads it again when someone opens its project and
-- it changed in Drive. People edit a file in Google Docs. Their Bobbin can change one too, when they ask
-- and press Make the change: through their own Google sign-in, so Drive shows them as the editor. The
-- first time someone changes a file a teammate added, Google's picker opens with that one file selected,
-- so it's theirs to change too.
--
-- * private.drive_links: each person's Google sign-in, sealed before it's saved (the drive Edge Function
--   seals it, like Granola's), so a copy of the database isn't enough to reach anyone's Drive.
-- * private.drive_grants: which files each person picked, so Whyspace knows whose sign-in can read
--   which file, and whether someone may change one as themselves.
-- * private.drive_picks: one-time codes for Google's picker, which opens on a page of its own in the
--   browser (app.whyspace.app/drive-pick): the desktop app sends people there, and the web app opens it
--   as a small window, so Google's picker never runs inside the app's own page.
-- * public.drive_files: a Drive file's place in Whyspace, beside its artifact: when it was read, when
--   it was last asked about, and when it was found deleted in Drive. Everyone in the project sees it.
-- * public.drive_access: what each person can do with a file in Drive (edit, comment, view or nothing),
--   as Whyspace last found out. Each person sees only their own.
-- * public.drive_changes: a change someone's Bobbin suggested to a file, shown under its answer with
--   Make the change and Not now. Only that person sees it.
--
-- Nothing here deletes an artifact. Whyspace writes a Drive file's name, link and text: people change the
-- file in Drive, and the app can't write over its copy.

-- Sign-ins ------------------------------------------------------------------------------------------------

create table private.drive_links (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  -- The Google account, as Google said when they signed in. Shown in Settings, and used to tell what
  -- they can do with a file shared with that address.
  account text check (account is null or char_length(account) <= 320),
  access_token text not null check (char_length(access_token) <= 8000),
  refresh_token text check (refresh_token is null or char_length(refresh_token) <= 8000),
  expires_at timestamptz,
  connected_at timestamptz not null default now(),
  -- Google stopped taking the sign-in (they removed Whyspace in their Google account): Settings asks
  -- them to reconnect.
  broken_at timestamptz
);
comment on table private.drive_links is 'Each person''s Google Drive sign-in, sealed by the drive Edge Function, which alone reads it.';
alter table private.drive_links enable row level security;
revoke all on table private.drive_links from public, anon, authenticated;

create table private.drive_grants (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  file_id text not null check (char_length(file_id) between 1 and 200),
  granted_at timestamptz not null default now(),
  primary key (profile_id, file_id)
);
comment on table private.drive_grants is 'The Drive files each person picked for Whyspace in Google''s picker. Google opens only those to Whyspace through that person''s sign-in.';
create index drive_grants_file_idx on private.drive_grants (file_id);
alter table private.drive_grants enable row level security;
revoke all on table private.drive_grants from public, anon, authenticated;

create table private.drive_picks (
  code uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  thread_id uuid references public.threads (id) on delete set null,
  -- add: files to add to the project. select: one file a teammate added, selected once so its owner's
  -- Bobbin can change it as them (artifact_id and change_id say which).
  purpose text not null check (purpose in ('add', 'select')),
  artifact_id uuid references public.artifacts (id) on delete cascade,
  change_id uuid,
  expires_at timestamptz not null default now() + interval '20 minutes',
  opened_at timestamptz,
  done_at timestamptz,
  -- What it added, for the app's toast and its Undo.
  added uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  constraint drive_picks_select_says_which check (purpose = 'add' or artifact_id is not null)
);
comment on table private.drive_picks is 'One-time codes for Google''s picker on its own page: who picks, for which project and thread, and what was added.';
create index drive_picks_profile_idx on private.drive_picks (profile_id, created_at desc);
create index drive_picks_project_idx on private.drive_picks (project_id);
create index drive_picks_thread_idx on private.drive_picks (thread_id);
create index drive_picks_artifact_idx on private.drive_picks (artifact_id);
alter table private.drive_picks enable row level security;
revoke all on table private.drive_picks from public, anon, authenticated;

-- Drive files ---------------------------------------------------------------------------------------------

create table public.drive_files (
  artifact_id uuid primary key,
  project_id uuid not null,
  -- Drive's own id for the file.
  file_id text not null check (char_length(file_id) between 1 and 200),
  mime_type text not null check (char_length(mime_type) between 1 and 200),
  added_by uuid references public.profiles (id) on delete set null,
  -- When the file last changed in Drive, as of the copy Whyspace keeps.
  modified_at timestamptz,
  -- When Whyspace last read its text.
  read_at timestamptz,
  -- When Whyspace last asked Drive about it.
  checked_at timestamptz,
  -- When Whyspace found it deleted in Drive (or in Drive's trash). Its last copy stays.
  gone_at timestamptz,
  -- Its text was longer than Whyspace keeps, so the copy stops early.
  cut boolean not null default false,
  created_at timestamptz not null default now(),
  unique (project_id, file_id),
  unique (artifact_id, project_id),
  constraint drive_files_artifact_fkey foreign key (artifact_id, project_id)
    references public.artifacts (id, project_id) on delete cascade
);
comment on table public.drive_files is 'A Google Drive file added to a project: its artifact keeps the link and a copy of its text, and this row when it was read, last asked about and found deleted. Everyone in the project sees it; only Whyspace writes it.';
comment on column public.drive_files.gone_at is 'When Whyspace found the file deleted in Drive, or in its trash. The artifact keeps the last copy Whyspace read.';
create index drive_files_added_by_idx on public.drive_files (added_by);
create index drive_files_file_idx on public.drive_files (file_id);

alter table public.drive_files enable row level security;
revoke insert, update, delete, truncate on table public.drive_files from anon, authenticated;
grant select on table public.drive_files to authenticated;

create policy "Members see Drive files" on public.drive_files
  for select to authenticated using (private.is_project_member(project_id));

create table public.drive_access (
  artifact_id uuid not null,
  project_id uuid not null,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  -- Null: Whyspace asked and couldn't tell (the file is shared with a group they might be in, or they
  -- can't see who it's shared with), so it asks again later.
  access text check (access is null or access in ('edit', 'comment', 'view', 'none')),
  -- Google said so for their own sign-in. Otherwise Whyspace read it from who the file is shared with.
  exact boolean not null default false,
  checked_at timestamptz not null default now(),
  primary key (artifact_id, profile_id),
  constraint drive_access_file_fkey foreign key (artifact_id, project_id)
    references public.drive_files (artifact_id, project_id) on delete cascade
);
comment on table public.drive_access is 'What each person can do with a Drive file in Drive, as Whyspace last found out: edit, comment, view, none, or null when it couldn''t tell. Each person sees only their own.';
create index drive_access_profile_idx on public.drive_access (profile_id);
create index drive_access_project_idx on public.drive_access (project_id);

alter table public.drive_access enable row level security;
revoke insert, update, delete, truncate on table public.drive_access from anon, authenticated;
grant select on table public.drive_access to authenticated;

create policy "You see your own Drive access" on public.drive_access
  for select to authenticated
  using (profile_id = (select private.my_profile_id()) and private.is_project_member(project_id));

create table public.drive_changes (
  id uuid primary key default gen_random_uuid(),
  -- Bobbin's answer it was suggested in.
  message_id uuid not null references public.duet_messages (id) on delete cascade,
  artifact_id uuid not null,
  project_id uuid not null,
  proposed_by uuid not null references public.profiles (id) on delete cascade,
  -- add_after: the new text goes after `passage`. replace: it takes `passage`'s place. add_at_end: it
  -- goes at the end. add_rows: `rows` go at the end of `sheet`, in a spreadsheet.
  how text not null check (how in ('add_after', 'replace', 'add_at_end', 'add_rows')),
  passage text check (passage is null or char_length(passage) between 1 and 4000),
  body text check (body is null or char_length(body) between 1 and 20000),
  rows jsonb check (rows is null or (jsonb_typeof(rows) = 'array' and jsonb_array_length(rows) between 1 and 200)),
  sheet text check (sheet is null or char_length(sheet) between 1 and 200),
  summary text not null check (char_length(btrim(summary)) between 1 and 200),
  state text not null default 'proposed' check (state in ('proposed', 'made', 'dismissed', 'failed')),
  problem text check (problem is null or char_length(problem) <= 300),
  made_at timestamptz,
  created_at timestamptz not null default now(),
  constraint drive_changes_says_what check (
    (how = 'add_rows' and rows is not null)
    or (how in ('add_after', 'replace') and passage is not null and body is not null)
    or (how = 'add_at_end' and body is not null)
  ),
  constraint drive_changes_artifact_fkey foreign key (artifact_id, project_id)
    references public.artifacts (id, project_id) on delete cascade
);
comment on table public.drive_changes is 'A change someone''s Bobbin suggested to a Drive file they asked it to change, shown under its answer with Make the change and Not now. Nothing changes in Drive until they press it. Only they see it.';
create index drive_changes_message_idx on public.drive_changes (message_id);
create index drive_changes_artifact_idx on public.drive_changes (artifact_id, project_id);
create index drive_changes_project_idx on public.drive_changes (project_id);
create index drive_changes_proposed_by_idx on public.drive_changes (proposed_by, created_at desc);

alter table public.drive_changes enable row level security;
revoke insert, update, delete, truncate on table public.drive_changes from anon, authenticated;
grant select on table public.drive_changes to authenticated;

create policy "You see your Bobbin's changes" on public.drive_changes
  for select to authenticated using (proposed_by = (select private.my_profile_id()));

-- A Drive file's name, link and text are Drive's ----------------------------------------------------------

-- The app can move a Drive file's artifact to another thread, star it, archive and restore it, but its
-- name, link and text come from Drive, so only Whyspace writes them: the drive_* functions below say so
-- for their own transaction (whyspace.drive_read). Anything else that comes through the API, the app or an
-- AI tool, is turned away. Changes by hand in Supabase's SQL editor don't come through the API.
create function private.check_drive_artifact() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (new.url is distinct from old.url
      or new.body is distinct from old.body
      or new.name is distinct from old.name
      or new.source is distinct from old.source
      or new.kind is distinct from old.kind
      or new.file_path is distinct from old.file_path)
     and coalesce(current_setting('whyspace.drive_read', true), '') <> 'on'
     and coalesce(current_setting('request.jwt.claims', true), '') <> ''
     and exists (select 1 from public.drive_files f where f.artifact_id = old.id) then
    raise exception 'This file lives in Google Drive. Change it there.' using errcode = '22023';
  end if;
  return new;
end;
$$;
comment on function private.check_drive_artifact() is 'Keeps a Drive file''s name, link and text as Whyspace read them from Drive: the app and AI tools can''t write over them.';

create trigger artifacts_drive_guard before update on public.artifacts
  for each row execute function private.check_drive_artifact();

-- For Settings ------------------------------------------------------------------------------------------

create function private.my_drive() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'account', l.account,
    'connected_at', l.connected_at,
    'broken', l.broken_at is not null,
    'added', (
      select count(*)
      from public.drive_files f
      join public.artifacts a on a.id = f.artifact_id
      where f.added_by = l.profile_id and a.archived_at is null
    )
  )
  from private.drive_links l
  where l.profile_id = private.my_profile_id()
$$;
revoke all on function private.my_drive() from public, anon;
grant execute on function private.my_drive() to authenticated, service_role;

create function public.my_drive() returns jsonb
language sql stable set search_path = ''
as $$
  select private.my_drive()
$$;
comment on function public.my_drive() is 'Your Google Drive connection for Settings › Connectors: the Google account, when you connected, whether Google stopped taking it, and how many files you added. Nothing when you haven''t connected.';
revoke all on function public.my_drive() from public, anon;
grant execute on function public.my_drive() to authenticated, service_role;

-- Not now on a change your Bobbin suggested. It stays in the chat as not made.
create function private.dismiss_drive_change(p_change_id uuid) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_done integer;
begin
  update public.drive_changes
  set state = 'dismissed'
  where id = p_change_id
    and proposed_by = private.my_profile_id()
    and state in ('proposed', 'failed');
  get diagnostics v_done = row_count;
  return v_done > 0;
end;
$$;
revoke all on function private.dismiss_drive_change(uuid) from public, anon;
grant execute on function private.dismiss_drive_change(uuid) to authenticated, service_role;

create function public.dismiss_drive_change(p_change_id uuid) returns boolean
language sql volatile set search_path = ''
as $$
  select private.dismiss_drive_change(p_change_id)
$$;
comment on function public.dismiss_drive_change(uuid) is 'Not now, on a change your Bobbin suggested to a Drive file: nothing changes in Drive, and the card says so.';
revoke all on function public.dismiss_drive_change(uuid) from public, anon;
grant execute on function public.dismiss_drive_change(uuid) to authenticated, service_role;

-- For the drive Edge Function only --------------------------------------------------------------------------

create function public.drive_connect(
  p_profile uuid,
  p_account text,
  p_access_token text,
  p_refresh_token text,
  p_expires_at timestamptz
) returns void
language sql volatile security definer set search_path = ''
as $$
  insert into private.drive_links (profile_id, account, access_token, refresh_token, expires_at)
  values (p_profile, nullif(lower(left(btrim(coalesce(p_account, '')), 320)), ''), p_access_token,
          p_refresh_token, p_expires_at)
  on conflict (profile_id) do update set
    account = coalesce(excluded.account, private.drive_links.account),
    access_token = excluded.access_token,
    refresh_token = coalesce(excluded.refresh_token, private.drive_links.refresh_token),
    expires_at = excluded.expires_at,
    connected_at = now(),
    broken_at = null
$$;
comment on function public.drive_connect(uuid, text, text, text, timestamptz) is 'Saves someone''s Google Drive sign-in after they signed in at Google. For the drive Edge Function.';

create function public.drive_tokens(p_profile uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'account', l.account,
    'access_token', l.access_token,
    'refresh_token', l.refresh_token,
    'expires_at', l.expires_at,
    'broken', l.broken_at is not null
  )
  from private.drive_links l
  where l.profile_id = p_profile
$$;
comment on function public.drive_tokens(uuid) is 'Someone''s Google Drive sign-in, sealed. For the drive Edge Function.';

create function public.drive_tokens_saved(
  p_profile uuid,
  p_access_token text,
  p_refresh_token text,
  p_expires_at timestamptz
) returns void
language sql volatile security definer set search_path = ''
as $$
  update private.drive_links
  set access_token = p_access_token,
      refresh_token = coalesce(p_refresh_token, refresh_token),
      expires_at = p_expires_at
  where profile_id = p_profile
$$;
comment on function public.drive_tokens_saved(uuid, text, text, timestamptz) is 'Saves a renewed Google Drive sign-in. For the drive Edge Function.';

create function public.drive_broken(p_profile uuid) returns void
language sql volatile security definer set search_path = ''
as $$
  update private.drive_links set broken_at = coalesce(broken_at, now()) where profile_id = p_profile
$$;
comment on function public.drive_broken(uuid) is 'Google stopped taking someone''s Drive sign-in, so Settings asks them to reconnect. For the drive Edge Function.';

-- Disconnect: Whyspace forgets the sign-in and the files it opened through it. Files they added stay as
-- they were last read, and teammates who picked them keep reading them.
create function public.drive_disconnected(p_profile uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  delete from private.drive_links where profile_id = p_profile;
  delete from private.drive_grants where profile_id = p_profile;
  delete from private.drive_picks where profile_id = p_profile and done_at is null;
  delete from public.drive_access where profile_id = p_profile;
end;
$$;
comment on function public.drive_disconnected(uuid) is 'Forgets someone''s Google Drive sign-in and the files it opened. For the drive Edge Function, after it told Google.';

create function public.drive_grant_saved(p_profile uuid, p_file_id text) returns void
language sql volatile security definer set search_path = ''
as $$
  insert into private.drive_grants (profile_id, file_id) values (p_profile, p_file_id)
  on conflict (profile_id, file_id) do update set granted_at = now()
$$;
comment on function public.drive_grant_saved(uuid, text) is 'Someone picked a Drive file in Google''s picker, so Google opened it to Whyspace through their sign-in. For the drive Edge Function.';

create function public.drive_grant_gone(p_profile uuid, p_file_id text) returns void
language sql volatile security definer set search_path = ''
as $$
  delete from private.drive_grants where profile_id = p_profile and file_id = p_file_id
$$;
comment on function public.drive_grant_gone(uuid, text) is 'Drive no longer opens a file to Whyspace through someone''s sign-in. For the drive Edge Function.';

-- A one-time code for Google's picker on its own page. Twenty an hour for each person at most.
create function public.drive_pick_start(
  p_profile uuid,
  p_project_id uuid,
  p_thread_id uuid default null,
  p_purpose text default 'add',
  p_artifact_id uuid default null,
  p_change_id uuid default null
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_code uuid;
begin
  if p_purpose not in ('add', 'select') then
    raise exception 'Unknown purpose.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.projects p
    where p.id = p_project_id and p.archived_at is null and private.in_project(p.id, p_profile)
  ) then
    raise exception 'That project isn''t one of yours.' using errcode = '42501';
  end if;
  if p_thread_id is not null and not exists (
    select 1 from public.threads t
    where t.id = p_thread_id and t.project_id = p_project_id and t.archived_at is null
  ) then
    raise exception 'That thread isn''t in this project.' using errcode = '22023';
  end if;
  if p_purpose = 'select' and not exists (
    select 1 from public.drive_files f where f.artifact_id = p_artifact_id and f.project_id = p_project_id
  ) then
    raise exception 'That file isn''t in this project.' using errcode = 'P0002';
  end if;
  if (select count(*) from private.drive_picks k
      where k.profile_id = p_profile and k.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'That''s a lot of picking. Try again in a little while.' using errcode = '54000';
  end if;
  delete from private.drive_picks where expires_at < now() - interval '1 day';
  insert into private.drive_picks (profile_id, project_id, thread_id, purpose, artifact_id, change_id)
  values (p_profile, p_project_id, p_thread_id, p_purpose,
          case when p_purpose = 'select' then p_artifact_id end,
          case when p_purpose = 'select' then p_change_id end)
  returning code into v_code;
  return v_code;
end;
$$;
comment on function public.drive_pick_start(uuid, uuid, uuid, text, uuid, uuid) is 'A one-time code for Google''s picker on its own page, for one person and project. For the drive Edge Function.';

-- What a code is for, while it's good: who picks, where, and the file to select once. The picker's page
-- opens it; opening it again (a reload) works until it's done.
create function public.drive_pick_open(p_code uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_pick private.drive_picks;
begin
  select * into v_pick from private.drive_picks k where k.code = p_code for update;
  if not found or v_pick.expires_at < now() then
    return jsonb_build_object('pick', 'expired');
  end if;
  if v_pick.done_at is not null then
    return jsonb_build_object('pick', 'done');
  end if;
  update private.drive_picks set opened_at = coalesce(opened_at, now()) where code = p_code;
  return jsonb_strip_nulls(jsonb_build_object(
    'pick', 'open',
    'profile_id', v_pick.profile_id,
    'project_id', v_pick.project_id,
    'project', (select p.name from public.projects p where p.id = v_pick.project_id),
    'thread_id', v_pick.thread_id,
    'thread', (select t.name from public.threads t where t.id = v_pick.thread_id),
    'purpose', v_pick.purpose,
    'artifact_id', v_pick.artifact_id,
    'file_id', (select f.file_id from public.drive_files f where f.artifact_id = v_pick.artifact_id),
    'name', (select a.name from public.artifacts a where a.id = v_pick.artifact_id),
    'change_id', v_pick.change_id
  ));
end;
$$;
comment on function public.drive_pick_open(uuid) is 'What a picker code is for while it''s good. For the drive Edge Function.';

create function public.drive_pick_done(p_code uuid, p_added uuid[]) returns void
language sql volatile security definer set search_path = ''
as $$
  update private.drive_picks
  set done_at = now(), added = coalesce(p_added, '{}')
  where code = p_code and done_at is null
$$;
comment on function public.drive_pick_done(uuid, uuid[]) is 'A picker code is used: what it added. For the drive Edge Function.';

-- What a pick did, for the app of the person who started it (the desktop app, once the browser hands
-- back, and the web app, once the picker's window closes).
create function public.drive_pick_result(p_profile uuid, p_code uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'done', k.done_at is not null,
    'purpose', k.purpose,
    'project_id', k.project_id,
    'thread_id', k.thread_id,
    'artifact_id', k.artifact_id,
    'change_id', k.change_id,
    'added', to_jsonb(k.added)
  ))
  from private.drive_picks k
  where k.code = p_code and k.profile_id = p_profile
$$;
comment on function public.drive_pick_result(uuid, uuid) is 'What a pick did, for the person who started it. For the drive Edge Function.';

-- Adds a file someone picked to a project: its artifact (a link to the file; Whyspace reads its text right
-- after, so it shows as Reading until then), its place in Drive, their grant and what they can do with it.
-- A file already in the project is found instead, and restored to the thread if it was archived. A link to
-- the same file someone saved before becomes the Drive file, so it isn't on the shelf twice.
create function public.drive_file_added(
  p_profile uuid,
  p_project_id uuid,
  p_thread_id uuid,
  p_file_id text,
  p_name text,
  p_mime_type text,
  p_kind text,
  p_source text,
  p_url text,
  p_modified_at timestamptz,
  p_access text
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_name text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 120);
  v_found public.drive_files;
  v_artifact uuid;
  v_archived timestamptz;
  v_again boolean := false;
begin
  if not exists (
    select 1 from public.projects p
    where p.id = p_project_id and p.archived_at is null and private.in_project(p.id, p_profile)
  ) then
    raise exception 'That project isn''t one of yours.' using errcode = '42501';
  end if;
  if p_thread_id is not null and not exists (
    select 1 from public.threads t
    where t.id = p_thread_id and t.project_id = p_project_id and t.archived_at is null
  ) then
    raise exception 'That thread isn''t in this project.' using errcode = '22023';
  end if;
  -- Drive's ids are letters, digits, - and _.
  if coalesce(p_file_id, '') !~ '^[A-Za-z0-9_-]{1,200}$' then
    raise exception 'That isn''t a Drive file.' using errcode = '22023';
  end if;
  if coalesce(p_url, '') !~ '^https://(docs|drive)\.google\.com/' or char_length(p_url) > 2000 then
    raise exception 'That isn''t a link to Google Drive.' using errcode = '22023';
  end if;
  if p_source is null or p_source not in ('Google Docs', 'Google Sheets', 'Google Slides', 'Google Drive') then
    raise exception 'That isn''t a Drive file.' using errcode = '22023';
  end if;
  if p_kind is null or p_kind not in ('doc', 'sheet', 'design', 'video') then
    raise exception 'Unknown kind.' using errcode = '22023';
  end if;
  if p_access is null or p_access not in ('edit', 'comment', 'view', 'none') then
    raise exception 'Unknown access.' using errcode = '22023';
  end if;
  if v_name = '' then
    v_name := 'Untitled';
  end if;

  -- One add at a time for each project, so the same file picked twice at once is found the second time.
  perform pg_advisory_xact_lock(hashtextextended('drive_add:' || p_project_id::text, 0));
  perform set_config('whyspace.drive_read', 'on', true);

  select * into v_found from public.drive_files f
  where f.project_id = p_project_id and f.file_id = p_file_id;
  if found then
    v_artifact := v_found.artifact_id;
    v_again := true;
    select a.archived_at into v_archived from public.artifacts a where a.id = v_artifact;
    if v_archived is not null then
      update public.artifacts
      set archived_at = null, thread_id = p_thread_id
      where id = v_artifact;
      v_again := false;
    end if;
  else
    select a.id into v_artifact
    from public.artifacts a
    where a.project_id = p_project_id
      and a.archived_at is null
      and a.file_path is null
      and a.url ~ ('^https://(docs|drive)\.google\.com/.*/d/' || p_file_id || '([/?#]|$)')
    order by a.updated_at desc
    limit 1;
    if v_artifact is not null then
      update public.artifacts
      set name = v_name, kind = p_kind::public.artifact_kind, source = p_source, url = p_url, body = null,
          location = null
      where id = v_artifact;
      v_again := true;
    else
      insert into public.artifacts (project_id, thread_id, name, kind, source, url, owner_id, added_by)
      values (p_project_id, p_thread_id, v_name, p_kind::public.artifact_kind, p_source, p_url, p_profile,
              p_profile)
      returning id into v_artifact;
    end if;
    insert into public.drive_files (artifact_id, project_id, file_id, mime_type, added_by, modified_at,
                                    checked_at)
    values (v_artifact, p_project_id, p_file_id, left(p_mime_type, 200), p_profile, p_modified_at, now());
  end if;

  insert into private.drive_grants (profile_id, file_id) values (p_profile, p_file_id)
  on conflict (profile_id, file_id) do update set granted_at = now();
  insert into public.drive_access (artifact_id, project_id, profile_id, access, exact, checked_at)
  values (v_artifact, p_project_id, p_profile, p_access, true, now())
  on conflict (artifact_id, profile_id) do update set
    access = excluded.access, exact = true, checked_at = now();
  perform private.note_work(p_project_id, p_profile, null);

  perform set_config('whyspace.drive_read', '', true);
  return jsonb_build_object('artifact_id', v_artifact, 'again', v_again);
end;
$$;
comment on function public.drive_file_added(uuid, uuid, uuid, text, text, text, text, text, text, timestamptz, text) is 'Adds a Drive file someone picked to a project as an artifact, or finds it there already. Its text is read right after. For the drive Edge Function.';

-- What the drive function needs to look at a project's Drive files for someone: their addresses, each
-- file, and who in the project picked it (them first, then whoever added it), so it reads through a
-- sign-in Google opened the file to.
create function public.drive_files_due(p_profile uuid, p_project_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when private.in_project(p_project_id, p_profile) then jsonb_build_object(
    'me', (
      select jsonb_build_object(
        'email', pr.email,
        'google', l.account,
        'linked', l.profile_id is not null and l.broken_at is null
      )
      from public.profiles pr
      left join private.drive_links l on l.profile_id = pr.id
      where pr.id = p_profile
    ),
    'files', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'artifact_id', f.artifact_id,
               'file_id', f.file_id,
               'mime_type', f.mime_type,
               'name', a.name,
               'modified_at', f.modified_at,
               'read_at', f.read_at,
               'checked_at', f.checked_at,
               'gone_at', f.gone_at,
               'mine_checked_at', (
                 select x.checked_at from public.drive_access x
                 where x.artifact_id = f.artifact_id and x.profile_id = p_profile
               ),
               'holders', coalesce((
                 select jsonb_agg(g.profile_id order by (g.profile_id = p_profile) desc,
                                  (g.profile_id = f.added_by) desc, g.granted_at)
                 from private.drive_grants g
                 join private.drive_links l on l.profile_id = g.profile_id and l.broken_at is null
                 where g.file_id = f.file_id and private.in_project(f.project_id, g.profile_id)
               ), '[]'::jsonb)
             )) order by a.created_at, a.id)
      from public.drive_files f
      join public.artifacts a on a.id = f.artifact_id
      where f.project_id = p_project_id and a.archived_at is null
    ), '[]'::jsonb)
  ) end
$$;
comment on function public.drive_files_due(uuid, uuid) is 'A project''s Drive files as the drive Edge Function looks at them for someone: their addresses, and who picked each file. Nothing when they aren''t in the project.';

-- A file read again: its name, link and text as Drive has them now. The artifact changes (and shows as
-- changed) only when something did.
create function public.drive_file_read(
  p_artifact_id uuid,
  p_name text,
  p_url text,
  p_body text,
  p_modified_at timestamptz,
  p_cut boolean
) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_name text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 120);
  v_body text := nullif(left(coalesce(p_body, ''), 200000), '');
begin
  if not exists (select 1 from public.drive_files f where f.artifact_id = p_artifact_id) then
    return;
  end if;
  perform set_config('whyspace.drive_read', 'on', true);
  update public.artifacts a
  set name = case when v_name = '' then a.name else v_name end,
      url = case when p_url ~ '^https://(docs|drive)\.google\.com/' then p_url else a.url end,
      body = v_body
  where a.id = p_artifact_id
    and (a.body is distinct from v_body
         or (v_name <> '' and a.name is distinct from v_name)
         or (p_url ~ '^https://(docs|drive)\.google\.com/' and a.url is distinct from p_url));
  perform set_config('whyspace.drive_read', '', true);
  update public.drive_files
  set modified_at = p_modified_at, read_at = now(), checked_at = now(), gone_at = null,
      cut = coalesce(p_cut, false)
  where artifact_id = p_artifact_id;
end;
$$;
comment on function public.drive_file_read(uuid, text, text, text, timestamptz, boolean) is 'Saves a Drive file''s name, link and text as Drive has them now. For the drive Edge Function.';

-- A file asked about: the same as last read, or deleted in Drive.
create function public.drive_file_checked(p_artifact_id uuid, p_state text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_state not in ('same', 'gone') then
    raise exception 'Unknown state.' using errcode = '22023';
  end if;
  update public.drive_files
  set checked_at = now(),
      gone_at = case when p_state = 'gone' then coalesce(gone_at, now()) end
  where artifact_id = p_artifact_id;
end;
$$;
comment on function public.drive_file_checked(uuid, text) is 'Saves that Whyspace asked Drive about a file: the same as last read, or deleted. For the drive Edge Function.';

create function public.drive_access_saved(p_profile uuid, p_artifact_id uuid, p_access text, p_exact boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_access is not null and p_access not in ('edit', 'comment', 'view', 'none') then
    raise exception 'Unknown access.' using errcode = '22023';
  end if;
  insert into public.drive_access (artifact_id, project_id, profile_id, access, exact, checked_at)
  select f.artifact_id, f.project_id, p_profile, p_access, coalesce(p_exact, false), now()
  from public.drive_files f
  where f.artifact_id = p_artifact_id and private.in_project(f.project_id, p_profile)
  on conflict (artifact_id, profile_id) do update set
    access = excluded.access, exact = excluded.exact, checked_at = now();
end;
$$;
comment on function public.drive_access_saved(uuid, uuid, text, boolean) is 'Saves what someone can do with a Drive file in Drive, or null when Whyspace couldn''t tell. For the drive Edge Function.';

-- A change someone's Bobbin suggested, for them to make: what it says, the file, and its copy now.
create function public.drive_change_for(p_profile uuid, p_change_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', c.id,
    'state', c.state,
    'how', c.how,
    'passage', c.passage,
    'body', c.body,
    'rows', c.rows,
    'sheet', c.sheet,
    'summary', c.summary,
    'artifact_id', c.artifact_id,
    'project_id', c.project_id,
    'file_id', f.file_id,
    'mime_type', f.mime_type,
    'name', a.name,
    'url', a.url,
    'gone', f.gone_at is not null,
    'archived', a.archived_at is not null,
    'granted', exists (
      select 1 from private.drive_grants g where g.profile_id = p_profile and g.file_id = f.file_id
    )
  ))
  from public.drive_changes c
  join public.drive_files f on f.artifact_id = c.artifact_id
  join public.artifacts a on a.id = c.artifact_id
  where c.id = p_change_id and c.proposed_by = p_profile and private.in_project(c.project_id, p_profile)
$$;
comment on function public.drive_change_for(uuid, uuid) is 'A change someone''s Bobbin suggested to a Drive file, for them to make. For the drive Edge Function.';

create function public.drive_change_done(p_profile uuid, p_change_id uuid, p_state text, p_problem text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_state not in ('made', 'failed') then
    raise exception 'Unknown state.' using errcode = '22023';
  end if;
  update public.drive_changes
  set state = p_state,
      made_at = case when p_state = 'made' then now() end,
      problem = case when p_state = 'failed' then left(btrim(coalesce(p_problem, '')), 300) end
  where id = p_change_id and proposed_by = p_profile and state in ('proposed', 'failed');
end;
$$;
comment on function public.drive_change_done(uuid, uuid, text, text) is 'Saves that a change was made in Drive, or why it couldn''t be. For the drive Edge Function.';

revoke all on function public.drive_connect(uuid, text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.drive_tokens(uuid) from public, anon, authenticated;
revoke all on function public.drive_tokens_saved(uuid, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.drive_broken(uuid) from public, anon, authenticated;
revoke all on function public.drive_disconnected(uuid) from public, anon, authenticated;
revoke all on function public.drive_grant_saved(uuid, text) from public, anon, authenticated;
revoke all on function public.drive_grant_gone(uuid, text) from public, anon, authenticated;
revoke all on function public.drive_pick_start(uuid, uuid, uuid, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.drive_pick_open(uuid) from public, anon, authenticated;
revoke all on function public.drive_pick_done(uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.drive_pick_result(uuid, uuid) from public, anon, authenticated;
revoke all on function public.drive_file_added(uuid, uuid, uuid, text, text, text, text, text, text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.drive_files_due(uuid, uuid) from public, anon, authenticated;
revoke all on function public.drive_file_read(uuid, text, text, text, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.drive_file_checked(uuid, text) from public, anon, authenticated;
revoke all on function public.drive_access_saved(uuid, uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.drive_change_for(uuid, uuid) from public, anon, authenticated;
revoke all on function public.drive_change_done(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.drive_connect(uuid, text, text, text, timestamptz) to service_role;
grant execute on function public.drive_tokens(uuid) to service_role;
grant execute on function public.drive_tokens_saved(uuid, text, text, timestamptz) to service_role;
grant execute on function public.drive_broken(uuid) to service_role;
grant execute on function public.drive_disconnected(uuid) to service_role;
grant execute on function public.drive_grant_saved(uuid, text) to service_role;
grant execute on function public.drive_grant_gone(uuid, text) to service_role;
grant execute on function public.drive_pick_start(uuid, uuid, uuid, text, uuid, uuid) to service_role;
grant execute on function public.drive_pick_open(uuid) to service_role;
grant execute on function public.drive_pick_done(uuid, uuid[]) to service_role;
grant execute on function public.drive_pick_result(uuid, uuid) to service_role;
grant execute on function public.drive_file_added(uuid, uuid, uuid, text, text, text, text, text, text, timestamptz, text) to service_role;
grant execute on function public.drive_files_due(uuid, uuid) to service_role;
grant execute on function public.drive_file_read(uuid, text, text, text, timestamptz, boolean) to service_role;
grant execute on function public.drive_file_checked(uuid, text) to service_role;
grant execute on function public.drive_access_saved(uuid, uuid, text, boolean) to service_role;
grant execute on function public.drive_change_for(uuid, uuid) to service_role;
grant execute on function public.drive_change_done(uuid, uuid, text, text) to service_role;

-- What your Bobbin reads ----------------------------------------------------------------------------------

-- The Drive files in a workspace you can see, with what you can do with each in Drive, so your Bobbin
-- knows which it can open (their copies) and which it may suggest changing.
create function public.duet_drive_files(p_workspace_id uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'id', f.artifact_id,
           'mime_type', f.mime_type,
           'read_at', f.read_at,
           'gone', case when f.gone_at is not null then true end,
           'cut', case when f.cut then true end,
           'has_text', a.body is not null,
           'access', x.access
         )) order by a.created_at, a.id), '[]'::jsonb)
  from public.drive_files f
  join public.artifacts a on a.id = f.artifact_id
  join public.projects p on p.id = f.project_id
  left join public.drive_access x on x.artifact_id = f.artifact_id and x.profile_id = private.my_profile_id()
  where p.workspace_id = p_workspace_id and a.archived_at is null
$$;
comment on function public.duet_drive_files(uuid) is 'The Drive files in a workspace someone can see, with what they can do with each in Drive. For their Bobbin.';
revoke all on function public.duet_drive_files(uuid) from public, anon;
grant execute on function public.duet_drive_files(uuid) to authenticated, service_role;

-- One Drive file's copy, as your Bobbin opens it.
create function public.duet_drive_copy(p_artifact_id uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', a.id,
    'name', a.name,
    'lives_in', a.source,
    'text', a.body,
    'read_at', f.read_at,
    'gone', case when f.gone_at is not null then true end,
    'cut', case when f.cut then true end,
    'access', (
      select x.access from public.drive_access x
      where x.artifact_id = f.artifact_id and x.profile_id = private.my_profile_id()
    )
  ))
  from public.drive_files f
  join public.artifacts a on a.id = f.artifact_id
  where f.artifact_id = p_artifact_id and a.archived_at is null
$$;
comment on function public.duet_drive_copy(uuid) is 'A Drive file''s name and the copy of its text Whyspace keeps, as someone''s Bobbin opens it. Nothing when they can''t see it.';
revoke all on function public.duet_drive_copy(uuid) from public, anon;
grant execute on function public.duet_drive_copy(uuid) to authenticated, service_role;

-- Saves a change your Bobbin suggested, under the answer it was suggested in. Only Bobbin saves it. One
-- for a file Whyspace knows you can only view (or can't open) is saved as one that can't be made, so the
-- answer offers Request access instead.
create function private.drive_change_proposed(
  p_message_id uuid,
  p_artifact_id uuid,
  p_how text,
  p_passage text,
  p_body text,
  p_rows jsonb,
  p_sheet text,
  p_summary text,
  p_blocked text
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_project uuid;
  v_id uuid;
begin
  perform private.from_whyspace();
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if p_blocked is not null and p_blocked not in ('view_only', 'no_access') then
    raise exception 'Unknown reason.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.duet_messages m
    join public.duet_chats c on c.id = m.chat_id
    where m.id = p_message_id and m.role = 'duet' and c.profile_id = v_me
  ) then
    raise exception 'That answer isn''t yours.' using errcode = '42501';
  end if;
  select f.project_id into v_project
  from public.drive_files f
  join public.artifacts a on a.id = f.artifact_id
  where f.artifact_id = p_artifact_id and a.archived_at is null and f.gone_at is null
    and private.in_project(f.project_id, v_me);
  if v_project is null then
    raise exception 'That file isn''t one you can see.' using errcode = 'P0002';
  end if;
  insert into public.drive_changes (message_id, artifact_id, project_id, proposed_by, how, passage, body, rows,
                                    sheet, summary, state, problem)
  values (p_message_id, p_artifact_id, v_project, v_me, p_how,
          nullif(p_passage, ''), nullif(p_body, ''), p_rows, nullif(btrim(coalesce(p_sheet, '')), ''),
          left(btrim(regexp_replace(coalesce(p_summary, ''), '\s+', ' ', 'g')), 200),
          case when p_blocked is null then 'proposed' else 'failed' end, p_blocked)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function private.drive_change_proposed(uuid, uuid, text, text, text, jsonb, text, text, text) from public, anon;
grant execute on function private.drive_change_proposed(uuid, uuid, text, text, text, jsonb, text, text, text) to authenticated, service_role;

create function public.drive_change_proposed(
  p_message_id uuid,
  p_artifact_id uuid,
  p_how text,
  p_passage text default null,
  p_body text default null,
  p_rows jsonb default null,
  p_sheet text default null,
  p_summary text default null,
  p_blocked text default null
) returns uuid
language plpgsql volatile set search_path = ''
as $$
begin
  perform private.from_whyspace();
  return private.drive_change_proposed(p_message_id, p_artifact_id, p_how, p_passage, p_body, p_rows, p_sheet,
                                       p_summary, p_blocked);
end;
$$;
comment on function public.drive_change_proposed(uuid, uuid, text, text, text, jsonb, text, text, text) is 'For the duet function: saves a change someone''s Bobbin suggested to a Drive file, under its answer. Nothing changes in Drive until they press Make the change.';
revoke all on function public.drive_change_proposed(uuid, uuid, text, text, text, jsonb, text, text, text) from public, anon;
grant execute on function public.drive_change_proposed(uuid, uuid, text, text, text, jsonb, text, text, text) to authenticated, service_role;
