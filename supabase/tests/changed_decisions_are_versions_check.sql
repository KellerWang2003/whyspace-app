-- Checks for "changed decisions are versions" (the migration changed_decisions_are_versions). Paste
-- into the Supabase SQL editor and run it on a database with the seed, like the other checks. It
-- makes up people and an AI tool inside one transaction, tries what should and shouldn't work, then
-- throws an error on purpose so everything rolls back. Every line in the error message should start
-- with "ok".
--
-- The people: Ada and Ben are members of the workspace. Ada connected Claude. The judge's answers are
-- made up here (clash_judged is what the duet function calls with them): what matters is what the
-- database makes of an update.

do $$
declare
  r text := '';
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  marketing uuid;
  a_uid uuid := gen_random_uuid();
  b_uid uuid := gen_random_uuid();
  claude uuid := gen_random_uuid();
  ada uuid;
  ben uuid;
  as_ada text;
  as_ben text;
  as_claude text;
  a_old uuid; a_new uuid;   -- Ada changes her own decision
  q uuid; q_ans uuid;       -- Ada answers Ben's open question
  b_old uuid; b_new uuid;   -- Ada changes Ben's decision: Update it
  b2 uuid; b2_new uuid;     -- Keep both
  b3 uuid; b3_new uuid;     -- Not related
  e_old uuid; e_new uuid;   -- an edited decision isn't folded
  t_old uuid; t1 uuid;      -- Claude changes Ada's decision
  t_b uuid; t2 uuid;        -- Claude asks about Ben's
  d public.decisions;
  vv public.decision_versions;
  x public.clashes;
  j jsonb;
  n int;
  m int;
  v text;
  w text;
