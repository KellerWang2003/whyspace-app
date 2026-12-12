-- Checks for "exceptions written into your rule" (the migration exceptions_written_into_rules). Paste
-- into the Supabase SQL editor and run it on a database with the seed, like the other checks. It
-- makes up people and an AI tool inside one transaction, tries what should and shouldn't work, then
-- throws an error on purpose so everything rolls back. Every line in the error message should start
-- with "ok".
--
-- The people: Ada and Ben are members of the workspace. Ada connected Claude. The judge's answers are
-- made up here (clash_judged is what the duet function calls with them): what matters is what the
-- database makes of the two together, and of an exception to Ada's own rule.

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
  home uuid; bar uuid;        -- a change to one part keeps the rest
  long_old uuid; long_new uuid;
  rule uuid; kids uuid;       -- an exception to Ada's own rule: Add it, then Undo
  rule2 uuid; kids2 uuid;     -- Keep both
  rule3 uuid; kids3 uuid;     -- Keep my rule
  rule4 uuid; kids4 uuid;     -- Add it after the rule changed
  bens uuid; ex_b uuid;       -- an exception to Ben's rule is a clash
  rule5 uuid; ex5 uuid;       -- no rule written with it: a clash
  rule6 uuid; ex6 uuid;       -- an edited decision: a clash
  print uuid; print_new uuid; -- Update it reads as the two together
  t_rule uuid; t1 uuid; t2 uuid; t3 uuid;
  d public.decisions;
  vv public.decision_versions;
  x public.clashes;
  k public.clash_checks;
  j jsonb;
  n int;
  v text;
  together text;
