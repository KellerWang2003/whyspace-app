-- Checks for members confirming decisions whose author left (migration
-- members_confirm_when_the_author_left). Paste into the Supabase SQL editor and run it on a
-- database with the seed, like the other checks. It makes up people inside one transaction, tries
-- what should and shouldn't work once one of them leaves, then throws an error on purpose so
-- everything rolls back. Every line in the error message should start with "ok".
--
-- The people: Ada and Cy are members and stay. Ben is a member and leaves. Lim has limited
-- access to Whiskr only.

do $$
declare
  r text := '';
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  a_uid uuid := gen_random_uuid();
  b_uid uuid := gen_random_uuid();
  c_uid uuid := gen_random_uuid();
  l_uid uuid := gen_random_uuid();
  ada uuid;
  ben uuid;
  cy uuid;
  lim uuid;
  g1 uuid;   -- Ben's guess, no why yet
  g2 uuid;   -- Ben's guess, with his why
  g3 uuid;   -- Ben's guess that Lim tries, then that waits for Ben when he's back
  q1 uuid;   -- Ben's open question
  q2 uuid;   -- another open question of Ben's
  c1 uuid;   -- Ben's confirmed decision, with his why
  c2 uuid;   -- Ben's confirmed decision, no why
  w1 uuid;   -- Ben's guess, withdrawn
  gc uuid;   -- Cy's guess
  ga uuid;   -- Ada's own guess
  n int;
  b boolean;
  d public.decisions;
