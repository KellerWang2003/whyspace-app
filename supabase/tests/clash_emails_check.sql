-- Checks for clash emails (the migration clash_emails), which stay off until Keller turns them on.
-- Paste into the Supabase SQL editor and run it on a database with the seed, after that migration.
-- Like the other check files, it makes up people, decisions and clashes inside one transaction,
-- turns clash emails on for the length of it, tries what should and shouldn't happen, then throws
-- an error on purpose so everything rolls back, the switch included.
-- Read the results in that error message: every line should start with "ok".

do $$
declare
  r text := '';
  a_uid uuid := gen_random_uuid();   -- Ann, a member, whose decision is gone against
  b_uid uuid := gen_random_uuid();   -- Ben, a member, whose decision goes against it
  l_uid uuid := gen_random_uuid();   -- Lee, limited access, in Recall only
  ann uuid;
  ben uuid;
  lee uuid;
  ghost uuid;                        -- someone added by email who never made an account
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  labs uuid := (select workspace_id from public.projects where name = 'Whiskr');
  as_ann text;
  as_lee text;
  as_server text := json_build_object('role', 'service_role')::text;
  d_ann uuid;
  d_ann2 uuid;
  d_ben uuid;
  d_ben2 uuid;
  d_ben3 uuid;
  d_ghost uuid;
  c1 uuid;
  c2 uuid;
  c3 uuid;
  j jsonb;
  n int;
  v text;
