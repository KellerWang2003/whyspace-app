-- Checks for Google Drive files in Whyspace (the migration google_drive_files). Paste into the Supabase SQL
-- editor and run it on a database with the seed, like the other checks. It makes up people inside one
-- transaction, tries what each should and shouldn't be able to do, then throws an error on purpose so
-- everything rolls back. Every line in the error message should start with "ok".
--
-- The drive Edge Function and the duet function are played by hand: these checks call what they call, the
-- drive_* functions as the service role and the duet_drive_* ones as the person.
--
-- The people: Ana and Ben are members of Litterbox Labs. Lim has limited access to Recall only. Ana adds
-- files to Whiskr; Ben connects later and picks one of them too.

do $$
declare
  r text := '';
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  marketing uuid;
  research uuid;
  recall_thread uuid;
  a_uid uuid := gen_random_uuid();
  b_uid uuid := gen_random_uuid();
  l_uid uuid := gen_random_uuid();
  ana uuid;
  ben uuid;
  lim uuid;
  as_ana text;
  as_ben text;
  as_lim text;
  as_tool text;
  pick_code uuid;
  pick_code2 uuid;
  art_a uuid;
  art_s uuid;
  art_x uuid;
  saved_link uuid;
  chat uuid;
  msg uuid;
  ben_msg uuid;
  ch1 uuid;
  ch2 uuid;
  ch3 uuid;
  was timestamptz;
  j jsonb;
  n int;
  v text;
  a public.artifacts;
  f public.drive_files;
  c public.drive_changes;