begin
  select id into marketing from public.threads where project_id = whiskr and name = 'Marketing';

  insert into auth.users (id, email, aud, role) values
    (a_uid, 'versions.ada@test.example', 'authenticated', 'authenticated'),
    (b_uid, 'versions.ben@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (a_uid, 'Ada Versions', 'versions.ada@test.example') returning id into ada;
  insert into public.profiles (user_id, name, email) values (b_uid, 'Ben Versions', 'versions.ben@test.example') returning id into ben;
  perform private.add_to_workspace(ws, ada, false);
  perform private.add_to_workspace(ws, ben, false);
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method) values
    (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values (gen_random_uuid(), a_uid, claude, 'email');
  as_ada := json_build_object('sub', a_uid, 'role', 'authenticated')::text;
  as_ben := json_build_object('sub', b_uid, 'role', 'authenticated')::text;
  as_claude := json_build_object('sub', a_uid, 'role', 'authenticated', 'client_id', claude)::text;
  -- The judge's answers are saved by the duet Edge Function, so the request carries its proof
  -- (only_bobbin_saves_bobbins_work).
  insert into private.duet_proofs (id, user_id) values
    ('0b0bb1e5-0000-4000-8000-0000000000a1', a_uid), ('0b0bb1e5-0000-4000-8000-0000000000a1', b_uid);
  perform set_config('request.headers', '{"x-whyspace-proof":"0b0bb1e5-0000-4000-8000-0000000000a1"}', true);
  -- Clash emails are off on live. On here, to see that a question about an update never owes one.
  update private.email_switches set clashes = true;

  perform set_config('role', 'authenticated', true);

  -- Ben's decisions and open question, then Ada's -----------------------------------------------
  perform set_config('request.jwt.claims', as_ben, true);
  insert into public.decisions (project_id, thread_id, title, state) values (whiskr, marketing, 'Versions test: print 500 posters', 'confirmed') returning id into b_old;
  insert into public.decisions (project_id, thread_id, title, state) values (whiskr, marketing, 'Versions test: posters go to shelters first', 'confirmed') returning id into b2;
  insert into public.decisions (project_id, thread_id, title, state) values (whiskr, marketing, 'Versions test: use matte paper', 'confirmed') returning id into b3;
  insert into public.decisions (project_id, thread_id, title, state) values (whiskr, marketing, 'Versions test: which print shop?', 'open') returning id into q;
  insert into public.decisions (project_id, thread_id, title, state) values (whiskr, marketing, 'Versions test: stickers are 3 inches', 'confirmed') returning id into t_b;
  perform set_config('request.jwt.claims', as_ada, true);
  insert into public.decisions (project_id, thread_id, title, why, state)
  values (whiskr, marketing, 'Versions test: launch the beta on March 10', 'Two weeks before the fair.', 'confirmed') returning id into a_old;

  -- Her own decision: the new one becomes its next version at once ------------------------------
  insert into public.decisions (project_id, thread_id, title, why, state)
  values (whiskr, marketing, 'Versions test: launch the beta on April 7', 'The payments partner slipped.', 'confirmed') returning id into a_new;
  select * into d from public.decisions where id = a_new;
  j := public.clash_judged(gen_random_uuid(), a_new, private.decision_words(d.title, d.why), 'update', a_old,
    'The beta launches on April 7 instead of March 10.');
  r := r || format(E'\n%s an update of her own decision is folded into it (%s, into %s, V%s)',
    case when j ->> 'state' = 'folded' and (j #>> '{folded,id}')::uuid = a_old and (j #>> '{folded,version}')::int = 2
              and j -> 'clash' is null then 'ok  ' else 'FAIL' end, j ->> 'state', j #>> '{folded,title}', j #>> '{folded,version}');
  select * into d from public.decisions where id = a_old;
  select * into vv from public.decision_versions where decision_id = a_old and number = 2;
  r := r || format(E'\n%s the earlier decision reads as the new one, as V2 from it, saved by Ada (%s, %s)',
    case when d.title = 'Versions test: launch the beta on April 7' and d.why = 'The payments partner slipped.' and d.version = 2
              and vv.kind = 'edited' and vv.folded_from = a_new and vv.saved_by = ada and vv.tool is null then 'ok  ' else 'FAIL' end,
    d.title, vv.kind);
  select * into d from public.decisions where id = a_new;
  r := r || format(E'\n%s the new one is archived into it (%s, %s)',
    case when d.folded_into = a_old and d.withdrawn_at is not null and d.withdrawn_by = ada then 'ok  ' else 'FAIL' end,
    d.folded_into is not null, d.withdrawn_by is not null);
  select count(*) into n from public.clashes where decision_id = a_new and state = 'open';
  r := r || format(E'\n%s nothing alerts (%s open)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Nobody brings a folded decision back by hand.
  begin
    update public.decisions set withdrawn_at = null where id = a_new;
    v := 'restored';
  exception when others then v := sqlstate;
  end;
  r := r || format(E'\n%s a folded decision can''t be restored by hand (%s)', case when v = '42501' then 'ok  ' else 'FAIL' end, v);

  -- Ben can't undo Ada's version.
  perform set_config('request.jwt.claims', as_ben, true);
  begin
    perform public.unfold_decision(a_new);
    v := 'undone';
  exception when others then v := sqlstate;
  end;
  r := r || format(E'\n%s Ben can''t undo Ada''s new version (%s)', case when v = '42501' then 'ok  ' else 'FAIL' end, v);

  -- Undo: both are decisions of their own again, and the pair isn't asked about again.
  perform set_config('request.jwt.claims', as_ada, true);
  perform public.unfold_decision(a_new);
  select * into d from public.decisions where id = a_old;
  select count(*) into n from public.decision_versions where decision_id = a_old;
  r := r || format(E'\n%s Undo puts the earlier one back as V1 (%s, V%s, %s versions)',
    case when d.title = 'Versions test: launch the beta on March 10' and d.why = 'Two weeks before the fair.' and d.version = 1 and n = 1
         then 'ok  ' else 'FAIL' end, d.title, d.version, n);
  select * into d from public.decisions where id = a_new;
  r := r || format(E'\n%s and the new one stands on its own (%s)',
    case when d.folded_into is null and d.withdrawn_at is null and d.withdrawn_by is null then 'ok  ' else 'FAIL' end, d.withdrawn_at);
  j := public.clash_read(a_new);
  select count(*) into n from jsonb_array_elements(j -> 'candidates') c where (c ->> 'id')::uuid = a_old;
  r := r || format(E'\n%s the pair isn''t read again on the same words (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.unfold_decision(a_new);
    v := 'undone twice';
  exception when others then v := sqlstate;
  end;
  r := r || format(E'\n%s Undo works once (%s)', case when v = 'P0002' then 'ok  ' else 'FAIL' end, v);

  -- An open question: the answer becomes its next version, whoever asked it ----------------------
  j := public.clash_read(a_new);
  select count(*) into n from jsonb_array_elements(j -> 'candidates') c where (c ->> 'id')::uuid = q and (c ->> 'open')::boolean;
  r := r || format(E'\n%s Ben''s open question is read, and says it''s open (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Versions test: print at Riverside Press', 'confirmed') returning id into q_ans;
  j := public.clash_judged(gen_random_uuid(), q_ans, private.decision_words('Versions test: print at Riverside Press', null), 'update', q,
    'It answers which print shop.');
  select * into d from public.decisions where id = q;
  select * into vv from public.decision_versions where decision_id = q and number = d.version;
  r := r || format(E'\n%s answering an open question decides it, decided by Ada (%s, %s, %s)',
    case when j ->> 'state' = 'folded' and d.state = 'confirmed' and d.confirmed_by = ada and d.author_id = ben
              and d.title = 'Versions test: print at Riverside Press' and vv.kind = 'decided' and vv.folded_from = q_ans
         then 'ok  ' else 'FAIL' end, j ->> 'state', d.state, vv.kind);
  perform public.unfold_decision(q_ans);
  select * into d from public.decisions where id = q;
  r := r || format(E'\n%s Undo makes it an open question again (%s, %s)',
    case when d.state = 'open' and d.confirmed_by is null and d.title = 'Versions test: which print shop?' and d.version = 1
         then 'ok  ' else 'FAIL' end, d.state, d.title);

  -- A clash with an open question is still no clash.
  j := public.clash_judged(gen_random_uuid(), q_ans, private.decision_words('Versions test: print at Riverside Press', null), 'clash', q,
    'It goes against a question.');
  r := r || format(E'\n%s a clash with an open question fails (%s)', case when j ->> 'outcome' = 'failed' then 'ok  ' else 'FAIL' end, j ->> 'outcome');

  -- A teammate's decision: Ada is asked first ----------------------------------------------------
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Versions test: print 800 posters', 'confirmed') returning id into b_new;
  j := public.clash_judged(gen_random_uuid(), b_new, private.decision_words('Versions test: print 800 posters', null), 'update', b_old,
    'It prints 800 posters instead of 500.');
  r := r || format(E'\n%s an update of Ben''s decision asks Ada first, held for her (%s, %s, held %s)',
    case when j ->> 'state' = 'new' and j #>> '{clash,kind}' = 'update' and (j #>> '{clash,held}')::boolean
         then 'ok  ' else 'FAIL' end, j ->> 'state', j #>> '{clash,kind}', j #>> '{clash,held}');
  perform set_config('role', 'none', true);
  select count(*) into n from private.clash_emails where clash_id = (j #>> '{clash,id}')::uuid;
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s the question owes Ben no clash email (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select * into d from public.decisions where id = b_old;
  r := r || format(E'\n%s Ben''s decision is untouched until she answers (%s)', case when d.version = 1 and d.title = 'Versions test: print 500 posters' then 'ok  ' else 'FAIL' end, d.title);
  select * into x from public.clashes where decision_id = b_new;
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.clashes where decision_id = b_new;
  r := r || format(E'\n%s Ben doesn''t see the question (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.answer_update(x.id, 'update_it');
    v := 'answered';
  exception when others then v := sqlstate;
  end;
  r := r || format(E'\n%s nor can he answer it (%s)', case when v = 'P0002' then 'ok  ' else 'FAIL' end, v);
  perform set_config('request.jwt.claims', as_ada, true);
  -- Asked again on the same words, it's the same question.
  j := public.clash_judged(gen_random_uuid(), b_new, private.decision_words('Versions test: print 800 posters', null), 'update', b_old,
    'It prints 800 posters instead of 500.');
  r := r || format(E'\n%s found again, it''s the same question (%s)', case when j ->> 'state' = 'known' and (j #>> '{clash,id}')::uuid = x.id then 'ok  ' else 'FAIL' end, j ->> 'state');
  -- Nobody answers it by hand.
  update public.clashes set state = 'resolved', held = false where id = x.id;
  select * into x from public.clashes where id = x.id;
  r := r || format(E'\n%s it can''t be closed or recorded by hand (%s, held %s)', case when x.state = 'open' and x.held then 'ok  ' else 'FAIL' end, x.state, x.held);

  -- Update it: Ben's decision gets Ada's words as its next version, and Ben is told.
  j := public.answer_update(x.id, 'update_it');
  select * into d from public.decisions where id = b_old;
  select * into vv from public.decision_versions where decision_id = b_old and number = 2;
  r := r || format(E'\n%s Update it makes it V2 of Ben''s decision, saved by Ada (%s, %s)',
    case when j ->> 'did' = 'updated' and d.title = 'Versions test: print 800 posters' and d.version = 2 and d.author_id = ben
              and vv.saved_by = ada and vv.folded_from = b_new then 'ok  ' else 'FAIL' end, j ->> 'did', d.title);
  select * into d from public.decisions where id = b_new;
  select * into x from public.clashes where id = x.id;
  r := r || format(E'\n%s Ada''s is archived into it, and the question is closed (%s, %s)',
    case when d.folded_into = b_old and d.withdrawn_at is not null and x.state = 'resolved' then 'ok  ' else 'FAIL' end, d.folded_into = b_old, x.state);
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*), max(summary) into n, v from public.notices
  where recipient_id = ben and decision_id = b_old and kind = 'change' and sender_id = ada and need is null;
  r := r || format(E'\n%s Ben is told, just so he knows (%s: %s)', case when n = 1 and v like 'Ada Versions updated your decision: %' then 'ok  ' else 'FAIL' end, n, v);
  perform set_config('request.jwt.claims', as_ada, true);
  select count(*) into n from public.notices where recipient_id = ada;
  r := r || format(E'\n%s Ada isn''t told about her own change (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Keep both: it becomes a clash everyone in the project sees.
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Versions test: posters go to vets first', 'confirmed') returning id into b2_new;
  j := public.clash_judged(gen_random_uuid(), b2_new, private.decision_words('Versions test: posters go to vets first', null), 'update', b2,
    'Posters go to vets first instead of shelters.');
  j := public.answer_update((j #>> '{clash,id}')::uuid, 'keep_both');
  select * into x from public.clashes where decision_id = b2_new;
  r := r || format(E'\n%s Keep both records it as a clash (%s, %s, held %s)',
    case when j ->> 'did' = 'kept' and x.kind = 'clash' and x.state = 'open' and not x.held and x.answer = 'kept_mine'
         then 'ok  ' else 'FAIL' end, x.kind, x.state, x.held);
  perform set_config('role', 'none', true);
  select count(*) into n from private.clash_emails where clash_id = x.id and to_profile = ben;
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s once it''s a clash both see, Ben is owed one clash email (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  j := public.clash_question_read(x.id);
  r := r || format(E'\n%s and the card gets its short question the first time it shows (%s)',
    case when j ->> 'clash_id' = x.id::text then 'ok  ' else 'FAIL' end, j is not null);
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.clashes where decision_id = b2_new and state = 'open';
  r := r || format(E'\n%s and Ben sees it (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select * into d from public.decisions where id = b2;
  r := r || format(E'\n%s Ben''s decision is untouched (%s)', case when d.version = 1 then 'ok  ' else 'FAIL' end, d.version);
  perform set_config('request.jwt.claims', as_ada, true);

  -- Not related: a wrong alarm, not raised again on these words.
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Versions test: use matte stickers', 'confirmed') returning id into b3_new;
  j := public.clash_judged(gen_random_uuid(), b3_new, private.decision_words('Versions test: use matte stickers', null), 'update', b3,
    'Stickers are matte too.');
  j := public.answer_update((j #>> '{clash,id}')::uuid, 'not_related');
  select * into x from public.clashes where decision_id = b3_new;
  j := public.clash_read(b3_new);
  select count(*) into n from jsonb_array_elements(j -> 'candidates') c where (c ->> 'id')::uuid = b3;
  r := r || format(E'\n%s Not related closes it as a wrong alarm, not read again (%s, %s read)',
    case when x.state = 'resolved' and x.dismissed_by = ada and n = 0 then 'ok  ' else 'FAIL' end, x.state, n);

  -- An edited decision isn't folded: an update there is a clash, as before ----------------------
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Versions test: the fair booth is blue', 'confirmed') returning id into e_old;
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Versions test: the fair booth is green', 'confirmed') returning id into e_new;
  perform set_config('request.jwt.claims', as_ben, true);
  perform public.edit_decision(e_new, 'Versions test: the fair booth is teal', null, 1);
  perform set_config('request.jwt.claims', as_ada, true);
  j := public.clash_judged(gen_random_uuid(), e_new, private.decision_words('Versions test: the fair booth is teal', null), 'update', e_old,
    'The booth is teal instead of blue.');
  r := r || format(E'\n%s an update of a decision edited since it was logged is recorded as a clash (%s, %s)',
    case when j ->> 'state' = 'new' and j #>> '{clash,kind}' = 'clash' and not (j #>> '{clash,held}')::boolean then 'ok  ' else 'FAIL' end,
    j ->> 'state', j #>> '{clash,kind}');

  -- Undo after someone changed the earlier one is turned away -----------------------------------
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Versions test: the banner says Hello', 'confirmed') returning id into a_old;
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Versions test: the banner says Hi', 'confirmed') returning id into a_new;
  j := public.clash_judged(gen_random_uuid(), a_new, private.decision_words('Versions test: the banner says Hi', null), 'update', a_old,
    'The banner says Hi instead of Hello.');
  perform set_config('request.jwt.claims', as_ben, true);
  perform public.edit_decision(a_old, 'Versions test: the banner says Hey', null, 2);
  perform set_config('request.jwt.claims', as_ada, true);
  begin
    perform public.unfold_decision(a_new);
    v := 'undone';
  exception when others then v := sqlstate;
  end;
  r := r || format(E'\n%s Undo after a teammate changed it since is turned away (%s)', case when v = 'PT409' then 'ok  ' else 'FAIL' end, v);

  -- AI tools --------------------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_ada, true);
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Versions test: the flyer is A5', 'confirmed') returning id into t_old;
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_decision(p_project_id => whiskr, p_title => 'Versions test: the flyer is A4', p_thread_id => marketing,
    p_chat_title => 'Flyer');
  perform set_config('whyspace.connector', '', true);  -- new request
  t1 := (j #>> '{decision,id}')::uuid;
  j := public.connector_clash_judged(gen_random_uuid(), t1, private.decision_words('Versions test: the flyer is A4', null), 'update', t_old,
    'The flyer is A4 instead of A5.');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('request.jwt.claims', as_ada, true);  -- a tool's token reads only through the connector
  select * into vv from public.decision_versions where decision_id = t_old and number = 2;
  perform set_config('request.jwt.claims', as_claude, true);
  r := r || format(E'\n%s Claude''s update of Ada''s own decision is folded, as a version through Claude (%s, %s)',
    case when j ->> 'state' = 'folded' and vv.folded_from = t1 and vv.tool = 'Claude' and vv.saved_by = ada then 'ok  ' else 'FAIL' end,
    j ->> 'state', vv.tool);

  j := public.connector_log_decision(p_project_id => whiskr, p_title => 'Versions test: stickers are 4 inches', p_thread_id => marketing,
    p_chat_title => 'Flyer');
  perform set_config('whyspace.connector', '', true);  -- new request
  t2 := (j #>> '{decision,id}')::uuid;
  j := public.connector_clash_judged(gen_random_uuid(), t2, private.decision_words('Versions test: stickers are 4 inches', null), 'update', t_b,
    'Stickers are 4 inches instead of 3.');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s Claude''s update of Ben''s decision asks Ada (%s, %s)',
    case when j ->> 'state' = 'new' and j #>> '{clash,kind}' = 'update' then 'ok  ' else 'FAIL' end, j ->> 'state', j #>> '{clash,kind}');
  begin
    j := public.connector_answer_clash(t2, 'ask_why');
    v := 'asked';
  exception when others then v := sqlstate;
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s ask_why isn''t an answer to it (%s)', case when v = '22023' then 'ok  ' else 'FAIL' end, v);
  j := public.connector_answer_clash(t2, 'update_it');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('request.jwt.claims', as_ada, true);
  select * into d from public.decisions where id = t_b;
  r := r || format(E'\n%s update_it makes it V2 of Ben''s, and answers with Ben''s decision (%s, %s)',
    case when j ->> 'did' = 'updated' and d.title = 'Versions test: stickers are 4 inches' and d.version = 2
              and (j #>> '{decision,id}')::uuid = t_b then 'ok  ' else 'FAIL' end, j ->> 'did', d.title);

  -- Every decision's version is still its newest version's number.
  select count(*) into n from public.decisions y
  where y.version <> (select max(v.number) from public.decision_versions v where v.decision_id = y.id);
  r := r || format(E'\n%s every decision''s version is its newest version''s number (%s off)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  perform set_config('role', 'none', true);
  raise exception E'Changed decisions are versions: rolled back on purpose. Results:%', r;
end;
$$;