begin
  -- Made-up accounts and profiles, only inside this transaction.
  insert into auth.users (id, email, aud, role) values
    (a_uid, 'confirm.ada@test.example', 'authenticated', 'authenticated'),
    (b_uid, 'confirm.ben@test.example', 'authenticated', 'authenticated'),
    (c_uid, 'confirm.cy@test.example', 'authenticated', 'authenticated'),
    (l_uid, 'confirm.lim@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (a_uid, 'Ada Stays', 'confirm.ada@test.example')
    returning id into ada;
  insert into public.profiles (user_id, name, email) values (b_uid, 'Ben Leaves', 'confirm.ben@test.example')
    returning id into ben;
  insert into public.profiles (user_id, name, email) values (c_uid, 'Cy Stays', 'confirm.cy@test.example')
    returning id into cy;
  insert into public.profiles (user_id, name, email) values (l_uid, 'Lim Limited', 'confirm.lim@test.example')
    returning id into lim;
  perform private.add_to_workspace(ws, ada, false);
  perform private.add_to_workspace(ws, ben, false);
  perform private.add_to_workspace(ws, cy, false);
  -- Put straight into Whiskr, Lim joins the workspace with limited access.
  insert into public.project_members (project_id, profile_id) values (whiskr, lim);

  insert into public.decisions (project_id, title, why, state, author_id)
    values (whiskr, 'Confirm test: Ben guess one', null, 'inferred', ben) returning id into g1;
  insert into public.decisions (project_id, title, why, state, author_id)
    values (whiskr, 'Confirm test: Ben guess two', 'Ben''s why.', 'inferred', ben) returning id into g2;
  insert into public.decisions (project_id, title, why, state, author_id)
    values (whiskr, 'Confirm test: Ben guess three', 'Ben''s why.', 'inferred', ben) returning id into g3;
  insert into public.decisions (project_id, title, why, state, author_id)
    values (whiskr, 'Confirm test: Which poster size?', null, 'open', ben) returning id into q1;
  insert into public.decisions (project_id, title, why, state, author_id)
    values (whiskr, 'Confirm test: Which font?', null, 'open', ben) returning id into q2;
  insert into public.decisions (project_id, title, why, state, author_id)
    values (whiskr, 'Confirm test: Ben confirmed one', 'Ben''s why.', 'confirmed', ben) returning id into c1;
  insert into public.decisions (project_id, title, why, state, author_id)
    values (whiskr, 'Confirm test: Ben confirmed two', null, 'confirmed', ben) returning id into c2;
  insert into public.decisions (project_id, title, why, state, author_id, withdrawn_at)
    values (whiskr, 'Confirm test: Ben withdrew it', null, 'inferred', ben, now()) returning id into w1;
  insert into public.decisions (project_id, title, why, state, author_id)
    values (whiskr, 'Confirm test: Cy guess', 'Cy''s why.', 'inferred', cy) returning id into gc;
  insert into public.decisions (project_id, title, why, state, author_id)
    values (whiskr, 'Confirm test: Ada guess', null, 'inferred', ada) returning id into ga;

  -- Ben leaves.
  perform private.take_out_of_workspace(ws, ben);

  -- Ada, a member.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a_uid, 'role', 'authenticated')::text, true);

  update public.decisions set state = 'confirmed', why = 'Ada knows why.' where id = g1;
  get diagnostics n = row_count;
  select * into d from public.decisions where id = g1;
  r := r || format(E'\n%s Ada confirms Ben''s guess with the why it was missing',
    case when n = 1 and d.state = 'confirmed' and d.why = 'Ada knows why.' then 'ok  ' else 'FAIL' end);
  r := r || format(E'\n%s it says Ada confirmed it, and stays Ben''s',
    case when d.confirmed_by = ada and d.confirmed_at is not null and d.author_id = ben then 'ok  ' else 'FAIL' end);

  begin
    update public.decisions set title = 'Ada rewords it' where id = g2;
    b := false;
  exception when insufficient_privilege then b := true;
  end;
  r := r || format(E'\n%s Ada can''t reword Ben''s guess', case when b then 'ok  ' else 'FAIL' end);

  begin
    update public.decisions set why = 'Ada''s own reason.' where id = g2;
    b := false;
  exception when insufficient_privilege then b := true;
  end;
  r := r || format(E'\n%s nor change the why he gave', case when b then 'ok  ' else 'FAIL' end);

  update public.decisions set state = 'confirmed' where id = g2;
  get diagnostics n = row_count;
  select * into d from public.decisions where id = g2;
  r := r || format(E'\n%s Ada confirms Ben''s guess that has a why, which stays his',
    case when n = 1 and d.state = 'confirmed' and d.why = 'Ben''s why.' and d.confirmed_by = ada then 'ok  ' else 'FAIL' end);

  update public.decisions set title = 'A2 posters', state = 'confirmed' where id = q1;
  get diagnostics n = row_count;
  select * into d from public.decisions where id = q1;
  r := r || format(E'\n%s Ada decides Ben''s open question: her answer is the decision, confirmed',
    case when n = 1 and d.title = 'A2 posters' and d.state = 'confirmed' and d.confirmed_by = ada then 'ok  ' else 'FAIL' end);

  begin
    update public.decisions set title = 'Rewording the question' where id = q2;
    b := false;
  exception when insufficient_privilege then b := true;
  end;
  r := r || format(E'\n%s Ada can''t reword Ben''s open question without deciding it', case when b then 'ok  ' else 'FAIL' end);

  begin
    update public.decisions set withdrawn_at = now() where id = c1;
    b := false;
  exception when insufficient_privilege then b := true;
  end;
  r := r || format(E'\n%s Ada can''t withdraw Ben''s decision', case when b then 'ok  ' else 'FAIL' end);

  begin
    update public.decisions set state = 'inferred' where id = c1;
    b := false;
  exception when insufficient_privilege then b := true;
  end;
  r := r || format(E'\n%s nor turn it back into a guess', case when b then 'ok  ' else 'FAIL' end);

  begin
    update public.decisions set decide_by = current_date where id = q2;
    b := false;
  exception when insufficient_privilege then b := true;
  end;
  r := r || format(E'\n%s nor give his open question a date', case when b then 'ok  ' else 'FAIL' end);

  begin
    update public.decisions set author_id = ada where id = c1;
    b := false;
  exception when insufficient_privilege then b := true;
  end;
  r := r || format(E'\n%s nor make his decision hers', case when b then 'ok  ' else 'FAIL' end);

  update public.decisions set why = 'Now it has one.' where id = c2;
  get diagnostics n = row_count;
  select * into d from public.decisions where id = c2;
  r := r || format(E'\n%s Ada adds the why Ben''s confirmed decision was missing',
    case when n = 1 and d.why = 'Now it has one.' and d.confirmed_by = ben then 'ok  ' else 'FAIL' end);

  update public.decisions set state = 'confirmed' where id = w1;
  get diagnostics n = row_count;
  r := r || format(E'\n%s a guess Ben withdrew stays withdrawn: Ada confirms nothing (%s)',
    case when n = 0 then 'ok  ' else 'FAIL' end, n);

  update public.decisions set state = 'confirmed' where id = gc;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Cy is still here, so Ada can''t confirm his guess (%s)',
    case when n = 0 then 'ok  ' else 'FAIL' end, n);

  update public.decisions set title = 'Confirm test: Ada''s, reworded', state = 'confirmed' where id = ga;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Ada still changes and confirms her own as before', case when n = 1 then 'ok  ' else 'FAIL' end);

  -- Lim, with limited access to Whiskr.
  perform set_config('request.jwt.claims', json_build_object('sub', l_uid, 'role', 'authenticated')::text, true);
  update public.decisions set state = 'confirmed' where id = g3;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Lim, with limited access, can''t confirm Ben''s guess (%s)',
    case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Cy, on his own guess.
  perform set_config('request.jwt.claims', json_build_object('sub', c_uid, 'role', 'authenticated')::text, true);
  update public.decisions set state = 'confirmed' where id = gc;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Cy confirms his own guess', case when n = 1 then 'ok  ' else 'FAIL' end);

  -- Ben comes back: his guesses wait for him again.
  perform set_config('role', 'none', true);
  perform private.add_to_workspace(ws, ben, false);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a_uid, 'role', 'authenticated')::text, true);
  update public.decisions set state = 'confirmed' where id = g3;
  get diagnostics n = row_count;
  r := r || format(E'\n%s once Ben is back, his guess is his to confirm again (%s)',
    case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  raise exception E'Members confirm when the author left: rolled back on purpose. Results:%', r;
end;
$$;