begin
  select id into marketing from public.threads where project_id = whiskr and name = 'Marketing';

  insert into auth.users (id, email, aud, role) values
    (a_uid, 'exceptions.ada@test.example', 'authenticated', 'authenticated'),
    (b_uid, 'exceptions.ben@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (a_uid, 'Ada Exceptions', 'exceptions.ada@test.example') returning id into ada;
  insert into public.profiles (user_id, name, email) values (b_uid, 'Ben Exceptions', 'exceptions.ben@test.example') returning id into ben;
  perform private.add_to_workspace(ws, ada, false);
  perform private.add_to_workspace(ws, ben, false);
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method) values
    (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values (gen_random_uuid(), a_uid, claude, 'email');
  as_ada := json_build_object('sub', a_uid, 'role', 'authenticated')::text;
  as_ben := json_build_object('sub', b_uid, 'role', 'authenticated')::text;
  as_claude := json_build_object('sub', a_uid, 'role', 'authenticated', 'client_id', claude)::text;
  -- The judge's answers are saved by the duet Edge Function, so the request carries its proof.
  insert into private.duet_proofs (id, user_id) values
    ('0b0bb1e5-0000-4000-8000-0000000000e1', a_uid), ('0b0bb1e5-0000-4000-8000-0000000000e1', b_uid);
  perform set_config('request.headers', '{"x-whyspace-proof":"0b0bb1e5-0000-4000-8000-0000000000e1"}', true);
  -- Clash emails are off on live. On here, to see that an exception question never owes one.
  update private.email_switches set clashes = true;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);

  -- A change to one part keeps the rest ---------------------------------------------------------
  insert into public.decisions (project_id, thread_id, title, why, state)
  values (whiskr, marketing, 'Exceptions test: home shows the goal as a ring, with the book and a Continue button', 'So the goal comes first.', 'confirmed')
  returning id into home;
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: the goal is a bar, not a ring', 'confirmed') returning id into bar;
  together := 'Exceptions test: home shows the goal as a bar, with the book and a Continue button';
  j := public.clash_judged(gen_random_uuid(), bar, private.decision_words('Exceptions test: the goal is a bar, not a ring', null), 'update', home,
    'The goal is a bar instead of a ring.', p_together => together);
  select * into d from public.decisions where id = home;
  select * into vv from public.decision_versions where decision_id = home and number = 2;
  r := r || format(E'\n%s a change to one part folds in as the two together, keeping the rest (%s, V%s)',
    case when j ->> 'state' = 'folded' and j #>> '{folded,title}' = together and d.title = together and d.version = 2
              and vv.folded_from = bar and vv.title = together then 'ok  ' else 'FAIL' end, d.title, d.version);
  select * into vv from public.decision_versions where decision_id = home and number = 1;
  r := r || format(E'\n%s it has the why it came with, and the earlier why stays in V1 (%s, %s)',
    case when d.why is null and vv.why = 'So the goal comes first.'
              and vv.title = 'Exceptions test: home shows the goal as a ring, with the book and a Continue button' then 'ok  ' else 'FAIL' end,
    d.why, vv.why);
  select * into k from public.clash_checks where decision_id = bar order by created_at desc limit 1;
  r := r || format(E'\n%s the check keeps the two together it wrote (%s)', case when k.together = together then 'ok  ' else 'FAIL' end, k.together);

  -- Two together longer than a title: the new one's words, as before, never cut short.
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: the sign is red', 'confirmed') returning id into long_old;
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: the sign is green', 'confirmed') returning id into long_new;
  j := public.clash_judged(gen_random_uuid(), long_new, private.decision_words('Exceptions test: the sign is green', null), 'update', long_old,
    'The sign is green instead of red.', p_together => repeat('x', 201));
  select * into d from public.decisions where id = long_old;
  select * into k from public.clash_checks where decision_id = long_new order by created_at desc limit 1;
  r := r || format(E'\n%s two together past 200 characters fall back on the new words (%s, %s)',
    case when j ->> 'state' = 'folded' and d.title = 'Exceptions test: the sign is green' and k.together is null then 'ok  ' else 'FAIL' end,
    d.title, k.together is null);

  -- An exception to Ada's own rule: she's asked first ---------------------------------------------
  insert into public.decisions (project_id, thread_id, title, why, state)
  values (whiskr, marketing, 'Exceptions test: every poster uses Lato', 'Lato is our brand face.', 'confirmed') returning id into rule;
  insert into public.decisions (project_id, thread_id, title, why, state)
  values (whiskr, marketing, 'Exceptions test: the kids poster uses Comic Sans', 'Kids read it.', 'confirmed') returning id into kids;
  together := 'Exceptions test: every poster uses Lato, except the kids poster, which uses Comic Sans';
  j := public.clash_judged(gen_random_uuid(), kids, private.decision_words('Exceptions test: the kids poster uses Comic Sans', 'Kids read it.'), 'clash', rule,
    'The kids poster would use Comic Sans, but every poster uses Lato.', p_question => 'Which typeface does the kids poster use?', p_together => together);
  r := r || format(E'\n%s an exception to her own rule asks her first, held, with the rule as it would read (%s, %s, held %s)',
    case when j ->> 'state' = 'new' and j #>> '{clash,kind}' = 'exception' and (j #>> '{clash,held}')::boolean
              and j #>> '{clash,together}' = together then 'ok  ' else 'FAIL' end, j ->> 'state', j #>> '{clash,kind}', j #>> '{clash,held}');
  select * into x from public.clashes where decision_id = kids;
  r := r || format(E'\n%s the question keeps the rule as it would read, and its short question (%s)',
    case when x.together = together and x.question = 'Which typeface does the kids poster use?' then 'ok  ' else 'FAIL' end, x.together);
  perform set_config('role', 'none', true);
  select count(*) into n from private.clash_emails where clash_id = x.id;
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s it owes no clash email (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select * into d from public.decisions where id = rule;
  r := r || format(E'\n%s her rule is untouched until she answers (%s)', case when d.version = 1 and d.title = 'Exceptions test: every poster uses Lato' then 'ok  ' else 'FAIL' end, d.title);
  j := public.clash_judged(gen_random_uuid(), kids, private.decision_words('Exceptions test: the kids poster uses Comic Sans', 'Kids read it.'), 'clash', rule,
    'The kids poster would use Comic Sans, but every poster uses Lato.', p_together => together);
  r := r || format(E'\n%s found again, it''s the same question (%s)', case when j ->> 'state' = 'known' and (j #>> '{clash,id}')::uuid = x.id then 'ok  ' else 'FAIL' end, j ->> 'state');

  -- Nobody answers it or writes the rule by hand.
  update public.clashes set state = 'resolved', held = false, together = 'Exceptions test: anything' where id = x.id;
  select * into x from public.clashes where id = x.id;
  r := r || format(E'\n%s it can''t be closed, recorded or rewritten by hand (%s, held %s)',
    case when x.state = 'open' and x.held and x.together = together then 'ok  ' else 'FAIL' end, x.state, x.held);
  begin
    insert into public.clashes (project_id, decision_id, clashes_with_id, note, raised_by, together)
    values (whiskr, kids, home, 'By hand.', ada, 'Exceptions test: by hand');
    v := 'raised';
  exception when others then v := sqlstate;
  end;
  r := r || format(E'\n%s nobody raises one with a rule written in by hand (%s)', case when v = '42501' then 'ok  ' else 'FAIL' end, v);
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.clashes where decision_id = kids;
  begin
    perform public.answer_exception(x.id, 'add_it');
    v := 'answered';
  exception when others then v := sqlstate;
  end;
  r := r || format(E'\n%s Ben doesn''t see it, nor can he answer it (%s, %s)', case when n = 0 and v = 'P0002' then 'ok  ' else 'FAIL' end, n, v);
  perform set_config('request.jwt.claims', as_ada, true);
  begin
    perform public.answer_update(x.id, 'update_it');
    v := 'answered';
  exception when others then v := sqlstate;
  end;
  r := r || format(E'\n%s it isn''t an update to answer (%s)', case when v = 'P0002' then 'ok  ' else 'FAIL' end, v);

  -- Add it: the rule's next version says it, and the exception is archived into it.
  j := public.answer_exception(x.id, 'add_it');
  select * into d from public.decisions where id = rule;
  select * into vv from public.decision_versions where decision_id = rule and number = 2;
  r := r || format(E'\n%s Add it makes the rule''s V2 say it, saved by Ada (%s, V%s)',
    case when j ->> 'did' = 'added' and (j #>> '{into,version}')::int = 2 and d.title = together and d.version = 2
              and vv.folded_from = kids and vv.saved_by = ada then 'ok  ' else 'FAIL' end, d.title, d.version);
  r := r || format(E'\n%s the rule keeps its why, with the exception''s after it (%s)',
    case when d.why = E'Lato is our brand face.\n\nKids read it.' then 'ok  ' else 'FAIL' end, replace(d.why, E'\n', ' / '));
  select * into d from public.decisions where id = kids;
  select * into x from public.clashes where id = x.id;
  r := r || format(E'\n%s the exception is archived into it, and the question is closed (%s, %s)',
    case when d.folded_into = rule and d.withdrawn_at is not null and x.state = 'resolved' and not x.held then 'ok  ' else 'FAIL' end,
    d.folded_into = rule, x.state);
  select count(*) into n from public.notices where recipient_id = ada;
  r := r || format(E'\n%s nobody is told about her own rule (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.answer_exception(x.id, 'add_it');
    v := 'twice';
  exception when others then v := sqlstate;
  end;
  r := r || format(E'\n%s it''s answered once (%s)', case when v = '22023' then 'ok  ' else 'FAIL' end, v);

  -- Undo: the rule is back as V1, the exception stands on its own, and it isn't asked again.
  perform public.unfold_decision(kids);
  select * into d from public.decisions where id = rule;
  r := r || format(E'\n%s Undo puts the rule back as it was (%s, V%s)',
    case when d.title = 'Exceptions test: every poster uses Lato' and d.why = 'Lato is our brand face.' and d.version = 1 then 'ok  ' else 'FAIL' end,
    d.title, d.version);
  select * into d from public.decisions where id = kids;
  select * into x from public.clashes where id = x.id;
  j := public.clash_read(kids);
  select count(*) into n from jsonb_array_elements(j -> 'candidates') c where (c ->> 'id')::uuid = rule;
  r := r || format(E'\n%s and the exception stands on its own, still an exception, not read again (%s, %s, %s read)',
    case when d.folded_into is null and d.withdrawn_at is null and x.kind = 'exception' and x.state = 'resolved'
              and x.dismissed_at is not null and n = 0 then 'ok  ' else 'FAIL' end, x.kind, x.state, n);

  -- Keep both: the two stay as they are, and the rule still stands -------------------------------
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: every flyer is A5', 'confirmed') returning id into rule2;
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: the fair flyer is A4', 'confirmed') returning id into kids2;
  j := public.clash_judged(gen_random_uuid(), kids2, private.decision_words('Exceptions test: the fair flyer is A4', null), 'clash', rule2,
    'The fair flyer would be A4, but every flyer is A5.', p_together => 'Exceptions test: every flyer is A5, except the fair flyer, which is A4');
  j := public.answer_exception((j #>> '{clash,id}')::uuid, 'keep_both');
  select * into x from public.clashes where decision_id = kids2;
  select * into d from public.decisions where id = kids2;
  r := r || format(E'\n%s Keep both closes it without changing either, and the rule still stands (%s, %s)',
    case when j ->> 'did' = 'apart' and x.state = 'resolved' and x.dismissed_by = ada and d.replaces_id is null and d.withdrawn_at is null
              and private.decision_stands(rule2) and (select version from public.decisions where id = rule2) = 1 then 'ok  ' else 'FAIL' end,
    j ->> 'did', x.state);

  -- Keep my rule: the exception is archived -------------------------------------------------------
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: every mug is white', 'confirmed') returning id into rule3;
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: the staff mug is black', 'confirmed') returning id into kids3;
  j := public.clash_judged(gen_random_uuid(), kids3, private.decision_words('Exceptions test: the staff mug is black', null), 'clash', rule3,
    'The staff mug would be black, but every mug is white.', p_together => 'Exceptions test: every mug is white, except the staff mug, which is black');
  j := public.answer_exception((j #>> '{clash,id}')::uuid, 'keep_rule');
  select * into x from public.clashes where decision_id = kids3;
  select * into d from public.decisions where id = kids3;
  r := r || format(E'\n%s Keep my rule archives the exception, and the rule is untouched (%s, %s)',
    case when j ->> 'did' = 'withdrawn' and d.withdrawn_at is not null and d.withdrawn_by = ada and x.state = 'resolved' and x.answer = 'took_theirs'
              and (select version from public.decisions where id = rule3) = 1 then 'ok  ' else 'FAIL' end, j ->> 'did', x.answer);

  -- Add it after the rule changed since is turned away ------------------------------------------
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: every badge is round', 'confirmed') returning id into rule4;
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: the host badge is square', 'confirmed') returning id into kids4;
  j := public.clash_judged(gen_random_uuid(), kids4, private.decision_words('Exceptions test: the host badge is square', null), 'clash', rule4,
    'The host badge would be square, but every badge is round.', p_together => 'Exceptions test: every badge is round, except the host badge, which is square');
  perform set_config('request.jwt.claims', as_ben, true);
  perform public.edit_decision(rule4, 'Exceptions test: every badge is round and green', null, 1);
  perform set_config('request.jwt.claims', as_ada, true);
  begin
    perform public.answer_exception((j #>> '{clash,id}')::uuid, 'add_it');
    v := 'added';
  exception when others then v := sqlstate;
  end;
  select * into d from public.decisions where id = rule4;
  r := r || format(E'\n%s Add it after the rule changed since is turned away, and nothing changes (%s, %s)',
    case when v = 'PT409' and d.title = 'Exceptions test: every badge is round and green' then 'ok  ' else 'FAIL' end, v, d.title);

  -- What stays a clash, as before -----------------------------------------------------------------
  perform set_config('request.jwt.claims', as_ben, true);
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: every stall closes at 6', 'confirmed') returning id into bens;
  perform set_config('request.jwt.claims', as_ada, true);
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: the food stall closes at 8', 'confirmed') returning id into ex_b;
  j := public.clash_judged(gen_random_uuid(), ex_b, private.decision_words('Exceptions test: the food stall closes at 8', null), 'clash', bens,
    'The food stall would close at 8, but every stall closes at 6.', p_together => 'Exceptions test: every stall closes at 6, except the food stall, which closes at 8');
  select * into x from public.clashes where decision_id = ex_b;
  r := r || format(E'\n%s an exception to Ben''s rule is a clash both see, as before (%s, held %s)',
    case when j #>> '{clash,kind}' = 'clash' and not x.held and x.together is null then 'ok  ' else 'FAIL' end, j #>> '{clash,kind}', x.held);

  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: every launch is on a Tuesday', 'confirmed') returning id into rule5;
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: the app launches on a Friday', 'confirmed') returning id into ex5;
  j := public.clash_judged(gen_random_uuid(), ex5, private.decision_words('Exceptions test: the app launches on a Friday', null), 'clash', rule5,
    'The app would launch on a Friday, but every launch is on a Tuesday.');
  r := r || format(E'\n%s a clash with her own rule and no rule written with it is a clash, as before (%s)',
    case when j #>> '{clash,kind}' = 'clash' then 'ok  ' else 'FAIL' end, j #>> '{clash,kind}');

  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: every page is white', 'confirmed') returning id into rule6;
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: the error page is gray', 'confirmed') returning id into ex6;
  -- Ben edits it (her own edit within ten minutes would stay in V1, as a fix to how it was logged).
  perform set_config('request.jwt.claims', as_ben, true);
  perform public.edit_decision(ex6, 'Exceptions test: the error page is light gray', null, 1);
  perform set_config('request.jwt.claims', as_ada, true);
  j := public.clash_judged(gen_random_uuid(), ex6, private.decision_words('Exceptions test: the error page is light gray', null), 'clash', rule6,
    'The error page would be light gray, but every page is white.', p_together => 'Exceptions test: every page is white, except the error page, which is light gray');
  r := r || format(E'\n%s an exception in a decision edited since it was logged is a clash, as before (%s)',
    case when j #>> '{clash,kind}' = 'clash' then 'ok  ' else 'FAIL' end, j #>> '{clash,kind}');

  -- Update it makes a teammate's decision read as the two together ------------------------------
  perform set_config('request.jwt.claims', as_ben, true);
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: print 500 posters on matte paper', 'confirmed') returning id into print;
  perform set_config('request.jwt.claims', as_ada, true);
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: print 800 posters', 'confirmed') returning id into print_new;
  j := public.clash_judged(gen_random_uuid(), print_new, private.decision_words('Exceptions test: print 800 posters', null), 'update', print,
    'It prints 800 posters instead of 500.', p_together => 'Exceptions test: print 800 posters on matte paper');
  select * into x from public.clashes where decision_id = print_new;
  r := r || format(E'\n%s the question whether it updates Ben''s keeps what his would read (%s)',
    case when x.kind = 'update' and x.together = 'Exceptions test: print 800 posters on matte paper' then 'ok  ' else 'FAIL' end, x.together);
  j := public.answer_update(x.id, 'update_it');
  select * into d from public.decisions where id = print;
  r := r || format(E'\n%s Update it makes his V2 the two together, keeping the paper (%s)',
    case when j ->> 'did' = 'updated' and d.title = 'Exceptions test: print 800 posters on matte paper' and d.version = 2 then 'ok  ' else 'FAIL' end, d.title);

  -- AI tools --------------------------------------------------------------------------------------
  insert into public.decisions (project_id, thread_id, title, state)
  values (whiskr, marketing, 'Exceptions test: every email is plain text', 'confirmed') returning id into t_rule;
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_decision(p_project_id => whiskr, p_title => 'Exceptions test: the receipt email has the logo', p_thread_id => marketing,
    p_chat_title => 'Emails');
  perform set_config('whyspace.connector', '', true);  -- new request
  t1 := (j #>> '{decision,id}')::uuid;
  j := public.connector_clash_judged(gen_random_uuid(), t1, private.decision_words('Exceptions test: the receipt email has the logo', null), 'clash', t_rule,
    'The receipt email would have the logo, but every email is plain text.',
    p_together => 'Exceptions test: every email is plain text, except the receipt email, which has the logo');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s Claude''s exception to Ada''s own rule asks her, held (%s, %s)',
    case when j ->> 'state' = 'new' and j #>> '{clash,kind}' = 'exception' and (j #>> '{clash,held}')::boolean then 'ok  ' else 'FAIL' end,
    j ->> 'state', j #>> '{clash,kind}');
  begin
    j := public.connector_answer_clash(t1, 'ask_why');
    v := 'asked';
  exception when others then v := sqlstate;
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s ask_why isn''t an answer to it (%s)', case when v = '22023' then 'ok  ' else 'FAIL' end, v);
  j := public.connector_answer_clash(t1, 'add_it');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('request.jwt.claims', as_ada, true);
  select * into d from public.decisions where id = t_rule;
  select * into vv from public.decision_versions where decision_id = t_rule and number = 2;
  r := r || format(E'\n%s add_it makes the rule''s V2 say it, through Claude, and answers with the rule (%s, %s)',
    case when j ->> 'did' = 'added' and (j #>> '{decision,id}')::uuid = t_rule and (j ->> 'same_person')::boolean
              and d.title = 'Exceptions test: every email is plain text, except the receipt email, which has the logo' and d.version = 2
              and vv.tool = 'Claude' and vv.folded_from = t1 then 'ok  ' else 'FAIL' end, j ->> 'did', vv.tool);

  -- use_mine keeps both, and never replaces the rule ("Use this one" did, before).
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_decision(p_project_id => whiskr, p_title => 'Exceptions test: the welcome email has a photo', p_thread_id => marketing,
    p_chat_title => 'Emails');
  perform set_config('whyspace.connector', '', true);  -- new request
  t2 := (j #>> '{decision,id}')::uuid;
  j := public.connector_clash_judged(gen_random_uuid(), t2, private.decision_words('Exceptions test: the welcome email has a photo', null), 'clash', t_rule,
    'The welcome email would have a photo, but every email is plain text.',
    p_together => 'Exceptions test: every email is plain text, except receipts with the logo and the welcome email with a photo');
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_answer_clash(t2, 'use_mine');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('request.jwt.claims', as_ada, true);
  select * into d from public.decisions where id = t2;
  r := r || format(E'\n%s use_mine keeps both, and the rule still stands (%s, replaces %s)',
    case when j ->> 'did' = 'apart' and d.replaces_id is null and d.withdrawn_at is null and private.decision_stands(t_rule) then 'ok  ' else 'FAIL' end,
    j ->> 'did', d.replaces_id);

  -- use_theirs keeps the rule and archives the exception.
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_log_decision(p_project_id => whiskr, p_title => 'Exceptions test: the invoice email is HTML', p_thread_id => marketing,
    p_chat_title => 'Emails');
  perform set_config('whyspace.connector', '', true);  -- new request
  t3 := (j #>> '{decision,id}')::uuid;
  j := public.connector_clash_judged(gen_random_uuid(), t3, private.decision_words('Exceptions test: the invoice email is HTML', null), 'clash', t_rule,
    'The invoice email would be HTML, but every email is plain text.',
    p_together => 'Exceptions test: every email is plain text, except the invoice email, which is HTML');
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_answer_clash(t3, 'use_theirs');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('request.jwt.claims', as_ada, true);
  select * into d from public.decisions where id = t3;
  r := r || format(E'\n%s use_theirs keeps the rule and archives the exception (%s)',
    case when j ->> 'did' = 'withdrawn' and d.withdrawn_at is not null then 'ok  ' else 'FAIL' end, j ->> 'did');

  -- Every decision's version is still its newest version's number.
  select count(*) into n from public.decisions y
  where y.version <> (select max(w.number) from public.decision_versions w where w.decision_id = y.id);
  r := r || format(E'\n%s every decision''s version is its newest version''s number (%s off)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  perform set_config('role', 'none', true);
  raise exception E'Exceptions written into rules: rolled back on purpose. Results:%', r;
end;
$$;
