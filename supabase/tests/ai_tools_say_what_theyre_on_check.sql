-- Checks for AI tools in Who's on what (the migration ai_tools_say_what_theyre_on).
-- Paste into the Supabase SQL editor and run it on a database with the seed.
-- Like the other check files, it makes up people and a tool inside one transaction, tries what
-- each should and shouldn't be able to do, then throws an error on purpose so everything rolls
-- back. Read the results in that error message: every line should start with "ok".
-- Inside one transaction now() doesn't move, so time passing is played by moving live_until back.

do $$
declare
  r text := '';
  t_uid uuid := gen_random_uuid();   -- a Whiskr member who works with Claude
  o_uid uuid := gen_random_uuid();   -- another Whiskr member
  x_uid uuid := gen_random_uuid();   -- someone in no project
  claude uuid := gen_random_uuid();  -- Claude, connected by the first member
  t_profile uuid;
  o_profile uuid;
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  research uuid;
  brand uuid;
  other_thread uuid;
  doc uuid;
  doc_thread uuid;
  as_person text;
  as_other text;
  as_outsider text;
  as_tool text;
  j jsonb;
  a public.activity;
  v text;
  n int;
  first_id uuid;
begin
  select id into research from public.threads where project_id = whiskr and name = 'Research';
  select id into brand from public.threads where project_id = whiskr and name = 'Brand';
  select id into other_thread from public.threads where project_id = recall limit 1;
  select id, thread_id into doc, doc_thread from public.artifacts
  where project_id = whiskr and thread_id is not null and thread_id <> research
  order by created_at limit 1;

  insert into auth.users (id, email, aud, role) values
    (t_uid, 'on.tester@test.example', 'authenticated', 'authenticated'),
    (o_uid, 'on.other@test.example', 'authenticated', 'authenticated'),
    (x_uid, 'on.outsider@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (t_uid, 'On tester', 'on.tester@test.example')
    returning id into t_profile;
  insert into public.profiles (user_id, name, email) values (o_uid, 'On other', 'on.other@test.example')
    returning id into o_profile;
  insert into public.profiles (user_id, name, email) values (x_uid, 'On outsider', 'on.outsider@test.example');
  insert into public.project_members (project_id, profile_id) values (whiskr, t_profile), (whiskr, o_profile);
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method) values
    (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values (gen_random_uuid(), t_uid, claude, 'email');

  as_person := json_build_object('sub', t_uid, 'role', 'authenticated')::text;
  as_other := json_build_object('sub', o_uid, 'role', 'authenticated')::text;
  as_outsider := json_build_object('sub', x_uid, 'role', 'authenticated')::text;
  as_tool := json_build_object('sub', t_uid, 'role', 'authenticated', 'client_id', claude)::text;

  perform set_config('role', 'authenticated', true);

  -- Saying what it's on ---------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_tool, true);
  j := public.connector_working_on(whiskr, '  Launch   video storyboard ', research);
  select * into a from public.activity where profile_id = t_profile;
  r := r || format(E'\n%s working_on shows it: %s', case when j->>'did' = 'showing' and a.doing = 'Launch video storyboard' and a.tool = 'Claude' and a.thread_id = research and a.state = 'active' then 'ok  ' else 'FAIL' end, j);
  r := r || format(E'\n%s for 30 minutes', case when a.live_until = now() + interval '30 minutes' then 'ok  ' else 'FAIL' end);
  first_id := a.id;
  select count(*) into n from public.project_work where profile_id = t_profile and project_id = whiskr and tool = 'Claude';
  r := r || format(E'\n%s and the project is active for them (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  -- Again in the same thread: the same row, new words.
  perform set_config('role', 'none', true);
  update public.activity set live_until = now() + interval '5 minutes' where id = first_id;
  perform set_config('role', 'authenticated', true);
  j := public.connector_working_on(whiskr, 'Launch video end card', research);
  select count(*) into n from public.activity where profile_id = t_profile;
  select * into a from public.activity where id = first_id;
  r := r || format(E'\n%s again in the same thread changes that row (%s rows, %s)', case when n = 1 and a.doing = 'Launch video end card' and a.live_until = now() + interval '30 minutes' then 'ok  ' else 'FAIL' end, n, a.doing);

  -- Another thread: a second row.
  j := public.connector_working_on(whiskr, 'Brand colors', brand);
  select count(*) into n from public.activity where profile_id = t_profile and live_until > now();
  r := r || format(E'\n%s another thread shows as well (%s rows)', case when n = 2 then 'ok  ' else 'FAIL' end, n);

  -- No thread, with a doc: the doc's thread.
  j := public.connector_working_on(whiskr, 'Going over the doc', null, doc);
  r := r || format(E'\n%s a doc with no thread named goes in the doc''s thread', case when (j->>'thread_id')::uuid is not distinct from doc_thread and (j->>'artifact_id')::uuid = doc then 'ok  ' else 'FAIL' end);

  -- Reads and saves -------------------------------------------------------------------------
  -- A read keeps what's showing showing, and starts nothing.
  perform set_config('role', 'none', true);
  update public.activity set live_until = now() + interval '2 minutes' where id = first_id;
  update public.activity set live_until = now() - interval '1 minute' where profile_id = t_profile and id <> first_id;
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.activity where profile_id = t_profile;
  perform public.connector_note_work(whiskr);
  select * into a from public.activity where id = first_id;
  r := r || format(E'\n%s a read keeps what''s showing showing for 15 minutes', case when a.live_until = now() + interval '15 minutes' then 'ok  ' else 'FAIL' end);
  select count(*) - n into n from public.activity where profile_id = t_profile;
  r := r || format(E'\n%s and starts nothing new (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- A read never shortens a longer stretch.
  j := public.connector_working_on(whiskr, 'Launch video end card', research);
  perform public.connector_note_work(whiskr, research, null, 'Some decision', false);
  select * into a from public.activity where id = first_id;
  r := r || format(E'\n%s a read never shortens what the tool said', case when a.live_until = now() + interval '30 minutes' then 'ok  ' else 'FAIL' end);

  -- A save in a thread that's showing keeps its words and takes the doc.
  perform public.connector_note_work(whiskr, research, doc, 'The saved doc', true);
  select * into a from public.activity where id = first_id;
  r := r || format(E'\n%s a save keeps the words and takes the doc (%s)', case when a.doing = 'Launch video end card' and a.artifact_id = doc then 'ok  ' else 'FAIL' end, a.doing);

  -- A save in a thread with nothing showing starts a row with its words.
  perform set_config('role', 'none', true);
  delete from public.activity where profile_id = t_profile and thread_id = brand;
  perform set_config('role', 'authenticated', true);
  perform public.connector_note_work(whiskr, brand, null, 'Use teal for the badge', true);
  select * into a from public.activity where profile_id = t_profile and thread_id = brand;
  r := r || format(E'\n%s a save where nothing shows starts it, 15 minutes (%s)', case when a.doing = 'Use teal for the badge' and a.live_until = now() + interval '15 minutes' then 'ok  ' else 'FAIL' end, a.doing);

  -- Once it ended, a save starts it again with its own words and no old doc.
  perform set_config('role', 'none', true);
  update public.activity set live_until = now() - interval '1 minute', started_at = now() - interval '1 hour' where id = first_id;
  perform set_config('role', 'authenticated', true);
  perform public.connector_note_work(whiskr, research, null, 'Pick the hook', true);
  select * into a from public.activity where id = first_id;
  r := r || format(E'\n%s after it ended a save starts it again (%s, doc %s)', case when a.doing = 'Pick the hook' and a.artifact_id is null and a.started_at = now() and a.live_until > now() then 'ok  ' else 'FAIL' end, a.doing, a.artifact_id);

  -- A read after everything ended starts nothing.
  perform set_config('role', 'none', true);
  update public.activity set live_until = now() - interval '1 minute' where profile_id = t_profile;
  perform set_config('role', 'authenticated', true);
  perform public.connector_note_work(whiskr);
  select count(*) into n from public.activity where profile_id = t_profile and live_until > now();
  r := r || format(E'\n%s a read with nothing showing shows nothing (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Done -------------------------------------------------------------------------------------
  j := public.connector_working_on(whiskr, 'Launch video end card', research);
  j := public.connector_working_on(whiskr, null, research, null, true);
  select * into a from public.activity where id = first_id;
  r := r || format(E'\n%s done ends it (%s, until %s, now %s)', case when j->>'did' = 'done' and a.live_until = now() and not (a.live_until > now()) then 'ok  ' else 'FAIL' end, j, a.live_until, now());

  -- What it turns away ------------------------------------------------------------------------
  begin
    perform public.connector_working_on(recall, 'Sneaking in', null);
    r := r || E'\nFAIL working_on in a project they aren''t in';
  exception when others then
    r := r || E'\nok   working_on in a project they aren''t in is turned away';
  end;
  begin
    perform public.connector_working_on(whiskr, 'Wrong thread', other_thread);
    r := r || E'\nFAIL a thread from another project';
  exception when others then
    r := r || E'\nok   a thread from another project is turned away';
  end;
  begin
    perform public.connector_working_on(whiskr, '   ', research);
    r := r || E'\nFAIL working_on with no words';
  exception when others then
    r := r || E'\nok   working_on with no words is turned away';
  end;
  perform public.connector_note_work(recall, other_thread, null, 'Sneaking in', true);
  select count(*) into n from public.activity where profile_id = t_profile and project_id = recall;
  r := r || format(E'\n%s a read or save in a project they aren''t in writes nothing (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform public.connector_note_work(whiskr, other_thread, null, 'Wrong thread', true);
  select count(*) into n from public.activity where profile_id = t_profile and thread_id = other_thread;
  r := r || format(E'\n%s a thread from another project counts as none (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Only a connected tool calls them.
  perform set_config('request.jwt.claims', as_person, true);
  begin
    perform public.connector_working_on(whiskr, 'From the app', research);
    r := r || E'\nFAIL the app called working_on';
  exception when others then
    r := r || E'\nok   only a connected AI tool calls working_on';
  end;
  begin
    perform public.connector_note_work(whiskr);
    r := r || E'\nFAIL the app called connector_note_work';
  exception when others then
    r := r || E'\nok   only a connected AI tool calls connector_note_work';
  end;

  -- Who sees it ---------------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_tool, true);
  j := public.connector_working_on(whiskr, 'Launch video end card', research);
  perform set_config('request.jwt.claims', as_other, true);
  select count(*) into n from public.activity where profile_id = t_profile and live_until > now();
  r := r || format(E'\n%s a teammate in the project sees it (%s)', case when n >= 1 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_outsider, true);
  select count(*) into n from public.activity where profile_id = t_profile;
  r := r || format(E'\n%s someone outside the project doesn''t (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  raise exception 'Checks done (everything rolled back):%', r;
end;
$$;
