-- Checks for starting and archiving projects (the migration ai_tools_create_and_archive_projects).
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
  m_uid uuid := gen_random_uuid();   -- a member of Litterbox Labs, who owns a second workspace
  l_uid uuid := gen_random_uuid();   -- someone with limited access, in Whiskr only
  m_profile uuid;
  l_profile uuid;
  claude uuid := gen_random_uuid();
  chatgpt uuid := gen_random_uuid();
  -- From the seed
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  labs uuid := (select workspace_id from public.projects where name = 'Whiskr');
  -- Made during the checks
  studio uuid;
  as_member text;
  as_limited text;
  as_claude text;
  as_chatgpt text;
  as_limited_claude text;
  j jsonb;
  made uuid;
  n int;
  v text;
  t timestamptz;
  rush_first uuid;
  rush_last uuid;
begin
  -- Made-up accounts, a second workspace, tools and connections, only inside this transaction.
  insert into auth.users (id, email) values
    (m_uid, 'projects.member@test.example'), (l_uid, 'projects.limited@test.example');
  insert into public.profiles (user_id, name, email) values (m_uid, 'Morgan Member', 'projects.member@test.example')
    returning id into m_profile;
  insert into public.profiles (user_id, name, email) values (l_uid, 'Lee Limited', 'projects.limited@test.example')
    returning id into l_profile;
  insert into public.workspace_members (workspace_id, profile_id, limited) values (labs, m_profile, false);
  insert into public.project_members (project_id, profile_id) values (whiskr, l_profile);
  insert into public.workspaces (name, owner_id) values ('Morgan''s studio', m_profile) returning id into studio;
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method) values
    (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none'),
    (chatgpt, 'dynamic', 'https://chatgpt.com/connector_platform_oauth_redirect', 'authorization_code,refresh_token', 'ChatGPT', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values
    (gen_random_uuid(), m_uid, claude, 'email'), (gen_random_uuid(), m_uid, chatgpt, 'email'),
    (gen_random_uuid(), l_uid, claude, 'email');

  as_member := json_build_object('sub', m_uid, 'role', 'authenticated')::text;
  as_limited := json_build_object('sub', l_uid, 'role', 'authenticated')::text;
  as_claude := json_build_object('sub', m_uid, 'role', 'authenticated', 'client_id', claude)::text;
  as_chatgpt := json_build_object('sub', m_uid, 'role', 'authenticated', 'client_id', chatgpt)::text;
  as_limited_claude := json_build_object('sub', l_uid, 'role', 'authenticated', 'client_id', claude)::text;

  select count(*) into n from public.workspace_members
  where profile_id = l_profile and workspace_id = labs and limited and left_at is null;
  r := r || format(E'\n%s setup: put straight into Whiskr, Lee has limited access to the workspace', case when n = 1 then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.project_members where profile_id = m_profile and project_id in (whiskr, recall);
  r := r || format(E'\n%s setup: as a member, Morgan is in every project (%s of 2)', case when n = 2 then 'ok  ' else 'FAIL' end, n);

  -- In Whyspace: a member archives and brings back ----------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_member, true);
  update public.projects set archived_at = '2020-01-01' where id = recall;
  select count(*) into n from public.projects
  where id = recall and archived_at > now() - interval '1 minute' and archived_by = m_profile and archived_tool is null;
  r := r || format(E'\n%s member: archiving notes them and the time Whyspace saw, not the one sent, and no tool', case when n = 1 then 'ok  ' else 'FAIL' end);
  select archived_at into t from public.projects where id = recall;
  update public.projects set brief = 'Still archived.', archived_at = now() + interval '1 day', archived_by = null, archived_tool = 'Claude'
  where id = recall;
  select count(*) into n from public.projects
  where id = recall and archived_at = t and archived_by = m_profile and archived_tool is null and brief = 'Still archived.';
  r := r || format(E'\n%s member: other changes to an archived project leave when, who and which tool alone', case when n = 1 then 'ok  ' else 'FAIL' end);
  update public.projects set archived_by = m_profile, archived_tool = 'Claude' where id = whiskr;
  select count(*) into n from public.projects where id = whiskr and archived_by is null and archived_tool is null;
  r := r || format(E'\n%s member: can''t say who archived a project that isn''t archived', case when n = 1 then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'none', true);

  -- In Whyspace: someone with limited access ------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_limited, true);
  begin
    update public.projects set archived_at = now() where id = whiskr;
    r := r || E'\nFAIL limited: archived Whiskr';
  exception when others then
    r := r || format(E'\n%s limited: can''t archive the project they''re in (%s)',
      case when sqlstate = '42501' and sqlerrm like 'With limited access you can''t archive a project.%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  update public.projects set brief = 'A swipe app where cats find playdates.' where id = whiskr;
  select count(*) into n from public.projects where id = whiskr and brief = 'A swipe app where cats find playdates.' and archived_at is null;
  r := r || format(E'\n%s limited: can still change the brief, as before', case when n = 1 then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.projects where id = recall;
  r := r || format(E'\n%s limited: doesn''t see Recall, archived or not (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  -- Lee can't bring back Whiskr either, once a member archived it.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_member, true);
  update public.projects set archived_at = now() where id = whiskr;
  perform set_config('request.jwt.claims', as_limited, true);
  begin
    update public.projects set archived_at = null where id = whiskr;
    r := r || E'\nFAIL limited: brought Whiskr back';
  exception when others then
    r := r || format(E'\n%s limited: can''t bring back the project they''re in (%s)',
      case when sqlstate = '42501' and sqlerrm like 'With limited access you can''t bring a project back.%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  select count(*) into n from public.projects where id = whiskr and archived_at is not null;
  r := r || format(E'\n%s limited: still sees Whiskr while it''s archived', case when n = 1 then 'ok  ' else 'FAIL' end);
  perform set_config('request.jwt.claims', as_member, true);
  update public.projects set archived_at = null where id = whiskr;
  select count(*) into n from public.projects where id = whiskr and archived_at is null and archived_by is null and archived_tool is null;
  r := r || format(E'\n%s member: bringing it back clears who archived it', case when n = 1 then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'none', true);

  -- Claude, outside the connector ---------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  update public.projects set archived_at = now() where id = whiskr;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Claude, outside the connector: archives nothing straight in the table (%s rows)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.create_project(labs, 'Made around the connector');
    r := r || E'\nFAIL Claude: started a project around the connector';
  exception when others then
    r := r || E'\nok   Claude: can''t start a project around the connector';
  end;
  begin
    perform set_config('request.path', '/projects', true);
    perform public.check_request();
    r := r || E'\nFAIL Claude: the request check let it change projects directly';
  exception when others then
    r := r || E'\nok   Claude: the request check keeps it away from the projects table';
  end;
  begin
    perform set_config('request.path', '/rpc/connector_create_project', true);
    perform public.check_request();
    perform set_config('request.path', '/rpc/connector_archive_project', true);
    perform public.check_request();
    r := r || E'\nok   Claude: the request check lets it start and archive projects through the connector';
  exception when others then
    r := r || E'\nFAIL Claude: the request check stopped a project function';
  end;
  perform set_config('role', 'none', true);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_member, true);
  begin
    perform public.connector_create_project('Not through a tool');
    r := r || E'\nFAIL member: used a connector function without an AI tool';
  exception when others then
    r := r || E'\nok   member: the project functions are for connected AI tools only';
  end;
  perform set_config('role', 'none', true);

  -- Claude lists ------------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_member, true);
  update public.projects set archived_at = now() where id = recall;
  perform set_config('role', 'none', true);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_projects();
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s Claude: lists both workspaces, owner of one and member of the other (%s)',
    case when jsonb_array_length(j -> 'workspaces') = 2
              and exists (select 1 from jsonb_array_elements(j -> 'workspaces') w where (w ->> 'id')::uuid = labs and w ->> 'access' = 'member')
              and exists (select 1 from jsonb_array_elements(j -> 'workspaces') w where (w ->> 'id')::uuid = studio and w ->> 'access' = 'owner')
         then 'ok  ' else 'FAIL' end, j -> 'workspaces');
  r := r || format(E'\n%s Claude: Recall is listed apart as archived, by whom, and not with the rest',
    case when exists (select 1 from jsonb_array_elements(j -> 'archived') a
                      where (a ->> 'id')::uuid = recall and a ->> 'archived' = 'true' and a ->> 'archived_by' = 'Morgan Member'
                        and a ->> 'archived_on' = to_char(now(), 'YYYY-MM-DD') and a -> 'archived_with' is null)
              and not exists (select 1 from jsonb_array_elements(j -> 'projects') p where (p ->> 'id')::uuid = recall)
              and exists (select 1 from jsonb_array_elements(j -> 'projects') p where (p ->> 'id')::uuid = whiskr)
         then 'ok  ' else 'FAIL' end);

  -- Claude starts a project ----------------------------------------------------------------------
  begin
    perform public.connector_create_project('Promo video');
    r := r || E'\nFAIL Claude: started a project without saying which of two workspaces';
  exception when others then
    r := r || format(E'\n%s Claude: in two workspaces, it''s asked to say which (%s)',
      case when sqlstate = '22023' and sqlerrm like 'Say which workspace%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_create_project('  Promo   video ', '  A 30 second video for the launch.  ', labs, 'camera');
  perform set_config('whyspace.connector', '', true);  -- new request
  made := (j #>> '{project,id}')::uuid;
  r := r || format(E'\n%s Claude: starting a project answers new, with its tidy name, brief and workspace (%s)',
    case when j ->> 'saved' = 'new' and j #>> '{project,name}' = 'Promo video'
              and j #>> '{project,brief}' = 'A 30 second video for the launch.'
              and j #>> '{project,workspace}' = 'Litterbox Labs' and (j #>> '{project,workspace_id}')::uuid = labs
              and j #> '{project,archived}' is null
         then 'ok  ' else 'FAIL' end, j);
  perform set_config('role', 'none', true);
  select count(*) into n from public.projects where id = made and created_by = m_profile and icon = 'camera'
    and color in ('apricot', 'sky', 'rose', 'leaf') and archived_at is null;
  r := r || format(E'\n%s Claude: the project is Morgan''s, with the icon Claude picked and a pigment from its name', case when n = 1 then 'ok  ' else 'FAIL' end);
  select count(*) into v from public.project_members pm
  join public.workspace_members wm on wm.profile_id = pm.profile_id and wm.workspace_id = labs
  where pm.project_id = made and not wm.limited and wm.left_at is null;
  select count(*) into n from public.workspace_members where workspace_id = labs and not limited and left_at is null;
  r := r || format(E'\n%s Claude: every member of the workspace is in it (%s of %s), and nobody with limited access',
    case when v::int = n and not exists (
      select 1 from public.project_members pm join public.workspace_members wm on wm.profile_id = pm.profile_id and wm.workspace_id = labs
      where pm.project_id = made and wm.limited) then 'ok  ' else 'FAIL' end, v, n);
  select count(*) into n from public.project_members where project_id = made and profile_id = m_profile and pinned;
  r := r || format(E'\n%s Claude: it''s pinned in Morgan''s sidebar', case when n = 1 then 'ok  ' else 'FAIL' end);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_create_project('promo VIDEO', 'Another brief.', labs);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s Claude: the same name again, in another case, finds the one already there (%s)',
    case when j ->> 'saved' = 'exists' and (j #>> '{project,id}')::uuid = made and j #>> '{project,brief}' = 'A 30 second video for the launch.'
         then 'ok  ' else 'FAIL' end, j ->> 'saved');
  j := public.connector_create_project('Recall', null, labs);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s Claude: the name of an archived project finds it, archived (%s)',
    case when j ->> 'saved' = 'archived' and (j #>> '{project,id}')::uuid = recall and j #>> '{project,archived}' = 'true'
         then 'ok  ' else 'FAIL' end, j ->> 'saved');
  j := public.connector_create_project('Studio notes', null, studio, 'dragon');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.projects
  where id = (j #>> '{project,id}')::uuid and workspace_id = studio
    and icon in ('star', 'rocket', 'target', 'bulb', 'globe', 'book', 'leaf', 'heart');
  r := r || format(E'\n%s Claude: an icon the app doesn''t have becomes one picked from the name', case when n = 1 then 'ok  ' else 'FAIL' end);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  foreach v in array array['', '   ', repeat('n', 81)] loop
    begin
      perform public.connector_create_project(v, null, labs);
      r := r || format(E'\nFAIL Claude: started a project named %L', left(v, 10));
    exception when others then
      r := r || format(E'\n%s Claude: a name that''s empty or over 80 characters is turned down (%s)',
        case when sqlstate = '22023' then 'ok  ' else 'FAIL' end, sqlerrm);
    end;
    perform set_config('whyspace.connector', '', true);  -- new request
  end loop;
  begin
    perform public.connector_create_project('Long brief', repeat('b', 281), labs);
    r := r || E'\nFAIL Claude: saved a brief over 280 characters';
  exception when others then
    r := r || format(E'\n%s Claude: a brief over 280 characters is turned down (%s)',
      case when sqlstate = '22023' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_create_project('Somewhere else', null, gen_random_uuid());
    r := r || E'\nFAIL Claude: started a project in a workspace Morgan isn''t in';
  exception when others then
    r := r || format(E'\n%s Claude: a workspace that isn''t Morgan''s is turned down (%s)',
      case when sqlstate = '42501' and sqlerrm = 'That workspace isn''t one of yours.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);

  -- Claude archives and brings back ----------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_archive_project(made);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s Claude: archiving answers archived, by Morgan, with Claude (%s)',
    case when j ->> 'did' = 'archived' and j #>> '{project,archived}' = 'true' and j #>> '{project,archived_by}' = 'Morgan Member'
              and j #>> '{project,archived_with}' = 'Claude' and j #>> '{project,archived_on}' = to_char(now(), 'YYYY-MM-DD')
         then 'ok  ' else 'FAIL' end, j);
  perform set_config('role', 'none', true);
  select count(*) into n from public.projects where id = made and archived_at is not null and archived_by = m_profile and archived_tool = 'Claude';
  r := r || format(E'\n%s Claude: the project notes Morgan and Claude', case when n = 1 then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.project_members where project_id = made;
  r := r || format(E'\n%s Claude: archiving keeps everyone in it (%s)', case when n > 0 then 'ok  ' else 'FAIL' end, n);
  select current_setting('whyspace.archive_tool', true) into v;
  r := r || format(E'\n%s Claude: the tool''s name is forgotten after the archive (%L)', case when coalesce(v, '') = '' then 'ok  ' else 'FAIL' end, v);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_archive_project(made, false);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s Claude: archiving it again changes nothing (%s)', case when j ->> 'did' = 'unchanged' then 'ok  ' else 'FAIL' end, j ->> 'did');
  perform set_config('request.jwt.claims', as_chatgpt, true);
  j := public.connector_archive_project(made, true);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s ChatGPT: bringing it back answers brought_back, with nobody noted (%s)',
    case when j ->> 'did' = 'brought_back' and j #> '{project,archived}' is null and j #> '{project,archived_by}' is null then 'ok  ' else 'FAIL' end, j);
  j := public.connector_archive_project(made, true);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s ChatGPT: bringing back a project that isn''t archived changes nothing (%s)', case when j ->> 'did' = 'unchanged' then 'ok  ' else 'FAIL' end, j ->> 'did');
  j := public.connector_archive_project(made);
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.projects where id = made and archived_tool = 'ChatGPT' and archived_by = m_profile;
  r := r || format(E'\n%s ChatGPT: archiving notes ChatGPT', case when n = 1 then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_member, true);
  update public.projects set archived_at = null where id = made;
  update public.projects set archived_at = now() where id = made;
  perform set_config('role', 'none', true);
  select count(*) into n from public.projects where id = made and archived_tool is null and archived_by = m_profile;
  r := r || format(E'\n%s member: archiving it again in Whyspace notes no tool', case when n = 1 then 'ok  ' else 'FAIL' end);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  begin
    perform public.connector_archive_project(gen_random_uuid());
    r := r || E'\nFAIL Claude: archived a project that isn''t Morgan''s';
  exception when others then
    r := r || format(E'\n%s Claude: a project that isn''t Morgan''s is turned down (%s)',
      case when sqlstate = '42501' and sqlerrm = 'That project isn''t one of yours.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);

  -- Lee's Claude, with limited access ---------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_limited_claude, true);
  j := public.connector_projects();
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s limited Claude: lists one workspace with limited access, and only Whiskr (%s)',
    case when jsonb_array_length(j -> 'workspaces') = 1 and j #>> '{workspaces,0,access}' = 'limited'
              and jsonb_array_length(j -> 'projects') = 1 and (j #>> '{projects,0,id}')::uuid = whiskr
              and j -> 'archived' is null
         then 'ok  ' else 'FAIL' end, j);
  begin
    perform public.connector_create_project('Guest project');
    r := r || E'\nFAIL limited Claude: started a project';
  exception when others then
    r := r || format(E'\n%s limited Claude: can''t start a project (%s)',
      case when sqlstate = '42501' and sqlerrm like 'With limited access you can''t start a project.%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_archive_project(whiskr);
    r := r || E'\nFAIL limited Claude: archived Whiskr';
  exception when others then
    r := r || format(E'\n%s limited Claude: can''t archive the project they''re in (%s)',
      case when sqlstate = '42501' and sqlerrm like 'With limited access you can''t archive a project.%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_archive_project(made, true);
    r := r || E'\nFAIL limited Claude: brought back a project they aren''t in';
  exception when others then
    r := r || format(E'\n%s limited Claude: a project they aren''t in is not theirs (%s)',
      case when sqlstate = '42501' and sqlerrm = 'That project isn''t one of yours.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.projects where id = whiskr and archived_at is null;
  r := r || format(E'\n%s limited Claude: Whiskr is still there', case when n = 1 then 'ok  ' else 'FAIL' end);

  -- Too many ---------------------------------------------------------------------------------------------
  insert into public.projects (workspace_id, name, created_by)
  select studio, 'Made in a rush ' || g, m_profile from generate_series(1, 20) g;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  begin
    perform public.connector_create_project('One more', null, studio);
    r := r || E'\nFAIL a tool that started 20 projects in an hour started another';
  exception when others then
    r := r || format(E'\n%s a tool that started 20 projects in an hour is asked to stop (%s)',
      case when sqlerrm like '%20 new projects%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);

  update public.projects set archived_at = now(), archived_by = m_profile, archived_tool = 'Claude'
  where workspace_id = studio and name like 'Made in a rush %' and name <> 'Made in a rush 20';
  select id into rush_first from public.projects where workspace_id = studio and name = 'Made in a rush 1';
  select id into rush_last from public.projects where workspace_id = studio and name = 'Made in a rush 20';
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  begin
    perform public.connector_archive_project(rush_last);
    r := r || E'\nFAIL a tool that archived 19 projects in an hour archived another';
  exception when others then
    r := r || format(E'\n%s a tool that archived 10 projects in an hour is asked to stop (%s)',
      case when sqlerrm like '%10 projects archived%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_archive_project(rush_first, true);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s bringing one back still works after that (%s)', case when j ->> 'did' = 'brought_back' then 'ok  ' else 'FAIL' end, j ->> 'did');
  perform set_config('role', 'none', true);

  -- Disconnecting works at once ---------------------------------------------------------------------
  update auth.oauth_consents set revoked_at = now() where user_id = m_uid and client_id = chatgpt;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_chatgpt, true);
  begin
    perform public.connector_archive_project(whiskr);
    r := r || E'\nFAIL a disconnected tool: still archived a project';
  exception when others then
    r := r || format(E'\n%s a disconnected tool: is turned away at once (%s)',
      case when sqlstate = '28000' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform set_config('whyspace.connector', '', true);
  perform set_config('role', 'none', true);

  raise exception E'Project checks (all rolled back):%', r;
end;
$$;
