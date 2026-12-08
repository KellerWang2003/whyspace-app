-- Checks for Whyspace's own AI in the database (the migrations duet_ai_foundation and
-- ask_your_duet): the owner's AI switch, the usage log, what a Duet reads and what an answer saves.
-- Paste into the Supabase SQL editor and run it on a database with the seed, after those
-- migrations. Like the other check files, it makes up people inside one transaction, tries what
-- each should and shouldn't be able to do, then throws an error on purpose so everything rolls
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
  x_profile uuid;
  keller uuid;
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  dot uuid := (select id from public.decisions where title = 'Add a moving dot that shows cats where to swipe');
  red_card uuid := (select id from public.decisions where title = 'Make the end card red, like the old logo');
  recall_decision uuid;
  research uuid := (select id from public.artifacts where name = 'Cat research');
  recall_doc uuid;
  as_tester text;
  as_outsider text;
  as_keller text;
  as_tool text;
  j jsonb;
  d jsonb;
  usage uuid;
  chat uuid;
  answer uuid;
  n int;
  b boolean;
  v text;
begin
  select id into recall_decision from public.decisions where project_id = recall order by created_at limit 1;
  select id into recall_doc from public.artifacts where project_id = recall order by created_at limit 1;
  select owner_id into keller from public.workspaces where id = ws;

  -- Made-up accounts, only inside this transaction. The owner gets a sign-in if the seed's has none.
  insert into auth.users (id, email) values
    (t_uid, 'duet.tester@test.example'), (x_uid, 'duet.outsider@test.example');
  insert into public.profiles (user_id, name, email) values (t_uid, 'Duet tester', 'duet.tester@test.example')
    returning id into t_profile;
  insert into public.profiles (user_id, name, email) values (x_uid, 'Duet outsider', 'duet.outsider@test.example')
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

  -- The AI switch ---------------------------------------------------------------------
  select ai_on into b from public.workspaces where id = ws;
  r := r || format(E'\n%s AI is on in a workspace until its owner turns it off', case when b then 'ok  ' else 'FAIL' end);
  r := r || format(E'\n%s ai_on answers for a workspace, and says off for one that isn''t there (%s, %s)',
    case when private.ai_on(ws) and not private.ai_on(gen_random_uuid()) then 'ok  ' else 'FAIL' end,
    private.ai_on(ws), private.ai_on(gen_random_uuid()));

  -- These checks save Bobbin's work, so the request carries the proof the duet Edge Function sends
  -- (only_bobbin_saves_bobbins_work). only_bobbin_saves_check.sql tries the steps without one.
  insert into private.duet_proofs (id, user_id)
    select '0b0bb1e5-0000-4000-8000-000000000001', u.id from auth.users u;
  perform set_config('request.headers', '{"x-whyspace-proof":"0b0bb1e5-0000-4000-8000-000000000001"}', true);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_tester, true);
  update public.workspaces set ai_on = false where id = ws;
  get diagnostics n = row_count;
  r := r || format(E'\n%s someone who isn''t the owner can''t turn AI off (%s rows changed)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  perform set_config('request.jwt.claims', as_keller, true);
  update public.workspaces set ai_on = false where id = ws;
  get diagnostics n = row_count;
  r := r || format(E'\n%s the owner turns AI off (%s row changed)', case when n = 1 and not private.ai_on(ws) then 'ok  ' else 'FAIL' end, n);
  update public.workspaces set ai_on = true where id = ws;
  r := r || format(E'\n%s the owner turns it back on', case when private.ai_on(ws) then 'ok  ' else 'FAIL' end);
  begin
    update public.workspaces set owner_id = t_profile where id = ws;
    r := r || E'\nFAIL the owner changed who owns the workspace by hand';
  exception when others then
    r := r || format(E'\n%s only the name and the switch change by hand (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  -- The usage log ---------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_tester, true);
  usage := public.log_ai_usage(ws, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1', 100, 4000, 0, 60, 1, 0.0108, 'end');
  perform set_config('role', 'none', true);
  select count(*) into n from public.ai_usage u
  where u.id = usage and u.profile_id = t_profile and u.workspace_id = ws and u.cost_usd = 0.0108 and u.requests = 1;
  r := r || format(E'\n%s a call is logged under the person it was made for', case when n = 1 then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'authenticated', true);

  select count(*) into n from public.ai_usage;
  r := r || format(E'\n%s someone who isn''t the owner can''t read the usage log (%s rows)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.ai_usage (workspace_id, profile_id, job, model, prompt_version) values (ws, t_profile, 'ask', 'm', 'v');
    r := r || E'\nFAIL someone wrote a usage row by hand';
  exception when others then
    r := r || format(E'\n%s nobody writes a usage row by hand (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    delete from public.ai_usage where id = usage;
    r := r || E'\nFAIL someone deleted from the usage log';
  exception when others then
    r := r || format(E'\n%s nobody deletes from the usage log (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    perform public.log_ai_usage(ws, 'Ask!', 'claude-sonnet-5-5', 'house-1+ask-1');
    r := r || E'\nFAIL a job with a made-up kind of name was logged';
  exception when others then
    r := r || format(E'\n%s a job''s name is checked (%s)', case when sqlstate = '23514' then 'ok  ' else 'FAIL' end, sqlstate);
  end;

  perform set_config('request.jwt.claims', as_keller, true);
  select count(*) into n from public.ai_usage where id = usage;
  r := r || format(E'\n%s the owner reads the workspace''s usage (%s row)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  perform set_config('request.jwt.claims', as_outsider, true);
  begin
    perform public.log_ai_usage(ws, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1');
    r := r || E'\nFAIL someone outside the workspace logged a call in it';
  exception when others then
    r := r || format(E'\n%s someone outside a workspace can''t log a call in it (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  perform set_config('request.jwt.claims', as_tool, true);
  begin
    perform public.log_ai_usage(ws, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1');
    r := r || E'\nFAIL an AI tool logged a call as its person';
  exception when others then
    r := r || format(E'\n%s an AI tool''s token can''t log a call (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  -- What a Duet reads -------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_keller, true);
  j := public.duet_record(ws);
  select count(*) into n from jsonb_array_elements(j -> 'decisions') x where x ->> 'project' in ('Whiskr', 'Recall');
  r := r || format(E'\n%s the owner''s Duet reads every project''s decisions (%s decisions, %s docs, %s projects)',
    case when n = jsonb_array_length(j -> 'decisions') and n > 20
              and exists (select 1 from jsonb_array_elements(j -> 'decisions') x where x ->> 'project' = 'Recall')
              and jsonb_array_length(j -> 'docs') > 10 and jsonb_array_length(j -> 'projects') >= 2
         then 'ok  ' else 'FAIL' end,
    jsonb_array_length(j -> 'decisions'), jsonb_array_length(j -> 'docs'), jsonb_array_length(j -> 'projects'));

  select x into d from jsonb_array_elements(j -> 'decisions') x where (x ->> 'id')::uuid = red_card;
  r := r || format(E'\n%s a decision that clashes reads as a Clash, with what it goes against (%s)',
    case when d ->> 'mark' = 'Clash' and jsonb_array_length(d -> 'clashes_with') = 1 then 'ok  ' else 'FAIL' end, d ->> 'mark');
  select x into d from jsonb_array_elements(j -> 'decisions') x where (x ->> 'id')::uuid = dot;
  r := r || format(E'\n%s a decision comes with its why, who decided it, the options not taken and what it builds on',
    case when d ->> 'mark' = 'Confirmed' and d ? 'why' and d ? 'decided_by'
              and jsonb_array_length(d -> 'options') = 2 and jsonb_array_length(d -> 'builds_on') = 1 then 'ok  ' else 'FAIL' end);
  select bool_and(ord = sorted) into b from (
    select row_number() over () as ord, row_number() over (order by dd.created_at, dd.id) as sorted
    from jsonb_array_elements(j -> 'decisions') with ordinality as x (value, at)
    join public.decisions dd on dd.id = (x.value ->> 'id')::uuid
  ) o;
  r := r || format(E'\n%s decisions come oldest first, so a new one is added at the end', case when b then 'ok  ' else 'FAIL' end);

  select x into d from jsonb_array_elements(j -> 'docs') x where (x ->> 'id')::uuid = research;
  r := r || format(E'\n%s a doc kept in Whyspace is listed with its newest version and without its text (v%s)',
    case when d ->> 'kind' = 'doc' and (d ->> 'version')::int >= 1 and not d ? 'text' and not d ? 'versions' then 'ok  ' else 'FAIL' end, d ->> 'version');
  d := public.duet_doc(research);
  r := r || format(E'\n%s opening it gives its text and the version that was read (v%s, %s characters)',
    case when (d ->> 'version')::int >= 1 and char_length(d ->> 'text') > 20 then 'ok  ' else 'FAIL' end, d ->> 'version', char_length(d ->> 'text'));

  perform set_config('role', 'none', true);
  update public.decisions set withdrawn_at = now() where id = dot;
  perform set_config('role', 'authenticated', true);
  j := public.duet_record(ws);
  select count(*) into n from jsonb_array_elements(j -> 'decisions') x where (x ->> 'id')::uuid = dot;
  r := r || format(E'\n%s a withdrawn decision is no longer read', case when n = 0 then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'none', true);
  update public.decisions set withdrawn_at = null where id = dot;
  perform set_config('role', 'authenticated', true);

  perform set_config('request.jwt.claims', as_tester, true);
  j := public.duet_record(ws);
  select count(*) into n from jsonb_array_elements(j -> 'decisions') x where x ->> 'project' <> 'Whiskr';
  r := r || format(E'\n%s limited access: their Duet reads only their project''s decisions (%s from elsewhere, %s projects)',
    case when n = 0 and jsonb_array_length(j -> 'decisions') > 5 and jsonb_array_length(j -> 'projects') = 1 then 'ok  ' else 'FAIL' end,
    n, jsonb_array_length(j -> 'projects'));
  select count(*) into n from jsonb_array_elements(j -> 'docs') x where x ->> 'project' <> 'Whiskr';
  r := r || format(E'\n%s limited access: and only their project''s docs (%s from elsewhere)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  r := r || format(E'\n%s limited access: a doc in another project can''t be opened', case when public.duet_doc(recall_doc) is null then 'ok  ' else 'FAIL' end);

  perform set_config('request.jwt.claims', as_outsider, true);
  j := public.duet_record(ws);
  r := r || format(E'\n%s someone outside the workspace reads nothing (%s decisions, %s docs, %s projects)',
    case when jsonb_array_length(j -> 'decisions') = 0 and jsonb_array_length(j -> 'docs') = 0 and jsonb_array_length(j -> 'projects') = 0 then 'ok  ' else 'FAIL' end,
    jsonb_array_length(j -> 'decisions'), jsonb_array_length(j -> 'docs'), jsonb_array_length(j -> 'projects'));

  perform set_config('request.jwt.claims', as_tool, true);
  j := public.duet_record(ws);
  r := r || format(E'\n%s an AI tool''s token reads nothing this way (%s decisions)',
    case when jsonb_array_length(j -> 'decisions') = 0 and public.duet_doc(research) is null then 'ok  ' else 'FAIL' end,
    jsonb_array_length(j -> 'decisions'));
  begin
    perform public.duet_save_answer(ws, null, 'Why blue?', 'Because cats see blue best.');
    r := r || E'\nFAIL an AI tool saved an answer as its person';
  exception when others then
    r := r || format(E'\n%s an AI tool''s token can''t save an answer (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  -- Saving an answer ----------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_tester, true);
  j := public.duet_save_answer(
    ws, null, '  Why a moving dot?  ', 'Kelly decided it. Cats follow a moving dot.', 'sure',
    jsonb_build_array(
      jsonb_build_object('decision_id', dot),
      jsonb_build_object('decision_id', recall_decision),
      jsonb_build_object('artifact_id', research, 'version', 1),
      jsonb_build_object('artifact_id', recall_doc)
    ),
    usage, now() - interval '5 seconds');
  chat := (j ->> 'chat_id')::uuid;
  answer := (j ->> 'answer_id')::uuid;
  select count(*) into n from public.duet_messages where chat_id = chat;
  select string_agg(m.role || ':' || m.body || ':' || coalesce(m.sure::text, '-'), ' | ' order by m.created_at) into v
  from public.duet_messages m where m.chat_id = chat;
  r := r || format(E'\n%s a question and its answer are saved together in a new chat, the question first (%s)',
    case when n = 2 and v = 'member:Why a moving dot?:- | duet:Kelly decided it. Cats follow a moving dot.:sure' then 'ok  ' else 'FAIL' end, v);
  select count(*) into n from public.duet_chats c where c.id = chat and c.workspace_id = ws and c.profile_id = t_profile;
  r := r || format(E'\n%s the new chat is theirs, in that workspace', case when n = 1 then 'ok  ' else 'FAIL' end);
  select string_agg(coalesce('decision ' || (f.decision_id = dot)::text, 'doc v' || f.version::text), ', ' order by f.position) into v
  from public.duet_message_refs f where f.message_id = answer;
  r := r || format(E'\n%s what it cites is saved in order, a doc with its version, and nothing they can''t see (%s)',
    case when v = 'decision true, doc v1' then 'ok  ' else 'FAIL' end, v);
  perform set_config('role', 'none', true);
  select count(*) into n from public.duet_messages m where m.id = answer and m.usage_id = usage;
  r := r || format(E'\n%s the answer points at the usage row that wrote it', case when n = 1 then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'authenticated', true);

  j := public.duet_save_answer(ws, chat, 'And the color?', 'I don''t have a decision or a doc that covers that.');
  select count(*) into n from public.duet_messages where chat_id = chat;
  r := r || format(E'\n%s a second question goes in the same chat (%s messages)',
    case when n = 4 and (j ->> 'chat_id')::uuid = chat then 'ok  ' else 'FAIL' end, n);
  select m.sure is null and m.usage_id is null into b from public.duet_messages m where m.id = (j ->> 'answer_id')::uuid;
  r := r || format(E'\n%s an answer that covers nothing has no mark', case when b then 'ok  ' else 'FAIL' end);

  begin
    perform public.duet_save_answer(gen_random_uuid(), chat, 'Why?', 'Because.');
    r := r || E'\nFAIL an answer was saved to a chat under another workspace';
  exception when others then
    r := r || format(E'\n%s a chat only takes answers in its own workspace (%s)', case when sqlstate = 'P0002' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.duet_save_answer(ws, chat, '   ', 'Because.');
    r := r || E'\nFAIL an empty question was saved';
  exception when others then
    r := r || format(E'\n%s an empty question isn''t saved (%s)', case when sqlstate = '23514' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  select count(*) into n from public.duet_messages where chat_id = chat;
  r := r || format(E'\n%s and nothing of it is left behind (%s messages)', case when n = 4 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.duet_messages (chat_id, role, body, sure) values (chat, 'member', 'I am sure.', 'sure');
    r := r || E'\nFAIL a person''s own message was marked with how sure';
  exception when others then
    r := r || format(E'\n%s only a Duet''s message says how sure it is (%s)', case when sqlstate = '23514' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    insert into public.duet_message_refs (message_id, decision_id, version) values (answer, dot, 2);
    r := r || E'\nFAIL a decision was cited with a version';
  exception when others then
    r := r || format(E'\n%s only a doc is cited with a version (%s)', case when sqlstate = '23514' then 'ok  ' else 'FAIL' end, sqlstate);
  end;

  perform set_config('request.jwt.claims', as_keller, true);
  begin
    perform public.duet_save_answer(ws, chat, 'Why?', 'Because.');
    r := r || E'\nFAIL someone saved an answer into another person''s chat';
  exception when others then
    r := r || format(E'\n%s nobody saves into another person''s chat (%s)', case when sqlstate = 'P0002' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  select count(*) into n from public.duet_messages where chat_id = chat;
  r := r || format(E'\n%s and nobody else reads it, the owner included (%s messages)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  perform set_config('request.jwt.claims', as_outsider, true);
  begin
    perform public.duet_save_answer(ws, null, 'Why?', 'Because.');
    r := r || E'\nFAIL someone outside the workspace started a chat in it';
  exception when others then
    r := r || format(E'\n%s someone outside a workspace can''t start a chat in it (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform set_config('role', 'none', true);

  raise exception E'Duet AI checks (all rolled back):%', r;
end;
$$;
