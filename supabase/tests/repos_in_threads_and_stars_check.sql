-- Checks for repos in threads and stars (the migration repos_in_threads_and_stars): who moves a
-- linked repo onto a thread or back onto the project, and that a star is yours alone. Paste into
-- the Supabase SQL editor and run it on a database with the seed, after that migration. Like the
-- other check files, it makes up people inside one transaction, tries what each should and
-- shouldn't be able to do, then throws an error on purpose so everything rolls back. Read the
-- results in that error message: every line should start with "ok".
--
-- The people: Keller owns Litterbox Labs and is in Whiskr and Recall. A tester is put straight
-- into Whiskr, so they have limited access and never see Recall. An outsider has an account and no
-- workspace. "The function" is the github Edge Function, which links with the secret key.

do $$
declare
  r text := '';
  t_uid uuid := gen_random_uuid();
  x_uid uuid := gen_random_uuid();
  k_uid uuid;
  t_profile uuid;
  x_profile uuid;
  keller uuid;
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  w_app uuid;
  w_brand uuid;
  r_proto uuid;
  w_artifact uuid;
  r_artifact uuid;
  w_link public.project_repos;
  r_link public.project_repos;
  as_tester text;
  as_outsider text;
  as_keller text;
  n int;
  v uuid;
  star uuid;