begin
  select id into marketing from public.threads where project_id = whiskr and name = 'Marketing';
  select id into research from public.threads where project_id = whiskr and name = 'Research';
  select id into recall_thread from public.threads where project_id = recall order by created_at limit 1;

  insert into auth.users (id, email, aud, role) values
    (a_uid, 'drive.ana@test.example', 'authenticated', 'authenticated'),
    (b_uid, 'drive.ben@test.example', 'authenticated', 'authenticated'),
    (l_uid, 'drive.lim@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (a_uid, 'Ana Adds', 'drive.ana@test.example') returning id into ana;
  insert into public.profiles (user_id, name, email) values (b_uid, 'Ben Picks', 'drive.ben@test.example') returning id into ben;
  insert into public.profiles (user_id, name, email) values (l_uid, 'Lim Limited', 'drive.lim@test.example') returning id into lim;
  perform private.add_to_workspace(ws, ana, false);
  perform private.add_to_workspace(ws, ben, false);
  perform private.add_to_workspace(ws, lim, true);
  insert into public.project_members (project_id, profile_id) values (recall, lim) on conflict do nothing;
  as_ana := json_build_object('sub', a_uid, 'role', 'authenticated')::text;
  as_ben := json_build_object('sub', b_uid, 'role', 'authenticated')::text;
  as_lim := json_build_object('sub', l_uid, 'role', 'authenticated')::text;
  as_tool := json_build_object('sub', a_uid, 'role', 'authenticated', 'client_id', gen_random_uuid())::text;

  -- What the API serves -------------------------------------------------------------------------------
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where s.nspname = 'public'
    and p.proname in ('drive_connect', 'drive_tokens', 'drive_tokens_saved', 'drive_broken', 'drive_disconnected',
                      'drive_grant_saved', 'drive_grant_gone', 'drive_pick_start', 'drive_pick_open', 'drive_pick_done',
                      'drive_pick_result', 'drive_file_added', 'drive_files_due', 'drive_file_read', 'drive_file_checked',
                      'drive_access_saved', 'drive_change_for', 'drive_change_done')
    and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')
    and has_function_privilege('service_role', p.oid, 'execute');
  r := r || format(E'\n%s the drive function''s eighteen: only the service role calls them (%s of 18)', case when n = 18 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where s.nspname = 'public'
    and p.proname in ('my_drive', 'dismiss_drive_change', 'duet_drive_files', 'duet_drive_copy', 'drive_change_proposed')
    and not p.prosecdef
    and not has_function_privilege('anon', p.oid, 'execute') and has_function_privilege('authenticated', p.oid, 'execute');
  r := r || format(E'\n%s Settings, Not now and Bobbin''s three pass the call on with the caller''s rights, only to people signed in (%s of 5)',
    case when n = 5 then 'ok  ' else 'FAIL' end, n);
  r := r || format(E'\n%s nobody signed in reads a Drive sign-in, a grant or a picker code (%s, %s, %s)',
    case when not has_table_privilege('authenticated', 'private.drive_links', 'select')
              and not has_table_privilege('authenticated', 'private.drive_grants', 'select')
              and not has_table_privilege('authenticated', 'private.drive_picks', 'select') then 'ok  ' else 'FAIL' end,
    has_table_privilege('authenticated', 'private.drive_links', 'select'),
    has_table_privilege('authenticated', 'private.drive_grants', 'select'),
    has_table_privilege('authenticated', 'private.drive_picks', 'select'));
  select count(*) into n from unnest(array['public.drive_files', 'public.drive_access', 'public.drive_changes']) t
  where has_table_privilege('authenticated', t, 'select')
    and not has_table_privilege('authenticated', t, 'insert') and not has_table_privilege('authenticated', t, 'update')
    and not has_table_privilege('authenticated', t, 'delete');
  r := r || format(E'\n%s the app reads the three Drive tables and writes none of them (%s of 3)', case when n = 3 then 'ok  ' else 'FAIL' end, n);

  -- These checks save Bobbin's work, so the request carries the proof the duet Edge Function sends
  -- (only_bobbin_saves_bobbins_work).
  insert into private.duet_proofs (id, user_id)
    select '0b0bb1e5-0000-4000-8000-000000000002', u.id from auth.users u where u.id in (a_uid, b_uid, l_uid);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_tool, true);
  n := 0;
  foreach v in array array['rpc/my_drive', 'rpc/dismiss_drive_change', 'rpc/duet_drive_files', 'rpc/duet_drive_copy',
                           'rpc/drive_change_proposed', 'drive_files', 'drive_access', 'drive_changes'] loop
    begin
      perform set_config('request.path', '/' || v, true);
      perform public.check_request();
      n := n + 1;
    exception when others then
      null;
    end;
  end loop;
  r := r || format(E'\n%s an AI tool''s token reaches none of it (%s let through)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.path', '', true);

  -- Connecting (the drive function) -------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_ana, true);
  j := public.my_drive();
  r := r || format(E'\n%s before connecting, Settings shows nothing (%s)', case when j is null then 'ok  ' else 'FAIL' end, j);

  perform set_config('role', 'service_role', true);
  perform public.drive_connect(ana, '  Ana@Gmail.Example ', 'sealed-a1', 'sealed-r1', now() + interval '1 hour');
  j := public.drive_tokens(ana);
  r := r || format(E'\n%s the function reads her sign-in (%s, %s)',
    case when j ->> 'access_token' = 'sealed-a1' and j ->> 'refresh_token' = 'sealed-r1' and not (j ->> 'broken')::boolean
         then 'ok  ' else 'FAIL' end, j ->> 'access_token', j ->> 'refresh_token');
  perform public.drive_tokens_saved(ana, 'sealed-a2', null, now() + interval '1 hour');
  j := public.drive_tokens(ana);
  r := r || format(E'\n%s a renewed sign-in keeps the refresh token when Google sends none (%s, %s)',
    case when j ->> 'access_token' = 'sealed-a2' and j ->> 'refresh_token' = 'sealed-r1' then 'ok  ' else 'FAIL' end,
    j ->> 'access_token', j ->> 'refresh_token');
  perform public.drive_broken(ana);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ana, true);
  j := public.my_drive();
  r := r || format(E'\n%s Settings shows her Google account, no tokens, and asks her to reconnect once Google stops taking it (%s)',
    case when j ->> 'account' = 'ana@gmail.example' and (j ->> 'broken')::boolean and not j ? 'access_token'
              and (j ->> 'added')::int = 0 then 'ok  ' else 'FAIL' end, j);
  begin
    perform public.drive_tokens(ana);
    v := 'read';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s she can''t read her tokens herself (%s)', case when v = '42501' then 'ok  ' else 'FAIL' end, v);

  perform set_config('role', 'service_role', true);
  perform public.drive_connect(ana, null, 'sealed-a3', null, now() + interval '1 hour');
  j := public.drive_tokens(ana);
  r := r || format(E'\n%s connecting again mends it and keeps what Google didn''t send again (%s, %s, %s)',
    case when not (j ->> 'broken')::boolean and j ->> 'account' = 'ana@gmail.example' and j ->> 'refresh_token' = 'sealed-r1'
         then 'ok  ' else 'FAIL' end, j ->> 'broken', j ->> 'account', j ->> 'refresh_token');
  perform public.drive_connect(lim, 'lim@gmail.example', 'sealed-l1', 'sealed-lr', now() + interval '1 hour');

  -- Picking ---------------------------------------------------------------------------------------------
  pick_code := public.drive_pick_start(ana, whiskr, marketing);
  j := public.drive_pick_open(pick_code);
  r := r || format(E'\n%s a picker code says who picks, for which project and thread (%s, %s, %s)',
    case when j ->> 'pick' = 'open' and (j ->> 'profile_id')::uuid = ana and j ->> 'project' = 'Whiskr'
              and j ->> 'thread' = 'Marketing' and j ->> 'purpose' = 'add' then 'ok  ' else 'FAIL' end,
    j ->> 'pick', j ->> 'project', j ->> 'thread');
  j := public.drive_pick_open(pick_code);
  r := r || format(E'\n%s opening it again (a reload) still works (%s)', case when j ->> 'pick' = 'open' then 'ok  ' else 'FAIL' end, j ->> 'pick');
  begin
    perform public.drive_pick_start(lim, whiskr, null);
    v := 'started';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s Lim can''t pick for Whiskr, which he isn''t in (%s)', case when v = '42501' then 'ok  ' else 'FAIL' end, v);
  begin
    perform public.drive_pick_start(ana, whiskr, recall_thread);
    v := 'started';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s nor a thread from another project (%s)', case when v = '22023' then 'ok  ' else 'FAIL' end, v);
  begin
    perform public.drive_pick_start(ana, whiskr, null, 'select', gen_random_uuid());
    v := 'started';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s selecting once needs a Drive file in the project (%s)', case when v = 'P0002' then 'ok  ' else 'FAIL' end, v);
  perform set_config('role', 'postgres', true);
  update private.drive_picks k set expires_at = now() - interval '1 minute' where k.code = pick_code;
  perform set_config('role', 'service_role', true);
  j := public.drive_pick_open(pick_code);
  r := r || format(E'\n%s a code expires after twenty minutes (%s)', case when j ->> 'pick' = 'expired' then 'ok  ' else 'FAIL' end, j ->> 'pick');
  j := public.drive_pick_open(gen_random_uuid());
  r := r || format(E'\n%s and a made-up one never opened (%s)', case when j ->> 'pick' = 'expired' then 'ok  ' else 'FAIL' end, j ->> 'pick');
  pick_code := public.drive_pick_start(ana, whiskr, marketing);

  -- Adding ------------------------------------------------------------------------------------------------
  j := public.drive_file_added(ana, whiskr, marketing, 'fileA1', '  Interview   notes ', 'application/vnd.google-apps.document',
    'doc', 'Google Docs', 'https://docs.google.com/document/d/fileA1/edit', now() - interval '1 day', 'edit');
  art_a := (j ->> 'artifact_id')::uuid;
  select * into a from public.artifacts where id = art_a;
  select * into f from public.drive_files where artifact_id = art_a;
  r := r || format(E'\n%s a picked file becomes an artifact on the thread, a link to the file with no text yet (%s, %s, %s)',
    case when not (j ->> 'again')::boolean and a.name = 'Interview notes' and a.thread_id = marketing and a.kind = 'doc'
              and a.source = 'Google Docs' and a.url = 'https://docs.google.com/document/d/fileA1/edit' and a.body is null
              and a.added_by = ana then 'ok  ' else 'FAIL' end, a.name, a.source, a.body);
  r := r || format(E'\n%s so it shows as Reading, and Whyspace knows where it is in Drive (%s, %s, %s)',
    case when f.read_at is null and f.checked_at is not null and f.file_id = 'fileA1' and f.added_by = ana
              and f.mime_type = 'application/vnd.google-apps.document' then 'ok  ' else 'FAIL' end, f.read_at, f.file_id, f.added_by);
  perform set_config('role', 'postgres', true);
  select count(*) into n from private.drive_grants where profile_id = ana and file_id = 'fileA1';
  perform set_config('role', 'service_role', true);
  r := r || format(E'\n%s her grant is kept, and she can edit it, as Google said (%s, %s)',
    case when n = 1 and exists (select 1 from public.drive_access x where x.artifact_id = art_a and x.profile_id = ana
                                and x.access = 'edit' and x.exact) then 'ok  ' else 'FAIL' end, n,
    (select access from public.drive_access x where x.artifact_id = art_a and x.profile_id = ana));
  r := r || format(E'\n%s adding counts as working in the project (%s)',
    case when exists (select 1 from public.project_work w where w.project_id = whiskr and w.profile_id = ana)
         then 'ok  ' else 'FAIL' end, (select last_at from public.project_work w where w.project_id = whiskr and w.profile_id = ana));
  j := public.drive_file_added(ana, whiskr, research, 'fileA1', 'Interview notes', 'application/vnd.google-apps.document',
    'doc', 'Google Docs', 'https://docs.google.com/document/d/fileA1/edit', now(), 'edit');
  select count(*) into n from public.drive_files where project_id = whiskr and file_id = 'fileA1';
  r := r || format(E'\n%s the same file picked again is found, not added twice, and stays where it is (%s, %s, %s)',
    case when (j ->> 'again')::boolean and (j ->> 'artifact_id')::uuid = art_a and n = 1
              and (select thread_id from public.artifacts where id = art_a) = marketing then 'ok  ' else 'FAIL' end,
    j ->> 'again', n, (select thread_id from public.artifacts where id = art_a) = marketing);
  n := 0;
  foreach v in array array['../etc', 'https://evil.example/d/x', 'Not a source', 'kind'] loop
    begin
      if v = '../etc' then
        perform public.drive_file_added(ana, whiskr, null, v, 'x', 'text/plain', 'doc', 'Google Drive', 'https://drive.google.com/file/d/x/view', null, 'edit');
      elsif v like 'https://%' then
        perform public.drive_file_added(ana, whiskr, null, 'fileZ', 'x', 'text/plain', 'doc', 'Google Drive', v, null, 'edit');
      elsif v = 'kind' then
        perform public.drive_file_added(ana, whiskr, null, 'fileZ', 'x', 'text/plain', 'repo', 'Google Drive', 'https://drive.google.com/file/d/fileZ/view', null, 'edit');
      else
        perform public.drive_file_added(ana, whiskr, null, 'fileZ', 'x', 'text/plain', 'doc', v, 'https://drive.google.com/file/d/fileZ/view', null, 'edit');
      end if;
      n := n + 1;
    exception when others then
      if sqlstate <> '22023' then n := n + 10; end if;
    end;
  end loop;
  r := r || format(E'\n%s a made-up id, a link that isn''t Drive''s, a source or a kind that isn''t a Drive file''s are turned away (%s let through)',
    case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- A link to the same spreadsheet Ben saved by hand before.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ben, true);
  insert into public.artifacts (project_id, thread_id, name, kind, source, location, url)
  values (whiskr, research, 'Survey link', 'sheet', 'Google Sheets', 'docs.google.com',
          'https://docs.google.com/spreadsheets/d/fileS1/edit#gid=0')
  returning id into saved_link;
  perform set_config('role', 'service_role', true);
  j := public.drive_file_added(ana, whiskr, marketing, 'fileS1', 'Survey results', 'application/vnd.google-apps.spreadsheet',
    'sheet', 'Google Sheets', 'https://docs.google.com/spreadsheets/d/fileS1/edit', now() - interval '2 days', 'view');
  art_s := (j ->> 'artifact_id')::uuid;
  select * into a from public.artifacts where id = art_s;
  r := r || format(E'\n%s a link to the same file saved before becomes the Drive file, where it was, so it isn''t there twice (%s, %s, %s)',
    case when art_s = saved_link and a.name = 'Survey results' and a.thread_id = research and a.location is null
              and a.url = 'https://docs.google.com/spreadsheets/d/fileS1/edit'
              and exists (select 1 from public.drive_files x where x.artifact_id = art_s) then 'ok  ' else 'FAIL' end,
    art_s = saved_link, a.name, a.thread_id = research);

  j := public.drive_file_added(ana, whiskr, marketing, 'fileX1', 'Vet study.pdf', 'application/pdf',
    'doc', 'Google Drive', 'https://drive.google.com/file/d/fileX1/view', now() - interval '3 days', 'edit');
  art_x := (j ->> 'artifact_id')::uuid;
  perform public.drive_pick_done(pick_code, array[art_a, art_s, art_x]);
  j := public.drive_pick_result(ana, pick_code);
  r := r || format(E'\n%s her app hears what the pick added, for its toast and Undo (%s, %s)',
    case when (j ->> 'done')::boolean and jsonb_array_length(j -> 'added') = 3 and (j ->> 'thread_id')::uuid = marketing
         then 'ok  ' else 'FAIL' end, j ->> 'done', j -> 'added');
  j := public.drive_pick_result(ben, pick_code);
  r := r || format(E'\n%s Ben''s app doesn''t (%s)', case when j is null then 'ok  ' else 'FAIL' end, j);
  j := public.drive_pick_open(pick_code);
  r := r || format(E'\n%s and the code is used up (%s)', case when j ->> 'pick' = 'done' then 'ok  ' else 'FAIL' end, j ->> 'pick');

  -- Who sees what ---------------------------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.drive_files where project_id = whiskr;
  r := r || format(E'\n%s Ben, in the project, sees its three Drive files (%s)', case when n = 3 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.drive_access;
  r := r || format(E'\n%s but not what Ana can do with them (%s rows)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_lim, true);
  select count(*) into n from public.drive_files where project_id = whiskr;
  r := r || format(E'\n%s Lim sees none of Whiskr''s (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_ana, true);
  select count(*) into n from public.drive_access where profile_id = ana;
  r := r || format(E'\n%s Ana sees what she can do with each (%s of 3)', case when n = 3 then 'ok  ' else 'FAIL' end, n);
  j := public.my_drive();
  r := r || format(E'\n%s and Settings counts the files she added (%s)', case when (j ->> 'added')::int = 3 then 'ok  ' else 'FAIL' end, j ->> 'added');

  -- A Drive file's name, link and text are Drive's ------------------------------------------------------------
  perform set_config('request.jwt.claims', as_ben, true);
  n := 0;
  foreach v in array array['name', 'body', 'url', 'source'] loop
    begin
      execute format('update public.artifacts set %I = %L where id = %L', v,
        case v when 'url' then 'https://docs.google.com/document/d/other/edit' else 'Mine now' end, art_a);
      n := n + 1;
    exception when others then
      if sqlstate <> '22023' then n := n + 10; end if;
    end;
  end loop;
  r := r || format(E'\n%s the app can''t write over a Drive file''s name, text, link or source (%s let through)',
    case when n = 0 then 'ok  ' else 'FAIL' end, n);
  update public.artifacts set thread_id = research where id = art_a;
  update public.artifacts set archived_at = now() where id = art_x;
  update public.artifacts set archived_at = null where id = art_x;
  r := r || format(E'\n%s but anyone in the project moves it, archives it and restores it (%s, %s)',
    case when (select thread_id from public.artifacts where id = art_a) = research
              and (select archived_at from public.artifacts where id = art_x) is null then 'ok  ' else 'FAIL' end,
    (select thread_id from public.artifacts where id = art_a) = research, (select archived_at from public.artifacts where id = art_x));

  -- Reading ---------------------------------------------------------------------------------------------------
  perform set_config('role', 'service_role', true);
  perform public.drive_file_read(art_a, 'Interview notes', 'https://docs.google.com/document/d/fileA1/edit',
    E'# What owners told us\n\nMost want one number, not a chart.', now() - interval '1 hour', false);
  select * into a from public.artifacts where id = art_a;
  select * into f from public.drive_files where artifact_id = art_a;
  r := r || format(E'\n%s reading it keeps a copy of its text, and it''s no longer Reading (%s, %s)',
    case when a.body like '# What owners told us%' and f.read_at is not null and f.modified_at < now() - interval '59 minutes'
         then 'ok  ' else 'FAIL' end, left(a.body, 22), f.read_at);
  -- Any change to the row gives it a new place on disk (its ctid), so the same place means nothing changed.
  v := (select ctid::text from public.artifacts where id = art_a);
  was := (select updated_at from public.artifacts where id = art_a);
  perform public.drive_file_read(art_a, 'Interview notes', 'https://docs.google.com/document/d/fileA1/edit',
    E'# What owners told us\n\nMost want one number, not a chart.', now() - interval '1 hour', false);
  r := r || format(E'\n%s the same text read again leaves the artifact as it was, so it doesn''t show as changed (%s)',
    case when (select ctid::text from public.artifacts where id = art_a) = v then 'ok  ' else 'FAIL' end,
    (select ctid::text from public.artifacts where id = art_a) = v);
  v := (select ctid::text from public.artifacts where id = art_a);
  perform public.drive_file_read(art_a, 'Interview notes v2', null, E'# What owners told us\n\nTwo more interviews.', now(), true);
  select * into a from public.artifacts where id = art_a;
  select * into f from public.drive_files where artifact_id = art_a;
  r := r || format(E'\n%s new words in Drive change it, with its new name, and a long one says its copy stops early (%s, %s, %s)',
    case when (select ctid::text from public.artifacts where id = art_a) <> v and a.name = 'Interview notes v2' and a.body like '%Two more interviews.' and f.cut
              and a.url = 'https://docs.google.com/document/d/fileA1/edit' then 'ok  ' else 'FAIL' end, a.name, f.cut, (select ctid::text from public.artifacts where id = art_a) <> v);
  perform public.drive_file_read(art_x, 'Vet study.pdf', null, null, now() - interval '3 days', false);
  select * into f from public.drive_files where artifact_id = art_x;
  r := r || format(E'\n%s a file with no words Whyspace can read still stops being Reading (%s, %s)',
    case when f.read_at is not null and (select body from public.artifacts where id = art_x) is null then 'ok  ' else 'FAIL' end,
    f.read_at, (select body from public.artifacts where id = art_x));
  perform public.drive_file_checked(art_x, 'gone');
  select * into f from public.drive_files where artifact_id = art_x;
  r := r || format(E'\n%s a file deleted in Drive is marked so, and keeps its last copy (%s)',
    case when f.gone_at is not null and exists (select 1 from public.artifacts x where x.id = art_x and x.archived_at is null)
         then 'ok  ' else 'FAIL' end, f.gone_at);
  perform public.drive_file_checked(art_x, 'same');
  r := r || format(E'\n%s one found in Drive again, restored from its trash, isn''t marked deleted anymore (%s)',
    case when (select gone_at from public.drive_files where artifact_id = art_x) is null then 'ok  ' else 'FAIL' end,
    (select gone_at from public.drive_files where artifact_id = art_x));
  perform public.drive_file_checked(art_x, 'gone');
  begin
    perform public.drive_file_checked(art_x, 'lost');
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s an unknown state is turned away (%s)', case when v = '22023' then 'ok  ' else 'FAIL' end, v);

  -- Looking at a project for someone ------------------------------------------------------------------------------
  j := public.drive_files_due(ben, whiskr);
  r := r || format(E'\n%s for Ben, who hasn''t connected, each file is read through Ana''s sign-in (%s, %s)',
    case when j #>> '{me,email}' = 'drive.ben@test.example' and not (j #>> '{me,linked}')::boolean
              and jsonb_array_length(j -> 'files') = 3
              and (select bool_and(x -> 'holders' = jsonb_build_array(ana)) from jsonb_array_elements(j -> 'files') x)
         then 'ok  ' else 'FAIL' end, j -> 'me', jsonb_array_length(j -> 'files'));
  perform public.drive_connect(ben, 'ben@gmail.example', 'sealed-b1', 'sealed-br', now() + interval '1 hour');
  perform public.drive_grant_saved(ben, 'fileA1');
  j := public.drive_files_due(ben, whiskr);
  select x into j from jsonb_array_elements(j -> 'files') x where (x ->> 'artifact_id')::uuid = art_a;
  r := r || format(E'\n%s once he picked one too, his own sign-in comes first for it (%s)',
    case when j -> 'holders' = jsonb_build_array(ben, ana) then 'ok  ' else 'FAIL' end, j -> 'holders');
  j := public.drive_files_due(lim, whiskr);
  r := r || format(E'\n%s Lim gets nothing for a project he isn''t in (%s)', case when j is null then 'ok  ' else 'FAIL' end, j);
  perform public.drive_grant_saved(lim, 'fileA1');
  j := public.drive_files_due(ana, whiskr);
  select x into j from jsonb_array_elements(j -> 'files') x where (x ->> 'artifact_id')::uuid = art_a;
  r := r || format(E'\n%s and his sign-in never reads Whiskr''s files for anyone, even with a grant (%s)',
    case when not (j -> 'holders') @> jsonb_build_array(lim) then 'ok  ' else 'FAIL' end, j -> 'holders');

  perform public.drive_access_saved(ben, art_s, 'view', false);
  perform public.drive_access_saved(lim, art_s, 'edit', true);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.drive_access where artifact_id = art_s and profile_id = ben and access = 'view' and not exact;
  r := r || format(E'\n%s Ben sees he can only view the spreadsheet, as Whyspace read it from who it''s shared with (%s)',
    case when n = 1 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'service_role', true);
  select count(*) into n from public.drive_access where profile_id = lim;
  r := r || format(E'\n%s nothing is saved for Lim on a Whiskr file (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform public.drive_access_saved(ben, art_s, null, false);
  select count(*) into n from public.drive_access where artifact_id = art_s and profile_id = ben and access is null;
  r := r || format(E'\n%s when Whyspace can''t tell, it says so, and when it asked, so it asks again later (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  perform public.drive_access_saved(ben, art_s, 'view', false);

  -- What your Bobbin reads --------------------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ben, true);
  j := public.duet_drive_files(ws);
  r := r || format(E'\n%s Ben''s Bobbin lists Whiskr''s Drive files, with what he can do with each (%s, %s)',
    case when jsonb_array_length(j) = 3
              and exists (select 1 from jsonb_array_elements(j) x where (x ->> 'id')::uuid = art_s and x ->> 'access' = 'view')
              and exists (select 1 from jsonb_array_elements(j) x where (x ->> 'id')::uuid = art_x and (x ->> 'gone')::boolean)
              and exists (select 1 from jsonb_array_elements(j) x where (x ->> 'id')::uuid = art_a and (x ->> 'has_text')::boolean
                          and (x ->> 'cut')::boolean)
         then 'ok  ' else 'FAIL' end, jsonb_array_length(j), j);
  j := public.duet_drive_copy(art_a);
  r := r || format(E'\n%s and opens a file''s copy (%s, %s)',
    case when j ->> 'name' = 'Interview notes v2' and j ->> 'lives_in' = 'Google Docs' and j ->> 'text' like '%Two more%'
              and (j ->> 'cut')::boolean then 'ok  ' else 'FAIL' end, j ->> 'name', j ->> 'lives_in');
  perform set_config('request.jwt.claims', as_lim, true);
  j := public.duet_drive_files(ws);
  r := r || format(E'\n%s Lim''s Bobbin lists none of Whiskr''s, and can''t open one (%s, %s)',
    case when jsonb_array_length(j) = 0 and public.duet_drive_copy(art_a) is null then 'ok  ' else 'FAIL' end,
    jsonb_array_length(j), public.duet_drive_copy(art_a));

  -- Changes your Bobbin suggests --------------------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_ana, true);
  insert into public.duet_chats (profile_id, workspace_id) values (ana, ws) returning id into chat;
  perform set_config('role', 'postgres', true);
  insert into public.duet_messages (chat_id, role, body) values (chat, 'duet', 'Here''s what I''d add.') returning id into msg;
  insert into public.duet_chats (profile_id, workspace_id) values (ben, ws) returning id into ch3;
  insert into public.duet_messages (chat_id, role, body) values (ch3, 'duet', 'Ben''s answer.') returning id into ben_msg;
  perform set_config('role', 'authenticated', true);
  begin
    perform public.drive_change_proposed(msg, art_a, 'add_after', 'Most want one number, not a chart.', 'Two owners asked for vet sharing.', null, null, 'Add the vet finding');
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s only Bobbin saves a suggested change (%s)', case when v = '42501' then 'ok  ' else 'FAIL' end, v);
  perform set_config('request.headers', '{"x-whyspace-proof":"0b0bb1e5-0000-4000-8000-000000000002"}', true);
  ch1 := public.drive_change_proposed(msg, art_a, 'add_after', 'Most want one number, not a chart.',
    'Two owners asked for vet sharing.', null, null, '  Add the   vet finding ');
  select * into c from public.drive_changes where id = ch1;
  r := r || format(E'\n%s with the proof, it''s saved under her answer, waiting for Make the change (%s, %s)',
    case when c.state = 'proposed' and c.message_id = msg and c.proposed_by = ana and c.project_id = whiskr
              and c.summary = 'Add the vet finding' then 'ok  ' else 'FAIL' end, c.state, c.summary);
  ch2 := public.drive_change_proposed(msg, art_s, 'add_rows', null, null, '[["Mia", "Yes"]]'::jsonb, 'Sheet1',
    'Add Mia''s answer', 'view_only');
  select * into c from public.drive_changes where id = ch2;
  r := r || format(E'\n%s one for a file she can only view is saved as one that can''t be made (%s, %s)',
    case when c.state = 'failed' and c.problem = 'view_only' then 'ok  ' else 'FAIL' end, c.state, c.problem);
  n := 0;
  begin
    perform public.drive_change_proposed(ben_msg, art_a, 'add_at_end', null, 'x', null, null, 'x');
  exception when others then
    if sqlstate = '42501' then n := n + 1; end if;
  end;
  begin
    perform public.drive_change_proposed(msg, art_x, 'add_at_end', null, 'x', null, null, 'x');
  exception when others then
    if sqlstate = 'P0002' then n := n + 1; end if;
  end;
  begin
    perform public.drive_change_proposed(msg, art_a, 'replace', null, 'x', null, null, 'x');
  exception when others then
    if sqlstate = '23514' then n := n + 1; end if;
  end;
  begin
    perform public.drive_change_proposed(msg, art_a, 'add_at_end', null, 'x', null, null, 'x', 'because');
  exception when others then
    if sqlstate = '22023' then n := n + 1; end if;
  end;
  r := r || format(E'\n%s not under Ben''s answer, not on a file deleted in Drive, not without the words it goes under, not with a made-up reason (%s of 4)',
    case when n = 4 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.drive_changes;
  r := r || format(E'\n%s she sees her two (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.drive_changes;
  r := r || format(E'\n%s Ben sees none of them (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  r := r || format(E'\n%s nor can he say Not now to hers (%s)', case when not public.dismiss_drive_change(ch1) then 'ok  ' else 'FAIL' end,
    (select state from public.drive_changes where id = ch1));

  perform set_config('role', 'service_role', true);
  j := public.drive_change_for(ana, ch1);
  r := r || format(E'\n%s the function reads her change with its file, and knows she picked it (%s, %s)',
    case when j ->> 'file_id' = 'fileA1' and (j ->> 'granted')::boolean and j ->> 'how' = 'add_after'
              and j ->> 'mime_type' = 'application/vnd.google-apps.document' then 'ok  ' else 'FAIL' end, j ->> 'file_id', j ->> 'granted');
  j := public.drive_change_for(ben, ch1);
  r := r || format(E'\n%s but not as Ben (%s)', case when j is null then 'ok  ' else 'FAIL' end, j);
  perform public.drive_change_done(ana, ch1, 'failed', 'moved');
  r := r || format(E'\n%s a change that couldn''t be made says why (%s)',
    case when (select problem from public.drive_changes where id = ch1) = 'moved' then 'ok  ' else 'FAIL' end,
    (select problem from public.drive_changes where id = ch1));
  perform public.drive_change_done(ana, ch1, 'made');
  select * into c from public.drive_changes where id = ch1;
  r := r || format(E'\n%s and trying again can make it (%s, %s, %s)',
    case when c.state = 'made' and c.made_at is not null and c.problem is null then 'ok  ' else 'FAIL' end, c.state, c.made_at, c.problem);
  perform public.drive_change_done(ana, ch1, 'failed', 'again');
  r := r || format(E'\n%s once made, it stays made (%s)', case when (select state from public.drive_changes where id = ch1) = 'made' then 'ok  ' else 'FAIL' end,
    (select state from public.drive_changes where id = ch1));
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ana, true);
  v := public.dismiss_drive_change(ch2)::text;
  r := r || format(E'\n%s Not now on one that couldn''t be made puts it away, and a made one stays made (%s, %s, %s)',
    case when v = 'true' and (select state from public.drive_changes where id = ch2) = 'dismissed'
              and (select state from public.drive_changes where id = ch1) = 'made' then 'ok  ' else 'FAIL' end,
    v, (select state from public.drive_changes where id = ch2), (select state from public.drive_changes where id = ch1));
  v := public.dismiss_drive_change(ch1)::text;
  r := r || format(E'\n%s Not now does nothing to a change already made (%s, %s)',
    case when v = 'false' and (select state from public.drive_changes where id = ch1) = 'made' then 'ok  ' else 'FAIL' end,
    v, (select state from public.drive_changes where id = ch1));

  -- Selecting a teammate's file once -------------------------------------------------------------------------------
  perform set_config('role', 'service_role', true);
  pick_code2 := public.drive_pick_start(ben, whiskr, null, 'select', art_s, ch2);
  j := public.drive_pick_open(pick_code2);
  r := r || format(E'\n%s selecting once opens the picker on that one file (%s, %s)',
    case when j ->> 'purpose' = 'select' and j ->> 'file_id' = 'fileS1' and j ->> 'name' = 'Survey results'
              and (j ->> 'change_id')::uuid = ch2 then 'ok  ' else 'FAIL' end, j ->> 'file_id', j ->> 'name');

  -- Disconnecting ---------------------------------------------------------------------------------------------------
  pick_code := public.drive_pick_start(ana, whiskr, null);
  select count(*) into n from public.artifacts where project_id = whiskr and archived_at is null;
  perform public.drive_disconnected(ana);
  perform set_config('role', 'postgres', true);
  r := r || format(E'\n%s disconnecting forgets her sign-in, her grants, her open picks and what she could do (%s, %s, %s, %s)',
    case when public.drive_tokens(ana) is null
              and not exists (select 1 from private.drive_grants where profile_id = ana)
              and not exists (select 1 from private.drive_picks where profile_id = ana and done_at is null)
              and not exists (select 1 from public.drive_access where profile_id = ana) then 'ok  ' else 'FAIL' end,
    public.drive_tokens(ana) is null, (select count(*) from private.drive_grants where profile_id = ana),
    (select count(*) from private.drive_picks where profile_id = ana and done_at is null),
    (select count(*) from public.drive_access where profile_id = ana));
  perform set_config('role', 'service_role', true);
  r := r || format(E'\n%s the files she added stay, as they were last read (%s, %s)',
    case when (select count(*) from public.artifacts where project_id = whiskr and archived_at is null) = n
              and (select count(*) from public.drive_files where project_id = whiskr) = 3 then 'ok  ' else 'FAIL' end,
    (select count(*) from public.artifacts where project_id = whiskr and archived_at is null) = n,
    (select count(*) from public.drive_files where project_id = whiskr));
  j := public.drive_files_due(ben, whiskr);
  select x into j from jsonb_array_elements(j -> 'files') x where (x ->> 'artifact_id')::uuid = art_a;
  r := r || format(E'\n%s and the one Ben picked too is read through his sign-in now (%s)',
    case when j -> 'holders' = jsonb_build_array(ben) then 'ok  ' else 'FAIL' end, j -> 'holders');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ana, true);
  r := r || format(E'\n%s Settings shows Connect again (%s)', case when public.my_drive() is null then 'ok  ' else 'FAIL' end, public.my_drive());

  raise exception 'Checks done (rolled back):%', r;
end;
$$;
