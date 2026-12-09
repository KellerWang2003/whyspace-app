-- Checks telling your Bobbin what you decided (the migration tell_your_bobbin). Paste into the Supabase
-- SQL editor and run it on a database with the seed, like the other checks. It makes up people inside
-- one transaction, tries what should and shouldn't work, then throws an error on purpose so everything
-- rolls back. Every line in the error message should start with "ok".
--
-- The people: Ada is a member of the workspace, so she's in Whiskr and Recall. Olive has limited
-- access, only to Recall.

do $$
declare
  r text := '';
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  brand uuid := (select t.id from public.threads t join public.projects p on p.id = t.project_id
                 where p.name = 'Whiskr' and t.name = 'Brand');
  a_uid uuid := gen_random_uuid();
  o_uid uuid := gen_random_uuid();
  ada uuid;
  olive uuid;
  as_ada text;
  as_olive text;
  proof constant text := '{"x-whyspace-proof":"7e11b0bb-0000-4000-8000-000000000003"}';
  said constant text := 'Let’s offer a 14-day free trial, with a card up front.';
  usage_ada uuid;
  usage_other uuid;
  j jsonb;
  j2 jsonb;
  chat uuid;
  olive_chat uuid;
  log_id uuid;
  picked uuid;
  d public.decisions;
  s public.decision_sources;
  l public.duet_logs;
  n int;
  v text;
  w text;