begin
  select id into w_app from public.threads where project_id = whiskr and name = 'App';
  select id into w_brand from public.threads where project_id = whiskr and name = 'Brand';
  select id into r_proto from public.threads where project_id = recall and name = 'Prototype';
  select id into w_artifact from public.artifacts where project_id = whiskr order by created_at, id limit 1;
  select id into r_artifact from public.artifacts where project_id = recall order by created_at, id limit 1;
  select owner_id into keller from public.workspaces where id = ws;
  if w_app is null or w_brand is null or r_proto is null or w_artifact is null or r_artifact is null then
    raise exception 'These checks need the seed: Whiskr''s App and Brand threads, Recall''s Prototype, and artifacts in both.';
  end if;

  insert into auth.users (id, email) values
    (t_uid, 'star.tester@test.example'), (x_uid, 'star.outsider@test.example');
  insert into public.profiles (user_id, name, email) values (t_uid, 'Star tester', 'star.tester@test.example')
    returning id into t_profile;
  insert into public.profiles (user_id, name, email) values (x_uid, 'Star outsider', 'star.outsider@test.example')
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

  -- The function links a repo to each project; it starts on the project itself.
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  w_link := public.github_link(t_profile, whiskr, 9101, 'purrfect-co', 'whiskr-app', 77);
  r_link := public.github_link(keller, recall, 9102, 'purrfect-co', 'recall-app', 77);
  r := r || format(E'\n%s a newly linked repo sits on the project, in no thread',
    case when w_link.thread_id is null then 'ok  ' else 'FAIL' end);

  -- Moving a repo --------------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_tester, true);
  update public.project_repos set thread_id = w_app where id = w_link.id;
  select thread_id into v from public.project_repos where id = w_link.id;
  r := r || format(E'\n%s someone with limited access puts their project''s repo on a thread',
    case when v = w_app then 'ok  ' else 'FAIL' end);
  update public.project_repos set thread_id = w_brand where id = w_link.id;
  select thread_id into v from public.project_repos where id = w_link.id;
  r := r || format(E'\n%s and moves it to another thread', case when v = w_brand then 'ok  ' else 'FAIL' end);
  update public.project_repos set thread_id = null where id = w_link.id;
  select thread_id into v from public.project_repos where id = w_link.id;
  r := r || format(E'\n%s and back onto the project', case when v is null then 'ok  ' else 'FAIL' end);

  begin
    update public.project_repos set thread_id = r_proto where id = w_link.id;
    r := r || E'\nFAIL a repo went onto another project''s thread';
  exception when others then
    r := r || format(E'\n%s a repo can''t go onto another project''s thread: "%s"',
      case when sqlstate = '23503' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  begin
    update public.project_repos set name = 'renamed' where id = w_link.id;
    r := r || E'\nFAIL someone changed a repo''s name';
  exception when others then
    r := r || format(E'\n%s nobody changes anything else about a repo: "%s"',
      case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  update public.project_repos set thread_id = null where id = r_link.id;
  get diagnostics n = row_count;
  r := r || format(E'\n%s nobody moves a repo in a project they''re not in', case when n = 0 then 'ok  ' else 'FAIL' end);

  perform set_config('request.jwt.claims', as_outsider, true);
  update public.project_repos set thread_id = w_app where id = w_link.id;
  get diagnostics n = row_count;
  r := r || format(E'\n%s an outsider can''t move one either', case when n = 0 then 'ok  ' else 'FAIL' end);

  -- Stars ----------------------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_tester, true);
  insert into public.stars (artifact_id) values (w_artifact) returning id into star;
  insert into public.stars (project_repo_id) values (w_link.id);
  select count(*) into n from public.stars where profile_id = t_profile;
  r := r || format(E'\n%s someone stars an artifact and a repo they can see, as themselves',
    case when n = 2 then 'ok  ' else 'FAIL' end);

  begin
    insert into public.stars (artifact_id) values (w_artifact);
    r := r || E'\nFAIL the same artifact was starred twice';
  exception when others then
    r := r || format(E'\n%s the same artifact isn''t starred twice: "%s"',
      case when sqlstate = '23505' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  begin
    insert into public.stars (artifact_id, project_repo_id) values (w_artifact, w_link.id);
    r := r || E'\nFAIL one star held two things';
  exception when others then
    r := r || format(E'\n%s a star holds one thing: "%s"', case when sqlstate = '23514' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  begin
    insert into public.stars (artifact_id) values (r_artifact);
    r := r || E'\nFAIL someone starred an artifact in a project they''re not in';
  exception when others then
    r := r || format(E'\n%s nobody stars an artifact they can''t see: "%s"',
      case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  begin
    insert into public.stars (project_repo_id) values (r_link.id);
    r := r || E'\nFAIL someone starred a repo in a project they''re not in';
  exception when others then
    r := r || format(E'\n%s nobody stars a repo they can''t see: "%s"',
      case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  begin
    insert into public.stars (profile_id, artifact_id) values (keller, w_artifact);
    r := r || E'\nFAIL someone starred an artifact for someone else';
  exception when others then
    r := r || format(E'\n%s nobody stars for someone else: "%s"',
      case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  perform set_config('request.jwt.claims', as_keller, true);
  select count(*) into n from public.stars where profile_id = t_profile;
  r := r || format(E'\n%s nobody else sees someone''s stars, the owner included', case when n = 0 then 'ok  ' else 'FAIL' end);
  delete from public.stars where id = star;
  get diagnostics n = row_count;
  r := r || format(E'\n%s nobody else takes someone''s star off', case when n = 0 then 'ok  ' else 'FAIL' end);
  insert into public.stars (artifact_id) values (w_artifact);
  select count(*) into n from public.stars where profile_id = keller;
  r := r || format(E'\n%s two people star the same artifact, each for themselves', case when n = 1 then 'ok  ' else 'FAIL' end);

  perform set_config('request.jwt.claims', as_outsider, true);
  begin
    insert into public.stars (artifact_id) values (w_artifact);
    r := r || E'\nFAIL an outsider starred an artifact';
  exception when others then
    r := r || format(E'\n%s an outsider stars nothing: "%s"', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  perform set_config('request.jwt.claims', as_tester, true);
  begin
    update public.stars set artifact_id = w_artifact where id = star;
    r := r || E'\nFAIL someone changed a star';
  exception when others then
    r := r || format(E'\n%s a star isn''t changed, only added or taken off: "%s"',
      case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  delete from public.stars where id = star;
  get diagnostics n = row_count;
  r := r || format(E'\n%s someone takes their own star off', case when n = 1 then 'ok  ' else 'FAIL' end);

  -- When what it's on goes -----------------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  update public.project_repos set thread_id = w_brand where id = w_link.id;
  delete from public.threads where id = w_brand;
  select thread_id into v from public.project_repos where id = w_link.id;
  select count(*) into n from public.project_repos where id = w_link.id;
  r := r || format(E'\n%s when its thread is deleted, the repo stays, on the project',
    case when n = 1 and v is null then 'ok  ' else 'FAIL' end);
  delete from public.project_repos where id = w_link.id;
  select count(*) into n from public.stars where project_repo_id = w_link.id;
  r := r || format(E'\n%s unlinking a repo takes its stars off', case when n = 0 then 'ok  ' else 'FAIL' end);
  delete from public.artifacts where id = w_artifact;
  select count(*) into n from public.stars where artifact_id = w_artifact;
  r := r || format(E'\n%s deleting an artifact takes its stars off', case when n = 0 then 'ok  ' else 'FAIL' end);

  raise exception E'Repos in threads and stars checks (all rolled back):%', r;
end $$;
