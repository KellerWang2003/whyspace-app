-- Access rule checks.
-- Paste into the Supabase SQL editor and run it on a database with the seed.
-- It makes up three people inside one transaction (a Whiskr member, a Recall
-- member and someone in no project), tries what each should and shouldn't be
-- able to do, then throws an error on purpose so everything rolls back.
-- Read the results in that error message: every line should start with "ok".

do $$
declare
  r text := '';
  w_uid uuid := gen_random_uuid();  -- signs in as a Whiskr member
  c_uid uuid := gen_random_uuid();  -- signs in as a Recall member
  x_uid uuid := gen_random_uuid();  -- signs in, but is in no project
  w_profile uuid;
  c_profile uuid;
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  whiskr_n int := (select count(*) from public.decisions d join public.projects p on p.id = d.project_id where p.name = 'Whiskr');
  recall_n int := (select count(*) from public.decisions d join public.projects p on p.id = d.project_id where p.name = 'Recall');
  trevor_decision uuid := (
    select d.id from public.decisions d join public.profiles p on p.id = d.author_id
    where p.email = 'trevor@whiskr.example' order by d.decided_at limit 1
  );
  whiskr_brand uuid := (
    select t.id from public.threads t join public.projects p on p.id = t.project_id
    where p.name = 'Whiskr' and t.name = 'Brand'
  );
  my_decision uuid;
  my_invite uuid;
  n int;
  v text;
  ok boolean;
