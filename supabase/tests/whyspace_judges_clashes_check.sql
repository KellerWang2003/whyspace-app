-- Checks for Whyspace judging clashes (the migration whyspace_judges_clashes).
-- Paste into the Supabase SQL editor and run it on a database with the seed, after
-- that migration, duet_ai_foundation and logged_means_decided. Like the other check files, it makes up
-- people and tools inside one transaction, tries what each should and shouldn't be
-- able to do, then throws an error on purpose so everything rolls back.
-- Read the results in that error message: every line should start with "ok".
--
-- The duet function does the judging. Here its part is played by hand: these checks
-- call what it calls (clash_read, clash_judged and the connector's versions of them).
-- Each API request is its own transaction, so between requests these checks switch
-- the connector's pass off again by hand (the "new request" lines).

do $$
declare
  r text := '';
  a_uid uuid := gen_random_uuid();   -- Ada: a Whiskr member who connected Claude. Her decisions clash.
  b_uid uuid := gen_random_uuid();   -- Ben: a Whiskr member whose decision they clash with
  c_uid uuid := gen_random_uuid();   -- Cy: a Whiskr member, neither of the two
  o_uid uuid := gen_random_uuid();   -- Olive: a Recall member who connected Claude
  a_profile uuid;
  b_profile uuid;
  c_profile uuid;
  o_profile uuid;
  claude uuid := gen_random_uuid();
  -- From the seed
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  litterbox uuid := (select workspace_id from public.projects where name = 'Whiskr');
  marketing uuid;
  brand uuid;
  research uuid;
  d_dot uuid;       -- "Add the swipe dot to the logo", confirmed, in Brand
  d_red uuid;       -- "Use red as the brand color", confirmed, replaced by the blue one
  d_guess uuid;     -- what was a guess of Keller's, decided since every logged decision is
  d_open uuid;      -- an open question of Ben's
  d_austin uuid;    -- "Launch in Austin first", confirmed
  recall_decision uuid;
  -- Made during the checks
  as_ada text;
  as_ben text;
  as_cy text;
  as_olive text;
  as_claude text;
  as_olive_claude text;
  b_blue uuid;      -- Ben's confirmed decision
  b_new uuid;
  a_conf uuid;      -- a decision Ada confirmed herself
  teal uuid;
  mine uuid;
  ask uuid;
  dropped uuid;
  june uuid;
  held1 uuid;
  w1 uuid;
  w2 uuid;
  w3 uuid;
  big uuid;
  x uuid;           -- a clash
  x2 uuid;
  hand uuid;         -- a decision of Ada's with a clash she raised by hand
  chat uuid;
  chat2 uuid;
  other_workspace uuid;
  j jsonb;
  v_words text;
  v_standing int;
  v_thread int;     -- decided decisions that stand in Marketing
  v_brand int;      -- and in Brand
  n int;
  m int;
  v text;
  b boolean;
  zeros text := repeat(',0', 382);
begin
  select id into marketing from public.threads where project_id = whiskr and name = 'Marketing';
  select id into brand from public.threads where project_id = whiskr and name = 'Brand';
  select id into research from public.threads where project_id = whiskr and name = 'Research';
  select id into d_dot from public.decisions where project_id = whiskr and title = 'Add the swipe dot to the logo';
  select id into d_red from public.decisions where project_id = whiskr and title = 'Use red as the brand color';
  select id into d_guess from public.decisions where project_id = whiskr and title = 'Make the promo video 15 seconds';
  select id into d_austin from public.decisions where project_id = whiskr and title = 'Launch in Austin first';
  select id into recall_decision from public.decisions where project_id = recall and state = 'confirmed' limit 1;

  -- Made-up accounts, a tool and its connections, only inside this transaction.
  insert into auth.users (id, email) values
    (a_uid, 'clash.ada@test.example'), (b_uid, 'clash.ben@test.example'),
    (c_uid, 'clash.cy@test.example'), (o_uid, 'clash.olive@test.example');
  insert into public.profiles (user_id, name, email) values (a_uid, 'Ada Author', 'clash.ada@test.example') returning id into a_profile;
  insert into public.profiles (user_id, name, email) values (b_uid, 'Ben Teammate', 'clash.ben@test.example') returning id into b_profile;
  insert into public.profiles (user_id, name, email) values (c_uid, 'Cy Member', 'clash.cy@test.example') returning id into c_profile;
  insert into public.profiles (user_id, name, email) values (o_uid, 'Olive Outsider', 'clash.olive@test.example') returning id into o_profile;
  insert into public.workspace_members (workspace_id, profile_id) values
    (litterbox, a_profile), (litterbox, b_profile), (litterbox, c_profile), (litterbox, o_profile)
  on conflict do nothing;
  insert into public.project_members (project_id, profile_id) values
    (whiskr, a_profile), (whiskr, b_profile), (whiskr, c_profile), (recall, o_profile)
  on conflict do nothing;
  delete from public.project_members where project_id = whiskr and profile_id = o_profile;
  delete from public.project_members where project_id = recall and profile_id in (a_profile, b_profile, c_profile);
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method) values
    (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values
    (gen_random_uuid(), a_uid, claude, 'email'), (gen_random_uuid(), o_uid, claude, 'email');

  as_ada := json_build_object('sub', a_uid, 'role', 'authenticated')::text;
  as_ben := json_build_object('sub', b_uid, 'role', 'authenticated')::text;
  as_cy := json_build_object('sub', c_uid, 'role', 'authenticated')::text;
  as_olive := json_build_object('sub', o_uid, 'role', 'authenticated')::text;
  as_claude := json_build_object('sub', a_uid, 'role', 'authenticated', 'client_id', claude)::text;
  as_olive_claude := json_build_object('sub', o_uid, 'role', 'authenticated', 'client_id', claude)::text;

  -- Ben's confirmed decision, and one Ada confirmed herself.
  insert into public.decisions (project_id, thread_id, title, why, state, author_id)
  values (whiskr, brand, 'All Whiskr marketing uses the brand blue', 'One color everywhere is how people learn it.', 'confirmed', b_profile)
  returning id into b_blue;
  insert into public.decisions (project_id, thread_id, title, why, state, author_id)
  values (whiskr, marketing, 'Ship the posters in May', 'The shelters open their summer programs in June.', 'confirmed', a_profile)
  returning id into a_conf;
  insert into public.decisions (project_id, thread_id, title, state, author_id)
  values (whiskr, marketing, 'Which shelters get the posters first?', 'open', b_profile)
  returning id into d_open;

  -- Decided ones that stand, and open questions (changed_decisions_are_versions: a new decision may
  -- answer one).
  select count(*) into v_standing from public.decisions c
  where c.project_id = whiskr and c.state in ('confirmed', 'open') and c.withdrawn_at is null
    and not exists (select 1 from public.decisions n2 where n2.replaces_id = c.id and n2.state = 'confirmed' and n2.withdrawn_at is null);
  select count(*) filter (where c.thread_id = marketing), count(*) filter (where c.thread_id = brand) into v_thread, v_brand
  from public.decisions c
  where c.project_id = whiskr and c.state in ('confirmed', 'open') and c.withdrawn_at is null
    and not exists (select 1 from public.decisions n2 where n2.replaces_id = c.id and n2.state = 'confirmed' and n2.withdrawn_at is null);

  -- What the API serves -----------------------------------------------------------------
  -- A function that runs with its owner's rights lives in the private schema, behind one in
  -- public that passes the call on. Supabase's security advisor warns about any other.
  select count(*), coalesce(string_agg(p.proname, ', ' order by p.proname), 'none') into n, v
  from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where s.nspname = 'public' and p.prosecdef
    and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))
    and not exists (select 1 from pg_depend e where e.classid = 'pg_proc'::regclass and e.objid = p.oid and e.deptype = 'e');
  r := r || format(E'\n%s the API: no function it serves runs with its owner''s rights (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, v);

  -- What an AI tool can reach -----------------------------------------------------------
  -- These checks save Bobbin's work, so the request carries the proof the duet Edge Function sends
  -- (only_bobbin_saves_bobbins_work). only_bobbin_saves_check.sql tries the steps without one.
  insert into private.duet_proofs (id, user_id)
    select '0b0bb1e5-0000-4000-8000-000000000001', u.id from auth.users u;
  perform set_config('request.headers', '{"x-whyspace-proof":"0b0bb1e5-0000-4000-8000-000000000001"}', true);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  begin
    perform set_config('request.path', '/rpc/connector_clash_read', true);
    perform public.check_request();
    perform set_config('request.path', '/rpc/connector_clash_judged', true);
    perform public.check_request();
    perform set_config('request.path', '/rpc/connector_clash_meanings', true);
    perform public.check_request();
    perform set_config('request.path', '/rpc/connector_answer_clash', true);
    perform public.check_request();
    perform set_config('request.path', '/rpc/connector_log_ai_usage', true);
    perform public.check_request();
    r := r || E'\nok   Claude: the request check lets it read, save and answer a clash check through the connector';
  exception when others then
    r := r || E'\nFAIL Claude: the request check stopped a connector clash function';
  end;
  n := 0;
  foreach v in array array['clash_read', 'clash_judged', 'clash_meanings', 'dismiss_clash', 'talk_about_clash', 'see_clash', 'answer_clash', 'log_ai_usage'] loop
    begin
      perform set_config('request.path', '/rpc/' || v, true);
      perform public.check_request();
      n := n + 1;
    exception when others then
      null;
    end;
  end loop;
  r := r || format(E'\n%s Claude: the request check keeps it away from the members'' own clash functions (%s let through)',
    case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.clash_checks;
  select count(*) into m from public.clash_views;
  r := r || format(E'\n%s Claude, outside the connector: reads no checks and no views (%s, %s)',
    case when n = 0 and m = 0 then 'ok  ' else 'FAIL' end, n, m);

  -- Claude logs a decision, and Whyspace reads the project for it -------------------------
  j := public.connector_log_decision(p_project_id => whiskr, p_title => 'Use teal for the end card',
    p_why => 'Teal pops against the video.', p_thread_id => marketing, p_chat_title => 'End card',
    p_builds_on => array[d_dot]);
  perform set_config('whyspace.connector', '', true);  -- new request
  teal := (j #>> '{decision,id}')::uuid;
  chat := (j ->> 'chat_id')::uuid;

  j := public.connector_clash_read(teal);
  perform set_config('whyspace.connector', '', true);  -- new request
  v_words := j ->> 'words';
  r := r || format(E'\n%s read: the decision, its tool and the workspace''s AI switch come back (%s, %s, %s)',
    case when j #>> '{decision,title}' = 'Use teal for the end card' and j ->> 'tool' = 'Claude'
              and (j ->> 'ai_on')::boolean and (j ->> 'workspace_id')::uuid = litterbox
              and (j ->> 'asked_by')::uuid = a_profile and j #>> '{decision,builds_on,0}' = 'Add the swipe dot to the logo'
         then 'ok  ' else 'FAIL' end, j #>> '{decision,title}', j ->> 'tool', j ->> 'ai_on');
  r := r || format(E'\n%s read: every confirmed decision that stands is read, whatever its words (%s of %s)',
    case when (j ->> 'standing')::int = v_standing and jsonb_array_length(j -> 'candidates') = v_standing
              and not (j ->> 'narrowed')::boolean and not (j ->> 'needs_meaning')::boolean
         then 'ok  ' else 'FAIL' end, jsonb_array_length(j -> 'candidates'), v_standing);
  select string_agg(c ->> 'near', ',' order by ord) into v from jsonb_array_elements(j -> 'candidates') with ordinality as t (c, ord);
  select count(*) filter (where c ->> 'near' = 'thread'), count(*) filter (where c ->> 'near' = 'linked')
  into n, m from jsonb_array_elements(j -> 'candidates') c;
  r := r || format(E'\n%s read: closest first, the same thread, then the linked ones, then the rest (%s in its thread, %s linked)',
    case when v ~ '^(thread,)+(linked,)+(rest,?)+$' and n = v_thread and m = 1 then 'ok  ' else 'FAIL' end, n, m);
  select count(*) into n from jsonb_array_elements(j -> 'candidates') c
  where c ->> 'near' = 'linked' and (c ->> 'id')::uuid = d_dot;
  r := r || format(E'\n%s read: the decision it builds on counts as linked', case when n = 1 then 'ok  ' else 'FAIL' end);
  select count(*) into n from jsonb_array_elements(j -> 'candidates') c where (c ->> 'id')::uuid in (d_red, teal);
  select count(*) into m from jsonb_array_elements(j -> 'candidates') c where (c ->> 'id')::uuid = d_guess;
  r := r || format(E'\n%s read: a replaced decision and the decision itself aren''t read, and what was a guess is (%s, %s)',
    case when n = 0 and m = 1 then 'ok  ' else 'FAIL' end, n, m);
  select count(*) into n from jsonb_array_elements(j -> 'candidates') c
  where (c ->> 'id')::uuid = d_open and (c ->> 'open')::boolean;
  select count(*) into m from jsonb_array_elements(j -> 'candidates') c where c ? 'open';
  r := r || format(E'\n%s read: an open question is read, and says it''s open (%s, %s marked)',
    case when n = 1 and m = 1 then 'ok  ' else 'FAIL' end, n, m);
  r := r || format(E'\n%s read: no meanings are owed in a small project (%s)',
    case when jsonb_array_length(j -> 'owed') = 0 then 'ok  ' else 'FAIL' end, jsonb_array_length(j -> 'owed'));

  begin
    perform public.connector_clash_read(d_guess);
    r := r || E'\nFAIL Claude: checked a decision it didn''t log';
  exception when others then
    r := r || format(E'\n%s Claude: can only check a decision it logged for its member (%s)',
      case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_clash_judged(gen_random_uuid(), d_guess, 'x', 'clear');
    r := r || E'\nFAIL Claude: saved a check for a decision it didn''t log';
  exception when others then
    r := r || E'\nok   Claude: can''t save a check for a decision it didn''t log';
  end;
  perform set_config('whyspace.connector', '', true);  -- new request

  perform set_config('request.jwt.claims', as_olive_claude, true);
  begin
    perform public.connector_clash_read(teal);
    r := r || E'\nFAIL someone else''s Claude: checked Ada''s decision';
  exception when others then
    r := r || E'\nok   someone else''s Claude: can''t check Ada''s decision';
  end;
  perform set_config('whyspace.connector', '', true);  -- new request

  perform set_config('request.jwt.claims', as_ada, true);
  begin
    perform public.connector_clash_read(teal);
    r := r || E'\nFAIL member: used a connector function without an AI tool';
  exception when others then
    r := r || E'\nok   member: the connector''s clash functions are for connected AI tools only';
  end;
  perform set_config('request.jwt.claims', as_cy, true);
  j := public.clash_read(teal);
  r := r || format(E'\n%s member: any member of the project can have a decision checked (%s read)',
    case when j -> 'tool' = 'null'::jsonb and jsonb_array_length(j -> 'candidates') = v_standing then 'ok  ' else 'FAIL' end,
    jsonb_array_length(j -> 'candidates'));
  perform set_config('request.jwt.claims', as_olive, true);
  begin
    perform public.clash_read(teal);
    r := r || E'\nFAIL someone outside Whiskr: read its decisions for a check';
  exception when others then
    r := r || format(E'\n%s someone outside Whiskr: can''t have its decisions read (%s)',
      case when sqlstate = 'P0002' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    perform public.clash_judged(gen_random_uuid(), teal, v_words, 'clash', b_blue, 'Made up.');
    r := r || E'\nFAIL someone outside Whiskr: saved a check there';
  exception when others then
    r := r || E'\nok   someone outside Whiskr: can''t save a check there';
  end;

  -- Whyspace finds a clash, and holds it for Claude's person ------------------------------
  perform set_config('request.jwt.claims', as_claude, true);
  x := gen_random_uuid();
  j := public.connector_clash_judged(x, teal, v_words, 'clash', b_blue,
    '  The end card would be teal,   but all marketing uses the brand blue. ', v_standing, v_standing, 2, 1800,
    '  What color   is the end card? ');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s found: a clash for a decision Claude logged is new and held (%s)',
    case when j ->> 'state' = 'new' and (j #>> '{clash,held}')::boolean and (j ->> 'check_id')::uuid = x
              and (j #>> '{clash,with}')::uuid = b_blue then 'ok  ' else 'FAIL' end, j ->> 'state');
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes k
  where k.decision_id = teal and k.clashes_with_id = b_blue and k.state = 'open' and k.by_whyspace and k.held
    and k.raised_by is null and k.check_id = x
    and k.note = 'The end card would be teal, but all marketing uses the brand blue.';
  r := r || format(E'\n%s found: it''s Whyspace''s, raised by nobody, with its one sentence tidied', case when n = 1 then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.clashes k
  where k.decision_id = teal and k.clashes_with_id = b_blue and k.question = 'What color is the end card?';
  r := r || format(E'\n%s found: its short question is kept, tidied', case when n = 1 then 'ok  ' else 'FAIL' end);

  -- A clash found before clashes had a question gets one later, once, from someone who sees it.
  update public.clashes set question = null where decision_id = teal and clashes_with_id = b_blue;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ben, true);
  j := public.clash_question_read((select id from public.clashes where decision_id = teal and clashes_with_id = b_blue));
  b := public.clash_question_saved((select id from public.clashes where decision_id = teal and clashes_with_id = b_blue), 'Which color? ');
  r := r || format(E'\n%s older clash: a teammate can''t read or write the question of a clash that''s still held', case when j is null and not b then 'ok  ' else 'FAIL' end);
  perform set_config('request.jwt.claims', as_olive, true);
  b := public.clash_question_saved((select id from public.clashes where decision_id = teal and clashes_with_id = b_blue), 'Which color? ');
  r := r || format(E'\n%s older clash: someone outside the project can''t write its question', case when not b then 'ok  ' else 'FAIL' end);
  perform set_config('request.jwt.claims', as_ada, true);
  j := public.clash_question_read((select id from public.clashes where decision_id = teal and clashes_with_id = b_blue));
  r := r || format(E'\n%s older clash: its person reads both decisions and the why', case when j #>> '{new,title}' is not null and j #>> '{earlier,title}' is not null and j ->> 'note' is not null then 'ok  ' else 'FAIL' end);
  b := public.clash_question_saved((select id from public.clashes where decision_id = teal and clashes_with_id = b_blue), '  What color   is the end card? ');
  j := public.clash_question_read((select id from public.clashes where decision_id = teal and clashes_with_id = b_blue));
  r := r || format(E'\n%s older clash: its question is saved once, then it''s not read again', case when b and j is null and not public.clash_question_saved((select id from public.clashes where decision_id = teal and clashes_with_id = b_blue), 'Another?') then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes k
  where k.decision_id = teal and k.clashes_with_id = b_blue and k.question = 'What color is the end card?';
  r := r || format(E'\n%s older clash: the question is tidied', case when n = 1 then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.clash_checks k
  where k.id = x and k.decision_id = teal and k.project_id = whiskr and k.asked_by = a_profile and k.tool = 'Claude'
    and k.outcome = 'clash' and k.against_id = b_blue and k.words = v_words
    and k.against_words = (select private.decision_words(d.title, d.why) from public.decisions d where d.id = b_blue)
    and k.standing = v_standing and k.read = v_standing and k.listed = 2 and k.ms = 1800;
  r := r || format(E'\n%s found: the check is kept, with what it read and what it found', case when n = 1 then 'ok  ' else 'FAIL' end);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.clashes where decision_id = teal;
  select private.decision_mark(d) into v from public.decisions d where d.id = teal;
  r := r || format(E'\n%s held: Ben, whose decision it goes against, sees nothing yet (%s clashes, mark %s)',
    case when n = 0 and v = 'Confirmed' then 'ok  ' else 'FAIL' end, n, v);
  perform set_config('request.jwt.claims', as_ada, true);
  select count(*) into n from public.clashes where decision_id = teal and held;
  select private.decision_mark(d) into v from public.decisions d where d.id = teal;
  r := r || format(E'\n%s held: Ada sees it on her own decision (%s clash, mark %s)',
    case when n = 1 and v = 'Clash' then 'ok  ' else 'FAIL' end, n, v);

  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_clash_read(teal);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s held: reading it again says the clash is already there, on the same words (%s)',
    case when (j #>> '{open,held}')::boolean and (j #>> '{open,same_words}')::boolean and (j #>> '{open,with}')::uuid = b_blue
         then 'ok  ' else 'FAIL' end, j -> 'open');
  j := public.connector_clash_judged(gen_random_uuid(), teal, v_words, 'clash', b_blue, 'The same clash, said again.');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes where decision_id = teal;
  r := r || format(E'\n%s held: finding the same pair again adds no second clash (%s, %s)',
    case when j ->> 'state' = 'known' and n = 1 then 'ok  ' else 'FAIL' end, j ->> 'state', n);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_clash_judged(gen_random_uuid(), teal, v_words, 'clash', d_open, 'It goes against an open question.');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s found: a clash with an open question is saved as a check that failed (%s)',
    case when j ->> 'outcome' = 'failed' and j -> 'clash' is null then 'ok  ' else 'FAIL' end, j ->> 'outcome');
  j := public.connector_clash_judged(gen_random_uuid(), teal, v_words, 'clash', d_red, 'It goes against a replaced decision.');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s found: so is a clash with a decision that was replaced (%s)',
    case when j ->> 'outcome' = 'failed' then 'ok  ' else 'FAIL' end, j ->> 'outcome');
  j := public.connector_clash_judged(gen_random_uuid(), teal, v_words, 'clash', d_austin, '   ');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s found: and a clash with no reason (%s)',
    case when j ->> 'outcome' = 'failed' then 'ok  ' else 'FAIL' end, j ->> 'outcome');

  -- Nobody raises a clash in Whyspace's name ----------------------------------------------
  perform set_config('request.jwt.claims', as_ben, true);
  begin
    insert into public.clashes (project_id, decision_id, clashes_with_id, note, by_whyspace)
    values (whiskr, d_guess, d_austin, 'Made to look like Whyspace found it.', true);
    r := r || E'\nFAIL member: raised a clash as Whyspace';
  exception when others then
    r := r || E'\nok   member: can''t raise a clash as Whyspace';
  end;
  begin
    insert into public.clashes (project_id, decision_id, clashes_with_id, note, held)
    values (whiskr, d_guess, d_austin, 'Made to hide.', true);
    r := r || E'\nFAIL member: raised a held clash';
  exception when others then
    r := r || E'\nok   member: can''t raise a clash that hides';
  end;
  begin
    insert into public.clashes (project_id, decision_id, clashes_with_id, note)
    values (whiskr, d_guess, d_austin, 'Raised by hand.') returning id into x2;
    delete from public.clashes where id = x2;
    r := r || E'\nok   member: can still raise a clash by hand, as themselves, and take it back';
  exception when others then
    r := r || format(E'\nFAIL member: couldn''t raise a clash by hand (%s)', sqlerrm);
  end;
  begin
    insert into public.clash_checks (project_id, decision_id, words, outcome) values (whiskr, d_guess, 'x', 'clear');
    r := r || E'\nFAIL member: wrote a check by hand';
  exception when others then
    r := r || E'\nok   member: can''t write a check by hand';
  end;
  begin
    insert into public.decision_meanings (decision_id, project_id, words, meaning)
    values (d_guess, whiskr, 'x', ('[1' || repeat(',0', 383) || ']')::extensions.vector);
    r := r || E'\nFAIL member: wrote a meaning by hand';
  exception when others then
    r := r || E'\nok   member: can''t write a meaning by hand';
  end;

  -- "Not a clash" -----------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_answer_clash(teal, 'not_a_clash');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes k
  where k.decision_id = teal and k.state = 'resolved' and k.held and k.dismissed_by = a_profile and k.dismissed_at is not null;
  r := r || format(E'\n%s not a clash: it closes as a wrong alarm, still unseen by anyone else (%s)',
    case when j ->> 'did' = 'dismissed' and n = 1 then 'ok  ' else 'FAIL' end, j ->> 'did');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.clashes where decision_id = teal;
  r := r || format(E'\n%s not a clash: Ben never sees it (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_clash_read(teal);
  perform set_config('whyspace.connector', '', true);  -- new request
  select count(*) into n from jsonb_array_elements(j -> 'candidates') c where (c ->> 'id')::uuid = b_blue;
  r := r || format(E'\n%s not a clash: the pair isn''t read again while both decisions say the same (%s read)',
    case when n = 0 and j -> 'open' = 'null'::jsonb and jsonb_array_length(j -> 'candidates') = v_standing - 1 then 'ok  ' else 'FAIL' end,
    jsonb_array_length(j -> 'candidates'));
  j := public.connector_clash_judged(gen_random_uuid(), teal, v_words, 'clash', b_blue, 'Found again anyway.');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s not a clash: and if it''s found again anyway, it stays answered (%s)',
    case when j ->> 'state' = 'answered' then 'ok  ' else 'FAIL' end, j ->> 'state');

  -- The decision's words change, so it's read again
  j := public.connector_log_decision(p_project_id => null, p_title => 'Use teal for the end card and the title card', p_decision_id => teal);
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_clash_read(teal);
  perform set_config('whyspace.connector', '', true);  -- new request
  v_words := j ->> 'words';
  select count(*) into n from jsonb_array_elements(j -> 'candidates') c where (c ->> 'id')::uuid = b_blue;
  r := r || format(E'\n%s new words: the pair is read again', case when n = 1 then 'ok  ' else 'FAIL' end);
  x := gen_random_uuid();
  j := public.connector_clash_judged(x, teal, v_words, 'clash', b_blue, 'Both cards would be teal, but all marketing uses the brand blue.');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes k
  where k.decision_id = teal and k.state = 'open' and k.held and k.dismissed_at is null and k.dismissed_by is null
    and k.resolved_at is null and k.check_id = x;
  select count(*) into m from public.clashes where decision_id = teal;
  r := r || format(E'\n%s new words: found again, the same clash opens anew, held (%s, %s row)',
    case when j ->> 'state' = 'new' and n = 1 and m = 1 then 'ok  ' else 'FAIL' end, j ->> 'state', m);

  -- "Use theirs" --------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_answer_clash(teal, 'use_theirs', null, '  Use the brand blue for the end card ', 'It follows the brand.');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s use theirs: the decision changes to follow the other one, and builds on it (%s, %s)',
    case when j ->> 'did' = 'changed' and j #>> '{decision,title}' = 'Use the brand blue for the end card'
              and j #>> '{decision,why}' = 'It follows the brand.' and j #>> '{decision,mark}' = 'Confirmed'
              and j #>> '{with,title}' = 'All Whiskr marketing uses the brand blue'
         then 'ok  ' else 'FAIL' end, j ->> 'did', j #>> '{decision,mark}');
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes k
  where k.decision_id = teal and k.state = 'resolved' and k.answer = 'took_theirs' and k.held and k.answered_by = a_profile;
  select count(*) into m from public.decision_links where decision_id = teal and follows_id = b_blue;
  select (withdrawn_at is null) into b from public.decisions where id = teal;
  r := r || format(E'\n%s use theirs: no clash is recorded, and the decision stays', case when n = 1 and m = 1 and b then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.clashes where decision_id = teal;
  r := r || format(E'\n%s use theirs: Ben never sees there was one (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- "Use mine" ----------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_decision(p_project_id => whiskr, p_title => 'Make the end card teal, not blue',
    p_why => 'Teal tested better with owners.', p_thread_id => marketing, p_chat_id => chat);
  perform set_config('whyspace.connector', '', true);  -- new request
  mine := (j #>> '{decision,id}')::uuid;
  j := public.connector_clash_read(mine);
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_clash_judged(gen_random_uuid(), mine, j ->> 'words', 'clash', b_blue, 'The end card would be teal, but all marketing uses the brand blue.');
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_answer_clash(mine, 'use_mine', '  Teal tested better   with owners. ');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes k
  where k.decision_id = mine and k.state = 'open' and not k.held and k.answer = 'kept_mine'
    and k.answer_note = 'Teal tested better with owners.' and k.answered_by = a_profile;
  r := r || format(E'\n%s use mine: the clash is recorded, with her reason (%s)',
    case when j ->> 'did' = 'kept' and n = 1 and j #>> '{decision,mark}' = 'Clash' then 'ok  ' else 'FAIL' end, j ->> 'did');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.clashes where decision_id = mine and state = 'open';
  select private.decision_mark(d) into v from public.decisions d where d.id = mine;
  r := r || format(E'\n%s use mine: now Ben sees it (%s clash, mark %s)', case when n = 1 and v = 'Clash' then 'ok  ' else 'FAIL' end, n, v);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_clash_read(mine);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s use mine: reading it again says it''s recorded and answered (%s)',
    case when not (j #>> '{open,held}')::boolean and j #>> '{open,answer}' = 'kept_mine' and (j #>> '{open,same_words}')::boolean
         then 'ok  ' else 'FAIL' end, j -> 'open');

  -- "Ask them why" --------------------------------------------------------------------------
  j := public.connector_log_decision(p_project_id => whiskr, p_title => 'Print the posters in teal',
    p_why => 'They hang next to the end card.', p_thread_id => marketing, p_chat_id => chat);
  perform set_config('whyspace.connector', '', true);  -- new request
  ask := (j #>> '{decision,id}')::uuid;
  j := public.connector_clash_read(ask);
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_clash_judged(gen_random_uuid(), ask, j ->> 'words', 'clash', b_blue, 'The posters would be teal, but all marketing uses the brand blue.');
  perform set_config('whyspace.connector', '', true);  -- new request
  x := (j #>> '{clash,id}')::uuid;
  j := public.connector_answer_clash(ask, 'ask_why');
  perform set_config('whyspace.connector', '', true);  -- new request
  chat2 := (j ->> 'chat_id')::uuid;
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes k
  where k.id = x and k.state = 'open' and not k.held and k.asked_at is not null and k.answer is null;
  r := r || format(E'\n%s ask why: the clash is recorded, so her teammate knows (%s)',
    case when j ->> 'did' = 'asked' and n = 1 and chat2 is not null then 'ok  ' else 'FAIL' end, j ->> 'did');
  select count(*) into n from public.chat_messages msg
  where msg.chat_id = chat2 and msg.clash_id = x and msg.by_duet and msg.author_id = a_profile
    and msg.body = 'Ada’s decision clashes with Ben’s, so I brought you both in.';
  select count(*) into m from public.chat_message_decisions cd
  join public.chat_messages msg on msg.id = cd.message_id
  where msg.clash_id = x and cd.decision_id in (ask, b_blue);
  r := r || format(E'\n%s ask why: her Duet brings them both into their DM, with the two decisions (%s message, %s cards)',
    case when n = 1 and m = 2 then 'ok  ' else 'FAIL' end, n, m);
  select count(*) into n from public.chat_members cm where cm.chat_id = chat2 and cm.profile_id in (a_profile, b_profile);
  select count(*) into m from public.clash_views cv where cv.clash_id = x and cv.profile_id = a_profile and cv.done_at is not null;
  r := r || format(E'\n%s ask why: the DM is theirs, and her card is done (%s people, %s done)',
    case when n = 2 and m = 1 then 'ok  ' else 'FAIL' end, n, m);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.chat_messages where clash_id = x;
  select count(*) into m from public.clashes where id = x;
  r := r || format(E'\n%s ask why: Ben can read it, and sees the clash (%s, %s)', case when n = 1 and m = 1 then 'ok  ' else 'FAIL' end, n, m);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_answer_clash(ask, 'ask_why');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.chat_messages where clash_id = x;
  r := r || format(E'\n%s ask why: asking twice opens the same DM and says nothing twice (%s)',
    case when (j ->> 'chat_id')::uuid = chat2 and n = 1 then 'ok  ' else 'FAIL' end, n);

  -- "Use theirs", with nothing left to keep -------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_decision(p_project_id => whiskr, p_title => 'Use green on the app icon',
    p_why => 'Green reads as fresh.', p_thread_id => brand, p_chat_id => chat);
  perform set_config('whyspace.connector', '', true);  -- new request
  dropped := (j #>> '{decision,id}')::uuid;
  j := public.connector_clash_read(dropped);
  perform set_config('whyspace.connector', '', true);  -- new request
  select count(*) filter (where c ->> 'near' = 'thread') into n from jsonb_array_elements(j -> 'candidates') c;
  r := r || format(E'\n%s read: a Brand decision reads Brand''s decisions first (%s of %s)', case when n = v_brand then 'ok  ' else 'FAIL' end, n, v_brand);
  j := public.connector_clash_judged(gen_random_uuid(), dropped, j ->> 'words', 'clash', b_blue, 'The icon would be green, but all marketing uses the brand blue.');
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_answer_clash(dropped, 'use_theirs');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.decisions where id = dropped and withdrawn_at is not null;
  select count(*) into m from public.clashes where decision_id = dropped and state = 'resolved' and answer = 'took_theirs' and held;
  r := r || format(E'\n%s use theirs, with no new words: the decision is withdrawn and no clash is recorded (%s)',
    case when j ->> 'did' = 'withdrawn' and n = 1 and m = 1 then 'ok  ' else 'FAIL' end, j ->> 'did');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  begin
    perform public.connector_answer_clash(dropped, 'use_mine');
    r := r || E'\nFAIL Claude: answered a clash that isn''t waiting';
  exception when others then
    r := r || format(E'\n%s Claude: with no clash waiting, an answer is turned away (%s)',
      case when sqlstate = '22023' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_answer_clash(mine, 'whatever');
    r := r || E'\nFAIL Claude: gave an answer that isn''t one of the four';
  exception when others then
    r := r || format(E'\n%s Claude: only the four answers are taken (%s)', case when sqlstate = '22023' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_answer_clash(d_guess, 'use_mine');
    r := r || E'\nFAIL Claude: answered for a decision it didn''t log';
  exception when others then
    r := r || E'\nok   Claude: can''t answer for a decision it didn''t log';
  end;
  perform set_config('whyspace.connector', '', true);  -- new request

  -- Against her own confirmed decision --------------------------------------------------------
  j := public.connector_log_decision(p_project_id => whiskr, p_title => 'Ship the posters in June',
    p_why => 'The printer is booked through May.', p_thread_id => marketing, p_chat_id => chat);
  perform set_config('whyspace.connector', '', true);  -- new request
  june := (j #>> '{decision,id}')::uuid;
  j := public.connector_clash_read(june);
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_clash_judged(gen_random_uuid(), june, j ->> 'words', 'clash', a_conf, 'June is a month after the posters were set to ship.');
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_answer_clash(june, 'ask_why');
    r := r || E'\nFAIL her own decision: asked herself why';
  exception when others then
    r := r || format(E'\n%s her own decision: there''s nobody to ask (%s)', case when sqlstate = '22023' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_answer_clash(june, 'use_mine', 'The printer is booked.');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.decisions where id = june and replaces_id = a_conf;
  select count(*) into m from public.clashes where decision_id = june and state = 'resolved' and answer = 'kept_mine';
  r := r || format(E'\n%s her own decision: keeping the new one replaces the old, and it''s no clash with anyone (%s)',
    case when j ->> 'did' = 'replaced' and (j ->> 'same_person')::boolean and n = 1 and m = 1 then 'ok  ' else 'FAIL' end, j ->> 'did');

  -- Decisions made in Whyspace: recorded at once ------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);
  insert into public.decisions (project_id, thread_id, title, why, state)
  values (whiskr, marketing, 'Make the launch banner teal', 'It matches the end card.', 'confirmed') returning id into w1;
  j := public.clash_read(w1);
  r := r || format(E'\n%s in Whyspace: a decision made here is read as its member, with no tool (%s)',
    case when j -> 'tool' = 'null'::jsonb and (j ->> 'asked_by')::uuid = a_profile then 'ok  ' else 'FAIL' end, j -> 'tool');
  j := public.clash_judged(gen_random_uuid(), w1, j ->> 'words', 'clash', b_blue, 'The banner would be teal, but all marketing uses the brand blue.', v_standing, v_standing, 1, 900);
  x := (j #>> '{clash,id}')::uuid;
  r := r || format(E'\n%s in Whyspace: its clash is recorded at once (%s, held %s)',
    case when j ->> 'state' = 'new' and not (j #>> '{clash,held}')::boolean then 'ok  ' else 'FAIL' end, j ->> 'state', j #>> '{clash,held}');

  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.clashes where id = x and state = 'open';
  r := r || format(E'\n%s in Whyspace: Ben sees it right away', case when n = 1 then 'ok  ' else 'FAIL' end);
  perform public.see_clash(x);
  select count(*) into n from public.clash_views where clash_id = x and profile_id = b_profile and done_at is null;
  perform public.see_clash(x, true);
  perform public.see_clash(x);
  select count(*) into m from public.clash_views where clash_id = x and profile_id = b_profile and done_at is not null;
  r := r || format(E'\n%s seen: Ben marks it seen, then done, and it stays done', case when n = 1 and m = 1 then 'ok  ' else 'FAIL' end);
  update public.clashes set note = 'Rewritten by hand.', by_whyspace = false, clashes_with_id = d_austin, check_id = null,
    dismissed_at = now(), dismissed_by = b_profile where id = x;
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes k
  where k.id = x and k.by_whyspace and k.clashes_with_id = b_blue and k.check_id is not null and k.dismissed_at is null
    and k.note = 'The banner would be teal, but all marketing uses the brand blue.';
  r := r || format(E'\n%s guard: what Whyspace found can''t be rewritten by hand', case when n = 1 then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ben, true);
  begin
    update public.clashes set held = true where id = x;
    r := r || E'\nFAIL guard: Ben hid a recorded clash';
  exception when others then
    r := r || E'\nok   guard: a recorded clash can''t be hidden again';
  end;
  begin
    update public.clashes set asked_at = now() where id = x;
    r := r || E'\nFAIL guard: Ben marked Ada''s clash as asked';
  exception when others then
    r := r || E'\nok   guard: only the person whose decision clashes asks why';
  end;

  perform set_config('request.jwt.claims', as_ada, true);
  select count(*) into n from public.clash_views where clash_id = x;
  r := r || format(E'\n%s seen: Ada can''t read what Ben has seen (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  perform set_config('request.jwt.claims', as_cy, true);
  n := 0;
  begin
    perform public.dismiss_clash(x);
    n := n + 1;
  exception when others then null;
  end;
  begin
    perform public.talk_about_clash(x);
    n := n + 1;
  exception when others then null;
  end;
  begin
    perform public.answer_clash(x, 'kept_mine', 'Not mine to answer.');
    n := n + 1;
  exception when others then null;
  end;
  r := r || format(E'\n%s a third member: can''t dismiss it, talk it over or answer it (%s got through)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  perform set_config('request.jwt.claims', as_ben, true);
  chat2 := public.talk_about_clash(x);
  perform set_config('role', 'none', true);
  select count(*) into n from public.chat_messages msg where msg.clash_id = x and msg.by_duet and msg.author_id = b_profile;
  select count(*) into m from public.clashes where id = x and asked_at is null and state = 'open';
  r := r || format(E'\n%s talk: Ben opens the DM from his side, and it isn''t Ada asking (%s message, asked stays empty %s)',
    case when chat2 is not null and n = 1 and m = 1 then 'ok  ' else 'FAIL' end, n, m);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);
  perform public.answer_clash(x, 'kept_mine', 'It matches the end card.');
  select count(*) into n from public.clashes where id = x and state = 'open' and answer = 'kept_mine';
  r := r || format(E'\n%s keep mine, in Whyspace: the clash stays open, with her reason', case when n = 1 then 'ok  ' else 'FAIL' end);
  perform set_config('request.jwt.claims', as_ben, true);
  perform public.dismiss_clash(x);
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes where id = x and state = 'resolved' and dismissed_by = b_profile and resolved_by = b_profile;
  r := r || format(E'\n%s not a clash, from the other side: Ben closes it for both', case when n = 1 then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);
  update public.clashes set state = 'open' where id = x;
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes where id = x and state = 'resolved';
  r := r || format(E'\n%s guard: a wrong alarm can''t be opened again by hand', case when n = 1 then 'ok  ' else 'FAIL' end);

  -- "Not a clash" on a clash raised by hand ------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);
  insert into public.decisions (project_id, thread_id, title, why, state)
  values (whiskr, marketing, 'Paint the booth teal', 'It stands out in the hall.', 'confirmed') returning id into hand;
  insert into public.clashes (project_id, decision_id, clashes_with_id, note)
  values (whiskr, hand, b_blue, 'Teal isn''t the brand blue.') returning id into x2;
  perform public.dismiss_clash(x2);
  -- The words it was dismissed on can't be rewritten by hand: if they could, it would be found again below.
  update public.clashes set dismissed_words = 'x', dismissed_against_words = 'x' where id = x2;
  j := public.clash_read(hand);
  select count(*) into n from jsonb_array_elements(j -> 'candidates') c where (c ->> 'id')::uuid = b_blue;
  j := public.clash_judged(gen_random_uuid(), hand, j ->> 'words', 'clash', b_blue, 'Found again anyway.');
  r := r || format(E'\n%s not a clash, raised by hand: the pair isn''t read again, and stays answered if it''s found anyway (%s read, %s)',
    case when n = 0 and j ->> 'state' = 'answered' then 'ok  ' else 'FAIL' end, n, j ->> 'state');
  update public.decisions set title = 'Paint the booth and the banner teal' where id = hand;
  j := public.clash_read(hand);
  select count(*) into n from jsonb_array_elements(j -> 'candidates') c where (c ->> 'id')::uuid = b_blue;
  j := public.clash_judged(gen_random_uuid(), hand, j ->> 'words', 'clash', b_blue, 'Both would be teal, but all marketing uses the brand blue.');
  perform set_config('role', 'none', true);
  select count(*) into m from public.clashes k
  where k.id = x2 and k.state = 'open' and k.by_whyspace and k.dismissed_at is null and k.dismissed_words is null
    and k.dismissed_against_words is null;
  r := r || format(E'\n%s not a clash, raised by hand: on new words the pair is read again, and found again it opens anew as Whyspace''s (%s read, %s)',
    case when n = 1 and j ->> 'state' = 'new' and m = 1 then 'ok  ' else 'FAIL' end, n, j ->> 'state');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);
  update public.decisions set withdrawn_at = now() where id = hand;

  -- A held clash waits for its person's answer; withdrawing ends it ------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_decision(p_project_id => whiskr, p_title => 'Make the stickers teal',
    p_why => 'They go on the posters.', p_thread_id => marketing, p_chat_id => chat);
  perform set_config('whyspace.connector', '', true);  -- new request
  held1 := (j #>> '{decision,id}')::uuid;
  j := public.connector_clash_read(held1);
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_clash_judged(gen_random_uuid(), held1, j ->> 'words', 'clash', b_blue, 'The stickers would be teal, but all marketing uses the brand blue.');
  perform set_config('whyspace.connector', '', true);  -- new request
  x := (j #>> '{clash,id}')::uuid;
  perform set_config('request.jwt.claims', as_ada, true);
  update public.decisions set state = 'confirmed' where id = held1;  -- what an older app's Confirm sends
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.clashes where id = x;
  r := r || format(E'\n%s held: a Confirm from an older app records nothing, so Ben sees nothing until Ada answers (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_ada, true);
  select count(*) into n from public.clashes where id = x and state = 'open' and held;
  r := r || format(E'\n%s held: and it''s still Ada''s to answer (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_ada, true);
  update public.decisions set withdrawn_at = now() where id = held1;
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes where id = x and state = 'resolved' and dismissed_at is null;
  r := r || format(E'\n%s withdrawing: a withdrawn decision clashes with nothing', case when n = 1 then 'ok  ' else 'FAIL' end);

  -- The decision changes, and a clear check ends its clash ----------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);
  insert into public.decisions (project_id, thread_id, title, why, state)
  values (whiskr, marketing, 'Make the flyers teal', null, 'confirmed') returning id into w2;
  j := public.clash_read(w2);
  j := public.clash_judged(gen_random_uuid(), w2, j ->> 'words', 'clash', b_blue, 'The flyers would be teal, but all marketing uses the brand blue.');
  x := (j #>> '{clash,id}')::uuid;
  update public.decisions set title = 'Make the flyers the brand blue' where id = w2;
  j := public.clash_read(w2);
  r := r || format(E'\n%s her words change: the clash it has is on its old words (%s)',
    case when not (j #>> '{open,same_words}')::boolean then 'ok  ' else 'FAIL' end, j #>> '{open,same_words}');
  j := public.clash_judged(gen_random_uuid(), w2, j ->> 'words', 'clear');
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes where id = x and state = 'resolved' and dismissed_at is null and answer is null;
  r := r || format(E'\n%s her words change: read again and clear, the clash is over, and it''s no wrong alarm (%s)',
    case when j ->> 'state' = 'clear' and n = 1 then 'ok  ' else 'FAIL' end, j ->> 'state');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);
  j := public.clash_judged(gen_random_uuid(), w2, 'words from before', 'clash', b_blue, 'Judged on words it no longer has.');
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes where decision_id = w2 and state = 'open';
  r := r || format(E'\n%s her words change mid-check: a finding about the old words is kept as a check and opens nothing (%s)',
    case when j ->> 'state' = 'stale' and n = 0 then 'ok  ' else 'FAIL' end, j ->> 'state');

  -- The other decision changes --------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);
  insert into public.decisions (project_id, thread_id, title, why, state)
  values (whiskr, marketing, 'Make the tote bags teal', null, 'confirmed') returning id into w3;
  j := public.clash_read(w3);
  j := public.clash_judged(gen_random_uuid(), w3, j ->> 'words', 'clash', b_blue, 'The bags would be teal, but all marketing uses the brand blue.');
  x := (j #>> '{clash,id}')::uuid;
  perform set_config('request.jwt.claims', as_ben, true);
  j := public.clash_read(b_blue);
  r := r || format(E'\n%s his words stay: nothing is read again (%s)',
    case when jsonb_array_length(j -> 'again') = 0 then 'ok  ' else 'FAIL' end, j -> 'again');
  update public.decisions set title = 'Whiskr marketing uses the brand blue, and teal for merchandise' where id = b_blue;
  j := public.clash_read(b_blue);
  select count(*) into n from jsonb_array_elements_text(j -> 'again') e where e::uuid = w3;
  select count(*) into m from jsonb_array_elements_text(j -> 'again') e where e::uuid in (mine, ask);
  r := r || format(E'\n%s his words change: the decisions that clash with his are read again (%s of them)',
    case when n = 1 and m = 2 and jsonb_array_length(j -> 'again') = 3 then 'ok  ' else 'FAIL' end, jsonb_array_length(j -> 'again'));
  j := public.clash_read(w3);
  b := (j #>> '{open,same_words}')::boolean;
  j := public.clash_judged(gen_random_uuid(), w3, j ->> 'words', 'clear');
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes where id = x and state = 'resolved' and resolved_by = b_profile and dismissed_at is null;
  r := r || format(E'\n%s his words change: read again and clear, Ada''s clash is over (%s)',
    case when not b and j ->> 'state' = 'clear' and n = 1 then 'ok  ' else 'FAIL' end, j ->> 'state');

  -- A newer confirmed decision replaces his
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ben, true);
  insert into public.decisions (project_id, thread_id, title, why, state, replaces_id)
  values (whiskr, brand, 'Whiskr marketing uses the brand blue everywhere', 'Merchandise too.', 'confirmed', b_blue)
  returning id into b_new;
  j := public.clash_read(b_new);
  select count(*) into n from jsonb_array_elements_text(j -> 'again') e where e::uuid in (mine, ask);
  select count(*) into m from jsonb_array_elements(j -> 'candidates') c where (c ->> 'id')::uuid = b_blue;
  r := r || format(E'\n%s replaced: the decisions that clashed with the old one are read again, and the old one isn''t read (%s, %s)',
    case when n = 2 and m = 0 then 'ok  ' else 'FAIL' end, n, m);
  j := public.clash_read(mine);
  b := (j #>> '{open,same_words}')::boolean;
  select count(*) into n from jsonb_array_elements(j -> 'candidates') c where (c ->> 'id')::uuid = b_blue;
  select count(*) into m from jsonb_array_elements(j -> 'candidates') c where (c ->> 'id')::uuid = b_new;
  r := r || format(E'\n%s replaced: Ada''s decision is read against the new one, not the old', case when not b and n = 0 and m = 1 then 'ok  ' else 'FAIL' end);
  j := public.clash_judged(gen_random_uuid(), mine, j ->> 'words', 'clash', b_new, 'The end card would be teal, but marketing uses the brand blue everywhere.');
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes where decision_id = mine and clashes_with_id = b_blue and state = 'resolved';
  select count(*) into m from public.clashes where decision_id = mine and clashes_with_id = b_new and state = 'open' and not held and answer is null;
  r := r || format(E'\n%s replaced: the old clash is over and the new one is recorded (%s)',
    case when j ->> 'state' = 'new' and n = 1 and m = 1 then 'ok  ' else 'FAIL' end, j ->> 'state');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ben, true);
  begin
    perform public.clash_judged(gen_random_uuid(), ask, (select private.decision_words(d.title, d.why) from public.decisions d where d.id = ask),
      'clash', b_blue, 'Against the replaced one.');
    select count(*) into n from public.clash_checks k where k.decision_id = ask and k.outcome = 'failed';
    r := r || format(E'\n%s replaced: a clash with the replaced decision isn''t taken (%s failed check)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  exception when others then
    r := r || format(E'\nFAIL replaced: saving a clash with the replaced decision raised (%s)', sqlerrm);
  end;
  update public.decisions set withdrawn_at = now() where id = b_new;
  perform set_config('role', 'none', true);
  select count(*) into n from public.clashes where clashes_with_id = b_new and state = 'open';
  r := r || format(E'\n%s withdrawing: nothing clashes with a withdrawn decision (%s open)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Past 1,000 confirmed decisions ------------------------------------------------------------------
  insert into public.decisions (project_id, thread_id, title, why, state, author_id)
  select whiskr, research, 'Bulk decision ' || to_char(i, 'FM0000'), 'Reason ' || i, 'confirmed', b_profile
  from generate_series(1, 1010) i;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);
  insert into public.decisions (project_id, thread_id, title, why, state)
  values (whiskr, marketing, 'Run the first ad in teal', 'It stands out.', 'confirmed') returning id into big;
  j := public.clash_read(big);
  v_standing := (j ->> 'standing')::int;
  r := r || format(E'\n%s past 1,000: with no meaning to pick by, it asks for one and sends nothing (%s standing)',
    case when v_standing > 1000 and (j ->> 'needs_meaning')::boolean and jsonb_array_length(j -> 'candidates') = 0 then 'ok  ' else 'FAIL' end, v_standing);
  r := r || format(E'\n%s past 500: it lists decisions whose meaning to save, the one being checked first (%s)',
    case when jsonb_array_length(j -> 'owed') = 25 and (j #>> '{owed,0,id}')::uuid = big
              and j #>> '{owed,0,text}' = E'Run the first ad in teal\nIt stands out.' then 'ok  ' else 'FAIL' end,
    jsonb_array_length(j -> 'owed'));
  j := public.clash_read(big, null, true);
  r := r || format(E'\n%s past 1,000: when no meaning can be made, it reads every one (%s)',
    case when jsonb_array_length(j -> 'candidates') = v_standing and not (j ->> 'needs_meaning')::boolean then 'ok  ' else 'FAIL' end,
    jsonb_array_length(j -> 'candidates'));

  -- Meanings: each bulk decision points a little further from the first one.
  perform set_config('role', 'none', true);
  insert into public.decision_meanings (decision_id, project_id, words, meaning)
  select d.id, d.project_id, private.decision_words(d.title, d.why),
    ('[' || cos(i * 0.001)::text || ',' || sin(i * 0.001)::text || zeros || ']')::extensions.vector
  from (
    select d.*, substring(d.title from '[0-9]+$')::int as i
    from public.decisions d where d.project_id = whiskr and d.title like 'Bulk decision %'
  ) d;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);
  j := public.clash_read(big, '[1,0' || zeros || ']');
  select count(*), max(substring(c ->> 'title' from '[0-9]+$')::int)
  into n, m from jsonb_array_elements(j -> 'candidates') c where c ->> 'title' like 'Bulk decision %';
  r := r || format(E'\n%s past 1,000: with a meaning, it reads the 200 closest of the rest (%s, the furthest is number %s)',
    case when n = 200 and m = 200 and (j ->> 'narrowed')::boolean then 'ok  ' else 'FAIL' end, n, m);
  select count(*) into n from jsonb_array_elements(j -> 'candidates') c where c ->> 'title' not like 'Bulk decision %';
  r := r || format(E'\n%s past 1,000: and still its thread, the linked ones and any with no meaning saved yet (%s more)',
    case when n = v_standing - 1010 and jsonb_array_length(j -> 'candidates') = v_standing - 810 then 'ok  ' else 'FAIL' end, n);
  select string_agg(distinct c ->> 'near', ',' order by c ->> 'near') into v from jsonb_array_elements(j -> 'candidates') c;
  select c ->> 'near' into v_words from jsonb_array_elements(j -> 'candidates') with ordinality as t (c, ord) order by ord limit 1;
  r := r || format(E'\n%s past 1,000: the thread still comes first (%s, first is %s)',
    case when v_words = 'thread' then 'ok  ' else 'FAIL' end, v, v_words);

  -- Saving meanings
  v_words := (select private.decision_words(d.title, d.why) from public.decisions d where d.id = big);
  n := public.clash_meanings(jsonb_build_array(
    jsonb_build_object('id', big, 'words', v_words, 'meaning', '[0,1' || zeros || ']'),
    jsonb_build_object('id', w1, 'words', 'not its words', 'meaning', '[0,1' || zeros || ']'),
    jsonb_build_object('id', recall_decision, 'words', 'x', 'meaning', '[0,1' || zeros || ']')));
  r := r || format(E'\n%s meanings: a member saves them for decisions in their projects, on the words they have now (%s of 3)',
    case when n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.clash_meanings((select jsonb_agg(jsonb_build_object('id', big, 'words', v_words, 'meaning', '[1,0' || zeros || ']')) from generate_series(1, 51)));
    r := r || E'\nFAIL meanings: took more than 50 at once';
  exception when others then
    r := r || E'\nok   meanings: 50 at a time at most';
  end;
  perform set_config('request.jwt.claims', as_olive, true);
  n := public.clash_meanings(jsonb_build_array(jsonb_build_object('id', big, 'words', v_words, 'meaning', '[1,0' || zeros || ']')));
  r := r || format(E'\n%s meanings: someone outside the project saves none (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_claude, true);
  n := public.connector_clash_meanings(jsonb_build_array(jsonb_build_object('id', big, 'words', v_words, 'meaning', '[1,0' || zeros || ']')));
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s meanings: the connector saves them as its member (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  -- What a check cost --------------------------------------------------------------------------------
  x := gen_random_uuid();
  x2 := public.connector_log_ai_usage(litterbox, 'clash', 'claude-haiku-5-5', 'house-1+clash-list-1', 1200, 0, 0, 40, 1, 0.0015, 'end', x);
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.ai_usage u
  where u.id = x2 and u.workspace_id = litterbox and u.profile_id = a_profile and u.job = 'clash' and u.run_id = x and u.input_tokens = 1200;
  r := r || format(E'\n%s usage: what a check Claude asked for cost is logged as its member, under the check''s id', case when n = 1 then 'ok  ' else 'FAIL' end);
  insert into public.workspaces (name, owner_id) values ('Somewhere else', o_profile) returning id into other_workspace;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  begin
    perform public.connector_log_ai_usage(litterbox, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1', 1, 0, 0, 1, 1, 0, 'end', x);
    r := r || E'\nFAIL usage: Claude logged a job that isn''t the clash check';
  exception when others then
    r := r || format(E'\n%s usage: an AI tool only logs the clash check (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_log_ai_usage(other_workspace, 'clash', 'claude-haiku-5-5', 'house-1+clash-list-1', 1, 0, 0, 1, 1, 0, 'end', x);
    r := r || E'\nFAIL usage: Claude logged usage in a workspace its member isn''t in';
  exception when others then
    r := r || E'\nok   usage: not in a workspace its member isn''t in';
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('request.jwt.claims', as_ada, true);
  begin
    perform public.connector_log_ai_usage(litterbox, 'clash', 'claude-haiku-5-5', 'house-1+clash-list-1', 1, 0, 0, 1, 1, 0, 'end', x);
    r := r || E'\nFAIL usage: a member logged through the connector''s function';
  exception when others then
    r := r || E'\nok   usage: and only a connected AI tool logs this way';
  end;

  -- The owner's switch ---------------------------------------------------------------------------------
  perform set_config('role', 'none', true);
  update public.workspaces set ai_on = false where id = litterbox;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);
  j := public.clash_read(w1);
  r := r || format(E'\n%s switch: with AI off for the workspace, the read says so (%s)', case when not (j ->> 'ai_on')::boolean then 'ok  ' else 'FAIL' end, j ->> 'ai_on');
  perform set_config('role', 'none', true);
  update public.workspaces set ai_on = true where id = litterbox;

  -- Too many checks -------------------------------------------------------------------------------------
  insert into public.clash_checks (project_id, decision_id, words, asked_by, outcome)
  select whiskr, w1, 'x', a_profile, 'clear' from generate_series(1, 300);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);
  begin
    perform public.clash_read(w1);
    r := r || E'\nFAIL someone who ran 300 checks in an hour ran another';
  exception when others then
    r := r || format(E'\n%s someone who ran 300 checks in an hour is asked to slow down (%s)',
      case when sqlstate = '54000' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform set_config('role', 'none', true);

  -- Disconnecting works at once ---------------------------------------------------------------------------
  update auth.oauth_consents set revoked_at = now() where user_id = a_uid and client_id = claude;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  begin
    perform public.connector_answer_clash(mine, 'not_a_clash');
    r := r || E'\nFAIL a disconnected tool: still answered a clash';
  exception when others then
    r := r || format(E'\n%s a disconnected tool: is turned away at once (%s)',
      case when sqlstate = '28000' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform set_config('whyspace.connector', '', true);
  perform set_config('role', 'none', true);

  raise exception E'Clash checks (all rolled back):%', r;
end;
$$;
