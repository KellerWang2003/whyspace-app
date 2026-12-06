-- Checks for archiving artifacts (the migration archive_artifacts): who archives and restores an artifact, that
-- the database writes who did it and when, that an archived artifact stays as it was until it's restored, and that
-- search, your Bobbin and AI tools leave it out. Paste into the Supabase SQL editor and run it on a database with
-- the seed, after that migration. Like the other check files, it makes up people and a tool inside one transaction,
-- tries what each should and shouldn't be able to do, then throws an error on purpose so everything rolls back.
-- Read the results in that error message: every line should start with "ok".
--
-- The people: Keller owns Litterbox Labs and is in Whiskr. A tester is put straight into Whiskr, so they have
-- limited access, and has connected Claude. An outsider is only in Recall.

do $$
declare
  r text := '';
  t_uid uuid := gen_random_uuid();
  o_uid uuid := gen_random_uuid();
  k_uid uuid;
  t_profile uuid;
  o_profile uuid;
  keller uuid;
  claude uuid := gen_random_uuid();
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  w_brand uuid;
  w_app uuid;
  figma uuid;
  doc uuid;
  second uuid;
  as_tester text;
  as_outsider text;
  as_keller text;
  as_claude text;
  a public.artifacts;
  first_at timestamptz;
  before_at timestamptz;
  j jsonb;
  n int;
