-- Checks for your Duet answering teammates in chats (the migration duet_answers_in_chats). Paste into
-- the Supabase SQL editor and run it on a database with the seed, after logged_means_decided. Like the
-- other check files, it makes up people inside one transaction, tries what each should and shouldn't
-- be able to do, then throws an error on purpose so everything rolls back. Read the results in that
-- error message: every line should start with "ok".
--
-- The duet function's reply job asks Claude. Here its part is played by hand: these checks call what
-- it calls (duet_reply_read and duet_reply_saved), as the teammate who asked, which is whose sign-in
-- the job runs with.
--
-- The people: Ana asks and Ben's Duet answers, both members of Litterbox Labs. Lim has limited access
-- to Recall only. Ana connected Claude. Within one transaction the clock stands still, so a message
-- that comes "after" another has its time moved by hand.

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
  as_claude text;
  dm uuid;          -- Ana and Ben
  pair uuid;        -- a group: Ana, Ben and Trevor
  mixed uuid;       -- a group: Ana, Ben and Lim, who can't see Whiskr
  trevor uuid := (select id from public.profiles where name = 'Trevor');
  d_ben uuid;       -- Ben's decision
  d_co uuid;        -- Ana's, decided with Ben
  d_open uuid;      -- Ben's open question
  d_ana uuid;       -- Ana's alone
  d_old uuid;       -- Ben's, replaced by d_new
  d_new uuid;
  d_clash uuid;     -- Ben's, with an open clash
  q uuid;
  q2 uuid;
  action uuid;
  reply uuid;
  usage_ana uuid;
  usage_ben uuid;
  j jsonb;
  a public.duet_actions;
  m public.chat_messages;
  n int;
  v text;
