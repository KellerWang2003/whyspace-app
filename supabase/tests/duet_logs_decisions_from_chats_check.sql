-- Checks for your Bobbin logging decisions from chats, and AI tools logging open questions (the migration
-- duet_logs_decisions_from_chats). Paste into the Supabase SQL editor and run it on a database with the
-- seed, like the other checks. It makes up people and an AI tool inside one transaction, tries what each
-- should and shouldn't be able to do, then throws an error on purpose so everything rolls back. Every line
-- in the error message should start with "ok".
--
-- The duet function's log job asks Claude. Here its part is played by hand: these checks call what it
-- calls (duet_log_read and duet_log_saved), as the person who sent the message, which is whose sign-in
-- the job runs with.
--
-- The people: Ana and Ben are members of Litterbox Labs. Lim has limited access to Recall only. Ana
-- connected Claude. The Stickers group (Ana, Ben and Lim) talks about Whiskr's Marketing thread, and Ana
-- and Ben have a DM. Each API request is its own transaction, so between Claude's requests these checks
-- switch the connector's pass off again by hand (the "new request" lines).

do $$
declare
  r text := '';
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  marketing uuid;
  a_uid uuid := gen_random_uuid();
  b_uid uuid := gen_random_uuid();
  l_uid uuid := gen_random_uuid();
  claude uuid := gen_random_uuid();
  ana uuid;
  ben uuid;
  lim uuid;
  as_ana text;
  as_ben text;
  as_lim text;
  as_claude text;
  grp uuid;         -- Stickers: Ana, Ben and Lim, about Whiskr › Marketing
  dm uuid;          -- Ana and Ben
  msg uuid;
  d1 uuid;          -- logged right away from Ana's @Bobbin message
  ask1 uuid;        -- what Ana's Bobbin asks about a message in the DM
  ask2 uuid;        -- Lim's, with no project he's in
  q1 uuid;          -- an open question Claude logs for Ana
  chat uuid;        -- Claude's chat
  j jsonb;
  n int;
  m int;
  v text;
  d public.decisions;
  vv public.decision_versions;
  a public.duet_log_asks;
  cm public.chat_messages;
