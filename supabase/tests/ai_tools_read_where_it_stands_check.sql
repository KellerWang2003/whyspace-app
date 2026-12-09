-- Checks for AI tools reading where each project stands (the migration ai_tools_read_where_it_stands).
-- Paste into the Supabase SQL editor and run it on a database with the seed, after that
-- migration. Like the other check files, it makes up people and tools inside one
-- transaction, tries what each should and shouldn't get, then throws an error on purpose
-- so everything rolls back.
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
  -- From the seed
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  labs uuid := (select workspace_id from public.projects where name = 'Whiskr');
  whiskr_thread uuid := (select id from public.threads where project_id = (select id from public.projects where name = 'Whiskr') and archived_at is null order by position limit 1);
  -- Made during the checks
  as_member text;
  as_claude text;
  as_limited_claude text;
  j jsonb;
  whiskr_listed jsonb;
  made uuid;
  n int;
  v text;
  doc_number int;
begin
  -- Made-up accounts, a tool and its connections, only inside this transaction.
  insert into auth.users (id, email) values
    (m_uid, 'stands.member@test.example'), (l_uid, 'stands.limited@test.example');
  insert into public.profiles (user_id, name, email) values (m_uid, 'Morgan Member', 'stands.member@test.example')
    returning id into m_profile;
  insert into public.profiles (user_id, name, email) values (l_uid, 'Lee Limited', 'stands.limited@test.example')
    returning id into l_profile;
  insert into public.workspace_members (workspace_id, profile_id, limited) values (labs, m_profile, false);
  insert into public.workspace_members (workspace_id, profile_id, limited) values (labs, l_profile, true);
  insert into public.project_members (project_id, profile_id) values (whiskr, l_profile);
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method) values
    (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values
    (gen_random_uuid(), m_uid, claude, 'email'), (gen_random_uuid(), l_uid, claude, 'email');

  as_member := json_build_object('sub', m_uid, 'role', 'authenticated')::text;
  as_claude := json_build_object('sub', m_uid, 'role', 'authenticated', 'client_id', claude)::text;
  as_limited_claude := json_build_object('sub', l_uid, 'role', 'authenticated', 'client_id', claude)::text;

  -- Known docs to read back: the seed's own, rewritten here so the checks don't lean on its words.
  update public.context_docs set body = E'Whiskr is a swipe app for cat playdates.\n\nThe brand is blue.\n\nStill open: the end card.', number = greatest(number, 1)
  where project_id = whiskr and thread_id is null;
  get diagnostics n = row_count;
  if n = 0 then
    insert into public.context_docs (project_id, thread_id, body, number, by_whyspace)
    values (whiskr, null, E'Whiskr is a swipe app for cat playdates.\n\nThe brand is blue.\n\nStill open: the end card.', 1, true);
  end if;
  insert into public.context_docs (project_id, thread_id, body, number, by_whyspace)
  values (recall, null, 'Recall turns course PDFs into practice questions.', 1, true)
  on conflict on constraint context_docs_one_each do update set body = excluded.body, number = greatest(public.context_docs.number, 1);
  insert into public.context_docs (project_id, thread_id, body, number, by_whyspace)
  values (whiskr, whiskr_thread, 'Only this thread''s doc.', 1, true)
  on conflict on constraint context_docs_one_each do update set body = excluded.body, number = greatest(public.context_docs.number, 1);

  -- What a member's tool reads ----------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_projects();
  perform set_config('whyspace.connector', '', true);  -- new request
  select p into whiskr_listed from jsonb_array_elements(j -> 'projects') p where p ->> 'id' = whiskr::text;
  r := r || format(E'\n%s Claude: Whiskr comes with where it stands, the project''s own doc word for word (%s)',
    case when whiskr_listed ->> 'where_it_stands' = E'Whiskr is a swipe app for cat playdates.\n\nThe brand is blue.\n\nStill open: the end card.' then 'ok  ' else 'FAIL' end,
    whiskr_listed ->> 'where_it_stands');
  r := r || format(E'\n%s Claude: never a thread''s doc in its place',
    case when whiskr_listed ->> 'where_it_stands' not like '%this thread%' then 'ok  ' else 'FAIL' end);
  select count(*) into n from jsonb_array_elements(j -> 'projects') p
  where p ->> 'id' = recall::text and p ->> 'where_it_stands' = 'Recall turns course PDFs into practice questions.';
  r := r || format(E'\n%s Claude: every project has its own (Recall: %s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  r := r || format(E'\n%s Claude: the rest of the list is as before (name, workspace, threads, workspaces, member)',
    case when whiskr_listed ->> 'name' = 'Whiskr' and whiskr_listed ? 'workspace'
              and jsonb_typeof(whiskr_listed -> 'threads') = 'array'
              and exists (select 1 from jsonb_array_elements(whiskr_listed -> 'threads') t where t ->> 'id' = whiskr_thread::text)
              and jsonb_typeof(j -> 'workspaces') = 'array' and j ->> 'member' = 'Morgan Member' then 'ok  ' else 'FAIL' end);

  -- A project with nothing written yet --------------------------------------------------------------
  j := public.connector_create_project('Kiln', null, labs);
  perform set_config('whyspace.connector', '', true);  -- new request
  made := (j -> 'project' ->> 'id')::uuid;
  j := public.connector_projects();
  perform set_config('whyspace.connector', '', true);  -- new request
  select count(*) into n from jsonb_array_elements(j -> 'projects') p
  where p ->> 'id' = made::text and not (p ? 'where_it_stands');
  r := r || format(E'\n%s Claude: a new project with no doc yet has no where it stands, rather than an empty one', case when n = 1 then 'ok  ' else 'FAIL' end);

  -- A person's edit goes out as they wrote it -------------------------------------------------------
  perform set_config('request.jwt.claims', as_member, true);
  select number into doc_number from public.context_docs where project_id = whiskr and thread_id is null;
  perform public.save_context(whiskr, null, '  Whiskr is a swipe app. Morgan''s words.  ', doc_number);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_projects();
  perform set_config('whyspace.connector', '', true);  -- new request
  select p ->> 'where_it_stands' into v from jsonb_array_elements(j -> 'projects') p where p ->> 'id' = whiskr::text;
  r := r || format(E'\n%s Claude: after Morgan edits Whiskr''s doc in the app, the tool reads Morgan''s words (%s)',
    case when v = 'Whiskr is a swipe app. Morgan''s words.' then 'ok  ' else 'FAIL' end, v);

  -- Someone with limited access ---------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_limited_claude, true);
  j := public.connector_projects();
  perform set_config('whyspace.connector', '', true);  -- new request
  select count(*) into n from jsonb_array_elements(j -> 'projects') p
  where p ->> 'id' = whiskr::text and p ->> 'where_it_stands' = 'Whiskr is a swipe app. Morgan''s words.';
  r := r || format(E'\n%s Lee''s tool (limited, in Whiskr): reads where Whiskr stands', case when n = 1 then 'ok  ' else 'FAIL' end);
  select count(*) into n from jsonb_array_elements(j -> 'projects') p where p ->> 'id' in (recall::text, made::text);
  r := r || format(E'\n%s Lee''s tool: nothing of Recall''s or Kiln''s, projects Lee isn''t in (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from jsonb_array_elements(j -> 'projects') p where p::text like '%Recall turns course PDFs%';
  r := r || format(E'\n%s Lee''s tool: not a word of Recall''s doc anywhere in the list', case when n = 0 then 'ok  ' else 'FAIL' end);

  -- Only through the connector ----------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_member, true);
  begin
    perform public.connector_projects();
    r := r || E'\nFAIL the app''s own sign-in: read the connector''s list';
  exception when others then
    r := r || format(E'\n%s the app''s own sign-in: can''t call the connector''s list (%s)',
      case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;

  -- Disconnecting works at once ---------------------------------------------------------------------
  perform set_config('role', 'none', true);
  update auth.oauth_consents set revoked_at = now() where user_id = m_uid and client_id = claude;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  begin
    perform public.connector_projects();
    r := r || E'\nFAIL a disconnected tool: still read where projects stand';
  exception when others then
    r := r || format(E'\n%s a disconnected tool: is turned away at once (%s)',
      case when sqlstate = '28000' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform set_config('whyspace.connector', '', true);
  perform set_config('role', 'none', true);

  raise exception E'Where it stands checks (all rolled back):%', r;
end;
$$;
