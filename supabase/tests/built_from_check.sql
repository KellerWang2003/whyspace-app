-- Checks for Built from (the migration built_from): who sees and changes what an artifact says it
-- was built from. Paste into the Supabase SQL editor and run it on a database with the seed, after
-- that migration. Like the other check files, it makes up people inside one transaction, tries
-- what each should and shouldn't be able to do, then throws an error on purpose so everything rolls
-- back. Read the results in that error message: every line should start with "ok".
--
-- The people: Keller owns Litterbox Labs. A tester is put straight into Whiskr, so they have
-- limited access and never see Recall. An outsider has an account and no workspace. A tool is the
-- tester's own sign-in with an AI tool's client_id in it.

do $$
declare
  r text := '';
  t_uid uuid := gen_random_uuid();   -- the tester, with limited access to Whiskr
  x_uid uuid := gen_random_uuid();   -- the outsider
  k_uid uuid;                        -- Keller, the owner
  t_profile uuid;
  keller uuid;
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  proto uuid;
  design uuid;
  research uuid;
  recall_a uuid;
  recall_b uuid;
  as_tester text;
  as_outsider text;
  as_keller text;
  as_tool text;
  n int;
  v text;
begin
  select id into proto from public.artifacts where project_id = whiskr and name = 'Whiskr prototype';
  select id into design from public.artifacts where project_id = whiskr and name = 'App design';
  select id into research from public.artifacts where project_id = whiskr and name = 'Cat research';
  select id into recall_a from public.artifacts where project_id = recall order by created_at, id limit 1;
  select id into recall_b from public.artifacts where project_id = recall and id <> recall_a order by created_at, id limit 1;
  select owner_id into keller from public.workspaces where id = ws;
  if proto is null or design is null or research is null or recall_b is null then
    raise exception 'These checks need the seed: Whiskr prototype, App design, Cat research and two of Recall''s artifacts.';
  end if;

  -- Made-up accounts, only inside this transaction. The owner gets a sign-in if the seed's has none.
  insert into auth.users (id, email) values
    (t_uid, 'built.tester@test.example'), (x_uid, 'built.outsider@test.example');
  insert into public.profiles (user_id, name, email) values (t_uid, 'Built tester', 'built.tester@test.example')
    returning id into t_profile;
  insert into public.profiles (user_id, name, email) values (x_uid, 'Built outsider', 'built.outsider@test.example');
  insert into public.project_members (project_id, profile_id) values (whiskr, t_profile);
  select user_id into k_uid from public.profiles where id = keller;
  if k_uid is null then
    k_uid := gen_random_uuid();
    insert into auth.users (id, email, email_confirmed_at) values (k_uid, 'keller.owner@test.example', now());
    update public.profiles set user_id = k_uid where id = keller;
  end if;

  -- The seed already says what two artifacts were built from. These checks start from none.
  delete from public.artifact_sources where project_id in (whiskr, recall);

  as_tester := json_build_object('sub', t_uid, 'role', 'authenticated')::text;
  as_outsider := json_build_object('sub', x_uid, 'role', 'authenticated')::text;
  as_keller := json_build_object('sub', k_uid, 'role', 'authenticated')::text;
  as_tool := json_build_object('sub', t_uid, 'role', 'authenticated', 'client_id', gen_random_uuid())::text;

  perform set_config('role', 'authenticated', true);

  -- Saying it ---------------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_keller, true);
  insert into public.artifact_sources (project_id, artifact_id, source_id) values (recall, recall_a, recall_b);

  perform set_config('request.jwt.claims', as_tester, true);
  insert into public.artifact_sources (project_id, artifact_id, source_id) values (whiskr, proto, research);
  select added_by::text into v from public.artifact_sources where artifact_id = proto and source_id = research;
  r := r || format(E'\n%s someone with limited access says the prototype was built from Cat research, as themselves',
    case when v = t_profile::text then 'ok  ' else 'FAIL' end);
  insert into public.artifact_sources (project_id, artifact_id, source_id) values (whiskr, proto, design);
  select count(*) into n from public.artifact_sources where artifact_id = proto;
  r := r || format(E'\n%s an artifact can be built from more than one (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.artifact_sources (project_id, artifact_id, source_id) values (whiskr, proto, research);
    r := r || E'\nFAIL the same link was saved twice';
  exception when others then
    r := r || format(E'\n%s the same link is saved once (%s)', case when sqlstate = '23505' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    insert into public.artifact_sources (project_id, artifact_id, source_id) values (whiskr, proto, proto);
    r := r || E'\nFAIL an artifact was built from itself';
  exception when others then
    r := r || format(E'\n%s an artifact isn''t built from itself (%s)', case when sqlstate = '23514' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    insert into public.artifact_sources (project_id, artifact_id, source_id) values (whiskr, proto, recall_a);
    r := r || E'\nFAIL an artifact was built from one in another project';
  exception when others then
    r := r || format(E'\n%s only from an artifact in its own project (%s)', case when sqlstate in ('23503', '42501') then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    insert into public.artifact_sources (project_id, artifact_id, source_id) values (recall, recall_b, recall_a);
    r := r || E'\nFAIL someone with limited access linked artifacts in a project they''re not in';
  exception when others then
    r := r || format(E'\n%s not in a project they''re not in (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    insert into public.artifact_sources (project_id, artifact_id, source_id, added_by) values (whiskr, design, research, keller);
    r := r || E'\nFAIL a link was saved as someone else''s';
  exception when others then
    r := r || format(E'\n%s nor as someone else (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;

  -- Reading it --------------------------------------------------------------------------------
  select count(*) into n from public.artifact_sources;
  r := r || format(E'\n%s they see Whiskr''s links and not Recall''s (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_keller, true);
  select count(*) into n from public.artifact_sources;
  r := r || format(E'\n%s a member sees both projects'' (%s)', case when n = 3 then 'ok  ' else 'FAIL' end, n);

  perform set_config('request.jwt.claims', as_outsider, true);
  select count(*) into n from public.artifact_sources;
  r := r || format(E'\n%s someone outside the workspace sees none (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.artifact_sources (project_id, artifact_id, source_id) values (whiskr, design, research);
    r := r || E'\nFAIL someone outside the workspace added a link';
  exception when others then
    r := r || format(E'\n%s and adds none (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  delete from public.artifact_sources where project_id = whiskr;
  get diagnostics n = row_count;
  r := r || format(E'\n%s nor takes one away (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  perform set_config('request.jwt.claims', as_tool, true);
  select count(*) into n from public.artifact_sources;
  r := r || format(E'\n%s an AI tool''s sign-in reads none directly (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.artifact_sources (project_id, artifact_id, source_id) values (whiskr, design, research);
    r := r || E'\nFAIL an AI tool''s sign-in added a link';
  exception when others then
    r := r || format(E'\n%s nor adds one (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;

  -- Changing it -------------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_tester, true);
  begin
    update public.artifact_sources set source_id = design where artifact_id = proto and source_id = research;
    r := r || E'\nFAIL a link was changed in place';
  exception when others then
    r := r || format(E'\n%s a link isn''t changed in place: it''s taken away and added (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  delete from public.artifact_sources where artifact_id = proto and source_id = design;
  get diagnostics n = row_count;
  r := r || format(E'\n%s anyone in the project takes one away (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  perform set_config('role', 'none', true);
  delete from public.artifacts where id = research;
  select count(*) into n from public.artifact_sources where source_id = research or artifact_id = research;
  r := r || format(E'\n%s removing an artifact takes its links with it (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  raise exception E'Built from checks (all rolled back):%', r;
end;
$$;
