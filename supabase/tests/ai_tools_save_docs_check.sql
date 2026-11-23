-- Checks for docs AI tools save (the migration ai_tools_save_docs).
-- Paste into the Supabase SQL editor and run it on a database with the seed, after
-- that migration. Like the other check files, it makes up people and tools inside
-- one transaction, tries what each should and shouldn't be able to do, then throws
-- an error on purpose so everything rolls back.
-- Read the results in that error message: every line should start with "ok".
--
-- Each API request is its own transaction, so between requests these checks switch
-- the connector's pass off again by hand (the "new request" lines).

do $$
declare
  r text := '';
  t_uid uuid := gen_random_uuid();   -- a Whiskr member who connected Claude and ChatGPT
  o_uid uuid := gen_random_uuid();   -- a Recall member who connected Claude
  t_profile uuid;
  o_profile uuid;
  claude uuid := gen_random_uuid();
  chatgpt uuid := gen_random_uuid();
  -- From the seed
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  whiskr_brand uuid;
  recall_thread uuid;
  figma uuid;
  -- Made during the checks
  as_person text;
  as_outsider_person text;
  as_claude text;
  as_chatgpt text;
  as_outsider text;
  claude_chat uuid;
  j jsonb;
  doc uuid;
  pasted uuid;
  linked uuid;
  saved_link uuid;
  v1 text := E'# Whiskr launch brief\n\nWe launch on December 4.';
  v2 text := E'# Whiskr launch brief\n\nWe launch on December 4, in Portland.';
  v3 text := E'# Whiskr launch brief\n\nWe launch on December 4, in Portland.\n\nA vet is on call through the app.';
  n int;
  v text;
