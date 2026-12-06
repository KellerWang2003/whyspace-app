-- Checks for adding, archiving and restoring threads (the migration ai_tools_create_and_archive_threads).
-- Paste into the Supabase SQL editor and run it on a database with the seed, after that
-- migration. Like the other check files, it makes up people and tools inside one
-- transaction, tries what each should and shouldn't be able to do, then throws an error on
-- purpose so everything rolls back.
-- Read the results in that error message: every line should start with "ok".
--
-- Each API request is its own transaction, so between requests these checks switch the
-- connector's pass off again by hand (the "new request" lines).

do $$
declare
  r text := '';
  m_uid uuid := gen_random_uuid();   -- a member of Litterbox Labs
  l_uid uuid := gen_random_uuid();   -- someone with limited access, in Whiskr only
  m_profile uuid;
  l_profile uuid;
  claude uuid := gen_random_uuid();
  chatgpt uuid := gen_random_uuid();
  -- From the seed
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  labs uuid := (select workspace_id from public.projects where name = 'Whiskr');
  recall_thread uuid := (select id from public.threads where project_id = (select id from public.projects where name = 'Recall') order by position limit 1);
  -- Made during the checks
  as_member text;
  as_claude text;
  as_chatgpt text;
  as_limited_claude text;
  j jsonb;
  made uuid;
  lees uuid;
  n int;
  v text;
  before_max int;
