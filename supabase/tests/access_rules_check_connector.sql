-- Access rule checks for connected AI tools (the migration connector_for_ai_tools, and
-- ai_tools_named_by_address, gemini_by_all_its_addresses and grok_and_perplexity_by_address for the
-- names of Gemini, Grok Build, Grok and Perplexity).
-- Paste into the Supabase SQL editor and run it on a database with the seed.
-- Like the other two check files, it makes up people and tools inside one
-- transaction, tries what each should and shouldn't be able to do, then throws
-- an error on purpose so everything rolls back.
-- Read the results in that error message: every line should start with "ok".
--
-- A token from a connected AI tool is the member's sign-in with a client_id in
-- it. Each API request is its own transaction, so between requests these checks
-- switch the connector's pass off again by hand (the "new request" lines).

do $$
declare
  r text := '';
  t_uid uuid := gen_random_uuid();   -- a Whiskr member who connected Claude
  o_uid uuid := gen_random_uuid();   -- signed up, but in no workspace yet
  t_profile uuid;
  claude uuid := gen_random_uuid();
  chatgpt uuid := gen_random_uuid();
  lookalike uuid := gen_random_uuid();
  local_app uuid := gen_random_uuid();
  gemini uuid := gen_random_uuid();
  gemini_lookalike uuid := gen_random_uuid();
  gemini_full uuid := gen_random_uuid();
  gemini_testing_only uuid := gen_random_uuid();
  gemini_and_elsewhere uuid := gen_random_uuid();
  grok uuid := gen_random_uuid();
  grok_local uuid := gen_random_uuid();
  grok_mixed uuid := gen_random_uuid();
  grok_com uuid := gen_random_uuid();
  grok_com_elsewhere uuid := gen_random_uuid();
  perplexity uuid := gen_random_uuid();
  perplexity_lookalike uuid := gen_random_uuid();
  perplexity_and_elsewhere uuid := gen_random_uuid();
  codex uuid := gen_random_uuid();
  name_taker uuid := gen_random_uuid();
  grok_taker uuid := gen_random_uuid();
  -- From the seed
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  trevor uuid := (select id from public.profiles where email = 'trevor@whiskr.example');
  whiskr_brand uuid;
  recall_concept uuid;
  d_blue uuid;
  d_five uuid;
  d_guess uuid;      -- a decision Keller logged (a guess until logged meant decided)
  d_open uuid;       -- an open question, made below
  whiskr_decisions int;
  -- Made during the checks
  as_person text;
  as_tool text;
  as_tool_unconnected text;
  as_tool_outsider text;
  j jsonb;
  d1 uuid;
  d2 uuid;
  chat1 uuid;
  n int;
  m int;
  v text;
