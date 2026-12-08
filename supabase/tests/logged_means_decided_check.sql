-- Checks for "logged means decided" (the migration logged_means_decided). Paste into the Supabase SQL
-- editor and run it on a database with the seed, like the other checks. It makes up people and an AI
-- tool inside one transaction, tries what should and shouldn't work, then throws an error on purpose so
-- everything rolls back. Every line in the error message should start with "ok".
--
-- The people: Ada and Ben are members of the workspace. Lim has limited access to Whiskr only. Olive is
-- only in Recall. Ada connected Claude. Each API request is its own transaction, so between requests
-- these checks switch the connector's pass off again by hand (the "new request" lines). Within one
-- transaction the clock stands still, so every version here is "within ten minutes" of the last one
-- unless a check moves it back.

do $$
declare
  r text := '';
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  marketing uuid;
  austin uuid;
  a_uid uuid := gen_random_uuid();
  b_uid uuid := gen_random_uuid();
  l_uid uuid := gen_random_uuid();
  o_uid uuid := gen_random_uuid();
  claude uuid := gen_random_uuid();
  ada uuid;
  ben uuid;
  lim uuid;
  olive uuid;
  as_ada text;
  as_ben text;
  as_lim text;
  as_olive text;
  as_claude text;
  d1 uuid;   -- Ada's decision, logged by an app that still sends a guess
  q1 uuid;   -- Ada's open question
  t1 uuid;   -- a decision Claude logs for Ada
  t2 uuid;
  chat uuid;
  d public.decisions;
  vv public.decision_versions;
  j jsonb;
  n int;
  m int;
  v text;
  b boolean;