begin
  -- Made-up accounts, tools and connections, only inside this transaction.
  insert into auth.users (id, email) values
    (m_uid, 'threads.member@test.example'), (l_uid, 'threads.limited@test.example');
  insert into public.profiles (user_id, name, email) values (m_uid, 'Morgan Member', 'threads.member@test.example')
    returning id into m_profile;
  insert into public.profiles (user_id, name, email) values (l_uid, 'Lee Limited', 'threads.limited@test.example')
    returning id into l_profile;
  insert into public.workspace_members (workspace_id, profile_id, limited) values (labs, m_profile, false);
  insert into public.project_members (project_id, profile_id) values (whiskr, l_profile);
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method) values
    (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none'),
    (chatgpt, 'dynamic', 'https://chatgpt.com/connector_platform_oauth_redirect', 'authorization_code,refresh_token', 'ChatGPT', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values
    (gen_random_uuid(), m_uid, claude, 'email'), (gen_random_uuid(), m_uid, chatgpt, 'email'),
    (gen_random_uuid(), l_uid, claude, 'email');

  as_member := json_build_object('sub', m_uid, 'role', 'authenticated')::text;
  as_claude := json_build_object('sub', m_uid, 'role', 'authenticated', 'client_id', claude)::text;
  as_chatgpt := json_build_object('sub', m_uid, 'role', 'authenticated', 'client_id', chatgpt)::text;
  as_limited_claude := json_build_object('sub', l_uid, 'role', 'authenticated', 'client_id', claude)::text;

  select count(*) into n from public.project_members where profile_id = m_profile and project_id in (whiskr, recall);
  r := r || format(E'\n%s setup: as a member, Morgan is in every project (%s of 2)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  select max(position) into before_max from public.threads where project_id = whiskr;

  -- Adding a thread ------------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_create_thread(whiskr, '  Case   study ', 'The deck that opens the final.');
  perform set_config('whyspace.connector', '', true);  -- new request
  made := (j -> 'thread' ->> 'id')::uuid;
  r := r || format(E'\n%s Claude: adds a thread, named as sent without the extra spaces (%s)',
    case when j ->> 'saved' = 'new' and j -> 'thread' ->> 'name' = 'Case study' and j -> 'thread' ->> 'project' = 'Whiskr'
              and j -> 'thread' ->> 'about' = 'The deck that opens the final.' and not (j -> 'thread' ? 'archived') then 'ok  ' else 'FAIL' end, j);
  perform set_config('role', 'none', true);
  select count(*) into n from public.threads
  where id = made and project_id = whiskr and created_by = m_profile and icon = 'hash' and color = 'purple'
    and position = before_max + 1 and archived_at is null and intent = 'The deck that opens the final.';
  r := r || format(E'\n%s Claude: it goes at the end, with a hash and the next color nobody uses, in Morgan''s name', case when n = 1 then 'ok  ' else 'FAIL' end);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_create_thread(whiskr, 'CASE STUDY');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.threads where project_id = whiskr and lower(name) = 'case study';
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s Claude: the same name again, whatever its case, finds the thread already there (%s, %s row)',
    case when j ->> 'saved' = 'exists' and (j -> 'thread' ->> 'id')::uuid = made and n = 1 then 'ok  ' else 'FAIL' end, j ->> 'saved', n);

  j := public.connector_create_thread(whiskr, 'Photo shoot', null, 'Camera');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select icon into v from public.threads where id = (j -> 'thread' ->> 'id')::uuid;
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s Claude: an icon the app has is kept (%s)', case when v = 'camera' then 'ok  ' else 'FAIL' end, v);
  j := public.connector_create_thread(whiskr, 'Odd icon', null, 'unicorn');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select icon into v from public.threads where id = (j -> 'thread' ->> 'id')::uuid;
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s Claude: an icon the app doesn''t have becomes a hash (%s)', case when v = 'hash' then 'ok  ' else 'FAIL' end, v);

  begin
    perform public.connector_create_thread(whiskr, '   ');
    r := r || E'\nFAIL Claude: added a thread with no name';
  exception when others then
    r := r || format(E'\n%s Claude: a thread needs a name (%s)', case when sqlerrm = 'A thread needs a name.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_create_thread(whiskr, repeat('n', 61));
    r := r || E'\nFAIL Claude: added a thread with a 61 character name';
  exception when others then
    r := r || format(E'\n%s Claude: a name stays under 60 characters (%s)', case when sqlerrm like 'Keep the name under 60%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_create_thread(whiskr, 'Long about', repeat('a', 281));
    r := r || E'\nFAIL Claude: added a thread with 281 characters about it';
  exception when others then
    r := r || format(E'\n%s Claude: what it''s about stays under 280 characters (%s)', case when sqlerrm like 'Keep what it''s about under 280%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_create_thread(gen_random_uuid(), 'Nowhere');
    r := r || E'\nFAIL Claude: added a thread to a project that isn''t there';
  exception when others then
    r := r || format(E'\n%s Claude: a project that isn''t theirs is turned away (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);

  -- Someone with limited access, like in Whyspace -----------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_limited_claude, true);
  j := public.connector_create_thread(whiskr, 'Lee''s notes');
  perform set_config('whyspace.connector', '', true);  -- new request
  lees := (j -> 'thread' ->> 'id')::uuid;
  r := r || format(E'\n%s limited: their tool adds a thread to the project they''re in (%s)', case when j ->> 'saved' = 'new' then 'ok  ' else 'FAIL' end, j ->> 'saved');
  begin
    perform public.connector_create_thread(recall, 'Sneaking in');
    r := r || E'\nFAIL limited: added a thread to Recall, which they aren''t in';
  exception when others then
    r := r || format(E'\n%s limited: can''t add one to a project they aren''t in (%s)', case when sqlerrm = 'That project isn''t one of yours.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_archive_thread(recall_thread);
    r := r || E'\nFAIL limited: archived a thread in Recall';
  exception when others then
    r := r || format(E'\n%s limited: can''t archive a thread in a project they aren''t in (%s)', case when sqlerrm = 'That thread isn''t in one of your projects.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_archive_thread(lees);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s limited: their tool archives a thread in the project they''re in (%s)', case when j ->> 'did' = 'archived' then 'ok  ' else 'FAIL' end, j ->> 'did');
  perform set_config('role', 'none', true);

  -- Archiving and restoring -------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_archive_thread(made);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s Claude: archives the thread (%s)',
    case when j ->> 'did' = 'archived' and (j -> 'thread' ->> 'archived')::boolean and j -> 'thread' ->> 'archived_on' = to_char(now(), 'YYYY-MM-DD') then 'ok  ' else 'FAIL' end, j);
  perform set_config('role', 'none', true);
  select count(*) into n from public.threads where id = made and archived_at > now() - interval '1 minute';
  r := r || format(E'\n%s Claude: the thread is kept, marked archived, like Archive in Whyspace', case when n = 1 then 'ok  ' else 'FAIL' end);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_archive_thread(made, null);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s Claude: archiving it again changes nothing (%s)', case when j ->> 'did' = 'unchanged' then 'ok  ' else 'FAIL' end, j ->> 'did');

  j := public.connector_projects();
  perform set_config('whyspace.connector', '', true);  -- new request
  select count(*) into n
  from jsonb_array_elements(j -> 'projects') p
  where p ->> 'name' = 'Whiskr'
    and not exists (select 1 from jsonb_array_elements(p -> 'threads') t where (t ->> 'id')::uuid = made)
    and exists (select 1 from jsonb_array_elements(p -> 'archived_threads') t
                where (t ->> 'id')::uuid = made and t ->> 'name' = 'Case study' and t ->> 'archived_on' = to_char(now(), 'YYYY-MM-DD'));
  r := r || format(E'\n%s list_projects: the archived thread leaves the threads and shows under archived_threads', case when n = 1 then 'ok  ' else 'FAIL' end);
  select count(*) into n from jsonb_array_elements(j -> 'projects') p where p ->> 'name' = 'Recall' and not (p ? 'archived_threads');
  r := r || format(E'\n%s list_projects: a project with no archived threads leaves archived_threads out', case when n = 1 then 'ok  ' else 'FAIL' end);

  j := public.connector_create_thread(whiskr, 'case study');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s Claude: the name of an archived thread finds it instead of a second one (%s)',
    case when j ->> 'saved' = 'archived' and (j -> 'thread' ->> 'id')::uuid = made then 'ok  ' else 'FAIL' end, j ->> 'saved');

  j := public.connector_archive_thread(made, true);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s Claude: restores it (%s)', case when j ->> 'did' = 'restored' and not (j -> 'thread' ? 'archived') then 'ok  ' else 'FAIL' end, j ->> 'did');
  j := public.connector_archive_thread(made, true);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s Claude: restoring a live thread changes nothing (%s)', case when j ->> 'did' = 'unchanged' then 'ok  ' else 'FAIL' end, j ->> 'did');
  perform set_config('role', 'none', true);
  select count(*) into n from public.threads where id = made and archived_at is null;
  r := r || format(E'\n%s Claude: the restored thread is live again', case when n = 1 then 'ok  ' else 'FAIL' end);

  -- An archived project stays as it is ------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_member, true);
  update public.projects set archived_at = now() where id = recall;
  perform set_config('request.jwt.claims', as_claude, true);
  begin
    perform public.connector_create_thread(recall, 'In an archived project');
    r := r || E'\nFAIL Claude: added a thread to an archived project';
  exception when others then
    r := r || format(E'\n%s Claude: can''t add a thread to an archived project (%s)', case when sqlerrm like 'That project is archived.%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_archive_thread(recall_thread);
    r := r || E'\nFAIL Claude: archived a thread in an archived project';
  exception when others then
    r := r || format(E'\n%s Claude: can''t archive a thread in an archived project (%s)', case when sqlerrm like 'That thread''s project is archived.%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('request.jwt.claims', as_member, true);
  update public.projects set archived_at = null where id = recall;
  perform set_config('role', 'none', true);

  -- Colors: when every color is taken, the first ------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  for i in 1..4 loop
    perform public.connector_create_thread(recall, 'Color ' || i);
    perform set_config('whyspace.connector', '', true);  -- new request
  end loop;
  j := public.connector_create_thread(recall, 'Color 5');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select string_agg(color::text, ',' order by position) into v from public.threads where project_id = recall;
  r := r || format(E'\n%s colors: the next free one each time, then orange once all eight are taken (%s)',
    case when v = 'orange,blue,yellow,green,purple,pink,teal,gray,orange' then 'ok  ' else 'FAIL' end, v);

  -- Too many in an hour (Morgan's tool added 8 so far) ----------------------------------------------------------------------------------
  select count(*) into n from public.threads where created_by = m_profile;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  for i in (n + 1)..20 loop
    perform public.connector_create_thread(whiskr, 'Rush ' || i);
    perform set_config('whyspace.connector', '', true);  -- new request
  end loop;
  begin
    perform public.connector_create_thread(whiskr, 'Rush 21');
    r := r || E'\nFAIL a tool that added 20 threads in an hour added another';
  exception when others then
    r := r || format(E'\n%s a tool that added 20 threads in an hour is asked to stop (%s)',
      case when sqlerrm like '%20 new threads in an hour%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_create_thread(whiskr, 'rush 20');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s finding one already there still works after that (%s)', case when j ->> 'saved' = 'exists' then 'ok  ' else 'FAIL' end, j ->> 'saved');
  perform set_config('role', 'none', true);

  -- Claude, outside the connector ---------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  begin
    insert into public.threads (project_id, name) values (whiskr, 'Around the connector');
    r := r || E'\nFAIL Claude: added a thread straight into the table';
  exception when others then
    r := r || E'\nok   Claude, outside the connector: can''t add a thread straight into the table';
  end;
  update public.threads set archived_at = now() where id = made;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Claude, outside the connector: archives nothing straight in the table (%s rows)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform set_config('request.path', '/threads', true);
    perform public.check_request();
    r := r || E'\nFAIL Claude: the request check let it change threads directly';
  exception when others then
    r := r || E'\nok   Claude: the request check keeps it away from the threads table';
  end;
  begin
    perform set_config('request.path', '/rpc/connector_create_thread', true);
    perform public.check_request();
    r := r || E'\nok   Claude: the request check lets it call connector_create_thread';
  exception when others then
    r := r || E'\nFAIL Claude: the request check turned away connector_create_thread';
  end;
  begin
    perform set_config('request.path', '/rpc/connector_archive_thread', true);
    perform public.check_request();
    r := r || E'\nok   Claude: the request check lets it call connector_archive_thread';
  exception when others then
    r := r || E'\nFAIL Claude: the request check turned away connector_archive_thread';
  end;
  perform set_config('request.path', '', true);
  perform set_config('role', 'none', true);

  -- Someone signed in to Whyspace, not through a tool ------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_member, true);
  begin
    perform public.connector_create_thread(whiskr, 'From the app');
    r := r || E'\nFAIL member: called the connector''s function without a tool';
  exception when others then
    r := r || format(E'\n%s member: the connector''s functions are for AI tools only (%s)', case when sqlerrm like 'Only a connected AI tool%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  insert into public.threads (project_id, name) values (whiskr, 'Added in Whyspace');
  update public.threads set archived_at = now() where project_id = whiskr and name = 'Added in Whyspace';
  get diagnostics n = row_count;
  r := r || format(E'\n%s member: still adds and archives threads in Whyspace as before', case when n = 1 then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'none', true);

  -- Nobody signed in ----------------------------------------------------------------------------------
  select count(*) into n from information_schema.routine_privileges
  where routine_schema = 'public' and routine_name in ('connector_create_thread', 'connector_archive_thread')
    and grantee in ('anon', 'PUBLIC');
  r := r || format(E'\n%s anon: can''t call either function (%s grants)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Disconnecting works at once ---------------------------------------------------------------------
  update auth.oauth_consents set revoked_at = now() where user_id = m_uid and client_id = chatgpt;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_chatgpt, true);
  begin
    perform public.connector_archive_thread(made);
    r := r || E'\nFAIL a disconnected tool: still archived a thread';
  exception when others then
    r := r || format(E'\n%s a disconnected tool: is turned away at once (%s)',
      case when sqlstate = '28000' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    perform public.connector_create_thread(whiskr, 'After disconnecting');
    r := r || E'\nFAIL a disconnected tool: still added a thread';
  exception when others then
    r := r || format(E'\n%s a disconnected tool: can''t add one either (%s)',
      case when sqlstate = '28000' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform set_config('whyspace.connector', '', true);
  perform set_config('role', 'none', true);

  raise exception E'Thread checks (all rolled back):%', r;
end;
$$;