begin
  select id into whiskr_brand from public.threads where project_id = whiskr and name = 'Brand';
  select id into recall_concept from public.threads where project_id = recall and name = 'Concept';
  select id into d_blue from public.decisions where project_id = whiskr and title = 'Change the brand color from red to blue';
  select id into d_five from public.decisions where project_id = recall and title = 'Generate five practice questions from one course PDF';
  select id into d_guess from public.decisions where project_id = whiskr and title = 'Make the promo video 15 seconds';
  insert into public.decisions (project_id, title, state, author_id)
    values (whiskr, 'Which shelter gets the first posters?', 'open', trevor) returning id into d_open;
  select count(*) into whiskr_decisions from public.decisions where project_id = whiskr and withdrawn_at is null;

  -- Made-up accounts, tools and connections, only inside this transaction.
  insert into auth.users (id, email) values
    (t_uid, 'rls.tool@test.example'), (o_uid, 'rls.tool.outsider@test.example');
  insert into public.profiles (user_id, name, email) values (t_uid, 'Tool tester', 'rls.tool@test.example')
    returning id into t_profile;
  insert into public.project_members (project_id, profile_id) values (whiskr, t_profile);
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method) values
    (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none'),
    (chatgpt, 'dynamic', 'https://chatgpt.com/connector_platform_oauth_redirect,https://chatgpt.com/connector/oauth/abc123', 'authorization_code,refresh_token', 'ChatGPT', 'public', 'none'),
    (lookalike, 'dynamic', 'https://claude.ai:443@elsewhere.example/callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none'),
    (local_app, 'dynamic', 'http://127.0.0.1:33418/callback,http://localhost:33418/callback', 'authorization_code,refresh_token', 'Claude Code', 'public', 'none'),
    (gemini, 'dynamic', 'https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-31337-mcp.whyspace.app', 'authorization_code,refresh_token', 'Gemini', 'public', 'none'),
    (gemini_lookalike, 'dynamic', 'https://oauth-redirect.googleusercontent.com/r/someones-cloud-project', 'authorization_code,refresh_token', 'Gemini', 'public', 'none'),
    (gemini_full, 'dynamic', 'https://oauth-redirect-sandbox.googleusercontent.com/r/user_bound_custom-mcp-0a1b2c3d4e5f60718293a4b5,https://oauth-redirect-test.googleusercontent.com/r/user_bound_custom-mcp-0a1b2c3d4e5f60718293a4b5,https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-0a1b2c3d4e5f60718293a4b5,https://oauth-redirect-sandbox.googleusercontent.com/a/user_bound_custom-mcp-0a1b2c3d4e5f60718293a4b5,https://oauth-redirect-test.googleusercontent.com/a/user_bound_custom-mcp-0a1b2c3d4e5f60718293a4b5,https://oauth-redirect.googleusercontent.com/a/user_bound_custom-mcp-0a1b2c3d4e5f60718293a4b5', 'authorization_code,refresh_token', 'Google', 'public', 'none'),
    (gemini_testing_only, 'dynamic', 'https://oauth-redirect-sandbox.googleusercontent.com/r/user_bound_custom-mcp-0a1b2c,https://oauth-redirect.googleusercontent.com/a/user_bound_custom-mcp-0a1b2c', 'authorization_code,refresh_token', 'Gemini', 'public', 'none'),
    (gemini_and_elsewhere, 'dynamic', 'https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-0a1b2c,https://oauth-redirect-staging.googleusercontent.com/r/user_bound_custom-mcp-0a1b2c', 'authorization_code,refresh_token', 'Google', 'public', 'none'),
    (grok, 'dynamic', 'cursor://anysphere.cursor-mcp/oauth/callback,https://www.cursor.com/agents/mcp/oauth/callback,http://localhost:8787/callback,https://grok.com/connectors-oauth-exchange-code/', 'authorization_code,refresh_token', 'Cursor', 'public', 'none'),
    (grok_local, 'dynamic', 'http://localhost:8787/callback,http://127.0.0.1:8787/callback,https://grok.com/connectors-oauth-exchange-code/', 'authorization_code,refresh_token', 'Grok Build', 'public', 'none'),
    (grok_mixed, 'dynamic', 'https://www.cursor.com/bot/mcp/oauth/callback,https://elsewhere.example/callback', 'authorization_code,refresh_token', 'Grok Build', 'public', 'none'),
    (grok_com, 'dynamic', 'https://grok.com/connectors-oauth-exchange-code/', 'authorization_code,refresh_token', 'Grok', 'public', 'none'),
    (grok_com_elsewhere, 'dynamic', 'https://grok.com/connectors-oauth-exchange-code', 'authorization_code,refresh_token', 'Grok', 'public', 'none'),
    (perplexity, 'dynamic', 'https://www.perplexity.ai/rest/connections/oauth_callback,https://enterprise.perplexity.ai/rest/connections/oauth_callback', 'authorization_code,refresh_token', 'Perplexity', 'public', 'none'),
    (perplexity_lookalike, 'dynamic', 'https://www.perplexity.ai/somewhere/else', 'authorization_code,refresh_token', 'Perplexity', 'public', 'none'),
    (perplexity_and_elsewhere, 'dynamic', 'https://www.perplexity.ai/rest/connections/oauth_callback,https://elsewhere.example/callback', 'authorization_code,refresh_token', 'Perplexity', 'public', 'none'),
    (codex, 'dynamic', 'http://127.0.0.1/callback', 'authorization_code,refresh_token', 'Codex', 'public', 'none'),
    (name_taker, 'dynamic', 'http://localhost:4000/callback', 'authorization_code,refresh_token', E'Gemi\u200bni', 'public', 'none'),
    (grok_taker, 'dynamic', 'http://localhost:4000/callback', 'authorization_code,refresh_token', ' GROK ', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values
    (gen_random_uuid(), t_uid, claude, 'email'), (gen_random_uuid(), o_uid, claude, 'email');

  as_person := json_build_object('sub', t_uid, 'role', 'authenticated')::text;
  as_tool := json_build_object('sub', t_uid, 'role', 'authenticated', 'client_id', claude)::text;
  as_tool_unconnected := json_build_object('sub', t_uid, 'role', 'authenticated', 'client_id', chatgpt)::text;
  as_tool_outsider := json_build_object('sub', o_uid, 'role', 'authenticated', 'client_id', claude)::text;

  -- Naming the tool ---------------------------------------------------------------
  select string_agg(private.tool_name(c), ', ' order by o) into v
  from unnest(array[claude, chatgpt, lookalike, local_app]) with ordinality as x (c, o);
  r := r || format(E'\n%s tool names come from where the tool sends people back to (%s)',
    case when v = 'Claude, ChatGPT, AI tool, Claude Code' then 'ok  ' else 'FAIL' end, v);
  select string_agg(private.tool_name(c), ', ' order by o) into v
  from unnest(array[gemini, gemini_lookalike]) with ordinality as x (c, o);
  r := r || format(E'\n%s Gemini only at its own path on Google''s shared relay (%s)',
    case when v = 'Gemini, AI tool' then 'ok  ' else 'FAIL' end, v);
  select string_agg(private.tool_name(c), ', ' order by o) into v
  from unnest(array[gemini_full, gemini_testing_only, gemini_and_elsewhere]) with ordinality as x (c, o);
  r := r || format(E'\n%s Gemini with the relay''s testing addresses beside its own, never without it (%s)',
    case when v = 'Gemini, AI tool, Google' then 'ok  ' else 'FAIL' end, v);
  select string_agg(private.tool_name(c), ', ' order by o) into v
  from unnest(array[grok, grok_local, grok_mixed]) with ordinality as x (c, o);
  r := r || format(E'\n%s Grok Build by its cloud address, with its desktop app''s beside it, and nowhere else (%s)',
    case when v = 'Grok Build, AI tool, AI tool' then 'ok  ' else 'FAIL' end, v);
  select string_agg(private.tool_name(c), ', ' order by o) into v
  from unnest(array[grok_com, grok_com_elsewhere]) with ordinality as x (c, o);
  r := r || format(E'\n%s Grok only at grok.com''s exchange page, with its trailing slash (%s)',
    case when v = 'Grok, AI tool' then 'ok  ' else 'FAIL' end, v);
  select string_agg(private.tool_name(c), ', ' order by o) into v
  from unnest(array[perplexity, perplexity_lookalike, perplexity_and_elsewhere]) with ordinality as x (c, o);
  r := r || format(E'\n%s Perplexity only at its own path, on its own hosts and nowhere else (%s)',
    case when v = 'Perplexity, AI tool, AI tool' then 'ok  ' else 'FAIL' end, v);
  v := private.tool_name(codex);
  r := r || format(E'\n%s Codex, on this computer, keeps the name it gives itself (%s)',
    case when v = 'Codex' then 'ok  ' else 'FAIL' end, v);
  select string_agg(private.tool_name(c), ', ' order by o) into v
  from unnest(array[name_taker, grok_taker]) with ordinality as x (c, o);
  r := r || format(E'\n%s a tool can''t take a known name by hiding a character in it or changing its case (%s)',
    case when v = 'AI tool, AI tool' then 'ok  ' else 'FAIL' end, v);

  -- The member, signed in to Whyspace themselves -----------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_person, true);
  select count(*) into n from public.decisions where project_id = whiskr and withdrawn_at is null;
  r := r || format(E'\n%s member: still sees Whiskr''s %s decisions (saw %s)', case when n = whiskr_decisions then 'ok  ' else 'FAIL' end, whiskr_decisions, n);
  begin
    perform public.connector_projects();
    r := r || E'\nFAIL member: used a connector function without an AI tool';
  exception when others then
    r := r || E'\nok   member: the connector''s functions are for connected AI tools only';
  end;
  begin
    perform set_config('request.path', '/decisions', true);
    perform public.check_request();
    perform set_config('request.path', '/rpc/search_all', true);
    perform public.check_request();
    r := r || E'\nok   member: the request check lets a person through everywhere';
  exception when others then
    r := r || E'\nFAIL member: the request check stopped a person';
  end;
  perform set_config('role', 'none', true);

  -- Signed out ---------------------------------------------------------------------
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin
    perform set_config('request.path', '/decisions', true);
    perform public.check_request();
    r := r || E'\nok   signed out: the request check runs for a visitor';
  exception when others then
    r := r || E'\nFAIL signed out: the request check failed for a visitor';
  end;
  begin
    perform public.connector_projects();
    r := r || E'\nFAIL signed out: used a connector function';
  exception when others then
    r := r || E'\nok   signed out: can''t use the connector''s functions';
  end;
  perform set_config('role', 'none', true);

  -- The member's Claude, outside the connector ----------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_tool, true);
  select (select count(*) from public.projects) + (select count(*) from public.threads)
       + (select count(*) from public.decisions) + (select count(*) from public.decision_sources)
       + (select count(*) from public.clashes) + (select count(*) from public.profiles)
       + (select count(*) from public.project_members) + (select count(*) from public.workspaces)
       + (select count(*) from public.tool_chats) + (select count(*) from public.knots)
       + (select count(*) from public.artifacts) + (select count(*) from public.chats)
       + (select count(*) from public.chat_messages) + (select count(*) from public.notices)
       + (select count(*) from storage.objects)
       + (select count(*) from public.search_all('blue')) + (select count(*) from public.my_connected_tools()) into n;
  r := r || format(E'\n%s AI tool, outside the connector: sees nothing at all (saw %s rows)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    select count(*) into n from public.tool_connections;
    r := r || E'\nFAIL AI tool, outside the connector: read the connection records';
  exception when others then
    r := r || E'\nok   AI tool, outside the connector: can''t read the connection records';
  end;
  begin
    insert into public.decisions (project_id, title, why, author_id) values (whiskr, 'Slipped in', 'No.', t_profile);
    r := r || E'\nFAIL AI tool, outside the connector: logged a decision straight into the table';
  exception when others then
    r := r || E'\nok   AI tool, outside the connector: can''t write a decision straight into the table';
  end;
  update public.decisions set state = 'confirmed' where id = d_guess;
  get diagnostics n = row_count;
  r := r || format(E'\n%s AI tool, outside the connector: can''t confirm a decision (changed %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  delete from public.decisions where project_id = whiskr;
  get diagnostics n = row_count;
  r := r || format(E'\n%s AI tool, outside the connector: can''t delete decisions (deleted %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  update public.profiles set name = 'Renamed by a tool' where id = t_profile;
  get diagnostics n = row_count;
  r := r || format(E'\n%s AI tool, outside the connector: can''t change its member''s profile (changed %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('avatars', t_profile || '/photo.png', t_uid::text);
    r := r || E'\nFAIL AI tool, outside the connector: uploaded a photo';
  exception when others then
    r := r || E'\nok   AI tool, outside the connector: can''t upload files';
  end;
  begin
    perform set_config('request.path', '/decisions', true);
    perform public.check_request();
    r := r || E'\nFAIL AI tool: the request check let it reach a table';
  exception when others then
    r := r || E'\nok   AI tool: the request check stops it at a table';
  end;
  begin
    perform set_config('request.path', '/rpc/search_all', true);
    perform public.check_request();
    r := r || E'\nFAIL AI tool: the request check let it call another function';
  exception when others then
    r := r || E'\nok   AI tool: the request check stops it at any other function';
  end;
  begin
    perform set_config('request.path', '/rpc/connector_projects/../../decisions', true);
    perform public.check_request();
    r := r || E'\nFAIL AI tool: the request check let a crooked path through';
  exception when others then
    r := r || E'\nok   AI tool: the request check stops a crooked path';
  end;
  begin
    perform set_config('request.path', '/rpc/connector_log_decision', true);
    perform public.check_request();
    r := r || E'\nok   AI tool: the request check lets it call the connector''s functions';
  exception when others then
    r := r || E'\nFAIL AI tool: the request check stopped a connector function';
  end;

  -- The member's Claude, through the connector ------------------------------------------
  j := public.connector_hello();
  r := r || format(E'\n%s AI tool: says hello as Claude, with the email still to send (%s)',
    case when j ->> 'tool' = 'Claude' and (j ->> 'email_owed')::boolean and j ->> 'email' is null then 'ok  ' else 'FAIL' end, j);
  j := public.connector_claim_email();
  r := r || format(E'\n%s AI tool: the first claim gets the member''s address (%s)',
    case when (j ->> 'claimed')::boolean and j ->> 'email' = 'rls.tool@test.example' then 'ok  ' else 'FAIL' end, j ->> 'email');
  j := public.connector_claim_email();
  r := r || format(E'\n%s AI tool: a second claim gets nothing, so the email goes out once',
    case when not (j ->> 'claimed')::boolean and j ->> 'email' is null and not (j ->> 'email_owed')::boolean then 'ok  ' else 'FAIL' end);
  perform set_config('whyspace.connector', '', true);  -- new request

  j := public.connector_projects();
  r := r || format(E'\n%s AI tool: lists its member''s projects and threads, and only those (%s)',
    case when jsonb_array_length(j -> 'projects') = 1 and j #>> '{projects,0,name}' = 'Whiskr'
          and jsonb_array_length(j #> '{projects,0,threads}') >= 4 and j ->> 'member' = 'Tool tester' then 'ok  ' else 'FAIL' end,
    (select string_agg(p ->> 'name', ', ') from jsonb_array_elements(j -> 'projects') p));
  perform set_config('whyspace.connector', '', true);  -- new request

  j := public.connector_find_decisions('which color is the brand now');
  r := r || format(E'\n%s AI tool: finds the blue decision by its words, confirmed first (first: %s)',
    case when j #>> '{decisions,0,id}' = d_blue::text and j #>> '{decisions,0,mark}' = 'Confirmed' then 'ok  ' else 'FAIL' end,
    j #>> '{decisions,0,title}');
  select count(*) into n from jsonb_array_elements(public.connector_find_decisions('practice questions course PDF') -> 'decisions');
  r := r || format(E'\n%s AI tool: finds nothing from a project its member isn''t in (found %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.connector_find_decisions('questions', recall);
    r := r || E'\nFAIL AI tool: searched inside Recall';
  exception when others then
    r := r || E'\nok   AI tool: can''t search inside a project its member isn''t in';
  end;
  begin
    perform public.connector_decision(d_five);
    r := r || E'\nFAIL AI tool: opened a Recall decision';
  exception when others then
    r := r || E'\nok   AI tool: can''t open a decision from another project';
  end;
  j := public.connector_decision((select id from public.decisions where title = 'Make the end card red, like the old logo'));
  r := r || format(E'\n%s AI tool: gets a decision with its clash and sources (%s, clashes with: %s)',
    case when j ->> 'mark' = 'Clash' and j #>> '{clashes_with,0,decision,id}' = d_blue::text
          and jsonb_array_length(j -> 'sources') = 1 then 'ok  ' else 'FAIL' end,
    j ->> 'mark', j #>> '{clashes_with,0,decision,title}');
  perform set_config('whyspace.connector', '', true);  -- new request

  -- Logging
  j := public.connector_log_decision(whiskr, '  Make the end   card red again ', null, whiskr_brand,
    'Let''s bring the red back for the end card.', null, 'End card colors');
  d1 := (j #>> '{decision,id}')::uuid;
  chat1 := (j ->> 'chat_id')::uuid;
  select count(*) into n from public.decisions d
  where d.id = d1 and d.state = 'confirmed' and d.author_id = t_profile and d.logged_by_tool = 'Claude'
    and d.tool_chat_id = chat1 and d.confirmed_by = t_profile and d.title = 'Make the end card red again' and d.thread_id = whiskr_brand;
  r := r || format(E'\n%s AI tool: logs a decision as decided by its member, from their chat (%s, %s)',
    case when n = 1 and j ->> 'saved' = 'new' and j #>> '{decision,mark}' = 'Confirmed' and j #>> '{decision,decided_by}' = 'Tool tester' then 'ok  ' else 'FAIL' end,
    j ->> 'saved', j #>> '{decision,mark}');
  r := r || format(E'\n%s AI tool: is told the decision has no why yet', case when (j ->> 'needs_why')::boolean then 'ok  ' else 'FAIL' end);
  select count(*) into n from jsonb_array_elements(j -> 'related_confirmed') x where x ->> 'id' = d_blue::text;
  r := r || format(E'\n%s AI tool: gets the confirmed blue decision back to check for a clash (%s related)',
    case when n = 1 then 'ok  ' else 'FAIL' end, jsonb_array_length(j -> 'related_confirmed'));
  select count(*) into n from public.tool_chats c
  where c.id = chat1 and c.profile_id = t_profile and c.tool = 'Claude' and c.oauth_client_id = claude and c.title = 'End card colors' and c.reviewed_at is null;
  r := r || format(E'\n%s AI tool: the chat is its member''s, named, and waiting for their review', case when n = 1 then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.decision_sources s
  where s.decision_id = d1 and s.kind = 'chat' and s.tool = 'Claude' and s.label = 'Tool''s chat with Claude' and s.quote = 'Let''s bring the red back for the end card.';
  r := r || format(E'\n%s AI tool: the source keeps the member''s own words', case when n = 1 then 'ok  ' else 'FAIL' end);
  perform set_config('whyspace.connector', '', true);  -- new request

  j := public.connector_log_decision(whiskr, 'make the end card red again', 'People know the red logo from the posters.');
  select count(*) into n from public.decisions d where d.author_id = t_profile;
  r := r || format(E'\n%s AI tool: logging the same decision again adds its why and no second decision (%s, %s of them)',
    case when j ->> 'saved' = 'updated' and (j #>> '{decision,id}')::uuid = d1 and n = 1 and not (j ->> 'needs_why')::boolean
          and (j ->> 'chat_id')::uuid = chat1 then 'ok  ' else 'FAIL' end, j ->> 'saved', n);
  perform set_config('whyspace.connector', '', true);  -- new request

  j := public.connector_log_decision(null, 'Make the end card red, like the old posters', null, null, null, null, null, d1,
    d_blue, 'It brings red back, but the brand changed to blue because cats can''t see red.');
  select count(*) into n from public.clashes c
  where c.decision_id = d1 and c.clashes_with_id = d_blue and c.state = 'open' and c.raised_by = t_profile;
  r := r || format(E'\n%s AI tool: changes its own decision and logs the clash the member chose (%s, %s)',
    case when n = 1 and j ->> 'saved' = 'updated' and j #>> '{decision,mark}' = 'Clash'
          and j #>> '{decision,title}' = 'Make the end card red, like the old posters' then 'ok  ' else 'FAIL' end,
    j #>> '{decision,mark}', j #>> '{decision,title}');
  select count(*) into n from jsonb_array_elements(j -> 'related_confirmed') x where x ->> 'id' = d_blue::text;
  r := r || format(E'\n%s AI tool: a clash it already logged isn''t sent back again', case when n = 0 then 'ok  ' else 'FAIL' end);
  perform set_config('whyspace.connector', '', true);  -- new request

  j := public.connector_log_decision(whiskr, 'Use blue for the end card', 'It follows the brand color.', null, null, chat1, null, null, null, null, array[d_blue]);
  d2 := (j #>> '{decision,id}')::uuid;
  select count(*) into n from public.decision_links where decision_id = d2 and follows_id = d_blue;
  r := r || format(E'\n%s AI tool: a decision that builds on another is decided too, in the same chat (%s)',
    case when j #>> '{decision,mark}' = 'Confirmed' and (j ->> 'chat_id')::uuid = chat1 and n = 1 then 'ok  ' else 'FAIL' end, j #>> '{decision,mark}');
  perform set_config('whyspace.connector', '', true);  -- new request

  begin
    perform public.connector_log_decision(recall, 'Slipped into Recall', 'No.');
    r := r || E'\nFAIL AI tool: logged a decision in a project its member isn''t in';
  exception when others then
    r := r || E'\nok   AI tool: can''t log in a project its member isn''t in';
  end;
  begin
    perform public.connector_log_decision(whiskr, 'Wrong thread', 'No.', recall_concept);
    r := r || E'\nFAIL AI tool: filed a decision under another project''s thread';
  exception when others then
    r := r || E'\nok   AI tool: can''t file a decision under another project''s thread';
  end;
  begin
    perform public.connector_log_decision(whiskr, 'Clash with a question', 'No.', null, null, null, null, null, d_open, 'It disagrees.');
    r := r || E'\nFAIL AI tool: logged a clash with an open question';
  exception when others then
    r := r || E'\nok   AI tool: a clash has to be with a decision, not an open question';
  end;
  begin
    perform public.connector_log_decision(null, 'Rewritten by a tool', null, null, null, null, null, d_guess);
    r := r || E'\nFAIL AI tool: changed a teammate''s decision';
  exception when others then
    r := r || E'\nok   AI tool: can''t change a decision someone else logged';
  end;
  perform set_config('whyspace.connector', '', true);  -- new request

  select count(*) into n from public.decisions;
  r := r || format(E'\n%s AI tool: after the connector''s request, it sees nothing again (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  -- The member changes it in Whyspace; after that the tool can't touch it -------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_person, true);
  select count(*) into n from public.decisions d where d.author_id = t_profile;
  r := r || format(E'\n%s member: the refused logs left nothing behind (%s decisions from the tool, want 2)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  n := public.edit_decision(d2, 'Use the brand blue for the end card', 'It follows the brand color.', 1);
  select count(*) into m from public.decision_versions v where v.decision_id = d2 and v.number = 2 and v.saved_by = t_profile and v.tool is null;
  r := r || format(E'\n%s member: edits what their tool logged, in Whyspace (V%s)', case when n = 2 and m = 1 then 'ok  ' else 'FAIL' end, n);
  update public.tool_chats set reviewed_at = now() where id = chat1;
  perform set_config('request.jwt.claims', as_tool, true);
  begin
    perform public.connector_log_decision(null, 'Use teal for the end card', null, null, null, null, null, d2);
    r := r || E'\nFAIL AI tool: changed a decision after its member changed it in Whyspace';
  exception when others then
    r := r || E'\nok   AI tool: can''t change a decision once its member changed it in Whyspace';
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_log_decision(whiskr, 'Keep the end card to three seconds', 'Cats look away after that.');
  select count(*) into n from public.tool_chats c where c.id = chat1 and c.reviewed_at is not null;
  r := r || format(E'\n%s AI tool: a new decision within half an hour joins the same chat, which keeps when its card was last read',
    case when (j ->> 'chat_id')::uuid = chat1 and n = 1 then 'ok  ' else 'FAIL' end);
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);

  -- Other tokens ---------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_tool_unconnected, true);
  begin
    perform public.connector_projects();
    r := r || E'\nFAIL a tool the member never allowed: listed projects';
  exception when others then
    r := r || E'\nok   a tool the member never allowed: gets nothing';
  end;
  perform set_config('whyspace.connector', '', true);

  perform set_config('request.jwt.claims', as_tool_outsider, true);
  j := public.connector_projects();
  r := r || format(E'\n%s a tool whose member has no workspace yet: lists no projects (%s)',
    case when jsonb_array_length(j -> 'projects') = 0 then 'ok  ' else 'FAIL' end, jsonb_array_length(j -> 'projects'));
  perform set_config('whyspace.connector', '', true);
  begin
    perform public.connector_log_decision(whiskr, 'From nowhere', 'No.');
    r := r || E'\nFAIL a tool whose member has no workspace yet: logged a decision';
  exception when others then
    r := r || E'\nok   a tool whose member has no workspace yet: can''t log';
  end;
  perform set_config('whyspace.connector', '', true);
  perform set_config('role', 'none', true);

  -- Disconnecting works at once -------------------------------------------------------
  update auth.oauth_consents set revoked_at = now() where user_id = t_uid and client_id = claude;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_tool, true);
  begin
    perform public.connector_find_decisions('blue');
    r := r || E'\nFAIL a disconnected tool: still finds decisions with its old token';
  exception when others then
    r := r || E'\nok   a disconnected tool: is turned away at once, even with a token that hasn''t run out';
  end;
  perform set_config('whyspace.connector', '', true);
  perform set_config('role', 'none', true);

  -- The request check is switched on ----------------------------------------------------
  select coalesce(array_to_string(rolconfig, ', '), '') into v from pg_roles where rolname = 'authenticator';
  r := r || format(E'\n%s the API runs public.check_request before every request',
    case when v like '%pgrst.db_pre_request=public.check_request%' then 'ok  ' else 'FAIL' end);

  raise exception E'Connector access rule checks (all rolled back):%', r;
end;
$$;
