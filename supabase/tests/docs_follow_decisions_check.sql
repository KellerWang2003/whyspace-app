-- Checks that docs follow decisions (the migration docs_follow_decisions). Paste into the Supabase SQL
-- editor and run it on a database with the seed, like the other checks. It makes up people inside one
-- transaction, tries what should and shouldn't work, then throws an error on purpose so everything
-- rolls back. Every line in the error message should start with "ok".
--
-- The people: Ada is a member of the workspace, Olive is only in Recall. Ada's AI tool session logs a
-- decision and saves a doc. Within one transaction the clock stands still, so a few checks move a
-- time back by hand.

do $$
declare
  r text := '';
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  checks_from timestamptz := (select at from private.doc_checks_from);
  a_uid uuid := gen_random_uuid();
  o_uid uuid := gen_random_uuid();
  ada uuid;
  olive uuid;
  as_ada text;
  as_olive text;
  chat uuid;
  d1 uuid;          -- Ada's pricing decision, logged in her AI tool session
  q1 uuid;          -- an open question
  doc1 uuid;        -- the pricing page copy, saved in the same session
  doc2 uuid;        -- a doc about something else
  recall_doc uuid;
  said text;
  j jsonb;
  n int;
  m int;
  k int;
  v text;
  l public.decision_artifacts;
  c public.decision_doc_checks;
  av public.artifact_versions;