begin
  select id into whiskr_brand from public.threads where project_id = whiskr and name = 'Brand';
  select id into recall_thread from public.threads where project_id = recall order by position limit 1;
  select id into figma from public.artifacts
  where project_id = whiskr and source = 'Figma' and url is not null
  order by created_at limit 1;

  -- Made-up accounts, tools and connections, only inside this transaction.
  insert into auth.users (id, email) values
    (t_uid, 'docs.tool@test.example'), (o_uid, 'docs.tool.recall@test.example');
  insert into public.profiles (user_id, name, email) values (t_uid, 'Doc tester', 'docs.tool@test.example')
    returning id into t_profile;
  insert into public.profiles (user_id, name, email) values (o_uid, 'Recall tester', 'docs.tool.recall@test.example')
    returning id into o_profile;
  insert into public.project_members (project_id, profile_id) values (whiskr, t_profile), (recall, o_profile);
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method) values
    (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none'),
    (chatgpt, 'dynamic', 'https://chatgpt.com/connector_platform_oauth_redirect', 'authorization_code,refresh_token', 'ChatGPT', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values
    (gen_random_uuid(), t_uid, claude, 'email'), (gen_random_uuid(), t_uid, chatgpt, 'email'),
    (gen_random_uuid(), o_uid, claude, 'email');
  insert into public.tool_chats (profile_id, tool, oauth_client_id, title)
    values (t_profile, 'Claude', claude, 'Launch brief') returning id into claude_chat;

  as_person := json_build_object('sub', t_uid, 'role', 'authenticated')::text;
  as_outsider_person := json_build_object('sub', o_uid, 'role', 'authenticated')::text;
  as_claude := json_build_object('sub', t_uid, 'role', 'authenticated', 'client_id', claude)::text;
  as_chatgpt := json_build_object('sub', t_uid, 'role', 'authenticated', 'client_id', chatgpt)::text;
  as_outsider := json_build_object('sub', o_uid, 'role', 'authenticated', 'client_id', claude)::text;

  -- Docs saved before ----------------------------------------------------------------
  select count(*) into n from public.artifacts a
  where a.body is not null and a.url is null and a.file_path is null
    and not exists (select 1 from public.artifact_versions v where v.artifact_id = a.id);
  r := r || format(E'\n%s every doc kept in Whyspace has its first version (%s without)',
    case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.artifact_versions v
  join public.artifacts a on a.id = v.artifact_id
  where a.url is not null or a.file_path is not null;
  r := r || format(E'\n%s links and uploads have no versions (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- The member, in Whyspace ------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_person, true);
  insert into public.artifacts (project_id, thread_id, name, kind, source, location, body)
  values (whiskr, whiskr_brand, 'Pasted notes', 'ai_output', 'Whyspace', 'Saved as text', 'First notes.')
  returning id into pasted;
  select count(*) into n from public.artifact_versions
  where artifact_id = pasted and number = 1 and saved_by = t_profile and tool is null and body = 'First notes.';
  r := r || format(E'\n%s member: pasted text is kept as version 1, saved by them', case when n = 1 then 'ok  ' else 'FAIL' end);
  update public.artifacts set body = 'Second notes.' where id = pasted;
  update public.artifacts set name = 'Pasted notes, renamed' where id = pasted;
  select count(*) into n from public.artifact_versions where artifact_id = pasted;
  r := r || format(E'\n%s member: changing the text adds version 2, renaming doesn''t (%s versions)',
    case when n = 2 then 'ok  ' else 'FAIL' end, n);
  insert into public.artifacts (project_id, name, kind, source, url, body)
  values (whiskr, 'A linked doc', 'doc', 'Google Drive', 'https://docs.google.com/document/d/abc', 'What it said.')
  returning id into linked;
  update public.artifacts set body = 'What it says now.' where id = linked;
  select count(*) into n from public.artifact_versions where artifact_id = linked;
  r := r || format(E'\n%s member: a link''s copy of its text has no versions (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.artifact_versions (artifact_id, project_id, number, body) values (pasted, whiskr, 9, 'Made up.');
    r := r || E'\nFAIL member: wrote a version by hand';
  exception when others then
    r := r || E'\nok   member: can''t write a version by hand';
  end;
  begin
    update public.artifact_versions set body = 'Changed.' where artifact_id = pasted;
    r := r || E'\nFAIL member: changed a version';
  exception when others then
    r := r || E'\nok   member: can''t change a version';
  end;
  begin
    delete from public.artifact_versions where artifact_id = pasted;
    r := r || E'\nFAIL member: deleted a version';
  exception when others then
    r := r || E'\nok   member: can''t delete a version';
  end;
  begin
    perform public.connector_find_artifacts('notes');
    r := r || E'\nFAIL member: used a connector function without an AI tool';
  exception when others then
    r := r || E'\nok   member: the doc functions are for connected AI tools only';
  end;
  perform set_config('role', 'none', true);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_outsider_person, true);
  select count(*) into n from public.artifact_versions where artifact_id = pasted;
  r := r || format(E'\n%s someone outside Whiskr: sees none of its versions (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  -- Claude, outside the connector --------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  select count(*) into n from public.artifact_versions;
  r := r || format(E'\n%s Claude, outside the connector: reads no versions (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform set_config('request.path', '/artifact_versions', true);
    perform public.check_request();
    r := r || E'\nFAIL Claude: the request check let it read versions directly';
  exception when others then
    r := r || E'\nok   Claude: the request check keeps it away from the versions table';
  end;
  begin
    perform set_config('request.path', '/rpc/connector_save_artifact', true);
    perform public.check_request();
    perform set_config('request.path', '/rpc/connector_update_artifact', true);
    perform public.check_request();
    perform set_config('request.path', '/rpc/connector_artifact', true);
    perform public.check_request();
    perform set_config('request.path', '/rpc/connector_find_artifacts', true);
    perform public.check_request();
    r := r || E'\nok   Claude: the request check lets it save, update, get and find docs';
  exception when others then
    r := r || E'\nFAIL Claude: the request check stopped a doc function';
  end;

  -- Claude saves a doc ------------------------------------------------------------------
  j := public.connector_save_artifact(whiskr, '  Whiskr   launch brief ', v1, null, whiskr_brand,
                                      'What we promise and who ships what.', null, claude_chat);
  perform set_config('whyspace.connector', '', true);  -- new request
  doc := (j #>> '{artifact,id}')::uuid;
  r := r || format(E'\n%s Claude: saving a doc answers new, version 1, kept in Whyspace (%s)',
    case when j ->> 'saved' = 'new' and j #>> '{artifact,name}' = 'Whiskr launch brief'
              and j #>> '{artifact,version}' = '1' and j #>> '{artifact,kind}' = 'doc'
              and j #>> '{artifact,lives_in}' = 'Whyspace' and j #> '{artifact,text}' is null
         then 'ok  ' else 'FAIL' end, j);
  perform set_config('role', 'none', true);
  select count(*) into n from public.artifacts
  where id = doc and source = 'Claude' and location = 'From Claude' and added_by = t_profile
    and owner_id = t_profile and thread_id = whiskr_brand and kind = 'doc' and body = v1;
  r := r || format(E'\n%s Claude: the doc is the member''s, from Claude, in the thread it named', case when n = 1 then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.artifact_versions
  where artifact_id = doc and number = 1 and tool = 'Claude' and note = 'First version.'
    and saved_by = t_profile and tool_chat_id = claude_chat;
  r := r || format(E'\n%s Claude: version 1 says Claude saved it for the member, from its session', case when n = 1 then 'ok  ' else 'FAIL' end);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_save_artifact(whiskr, 'whiskr launch brief', 'Something else.');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s Claude: saving the same doc again finds the one already there, still on version 1 (%s)',
    case when j ->> 'saved' = 'exists' and (j #>> '{artifact,id}')::uuid = doc and j #>> '{artifact,version}' = '1'
         then 'ok  ' else 'FAIL' end, j ->> 'saved');

  -- Claude updates it -------------------------------------------------------------------
  j := public.connector_update_artifact(doc, v2, 1, 'Added the city.', claude_chat);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s Claude: an update from the newest version saves version 2 (%s)',
    case when j ->> 'saved' = 'updated' and j #>> '{artifact,version}' = '2' then 'ok  ' else 'FAIL' end, j ->> 'saved');
  j := public.connector_update_artifact(doc, v2, 2);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s Claude: the same text again saves nothing (%s)',
    case when j ->> 'saved' = 'unchanged' and j #>> '{artifact,version}' = '2' then 'ok  ' else 'FAIL' end, j ->> 'saved');
  begin
    perform public.connector_update_artifact(doc, 'No version said.', null);
    r := r || E'\nFAIL Claude: updated without saying which version it started from';
  exception when others then
    r := r || E'\nok   Claude: an update has to say which version it started from';
  end;
  perform set_config('whyspace.connector', '', true);  -- new request

  -- ChatGPT, with an old copy -----------------------------------------------------------
  perform set_config('request.jwt.claims', as_chatgpt, true);
  j := public.connector_update_artifact(doc, 'An old copy, changed.', 1, 'From an old copy.');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s ChatGPT: an update from an old copy changes nothing and gets the newest text back (%s)',
    case when j ->> 'saved' = 'stale' and j #>> '{artifact,text}' = v2 and j #>> '{artifact,version}' = '2'
         then 'ok  ' else 'FAIL' end, j ->> 'saved');
  j := public.connector_update_artifact(doc, v3, 2, 'Added the vet.', claude_chat);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s ChatGPT: building on the newest saves version 3 (%s)',
    case when j ->> 'saved' = 'updated' and j #>> '{artifact,version}' = '3' then 'ok  ' else 'FAIL' end, j ->> 'saved');
  perform set_config('role', 'none', true);
  select string_agg(format('v%s %s %s %s', number, coalesce(tool, '-'), coalesce(note, '-'),
                           case when tool_chat_id is null then 'no session' else 'session' end), '; ' order by number)
  into v from public.artifact_versions where artifact_id = doc;
  r := r || format(E'\n%s versions keep who saved each, from which tool, with its note and only its own session (%s)',
    case when v = 'v1 Claude First version. session; v2 Claude Added the city. session; v3 ChatGPT Added the vet. no session'
         then 'ok  ' else 'FAIL' end, v);
  select count(*) into n from public.artifacts where id = doc and body = v3;
  r := r || format(E'\n%s the doc holds the newest text', case when n = 1 then 'ok  ' else 'FAIL' end);

  -- Getting and finding -----------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_artifact(doc);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s get: the newest text, its version and who saved the latest ones',
    case when j ->> 'text' = v3 and j ->> 'version' = '3' and jsonb_array_length(j -> 'versions') = 3
              and j #>> '{versions,0,tool}' = 'ChatGPT' and j #>> '{versions,0,saved_by}' = 'Doc tester'
              and j ->> 'showing_version' is null
         then 'ok  ' else 'FAIL' end);
  j := public.connector_artifact(doc, 1);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s get: an older version''s text when asked for, and which version is newest',
    case when j ->> 'text' = v1 and j ->> 'showing_version' = '1' and j ->> 'version' = '3' then 'ok  ' else 'FAIL' end);
  begin
    perform public.connector_artifact(doc, 9);
    r := r || E'\nFAIL get: answered for a version that doesn''t exist';
  exception when others then
    r := r || E'\nok   get: says when a version doesn''t exist';
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_find_artifacts('launch brief');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s find: by the words in its name',
    case when exists (select 1 from jsonb_array_elements(j -> 'artifacts') a where (a ->> 'id')::uuid = doc)
         then 'ok  ' else 'FAIL' end);
  j := public.connector_find_artifacts(null, whiskr, null, 50);
  perform set_config('whyspace.connector', '', true);  -- new request
  select count(*) into n from jsonb_array_elements(j -> 'artifacts') a where (a ->> 'project_id')::uuid <> whiskr;
  r := r || format(E'\n%s find: the latest in one project, 25 at most (%s found, %s elsewhere)',
    case when n = 0 and jsonb_array_length(j -> 'artifacts') between 1 and 25 then 'ok  ' else 'FAIL' end,
    jsonb_array_length(j -> 'artifacts'), n);
  if figma is not null then
    j := public.connector_artifact(figma);
    perform set_config('whyspace.connector', '', true);  -- new request
    r := r || format(E'\n%s get: a link says where it lives, with no text or versions (%s)',
      case when j ->> 'kind' = 'link' and j ->> 'lives_in' = 'Figma' and j ->> 'link' is not null
                and j -> 'text' is null and j -> 'version' is null and j -> 'versions' is null
           then 'ok  ' else 'FAIL' end, j ->> 'kind');
  end if;

  -- What it won't do --------------------------------------------------------------------
  begin
    perform public.connector_update_artifact(linked, 'New words.', 1);
    r := r || E'\nFAIL update: changed the text of a link';
  exception when others then
    r := r || E'\nok   update: a link changes in its own tool, not here';
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_save_artifact(whiskr, 'Both', 'Text.', 'https://www.figma.com/design/x');
    r := r || E'\nFAIL save: took text and a link at once';
  exception when others then
    r := r || E'\nok   save: takes text or a link, not both';
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_save_artifact(whiskr, '   ', 'Text.');
    r := r || E'\nFAIL save: saved a doc with no name';
  exception when others then
    r := r || E'\nok   save: a doc needs a name';
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_save_artifact(whiskr, 'Not safe', null, 'http://example.com/page');
    r := r || E'\nFAIL save: took a link that isn''t https';
  exception when others then
    r := r || E'\nok   save: a link starts with https://';
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  if recall_thread is not null then
    begin
      perform public.connector_save_artifact(whiskr, 'Elsewhere', 'Text.', null, recall_thread);
      r := r || E'\nFAIL save: put a doc in a thread from another project';
    exception when others then
      r := r || E'\nok   save: the thread has to be in the project';
    end;
    perform set_config('whyspace.connector', '', true);  -- new request
  end if;

  -- Links -------------------------------------------------------------------------------
  j := public.connector_save_artifact(whiskr, 'Swipe card frames', null, 'https://www.figma.com/design/abc123/Swipe-card');
  perform set_config('whyspace.connector', '', true);  -- new request
  saved_link := (j #>> '{artifact,id}')::uuid;
  perform set_config('role', 'none', true);
  select count(*) into n from public.artifacts
  where id = saved_link and kind = 'design' and source = 'Link' and location = 'www.figma.com' and body is null;
  r := r || format(E'\n%s save: a link is kept as a link, drawn as what its site holds (%s)',
    case when n = 1 and j ->> 'saved' = 'new' and j #>> '{artifact,kind}' = 'link' and j #> '{artifact,version}' is null
         then 'ok  ' else 'FAIL' end, j ->> 'saved');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_save_artifact(whiskr, 'Another name', null, 'https://www.figma.com/design/abc123/Swipe-card');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s save: the same link again finds the one already there (%s)',
    case when j ->> 'saved' = 'exists' and (j #>> '{artifact,id}')::uuid = saved_link then 'ok  ' else 'FAIL' end, j ->> 'saved');

  -- Someone outside Whiskr ------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_outsider, true);
  begin
    perform public.connector_artifact(doc);
    r := r || E'\nFAIL outside Whiskr: got its doc';
  exception when others then
    r := r || E'\nok   outside Whiskr: can''t get its doc';
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_update_artifact(doc, 'Taken over.', 3);
    r := r || E'\nFAIL outside Whiskr: updated its doc';
  exception when others then
    r := r || E'\nok   outside Whiskr: can''t update its doc';
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_save_artifact(whiskr, 'Sneaky', 'Text.');
    r := r || E'\nFAIL outside Whiskr: saved a doc into it';
  exception when others then
    r := r || E'\nok   outside Whiskr: can''t save into it';
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_find_artifacts('launch brief');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s outside Whiskr: finds none of its docs (%s found)',
    case when not exists (select 1 from jsonb_array_elements(j -> 'artifacts') a where (a ->> 'project_id')::uuid = whiskr)
         then 'ok  ' else 'FAIL' end, jsonb_array_length(j -> 'artifacts'));
  perform set_config('role', 'none', true);

  -- Too many saves --------------------------------------------------------------------------
  insert into public.artifact_versions (artifact_id, project_id, number, body, saved_by, tool)
  select doc, whiskr, 100 + g, 'Saved again.', t_profile, 'Claude' from generate_series(1, 120) g;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  begin
    perform public.connector_update_artifact(doc, 'One more.', 220);
    r := r || E'\nFAIL a tool that saved 120 times in an hour saved again';
  exception when others then
    r := r || format(E'\n%s a tool that saved 120 times in an hour is asked to slow down (%s)',
      case when sqlerrm like '%120 saves%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);

  -- Disconnecting works at once ---------------------------------------------------------------
  update auth.oauth_consents set revoked_at = now() where user_id = t_uid and client_id = chatgpt;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_chatgpt, true);
  begin
    perform public.connector_artifact(doc);
    r := r || E'\nFAIL a disconnected tool: still got a doc';
  exception when others then
    r := r || format(E'\n%s a disconnected tool: is turned away at once (%s)',
      case when sqlstate = '28000' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform set_config('whyspace.connector', '', true);
  perform set_config('role', 'none', true);

  raise exception E'Doc saving checks (all rolled back):%', r;
end;
$$;