begin
  select id into marketing from public.threads where project_id = whiskr and name = 'Marketing';
  select id into austin from public.decisions where project_id = whiskr and title = 'Launch in Austin first';

  -- Before anyone does anything: the guesses are gone, and every decision has its V1.
  select count(*) into n from public.decisions where state = 'inferred';
  select count(*) into m from public.decisions y
  where not exists (select 1 from public.decision_versions v where v.decision_id = y.id and v.number = 1);
  r := r || format(E'\n%s every guess became decided, and every decision has a V1 (%s guesses, %s without)',
    case when n = 0 and m = 0 then 'ok  ' else 'FAIL' end, n, m);
  select count(*) into n from public.decisions y
  where y.version <> (select max(v.number) from public.decision_versions v where v.decision_id = y.id);
  r := r || format(E'\n%s every decision''s version is its newest version''s number (%s off)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  -- Nothing still asks anyone to confirm, by its name or by a notice.
  select count(*) into n from public.saved_views v
  where v.page = 'decisions' and v.name = 'To confirm' and v.filters ->> 'state' = 'empty'
    and not exists (select 1 from public.saved_views o where o.profile_id = v.profile_id
                    and o.project_id is not distinct from v.project_id and o.page = v.page and o.name = 'Open questions');
  select count(*) into m from public.notices x
  join public.decisions y on y.id = x.decision_id and y.author_id = x.recipient_id
  join public.decision_versions v on v.decision_id = y.id and v.number = 1 and v.was_guess
  where x.need = 'decide' and x.done_at is null;
  r := r || format(E'\n%s no saved view is called To confirm, and no notice asks someone to confirm their own guess (%s, %s)',
    case when n = 0 and m = 0 then 'ok  ' else 'FAIL' end, n, m);

  -- Made-up accounts, a tool and its connection, only inside this transaction.
  insert into auth.users (id, email, aud, role) values
    (a_uid, 'decided.ada@test.example', 'authenticated', 'authenticated'),
    (b_uid, 'decided.ben@test.example', 'authenticated', 'authenticated'),
    (l_uid, 'decided.lim@test.example', 'authenticated', 'authenticated'),
    (o_uid, 'decided.olive@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (a_uid, 'Ada Decides', 'decided.ada@test.example') returning id into ada;
  insert into public.profiles (user_id, name, email) values (b_uid, 'Ben Edits', 'decided.ben@test.example') returning id into ben;
  insert into public.profiles (user_id, name, email) values (l_uid, 'Lim Limited', 'decided.lim@test.example') returning id into lim;
  insert into public.profiles (user_id, name, email) values (o_uid, 'Olive Outside', 'decided.olive@test.example') returning id into olive;
  perform private.add_to_workspace(ws, ada, false);
  perform private.add_to_workspace(ws, ben, false);
  insert into public.project_members (project_id, profile_id) values (whiskr, lim);
  insert into public.project_members (project_id, profile_id) values (recall, olive);
  delete from public.project_members where project_id = whiskr and profile_id = olive;
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method) values
    (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values (gen_random_uuid(), a_uid, claude, 'email');

  as_ada := json_build_object('sub', a_uid, 'role', 'authenticated')::text;
  as_ben := json_build_object('sub', b_uid, 'role', 'authenticated')::text;
  as_lim := json_build_object('sub', l_uid, 'role', 'authenticated')::text;
  as_olive := json_build_object('sub', o_uid, 'role', 'authenticated')::text;
  as_claude := json_build_object('sub', a_uid, 'role', 'authenticated', 'client_id', claude)::text;

  -- Logged means decided ---------------------------------------------------------------------------
  -- These checks save Bobbin's work, so the request carries the proof the duet Edge Function sends
  -- (only_bobbin_saves_bobbins_work). only_bobbin_saves_check.sql tries the steps without one.
  insert into private.duet_proofs (id, user_id)
    select '0b0bb1e5-0000-4000-8000-000000000001', u.id from auth.users u;
  perform set_config('request.headers', '{"x-whyspace-proof":"0b0bb1e5-0000-4000-8000-000000000001"}', true);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);
  insert into public.decisions (project_id, thread_id, title, why, state)
  values (whiskr, marketing, 'Decided test: make the stickers round', null, 'inferred') returning id into d1;
  insert into public.decisions (project_id, title, why, state)
  values (whiskr, 'Decided test: which sticker size?', null, 'open') returning id into q1;
  select * into d from public.decisions where id = d1;
  select * into vv from public.decision_versions where decision_id = d1 and number = 1;
  r := r || format(E'\n%s an app that still sends a guess saves a decision, decided by Ada, without a why (%s)',
    case when d.state = 'confirmed' and d.confirmed_by = ada and d.author_id = ada and d.why is null and d.version = 1 then 'ok  ' else 'FAIL' end, d.state);
  r := r || format(E'\n%s its V1 is logged by Ada in Whyspace (%s, %s)',
    case when vv.kind = 'logged' and vv.saved_by = ada and vv.tool is null and vv.state = 'confirmed' and not vv.was_guess
              and vv.title = 'Decided test: make the stickers round' then 'ok  ' else 'FAIL' end, vv.kind, vv.tool);
  select * into d from public.decisions where id = q1;
  r := r || format(E'\n%s an open question stays open (%s, V%s)', case when d.state = 'open' and d.confirmed_by is null and d.version = 1 then 'ok  ' else 'FAIL' end, d.state, d.version);

  update public.decisions set state = 'inferred' where id = d1;
  select * into d from public.decisions where id = d1;
  select count(*) into n from public.decision_versions where decision_id = d1;
  r := r || format(E'\n%s turning it back into a guess, as an older app''s Undo does, leaves it decided and makes no version (%s, %s)',
    case when d.state = 'confirmed' and d.version = 1 and n = 1 then 'ok  ' else 'FAIL' end, d.state, n);

  -- Anyone edits, History keeps every version ------------------------------------------------------
  perform set_config('request.jwt.claims', as_ben, true);
  n := public.edit_decision(d1, '  Decided test: make the stickers   round and matte ', '  Matte looks better on laptops. ', 1);
  select * into d from public.decisions where id = d1;
  select * into vv from public.decision_versions where decision_id = d1 and number = 2;
  r := r || format(E'\n%s Ben edits Ada''s decision: V2, still hers (V%s, by %s)',
    case when n = 2 and d.version = 2 and d.title = 'Decided test: make the stickers round and matte'
              and d.why = 'Matte looks better on laptops.' and d.author_id = ada and d.confirmed_by = ada then 'ok  ' else 'FAIL' end,
    n, (select name from public.profiles where id = vv.saved_by));
  r := r || format(E'\n%s V2 says Ben edited it in Whyspace (%s)',
    case when vv.kind = 'edited' and vv.saved_by = ben and vv.tool is null and vv.why = 'Matte looks better on laptops.' then 'ok  ' else 'FAIL' end, vv.kind);

  n := public.edit_decision(d1, 'Decided test: make the stickers round and matte', 'Matte looks better on laptops and phones.', 2);
  select count(*) into m from public.decision_versions where decision_id = d1;
  select * into vv from public.decision_versions where decision_id = d1 and number = 2;
  r := r || format(E'\n%s Ben fixes his why a moment later: it folds into his V2 (V%s, %s versions)',
    case when n = 2 and m = 2 and vv.why = 'Matte looks better on laptops and phones.' then 'ok  ' else 'FAIL' end, n, m);

  n := public.edit_decision(d1, 'Decided test: make the stickers round and matte', 'Matte looks better on laptops and phones.', 2);
  select count(*) into m from public.decision_versions where decision_id = d1;
  r := r || format(E'\n%s saving the same words changes nothing (V%s, %s versions)', case when n = 2 and m = 2 then 'ok  ' else 'FAIL' end, n, m);

  perform set_config('request.jwt.claims', as_ada, true);
  begin
    perform public.edit_decision(d1, 'Decided test: Ada works from V1', null, 1);
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  select * into d from public.decisions where id = d1;
  r := r || format(E'\n%s Ada, still looking at V1, can''t save over Ben''s V2 (%s)',
    case when v = 'PT409' and d.title = 'Decided test: make the stickers round and matte' then 'ok  ' else 'FAIL' end, v);

  n := public.edit_decision(d1, 'Decided test: make the stickers square and matte', 'Matte looks better on laptops and phones.', 2);
  select * into vv from public.decision_versions where decision_id = d1 and number = 3;
  r := r || format(E'\n%s Ada edits from V2: V3, hers (V%s)', case when n = 3 and vv.saved_by = ada and vv.kind = 'edited' then 'ok  ' else 'FAIL' end, n);

  perform set_config('role', 'none', true);
  update public.decision_versions set saved_at = saved_at - interval '11 minutes' where decision_id = d1 and number = 3;
  perform set_config('role', 'authenticated', true);
  n := public.edit_decision(d1, 'Decided test: make the stickers square', 'Matte looks better on laptops and phones.', 3);
  r := r || format(E'\n%s Ada again, eleven minutes later: a version of its own (V%s)', case when n = 4 then 'ok  ' else 'FAIL' end, n);

  n := public.restore_decision_version(d1, 1, 4);
  select * into d from public.decisions where id = d1;
  select * into vv from public.decision_versions where decision_id = d1 and number = 5;
  r := r || format(E'\n%s Ada brings V1 back: it''s V5, with V1''s words (V%s, %s)',
    case when n = 5 and d.title = 'Decided test: make the stickers round' and d.why is null
              and vv.kind = 'restored' and vv.restored_from = 1 and vv.saved_by = ada then 'ok  ' else 'FAIL' end, n, vv.kind);
  n := public.edit_decision(d1, 'Decided test: make the stickers round', 'Round fits the logo.', 5);
  r := r || format(E'\n%s an edit right after bringing a version back is a version of its own (V%s)', case when n = 6 then 'ok  ' else 'FAIL' end, n);

  begin
    perform public.restore_decision_version(d1, 2, 5);
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s bringing a version back from an old one is turned away too (%s)', case when v = 'PT409' then 'ok  ' else 'FAIL' end, v);
  begin
    perform public.edit_decision(d1, '   ', null, 6);
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s a decision needs a title (%s)', case when v = '22023' then 'ok  ' else 'FAIL' end, v);

  -- Deciding an open question ------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_ben, true);
  update public.decisions set title = 'Decided test: 3 inch stickers', state = 'confirmed' where id = q1;
  select * into d from public.decisions where id = q1;
  select * into vv from public.decision_versions where decision_id = q1 and number = 2;
  r := r || format(E'\n%s Ben decides Ada''s open question: V2 says he decided it (%s, %s)',
    case when d.state = 'confirmed' and d.confirmed_by = ben and d.author_id = ada and d.version = 2
              and vv.kind = 'decided' and vv.saved_by = ben and vv.state = 'confirmed' then 'ok  ' else 'FAIL' end, vv.kind, d.state);
  begin
    perform public.restore_decision_version(q1, 1, 2);
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s its V1, still a question, can''t come back (%s)', case when v = '22023' then 'ok  ' else 'FAIL' end, v);
  begin
    update public.decisions set state = 'open' where id = q1;
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s a decision can''t go back to being an open question (%s)', case when v = '42501' then 'ok  ' else 'FAIL' end, v);

  -- Archive and restore ------------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_lim, true);
  update public.decisions set withdrawn_at = now() - interval '3 days' where id = d1;
  get diagnostics n = row_count;
  select * into d from public.decisions where id = d1;
  select count(*) into m from public.decision_versions where decision_id = d1;
  r := r || format(E'\n%s Lim, with limited access to Whiskr, archives Ada''s decision: the time is now, and it says Lim (%s)',
    case when n = 1 and d.withdrawn_at = now() and d.withdrawn_by = lim and d.version = 6 and m = 6 then 'ok  ' else 'FAIL' end,
    (select name from public.profiles where id = d.withdrawn_by));
  perform set_config('request.jwt.claims', as_ben, true);
  update public.decisions set withdrawn_at = now() where id = d1;
  select * into d from public.decisions where id = d1;
  r := r || format(E'\n%s archiving it again keeps who archived it first', case when d.withdrawn_by = lim then 'ok  ' else 'FAIL' end);
  begin
    perform public.edit_decision(d1, 'Decided test: edit while archived', null, 6);
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s an archived decision isn''t edited until it''s restored (%s)', case when v = '22023' then 'ok  ' else 'FAIL' end, v);
  update public.decisions set withdrawn_at = null where id = d1;
  select * into d from public.decisions where id = d1;
  r := r || format(E'\n%s Ben restores it, and nobody is named as archiving it now', case when d.withdrawn_at is null and d.withdrawn_by is null then 'ok  ' else 'FAIL' end);

  -- What stays as it was -------------------------------------------------------------------------------
  b := true;
  begin
    update public.decisions set author_id = ben where id = d1;
    b := false;
  exception when insufficient_privilege then null;
  end;
  begin
    update public.decisions set logged_by_tool = 'Claude' where id = d1;
    b := false;
  exception when insufficient_privilege then null;
  end;
  begin
    update public.decisions set decided_at = now() - interval '1 year' where id = d1;
    b := false;
  exception when insufficient_privilege then null;
  end;
  begin
    update public.decisions set project_id = recall where id = d1;
    b := false;
  exception when insufficient_privilege then null;
  end;
  r := r || format(E'\n%s nobody changes who logged it, its tool, when it was decided or its project', case when b then 'ok  ' else 'FAIL' end);
  begin
    update public.decisions set version = 1 where id = d1;
  exception when others then null;
  end;
  select * into d from public.decisions where id = d1;
  r := r || format(E'\n%s nobody sets its version by hand (V%s)', case when d.version = 6 then 'ok  ' else 'FAIL' end, d.version);

  -- Who sees versions, and who writes them -------------------------------------------------------------
  b := true;
  begin
    insert into public.decision_versions (decision_id, project_id, number, title, state, kind) values (d1, whiskr, 99, 'Forged', 'confirmed', 'edited');
    b := false;
  exception when others then null;
  end;
  update public.decision_versions set title = 'Rewritten history' where decision_id = d1;
  get diagnostics n = row_count;
  delete from public.decision_versions where decision_id = d1;
  get diagnostics m = row_count;
  r := r || format(E'\n%s nobody writes, rewrites or removes a version by hand (%s, %s)', case when b and n = 0 and m = 0 then 'ok  ' else 'FAIL' end, n, m);

  perform set_config('request.jwt.claims', as_lim, true);
  select count(*) into n from public.decision_versions where decision_id = d1;
  r := r || format(E'\n%s Lim sees its History (%s versions)', case when n = 6 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_olive, true);
  select count(*) into n from public.decision_versions v join public.decisions x on x.id = v.decision_id where x.project_id = whiskr;
  select count(*) into m from public.decision_versions where project_id = whiskr;
  r := r || format(E'\n%s Olive, outside Whiskr, sees none of its versions (%s, %s)', case when n = 0 and m = 0 then 'ok  ' else 'FAIL' end, n, m);
  begin
    perform public.edit_decision(d1, 'Decided test: Olive edits', null, 6);
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  update public.decisions set withdrawn_at = now() where id = d1;
  get diagnostics n = row_count;
  r := r || format(E'\n%s nor edits or archives a Whiskr decision (%s, %s)', case when v = 'P0002' and n = 0 then 'ok  ' else 'FAIL' end, v, n);

  -- An AI tool -------------------------------------------------------------------------------------
  -- Outside the connector's functions an AI tool's token reads nothing, so the checks read as Ada.
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_decision(whiskr, 'Decided test: hand stickers out at the adoption fair', null, marketing,
    'Let''s hand the stickers out at the fair.', null, 'Stickers');
  perform set_config('whyspace.connector', '', true);  -- new request
  t1 := (j #>> '{decision,id}')::uuid;
  chat := (j ->> 'chat_id')::uuid;
  perform set_config('request.jwt.claims', as_ada, true);
  select * into d from public.decisions where id = t1;
  select * into vv from public.decision_versions where decision_id = t1 and number = 1;
  r := r || format(E'\n%s Claude logs a decision for Ada: decided from the start, and the tool reads it as settled (%s, %s)',
    case when d.state = 'confirmed' and d.confirmed_by = ada and d.author_id = ada and d.logged_by_tool = 'Claude'
              and j ->> 'saved' = 'new' and j #>> '{decision,mark}' = 'Confirmed' then 'ok  ' else 'FAIL' end, d.state, j #>> '{decision,mark}');
  r := r || format(E'\n%s its V1 says Ada logged it through Claude (%s)',
    case when vv.kind = 'logged' and vv.saved_by = ada and vv.tool = 'Claude' then 'ok  ' else 'FAIL' end, vv.tool);

  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_decision(null, 'Decided test: hand stickers out at the adoption fair', 'Owners take them home.',
    null, null, chat, null, t1);
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('request.jwt.claims', as_ada, true);
  select * into d from public.decisions where id = t1;
  select count(*) into n from public.decision_versions where decision_id = t1;
  r := r || format(E'\n%s Claude adds the why a moment later: it folds into V1 (%s, V%s, %s versions)',
    case when j ->> 'saved' = 'updated' and d.why = 'Owners take them home.' and d.version = 1 and n = 1 then 'ok  ' else 'FAIL' end,
    j ->> 'saved', d.version, n);

  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_decision(whiskr, 'decided test: Hand stickers out at the adoption fair', null, null, null, chat);
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('request.jwt.claims', as_ada, true);
  select count(*) into n from public.decisions where tool_chat_id = chat;
  r := r || format(E'\n%s the same decision logged again in the chat is still one decision (%s, %s)',
    case when (j #>> '{decision,id}')::uuid = t1 and n = 1 then 'ok  ' else 'FAIL' end, j ->> 'saved', n);

  -- Ada went through the chat's card in Whyspace a minute ago. A new decision doesn't bring back what
  -- she saw there.
  perform set_config('role', 'none', true);
  update public.decisions set created_at = now() - interval '5 minutes' where id = t1;
  perform set_config('role', 'authenticated', true);
  update public.tool_chats set reviewed_at = now() - interval '1 minute' where id = chat;
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_decision(whiskr, 'Decided test: print 500 stickers', 'Enough for two fairs.', null, null, chat);
  perform set_config('whyspace.connector', '', true);  -- new request
  t2 := (j #>> '{decision,id}')::uuid;
  perform set_config('request.jwt.claims', as_ada, true);
  select count(*) into n from public.tool_chats where id = chat and reviewed_at = now() - interval '1 minute';
  select count(*) into m from public.decisions x join public.tool_chats c on c.id = x.tool_chat_id
  where c.id = chat and x.created_at > c.reviewed_at;
  r := r || format(E'\n%s a new decision keeps when Ada last went through the card, so only it is new (%s new)',
    case when n = 1 and m = 1 then 'ok  ' else 'FAIL' end, m);

  -- Ada changes Claude's decision in Whyspace. From then on it changes there.
  n := public.edit_decision(t1, 'Decided test: hand stickers out at both adoption fairs', 'Owners take them home.', 1);
  select * into vv from public.decision_versions where decision_id = t1 and number = 2;
  r := r || format(E'\n%s Ada edits it in Whyspace: V2, with no tool (V%s, %s)',
    case when n = 2 and vv.saved_by = ada and vv.tool is null then 'ok  ' else 'FAIL' end, n, coalesce(vv.tool, 'none'));
  perform set_config('request.jwt.claims', as_claude, true);
  begin
    perform public.connector_log_decision(null, 'Decided test: Claude rewrites it', null, null, null, chat, null, t1);
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('request.jwt.claims', as_ada, true);
  select * into d from public.decisions where id = t1;
  r := r || format(E'\n%s Claude can''t change it any more (%s)',
    case when v = '42501' and d.title = 'Decided test: hand stickers out at both adoption fairs' then 'ok  ' else 'FAIL' end, v);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_decision(whiskr, 'Decided test: hand stickers out at both adoption fairs', 'Claude''s other why.', null, null, chat);
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('request.jwt.claims', as_ada, true);
  select * into d from public.decisions where id = t1;
  r := r || format(E'\n%s logging Ada''s words again in the chat leaves her version as it is (%s)',
    case when d.why = 'Owners take them home.' and d.version = 2 and (j #>> '{decision,id}')::uuid <> t1 then 'ok  ' else 'FAIL' end, j ->> 'saved');

  -- Claude still changes the newest one it logged, while only it has changed it.
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_decision(null, 'Decided test: print 600 stickers', 'Enough for two fairs and the shelter.', null, null, chat, null, t2);
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('request.jwt.claims', as_ada, true);
  select * into d from public.decisions where id = t2;
  r := r || format(E'\n%s Claude rewords a decision only it has changed (%s)',
    case when j ->> 'saved' = 'updated' and d.title = 'Decided test: print 600 stickers' then 'ok  ' else 'FAIL' end, j ->> 'saved');

  -- A clash Whyspace finds for a decision Claude logged is held for Ada, though it's decided.
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_clash_judged(gen_random_uuid(), t2, private.decision_words(d.title, d.why), 'clash', austin,
    'Printing for two fairs goes against launching in one city.');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s a clash Whyspace finds for it is held for Ada to answer (%s, held %s)',
    case when j ->> 'state' = 'new' and (j #>> '{clash,held}')::boolean then 'ok  ' else 'FAIL' end, j ->> 'state', j #>> '{clash,held}');
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.clashes where decision_id = t2;
  r := r || format(E'\n%s Ben doesn''t see it (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  perform set_config('role', 'none', true);
  raise exception E'Logged means decided: rolled back on purpose. Results:%', r;
end;
$$;
