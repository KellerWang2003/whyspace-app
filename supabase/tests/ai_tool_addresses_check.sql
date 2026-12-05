-- Checks for where AI tool connections send people back (the migration ai_tool_addresses).
-- Paste into the Supabase SQL editor and run it on a database with the seed.
-- Like the other check files, it makes up people, tools and requests inside one transaction, tries
-- what each should and shouldn't be able to do, then throws an error on purpose so everything rolls
-- back. Read the results in that error message: every line should start with "ok".

do $$
declare
  r text := '';
  t_uid uuid := gen_random_uuid();   -- a member who connects Grok Build in two places
  o_uid uuid := gen_random_uuid();   -- someone else
  desk uuid := gen_random_uuid();    -- Grok Build's desktop app
  cloud uuid := gen_random_uuid();   -- Grok Build's cloud agents
  old_one uuid := gen_random_uuid(); -- an earlier connection, disconnected since
  as_person text;
  as_tool text;
  as_outsider text;
  v text;
  n int;
begin
  insert into auth.users (id, email) values
    (t_uid, 'addresses.tool@test.example'), (o_uid, 'addresses.outsider@test.example');
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method) values
    (desk, 'dynamic', 'cursor://anysphere.cursor-mcp/oauth/callback,https://www.cursor.com/agents/mcp/oauth/callback,http://localhost:8787/callback', 'authorization_code,refresh_token', 'Cursor', 'public', 'none'),
    (cloud, 'dynamic', 'cursor://anysphere.cursor-mcp/oauth/callback,https://www.cursor.com/agents/mcp/oauth/callback,http://localhost:8787/callback', 'authorization_code,refresh_token', 'Cursor', 'public', 'none'),
    (old_one, 'dynamic', 'https://www.cursor.com/agents/mcp/oauth/callback', 'authorization_code,refresh_token', 'Cursor', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values
    (gen_random_uuid(), t_uid, desk, 'email'), (gen_random_uuid(), t_uid, cloud, 'email'),
    (gen_random_uuid(), t_uid, old_one, 'email');
  -- Requests as Supabase's sign-in server keeps them until the tool uses its code.
  insert into auth.oauth_authorizations (id, authorization_id, client_id, user_id, redirect_uri, scope, status) values
    (gen_random_uuid(), 'chk-desk', desk, t_uid, 'http://localhost:8787/callback', 'openid email', 'approved'),
    (gen_random_uuid(), 'chk-cloud', cloud, t_uid, 'https://www.cursor.com/agents/mcp/oauth/callback?from=chk#top', 'openid email', 'approved'),
    (gen_random_uuid(), 'chk-old', old_one, t_uid, 'https://www.cursor.com/agents/mcp/oauth/callback', 'openid email', 'approved'),
    (gen_random_uuid(), 'chk-pending', cloud, t_uid, 'https://www.cursor.com/bot/mcp/oauth/callback', 'openid email', 'pending'),
    (gen_random_uuid(), 'chk-theirs', desk, o_uid, 'https://elsewhere.example/callback', 'openid email', 'approved');

  as_person := json_build_object('sub', t_uid, 'role', 'authenticated')::text;
  as_tool := json_build_object('sub', t_uid, 'role', 'authenticated', 'client_id', desk)::text;
  as_outsider := json_build_object('sub', o_uid, 'role', 'authenticated')::text;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_person, true);

  -- Noting what you allowed -------------------------------------------------------------
  v := public.note_tool_address('chk-old');
  v := public.note_tool_address('chk-desk');
  r := r || format(E'\n%s noting the desktop app keeps its address on this computer (%s)',
    case when v = 'http://localhost:8787/callback' then 'ok  ' else 'FAIL' end, v);
  v := public.note_tool_address('chk-cloud');
  r := r || format(E'\n%s noting the cloud agents keeps their web address, without what''s added to it (%s)',
    case when v = 'https://www.cursor.com/agents/mcp/oauth/callback' then 'ok  ' else 'FAIL' end, v);
  v := public.note_tool_address('chk-cloud');
  select count(*) into n from public.my_tool_addresses() where client_id = cloud;
  r := r || format(E'\n%s noting one again keeps one address for it (has %s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  v := public.note_tool_address('chk-pending');
  r := r || format(E'\n%s a request not allowed yet: nothing noted (%s)', case when v is null then 'ok  ' else 'FAIL' end, coalesce(v, 'nothing'));
  v := public.note_tool_address('chk-theirs');
  r := r || format(E'\n%s someone else''s request: nothing noted (%s)', case when v is null then 'ok  ' else 'FAIL' end, coalesce(v, 'nothing'));
  v := public.note_tool_address('no-such-request');
  r := r || format(E'\n%s a request that isn''t there: nothing noted (%s)', case when v is null then 'ok  ' else 'FAIL' end, coalesce(v, 'nothing'));
  select count(*) into n from public.my_tool_addresses();
  r := r || format(E'\n%s Settings reads the three addresses (read %s)', case when n = 3 then 'ok  ' else 'FAIL' end, n);

  -- Disconnected tools are forgotten --------------------------------------------------------
  perform set_config('role', 'none', true);
  update auth.oauth_consents set revoked_at = now() where user_id = t_uid and client_id = old_one;
  perform set_config('role', 'authenticated', true);
  v := public.note_tool_address('chk-desk');
  select count(*) into n from public.my_tool_addresses() where client_id = old_one;
  r := r || format(E'\n%s noting forgets a tool you disconnected (still has %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Nobody else reads them ---------------------------------------------------------------
  begin
    select count(*) into n from public.tool_addresses;
    r := r || E'\nFAIL a member read the table straight';
  exception when others then
    r := r || E'\nok   a member can''t read the table straight';
  end;
  begin
    insert into public.tool_addresses (user_id, client_id, back_to) values (t_uid, desk, 'https://elsewhere.example/');
    r := r || E'\nFAIL a member wrote an address straight into the table';
  exception when others then
    r := r || E'\nok   a member can''t write an address straight into the table';
  end;
  perform set_config('request.jwt.claims', as_outsider, true);
  select count(*) into n from public.my_tool_addresses();
  r := r || format(E'\n%s someone else sees none of them (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- AI tools can't use them ------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_tool, true);
  select count(*) into n from public.my_tool_addresses();
  r := r || format(E'\n%s an AI tool''s token reads none (read %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  v := public.note_tool_address('chk-desk');
  r := r || format(E'\n%s an AI tool''s token notes nothing (%s)', case when v is null then 'ok  ' else 'FAIL' end, coalesce(v, 'nothing'));

  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  begin
    v := public.note_tool_address('chk-desk');
    r := r || E'\nFAIL someone signed out noted an address';
  exception when others then
    r := r || E'\nok   someone signed out can''t note an address';
  end;
  begin
    select count(*) into n from public.my_tool_addresses();
    r := r || E'\nFAIL someone signed out read the addresses';
  exception when others then
    r := r || E'\nok   someone signed out can''t read the addresses';
  end;
  perform set_config('role', 'none', true);

  raise exception E'AI tool address checks (all rolled back):%', r;
end;
$$;
