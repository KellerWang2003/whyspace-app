-- Checks for your Bobbin reading your Granola meetings (the migration granola_meetings). Paste into the
-- Supabase SQL editor and run it on a database with the seed, like the other checks. It makes up people
-- inside one transaction, tries what each should and shouldn't be able to do, then throws an error on
-- purpose so everything rolls back. Every line in the error message should start with "ok".
--
-- The granola Edge Function and the duet function's meetings job are played by hand: these checks call
-- what they call, the granola_* functions as the service role and the duet_meetings_* ones as the person.
--
-- The people: Ana and Ben are members of Litterbox Labs. Lim has limited access to Recall only. Ana and
-- Lim connect Granola; members are in every project, so only Lim has projects he's not in.

do $$
declare
  r text := '';
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  marketing uuid;
  a_uid uuid := gen_random_uuid();
  b_uid uuid := gen_random_uuid();
  l_uid uuid := gen_random_uuid();
  ana uuid;
  ben uuid;
  lim uuid;
  as_ana text;
  as_ben text;
  as_lim text;
  as_tool text;
  usage uuid;
  ask1 uuid;
  ask2 uuid;
  ask3 uuid;
  dec uuid;
  j jsonb;
  n int;
  v text;
  d public.decisions;
  a public.meeting_asks;
