-- Checks for AI credits (the migration ai_credits): the plans, extra credits, the room left at 90%,
-- 100% and 125%, what counts as this month, who reads the credits and who reads who used them.
-- Paste into the Supabase SQL editor and run it on a database with the seed, after that migration.
-- Like the other check files, it makes up people inside one transaction, tries what each should
-- and shouldn't be able to do, then throws an error on purpose so everything rolls back. Read the
-- results in that error message: every line should start with "ok".
--
-- The people: Keller owns Litterbox Labs. A tester is put straight into Whiskr, so they have
-- limited access. An outsider has an account and no workspace. Both have connected Claude.

do $$
declare
  r text := '';
  t_uid uuid := gen_random_uuid();   -- the tester, with limited access to Whiskr
  x_uid uuid := gen_random_uuid();   -- the outsider
  k_uid uuid;                        -- Keller, the owner
  t_profile uuid;
  x_profile uuid;
  keller uuid;
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  as_tester text;
  as_outsider text;
  as_keller text;
  as_tool text;
  as_tool_outsider text;
  claude uuid := gen_random_uuid();
  month_start timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  base numeric;
  members int;
  n int;
  v text;
  a numeric;
  got record;
begin
  select owner_id into keller from public.workspaces where id = ws;

  -- Made-up accounts, only inside this transaction. The owner gets a sign-in if the seed's has none.
  insert into auth.users (id, email) values
    (t_uid, 'credits.tester@test.example'), (x_uid, 'credits.outsider@test.example');
  insert into public.profiles (user_id, name, email) values (t_uid, 'Credits tester', 'credits.tester@test.example')
    returning id into t_profile;
  insert into public.profiles (user_id, name, email) values (x_uid, 'Credits outsider', 'credits.outsider@test.example')
    returning id into x_profile;
  insert into public.project_members (project_id, profile_id) values (whiskr, t_profile);
  select user_id into k_uid from public.profiles where id = keller;
  if k_uid is null then
    k_uid := gen_random_uuid();
    insert into auth.users (id, email, email_confirmed_at) values (k_uid, 'keller.owner@test.example', now());
    update public.profiles set user_id = k_uid where id = keller;
  end if;
  as_tester := json_build_object('sub', t_uid, 'role', 'authenticated')::text;
  as_outsider := json_build_object('sub', x_uid, 'role', 'authenticated')::text;
  as_keller := json_build_object('sub', k_uid, 'role', 'authenticated')::text;
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method)
  values (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values
    (gen_random_uuid(), t_uid, claude, 'email'), (gen_random_uuid(), x_uid, claude, 'email');
  as_tool := json_build_object('sub', t_uid, 'role', 'authenticated', 'client_id', claude)::text;
  as_tool_outsider := json_build_object('sub', x_uid, 'role', 'authenticated', 'client_id', claude)::text;

  -- The plans ------------------------------------------------------------------------
  select plan into v from public.workspaces where id = ws;
  r := r || format(E'\n%s the seed''s pilot workspace is on Pilot (%s)', case when v = 'pilot' then 'ok  ' else 'FAIL' end, v);
  a := private.ai_allowance(ws);
  r := r || format(E'\n%s Pilot has no limit, and its room is always fine (%s, %s)',
    case when a is null and private.ai_room(ws) = 'fine' then 'ok  ' else 'FAIL' end, a, private.ai_room(ws));
  select column_default into v from information_schema.columns
  where table_schema = 'public' and table_name = 'workspaces' and column_name = 'plan';
  r := r || format(E'\n%s every new workspace starts on Free (%s)', case when v like '%free%' then 'ok  ' else 'FAIL' end, v);

  update public.workspaces set plan = 'free' where id = ws;
  a := private.ai_allowance(ws);
  r := r || format(E'\n%s Free has 300 credits a month for the workspace (%s)', case when a = 300 then 'ok  ' else 'FAIL' end, a);

  update public.workspaces set plan = 'pro' where id = ws;
  select count(*) into members from public.workspace_members
  where workspace_id = ws and left_at is null and not limited;
  a := private.ai_allowance(ws);
  r := r || format(E'\n%s Pro has 600 for each member, and limited access adds none (%s for %s members)',
    case when a = 600 * members and members > 0 then 'ok  ' else 'FAIL' end, a, members);

  begin
    update public.workspaces set plan = 'gold' where id = ws;
    r := r || E'\nFAIL a made-up plan was saved';
  exception when others then
    r := r || format(E'\n%s a plan is Free, Pro or Pilot (%s)', case when sqlstate = '23514' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  update public.workspaces set plan = 'free' where id = ws;

  -- Extra credits --------------------------------------------------------------------
  insert into public.ai_credit_grants (workspace_id, month, credits, note)
  values (ws, (month_start at time zone 'utc')::date, 100, 'A check');
  insert into public.ai_credit_grants (workspace_id, month, credits, note)
  values (ws, date_trunc('month', (month_start - interval '1 day') at time zone 'utc')::date, 500, 'Last month');
  a := private.ai_allowance(ws);
  r := r || format(E'\n%s extra credits count only in their own month (%s)', case when a = 400 then 'ok  ' else 'FAIL' end, a);
  begin
    insert into public.ai_credit_grants (workspace_id, month, credits) values (ws, (month_start at time zone 'utc')::date + 3, 10);
    r := r || E'\nFAIL extra credits were given from the middle of a month';
  exception when others then
    r := r || format(E'\n%s extra credits are for a whole month, from its first day (%s)', case when sqlstate = '23514' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  delete from public.ai_credit_grants where workspace_id = ws;

  -- The room left ----------------------------------------------------------------------
  -- Whatever this database already used this month is the base; each step adds to it.
  delete from public.ai_usage where workspace_id = ws and created_at >= month_start;
  base := private.ai_used(ws);
  r := r || format(E'\n%s nothing used yet this month: fine (%s used, %s)',
    case when base = 0 and private.ai_room(ws) = 'fine' then 'ok  ' else 'FAIL' end, base, private.ai_room(ws));

  insert into public.ai_usage (workspace_id, profile_id, job, model, prompt_version, cost_usd, created_at)
  values (ws, keller, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1', 5.00, month_start - interval '1 hour');
  r := r || format(E'\n%s last month''s use doesn''t count (%s used)', case when private.ai_used(ws) = 0 then 'ok  ' else 'FAIL' end, private.ai_used(ws));

  insert into public.ai_usage (workspace_id, profile_id, job, model, prompt_version, cost_usd)
  values (ws, keller, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1', 2.69);
  r := r || format(E'\n%s 269 of 300 used: still fine (%s)', case when private.ai_room(ws) = 'fine' then 'ok  ' else 'FAIL' end, private.ai_room(ws));
  insert into public.ai_usage (workspace_id, profile_id, job, model, prompt_version, cost_usd)
  values (ws, t_profile, 'clash', 'claude-haiku-5-5', 'house-1+clash-list-1', 0.01);
  r := r || format(E'\n%s 270 of 300 used, 90%%: low (%s)', case when private.ai_room(ws) = 'low' then 'ok  ' else 'FAIL' end, private.ai_room(ws));
  insert into public.ai_usage (workspace_id, profile_id, job, model, prompt_version, cost_usd)
  values (ws, t_profile, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1', 0.30);
  r := r || format(E'\n%s 300 of 300 used: out (%s)', case when private.ai_room(ws) = 'out' then 'ok  ' else 'FAIL' end, private.ai_room(ws));
  insert into public.ai_usage (workspace_id, profile_id, job, model, prompt_version, cost_usd)
  values (ws, null, 'context', 'claude-sonnet-5-5', 'house-1+context-1', 0.74);
  r := r || format(E'\n%s 374 used: still out, so the record keeping goes on (%s)', case when private.ai_room(ws) = 'out' then 'ok  ' else 'FAIL' end, private.ai_room(ws));
  insert into public.ai_usage (workspace_id, profile_id, job, model, prompt_version, cost_usd)
  values (ws, keller, 'log', 'claude-haiku-5-5', 'house-1+log-1', 0.01);
  r := r || format(E'\n%s 375 used, a quarter over: stopped (%s)', case when private.ai_room(ws) = 'stopped' then 'ok  ' else 'FAIL' end, private.ai_room(ws));

  insert into public.ai_credit_grants (workspace_id, month, credits) values (ws, (month_start at time zone 'utc')::date, 200);
  r := r || format(E'\n%s 200 extra credits this month bring it back to fine (%s)', case when private.ai_room(ws) = 'fine' then 'ok  ' else 'FAIL' end, private.ai_room(ws));
  delete from public.ai_credit_grants where workspace_id = ws;
  r := r || format(E'\n%s a workspace that isn''t there has no room (%s)', case when private.ai_room(gen_random_uuid()) = 'stopped' then 'ok  ' else 'FAIL' end, private.ai_room(gen_random_uuid()));

  -- Who reads what ----------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);

  perform set_config('request.jwt.claims', as_tester, true);
  v := public.ai_room(ws);
  r := r || format(E'\n%s someone with limited access reads the room, since their asks draw on it (%s)', case when v = 'stopped' then 'ok  ' else 'FAIL' end, v);
  select * into got from public.my_ai_credits() m where m.workspace_id = ws;
  r := r || format(E'\n%s my_ai_credits gives them the plan, the credits, what''s used, the reset day and the room (%s, %s, %s, %s, %s)',
    case when got.plan = 'free' and got.allowance = 300 and got.used = 375 and got.state = 'stopped'
      and got.resets_on = ((month_start at time zone 'utc') + interval '1 month')::date then 'ok  ' else 'FAIL' end,
    got.plan, got.allowance, got.used, got.resets_on, got.state);
  begin
    perform * from public.ai_credits_by_person(ws);
    r := r || E'\nFAIL someone who isn''t the owner read who used the credits';
  exception when others then
    r := r || format(E'\n%s only the owner reads who used them (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    update public.workspaces set plan = 'pro' where id = ws;
    get diagnostics n = row_count;
    r := r || format(E'\n%s someone who isn''t the owner can''t change the plan (%s rows)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  exception when others then
    r := r || format(E'\n%s someone who isn''t the owner can''t change the plan (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;

  perform set_config('request.jwt.claims', as_keller, true);
  begin
    update public.workspaces set plan = 'pro' where id = ws;
    r := r || E'\nFAIL the owner changed the plan from the app';
  exception when others then
    r := r || format(E'\n%s the owner can''t change the plan from the app either (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  update public.workspaces set name = name where id = ws;
  get diagnostics n = row_count;
  r := r || format(E'\n%s the owner still renames the workspace (%s row)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.ai_credits_by_person(ws);
  select used into a from public.ai_credits_by_person(ws) p where p.profile_id = keller;
  r := r || format(E'\n%s the owner reads who used them, this month only, Whyspace''s own included (%s rows, Keller %s)',
    case when n = 3 and a = 270 then 'ok  ' else 'FAIL' end, n, a);
  begin
    perform 1 from public.ai_credit_grants;
    r := r || E'\nFAIL someone read the extra credits from the app';
  exception when others then
    r := r || format(E'\n%s nobody reads extra credits from the app (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    insert into public.ai_credit_grants (workspace_id, month, credits) values (ws, (month_start at time zone 'utc')::date, 1000);
    r := r || E'\nFAIL the owner gave their workspace extra credits from the app';
  exception when others then
    r := r || format(E'\n%s nobody gives extra credits from the app, the owner included (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;

  perform set_config('request.jwt.claims', as_outsider, true);
  begin
    perform public.ai_room(ws);
    r := r || E'\nFAIL someone outside the workspace read its room';
  exception when others then
    r := r || format(E'\n%s someone outside a workspace can''t read its room (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  select count(*) into n from public.my_ai_credits();
  r := r || format(E'\n%s and my_ai_credits gives them nothing (%s rows)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.connector_ai_room(ws);
    r := r || E'\nFAIL a plain sign-in used the connector''s door';
  exception when others then
    r := r || format(E'\n%s connector_ai_room only answers a connected AI tool (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  perform set_config('request.jwt.claims', as_tool, true);
  v := public.connector_ai_room(ws);
  r := r || format(E'\n%s an AI tool reads the room of its person''s workspace before a clash check (%s)', case when v = 'stopped' then 'ok  ' else 'FAIL' end, v);
  perform set_config('request.jwt.claims', as_tool_outsider, true);
  begin
    perform public.connector_ai_room(ws);
    r := r || E'\nFAIL an outsider''s AI tool read the room of a workspace they aren''t in';
  exception when others then
    r := r || format(E'\n%s an outsider''s AI tool can''t (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  begin
    perform public.my_ai_credits();
    r := r || E'\nFAIL someone signed out read AI credits';
  exception when others then
    r := r || format(E'\n%s nobody signed out reads AI credits (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform set_config('role', 'none', true);

  raise exception E'AI credits checks (all rolled back):%', r;
end;
$$;
