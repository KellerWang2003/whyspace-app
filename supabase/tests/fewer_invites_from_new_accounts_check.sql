-- Checks for the invite limit (the migration fewer_invites_from_new_accounts).
-- Paste into the Supabase SQL editor and run it on a database with the seed.
-- Like the other check files, it makes up people inside one transaction, tries what each should
-- and shouldn't be able to do, then throws an error on purpose so everything rolls back. Read the
-- results in that error message: every line should start with "ok".
--
-- The people: Nia made her account today. Odo made his a month ago. Each owns a workspace.

do $$
declare
  r text := '';
  n_uid uuid := gen_random_uuid();
  o_uid uuid := gen_random_uuid();
  hers uuid;
  his uuid;
  sent int := 0;
  v text;
begin
  insert into auth.users (id, email, aud, role, email_confirmed_at) values
    (n_uid, 'invites.nia@test.example', 'authenticated', 'authenticated', now()),
    (o_uid, 'invites.odo@test.example', 'authenticated', 'authenticated', now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', n_uid, 'role', 'authenticated')::text, true);
  hers := public.create_workspace('Nia''s', 'Nia');
  perform set_config('request.jwt.claims', json_build_object('sub', o_uid, 'role', 'authenticated')::text, true);
  his := public.create_workspace('Odo''s', 'Odo');
  perform set_config('role', 'none', true);
  update public.profiles set created_at = now() - interval '30 days' where user_id = o_uid;

  -- A new account: 15 a day.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', n_uid, 'role', 'authenticated')::text, true);
  begin
    for i in 1..16 loop
      perform public.create_workspace_invite(hers, format('guest%s@test.example', i));
      sent := sent + 1;
    end loop;
    r := r || format(E'\nFAIL a new account sent %s invites in a day', sent);
  exception when others then
    get stacked diagnostics v = message_text;
    r := r || format(E'\n%s an account in its first week sends 15 invites a day, then is told to wait (%s sent: %s)',
      case when sent = 15 and v like 'That''s a lot of invites%' then 'ok  ' else 'FAIL' end, sent, v);
  end;

  -- An older account: 40 a day, as before.
  sent := 0;
  perform set_config('request.jwt.claims', json_build_object('sub', o_uid, 'role', 'authenticated')::text, true);
  begin
    for i in 1..41 loop
      perform public.create_workspace_invite(his, format('guest%s@test.example', i));
      sent := sent + 1;
    end loop;
    r := r || format(E'\nFAIL an older account sent %s invites in a day', sent);
  exception when others then
    get stacked diagnostics v = message_text;
    r := r || format(E'\n%s an older account still sends 40 (%s sent: %s)',
      case when sent = 40 and v like 'That''s a lot of invites%' then 'ok  ' else 'FAIL' end, sent, v);
  end;

  perform set_config('role', 'none', true);
  raise exception E'Fewer invites from new accounts (all rolled back):%', r;
end;
$$;
