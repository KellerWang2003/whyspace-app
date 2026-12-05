-- Checks for when you last worked in each project (the migration working_in_projects).
-- Paste into the Supabase SQL editor and run it on a database with the seed.
-- Like the other check files, it makes up people and a tool inside one transaction, tries what
-- each should and shouldn't be able to do, then throws an error on purpose so everything rolls
-- back. Read the results in that error message: every line should start with "ok".

do $$
declare
  r text := '';
  t_uid uuid := gen_random_uuid();   -- a Whiskr member who works in it, in the app and with Claude
  o_uid uuid := gen_random_uuid();   -- another Whiskr member
  x_uid uuid := gen_random_uuid();   -- someone in no project
  claude uuid := gen_random_uuid();  -- Claude, connected by the first member
  t_profile uuid;
  o_profile uuid;
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  as_person text;
  as_other text;
  as_outsider text;
  as_tool text;
  t timestamptz;
  v text;
  n int;
begin
  insert into auth.users (id, email, aud, role) values
    (t_uid, 'work.tester@test.example', 'authenticated', 'authenticated'),
    (o_uid, 'work.other@test.example', 'authenticated', 'authenticated'),
    (x_uid, 'work.outsider@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (t_uid, 'Work tester', 'work.tester@test.example')
    returning id into t_profile;
  insert into public.profiles (user_id, name, email) values (o_uid, 'Work other', 'work.other@test.example')
    returning id into o_profile;
  insert into public.profiles (user_id, name, email) values (x_uid, 'Work outsider', 'work.outsider@test.example');
  insert into public.project_members (project_id, profile_id) values (whiskr, t_profile), (whiskr, o_profile);
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method) values
    (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values (gen_random_uuid(), t_uid, claude, 'email');

  as_person := json_build_object('sub', t_uid, 'role', 'authenticated')::text;
  as_other := json_build_object('sub', o_uid, 'role', 'authenticated')::text;
  as_outsider := json_build_object('sub', x_uid, 'role', 'authenticated')::text;
  as_tool := json_build_object('sub', t_uid, 'role', 'authenticated', 'client_id', claude)::text;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_person, true);

  -- The app --------------------------------------------------------------------------------
  perform public.touch_project(whiskr);
  select count(*) into n from public.project_work where project_id = whiskr and tool is null;
  r := r || format(E'\n%s working in your project in the app notes it (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  perform public.touch_project(recall);
  select count(*) into n from public.project_work where project_id = recall;
  r := r || format(E'\n%s a project you aren''t in: nothing noted (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform public.touch_project(gen_random_uuid());
  select count(*) into n from public.project_work;
  r := r || format(E'\n%s a project that isn''t there: nothing noted (you see %s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  -- At most once a minute, then again.
  perform set_config('role', 'none', true);
  update public.project_work set last_at = now() - interval '30 seconds' where profile_id = t_profile;
  perform set_config('role', 'authenticated', true);
  perform public.touch_project(whiskr);
  select last_at into t from public.project_work where profile_id = t_profile and project_id = whiskr;
  r := r || format(E'\n%s again within a minute: not written again', case when t < now() then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'none', true);
  update public.project_work set last_at = now() - interval '2 hours' where profile_id = t_profile;
  perform set_config('role', 'authenticated', true);
  perform public.touch_project(whiskr);
  select last_at into t from public.project_work where profile_id = t_profile and project_id = whiskr;
  r := r || format(E'\n%s again later: the new time', case when t = now() then 'ok  ' else 'FAIL' end);

  -- Nobody writes it straight.
  begin
    insert into public.project_work (project_id, profile_id) values (whiskr, o_profile);
    r := r || E'\nFAIL a member wrote a time straight into the table';
  exception when others then
    r := r || E'\nok   a member can''t write a time straight into the table';
  end;
  begin
    update public.project_work set last_at = now() + interval '1 day' where profile_id = t_profile;
    r := r || E'\nFAIL a member changed their time straight';
  exception when others then
    r := r || E'\nok   a member can''t change their time straight';
  end;

  -- Only you see yours ------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_other, true);
  select count(*) into n from public.project_work;
  r := r || format(E'\n%s a teammate in the same project doesn''t see your time (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform public.touch_project(whiskr);
  select count(*) into n from public.project_work;
  r := r || format(E'\n%s the teammate sees only their own (saw %s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_outsider, true);
  select count(*) into n from public.project_work;
  r := r || format(E'\n%s someone in no project sees none (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- An AI tool, through the connector ---------------------------------------------------------
  perform set_config('role', 'none', true);
  delete from public.project_work where profile_id = t_profile;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_tool, true);
  perform set_config('whyspace.connector', '', true);
  begin
    perform public.touch_project(whiskr);
    r := r || E'\nFAIL an AI tool''s token used the app''s way in';
  exception when others then
    r := r || E'\nok   an AI tool''s token can''t use the app''s way in';
  end;
  perform set_config('whyspace.connector', '', true);
  perform public.connector_touch_project(whiskr);
  select tool into v from public.project_work where profile_id = t_profile and project_id = whiskr;
  r := r || format(E'\n%s a tool working in your project notes it, with the tool''s name (%s)', case when v = 'Claude' then 'ok  ' else 'FAIL' end, coalesce(v, 'nothing'));
  perform public.connector_touch_project(recall);
  perform public.connector_touch_project(gen_random_uuid());
  perform set_config('role', 'none', true);
  select count(*) into n from public.project_work where profile_id = t_profile;
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s a tool in a project the member isn''t in, or none: nothing noted (has %s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  -- Back in the app, the tool's name goes.
  perform set_config('request.jwt.claims', as_person, true);
  perform set_config('whyspace.connector', '', true);
  perform public.touch_project(whiskr);
  select tool into v from public.project_work where profile_id = t_profile and project_id = whiskr;
  r := r || format(E'\n%s working in the app after the tool notes the app (%s)', case when v is null then 'ok  ' else 'FAIL' end, coalesce(v, 'the app'));

  -- A disconnected tool notes nothing.
  perform set_config('role', 'none', true);
  delete from public.project_work where profile_id = t_profile;
  update auth.oauth_consents set revoked_at = now() where user_id = t_uid and client_id = claude;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_tool, true);
  begin
    perform public.connector_touch_project(whiskr);
    r := r || E'\nFAIL a disconnected tool noted work';
  exception when others then
    r := r || E'\nok   a disconnected tool can''t note work';
  end;

  -- Signed out -------------------------------------------------------------------------------
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  begin
    perform public.touch_project(whiskr);
    r := r || E'\nFAIL someone signed out noted work';
  exception when others then
    r := r || E'\nok   someone signed out can''t note work';
  end;
  begin
    select count(*) into n from public.project_work;
    r := r || E'\nFAIL someone signed out read the table';
  exception when others then
    r := r || E'\nok   someone signed out can''t read the table';
  end;

  -- Leaving the project takes your time with you.
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  delete from public.project_members where project_id = whiskr and profile_id = o_profile;
  select count(*) into n from public.project_work where profile_id = o_profile;
  r := r || format(E'\n%s leaving a project forgets your time there (left %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  raise exception E'Working in projects checks (all rolled back):%', r;
end;
$$;
