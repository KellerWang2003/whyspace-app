-- Checks for the record of what went wrong on people's screens (the migration what_went_wrong).
-- Paste into the Supabase SQL editor and run it on a database with the seed.
-- Like the other check files, it makes up a person inside one transaction, tries what they should
-- and shouldn't be able to do, then throws an error on purpose so everything rolls back. Read the
-- results in that error message: every line should start with "ok".

do $$
declare
  r text := '';
  uid uuid := gen_random_uuid();
  me uuid;
  n int;
  got record;
begin
  insert into auth.users (id, email, aud, role, email_confirmed_at) values
    (uid, 'errors.person@test.example', 'authenticated', 'authenticated', now());
  insert into public.profiles (user_id, name, email) values (uid, 'Errors person', 'errors.person@test.example')
    returning id into me;

  -- A visitor's report is dropped.
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin
    perform public.report_error('window', 'A visitor says something broke');
    r := r || E'\nFAIL a visitor reported an error';
  exception when insufficient_privilege then
    r := r || E'\nok   a visitor can''t report anything';
  end;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform public.report_error('screen', '  TypeError: x is undefined  ', 'at Page (app.js:1:2)', '#/p/:id/t/:id', 'web · Firefox');
  perform public.report_error('nonsense', 'Not a kind Whyspace knows');
  perform public.report_error('window', '   ');
  perform public.report_error('promise', repeat('m', 2000), repeat('s', 9000), repeat('r', 900), repeat('a', 900));
  begin
    select count(*) into n from private.app_errors;
    r := r || E'\nFAIL someone signed in read the record';
  exception when insufficient_privilege then
    r := r || E'\nok   nobody signed in reads the record';
  end;

  perform set_config('role', 'none', true);
  select count(*) into n from private.app_errors where profile_id = me;
  r := r || format(E'\n%s a report is kept, and one with no words or a kind nobody knows is dropped (%s kept)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  select * into got from private.app_errors where profile_id = me and kind = 'screen';
  r := r || format(E'\n%s it keeps what broke, where and in which app (%s | %s | %s)',
    case when got.message = 'TypeError: x is undefined' and got.route = '#/p/:id/t/:id' and got.app = 'web · Firefox'
      and got.stack = 'at Page (app.js:1:2)' then 'ok  ' else 'FAIL' end, got.message, got.route, got.app);
  select * into got from private.app_errors where profile_id = me and kind = 'promise';
  r := r || format(E'\n%s a long report is cut to fit (%s, %s, %s, %s)',
    case when char_length(got.message) = 500 and char_length(got.stack) = 4000 and char_length(got.route) = 200
      and char_length(got.app) = 300 then 'ok  ' else 'FAIL' end,
    char_length(got.message), char_length(got.stack), char_length(got.route), char_length(got.app));

  -- A screen that throws in a loop is heard 20 times an hour.
  perform set_config('role', 'authenticated', true);
  for i in 1..30 loop
    perform public.report_error('window', 'The same thing again ' || i);
  end loop;
  perform set_config('role', 'none', true);
  select count(*) into n from private.app_errors where profile_id = me;
  r := r || format(E'\n%s one person''s app is heard 20 times an hour, and the rest is dropped (%s kept)', case when n = 20 then 'ok  ' else 'FAIL' end, n);

  -- 500 a day from everyone together.
  insert into private.app_errors (kind, message) select 'window', 'From someone else' from generate_series(1, 480);
  update private.app_errors set at = now() - interval '2 hours' where profile_id = me;
  perform set_config('role', 'authenticated', true);
  perform public.report_error('window', 'One more today');
  perform set_config('role', 'none', true);
  select count(*) into n from private.app_errors where message = 'One more today';
  r := r || format(E'\n%s past 500 in a day nothing more is kept (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- A month is kept.
  delete from private.app_errors where message = 'From someone else';
  update private.app_errors set at = now() - interval '31 days' where profile_id = me;
  perform set_config('role', 'authenticated', true);
  perform public.report_error('window', 'A new month');
  perform set_config('role', 'none', true);
  select count(*) into n from private.app_errors;
  r := r || format(E'\n%s reports older than a month go when a new one comes (%s left)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  -- When the person goes, their reports stay without them.
  delete from public.profiles where id = me;
  select count(*) into n from private.app_errors where profile_id is null and message = 'A new month';
  r := r || format(E'\n%s a report outlives the account it came from, without it (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  raise exception E'What went wrong (all rolled back):%', r;
end;
$$;