begin
  insert into auth.users (id, email) values
    (a_uid, 'ann.clash@test.example'), (b_uid, 'ben.clash@test.example'), (l_uid, 'lee.clash@test.example');
  insert into public.profiles (user_id, name, email) values (a_uid, 'Ann Arbor', 'ann.clash@test.example') returning id into ann;
  insert into public.profiles (user_id, name, email) values (b_uid, 'Ben Bright', 'ben.clash@test.example') returning id into ben;
  insert into public.profiles (user_id, name, email) values (l_uid, 'Lee Limited', 'lee.clash@test.example') returning id into lee;
  insert into public.profiles (user_id, name, email) values (null, 'Gus Ghost', 'gus.clash@test.example') returning id into ghost;
  insert into public.workspace_members (workspace_id, profile_id, limited) values
    (labs, ann, false), (labs, ben, false), (labs, lee, true);
  insert into public.project_members (project_id, profile_id) values (recall, lee);
  insert into public.project_members (project_id, profile_id) values (whiskr, ghost) on conflict do nothing;

  as_ann := json_build_object('sub', a_uid, 'role', 'authenticated')::text;
  as_lee := json_build_object('sub', l_uid, 'role', 'authenticated')::text;

  insert into public.decisions (project_id, title, author_id) values (whiskr, 'Change the brand color from red to blue', ann) returning id into d_ann;
  insert into public.decisions (project_id, title, author_id) values (whiskr, 'Keep the swipe dot', ann) returning id into d_ann2;
  insert into public.decisions (project_id, title, author_id) values (whiskr, 'Make the end card red, like the old logo', ben) returning id into d_ben;
  insert into public.decisions (project_id, title, author_id) values (whiskr, 'Drop the swipe dot', ben) returning id into d_ben2;
  insert into public.decisions (project_id, title, author_id) values (whiskr, 'Posters stay red', ben) returning id into d_ben3;
  insert into public.decisions (project_id, title, author_id) values (whiskr, 'Use teal for the posters', ghost) returning id into d_ghost;

  -- Off ---------------------------------------------------------------------------------------------
  update private.email_switches set clashes = false;
  insert into public.clashes (project_id, decision_id, clashes_with_id, note, by_whyspace)
  values (whiskr, d_ben, d_ann, 'Red goes against the move to blue.', true) returning id into c1;
  select count(*) into n from private.clash_emails where clash_id = c1;
  r := r || format(E'\n%s off: a clash both people see owes no email', case when n = 0 then 'ok  ' else 'FAIL' end);
  update private.clash_emails set owed_at = now() - interval '11 minutes';
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ann, true);
  n := public.clash_emails_waiting();
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', as_server, true);
  j := public.clash_emails_claim(10);
  perform set_config('role', 'none', true);
  r := r || format(E'\n%s off: nothing waits, and the function is handed nothing (%s, %s)',
    case when n = 0 and j = '[]'::jsonb then 'ok  ' else 'FAIL' end, n, j);
  delete from public.clashes where id = c1;

  -- On: what's owed ------------------------------------------------------------------------------
  update private.email_switches set clashes = true;
  insert into public.clashes (project_id, decision_id, clashes_with_id, note, by_whyspace)
  values (whiskr, d_ben, d_ann, 'Red goes against the move to blue.', true) returning id into c1;
  select count(*) into n from private.clash_emails where clash_id = c1 and to_profile = ann and outcome is null;
  r := r || format(E'\n%s on: Ben''s decision goes against Ann''s, so Ann is owed one email', case when n = 1 then 'ok  ' else 'FAIL' end);
  select count(*) into n from private.clash_emails where to_profile = ben;
  r := r || format(E'\n%s on: Ben, who made the clashing decision, is owed none', case when n = 0 then 'ok  ' else 'FAIL' end);
  update public.clashes set note = 'Red still goes against blue.' where id = c1;
  update public.clashes set state = 'open' where id = c1;
  select count(*) into n from private.clash_emails where clash_id = c1;
  r := r || format(E'\n%s on: a change to a clash already shown owes nothing more (%s row)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  insert into public.clashes (project_id, decision_id, clashes_with_id, note, by_whyspace, held)
  values (whiskr, d_ben2, d_ann2, 'Dropping the dot goes against keeping it.', true, true) returning id into c2;
  select count(*) into n from private.clash_emails where clash_id = c2;
  r := r || format(E'\n%s held: while Ben''s AI tool still asks him, nothing is owed', case when n = 0 then 'ok  ' else 'FAIL' end);
  update public.clashes set held = false where id = c2;
  select count(*) into n from private.clash_emails where clash_id = c2 and to_profile = ann;
  r := r || format(E'\n%s held: once Ben keeps his or asks why, Ann is owed one', case when n = 1 then 'ok  ' else 'FAIL' end);

  insert into public.clashes (project_id, decision_id, clashes_with_id, note, by_whyspace)
  values (whiskr, d_ann2, d_ann, 'Two of Ann''s own.', true) returning id into c3;
  select count(*) into n from private.clash_emails where clash_id = c3;
  r := r || format(E'\n%s own: a decision of Ann''s against another of hers owes nothing', case when n = 0 then 'ok  ' else 'FAIL' end);
  delete from public.clashes where id = c3;

  -- Waiting ---------------------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ann, true);
  n := public.clash_emails_waiting();
  r := r || format(E'\n%s waiting: nothing is due in the first ten minutes (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);
  update private.clash_emails set owed_at = now() - interval '11 minutes' where clash_id in (c1, c2);
  perform set_config('role', 'authenticated', true);
  n := public.clash_emails_waiting();
  r := r || format(E'\n%s waiting: after ten minutes, Ann''s app sees two due in Whiskr (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_lee, true);
  n := public.clash_emails_waiting();
  r := r || format(E'\n%s waiting: Lee, who isn''t in Whiskr, sees none (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', as_ann, true);
  begin
    perform public.clash_emails_claim(10);
    r := r || E'\nFAIL Ann''s app: read what''s owed';
  exception when others then
    r := r || format(E'\n%s Ann''s app: can''t read what''s owed, only the function can (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    perform public.clash_email_sent(c1, true);
    r := r || E'\nFAIL Ann''s app: marked an email sent';
  exception when others then
    r := r || format(E'\n%s Ann''s app: can''t mark one sent either (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    perform 1 from private.clash_emails;
    r := r || E'\nFAIL Ann''s app: read the owed emails table';
  exception when others then
    r := r || format(E'\n%s Ann''s app: can''t read the table (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform set_config('role', 'none', true);

  -- Sending ---------------------------------------------------------------------------------------
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', as_server, true);
  j := public.clash_emails_claim(10);
  perform set_config('role', 'none', true);
  select e into j from jsonb_array_elements(j) e where e ->> 'clash_id' = c1::text;
  r := r || format(E'\n%s the function: gets who it goes to and what it says (%s)',
    case when j ->> 'to' = 'ann.clash@test.example' and j ->> 'by' = 'Ben Bright'
              and j ->> 'mine' = 'Make the end card red, like the old logo'
              and j ->> 'theirs' = 'Change the brand color from red to blue'
              and j ->> 'project' = 'Whiskr' and (j ->> 'project_id')::uuid = whiskr
              and (j ->> 'decision_id')::uuid = d_ben then 'ok  ' else 'FAIL' end, j);
  perform set_config('role', 'service_role', true);
  j := public.clash_emails_claim(10);
  perform set_config('role', 'none', true);
  r := r || format(E'\n%s the function: what it''s sending isn''t handed out twice (%s)', case when j = '[]'::jsonb then 'ok  ' else 'FAIL' end, j);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ann, true);
  n := public.clash_emails_waiting();
  perform set_config('role', 'none', true);
  r := r || format(E'\n%s waiting: nothing while they''re being sent (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  perform set_config('role', 'service_role', true);
  perform public.clash_email_sent(c1, true);
  perform public.clash_email_sent(c2, false);
  perform set_config('role', 'none', true);
  select outcome into v from private.clash_emails where clash_id = c1;
  r := r || format(E'\n%s sent: marked sent (%s)', case when v = 'sent' then 'ok  ' else 'FAIL' end, v);
  select tries || coalesce(outcome, '-') into v from private.clash_emails where clash_id = c2 and sending_until is null;
  r := r || format(E'\n%s not sent: tried again on the next ask (%s)', case when v = '1-' then 'ok  ' else 'FAIL' end, v);
  perform set_config('role', 'service_role', true);
  j := public.clash_emails_claim(10);
  perform public.clash_email_sent(c2, false);
  j := public.clash_emails_claim(10);
  perform public.clash_email_sent(c2, false);
  perform set_config('role', 'none', true);
  select tries || coalesce(outcome, '-') into v from private.clash_emails where clash_id = c2;
  r := r || format(E'\n%s not sent: after three tries it stops (%s)', case when v = '3failed' then 'ok  ' else 'FAIL' end, v);

  -- What closes one before it goes ----------------------------------------------------------------
  update private.clash_emails set outcome = null, done_at = null, tries = 0, sending_until = null, owed_at = now() - interval '11 minutes'
  where clash_id in (c1, c2);
  insert into public.clash_views (clash_id, profile_id) values (c1, ann);
  update public.clashes set state = 'resolved' where id = c2;
  perform set_config('role', 'service_role', true);
  j := public.clash_emails_claim(10);
  perform set_config('role', 'none', true);
  select string_agg(outcome, ',' order by clash_id = c1 desc) into v from private.clash_emails where clash_id in (c1, c2);
  r := r || format(E'\n%s seen and settled: Ann saw one in Whyspace, the other closed, so neither goes (%s, handed %s)',
    case when v = 'seen,settled' and j = '[]'::jsonb then 'ok  ' else 'FAIL' end, v, jsonb_array_length(j));

  delete from public.clash_views where clash_id = c1;
  update public.clashes set state = 'resolved' where id = c1;
  update public.clashes set state = 'open' where id = c1;
  select coalesce(outcome, 'waiting') into v from private.clash_emails where clash_id = c1;
  r := r || format(E'\n%s found again: a clash both see anew is owed anew (%s)', case when v = 'waiting' then 'ok  ' else 'FAIL' end, v);

  update private.clash_emails set owed_at = now() - interval '11 minutes' where clash_id = c1;
  insert into public.member_settings (profile_id, email_clashes) values (ann, false)
  on conflict (profile_id) do update set email_clashes = false;
  perform set_config('role', 'service_role', true);
  j := public.clash_emails_claim(10);
  perform set_config('role', 'none', true);
  select outcome into v from private.clash_emails where clash_id = c1;
  r := r || format(E'\n%s off for Ann: she turned Clashes emails off in Settings, so none goes (%s)', case when v = 'off' and j = '[]'::jsonb then 'ok  ' else 'FAIL' end, v);
  update public.member_settings set email_clashes = true where profile_id = ann;

  update private.clash_emails set outcome = null, done_at = null, owed_at = now() - interval '25 hours' where clash_id = c1;
  perform set_config('role', 'service_role', true);
  j := public.clash_emails_claim(10);
  perform set_config('role', 'none', true);
  select outcome into v from private.clash_emails where clash_id = c1;
  r := r || format(E'\n%s late: one owed a day ago is dropped (%s)', case when v = 'late' then 'ok  ' else 'FAIL' end, v);

  update private.clash_emails set outcome = null, done_at = null, owed_at = now() - interval '11 minutes' where clash_id = c1;
  delete from public.project_members where project_id = whiskr and profile_id = ann;
  perform set_config('role', 'service_role', true);
  j := public.clash_emails_claim(10);
  perform set_config('role', 'none', true);
  select outcome into v from private.clash_emails where clash_id = c1;
  r := r || format(E'\n%s left: Ann is no longer in Whiskr, so none goes (%s)', case when v = 'left' then 'ok  ' else 'FAIL' end, v);
  insert into public.project_members (project_id, profile_id) values (whiskr, ann) on conflict do nothing;

  insert into public.clashes (project_id, decision_id, clashes_with_id, note, by_whyspace)
  values (whiskr, d_ben3, d_ghost, 'Red posters go against teal.', true) returning id into c3;
  update private.clash_emails set owed_at = now() - interval '11 minutes' where clash_id = c3;
  perform set_config('role', 'service_role', true);
  j := public.clash_emails_claim(10);
  perform set_config('role', 'none', true);
  select outcome into v from private.clash_emails where clash_id = c3;
  r := r || format(E'\n%s no address: Gus never made an account, so none goes (%s)', case when v = 'no_address' then 'ok  ' else 'FAIL' end, v);

  -- Off again -------------------------------------------------------------------------------------
  update private.clash_emails set outcome = null, done_at = null, owed_at = now() - interval '11 minutes' where clash_id = c1;
  update private.email_switches set clashes = false;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ann, true);
  n := public.clash_emails_waiting();
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', as_server, true);
  j := public.clash_emails_claim(10);
  perform set_config('role', 'none', true);
  r := r || format(E'\n%s off again: what was waiting stops (%s, %s)', case when n = 0 and j = '[]'::jsonb then 'ok  ' else 'FAIL' end, n, j);

  raise exception E'Clash email checks (all rolled back):%', r;
end;
$$;