begin
  insert into auth.users (id, email, aud, role) values
    (a_uid, 'told.ada@test.example', 'authenticated', 'authenticated'),
    (o_uid, 'told.olive@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (a_uid, 'Ada Told', 'told.ada@test.example') returning id into ada;
  insert into public.profiles (user_id, name, email) values (o_uid, 'Olive Told', 'told.olive@test.example') returning id into olive;
  perform private.add_to_workspace(ws, ada, false);
  perform private.add_to_workspace(ws, olive, true);
  insert into public.project_members (project_id, profile_id) values (recall, olive) on conflict do nothing;
  -- The proof the duet Edge Function sends with what it saves (only_bobbin_saves_bobbins_work).
  insert into private.duet_proofs (id, user_id)
    select '7e11b0bb-0000-4000-8000-000000000003', u.id from auth.users u where u.id in (a_uid, o_uid);
  -- What the log job's reads cost, as claude() logs it: one of Ada's, and one of another job.
  insert into public.ai_usage (workspace_id, profile_id, job, model, prompt_version, outcome)
    values (ws, ada, 'log', 'claude-haiku-5-5', 'house-1+log-told-1', 'end') returning id into usage_ada;
  insert into public.ai_usage (workspace_id, profile_id, job, model, prompt_version, outcome)
    values (ws, ada, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1', 'end') returning id into usage_other;

  as_ada := json_build_object('sub', a_uid, 'role', 'authenticated')::text;
  as_olive := json_build_object('sub', o_uid, 'role', 'authenticated')::text;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);

  -- What the ask job reads ---------------------------------------------------------------------------
  j := public.duet_told_read(ws, null);
  select count(*) into n from jsonb_array_elements(j -> 'projects') x
    where x ->> 'id' in (whiskr::text, recall::text);
  r := r || format(E'\n%s Ada''s Bobbin reads the projects she''s in, none linked yet (%s, %s)',
    case when (j ->> 'act')::boolean and n = 2
           and not exists (select 1 from jsonb_array_elements(j -> 'projects') x where (x ->> 'linked')::boolean)
         then 'ok  ' else 'FAIL' end, j ->> 'act', n);
  select string_agg(x ->> 'name', ',' order by x ->> 'name') into v
    from jsonb_array_elements(j -> 'projects') x, jsonb_array_elements(x -> 'threads') t
    where x ->> 'id' = whiskr::text and t ->> 'name' = 'Brand';
  r := r || format(E'\n%s with each project''s live threads (%s)', case when v = 'Whiskr' then 'ok  ' else 'FAIL' end, v);

  perform set_config('request.jwt.claims', as_olive, true);
  j := public.duet_told_read(ws, null);
  select string_agg(x ->> 'name', ',') into v from jsonb_array_elements(j -> 'projects') x;
  r := r || format(E'\n%s Olive''s reads only Recall (%s)', case when v = 'Recall' then 'ok  ' else 'FAIL' end, v);
  perform set_config('request.jwt.claims', as_ada, true);

  -- Only Bobbin saves --------------------------------------------------------------------------------
  begin
    perform public.duet_told_saved(ws, null, said, true, 'Offer a 14-day free trial, with a card up front', null, whiskr, brand, null, now());
    r := r || E'\nFAIL Ada saved a decision as her Bobbin without its proof';
  exception when others then
    r := r || format(E'\nok   without Bobbin''s proof nothing is saved (%s)', sqlerrm);
  end;

  -- It knows the project: logged right away ----------------------------------------------------------
  perform set_config('request.headers', proof, true);
  j := public.duet_told_saved(ws, null, said, true, '  Offer a 14-day free trial,  with a card up front ', null,
                              whiskr, brand, usage_ada, now() - interval '3 seconds');
  chat := (j ->> 'chat_id')::uuid;
  select * into d from public.decisions where id = (j ->> 'decision_id')::uuid;
  r := r || format(E'\n%s it logs the decision in Ada''s name, decided, where it said (%s, %s, %s)',
    case when d.author_id = ada and d.state = 'confirmed' and d.project_id = whiskr and d.thread_id = brand
           and d.title = 'Offer a 14-day free trial, with a card up front' then 'ok  ' else 'FAIL' end,
    d.title, d.state, d.thread_id = brand);
  select * into s from public.decision_sources where decision_id = d.id;
  r := r || format(E'\n%s its source quotes what she told her Bobbin (%s: %s)',
    case when s.kind = 'chat' and s.label = 'Ada’s chat with their Bobbin' and s.quote = said then 'ok  ' else 'FAIL' end,
    s.label, s.quote);
  select string_agg(m.role::text || ':' || m.body, ' | ' order by m.created_at) into v
    from public.duet_messages m where m.chat_id = chat;
  r := r || format(E'\n%s her message and her Bobbin''s reply are saved together, in a new chat (%s)',
    case when v = 'member:' || said || ' | duet:Logged in Whiskr › Brand: “Offer a 14-day free trial, with a card up front”'
         then 'ok  ' else 'FAIL' end, v);
  select * into l from public.duet_logs where id = (j ->> 'log_id')::uuid;
  r := r || format(E'\n%s the log points at the reply and the decision, with its usage (%s)',
    case when l.message_id = (j ->> 'answer_id')::uuid and l.decision_id = d.id and l.logged_at is not null
           and l.usage_id = usage_ada and (j ->> 'text') like 'Logged in Whiskr › Brand%' then 'ok  ' else 'FAIL' end,
    l.decision_id = d.id);
  select count(*) into n from public.decision_versions where decision_id = d.id and saved_by = ada;
  r := r || format(E'\n%s its V1 is saved by Ada (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  j2 := public.duet_told_read(ws, chat);
  select x ->> 'linked', (select t ->> 'linked' from jsonb_array_elements(x -> 'threads') t where t ->> 'id' = brand::text)
    into v, w
    from jsonb_array_elements(j2 -> 'projects') x where x ->> 'id' = whiskr::text;
  r := r || format(E'\n%s next time in that chat, Whiskr and Brand count as talked about, Whiskr first (%s, %s, %s)',
    case when v = 'true' and w = 'true' and j2 -> 'projects' -> 0 ->> 'id' = whiskr::text then 'ok  ' else 'FAIL' end,
    v, w, j2 -> 'projects' -> 0 ->> 'name');

  -- An open question; a usage that isn't the log job's isn't kept ------------------------------------
  j := public.duet_told_saved(ws, chat, 'Note that we still need to pick the launch date.', false,
                              'Which launch date should we pick', null, whiskr, null, usage_other, now());
  select * into d from public.decisions where id = (j ->> 'decision_id')::uuid;
  select m.body into v from public.duet_messages m where m.id = (j ->> 'answer_id')::uuid;
  select usage_id::text into w from public.duet_logs where id = (j ->> 'log_id')::uuid;
  r := r || format(E'\n%s an open question is logged open, in its own words, and an ask''s usage isn''t kept (%s, %s, usage %s)',
    case when d.state = 'open' and d.thread_id is null and (j ->> 'chat_id')::uuid = chat
           and v = 'Logged the open question in Whiskr: “Which launch date should we pick”' and w is null
         then 'ok  ' else 'FAIL' end, d.state, v, coalesce(w, 'none'));

  -- Someone else's chat, and words out of bounds ------------------------------------------------------
  perform set_config('request.jwt.claims', as_olive, true);
  begin
    perform public.duet_told_saved(ws, chat, said, true, 'Offer a trial', null, recall, null, null, now());
    r := r || E'\nFAIL Olive wrote in Ada''s chat with her Bobbin';
  exception when others then
    r := r || format(E'\nok   nobody writes in someone else''s chat with their Bobbin (%s)', sqlerrm);
  end;
  begin
    perform public.duet_told_read(ws, chat);
    r := r || E'\nFAIL Olive read through Ada''s chat';
  exception when others then
    r := r || format(E'\nok   or reads through it (%s)', sqlerrm);
  end;
  begin
    perform public.duet_told_saved(ws, null, repeat('a', 2001), true, 'Offer a trial', null, recall, null, null, now());
    r := r || E'\nFAIL a message over 2,000 characters was saved';
  exception when others then
    r := r || format(E'\nok   a message holds up to 2,000 characters (%s)', sqlerrm);
  end;
  begin
    perform public.duet_told_saved(ws, null, said, true, '   ', null, recall, null, null, now());
    r := r || E'\nFAIL a decision with no words was saved';
  exception when others then
    r := r || format(E'\nok   and a decision says something (%s)', sqlerrm);
  end;

  -- It can't tell, or can't log there: it asks which project ----------------------------------------
  j := public.duet_told_saved(ws, null, 'We’ll interview six people, not ten.', true,
                              'Interview six people, not ten', null, whiskr, brand, null, now());
  olive_chat := (j ->> 'chat_id')::uuid;
  log_id := (j ->> 'log_id')::uuid;
  select * into l from public.duet_logs where id = log_id;
  select m.body into v from public.duet_messages m where m.id = (j ->> 'answer_id')::uuid;
  r := r || format(E'\n%s a project Olive isn''t in isn''t used: her Bobbin asks which project (%s, %s)',
    case when j ->> 'decision_id' is null and l.decision_id is null and l.logged_at is null
           and v = 'Which project is this for? “Interview six people, not ten”' then 'ok  ' else 'FAIL' end,
    coalesce(j ->> 'decision_id', 'no decision'), v);
  select count(*) into n from public.duet_logs;
  r := r || format(E'\n%s Olive sees only her own logs (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  perform set_config('request.headers', '{}', true);
  begin
    perform public.log_told(log_id, whiskr, null);
    r := r || E'\nFAIL Olive logged in a project she isn''t in';
  exception when others then
    r := r || format(E'\nok   she can''t pick a project she isn''t in (%s)', sqlerrm);
  end;
  perform set_config('request.jwt.claims', as_ada, true);
  begin
    perform public.log_told(log_id, whiskr, null);
    r := r || E'\nFAIL Ada logged what Olive told her Bobbin';
  exception when others then
    r := r || format(E'\nok   nobody else logs it (%s)', sqlerrm);
  end;
  perform set_config('request.jwt.claims', as_olive, true);
  picked := public.log_told(log_id, recall, brand);
  select * into d from public.decisions where id = picked;
  select * into s from public.decision_sources where decision_id = d.id;
  select m.body into v from public.duet_messages m where m.id = l.message_id;
  r := r || format(E'\n%s picking Recall logs it there, in her name, a thread from elsewhere dropped (%s, %s)',
    case when d.project_id = recall and d.thread_id is null and d.author_id = olive and d.state = 'confirmed'
           and s.quote = 'We’ll interview six people, not ten.' and s.label = 'Olive’s chat with their Bobbin'
           and v = 'Logged in Recall: “Interview six people, not ten”' then 'ok  ' else 'FAIL' end, v, s.quote);
  begin
    perform public.log_told(log_id, recall, null);
    r := r || E'\nFAIL it was logged twice';
  exception when others then
    r := r || format(E'\nok   once (%s)', sqlerrm);
  end;

  -- Nobody writes the logs by hand -------------------------------------------------------------------
  begin
    update public.duet_logs set title = 'Something else' where id = log_id;
    get diagnostics n = row_count;
    r := r || format(E'\n%s Olive can''t change a log by hand (%s rows)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  exception when others then
    r := r || format(E'\nok   Olive can''t change a log by hand (%s)', sqlerrm);
  end;
  begin
    insert into public.duet_logs (message_id, workspace_id, owner_id, title)
      values ((j ->> 'question_id')::uuid, ws, olive, 'Made up');
    r := r || E'\nFAIL Olive wrote a log by hand';
  exception when others then
    r := r || format(E'\nok   or write one (%s)', sqlerrm);
  end;

  -- An archived project and AI off --------------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  update public.projects set archived_at = now() where id = recall;
  perform set_config('role', 'authenticated', true);
  j := public.duet_told_read(ws, olive_chat);
  r := r || format(E'\n%s with Recall archived, Olive''s Bobbin has nowhere to log (%s)',
    case when not (j ->> 'act')::boolean and j ->> 'why' = 'no-projects' then 'ok  ' else 'FAIL' end, j);
  perform set_config('role', 'postgres', true);
  update public.projects set archived_at = null where id = recall;
  update public.workspaces set ai_on = false where id = ws;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_ada, true);
  j := public.duet_told_read(ws, chat);
  r := r || format(E'\n%s with AI off it doesn''t look (%s)',
    case when not (j ->> 'act')::boolean and j ->> 'why' = 'ai-off' then 'ok  ' else 'FAIL' end, j);
  perform set_config('request.headers', proof, true);
  begin
    perform public.duet_told_saved(ws, chat, said, true, 'Offer a trial', null, whiskr, null, null, now());
    r := r || E'\nFAIL it logged with AI off';
  exception when others then
    r := r || format(E'\nok   and saves nothing (%s)', sqlerrm);
  end;

  raise exception E'Tell your Bobbin checks (everything rolls back):%', r;
end;
$$;