begin
  select id into marketing from public.threads where project_id = whiskr and name = 'Marketing';

  insert into auth.users (id, email, aud, role) values
    (a_uid, 'granola.ana@test.example', 'authenticated', 'authenticated'),
    (b_uid, 'granola.ben@test.example', 'authenticated', 'authenticated'),
    (l_uid, 'granola.lim@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (a_uid, 'Ana Meets', 'granola.ana@test.example') returning id into ana;
  insert into public.profiles (user_id, name, email) values (b_uid, 'Ben Reads', 'granola.ben@test.example') returning id into ben;
  insert into public.profiles (user_id, name, email) values (l_uid, 'Lim Limited', 'granola.lim@test.example') returning id into lim;
  perform private.add_to_workspace(ws, ana, false);
  perform private.add_to_workspace(ws, ben, false);
  perform private.add_to_workspace(ws, lim, true);
  insert into public.project_members (project_id, profile_id) values (recall, lim) on conflict do nothing;
  update public.workspaces set ai_on = true where id = ws;
  as_ana := json_build_object('sub', a_uid, 'role', 'authenticated')::text;
  as_ben := json_build_object('sub', b_uid, 'role', 'authenticated')::text;
  as_lim := json_build_object('sub', l_uid, 'role', 'authenticated')::text;
  as_tool := json_build_object('sub', a_uid, 'role', 'authenticated', 'client_id', gen_random_uuid())::text;

  -- What the API serves -------------------------------------------------------------------------------
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where s.nspname = 'public'
    and p.proname in ('granola_client', 'granola_client_saved', 'granola_connect', 'granola_tokens', 'granola_tokens_saved', 'granola_broken')
    and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute')
    and has_function_privilege('service_role', p.oid, 'execute');
  r := r || format(E'\n%s the granola function''s six: only the service role calls them (%s of 6)', case when n = 6 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where s.nspname = 'public' and p.proname in ('duet_meetings_start', 'duet_meetings_saved', 'log_meeting_ask')
    and not p.prosecdef
    and not has_function_privilege('anon', p.oid, 'execute') and has_function_privilege('authenticated', p.oid, 'execute');
  r := r || format(E'\n%s the job''s two and Log it pass the call on with the caller''s rights, only to people signed in (%s of 3)',
    case when n = 3 then 'ok  ' else 'FAIL' end, n);
  r := r || format(E'\n%s nobody signed in reads a Granola sign-in or Whyspace''s registration (%s, %s)',
    case when not has_table_privilege('authenticated', 'private.granola_links', 'select')
              and not has_table_privilege('authenticated', 'private.granola_client', 'select') then 'ok  ' else 'FAIL' end,
    has_table_privilege('authenticated', 'private.granola_links', 'select'), has_table_privilege('authenticated', 'private.granola_client', 'select'));
  -- These checks save Bobbin's work, so the request carries the proof the duet Edge Function sends
  -- (only_bobbin_saves_bobbins_work). only_bobbin_saves_check.sql tries the steps without one.
  insert into private.duet_proofs (id, user_id)
    select '0b0bb1e5-0000-4000-8000-000000000001', u.id from auth.users u;
  perform set_config('request.headers', '{"x-whyspace-proof":"0b0bb1e5-0000-4000-8000-000000000001"}', true);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_tool, true);
  n := 0;
  foreach v in array array['rpc/duet_meetings_start', 'rpc/duet_meetings_saved', 'rpc/log_meeting_ask', 'rpc/my_granola', 'rpc/disconnect_granola', 'meeting_asks', 'meeting_reads'] loop
    begin
      perform set_config('request.path', '/' || v, true);
      perform public.check_request();
      n := n + 1;
    exception when others then
      null;
    end;
  end loop;
  r := r || format(E'\n%s an AI tool''s token reaches none of it (%s let through)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.path', '', true);

  -- Before connecting -----------------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_ana, true);
  j := public.my_granola();
  r := r || format(E'\n%s before connecting, Settings shows nothing (%s)', case when j is null then 'ok  ' else 'FAIL' end, j);
  j := public.duet_meetings_start(ws);
  r := r || format(E'\n%s and her Bobbin doesn''t look (%s)', case when j ->> 'why' = 'not-connected' then 'ok  ' else 'FAIL' end, j ->> 'why');

  -- Connecting (the granola function) ---------------------------------------------------------------------
  perform set_config('role', 'service_role', true);
  perform public.granola_client_saved('client-1', 'https://app.whyspace.app/granola');
  j := public.granola_client();
  r := r || format(E'\n%s Whyspace''s registration is saved once (%s)', case when j ->> 'client_id' = 'client-1' then 'ok  ' else 'FAIL' end, j ->> 'client_id');
  perform public.granola_connect(ana, ' ana@granola.example ', 'client-1', 'access-1', 'refresh-1', now() + interval '1 hour');
  perform public.granola_connect(lim, null, 'client-1', 'access-l', null, null);
  j := public.granola_tokens(ana);
  r := r || format(E'\n%s the function reads her sign-in, reading from a day before (%s, %s)',
    case when j ->> 'access_token' = 'access-1' and (j ->> 'reads_from')::timestamptz < now() - interval '23 hours'
              and jsonb_array_length(j -> 'read') = 0 then 'ok  ' else 'FAIL' end, j ->> 'access_token', j ->> 'reads_from');
  perform public.granola_tokens_saved(ana, 'access-2', null, now() + interval '1 hour');
  j := public.granola_tokens(ana);
  r := r || format(E'\n%s a renewed sign-in keeps the refresh token when Granola sends none (%s, %s)',
    case when j ->> 'access_token' = 'access-2' and j ->> 'refresh_token' = 'refresh-1' then 'ok  ' else 'FAIL' end, j ->> 'access_token', j ->> 'refresh_token');

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ana, true);
  j := public.my_granola();
  r := r || format(E'\n%s Settings shows her Granola account and no tokens (%s)',
    case when j ->> 'account' = 'ana@granola.example' and not (j ->> 'broken')::boolean and not j ? 'access_token' then 'ok  ' else 'FAIL' end, j);
  begin
    perform public.granola_tokens(ana);
    v := 'read';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s she can''t read her tokens herself (%s)', case when v = '42501' then 'ok  ' else 'FAIL' end, v);

  -- A look -------------------------------------------------------------------------------------------------
  j := public.duet_meetings_start(ws);
  r := r || format(E'\n%s her Bobbin looks, with the projects she''s in and their threads (%s, %s projects)',
    case when (j ->> 'act')::boolean
              and exists (select 1 from jsonb_array_elements(j -> 'projects') p where (p ->> 'id')::uuid = whiskr
                          and exists (select 1 from jsonb_array_elements(p -> 'threads') t where (t ->> 'id')::uuid = marketing))
         then 'ok  ' else 'FAIL' end, j ->> 'act', jsonb_array_length(j -> 'projects'));
  j := public.duet_meetings_start(ws);
  r := r || format(E'\n%s not again within ten minutes, so two open apps don''t both look (%s)', case when j ->> 'why' = 'soon' then 'ok  ' else 'FAIL' end, j ->> 'why');

  perform set_config('request.jwt.claims', as_lim, true);
  j := public.duet_meetings_start(ws);
  r := r || format(E'\n%s Lim''s look lists only Recall (%s)',
    case when jsonb_array_length(j -> 'projects') = 1 and (j #>> '{projects,0,id}')::uuid = recall then 'ok  ' else 'FAIL' end, j -> 'projects');

  perform set_config('role', 'postgres', true);
  insert into public.ai_usage (workspace_id, profile_id, job, model, prompt_version, outcome)
  values (ws, ana, 'meetings', 'claude-sonnet-5-5', 'meetings-1', 'end') returning id into usage;
  perform set_config('role', 'authenticated', true);

  perform set_config('request.jwt.claims', as_ana, true);
  j := public.duet_meetings_saved(ws, 'not_m1', '  Launch   sync ', now() - interval '2 hours', 'Ana, Ben', jsonb_build_array(
    jsonb_build_object('title', 'Ship the stickers on Friday', 'why', 'The fair is Saturday.', 'project_id', whiskr, 'thread_id', marketing),
    jsonb_build_object('title', 'Drop the blue', 'project_id', recall),
    jsonb_build_object('title', 'Use the old box', 'project_id', 'not-a-uuid'),
    jsonb_build_object('title', '   ')
  ), usage);
  r := r || format(E'\n%s the job saves a meeting''s card once, with three asks (%s, %s)',
    case when (j ->> 'saved')::boolean and (j ->> 'asks')::int = 3 then 'ok  ' else 'FAIL' end, j ->> 'saved', j ->> 'asks');
  select id into ask1 from public.meeting_asks where owner_id = ana and meeting_id = 'not_m1' and position = 0;
  select id into ask2 from public.meeting_asks where owner_id = ana and meeting_id = 'not_m1' and position = 1;
  select id into ask3 from public.meeting_asks where owner_id = ana and meeting_id = 'not_m1' and position = 2;
  select * into a from public.meeting_asks where id = ask1;
  r := r || format(E'\n%s with the meeting, its people, project, thread, why and what paid (%s, %s)',
    case when a.meeting_title = 'Launch sync' and a.people = 'Ana, Ben' and a.project_id = whiskr and a.thread_id = marketing
              and a.why = 'The fair is Saturday.' and a.usage_id = usage then 'ok  ' else 'FAIL' end, a.meeting_title, a.people);
  select count(*) into n from public.meeting_asks where (id = ask2 and project_id = recall and thread_id is null) or (id = ask3 and project_id is null);
  r := r || format(E'\n%s a project with no thread keeps no thread, and a made-up one is left for her to pick (%s of 2)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  j := public.duet_meetings_saved(ws, 'not_m1', 'Launch sync', null, null, jsonb_build_array(jsonb_build_object('title', 'Again')), usage);
  r := r || format(E'\n%s the same meeting is never saved twice (%s)', case when j ->> 'why' = 'done' then 'ok  ' else 'FAIL' end, j ->> 'why');
  j := public.duet_meetings_saved(ws, 'not_m2', 'Standup', null, null, '[]'::jsonb, usage);
  r := r || format(E'\n%s a meeting with nothing decided is noted as read, with no card (%s, %s)',
    case when (j ->> 'saved')::boolean and (j ->> 'asks')::int = 0 then 'ok  ' else 'FAIL' end, j ->> 'saved', j ->> 'asks');
  select count(*) into n from public.meeting_reads where profile_id = ana;
  r := r || format(E'\n%s she sees the two meetings her Bobbin read (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);

  perform set_config('request.jwt.claims', as_lim, true);
  j := public.duet_meetings_saved(ws, 'not_l1', 'Recall review', null, null,
    jsonb_build_array(jsonb_build_object('title', 'Rename the deck', 'project_id', whiskr, 'thread_id', marketing)), null);
  select * into a from public.meeting_asks where owner_id = lim and meeting_id = 'not_l1';
  r := r || format(E'\n%s a project Lim isn''t in is left for him to pick, and so is its thread (%s, %s)',
    case when (j ->> 'asks')::int = 1 and a.project_id is null and a.thread_id is null and a.usage_id is null then 'ok  ' else 'FAIL' end, a.project_id, a.thread_id);
  begin
    perform public.log_meeting_ask(a.id, 'Rename the deck', null, whiskr);
    v := 'logged';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s and he can''t log it there (%s)', case when v = '22023' then 'ok  ' else 'FAIL' end, v);

  perform set_config('role', 'service_role', true);
  j := public.granola_tokens(ana);
  r := r || format(E'\n%s the function hears which meetings were read, so it skips them (%s)',
    case when j -> 'read' @> '["not_m1", "not_m2"]'::jsonb then 'ok  ' else 'FAIL' end, j -> 'read');
  perform set_config('role', 'authenticated', true);

  -- Only Ana ------------------------------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_ben, true);
  select count(*) into n from public.meeting_asks where owner_id = ana;
  select count(*) + n into n from public.meeting_reads where profile_id = ana;
  r := r || format(E'\n%s Ben sees none of her meetings or cards (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.log_meeting_ask(ask1, 'Ship on Friday', null, whiskr);
    v := 'logged';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s nor can he log one (%s)', case when v = 'P0002' then 'ok  ' else 'FAIL' end, v);
  begin
    perform public.duet_meetings_saved(ws, 'not_b1', 'Ben''s', null, null, '[]'::jsonb, null);
    v := 'saved';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s and with no Granola, nothing is saved for him (%s)', case when v = 'saved' and not exists (select 1 from public.meeting_reads where meeting_id = 'not_b1') then 'ok  ' else 'FAIL' end, v);

  -- Her answers ---------------------------------------------------------------------------------------------
  perform set_config('request.jwt.claims', as_ana, true);
  begin
    update public.meeting_asks set answer = 'logged' where id = ask1;
    v := 'changed';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s she can''t mark it logged by hand: Log it saves the decision (%s)', case when v = '42501' then 'ok  ' else 'FAIL' end, v);
  begin
    update public.meeting_asks set title = 'Something else' where id = ask1;
    v := 'changed';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s nor change what it says (%s)', case when v = '42501' then 'ok  ' else 'FAIL' end, v);
  begin
    perform public.log_meeting_ask(ask3, 'Use the old box', null, null);
    v := 'logged';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s Log it with no project asks her to pick one (%s)', case when v = '22023' then 'ok  ' else 'FAIL' end, v);

  dec := public.log_meeting_ask(ask1, ' Ship the  stickers on Friday ', 'The fair is Saturday.', whiskr, marketing);
  select * into d from public.decisions where id = dec;
  select * into a from public.meeting_asks where id = ask1;
  r := r || format(E'\n%s Log it: decided, in her name, in Marketing, with the why from the notes (%s, %s)',
    case when d.state = 'confirmed' and d.author_id = ana and d.thread_id = marketing and d.title = 'Ship the stickers on Friday'
              and d.why = 'The fair is Saturday.' then 'ok  ' else 'FAIL' end, d.state, d.title);
  r := r || format(E'\n%s the card''s line is marked logged, with the decision (%s)',
    case when a.answer = 'logged' and a.decision_id = dec and a.answered_at is not null then 'ok  ' else 'FAIL' end, a.answer);
  select count(*) into n from public.decision_sources where decision_id = dec and kind = 'meeting' and label = 'Launch sync' and tool = 'Granola';
  r := r || format(E'\n%s it came from the meeting, in Granola (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.decision_versions where decision_id = dec;
  r := r || format(E'\n%s and has its first version (%s)', case when n >= 1 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.log_meeting_ask(ask1, 'Again', null, whiskr);
    v := 'logged';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s never twice (%s)', case when v = '55000' then 'ok  ' else 'FAIL' end, v);
  begin
    update public.meeting_asks set answer = null where id = ask1;
    v := 'changed';
  exception when others then
    v := sqlstate;
  end;
  r := r || format(E'\n%s a logged one can''t be undone here: she archives the decision instead (%s)', case when v = '42501' then 'ok  ' else 'FAIL' end, v);

  update public.meeting_asks set answer = 'dismissed' where id = ask2;
  select * into a from public.meeting_asks where id = ask2;
  r := r || format(E'\n%s Not a decision (%s)', case when a.answer = 'dismissed' and a.answered_at is not null then 'ok  ' else 'FAIL' end, a.answer);
  update public.meeting_asks set answer = null where id = ask2;
  select * into a from public.meeting_asks where id = ask2;
  r := r || format(E'\n%s and Undo (%s)', case when a.answer is null and a.answered_at is null then 'ok  ' else 'FAIL' end, coalesce(a.answer, 'waiting'));

  -- Broken, then Disconnect -----------------------------------------------------------------------------------
  perform set_config('role', 'service_role', true);
  perform public.granola_broken(ana);
  perform set_config('role', 'authenticated', true);
  j := public.my_granola();
  r := r || format(E'\n%s when Granola stops taking the sign-in, Settings says so (%s)', case when (j ->> 'broken')::boolean then 'ok  ' else 'FAIL' end, j ->> 'broken');
  perform set_config('role', 'postgres', true);
  update private.granola_links set looked_at = null where profile_id = ana;
  perform set_config('role', 'authenticated', true);
  j := public.duet_meetings_start(ws);
  r := r || format(E'\n%s and her Bobbin stops looking (%s)', case when j ->> 'why' = 'broken' then 'ok  ' else 'FAIL' end, j ->> 'why');

  perform public.disconnect_granola();
  j := public.my_granola();
  select count(*) into n from public.meeting_asks where owner_id = ana and answer is null;
  r := r || format(E'\n%s Disconnect forgets her sign-in, and the waiting cards go (%s, %s waiting)', case when j is null and n = 0 then 'ok  ' else 'FAIL' end, j, n);
  select count(*) into n from public.decisions where id = dec and withdrawn_at is null;
  r := r || format(E'\n%s what she logged stays logged (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  perform set_config('role', 'none', true);
  raise exception E'Your Bobbin reads your Granola meetings: rolled back on purpose. Results:%', r;
end;
$$;