begin
  -- Made-up accounts and profiles, only inside this transaction.
  insert into auth.users (id, email, aud, role) values
    (w_uid, 'rls.whiskr@test.example', 'authenticated', 'authenticated'),
    (c_uid, 'rls.recall@test.example', 'authenticated', 'authenticated'),
    (x_uid, 'rls.stranger@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (w_uid, 'Whiskr tester', 'rls.whiskr@test.example')
    returning id into w_profile;
  insert into public.profiles (user_id, name, email) values (c_uid, 'Recall tester', 'rls.recall@test.example')
    returning id into c_profile;
  insert into public.project_members (project_id, profile_id) values (whiskr, w_profile), (recall, c_profile);

  -- Signed out -----------------------------------------------------------------
  perform set_config('role', 'anon', true);
  select count(*) into n from public.decisions;
  r := r || format(E'\n%s signed out: sees no decisions (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.profiles;
  r := r || format(E'\n%s signed out: sees no people (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.invite_preview('ANY-CODE');
    r := r || E'\nFAIL signed out: can look up invite codes';
  exception when others then
    r := r || E'\nok   signed out: can''t look up invite codes (only the join function can)';
  end;
  perform set_config('role', 'none', true);

  -- Signed in, but in no project ----------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', x_uid, 'role', 'authenticated')::text, true);
  select count(*) into n from public.decisions;
  r := r || format(E'\n%s outsider: sees no decisions (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.projects;
  r := r || format(E'\n%s outsider: sees no projects (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.decisions (project_id, title, why) values (whiskr, 'Outsider decision', 'Testing.');
    r := r || E'\nFAIL outsider: logged a decision in Whiskr';
  exception when others then
    r := r || E'\nok   outsider: can''t log a decision in Whiskr';
  end;
  perform set_config('role', 'none', true);

  -- A Whiskr member ------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', w_uid, 'role', 'authenticated')::text, true);
  select count(*) into n from public.decisions;
  r := r || format(E'\n%s Whiskr member: sees Whiskr''s %s decisions and none of Recall''s (saw %s)',
    case when n = whiskr_n then 'ok  ' else 'FAIL' end, whiskr_n, n);
  select string_agg(name, ', ' order by name) into v from public.projects;
  r := r || format(E'\n%s Whiskr member: sees only Whiskr (saw %s)', case when v = 'Whiskr' then 'ok  ' else 'FAIL' end, v);
  -- Recall's people are in the same workspace, so they show up in Members (Nov 16).
  select count(*) into n from public.profiles where email like '%@studio.example';
  r := r || format(E'\n%s Whiskr member: sees the workspace''s Recall people too (saw %s of 2)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.decisions (project_id, thread_id, title, why)
    values (whiskr, (select id from public.threads where project_id = whiskr and name = 'Marketing'),
      'Test decision', 'Checking the rules.')
    returning id into my_decision;
    select author_id = w_profile into ok from public.decisions where id = my_decision;
    r := r || format(E'\n%s Whiskr member: logs a decision, written as themselves', case when ok then 'ok  ' else 'FAIL' end);
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t log a decision (' || sqlerrm || ')';
  end;
  begin
    insert into public.decisions (project_id, title, why, author_id)
    values (whiskr, 'Pretending to be Trevor', 'Testing.', (select author_id from public.decisions where id = trevor_decision));
    r := r || E'\nFAIL Whiskr member: logged a decision as Trevor';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t log a decision as someone else';
  end;
  begin
    insert into public.decisions (project_id, title) values (whiskr, 'A decision with no why yet');
    r := r || E'\nok   Whiskr member: logs a confirmed decision before its why';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t log a confirmed decision without a why (' || sqlerrm || ')';
  end;
  update public.decisions set title = 'Changed by someone else' where id = trevor_decision;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: can''t edit Trevor''s decision (%s rows changed)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  delete from public.decisions where id = trevor_decision;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: can''t delete Trevor''s decision (%s rows deleted)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  update public.decisions set why = 'Checking the rules, edited.' where id = my_decision;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: can edit their own decision (%s row changed)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    select invite_id into my_invite
    from public.create_workspace_invite((select workspace_id from public.projects where id = whiskr), 'new.teammate@test.example', whiskr);
    select count(*) into n from public.invites where id = my_invite and email = 'new.teammate@test.example';
    r := r || format(E'\n%s Whiskr member: invites someone to Whiskr, and the code only goes out by email (%s invite)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t invite (' || sqlerrm || ')';
  end;
  begin
    perform public.issue_invite_code(my_invite);
    r := r || E'\nFAIL Whiskr member: got an invite''s code';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t get an invite''s code (server only)';
  end;
  begin
    insert into public.invites (workspace_id, project_id, email, code_hash, invited_by)
    values ((select workspace_id from public.projects where id = whiskr), whiskr, 'own.code@test.example', repeat('a', 64), w_profile);
    r := r || E'\nFAIL Whiskr member: wrote an invite with a code of their own';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t write an invite with a code of their own';
  end;
  begin
    perform public.accept_invite('ANY-CODE', w_uid, 'Someone');
    r := r || E'\nFAIL Whiskr member: called accept_invite directly';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t accept invites directly (server only)';
  end;
  -- Files: up to three on your own decision, none on someone else's
  begin
    insert into storage.objects (bucket_id, name, owner_id) values
      ('decision-files', whiskr || '/' || my_decision || '/one.png', w_uid::text),
      ('decision-files', whiskr || '/' || my_decision || '/two.png', w_uid::text),
      ('decision-files', whiskr || '/' || my_decision || '/three.png', w_uid::text);
    r := r || E'\nok   Whiskr member: attaches three files to their decision';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t attach three files (' || sqlerrm || ')';
  end;
  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values ('decision-files', whiskr || '/' || my_decision || '/four.png', w_uid::text);
    r := r || E'\nFAIL Whiskr member: attached a fourth file';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t attach a fourth file';
  end;
  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values ('decision-files', whiskr || '/' || trevor_decision || '/sneaky.png', w_uid::text);
    r := r || E'\nFAIL Whiskr member: attached a file to Trevor''s decision';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t attach files to someone else''s decision';
  end;
  perform set_config('role', 'none', true);

  -- A Recall member -------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c_uid, 'role', 'authenticated')::text, true);
  select count(*) into n from public.decisions;
  r := r || format(E'\n%s Recall member: sees Recall''s %s decisions and none of Whiskr''s (saw %s)',
    case when n = recall_n then 'ok  ' else 'FAIL' end, recall_n, n);
  select count(*) into n from storage.objects where bucket_id = 'decision-files';
  r := r || format(E'\n%s Recall member: can''t see Whiskr''s files (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.decisions (project_id, title, why) values (whiskr, 'Sneaking into Whiskr', 'Testing.');
    r := r || E'\nFAIL Recall member: logged a decision in Whiskr';
  exception when others then
    r := r || E'\nok   Recall member: can''t log a decision in Whiskr';
  end;
  begin
    perform public.create_workspace_invite((select workspace_id from public.projects where id = recall), 'friend@test.example', whiskr);
    r := r || E'\nFAIL Recall member: invited someone to Whiskr';
  exception when others then
    r := r || E'\nok   Recall member: can''t invite people to Whiskr';
  end;
  begin
    insert into public.decisions (project_id, thread_id, title, why)
    values (recall, whiskr_brand, 'Wrong thread', 'Testing.');
    r := r || E'\nFAIL Recall member: put a Recall decision in a Whiskr thread';
  exception when others then
    r := r || E'\nok   Recall member: can''t put a decision in another project''s thread';
  end;
  perform set_config('role', 'none', true);

  raise exception E'Access rule checks (all rolled back):%', r;
end;
$$;