begin
  insert into auth.users (id, email, aud, role) values
    (a_uid, 'docs.ada@test.example', 'authenticated', 'authenticated'),
    (o_uid, 'docs.olive@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (a_uid, 'Ada Docs', 'docs.ada@test.example') returning id into ada;
  insert into public.profiles (user_id, name, email) values (o_uid, 'Olive Docs', 'docs.olive@test.example') returning id into olive;
  perform private.add_to_workspace(ws, ada, false);
  insert into public.project_members (project_id, profile_id) values (recall, olive);
  insert into public.tool_chats (profile_id, tool, title) values (ada, 'Claude', 'Pricing') returning id into chat;
  select id into recall_doc from public.artifacts where project_id = recall and body is not null and url is null limit 1;
  -- The proof the duet Edge Function sends with what it saves (only_bobbin_saves_bobbins_work), for
  -- the steps further down that need it.
  insert into private.duet_proofs (id, user_id)
    select '0b0bb1e5-0000-4000-8000-000000000002', u.id from auth.users u where u.id in (a_uid, o_uid);

  as_ada := json_build_object('sub', a_uid, 'role', 'authenticated')::text;
  as_olive := json_build_object('sub', o_uid, 'role', 'authenticated')::text;

  -- A session links what it logged to what it saved -------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);
  perform set_config('request.headers', '{"user-agent":"Ada, straight to the API"}', true);
  insert into public.decisions (project_id, title, state, tool_chat_id)
  values (whiskr, 'Docs test: charge $15 a month, with no free plan', 'confirmed', chat) returning id into d1;
  insert into public.decisions (project_id, title, state) values (whiskr, 'Docs test: which trial length?', 'open') returning id into q1;
  perform set_config('whyspace.version_chat', chat::text, true);
  insert into public.artifacts (project_id, name, kind, source, body)
  values (whiskr, 'Docs test: pricing page copy', 'doc', 'Whyspace', 'Tally costs $12 a month, billed yearly.') returning id into doc1;
  perform set_config('whyspace.version_chat', '', true);
  insert into public.artifacts (project_id, name, kind, source, body)
  values (whiskr, 'Docs test: launch checklist', 'doc', 'Whyspace', 'Book the venue.') returning id into doc2;
  select * into l from public.decision_artifacts where decision_id = d1 and artifact_id = doc1;
  r := r || format(E'\n%s a doc saved in the session a decision was logged in reaches it (%s)',
    case when l.found_by = 'chat' and l.out_of_date is null then 'ok  ' else 'FAIL' end, coalesce(l.found_by, 'no link'));
  select count(*) into n from public.decision_artifacts where decision_id = d1 and artifact_id = doc2;
  r := r || format(E'\n%s a doc saved outside the session doesn''t (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- People link; only Whyspace says what it found ---------------------------------------------------
  begin
    insert into public.decision_artifacts (project_id, decision_id, artifact_id) values (whiskr, q1, doc2);
    r := r || E'\nok   Ada links a decision to a doc herself';
  exception when others then
    r := r || format(E'\nFAIL Ada couldn''t link a decision to a doc (%s)', sqlerrm);
  end;
  begin
    insert into public.decision_artifacts (project_id, decision_id, artifact_id, out_of_date) values (whiskr, d1, doc2, 'Still says I wrote this');
    r := r || E'\nFAIL Ada marked a doc out of date herself';
  exception when insufficient_privilege then
    r := r || E'\nok   Ada can''t mark a doc out of date herself';
  end;
  begin
    update public.decision_artifacts set out_of_date = 'Still says I wrote this' where decision_id = d1 and artifact_id = doc1;
    r := r || E'\nFAIL Ada changed what Whyspace found';
  exception when insufficient_privilege then
    r := r || E'\nok   Ada can''t change what Whyspace found';
  end;
  begin
    insert into public.decision_doc_checks (decision_id, project_id, said) values (d1, whiskr, 'made up');
    r := r || E'\nFAIL Ada wrote a check herself';
  exception when insufficient_privilege then
    r := r || E'\nok   Ada can''t write a check herself';
  end;

  -- What to read ------------------------------------------------------------------------------------
  select count(*) into n from public.docs_behind(ws) b where b.decision_id = d1;
  select count(*) into m from public.docs_behind(ws) b where b.decision_id = q1;
  r := r || format(E'\n%s the new decision is due to be read, and the open question isn''t (%s, %s)', case when n = 1 and m = 0 then 'ok  ' else 'FAIL' end, n, m);
  select count(*) into n from public.docs_behind(ws) b
  join public.decisions d on d.id = b.decision_id
  where d.updated_at < checks_from;
  r := r || format(E'\n%s nothing from before is due (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_olive, true);
  select count(*) into n from public.docs_behind(ws) b where b.project_id = whiskr;
  r := r || format(E'\n%s Olive sees nothing due in Whiskr (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Without the proof, nothing is saved -------------------------------------------------------------
  perform set_config('request.jwt.claims', as_ada, true);
  n := 0;
  foreach v in array array[
    format('select public.doc_check_claim(%L::uuid)', d1),
    format('select public.doc_check_release(%L::uuid)', d1),
    format($q$select public.docs_checked(%L::uuid, 'x', '[]'::jsonb)$q$, d1),
    format($q$select public.doc_fixed(%L::uuid, 1, 'My words', 'note', '{}'::uuid[])$q$, doc1)
  ] loop
    begin
      execute v;
    exception when insufficient_privilege then
      n := n + 1;
    end;
  end loop;
  r := r || format(E'\n%s without the proof, Ada can''t claim, release, save a read or save an update (%s of 4)', case when n = 4 then 'ok  ' else 'FAIL' end, n);

  -- With it: one read at a time ---------------------------------------------------------------------
  perform set_config('request.headers', '{"x-whyspace-proof":"0b0bb1e5-0000-4000-8000-000000000002"}', true);
  j := public.doc_check_claim(d1);
  said := j ->> 'said';
  r := r || format(E'\n%s the first claim holds it, with its words (%s)',
    case when j ->> 'state' = 'held' and j ->> 'title' = 'Docs test: charge $15 a month, with no free plan' and said is not null then 'ok  ' else 'FAIL' end, j ->> 'state');
  j := public.doc_check_claim(d1);
  r := r || format(E'\n%s a second claim waits (%s)', case when j ->> 'state' = 'busy' then 'ok  ' else 'FAIL' end, j ->> 'state');
  j := public.doc_check_claim(q1);
  r := r || format(E'\n%s an open question has nothing to read (%s)', case when j ->> 'state' = 'gone' then 'ok  ' else 'FAIL' end, j ->> 'state');
  perform set_config('request.jwt.claims', as_olive, true);
  begin
    perform public.doc_check_claim(d1);
    r := r || E'\nFAIL Olive claimed a Whiskr decision';
  exception when others then
    r := r || E'\nok   Olive can''t claim a Whiskr decision';
  end;
  perform set_config('request.jwt.claims', as_ada, true);

  -- Saving what the read found ------------------------------------------------------------------------
  n := public.docs_checked(d1, said, jsonb_build_array(
    jsonb_build_object('artifact_id', doc1, 'read_at', now(), 'reaches', true, 'still_says', '  Still says $12 a month  '),
    jsonb_build_object('artifact_id', doc2, 'read_at', now(), 'reaches', false, 'still_says', ''),
    jsonb_build_object('artifact_id', recall_doc, 'read_at', now(), 'reaches', true, 'still_says', 'Still says Recall'),
    jsonb_build_object('artifact_id', 'not an id', 'reaches', true)
  ));
  select * into l from public.decision_artifacts where decision_id = d1 and artifact_id = doc1;
  r := r || format(E'\n%s the pricing copy is out of date, in its words (%s: %s)',
    case when n = 1 and l.out_of_date = 'Still says $12 a month' and l.found_by = 'chat' and l.checked_at is not null then 'ok  ' else 'FAIL' end, n, l.out_of_date);
  select count(*) into n from public.decision_artifacts where decision_id = d1 and artifact_id in (doc2, recall_doc);
  r := r || format(E'\n%s a doc that doesn''t reach it, and another project''s doc, aren''t linked (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select * into c from public.decision_doc_checks where decision_id = d1;
  select count(*) into n from public.docs_behind(ws) b where b.decision_id = d1;
  r := r || format(E'\n%s the check keeps what it read and lets go, and it isn''t due anymore (%s)',
    case when c.said = said and c.held_until is null and c.again_at is null and n = 0 then 'ok  ' else 'FAIL' end, n);
  j := public.doc_check_claim(d1);
  r := r || format(E'\n%s the same words aren''t read twice (%s)', case when j ->> 'state' = 'fresh' then 'ok  ' else 'FAIL' end, j ->> 'state');

  -- Whyspace links a doc it finds, and lets go of one that no longer reaches it --------------------------
  perform set_config('role', 'postgres', true);
  update public.decision_doc_checks set said = 'older words' where decision_id = d1;
  perform set_config('role', 'authenticated', true);
  j := public.doc_check_claim(d1);
  n := public.docs_checked(d1, j ->> 'said', jsonb_build_array(
    jsonb_build_object('artifact_id', doc1, 'read_at', now(), 'reaches', true, 'still_says', 'Still says $12 a month'),
    jsonb_build_object('artifact_id', doc2, 'read_at', now(), 'reaches', true, 'still_says', '')
  ));
  select * into l from public.decision_artifacts where decision_id = d1 and artifact_id = doc2;
  r := r || format(E'\n%s a doc Whyspace finds talks about it is linked, following it (%s, %s)',
    case when n = 2 and l.found_by = 'whyspace' and l.out_of_date is null then 'ok  ' else 'FAIL' end, n, l.found_by);
  perform set_config('role', 'postgres', true);
  update public.decision_doc_checks set said = 'older words' where decision_id = d1;
  perform set_config('role', 'authenticated', true);
  j := public.doc_check_claim(d1);
  n := public.docs_checked(d1, j ->> 'said', jsonb_build_array(
    jsonb_build_object('artifact_id', doc1, 'read_at', now(), 'reaches', true, 'still_says', 'Still says $12 a month'),
    jsonb_build_object('artifact_id', doc2, 'read_at', now(), 'reaches', false, 'still_says', '')
  ));
  select count(*) into m from public.decision_artifacts where decision_id = d1 and artifact_id = doc2;
  r := r || format(E'\n%s when it no longer reaches it, the link Whyspace made goes (%s)', case when n = 1 and m = 0 then 'ok  ' else 'FAIL' end, m);

  -- A read that's out of date itself ----------------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  update public.decision_doc_checks set said = 'older words' where decision_id = d1;
  perform set_config('role', 'authenticated', true);
  j := public.doc_check_claim(d1);
  update public.decisions set title = 'Docs test: charge $16 a month, with no free plan' where id = d1;
  n := public.docs_checked(d1, j ->> 'said', jsonb_build_array(
    jsonb_build_object('artifact_id', doc1, 'read_at', now(), 'reaches', true, 'still_says', 'Still says $15 a month')
  ));
  select * into l from public.decision_artifacts where decision_id = d1 and artifact_id = doc1;
  select * into c from public.decision_doc_checks where decision_id = d1;
  select count(*) into m from public.docs_behind(ws) b where b.decision_id = d1;
  r := r || format(E'\n%s words changed during the read: nothing is saved, it lets go, and it''s due again (%s, %s)',
    case when n is null and l.out_of_date = 'Still says $12 a month' and c.held_until is null and m = 1 then 'ok  ' else 'FAIL' end, l.out_of_date, m);
  j := public.doc_check_claim(d1);
  -- Read a minute before its last change.
  n := public.docs_checked(d1, j ->> 'said', jsonb_build_array(
    jsonb_build_object('artifact_id', doc1, 'read_at', now() - interval '1 minute', 'reaches', true, 'still_says', 'Still says $12 a month, read before it changed')
  ));
  select * into l from public.decision_artifacts where decision_id = d1 and artifact_id = doc1;
  select * into c from public.decision_doc_checks where decision_id = d1;
  r := r || format(E'\n%s a doc that changed after it was read is left as it was and read again (%s)',
    case when l.out_of_date = 'Still says $12 a month' and c.again_at is not null and c.said = j ->> 'said' then 'ok  ' else 'FAIL' end, l.out_of_date);

  -- Someone changes a doc that's out of date ----------------------------------------------------------
  perform set_config('role', 'postgres', true);
  update public.decision_doc_checks set again_at = null where decision_id = d1;
  perform set_config('role', 'authenticated', true);
  update public.artifacts set name = 'Docs test: pricing page copy, renamed' where id = doc1;
  select * into c from public.decision_doc_checks where decision_id = d1;
  r := r || format(E'\n%s renaming it reads nothing again (%s)', case when c.again_at is null then 'ok  ' else 'FAIL' end, c.again_at);
  update public.artifacts set body = 'Tally costs $12 a month. Billed yearly.' where id = doc1;
  select * into c from public.decision_doc_checks where decision_id = d1;
  select * into l from public.decision_artifacts where decision_id = d1 and artifact_id = doc1;
  select count(*) into m from public.docs_behind(ws) b where b.decision_id = d1;
  r := r || format(E'\n%s editing its words keeps the card until it''s read again, which is due (%s, %s)',
    case when c.again_at is not null and l.out_of_date is not null and m = 1 then 'ok  ' else 'FAIL' end, l.out_of_date, m);

  -- Update with Bobbin ------------------------------------------------------------------------------------
  select max(number) into n from public.artifact_versions where artifact_id = doc1;
  m := public.doc_fixed(doc1, n - 1, 'Tally costs $16 a month, billed yearly.', 'Follows a decision', array[d1]);
  r := r || format(E'\n%s an update from an older version saves nothing (%s)', case when m is null then 'ok  ' else 'FAIL' end, m);
  perform set_config('role', 'postgres', true);
  update public.decision_doc_checks set again_at = null where decision_id = d1;
  perform set_config('role', 'authenticated', true);
  m := public.doc_fixed(doc1, n, 'Tally costs $16 a month, billed yearly.', 'Updated to follow “Charge $16 a month”', array[d1]);
  select * into av from public.artifact_versions where artifact_id = doc1 order by number desc limit 1;
  select * into l from public.decision_artifacts where decision_id = d1 and artifact_id = doc1;
  select * into c from public.decision_doc_checks where decision_id = d1;
  r := r || format(E'\n%s it saves the next version as Ada, through Bobbin, with its note (v%s, %s)',
    case when m = n + 1 and av.number = m and av.saved_by = ada and av.tool = 'Bobbin'
              and av.note = 'Updated to follow “Charge $16 a month”' and av.body = 'Tally costs $16 a month, billed yearly.' then 'ok  ' else 'FAIL' end, m, av.tool);
  r := r || format(E'\n%s and the card goes, without reading it again (%s, %s)',
    case when l.out_of_date is null and c.again_at is null then 'ok  ' else 'FAIL' end, l.out_of_date, c.again_at);
  insert into public.artifacts (project_id, name, kind, source, body)
  values (whiskr, 'Docs test: another doc', 'doc', 'Whyspace', 'Saved in Whyspace.') returning id into doc2;
  select * into av from public.artifact_versions where artifact_id = doc2;
  r := r || format(E'\n%s the next save after it isn''t marked as Bobbin''s (%s)', case when av.tool is null and av.note is null then 'ok  ' else 'FAIL' end, av.tool);
  perform set_config('request.jwt.claims', as_olive, true);
  begin
    perform public.doc_fixed(doc1, m, 'Olive was here.', 'note', '{}'::uuid[]);
    r := r || E'\nFAIL Olive updated a Whiskr doc';
  exception when others then
    r := r || E'\nok   Olive can''t update a Whiskr doc';
  end;

  -- Undo ----------------------------------------------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  select count(*) into k from private.doc_fixes f
  where f.artifact_id = doc1 and f.decision_id = d1 and f.number = m and f.out_of_date = 'Still says $12 a month';
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s it keeps what it took away, for Undo (%s)', case when k = 1 then 'ok  ' else 'FAIL' end, k);
  begin
    perform public.undo_doc_fix(doc1, m);
    r := r || E'\nFAIL Olive took back an update of a Whiskr doc';
  exception when others then
    r := r || E'\nok   Olive can''t take back an update of a Whiskr doc';
  end;
  perform set_config('request.jwt.claims', as_ada, true);
  k := public.undo_doc_fix(doc1, m);
  select * into av from public.artifact_versions where artifact_id = doc1 order by number desc limit 1;
  select * into l from public.decision_artifacts where decision_id = d1 and artifact_id = doc1;
  r := r || format(E'\n%s Undo puts the words back as the next version, by Ada, not Bobbin (v%s, %s)',
    case when k = m + 1 and av.number = k and av.saved_by = ada and av.tool is null
              and av.note = 'Took back Bobbin’s update' and av.body = 'Tally costs $12 a month. Billed yearly.' then 'ok  ' else 'FAIL' end, k, av.body);
  r := r || format(E'\n%s and the card comes back (%s)', case when l.out_of_date = 'Still says $12 a month' then 'ok  ' else 'FAIL' end, l.out_of_date);
  k := public.undo_doc_fix(doc1, m);
  r := r || format(E'\n%s Undo again changes nothing, since Bobbin''s update isn''t the newest version (%s)', case when k is null then 'ok  ' else 'FAIL' end, k);

  -- After Bobbin's update, someone's edit is read again ----------------------------------------------------
  select max(number) into n from public.artifact_versions where artifact_id = doc1;
  m := public.doc_fixed(doc1, n, 'Tally costs $16 a month, billed yearly.', 'Updated to follow “Charge $16 a month”', array[d1]);
  perform set_config('role', 'postgres', true);
  update public.decision_doc_checks set again_at = null where decision_id = d1;
  perform set_config('role', 'authenticated', true);
  update public.artifacts set body = 'Tally costs $16 a month, billed yearly. There''s no free plan.' where id = doc1;
  select * into c from public.decision_doc_checks where decision_id = d1;
  k := public.undo_doc_fix(doc1, m);
  r := r || format(E'\n%s editing a doc Bobbin updated reads it against those decisions again, and ends Undo (%s, %s)',
    case when c.again_at is not null and k is null then 'ok  ' else 'FAIL' end, c.again_at, k);
  j := public.doc_check_claim(d1);
  n := public.docs_checked(d1, j ->> 'said', jsonb_build_array(
    jsonb_build_object('artifact_id', doc1, 'read_at', now(), 'reaches', true, 'still_says', '')
  ));
  perform set_config('role', 'postgres', true);
  select count(*) into k from private.doc_fixes f where f.artifact_id = doc1;
  perform set_config('role', 'authenticated', true);
  select * into l from public.decision_artifacts where decision_id = d1 and artifact_id = doc1;
  r := r || format(E'\n%s once that read is in, it follows and nothing is kept for Undo (%s, %s)',
    case when n = 1 and l.out_of_date is null and k = 0 then 'ok  ' else 'FAIL' end, l.out_of_date, k);

  -- With AI off, an edit takes the card away at once ------------------------------------------------------
  perform set_config('role', 'postgres', true);
  update public.decision_artifacts set out_of_date = 'Still says $15 a month' where decision_id = d1 and artifact_id = doc1;
  perform set_config('role', 'authenticated', true);
  select max(number) into n from public.artifact_versions where artifact_id = doc1;
  m := public.doc_fixed(doc1, n, 'Tally costs $16 a month, billed every year.', 'Updated', array[d1]);
  perform set_config('role', 'postgres', true);
  update public.decision_artifacts set out_of_date = 'Still says $15 a month' where decision_id = d1 and artifact_id = doc1;
  update public.workspaces set ai_on = false where id = ws;
  perform set_config('role', 'authenticated', true);
  update public.artifacts set body = 'Tally costs $16 a month, billed every single year.' where id = doc1;
  select * into l from public.decision_artifacts where decision_id = d1 and artifact_id = doc1;
  perform set_config('role', 'postgres', true);
  select count(*) into k from private.doc_fixes f where f.artifact_id = doc1;
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s with AI off, editing it takes the card away at once, and Undo with it (%s, %s)',
    case when l.out_of_date is null and k = 0 then 'ok  ' else 'FAIL' end, l.out_of_date, k);

  raise exception E'Docs follow decisions checks (everything rolls back):%', r;
end;
$$;