begin
  select id into w_brand from public.threads where project_id = whiskr and name = 'Brand';
  select id into w_app from public.threads where project_id = whiskr and name = 'App';
  select id into figma from public.artifacts where project_id = whiskr order by created_at, id limit 1;
  select owner_id into keller from public.workspaces where id = ws;
  if w_brand is null or w_app is null or figma is null or recall is null then
    raise exception 'These checks need the seed: Whiskr with its Brand and App threads and an artifact, and Recall.';
  end if;

  insert into auth.users (id, email) values
    (t_uid, 'archive.tester@test.example'), (o_uid, 'archive.outsider@test.example');
  insert into public.profiles (user_id, name, email) values (t_uid, 'Archive tester', 'archive.tester@test.example')
    returning id into t_profile;
  insert into public.profiles (user_id, name, email) values (o_uid, 'Archive outsider', 'archive.outsider@test.example')
    returning id into o_profile;
  insert into public.project_members (project_id, profile_id) values (whiskr, t_profile), (recall, o_profile);
  select user_id into k_uid from public.profiles where id = keller;
  if k_uid is null then
    k_uid := gen_random_uuid();
    insert into auth.users (id, email, email_confirmed_at) values (k_uid, 'archive.keller@test.example', now());
    update public.profiles set user_id = k_uid where id = keller;
  end if;
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method)
    values (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values (gen_random_uuid(), t_uid, claude, 'email');

  as_tester := json_build_object('sub', t_uid, 'role', 'authenticated')::text;
  as_outsider := json_build_object('sub', o_uid, 'role', 'authenticated')::text;
  as_keller := json_build_object('sub', k_uid, 'role', 'authenticated')::text;
  as_claude := json_build_object('sub', t_uid, 'role', 'authenticated', 'client_id', claude)::text;

  -- Archiving ------------------------------------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_keller, true);
  select updated_at into before_at from public.artifacts where id = figma;
  update public.artifacts set archived_at = '2020-01-01', archived_by = t_profile where id = figma;
  select * into a from public.artifacts where id = figma;
  r := r || format(E'\n%s a member archives an artifact, and the database writes who and when, whatever the app sends',
    case when a.archived_by = keller and a.archived_at > now() - interval '1 minute' then 'ok  ' else 'FAIL' end);
  first_at := a.archived_at;
  r := r || format(E'\n%s archiving keeps the artifact''s own time, so it isn''t news',
    case when a.updated_at = before_at and before_at < now() then 'ok  ' else 'FAIL' end);

  begin
    update public.artifacts set name = 'Renamed while archived' where id = figma;
    r := r || E'\nFAIL renamed an archived artifact';
  exception when others then
    r := r || format(E'\n%s an archived artifact can''t be renamed (%s)',
      case when sqlerrm = 'It''s archived. Restore it first.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    update public.artifacts set thread_id = w_app where id = figma;
    r := r || E'\nFAIL moved an archived artifact';
  exception when others then
    r := r || E'\nok   an archived artifact can''t move to another thread';
  end;
  update public.artifacts set archived_at = now() + interval '1 day', archived_by = null where id = figma;
  select * into a from public.artifacts where id = figma;
  r := r || format(E'\n%s archiving it again keeps who archived it first, and when',
    case when a.archived_by = keller and a.archived_at = first_at then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'none', true);

  -- Someone with limited access ------------------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_tester, true);
  update public.artifacts set archived_at = null where id = figma;
  select * into a from public.artifacts where id = figma;
  r := r || format(E'\n%s someone with limited access restores it, and who archived it goes with it',
    case when a.archived_at is null and a.archived_by is null then 'ok  ' else 'FAIL' end);
  r := r || format(E'\n%s restoring keeps its time too', case when a.updated_at = before_at then 'ok  ' else 'FAIL' end);
  update public.artifacts set name = a.name || ' ' where id = figma;
  update public.artifacts set name = btrim(name) where id = figma;
  select * into a from public.artifacts where id = figma;
  r := r || format(E'\n%s a restored artifact can change again, and that moves its time',
    case when a.updated_at = now() then 'ok  ' else 'FAIL' end);

  insert into public.artifacts (project_id, thread_id, name, kind, source, location, body, archived_at, archived_by)
  values (whiskr, w_brand, 'Archive me', 'doc', 'Whyspace', 'Saved as text', 'First words.', now(), keller)
  returning * into a;
  doc := a.id;
  r := r || format(E'\n%s a new artifact is never archived, whatever the app sends',
    case when a.archived_at is null and a.archived_by is null then 'ok  ' else 'FAIL' end);
  update public.artifacts set archived_by = keller where id = doc;
  select * into a from public.artifacts where id = doc;
  r := r || format(E'\n%s nobody can write who archived an artifact that isn''t archived',
    case when a.archived_by is null then 'ok  ' else 'FAIL' end);
  update public.artifacts set archived_at = now() where id = doc;
  select * into a from public.artifacts where id = doc;
  r := r || format(E'\n%s someone with limited access archives one too',
    case when a.archived_by = t_profile then 'ok  ' else 'FAIL' end);
  begin
    update public.artifacts set body = 'Changed while archived.' where id = doc;
    r := r || E'\nFAIL changed the text of an archived doc';
  exception when others then
    r := r || E'\nok   an archived doc''s text can''t change';
  end;
  select count(*) into n from public.artifact_versions where artifact_id = doc;
  r := r || format(E'\n%s archiving isn''t a version (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  select count(*) into n from public.search_all('Archive me') s where s.id = doc;
  r := r || format(E'\n%s search leaves an archived artifact out', case when n = 0 then 'ok  ' else 'FAIL' end);
  j := public.duet_record(ws);
  select count(*) into n from jsonb_array_elements(j -> 'docs') d where (d ->> 'id')::uuid = doc;
  r := r || format(E'\n%s your Bobbin doesn''t read an archived doc', case when n = 0 then 'ok  ' else 'FAIL' end);
  select count(*) into n from jsonb_array_elements(j -> 'docs') d where (d ->> 'id')::uuid = figma;
  r := r || format(E'\n%s ... and still reads the restored one', case when n = 1 then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'none', true);

  -- Someone outside the project ------------------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_outsider, true);
  update public.artifacts set archived_at = null where id = doc;
  update public.artifacts set archived_at = now() where id = figma;
  perform set_config('role', 'none', true);
  select count(*) into n from public.artifacts where (id = doc and archived_at is null) or (id = figma and archived_at is not null);
  r := r || format(E'\n%s someone outside the project can''t archive or restore its artifacts (%s changed)',
    case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- AI tools ---------------------------------------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_find_artifacts('Archive me', whiskr);
  select count(*) into n from jsonb_array_elements(j -> 'artifacts') x where (x ->> 'id')::uuid = doc;
  r := r || format(E'\n%s an AI tool''s search leaves an archived artifact out', case when n = 0 then 'ok  ' else 'FAIL' end);
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_artifact(doc);
  r := r || format(E'\n%s an AI tool that opens an archived doc is told it''s archived, by whom and since when',
    case when (j ->> 'archived')::boolean and j ->> 'archived_by' = 'Archive tester'
              and j ->> 'archived_on' = to_char(now(), 'YYYY-MM-DD') then 'ok  ' else 'FAIL' end);
  perform set_config('whyspace.connector', '', true);
  begin
    perform public.connector_update_artifact(doc, 'New words from Claude.', 1);
    r := r || E'\nFAIL an AI tool changed an archived doc';
  exception when others then
    r := r || format(E'\n%s an AI tool can''t change an archived doc (%s)',
      case when sqlerrm = 'It''s archived. Restore it first.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);
  j := public.connector_save_artifact(whiskr, 'Archive me', 'Claude''s new doc.');
  second := (j -> 'artifact' ->> 'id')::uuid;
  r := r || format(E'\n%s an AI tool saving a doc named like an archived one saves a new one (%s)',
    case when j ->> 'saved' = 'new' and second <> doc then 'ok  ' else 'FAIL' end, j ->> 'saved');
  perform set_config('whyspace.connector', '', true);
  j := public.connector_artifact(second);
  r := r || format(E'\n%s a doc that isn''t archived says nothing about archiving',
    case when not (j ? 'archived') and not (j ? 'archived_by') then 'ok  ' else 'FAIL' end);
  perform set_config('whyspace.connector', '', true);
  perform set_config('role', 'none', true);

  raise exception E'Archive artifacts checks (all rolled back):%', r;
end;
$$;
