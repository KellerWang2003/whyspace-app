-- Checks for context docs (the migration context_docs): who reads and changes the doc at the top of
-- a thread or a project, how people's edits and Whyspace's rewrites take turns, and that every
-- version is kept. Paste into the Supabase SQL editor and run it on a database with the seed, after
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
  app uuid;
  brand uuid;
  interviews uuid;
  as_tester text;
  as_outsider text;
  as_keller text;
  as_tool text;
  doc uuid;
  j jsonb;
  n int;
  m int;
  b boolean;
  v text;
  at1 timestamptz;
begin
  select id into app from public.threads where project_id = whiskr and name = 'App';
  select id into brand from public.threads where project_id = whiskr and name = 'Brand';
  select id into interviews from public.threads where project_id = recall and name = 'Interviews';
  select owner_id into keller from public.workspaces where id = ws;

  -- Made-up accounts, only inside this transaction. The owner gets a sign-in if the seed's has none.
  insert into auth.users (id, email) values
    (t_uid, 'context.tester@test.example'), (x_uid, 'context.outsider@test.example');
  insert into public.profiles (user_id, name, email) values (t_uid, 'Context tester', 'context.tester@test.example')
    returning id into t_profile;
  insert into public.profiles (user_id, name, email) values (x_uid, 'Context outsider', 'context.outsider@test.example');
  insert into public.project_members (project_id, profile_id) values (whiskr, t_profile);
  select user_id into k_uid from public.profiles where id = keller;
  if k_uid is null then
    k_uid := gen_random_uuid();
    insert into auth.users (id, email, email_confirmed_at) values (k_uid, 'keller.owner@test.example', now());
    update public.profiles set user_id = k_uid where id = keller;
  end if;

  -- The seed may already have context docs. These checks start from none, in this transaction.
  delete from public.context_docs where project_id in (whiskr, recall);

  as_tester := json_build_object('sub', t_uid, 'role', 'authenticated')::text;
  as_outsider := json_build_object('sub', x_uid, 'role', 'authenticated')::text;
  as_keller := json_build_object('sub', k_uid, 'role', 'authenticated')::text;
  as_tool := json_build_object('sub', t_uid, 'role', 'authenticated', 'client_id', gen_random_uuid())::text;

  -- These checks save Bobbin's work, so the request carries the proof the duet Edge Function sends
  -- (only_bobbin_saves_bobbins_work). only_bobbin_saves_check.sql tries the steps without one.
  insert into private.duet_proofs (id, user_id)
    select '0b0bb1e5-0000-4000-8000-000000000001', u.id from auth.users u;
  perform set_config('request.headers', '{"x-whyspace-proof":"0b0bb1e5-0000-4000-8000-000000000001"}', true);

  perform set_config('role', 'authenticated', true);

  -- People write it ------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_tester, true);
  n := public.save_context(whiskr, app, E'The app teaches cats to swipe.\r\nIt''s in testing.  ', 0);
  select body into v from public.context_docs where project_id = whiskr and thread_id = app;
  r := r || format(E'\n%s someone with limited access writes the first version of a thread''s doc (v%s)',
    case when n = 1 and v = E'The app teaches cats to swipe.\nIt''s in testing.' then 'ok  ' else 'FAIL' end, n);
  n := public.save_context(whiskr, app, E'The app teaches cats to swipe.\nIt''s in testing.', 1);
  select count(*) into m from public.context_versions vv join public.context_docs d on d.id = vv.doc_id
  where d.project_id = whiskr and d.thread_id = app;
  r := r || format(E'\n%s the same words make no new version (v%s, %s versions)', case when n = 1 and m = 1 then 'ok  ' else 'FAIL' end, n, m);

  n := public.save_context(whiskr, null, 'Whiskr is an app that teaches cats to use a phone.', 0);
  m := public.save_context(whiskr, null, 'Whiskr teaches cats to use a phone.', 1);
  select count(*) into n from public.context_docs where project_id = whiskr and thread_id is null;
  r := r || format(E'\n%s the project has one doc of its own, with no thread (%s docs, v%s)', case when n = 1 and m = 2 then 'ok  ' else 'FAIL' end, n, m);
  select string_agg(vv.number || ':' || (vv.written_by = t_profile)::text || ':' || vv.by_whyspace::text, ',' order by vv.number) into v
  from public.context_versions vv join public.context_docs d on d.id = vv.doc_id
  where d.project_id = whiskr and d.thread_id is null;
  r := r || format(E'\n%s every version is kept with who wrote it (%s)', case when v = '1:true:false,2:true:false' then 'ok  ' else 'FAIL' end, v);

  begin
    perform public.save_context(whiskr, interviews, 'Not this one.', 0);
    r := r || E'\nFAIL a doc was written for a thread of another project';
  exception when others then
    r := r || format(E'\n%s a thread''s doc goes in its own project only (%s)', case when sqlstate in ('22023', '42501') then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.save_context(whiskr, app, '    ', 1);
    r := r || E'\nFAIL an empty doc was saved';
  exception when others then
    r := r || format(E'\n%s an empty doc isn''t saved (%s)', case when sqlstate = '22023' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.save_context(whiskr, app, repeat('Cats. ', 400), 1);
    r := r || E'\nFAIL a doc over 2,000 characters was saved';
  exception when others then
    r := r || format(E'\n%s a doc stays under 2,000 characters (%s)', case when sqlstate = '22023' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.save_context(whiskr, app, 'Back to the start.', 1, 9);
    r := r || E'\nFAIL a version that isn''t there was brought back';
  exception when others then
    r := r || format(E'\n%s only a version that''s there can be brought back (%s)', case when sqlstate = '22023' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  -- Two people at once ---------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_keller, true);
  n := public.save_context(whiskr, app, 'The app teaches cats to swipe. Keller''s words.', 1);
  perform set_config('request.jwt.claims', as_tester, true);
  begin
    perform public.save_context(whiskr, app, 'The app teaches cats to swipe. The tester''s words.', 1);
    r := r || E'\nFAIL an edit wrote over a teammate''s newer version';
  exception when others then
    r := r || format(E'\n%s an edit started before a teammate''s newer version isn''t saved (%s %s)', case when sqlstate = 'PT409' then 'ok  ' else 'FAIL' end, sqlstate, sqlerrm);
  end;
  n := public.save_context(whiskr, app, 'The app teaches cats to swipe. The tester''s words.', 2);
  select body into v from public.context_docs where project_id = whiskr and thread_id = app;
  r := r || format(E'\n%s keeping theirs on top saves it as the next version (v%s)', case when n = 3 and v like '%tester''s words.' then 'ok  ' else 'FAIL' end, n);

  -- Whyspace writes it ----------------------------------------------------------------------
  j := public.context_claim(whiskr, app);
  doc := (j ->> 'doc_id')::uuid;
  r := r || format(E'\n%s a rewrite starts from the newest version (%s)',
    case when (j ->> 'busy')::boolean = false and (j ->> 'number')::int = 3 and j ->> 'body' like '%tester''s words.' and j ->> 'covers_at' is null then 'ok  ' else 'FAIL' end, j);
  perform set_config('request.jwt.claims', as_keller, true);
  j := public.context_claim(whiskr, app);
  r := r || format(E'\n%s a second rewrite waits while the first one runs (%s)', case when (j ->> 'busy')::boolean then 'ok  ' else 'FAIL' end, j);
  perform set_config('request.jwt.claims', as_tester, true);
  at1 := now() - interval '1 minute';
  n := public.context_written(doc, 3, 'The app teaches cats to swipe. The tester''s words. It now has a moving dot.', at1, '1 new decision');
  select d.by_whyspace and d.writing_until is null and d.covers_at = at1 and d.number = 4 into b from public.context_docs d where d.id = doc;
  r := r || format(E'\n%s Whyspace''s rewrite is saved as the next version and the doc is free again (v%s)', case when n = 4 and b then 'ok  ' else 'FAIL' end, n);
  select vv.by_whyspace and vv.written_by = t_profile and vv.note = '1 new decision' and vv.covers_at = at1 into b
  from public.context_versions vv where vv.doc_id = doc and vv.number = 4;
  r := r || format(E'\n%s it''s marked as Whyspace''s, under the sign-in that asked, with what it was after', case when b then 'ok  ' else 'FAIL' end);

  j := public.context_claim(whiskr, app);
  n := public.context_written(doc, 4, 'The app teaches cats to swipe. The tester''s words. It now has a moving dot.', now() - interval '30 seconds', null);
  select count(*) into m from public.context_versions where doc_id = doc;
  select d.covers_at = now() - interval '30 seconds' and d.writing_until is null into b from public.context_docs d where d.id = doc;
  r := r || format(E'\n%s a rewrite with the same words makes no new version, and the doc covers more (v%s, %s versions)', case when n = 4 and m = 4 and b then 'ok  ' else 'FAIL' end, n, m);
  j := public.context_claim(whiskr, null);
  n := public.context_written((j ->> 'doc_id')::uuid, 2, 'Whiskr teaches cats to use a phone.', now() + interval '1 day', null);
  select d.covers_at = now() into b from public.context_docs d where d.id = (j ->> 'doc_id')::uuid;
  r := r || format(E'\n%s a doc never covers past now (v%s)', case when n = 2 and b then 'ok  ' else 'FAIL' end, n);

  j := public.context_claim(whiskr, app);
  perform set_config('request.jwt.claims', as_keller, true);
  n := public.save_context(whiskr, app, 'Keller rewrote it while Whyspace was writing.', 4);
  perform set_config('request.jwt.claims', as_tester, true);
  n := public.context_written(doc, 4, 'Whyspace''s late rewrite.', now(), null);
  select d.body = 'Keller rewrote it while Whyspace was writing.' and d.writing_until is null into b from public.context_docs d where d.id = doc;
  r := r || format(E'\n%s a rewrite that started before someone''s edit isn''t saved, and the doc is free again (%s)', case when n is null and b then 'ok  ' else 'FAIL' end, coalesce(n::text, 'null'));

  j := public.context_claim(whiskr, app);
  perform public.context_release(doc);
  j := public.context_claim(whiskr, app);
  r := r || format(E'\n%s a rewrite that couldn''t finish lets go of the doc (%s)', case when (j ->> 'busy')::boolean = false then 'ok  ' else 'FAIL' end, j);
  perform public.context_release(doc);

  -- An edit of an older version covers only what that version did, so Whyspace writes the rest back in.
  j := public.context_claim(whiskr, app);
  n := public.context_written(doc, 5, 'Whyspace added the end card.', now() - interval '10 seconds', '1 new decision');
  select covers_at into at1 from public.context_versions where doc_id = doc and number = 5;
  n := public.save_context(whiskr, app, 'The tester''s edit of version 5.', 5);
  select d.covers_at = at1 and d.covers_at < (select covers_at from public.context_versions where doc_id = doc and number = 6) into b
  from public.context_docs d where d.id = doc;
  r := r || format(E'\n%s an edit started before Whyspace''s newer rewrite is saved and covers only what its version did (v%s)', case when n = 7 and b then 'ok  ' else 'FAIL' end, n);
  n := public.save_context(whiskr, app, 'The app teaches cats to swipe. The tester''s words.', 7, 3);
  select vv.restored_from = 3 and not vv.by_whyspace into b from public.context_versions vv where vv.doc_id = doc and vv.number = 8;
  r := r || format(E'\n%s bringing back an older version saves it as the next one and notes which (v%s)', case when n = 8 and b then 'ok  ' else 'FAIL' end, n);

  -- Who sees it ----------------------------------------------------------------------------
  select count(*) into n from public.context_docs where project_id = whiskr;
  select count(*) into m from public.context_versions where project_id = whiskr;
  r := r || format(E'\n%s everyone in the project reads its docs and every version (%s docs, %s versions)', case when n = 2 and m = 10 then 'ok  ' else 'FAIL' end, n, m);

  perform set_config('request.jwt.claims', as_keller, true);
  n := public.save_context(recall, interviews, 'Six interviews about how people remember things.', 0);
  perform set_config('request.jwt.claims', as_tester, true);
  select count(*) into n from public.context_docs where project_id = recall;
  select count(*) into m from public.context_versions where project_id = recall;
  r := r || format(E'\n%s someone with limited access never reads another project''s docs (%s, %s)', case when n = 0 and m = 0 then 'ok  ' else 'FAIL' end, n, m);
  begin
    perform public.save_context(recall, interviews, 'Not theirs.', 1);
    r := r || E'\nFAIL someone changed the doc of a project they aren''t in';
  exception when others then
    r := r || format(E'\n%s nobody changes the doc of a project they aren''t in (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.context_claim(recall, interviews);
    r := r || E'\nFAIL someone started a rewrite in a project they aren''t in';
  exception when others then
    r := r || format(E'\n%s nobody starts a rewrite in a project they aren''t in (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  perform set_config('request.jwt.claims', as_outsider, true);
  select count(*) into n from public.context_docs;
  select count(*) into m from public.context_versions;
  r := r || format(E'\n%s someone outside the workspace reads none of it (%s, %s)', case when n = 0 and m = 0 then 'ok  ' else 'FAIL' end, n, m);
  begin
    perform public.save_context(whiskr, null, 'Outsider''s words.', 2);
    r := r || E'\nFAIL someone outside the workspace changed a doc';
  exception when others then
    r := r || format(E'\n%s someone outside the workspace can''t change one (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  perform set_config('request.jwt.claims', as_tool, true);
  select count(*) into n from public.context_docs;
  r := r || format(E'\n%s an AI tool''s sign-in reads no context doc directly (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.save_context(whiskr, app, 'A tool''s words.', 8);
    r := r || E'\nFAIL an AI tool''s sign-in changed a context doc';
  exception when others then
    r := r || format(E'\n%s nor changes one (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  perform set_config('request.jwt.claims', as_tester, true);
  begin
    update public.context_docs set body = 'Straight in.' where project_id = whiskr;
    r := r || E'\nFAIL a doc was changed without its functions';
  exception when others then
    r := r || format(E'\n%s a doc only changes through its functions (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    insert into public.context_versions (doc_id, project_id, number, body) values (doc, whiskr, 99, 'Straight in.');
    r := r || E'\nFAIL a version was added without its functions';
  exception when others then
    r := r || format(E'\n%s and so does its list of versions (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    delete from public.context_versions where doc_id = doc;
    r := r || E'\nFAIL a version was deleted';
  exception when others then
    r := r || format(E'\n%s nobody deletes a version (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;

  -- Archived -------------------------------------------------------------------------------
  perform set_config('role', 'none', true);
  update public.threads set archived_at = now() where id = brand;
  perform set_config('role', 'authenticated', true);
  begin
    perform public.save_context(whiskr, brand, 'Brand words.', 0);
    r := r || E'\nFAIL an archived thread''s doc was changed';
  exception when others then
    r := r || format(E'\n%s an archived thread''s doc stays as it is (%s)', case when sqlstate = '22023' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.context_claim(whiskr, brand);
    r := r || E'\nFAIL Whyspace started rewriting an archived thread''s doc';
  exception when others then
    r := r || format(E'\n%s and Whyspace doesn''t rewrite it (%s)', case when sqlstate = '22023' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('role', 'none', true);
  update public.projects set archived_at = now() where id = whiskr;
  perform set_config('role', 'authenticated', true);
  begin
    perform public.save_context(whiskr, null, 'Project words.', 2);
    r := r || E'\nFAIL an archived project''s doc was changed';
  exception when others then
    r := r || format(E'\n%s an archived project''s docs stay as they are (%s)', case when sqlstate = '22023' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  select count(*) into n from public.context_docs where project_id = whiskr;
  r := r || format(E'\n%s and can still be read (%s docs)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  raise exception E'Context doc checks (all rolled back):%', r;
end;
$$;