begin
  select id into marketing from public.threads where project_id = whiskr and name = 'Marketing';

  -- Made-up accounts and a tool, only inside this transaction.
  insert into auth.users (id, email, aud, role) values
    (a_uid, 'log.ana@test.example', 'authenticated', 'authenticated'),
    (b_uid, 'log.ben@test.example', 'authenticated', 'authenticated'),
    (l_uid, 'log.lim@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (a_uid, 'Ana Logs', 'log.ana@test.example') returning id into ana;
  insert into public.profiles (user_id, name, email) values (b_uid, 'Ben Reads', 'log.ben@test.example') returning id into ben;
  insert into public.profiles (user_id, name, email) values (l_uid, 'Lim Limited', 'log.lim@test.example') returning id into lim;
  perform private.add_to_workspace(ws, ana, false);
  perform private.add_to_workspace(ws, ben, false);
  perform private.add_to_workspace(ws, lim, true);
  insert into public.project_members (project_id, profile_id) values (recall, lim) on conflict do nothing;
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method) values
    (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values (gen_random_uuid(), a_uid, claude, 'email');
  as_ana := json_build_object('sub', a_uid, 'role', 'authenticated')::text;
  as_ben := json_build_object('sub', b_uid, 'role', 'authenticated')::text;
  as_lim := json_build_object('sub', l_uid, 'role', 'authenticated')::text;
  as_claude := json_build_object('sub', a_uid, 'role', 'authenticated', 'client_id', claude)::text;

  insert into public.chats (kind, name, workspace_id, created_by) values ('group', 'Stickers', ws, ana) returning id into grp;
  insert into public.chat_members (chat_id, profile_id) values (grp, ana), (grp, ben), (grp, lim);
  insert into public.chat_threads (chat_id, thread_id) values (grp, marketing);
  insert into public.chats (kind, workspace_id, created_by) values ('dm', ws, ana) returning id into dm;
  insert into public.chat_members (chat_id, profile_id) values (dm, ana), (dm, ben);
  update public.workspaces set ai_on = true where id = ws;

  -- What the API serves -------------------------------------------------------------------------------
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where s.nspname = 'public'
    and p.proname in ('duet_log_read', 'duet_log_saved', 'log_decision_ask', 'connector_log_decision', 'connector_log_question')
    and not p.prosecdef
    and not has_function_privilege('anon', p.oid, 'execute') and has_function_privilege('authenticated', p.oid, 'execute');
  r := r || format(E'\n%s the API: all five pass the call on with the caller''s rights, and only to people signed in (%s of 5)',
    case when n = 5 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where s.nspname = 'public' and p.proname = 'connector_log_decision';
  r := r || format(E'\n%s connector_log_decision is still the one function the live connector calls (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  -- These checks save Bobbin's work, so the request carries the proof the duet Edge Function sends
  -- (only_bobbin_saves_bobbins_work). only_bobbin_saves_check.sql tries the steps without one.
  insert into private.duet_proofs (id, user_id)
    select '0b0bb1e5-0000-4000-8000-000000000001', u.id from auth.users u;
  perform set_config('request.headers', '{"x-whyspace-proof":"0b0bb1e5-0000-4000-8000-000000000001"}', true);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  n := 0;
  foreach v in array array['duet_log_read', 'duet_log_saved', 'log_decision_ask'] loop
    begin
      perform set_config('request.path', '/rpc/' || v, true);
      perform public.check_request();
      n := n + 1;
    exception when others then
      null;
    end;
  end loop;
  begin
    perform set_config('request.path', '/rpc/connector_log_question', true);
    perform public.check_request();
    v := 'through';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s Claude: the request check keeps an AI tool away from the Bobbin''s three, and lets it log a question (%s let through, %s)',
    case when n = 0 and v = 'through' then 'ok  ' else 'FAIL' end, n, v);
  perform set_config('request.path', '', true);

  -- What the log job reads ----------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_ana, true);
  insert into public.chat_messages (chat_id, body) values (grp, 'Then 500 stickers. @Bobbin log this.') returning id into msg;
  j := public.duet_log_read(msg);
  r := r || format(E'\n%s Ana asks with @Bobbin: her Bobbin looks, asked (%s, %s)',
    case when (j ->> 'act')::boolean and j ->> 'mode' = 'asked' then 'ok  ' else 'FAIL' end, j ->> 'act', j ->> 'mode');
  r := r || format(E'\n%s it reads the projects she''s in, Whiskr first and linked, with Marketing linked (%s)',
    case when (j #>> '{projects,0,id}')::uuid = whiskr and (j #>> '{projects,0,linked}')::boolean
              and exists (select 1 from jsonb_array_elements(j #> '{projects,0,threads}') t
                          where (t ->> 'id')::uuid = marketing and (t ->> 'linked')::boolean)
              and exists (select 1 from jsonb_array_elements(j -> 'projects') p where (p ->> 'id')::uuid = recall)
         then 'ok  ' else 'FAIL' end, j #>> '{projects,0,name}');
  perform set_config('request.jwt.claims', as_ben, true);
  begin
    perform public.duet_log_read(msg);
    v := 'read';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s Ben can''t read for Ana''s message (%s)', case when v = 'P0002' then 'ok  ' else 'FAIL' end, v);

  -- Asked: logged right away, for everyone in its project ---------------------------------------------
  perform set_config('request.jwt.claims', as_ana, true);
  j := public.duet_log_saved(msg, true, ' Print   500 stickers ', 'Enough for two fairs.', whiskr, null, array[ben, lim]);
  d1 := (j ->> 'decision_id')::uuid;
  select * into d from public.decisions where id = d1;
  select * into cm from public.chat_messages where id = msg;
  r := r || format(E'\n%s it logs the decision in Ana''s name, decided, in the thread the chat talks about (%s, %s)',
    case when (j ->> 'saved')::boolean and d.state = 'confirmed' and d.author_id = ana and d.confirmed_by = ana
              and d.title = 'Print 500 stickers' and d.why = 'Enough for two fairs.' and d.thread_id = marketing
              and d.logged_by_tool is null then 'ok  ' else 'FAIL' end, d.state, d.title);
  select count(*) into n from public.decision_sources s where s.decision_id = d1 and s.kind = 'chat' and s.chat_message_id = msg and s.label = 'Stickers';
  r := r || format(E'\n%s its card shows under her message, which is its source (%s, %s)',
    case when cm.caught_decision_id = d1 and n = 1 then 'ok  ' else 'FAIL' end, cm.caught_decision_id = d1, n);
  select count(*) into n from public.decision_deciders x where x.decision_id = d1 and x.profile_id = ben;
  select count(*) into m from public.decision_deciders x where x.decision_id = d1 and x.profile_id = lim;
  r := r || format(E'\n%s Ben decided it with her; Lim, who isn''t in Whiskr, isn''t named (%s, %s)', case when n = 1 and m = 0 then 'ok  ' else 'FAIL' end, n, m);
  j := public.duet_log_saved(msg, true, 'Print 600 stickers', null, whiskr);
  select count(*) into n from public.decisions where project_id = whiskr and title = 'Print 600 stickers';
  r := r || format(E'\n%s the same message is never logged twice (%s, %s)', case when not (j ->> 'saved')::boolean and j ->> 'why' = 'done' and n = 0 then 'ok  ' else 'FAIL' end, j ->> 'why', n);
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.decisions where id = d1;
  perform set_config('request.jwt.claims', as_lim, true);
  select count(*) into m from public.decisions where id = d1;
  r := r || format(E'\n%s Ben sees it; Lim, in the chat but not in Whiskr, doesn''t (%s, %s)', case when n = 1 and m = 0 then 'ok  ' else 'FAIL' end, n, m);

  -- Asked, with nothing decided: the open question. Asked, and it can't tell where: it asks Ana.
  perform set_config('request.jwt.claims', as_ana, true);
  insert into public.chat_messages (chat_id, body) values (grp, '@bobbin log this, we pick the size next week') returning id into msg;
  j := public.duet_log_saved(msg, false, 'Which sticker size?', null, whiskr);
  select * into d from public.decisions where id = (j ->> 'decision_id')::uuid;
  r := r || format(E'\n%s nothing decided yet: it logs the open question, decided by nobody (%s)',
    case when d.state = 'open' and d.confirmed_by is null and d.why is null and d.author_id = ana then 'ok  ' else 'FAIL' end, d.state);
  insert into public.chat_messages (chat_id, body) values (dm, '@Bobbin log that we hand stickers out at the fair') returning id into msg;
  j := public.duet_log_saved(msg, true, 'Hand stickers out at the fair', null, null);
  a := jsonb_populate_record(null::public.duet_log_asks, j -> 'ask');
  select * into cm from public.chat_messages where id = msg;
  r := r || format(E'\n%s it can''t tell the project: it asks Ana which one, and logs nothing (%s, %s)',
    case when a.mode = 'asked' and a.project_id is null and a.owner_id = ana and cm.caught_decision_id is null then 'ok  ' else 'FAIL' end, a.mode, a.project_id);

  -- Noticed: it asks, only Ana ------------------------------------------------------------------------
  insert into public.chat_messages (chat_id, body) values (dm, 'Let''s print them on matte paper.') returning id into msg;
  j := public.duet_log_read(msg);
  r := r || format(E'\n%s a message without @Bobbin: it looks, noticed (%s)', case when (j ->> 'act')::boolean and j ->> 'mode' = 'noticed' then 'ok  ' else 'FAIL' end, j ->> 'mode');
  begin
    perform public.duet_log_saved(msg, false, 'Which paper?', null, whiskr);
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s noticed, it only asks about a decision, never an open question (%s)', case when v = '22023' then 'ok  ' else 'FAIL' end, v);
  j := public.duet_log_saved(msg, true, 'Print the stickers on matte paper', null, whiskr, marketing, array[ben]);
  a := jsonb_populate_record(null::public.duet_log_asks, j -> 'ask');
  ask1 := a.id;
  select * into cm from public.chat_messages where id = msg;
  select count(*) into n from public.decisions where project_id = whiskr and title = 'Print the stickers on matte paper';
  r := r || format(E'\n%s it asks under her message, with where and who, and logs nothing yet (%s, %s)',
    case when a.mode = 'noticed' and a.project_id = whiskr and a.thread_id = marketing and a.deciders = array[ben]
              and a.why is null and a.answer is null and cm.caught_decision_id is null and n = 0 then 'ok  ' else 'FAIL' end, a.mode, n);
  select count(*) into n from public.duet_log_asks where id = ask1;
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into m from public.duet_log_asks where id = ask1;
  r := r || format(E'\n%s Ana sees the ask; Ben, in the same DM, doesn''t (%s, %s)', case when n = 1 and m = 0 then 'ok  ' else 'FAIL' end, n, m);
  update public.duet_log_asks set answer = 'dismissed' where id = ask1;
  get diagnostics n = row_count;
  r := r || format(E'\n%s nor answers it (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  perform set_config('request.jwt.claims', as_ana, true);
  begin
    insert into public.duet_log_asks (workspace_id, chat_id, message_id, owner_id, mode, title)
    values (ws, dm, msg, ana, 'noticed', 'Ana asks herself');
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s Ana can''t write an ask herself: only the job does (%s)', case when v = '42501' then 'ok  ' else 'FAIL' end, v);
  update public.duet_log_asks set answer = 'dismissed' where id = ask1;
  select * into a from public.duet_log_asks where id = ask1;
  r := r || format(E'\n%s Not a decision (%s)', case when a.answer = 'dismissed' and a.answered_at is not null then 'ok  ' else 'FAIL' end, a.answer);
  update public.duet_log_asks set answer = null where id = ask1;
  select * into a from public.duet_log_asks where id = ask1;
  r := r || format(E'\n%s Undo brings it back (%s)', case when a.answer is null and a.answered_at is null then 'ok  ' else 'FAIL' end, coalesce(a.answer, 'waiting'));
  begin
    update public.duet_log_asks set answer = 'logged' where id = ask1;
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s she can''t mark it logged without logging it (%s)', case when v = '42501' then 'ok  ' else 'FAIL' end, v);
  begin
    update public.duet_log_asks set title = 'Ana rewrites the ask' where id = ask1;
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s nor change what it says there: Edit changes it as she logs it (%s)', case when v = '42501' then 'ok  ' else 'FAIL' end, v);

  -- Log it ----------------------------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_ben, true);
  begin
    perform public.log_decision_ask(ask1, 'Ben logs it', null, whiskr);
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s Ben can''t log Ana''s ask (%s)', case when v = 'P0002' then 'ok  ' else 'FAIL' end, v);
  perform set_config('request.jwt.claims', as_ana, true);
  d1 := public.log_decision_ask(ask1, ' Print the stickers on matte   paper ', 'Glossy shows fingerprints.', whiskr, marketing);
  select * into d from public.decisions where id = d1;
  select * into a from public.duet_log_asks where id = ask1;
  select * into cm from public.chat_messages where id = msg;
  r := r || format(E'\n%s Log it, with the why she added: decided by Ana, and Ben with her (%s)',
    case when d.state = 'confirmed' and d.author_id = ana and d.title = 'Print the stickers on matte paper'
              and d.why = 'Glossy shows fingerprints.' and d.thread_id = marketing
              and exists (select 1 from public.decision_deciders x where x.decision_id = d1 and x.profile_id = ben)
         then 'ok  ' else 'FAIL' end, d.title);
  r := r || format(E'\n%s the ask says logged, and the card shows under her message (%s)',
    case when a.answer = 'logged' and a.decision_id = d1 and cm.caught_decision_id = d1 then 'ok  ' else 'FAIL' end, a.answer);
  begin
    perform public.log_decision_ask(ask1, 'Print them twice', null, whiskr);
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  begin
    update public.duet_log_asks set answer = null where id = ask1;
    m := 1;
  exception when others then
    m := 0;
  end;
  r := r || format(E'\n%s it''s logged once, and the ask can''t be undone after (%s, %s)', case when v = '55000' and m = 0 then 'ok  ' else 'FAIL' end, v, m);

  -- Lim names a project he isn't in: his Bobbin asks, and only his projects can take it.
  perform set_config('request.jwt.claims', as_lim, true);
  insert into public.chat_messages (chat_id, body) values (grp, 'Let''s put a sticker in every box.') returning id into msg;
  j := public.duet_log_saved(msg, true, 'Put a sticker in every box', null, whiskr, marketing);
  a := jsonb_populate_record(null::public.duet_log_asks, j -> 'ask');
  ask2 := a.id;
  r := r || format(E'\n%s Lim''s Bobbin drops Whiskr, which isn''t his, and asks with no project (%s)',
    case when a.mode = 'noticed' and a.project_id is null and a.thread_id is null then 'ok  ' else 'FAIL' end, a.project_id);
  begin
    perform public.log_decision_ask(ask2, 'Put a sticker in every box', null, whiskr, marketing);
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s nor can he log it there himself (%s)', case when v = '22023' then 'ok  ' else 'FAIL' end, v);

  -- Settings › Bobbin, and AI off ---------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_ana, true);
  insert into public.member_settings (profile_id, duet_asks_to_log) values (ana, false)
  on conflict (profile_id) do update set duet_asks_to_log = false;
  insert into public.chat_messages (chat_id, body) values (dm, 'Let''s ship the stickers in May.') returning id into msg;
  j := public.duet_log_read(msg);
  insert into public.chat_messages (chat_id, body) values (dm, 'Ship them in May. @Bobbin log it.') returning id into msg;
  r := r || format(E'\n%s with asking off, her Bobbin doesn''t look unless she asks (%s, %s)',
    case when not (j ->> 'act')::boolean and j ->> 'why' = 'off' and (public.duet_log_read(msg) ->> 'act')::boolean then 'ok  ' else 'FAIL' end,
    j ->> 'why', public.duet_log_read(msg) ->> 'act');
  perform set_config('role', 'none', true);
  update public.workspaces set ai_on = false where id = ws;
  perform set_config('role', 'authenticated', true);
  j := public.duet_log_read(msg);
  r := r || format(E'\n%s AI off for the workspace: @Bobbin does nothing (%s)', case when not (j ->> 'act')::boolean and j ->> 'why' = 'ai-off' then 'ok  ' else 'FAIL' end, j ->> 'why');
  perform set_config('role', 'none', true);
  update public.workspaces set ai_on = true where id = ws;
  perform set_config('role', 'authenticated', true);

  -- AI tools log open questions -------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_question(whiskr, 'Which paper for the stickers?', marketing, 'We still have to pick the paper.', null, 'Stickers');
  perform set_config('whyspace.connector', '', true);  -- new request
  q1 := (j #>> '{decision,id}')::uuid;
  chat := (j ->> 'chat_id')::uuid;
  perform set_config('request.jwt.claims', as_ana, true);
  select * into d from public.decisions where id = q1;
  select * into vv from public.decision_versions where decision_id = q1 and number = 1;
  r := r || format(E'\n%s Claude logs an open question for Ana: open, with no why, and nothing asks for one (%s, %s, needs_why %s)',
    case when j ->> 'saved' = 'new' and d.state = 'open' and d.why is null and d.confirmed_by is null and d.author_id = ana
              and d.logged_by_tool = 'Claude' and d.thread_id = marketing and j #>> '{decision,mark}' = 'Open'
              and not (j ->> 'needs_why')::boolean then 'ok  ' else 'FAIL' end, d.state, j #>> '{decision,mark}', j ->> 'needs_why');
  r := r || format(E'\n%s its V1 is the question, logged by Ana through Claude (%s, %s)',
    case when vv.kind = 'logged' and vv.state = 'open' and vv.saved_by = ana and vv.tool = 'Claude' then 'ok  ' else 'FAIL' end, vv.kind, vv.tool);

  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_question(whiskr, 'which paper for the stickers?', null, null, chat);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s the same question logged again in the chat is one question (%s)',
    case when (j #>> '{decision,id}')::uuid = q1 then 'ok  ' else 'FAIL' end, j ->> 'saved');
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_question(null, 'Which paper should the stickers use?', null, null, chat, null, q1);
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('request.jwt.claims', as_ana, true);
  select * into d from public.decisions where id = q1;
  r := r || format(E'\n%s Claude rewords the question: still open (%s, %s)',
    case when j ->> 'saved' = 'updated' and d.state = 'open' and d.title = 'Which paper should the stickers use?' then 'ok  ' else 'FAIL' end, j ->> 'saved', d.state);

  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.decisions where id = q1;
  perform set_config('request.jwt.claims', as_lim, true);
  select count(*) into m from public.decisions where id = q1;
  r := r || format(E'\n%s Ben sees the question; Lim, outside Whiskr, doesn''t (%s, %s)', case when n = 1 and m = 0 then 'ok  ' else 'FAIL' end, n, m);

  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_decision(null, 'Use recycled paper for the stickers', 'The shelters asked for it.', null, null, chat, null, q1);
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('request.jwt.claims', as_ana, true);
  select * into d from public.decisions where id = q1;
  select * into vv from public.decision_versions where decision_id = q1 and number = d.version;
  r := r || format(E'\n%s logged again with the answer, it''s decided: the answer is its title, with its why (%s, %s, %s)',
    case when j ->> 'saved' = 'decided' and d.state = 'confirmed' and d.confirmed_by = ana
              and d.title = 'Use recycled paper for the stickers' and d.why = 'The shelters asked for it.'
              and j #>> '{decision,mark}' = 'Confirmed' and not (j ->> 'needs_why')::boolean then 'ok  ' else 'FAIL' end,
    j ->> 'saved', d.state, j #>> '{decision,mark}');
  select count(*) into n from public.decision_versions where decision_id = q1 and state = 'open' and title = 'Which paper should the stickers use?';
  r := r || format(E'\n%s its newest version says Ana decided it through Claude, and the question is the version before (V%s, %s, %s)',
    case when d.version = 2 and vv.kind = 'decided' and vv.saved_by = ana and vv.tool = 'Claude' and n = 1 then 'ok  ' else 'FAIL' end, d.version, vv.kind, n);

  perform set_config('request.jwt.claims', as_claude, true);
  begin
    perform public.connector_log_question(null, 'Which paper again?', null, null, chat, null, q1);
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('request.jwt.claims', as_ana, true);
  select * into d from public.decisions where id = q1;
  r := r || format(E'\n%s a decided one can''t go back to being an open question (%s, %s)',
    case when v = '22023' and d.state = 'confirmed' and d.title = 'Use recycled paper for the stickers' then 'ok  ' else 'FAIL' end, v, d.state);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_question(whiskr, 'Use recycled paper for the stickers', null, null, chat);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s nor does logging its words as a question reopen it: that''s a new question (%s)',
    case when (j #>> '{decision,id}')::uuid <> q1 and j ->> 'saved' = 'new' and j #>> '{decision,mark}' = 'Open' then 'ok  ' else 'FAIL' end, j ->> 'saved');

  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_decision(whiskr, 'Print 300 stickers', null, null, null, chat);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s the live connector''s call logs a decision as before, decided, and says it has no why (%s, needs_why %s)',
    case when j ->> 'saved' = 'new' and j #>> '{decision,mark}' = 'Confirmed' and (j ->> 'needs_why')::boolean then 'ok  ' else 'FAIL' end,
    j #>> '{decision,mark}', j ->> 'needs_why');

  perform set_config('role', 'none', true);
  raise exception E'Your Bobbin logs decisions from chats: rolled back on purpose. Results:%', r;
end;
$$;
