-- Checks for Free AI credits per owner and the two caps (the migration free_ai_credits_per_owner).
-- Paste into the Supabase SQL editor and run it on a database with the seed.
-- Like the other check files, it makes up people inside one transaction, tries what each should
-- and shouldn't be able to do, then throws an error on purpose so everything rolls back. Read the
-- results in that error message: every line should start with "ok".
--
-- The people: Fay owns two Free workspaces and one on Pro. Gus owns one Free workspace. Fay has
-- connected Claude. Litterbox Labs, the seed's workspace, is on Pilot.

do $$
declare
  r text := '';
  f_uid uuid := gen_random_uuid();
  g_uid uuid := gen_random_uuid();
  fay uuid;
  gus uuid;
  one uuid;
  two uuid;
  pro uuid;
  his uuid;
  pilot uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  claude uuid := gen_random_uuid();
  as_fay text;
  as_gus text;
  as_tool text;
  v text;
  n numeric;
  got record;
begin
  insert into auth.users (id, email, aud, role, email_confirmed_at) values
    (f_uid, 'pool.fay@test.example', 'authenticated', 'authenticated', now()),
    (g_uid, 'pool.gus@test.example', 'authenticated', 'authenticated', now());
  as_fay := json_build_object('sub', f_uid, 'role', 'authenticated')::text;
  as_gus := json_build_object('sub', g_uid, 'role', 'authenticated')::text;
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method)
  values (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values (gen_random_uuid(), f_uid, claude, 'email');
  as_tool := json_build_object('sub', f_uid, 'role', 'authenticated', 'client_id', claude)::text;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_fay, true);
  one := public.create_workspace('Fay one', 'Fay');
  two := public.create_workspace('Fay two');
  pro := public.create_workspace('Fay pro');
  perform set_config('request.jwt.claims', as_gus, true);
  his := public.create_workspace('Gus one', 'Gus');
  perform set_config('role', 'none', true);
  select id into fay from public.profiles where user_id = f_uid;
  select id into gus from public.profiles where user_id = g_uid;
  update public.workspaces set plan = 'pro' where id = pro;
  insert into public.workspace_members (workspace_id, profile_id) values (pilot, fay);
  -- Whatever the database already used today doesn't count in these checks.
  update private.ai_limits set free_credits_a_day = 1000000, calls_an_hour_each = 1000000;

  -- One count per owner -------------------------------------------------------------------------
  insert into public.ai_usage (workspace_id, profile_id, job, model, prompt_version, cost_usd)
    values (one, fay, 'ask', 'm', 'v', 2.00);
  r := r || format(E'\n%s what one Free workspace used counts in its owner''s other Free workspace (%s and %s)',
    case when private.ai_used(one) = 200 and private.ai_used(two) = 200 then 'ok  ' else 'FAIL' end,
    private.ai_used(one), private.ai_used(two));
  r := r || format(E'\n%s but not in their Pro workspace, or someone else''s Free one (%s and %s)',
    case when private.ai_used(pro) = 0 and private.ai_used(his) = 0 then 'ok  ' else 'FAIL' end,
    private.ai_used(pro), private.ai_used(his));
  insert into public.ai_usage (workspace_id, profile_id, job, model, prompt_version, cost_usd)
    values (two, fay, 'ask', 'm', 'v', 1.00), (pro, fay, 'ask', 'm', 'v', 5.00), (his, gus, 'ask', 'm', 'v', 0.50);
  r := r || format(E'\n%s 300 used between the two: both are out (%s, %s)',
    case when private.ai_room(one) = 'out' and private.ai_room(two) = 'out' then 'ok  ' else 'FAIL' end,
    private.ai_room(one), private.ai_room(two));
  r := r || format(E'\n%s the Pro workspace counts on its own, and so does the other owner (%s used, %s; %s used, %s)',
    case when private.ai_used(pro) = 500 and private.ai_room(pro) = 'fine'
      and private.ai_used(his) = 50 and private.ai_room(his) = 'fine' then 'ok  ' else 'FAIL' end,
    private.ai_used(pro), private.ai_room(pro), private.ai_used(his), private.ai_room(his));
  insert into public.ai_usage (workspace_id, profile_id, job, model, prompt_version, cost_usd, created_at)
    values (one, fay, 'ask', 'm', 'v', 9.00, private.ai_month_start() - interval '1 second');
  r := r || format(E'\n%s last month''s use still doesn''t count (%s)',
    case when private.ai_used(two) = 300 then 'ok  ' else 'FAIL' end, private.ai_used(two));

  -- Extra credits are for the workspace they were given to.
  insert into public.ai_credit_grants (workspace_id, month, credits)
    values (two, (private.ai_month_start() at time zone 'utc')::date, 100);
  r := r || format(E'\n%s 100 extra credits for one workspace open that one only (%s, %s)',
    case when private.ai_room(two) = 'fine' and private.ai_room(one) = 'out' then 'ok  ' else 'FAIL' end,
    private.ai_room(two), private.ai_room(one));

  -- Deleting a workspace doesn't start the count again.
  delete from public.workspaces where id = one;
  r := r || format(E'\n%s what a deleted workspace used still counts for its owner (%s)',
    case when private.ai_used(two) = 300 then 'ok  ' else 'FAIL' end, private.ai_used(two));
  r := r || format(E'\n%s and only for its owner (%s)',
    case when private.ai_used(his) = 50 then 'ok  ' else 'FAIL' end, private.ai_used(his));

  -- What the app shows.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_fay, true);
  select * into got from public.my_ai_credits() m where m.workspace_id = two;
  r := r || format(E'\n%s the meter shows the owner''s count (%s of %s, %s)',
    case when got.used = 300 and got.allowance = 400 and got.state = 'fine' then 'ok  ' else 'FAIL' end,
    got.used, got.allowance, got.state);

  -- The day's cap for Free ------------------------------------------------------------------------
  v := public.ai_room(two);
  r := r || format(E'\n%s under the day''s cap the room is what the credits say (%s)', case when v = 'fine' then 'ok  ' else 'FAIL' end, v);
  begin
    update private.ai_limits set free_credits_a_day = 0;
    r := r || E'\nFAIL someone signed in changed the limits';
  exception when insufficient_privilege then
    r := r || E'\nok   someone signed in can''t read or change the limits';
  end;
  perform set_config('role', 'none', true);
  select coalesce(sum(u.cost_usd), 0) * 100 into n
  from public.ai_usage u left join public.workspaces w on w.id = u.workspace_id
  where u.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc' and (w.id is null or w.plan = 'free');
  update private.ai_limits set free_credits_a_day = n + 1;
  perform set_config('role', 'authenticated', true);
  v := public.ai_room(two);
  r := r || format(E'\n%s one credit under the cap: not busy (%s)', case when v = 'fine' then 'ok  ' else 'FAIL' end, v);
  perform set_config('role', 'none', true);
  update private.ai_limits set free_credits_a_day = n;
  perform set_config('role', 'authenticated', true);
  v := public.ai_room(two);
  r := r || format(E'\n%s Free workspaces have used the day''s credits between them: busy (%s)', case when v = 'busy' then 'ok  ' else 'FAIL' end, v);
  perform set_config('request.jwt.claims', as_gus, true);
  v := public.ai_room(his);
  r := r || format(E'\n%s and for every Free workspace (%s)', case when v = 'busy' then 'ok  ' else 'FAIL' end, v);
  perform set_config('request.jwt.claims', as_fay, true);
  v := public.ai_room(pro);
  r := r || format(E'\n%s Pro isn''t held by Free''s cap (%s)', case when v = 'fine' then 'ok  ' else 'FAIL' end, v);
  v := public.ai_room(pilot);
  r := r || format(E'\n%s nor is Pilot (%s)', case when v = 'fine' then 'ok  ' else 'FAIL' end, v);
  select * into got from public.my_ai_credits() m where m.workspace_id = two;
  r := r || format(E'\n%s the meter in Settings never says busy (%s)', case when got.state = 'fine' then 'ok  ' else 'FAIL' end, got.state);
  perform set_config('request.jwt.claims', as_tool, true);
  v := public.connector_ai_room(two);
  r := r || format(E'\n%s an AI tool''s clash check is told the same (%s)', case when v = 'busy' then 'ok  ' else 'FAIL' end, v);
  perform set_config('request.jwt.claims', as_gus, true);
  begin
    perform public.ai_room(two);
    r := r || E'\nFAIL someone outside a workspace read its room';
  exception when insufficient_privilege then
    r := r || E'\nok   only people in a workspace read its room, as before';
  end;

  -- Calls an hour, each ---------------------------------------------------------------------------
  perform set_config('role', 'none', true);
  update private.ai_limits set free_credits_a_day = 1000000, calls_an_hour_each = 4;
  -- Fay has made three calls this hour (one in each workspace, and the deleted one's).
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_fay, true);
  v := public.ai_room(pro);
  r := r || format(E'\n%s three calls this hour with a cap of four: not busy (%s)', case when v = 'fine' then 'ok  ' else 'FAIL' end, v);
  perform set_config('role', 'none', true);
  insert into public.ai_usage (workspace_id, profile_id, job, model, prompt_version, cost_usd, created_at)
    values (pro, fay, 'ask', 'm', 'v', 0, now() - interval '59 minutes');
  perform set_config('role', 'authenticated', true);
  v := public.ai_room(pro);
  r := r || format(E'\n%s four calls this hour: busy, on Pro too (%s)', case when v = 'busy' then 'ok  ' else 'FAIL' end, v);
  v := public.ai_room(pilot);
  r := r || format(E'\n%s but never on Pilot (%s)', case when v = 'fine' then 'ok  ' else 'FAIL' end, v);
  perform set_config('request.jwt.claims', as_gus, true);
  v := public.ai_room(his);
  r := r || format(E'\n%s and only for the person who made them (%s)', case when v = 'fine' then 'ok  ' else 'FAIL' end, v);
  perform set_config('role', 'none', true);
  update public.ai_usage set created_at = now() - interval '61 minutes' where profile_id = fay and cost_usd = 0;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_fay, true);
  v := public.ai_room(pro);
  r := r || format(E'\n%s an hour later they''re back (%s)', case when v = 'fine' then 'ok  ' else 'FAIL' end, v);

  perform set_config('role', 'none', true);
  raise exception E'Free AI credits per owner (all rolled back):%', r;
end;
$$;
