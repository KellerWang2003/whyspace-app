-- Checks for GitHub activity (the migration github_activity): who sees linked repos, their pull
-- requests and branches, and who people are on GitHub, and what the github Edge Function's writes
-- do. Paste into the Supabase SQL editor and run it on a database with the seed, after that
-- migration. Like the other check files, it makes up people inside one transaction, tries what
-- each should and shouldn't be able to do, then throws an error on purpose so everything rolls
-- back. Read the results in that error message: every line should start with "ok".
--
-- The people: Keller owns Litterbox Labs and is in Whiskr and Recall. A tester is put straight
-- into Whiskr, so they have limited access and never see Recall. An outsider has an account and no
-- workspace. A tool is the tester's own sign-in with an AI tool's client_id in it. "The function"
-- is the github Edge Function, which writes with the secret key.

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
  recall uuid := (select id from public.projects where name = 'Recall');
  w_app uuid;
  w_brand uuid;
  r_proto uuid;
  w_decision uuid;
  r_decision uuid;
  link public.project_repos;
  as_tester text;
  as_outsider text;
  as_keller text;
  as_tool text;
  n int;
  v text;
  item jsonb;
begin
  select id into w_app from public.threads where project_id = whiskr and name = 'App';
  select id into w_brand from public.threads where project_id = whiskr and name = 'Brand';
  select id into r_proto from public.threads where project_id = recall and name = 'Prototype';
  select id into w_decision from public.decisions where project_id = whiskr order by created_at, id limit 1;
  select id into r_decision from public.decisions where project_id = recall order by created_at, id limit 1;
  select owner_id into keller from public.workspaces where id = ws;
  if w_app is null or w_brand is null or r_proto is null or r_decision is null then
    raise exception 'These checks need the seed: Whiskr''s App and Brand threads, Recall''s Prototype, and decisions in both.';
  end if;

  insert into auth.users (id, email) values
    (t_uid, 'gh.tester@test.example'), (x_uid, 'gh.outsider@test.example');
  insert into public.profiles (user_id, name, email) values (t_uid, 'GitHub tester', 'gh.tester@test.example')
    returning id into t_profile;
  insert into public.profiles (user_id, name, email) values (x_uid, 'GitHub outsider', 'gh.outsider@test.example')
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
  as_tool := json_build_object('sub', t_uid, 'role', 'authenticated', 'client_id', gen_random_uuid())::text;

  -- Linking ------------------------------------------------------------------------------------
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  link := public.github_link(t_profile, whiskr, 9001, 'purrfect-co', 'whiskr', 77);
  r := r || format(E'\n%s someone with limited access links a repo to their project, as themselves',
    case when link.state = 'linked' and link.linked_by = t_profile then 'ok  ' else 'FAIL' end);
  begin
    perform public.github_link(keller, whiskr, 9001, 'purrfect-co', 'whiskr', 77);
    r := r || E'\nFAIL the same repo was linked twice';
  exception when others then
    r := r || format(E'\n%s the same repo isn''t linked twice: "%s"', case when sqlstate = '23505' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.github_link(t_profile, recall, 9002, 'purrfect-co', 'recall-site', 77);
    r := r || E'\nFAIL the tester linked a repo to a project they aren''t in';
  exception when others then
    r := r || format(E'\n%s nobody links a repo to a project they aren''t in (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    perform public.github_link(x_profile, whiskr, 9003, 'stranger', 'thing', 78);
    r := r || E'\nFAIL the outsider linked a repo';
  exception when others then
    r := r || format(E'\n%s nor does an outsider (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform public.github_link(keller, recall, 9001, 'purrfect-co', 'whiskr', 77);

  -- What GitHub sends ----------------------------------------------------------------------------
  item := jsonb_build_object(
    'key', 'pull:14', 'kind', 'pull', 'number', 14, 'branch', 'moving-dot', 'title', 'Moving dot',
    'state', 'open', 'url', 'https://github.com/purrfect-co/whiskr/pull/14',
    'author_id', 501, 'author_login', 'kelly-k', 'actor_id', 501, 'actor_login', 'kelly-k',
    'action', 'opened', 'at', now() - interval '2 hours',
    'links', jsonb_build_array(
      jsonb_build_object('project', recall, 'thread', r_proto),
      jsonb_build_object('project', whiskr, 'thread', w_app)),
    'decisions', jsonb_build_array(
      jsonb_build_object('project', whiskr, 'decision', w_decision),
      jsonb_build_object('project', recall, 'decision', r_decision),
      jsonb_build_object('project', whiskr, 'decision', r_decision)));
  n := public.github_save(9001, jsonb_build_array(item));
  r := r || format(E'\n%s a pull request is saved for each project the repo is linked to (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  select thread_id::text || ' ' || thread_from || ' ' || array_to_string(decision_ids, ',') into v
    from public.github_work where project_id = whiskr and key = 'pull:14';
  r := r || format(E'\n%s in Whiskr it goes on the thread its description links to, with the decision, by link',
    case when v = w_app::text || ' link ' || w_decision::text then 'ok  ' else 'FAIL' end);
  select thread_id::text || ' ' || thread_from || ' ' || array_to_string(decision_ids, ',') into v
    from public.github_work where project_id = recall and key = 'pull:14';
  r := r || format(E'\n%s in Recall it takes only Recall''s thread and decision',
    case when v = r_proto::text || ' link ' || r_decision::text then 'ok  ' else 'FAIL' end);

  -- Who sees it ----------------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_tester, true);
  select count(*) into n from public.github_work;
  r := r || format(E'\n%s someone with limited access sees only their project''s pull request (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.project_repos;
  r := r || format(E'\n%s and only their project''s repo (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_keller, true);
  select count(*) into n from public.github_work;
  r := r || format(E'\n%s someone in both projects sees both (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_outsider, true);
  select count(*) into n from public.github_work;
  select n + count(*) into n from public.project_repos;
  r := r || format(E'\n%s an outsider sees none (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_tool, true);
  select count(*) into n from public.github_work;
  select n + count(*) into n from public.project_repos;
  r := r || format(E'\n%s an AI tool''s sign-in reads none directly (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Putting it on a thread -----------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_tester, true);
  update public.github_work set thread_id = w_brand where key = 'pull:14';
  select thread_id::text || ' ' || thread_from into v from public.github_work where key = 'pull:14';
  r := r || format(E'\n%s anyone in the project moves it to another thread, and that''s their choice now',
    case when v = w_brand::text || ' person' then 'ok  ' else 'FAIL' end);
  begin
    update public.github_work set thread_id = r_proto where key = 'pull:14';
    r := r || E'\nFAIL a pull request went on a thread in another project';
  exception when others then
    r := r || format(E'\n%s not onto a thread in another project (%s)', case when sqlstate = '23503' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    update public.github_work set title = 'Renamed', state = 'merged' where key = 'pull:14';
    r := r || E'\nFAIL someone changed what GitHub said';
  exception when others then
    r := r || format(E'\n%s nobody changes what GitHub said (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    insert into public.github_work (project_id, project_repo_id, key, kind, number, title, state, url, last_action, last_at)
    values (whiskr, link.id, 'pull:99', 'pull', 99, 'Made up', 'open', 'https://github.com/x/y/pull/99', 'opened', now());
    r := r || E'\nFAIL someone made up a pull request';
  exception when others then
    r := r || format(E'\n%s nor makes one up (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    insert into public.project_repos (project_id, repo_id, owner, name) values (whiskr, 9009, 'private-co', 'secret');
    r := r || E'\nFAIL someone linked a repo without the function checking it on GitHub';
  exception when others then
    r := r || format(E'\n%s nor links a repo without the function checking it''s public (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    perform public.github_link(t_profile, whiskr, 9009, 'private-co', 'secret', 79);
    r := r || E'\nFAIL someone called the function''s own link';
  exception when others then
    r := r || format(E'\n%s nor calls the function''s own link (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;

  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  item := item || jsonb_build_object('state', 'merged', 'action', 'merged', 'actor_id', 502, 'actor_login', 'trevor-t',
    'at', now() - interval '1 hour', 'links', jsonb_build_array(jsonb_build_object('project', whiskr, 'thread', w_app)));
  perform public.github_save(9001, jsonb_build_array(item));
  select thread_id::text || ' ' || state || ' ' || last_login into v from public.github_work where project_id = whiskr and key = 'pull:14';
  r := r || format(E'\n%s a later event keeps the thread someone chose, and takes the news (%s)',
    case when v = w_brand::text || ' merged trevor-t' then 'ok  ' else 'FAIL' end, v);
  item := item || jsonb_build_object('state', 'open', 'action', 'opened', 'actor_login', 'kelly-k', 'at', now() - interval '3 hours');
  perform public.github_save(9001, jsonb_build_array(item));
  select state || ' ' || last_login into v from public.github_work where project_id = whiskr and key = 'pull:14';
  r := r || format(E'\n%s an older event arriving late doesn''t undo a newer one (%s)',
    case when v = 'merged trevor-t' then 'ok  ' else 'FAIL' end, v);

  -- Branches -------------------------------------------------------------------------------------
  item := jsonb_build_object('key', 'branch:onboarding', 'kind', 'branch', 'branch', 'onboarding', 'title', 'onboarding',
    'state', 'active', 'url', 'https://github.com/purrfect-co/whiskr/tree/onboarding',
    'actor_id', 503, 'actor_login', 'keller-w', 'action', 'pushed', 'at', now() - interval '30 minutes');
  perform public.github_save(9001, jsonb_build_array(item));
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_tester, true);
  update public.github_work set thread_id = w_app where key = 'branch:onboarding';
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform public.github_save(9001, jsonb_build_array(jsonb_build_object(
    'key', 'pull:15', 'kind', 'pull', 'number', 15, 'branch', 'onboarding', 'title', 'Onboarding',
    'state', 'draft', 'url', 'https://github.com/purrfect-co/whiskr/pull/15',
    'author_id', 503, 'author_login', 'keller-w', 'actor_id', 503, 'actor_login', 'keller-w',
    'action', 'opened', 'at', now() - interval '20 minutes', 'links', '[]'::jsonb, 'replaces', 'branch:onboarding')));
  select count(*) filter (where key = 'branch:onboarding'), max(thread_id::text) filter (where key = 'pull:15')
    into n, v from public.github_work where project_id = whiskr;
  r := r || format(E'\n%s a new pull request takes over its branch and the thread someone put it on',
    case when n = 0 and v = w_app::text then 'ok  ' else 'FAIL' end);
  perform public.github_save(9001, jsonb_build_array(item || jsonb_build_object('at', now() - interval '10 minutes')));
  select count(*) into n from public.github_work where key = 'branch:onboarding';
  r := r || format(E'\n%s a push to a branch with a pull request open shows on the pull request, not as a branch (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform public.github_save(9001, jsonb_build_array(item || jsonb_build_object('key', 'branch:icons', 'branch', 'icons', 'title', 'icons')));
  n := public.github_drop(9001, 'branch:icons');
  r := r || format(E'\n%s a deleted branch goes from every project (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  n := public.github_drop(9001, 'pull:15');
  r := r || format(E'\n%s and a pull request never goes that way (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Renamed, paused and back -----------------------------------------------------------------------
  n := public.github_repo_seen(9001, 'purrfect-co', 'whiskr-app', false, 77);
  select count(*) into n from public.project_repos where repo_id = 9001 and name = 'whiskr-app';
  r := r || format(E'\n%s a renamed repo takes its new name everywhere (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  n := public.github_paused(77, null, false);
  select count(*) into n from public.github_work w join public.project_repos p on p.id = w.project_repo_id where p.state = 'paused';
  r := r || format(E'\n%s a suspended install pauses its repos and keeps what was there (%s)', case when n > 0 then 'ok  ' else 'FAIL' end, n);
  n := public.github_save(9001, jsonb_build_array(item || jsonb_build_object('key', 'branch:late', 'branch', 'late', 'title', 'late')));
  r := r || format(E'\n%s a paused repo takes nothing new (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  n := public.github_repo_seen(9001, 'purrfect-co', 'whiskr-app', false, 77);
  r := r || format(E'\n%s an event from its install brings it back (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  perform public.github_paused(77, array[9001::bigint], false);
  n := public.github_resumed(77, array[9001::bigint]);
  r := r || format(E'\n%s and so does adding it back to the install (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);

  -- Going private ------------------------------------------------------------------------------------
  n := public.github_repo_seen(9001, 'purrfect-co', 'whiskr-app', true, 77);
  select count(*) into n from public.github_work w join public.project_repos p on p.id = w.project_repo_id where p.repo_id = 9001;
  r := r || format(E'\n%s a repo that went private loses every pull request and branch at once (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select string_agg(distinct state, ',') into v from public.project_repos where repo_id = 9001;
  r := r || format(E'\n%s and is unlinked, leaving only the note (%s)', case when v = 'private' then 'ok  ' else 'FAIL' end, v);
  n := public.github_save(9001, jsonb_build_array(item));
  r := r || format(E'\n%s nothing from it is saved afterwards (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_tester, true);
  delete from public.project_repos where repo_id = 9001;
  get diagnostics n = row_count;
  r := r || format(E'\n%s anyone in the project dismisses the note, only in their project (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  link := public.github_link(keller, recall, 9001, 'purrfect-co', 'whiskr-app', 77);
  r := r || format(E'\n%s a repo public again can be linked again (%s)', case when link.state = 'linked' then 'ok  ' else 'FAIL' end, link.state);
  n := public.github_repo_gone(9001);
  r := r || format(E'\n%s a repo deleted on GitHub leaves every project (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  -- Who people are on GitHub ------------------------------------------------------------------------
  v := public.github_connect(t_profile, 501, 'kelly-k');
  r := r || format(E'\n%s someone signs in to GitHub (%s)', case when v = 'connected' then 'ok  ' else 'FAIL' end, v);
  v := public.github_connect(x_profile, 501, 'kelly-k');
  r := r || format(E'\n%s a GitHub account that''s someone else''s is turned away (%s)', case when v = 'taken' then 'ok  ' else 'FAIL' end, v);
  perform public.github_connect(keller, 503, 'keller-w');
  perform public.github_link(keller, whiskr, 9100, 'purrfect-co', 'site', 77);
  perform public.github_save(9100, jsonb_build_array(item || jsonb_build_object('actor_id', 501, 'actor_login', 'kelly-new')));
  select login into v from public.github_accounts where github_id = 501;
  r := r || format(E'\n%s a new login on GitHub follows (%s)', case when v = 'kelly-new' then 'ok  ' else 'FAIL' end, v);
  begin
    perform public.github_add_install(ws, x_profile, 77, 'purrfect-co');
    r := r || E'\nFAIL an outsider added an install to the workspace';
  exception when others then
    r := r || format(E'\n%s only people in the workspace add an install to it (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform public.github_add_install(ws, t_profile, 77, 'purrfect-co');

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_keller, true);
  select count(*) into n from public.github_accounts where profile_id in (t_profile, keller);
  r := r || format(E'\n%s people in the workspace see who each other are on GitHub (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.github_installs where workspace_id = ws;
  r := r || format(E'\n%s and the workspace''s installs (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_outsider, true);
  select count(*) into n from public.github_accounts;
  select n + count(*) into n from public.github_installs;
  r := r || format(E'\n%s an outsider sees neither (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_tester, true);
  delete from public.github_accounts where profile_id = keller;
  get diagnostics n = row_count;
  r := r || format(E'\n%s nobody disconnects someone else''s GitHub (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  delete from public.github_accounts where profile_id = t_profile;
  get diagnostics n = row_count;
  r := r || format(E'\n%s people disconnect their own (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.github_connect(t_profile, 504, 'someone-else');
    r := r || E'\nFAIL someone said who they are on GitHub without signing in there';
  exception when others then
    r := r || format(E'\n%s nobody says who they are on GitHub without signing in there (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;

  -- Thread deleted, project deleted ------------------------------------------------------------------
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  update public.github_work set thread_id = w_brand, thread_from = 'person' where project_id = whiskr;
  delete from public.threads where id = w_brand;
  select count(*) into n from public.github_work where project_id = whiskr and thread_id is null;
  r := r || format(E'\n%s deleting a thread keeps its pull requests, on no thread (%s)', case when n > 0 then 'ok  ' else 'FAIL' end, n);
  delete from public.projects where id = whiskr;
  select count(*) into n from public.project_repos where project_id = whiskr;
  select n + count(*) into n from public.github_work where project_id = whiskr;
  r := r || format(E'\n%s deleting a project takes its repos and their activity with it (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  raise exception E'GitHub activity checks (all rolled back):%', r;
end;
$$;