begin
  select id into marketing from public.threads where project_id = whiskr and name = 'Marketing';

  -- Made-up accounts and a tool, only inside this transaction.
  insert into auth.users (id, email, aud, role) values
    (a_uid, 'reply.ana@test.example', 'authenticated', 'authenticated'),
    (b_uid, 'reply.ben@test.example', 'authenticated', 'authenticated'),
    (l_uid, 'reply.lim@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (a_uid, 'Ana Asks', 'reply.ana@test.example') returning id into ana;
  insert into public.profiles (user_id, name, email) values (b_uid, 'Ben Answers', 'reply.ben@test.example') returning id into ben;
  insert into public.profiles (user_id, name, email) values (l_uid, 'Lim Limited', 'reply.lim@test.example') returning id into lim;
  perform private.add_to_workspace(ws, ana, false);
  perform private.add_to_workspace(ws, ben, false);
  insert into public.project_members (project_id, profile_id) values (whiskr, ana), (whiskr, ben), (recall, ana), (recall, ben)
  on conflict do nothing;
  insert into public.project_members (project_id, profile_id) values (recall, lim);
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method) values
    (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values (gen_random_uuid(), a_uid, claude, 'email');
  as_ana := json_build_object('sub', a_uid, 'role', 'authenticated')::text;
  as_ben := json_build_object('sub', b_uid, 'role', 'authenticated')::text;
  as_claude := json_build_object('sub', a_uid, 'role', 'authenticated', 'client_id', claude)::text;

  insert into public.chats (kind, workspace_id, created_by) values ('dm', ws, ana) returning id into dm;
  insert into public.chat_members (chat_id, profile_id) values (dm, ana), (dm, ben);
  insert into public.chats (kind, name, workspace_id, created_by) values ('group', 'Posters', ws, ana) returning id into pair;
  insert into public.chat_members (chat_id, profile_id) values (pair, ana), (pair, ben), (pair, trevor);
  insert into public.chats (kind, name, workspace_id, created_by) values ('group', 'With Lim', ws, ana) returning id into mixed;
  insert into public.chat_members (chat_id, profile_id) values (mixed, ana), (mixed, ben), (mixed, lim);

  -- The decisions, each made by its own person.
  -- These checks save Bobbin's work, so the request carries the proof the duet Edge Function sends
  -- (only_bobbin_saves_bobbins_work). only_bobbin_saves_check.sql tries the steps without one.
  insert into private.duet_proofs (id, user_id)
    select '0b0bb1e5-0000-4000-8000-000000000001', u.id from auth.users u;
  perform set_config('request.headers', '{"x-whyspace-proof":"0b0bb1e5-0000-4000-8000-000000000001"}', true);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ben, true);
  insert into public.decisions (project_id, thread_id, title, why, state)
  values (whiskr, marketing, 'Print the posters on recycled paper', 'The shelters asked for it.', 'confirmed') returning id into d_ben;
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Which shelters get the posters first?', 'open') returning id into d_open;
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Print 200 posters', 'confirmed') returning id into d_old;
  insert into public.decisions (project_id, thread_id, title, state, replaces_id)
  values (whiskr, marketing, 'Print 300 posters', 'confirmed', d_old) returning id into d_new;
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Put the posters up in June', 'confirmed') returning id into d_clash;
  perform set_config('request.jwt.claims', as_ana, true);
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Use matte ink on the posters', 'confirmed') returning id into d_co;
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Put the posters up in May', 'confirmed') returning id into d_ana;
  perform set_config('role', 'none', true);
  insert into public.decision_deciders (decision_id, project_id, profile_id) values (d_co, whiskr, ben);
  insert into public.clashes (project_id, decision_id, clashes_with_id, note)
  values (whiskr, d_clash, d_ana, 'June and May can''t both be when the posters go up.');

  -- What the API serves -------------------------------------------------------------------------
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where s.nspname = 'public' and p.proname in ('duet_reply_read', 'duet_reply_saved') and not p.prosecdef
    and not has_function_privilege('anon', p.oid, 'execute') and has_function_privilege('authenticated', p.oid, 'execute');
  r := r || format(E'\n%s the API: both functions pass the call on with the caller''s rights, and only to people signed in (%s of 2)',
    case when n = 2 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  n := 0;
  foreach v in array array['duet_reply_read', 'duet_reply_saved'] loop
    begin
      perform set_config('request.path', '/rpc/' || v, true);
      perform public.check_request();
      n := n + 1;
    exception when others then
      null;
    end;
  end loop;
  r := r || format(E'\n%s Claude: the request check keeps an AI tool away from both (%s let through)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.path', '', true);

  -- Whose Duet, and what it may answer from --------------------------------------------------------
  perform set_config('request.jwt.claims', as_ana, true);
  insert into public.chat_messages (chat_id, body) values (dm, 'Which paper are the posters printed on?') returning id into q;
  r := r || format(E'\n%s a DM asks the other person''s Duet', case when private.duet_reply_owner(q) = ben then 'ok  ' else 'FAIL' end);
  j := public.duet_reply_read(q);
  r := r || format(E'\n%s read: Ben''s Duet may answer, with his setting, the chat and the two of them (%s)',
    case when (j ->> 'act')::boolean and (j #>> '{owner,id}')::uuid = ben and j #>> '{owner,level}' = 'answer'
              and (j #>> '{asker,id}')::uuid = ana and j #>> '{chat,kind}' = 'dm' and (j #>> '{message,id}')::uuid = q
         then 'ok  ' else 'FAIL' end, j ->> 'act');
  select count(*) filter (where (x ->> 'id')::uuid in (d_ben, d_co, d_new)),
         count(*) filter (where (x ->> 'id')::uuid in (d_open, d_ana, d_old, d_clash))
  into n, v
  from jsonb_array_elements(j -> 'decisions') x;
  r := r || format(E'\n%s read: what he decided, alone or with someone, that stands with no open clash; not an open question, Ana''s own, a replaced one or one with a clash (%s in, %s that shouldn''t be)',
    case when n = 3 and v = '0' then 'ok  ' else 'FAIL' end, n, v);
  r := r || format(E'\n%s read: the projects both are in',
    case when exists (select 1 from jsonb_array_elements(j -> 'projects') x where (x ->> 'id')::uuid = whiskr) then 'ok  ' else 'FAIL' end);
  perform set_config('request.jwt.claims', as_ben, true);
  begin
    perform public.duet_reply_read(q);
    r := r || E'\nFAIL read: Ben read the job''s view of a message Ana sent';
  exception when others then
    r := r || format(E'\n%s read: only the one who sent the message reads it this way (%s)', case when sqlstate = 'P0002' then 'ok  ' else 'FAIL' end, sqlstate);
  end;

  perform set_config('request.jwt.claims', as_ana, true);
  insert into public.chat_messages (chat_id, body) values (pair, 'Has anyone seen the proofs?') returning id into q2;
  r := r || format(E'\n%s a group message that names nobody asks no Duet (%s)', case when public.duet_reply_read(q2) ->> 'why' = 'nobody' then 'ok  ' else 'FAIL' end, public.duet_reply_read(q2) ->> 'why');
  insert into public.chat_messages (chat_id, body) values (pair, '@Ben @Trevor is the paper picked?') returning id into q2;
  r := r || format(E'\n%s one that names two asks no Duet (%s)', case when public.duet_reply_read(q2) ->> 'why' = 'nobody' then 'ok  ' else 'FAIL' end, public.duet_reply_read(q2) ->> 'why');
  insert into public.chat_messages (chat_id, body) values (pair, 'hey @ben, is the paper picked?') returning id into q2;
  r := r || format(E'\n%s one that names Ben, any case, asks his Duet', case when private.duet_reply_owner(q2) = ben then 'ok  ' else 'FAIL' end);
  insert into public.chat_messages (chat_id, body) values (mixed, '@Ben is the paper picked?') returning id into q2;
  j := public.duet_reply_read(q2);
  select count(*) into n from jsonb_array_elements(j -> 'decisions') x where x ->> 'project_id' = whiskr::text;
  r := r || format(E'\n%s in a group with someone who can''t see Whiskr, his Duet answers from none of it (%s)',
    case when (j ->> 'act')::boolean and n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Saving an answer ----------------------------------------------------------------------------------
  select public.log_ai_usage(ws, 'reply', 'claude-sonnet-5-5', 'house-1+reply-answer-1') into usage_ana;
  perform set_config('request.jwt.claims', as_ben, true);
  select public.log_ai_usage(ws, 'reply', 'claude-sonnet-5-5', 'house-1+reply-answer-1') into usage_ben;
  perform set_config('request.jwt.claims', as_ana, true);
  j := public.duet_reply_saved(q, 'answered', 'Recycled paper. Ben decided it, since the shelters asked for it.',
    array[d_ana, d_ben, d_co], 'sure', 'the posters are printed on recycled paper', null, usage_ben);
  action := (j ->> 'action_id')::uuid;
  reply := (j ->> 'reply_id')::uuid;
  perform set_config('role', 'none', true);
  select * into a from public.duet_actions where id = action;
  select * into m from public.chat_messages where id = reply;
  r := r || format(E'\n%s answered: Ben''s Duet log has it, from his decision, with what it told Ana (%s)',
    case when (j ->> 'saved')::boolean and a.kind = 'answered' and a.owner_id = ben and a.teammate_id = ana and a.decision_id = d_ben
              and a.summary = 'the posters are printed on recycled paper' and a.sure = 'sure' and a.question = 'Which paper are the posters printed on?'
         then 'ok  ' else 'FAIL' end, a.kind);
  r := r || format(E'\n%s answered: the reply sits under the question as Ben''s Duet, from the first decision he may answer from',
    case when m.by_duet and m.author_id = ben and m.reply_to_id = q and m.answered_from_id = d_ben and m.sure = 'sure' then 'ok  ' else 'FAIL' end);
  select string_agg(decision_id::text, ',' order by position) into v from public.chat_message_decisions where message_id = reply;
  r := r || format(E'\n%s answered: Ana''s own decision isn''t one of its cards', case when v = d_ben || ',' || d_co then 'ok  ' else 'FAIL' end);
  r := r || format(E'\n%s answered: the question points at the line, and someone else''s usage row isn''t kept',
    case when (select duet_action_id from public.chat_messages where id = q) = action and a.usage_id is null then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ana, true);
  j := public.duet_reply_saved(q, 'answered', 'Again.', array[d_ben], 'sure');
  r := r || format(E'\n%s once: a second answer to the same question isn''t saved (%s)', case when j ->> 'why' = 'done' then 'ok  ' else 'FAIL' end, j ->> 'why');
  select count(*) into n from public.duet_actions where id = action;
  r := r || format(E'\n%s Ana can''t see Ben''s Duet log (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.duet_actions where id = action;
  r := r || format(E'\n%s Ben can (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  perform set_config('request.jwt.claims', as_ana, true);
  insert into public.chat_messages (chat_id, body) values (dm, 'And the ink?') returning id into q;
  n := 0;
  begin
    perform public.duet_reply_saved(q, 'answered', 'May.', array[d_ana], 'sure');
  exception when others then
    if sqlstate = '22023' then n := n + 1; end if;
  end;
  begin
    perform public.duet_reply_saved(q, 'answered', 'Ask the shelters.', array[d_open], 'sure');
  exception when others then
    if sqlstate = '22023' then n := n + 1; end if;
  end;
  begin
    perform public.duet_reply_saved(q, 'answered', '200.', array[d_old], 'sure');
  exception when others then
    if sqlstate = '22023' then n := n + 1; end if;
  end;
  begin
    perform public.duet_reply_saved(q, 'answered', 'June.', array[d_clash], 'sure');
  exception when others then
    if sqlstate = '22023' then n := n + 1; end if;
  end;
  begin
    perform public.duet_reply_saved(q, 'answered', 'Matte, probably.', array[d_co], 'unsure');
  exception when others then
    if sqlstate = '22023' then n := n + 1; end if;
  end;
  begin
    perform public.duet_reply_saved(q, 'answered', '   ', array[d_co], 'sure');
  exception when others then
    if sqlstate = '22023' then n := n + 1; end if;
  end;
  begin
    perform public.duet_reply_saved(q, 'answered', repeat('x', 1001), array[d_co], 'sure');
  exception when others then
    if sqlstate = '22023' then n := n + 1; end if;
  end;
  begin
    perform public.duet_reply_saved(q, 'shouted', 'Matte.', array[d_co], 'sure');
  exception when others then
    if sqlstate = '22023' then n := n + 1; end if;
  end;
  r := r || format(E'\n%s answered: never from Ana''s own, an open, a replaced or a clashing decision, never unsure, empty or long (%s of 8 turned away)',
    case when n = 8 then 'ok  ' else 'FAIL' end, n);
  j := public.duet_reply_saved(q, 'drafted', 'Matte ink.', array[d_co], 'sure');
  r := r || format(E'\n%s a draft isn''t saved while Ben''s Duet answers (%s)', case when j ->> 'why' = 'setting' then 'ok  ' else 'FAIL' end, j ->> 'why');

  -- Draft for me --------------------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_ben, true);
  insert into public.member_settings (profile_id, duet_level) values (ben, 'draft')
  on conflict (profile_id) do update set duet_level = 'draft';
  perform set_config('request.jwt.claims', as_ana, true);
  j := public.duet_reply_saved(q, 'answered', 'Matte ink. Ana and Ben decided it.', array[d_co], 'sure');
  r := r || format(E'\n%s an answer isn''t saved while Ben''s Duet drafts (%s)', case when j ->> 'why' = 'setting' then 'ok  ' else 'FAIL' end, j ->> 'why');
  j := public.duet_reply_saved(q, 'drafted', 'Ana and I went with matte ink.', array[d_old, d_co, d_ben], 'unsure', 'which ink the posters use', null, usage_ana);
  action := (j ->> 'action_id')::uuid;
  reply := (j ->> 'reply_id')::uuid;
  perform set_config('role', 'none', true);
  select * into a from public.duet_actions where id = action;
  select * into m from public.chat_messages where id = reply;
  r := r || format(E'\n%s drafted: it waits for Ben with the draft and the one decision it came from, not as an answer (%s)',
    case when (j ->> 'saved')::boolean and a.kind = 'asked' and a.draft = 'Ana and I went with matte ink.' and a.draft_from = d_co
              and a.decision_id is null and a.sure = 'unsure' and a.summary = 'which ink the posters use' and a.project_id = whiskr
              and a.usage_id = usage_ana
         then 'ok  ' else 'FAIL' end, a.kind);
  r := r || format(E'\n%s drafted: Ana reads only that it was passed on (%s)',
    case when m.by_duet and m.author_id = ben and m.reply_to_id = q and m.answered_from_id is null and m.body = 'I passed it to Ben.' then 'ok  ' else 'FAIL' end, m.body);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ben, true);
  begin
    update public.duet_actions set draft = 'Something else' where id = action;
    r := r || E'\nFAIL drafted: Ben rewrote his Duet''s draft by hand';
  exception when others then
    r := r || format(E'\n%s drafted: nobody rewrites a draft by hand (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  update public.duet_actions set answer = 'Matte ink, Ana and I picked it.' where id = action;
  select count(*) into n from public.duet_actions where id = action and answer = 'Matte ink, Ana and I picked it.' and answered_at is not null;
  r := r || format(E'\n%s drafted: Ben sends it as his own answer (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  -- Passed on, and when the Duet stays out of it ---------------------------------------------------
  insert into public.member_settings (profile_id, duet_level) values (ben, 'answer')
  on conflict (profile_id) do update set duet_level = 'answer';
  perform set_config('request.jwt.claims', as_ana, true);
  insert into public.chat_messages (chat_id, body) values (dm, 'Who picks up the posters?') returning id into q;
  j := public.duet_reply_saved(q, 'passed', null, null, null, 'who picks up the posters');
  perform set_config('role', 'none', true);
  select * into a from public.duet_actions where id = (j ->> 'action_id')::uuid;
  select * into m from public.chat_messages where id = (j ->> 'reply_id')::uuid;
  r := r || format(E'\n%s passed: it waits for Ben in a project both are in, and Ana hears it was passed on (%s)',
    case when (j ->> 'saved')::boolean and a.kind = 'asked' and a.draft is null and private.in_project(a.project_id, ben) and private.in_project(a.project_id, ana)
              and m.body = 'No decision of Ben’s covers this yet, so I passed it to Ben.' then 'ok  ' else 'FAIL' end, m.body);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ana, true);
  insert into public.chat_messages (chat_id, body) values (dm, 'Is the proof ready?') returning id into q;
  perform set_config('role', 'none', true);
  update public.chat_members set last_read_at = now() where chat_id = dm and profile_id = ben;
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s seen: Ben read the chat since, so his Duet stays out of it (%s)', case when public.duet_reply_read(q) ->> 'why' = 'seen' then 'ok  ' else 'FAIL' end, public.duet_reply_read(q) ->> 'why');
  j := public.duet_reply_saved(q, 'passed');
  r := r || format(E'\n%s seen: nothing is saved for it either (%s)', case when j ->> 'why' = 'seen' then 'ok  ' else 'FAIL' end, j ->> 'why');
  perform set_config('role', 'none', true);
  update public.chat_members set last_read_at = now() - interval '1 hour' where chat_id = dm and profile_id = ben;
  insert into public.chat_messages (chat_id, author_id, body, created_at) values (dm, ben, 'Looking now', now() + interval '1 second');
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s seen: Ben wrote after it (%s)', case when public.duet_reply_read(q) ->> 'why' = 'seen' then 'ok  ' else 'FAIL' end, public.duet_reply_read(q) ->> 'why');

  insert into public.chat_messages (chat_id, body) values (dm, 'Which printer do we use?') returning id into q;
  perform set_config('role', 'none', true);
  update public.chat_messages set created_at = now() - interval '20 minutes' where id = q;
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s old: a message from 20 minutes ago is left alone (%s)', case when public.duet_reply_read(q) ->> 'why' = 'old' then 'ok  ' else 'FAIL' end, public.duet_reply_read(q) ->> 'why');

  insert into public.chat_messages (chat_id, body) values (dm, '...?') returning id into q;
  r := r || format(E'\n%s a message with no words asks nothing (%s)', case when public.duet_reply_read(q) ->> 'why' = 'not-a-question' then 'ok  ' else 'FAIL' end, public.duet_reply_read(q) ->> 'why');

  insert into public.chat_messages (chat_id, body) values (dm, 'Which printer, then?') returning id into q;
  perform set_config('request.jwt.claims', as_ben, true);
  insert into public.member_settings (profile_id, duet_level) values (ben, 'off')
  on conflict (profile_id) do update set duet_level = 'off';
  perform set_config('request.jwt.claims', as_ana, true);
  r := r || format(E'\n%s off: with his Duet off, nothing steps in (%s)', case when public.duet_reply_read(q) ->> 'why' = 'off' then 'ok  ' else 'FAIL' end, public.duet_reply_read(q) ->> 'why');
  perform set_config('role', 'none', true);
  update public.member_settings set duet_level = 'answer' where profile_id = ben;
  update public.workspaces set ai_on = false where id = ws;
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s AI off for the workspace: no Duet steps in (%s)', case when public.duet_reply_read(q) ->> 'why' = 'ai-off' then 'ok  ' else 'FAIL' end, public.duet_reply_read(q) ->> 'why');
  perform set_config('role', 'none', true);
  update public.workspaces set ai_on = true where id = ws;

  -- Ben leaves the workspace: Ana can't write to him there anymore, so nobody answers for him.
  update public.workspace_members set left_at = now() where workspace_id = ws and profile_id = ben;
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s someone who left: nobody answers for them (%s)', case when public.duet_reply_read(q) ->> 'why' in ('cant-write', 'nobody') then 'ok  ' else 'FAIL' end, public.duet_reply_read(q) ->> 'why');
  perform set_config('role', 'none', true);

  raise exception E'Duet in chats checks (all rolled back):%', r;
end;
$$;
