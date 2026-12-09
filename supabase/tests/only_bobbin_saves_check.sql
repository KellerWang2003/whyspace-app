-- Checks that only Bobbin saves Bobbin's work (the migration only_bobbin_saves_bobbins_work).
-- Paste into the Supabase SQL editor and run it on a database with the seed.
-- Like the other check files, it makes up people inside one transaction, tries what each should
-- and shouldn't be able to do, then throws an error on purpose so everything rolls back. Read the
-- results in that error message: every line should start with "ok".
--
-- The people: a member of Whiskr, and someone else with an account. The duet Edge Function is the
-- only one who can ask for a proof, with the secret key (the role service_role here).

do $$
declare
  r text := '';
  m_uid uuid := gen_random_uuid();   -- a Whiskr member
  o_uid uuid := gen_random_uuid();   -- someone else
  m_profile uuid;
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  as_member text;
  as_other text;
  as_tool text;
  proof uuid;
  other_proof uuid;
  step text;
  refused int := 0;
  steps text[] := array[
    $q$select public.log_ai_usage(%L::uuid, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1')$q$,
    $q$select public.connector_log_ai_usage(%L::uuid, 'clash', 'm', 'v', 0, 0, 0, 0, 1, 0, 'end', null)$q$,
    $q$select public.clash_judged(gen_random_uuid(), gen_random_uuid(), 'words', 'clear')$q$,
    $q$select public.connector_clash_judged(gen_random_uuid(), gen_random_uuid(), 'words', 'clear')$q$,
    $q$select public.clash_question_saved(gen_random_uuid(), 'A question I wrote myself?')$q$,
    $q$select public.clash_meanings('[]'::jsonb)$q$,
    $q$select public.connector_clash_meanings('[]'::jsonb)$q$,
    $q$select public.context_claim(%L::uuid)$q$,
    $q$select public.context_release(gen_random_uuid())$q$,
    $q$select public.context_written(gen_random_uuid(), 0, 'A doc I wrote myself.', now())$q$,
    $q$select public.duet_reply_saved(gen_random_uuid(), 'answered', 'An answer I wrote myself.')$q$,
    $q$select public.duet_log_saved(gen_random_uuid(), true, 'A decision I made up')$q$,
    $q$select public.duet_meetings_start(%L::uuid)$q$,
    $q$select public.duet_meetings_saved(%L::uuid, 'meeting', 'A meeting')$q$,
    $q$select public.duet_save_answer(%L::uuid, null, 'A question', 'An answer I wrote myself.')$q$
  ];
  n int;
  v text;
  u uuid;
begin
  insert into auth.users (id, email, aud, role) values
    (m_uid, 'proof.member@test.example', 'authenticated', 'authenticated'),
    (o_uid, 'proof.other@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (m_uid, 'Proof member', 'proof.member@test.example')
    returning id into m_profile;
  insert into public.profiles (user_id, name, email) values (o_uid, 'Proof other', 'proof.other@test.example');
  insert into public.project_members (project_id, profile_id) values (whiskr, m_profile);

  as_member := json_build_object('sub', m_uid, 'role', 'authenticated')::text;
  as_other := json_build_object('sub', o_uid, 'role', 'authenticated')::text;
  as_tool := json_build_object('sub', m_uid, 'role', 'authenticated', 'client_id', gen_random_uuid())::text;

  -- Asking for a proof ------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_member, true);
  begin
    perform public.duet_proof(m_uid);
    r := r || E'\nFAIL someone signed in was given a proof';
  exception when insufficient_privilege then
    r := r || E'\nok   someone signed in can''t ask for a proof';
  end;
  begin
    select count(*) into n from private.duet_proofs;
    r := r || E'\nFAIL someone signed in read the proofs';
  exception when insufficient_privilege then
    r := r || E'\nok   someone signed in can''t read the proofs';
  end;
  perform set_config('role', 'anon', true);
  begin
    perform public.duet_proof(m_uid);
    r := r || E'\nFAIL a visitor was given a proof';
  exception when insufficient_privilege then
    r := r || E'\nok   a visitor can''t ask for a proof';
  end;
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  proof := public.duet_proof(m_uid);
  other_proof := public.duet_proof(o_uid);
  r := r || format(E'\n%s the duet Edge Function is given one, a new one each time',
    case when proof is not null and other_proof is not null and proof <> other_proof then 'ok  ' else 'FAIL' end);
  begin
    perform public.duet_proof(null);
    r := r || E'\nFAIL a proof for nobody was given';
  exception when others then
    r := r || E'\nok   a proof is always for someone';
  end;

  -- The fourteen steps, with no proof ------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_member, true);
  perform set_config('request.headers', '{"user-agent":"a member, straight to the API"}', true);
  foreach step in array steps loop
    begin
      execute format(step, case when step like '%context_claim%' then whiskr else ws end);
      r := r || format(E'\nFAIL ran with no proof: %s', left(step, 60));
    exception when insufficient_privilege then
      get stacked diagnostics v = message_text;
      if v = 'Only Whyspace saves this.' then
        refused := refused + 1;
      else
        r := r || format(E'\nFAIL refused for another reason (%s): %s', v, left(step, 60));
      end if;
    when others then
      get stacked diagnostics v = message_text;
      r := r || format(E'\nFAIL got past the proof (%s): %s', v, left(step, 60));
    end;
  end loop;
  r := r || format(E'\n%s with no proof, every one of the 15 save steps turns a member away (%s)',
    case when refused = 15 then 'ok  ' else 'FAIL' end, refused);

  -- Proofs that don't count --------------------------------------------------------------------
  perform set_config('request.headers', '', true);
  begin
    perform public.log_ai_usage(ws, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1');
    r := r || E'\nFAIL saved with no headers at all';
  exception when insufficient_privilege then
    r := r || E'\nok   no headers at all: turned away';
  end;
  perform set_config('request.headers', 'not json', true);
  begin
    perform public.log_ai_usage(ws, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1');
    r := r || E'\nFAIL saved with headers that can''t be read';
  exception when insufficient_privilege then
    r := r || E'\nok   headers that can''t be read: turned away';
  end;
  perform set_config('request.headers', '{"x-whyspace-proof":"let me in"}', true);
  begin
    perform public.log_ai_usage(ws, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1');
    r := r || E'\nFAIL saved with a made-up proof';
  exception when insufficient_privilege then
    r := r || E'\nok   a made-up proof: turned away';
  end;
  perform set_config('request.headers', json_build_object('x-whyspace-proof', gen_random_uuid())::text, true);
  begin
    perform public.log_ai_usage(ws, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1');
    r := r || E'\nFAIL saved with a guessed proof';
  exception when insufficient_privilege then
    r := r || E'\nok   a guessed proof: turned away';
  end;
  perform set_config('request.headers', json_build_object('x-whyspace-proof', other_proof)::text, true);
  begin
    perform public.log_ai_usage(ws, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1');
    r := r || E'\nFAIL saved with someone else''s proof';
  exception when insufficient_privilege then
    r := r || E'\nok   someone else''s proof: turned away';
  end;

  -- The real one -------------------------------------------------------------------------------
  perform set_config('request.headers', json_build_object('x-whyspace-proof', proof)::text, true);
  u := public.log_ai_usage(ws, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1', 100, 0, 0, 60, 1, 0.01, 'end');
  r := r || format(E'\n%s with its own proof, the step saves', case when u is not null then 'ok  ' else 'FAIL' end);
  perform set_config('request.headers', json_build_object('X-Whyspace-Proof', proof, 'x-whyspace-proof', proof)::text, true);
  u := public.log_ai_usage(ws, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1');
  r := r || format(E'\n%s and again within the same call', case when u is not null then 'ok  ' else 'FAIL' end);

  -- The same proof in an AI tool's hands is still the member's, and the tool's own rules still hold.
  perform set_config('request.jwt.claims', as_tool, true);
  begin
    perform public.connector_clash_meanings('[]'::jsonb);
    r := r || E'\nFAIL a tool the member never allowed saved meanings';
  exception when others then
    get stacked diagnostics v = message_text;
    r := r || format(E'\n%s with a proof, a tool that isn''t allowed is still turned away by its own check (%s)',
      case when v <> 'Only Whyspace saves this.' then 'ok  ' else 'FAIL' end, v);
  end;

  -- It ends.
  perform set_config('role', 'none', true);
  update private.duet_proofs set expires_at = now() - interval '1 second' where id = proof;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_member, true);
  perform set_config('request.headers', json_build_object('x-whyspace-proof', proof)::text, true);
  begin
    perform public.log_ai_usage(ws, 'ask', 'claude-sonnet-5-5', 'house-1+ask-1');
    r := r || E'\nFAIL saved with a proof that had ended';
  exception when insufficient_privilege then
    r := r || E'\nok   a proof that has ended: turned away';
  end;
  perform set_config('role', 'service_role', true);
  perform public.duet_proof(m_uid);
  perform set_config('role', 'none', true);
  select count(*) into n from private.duet_proofs where id = proof;
  r := r || format(E'\n%s ended proofs are cleared when the next one is asked for (%s left)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- What people do themselves needs no proof.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_member, true);
  perform set_config('request.headers', '{}', true);
  select count(*) into n from public.decisions where project_id = whiskr;
  r := r || format(E'\n%s reading your project needs no proof (%s decisions)', case when n > 0 then 'ok  ' else 'FAIL' end, n);

  -- The request check ---------------------------------------------------------------------------
  perform set_config('request.path', '/rest/v1/decisions', true);
  perform set_config('request.headers', '{"accept-profile":"public"}', true);
  perform public.check_request();
  perform set_config('request.headers', '{"content-profile":"graphql_public"}', true);
  perform public.check_request();
  perform set_config('request.headers', '{}', true);
  perform public.check_request();
  perform set_config('request.headers', '', true);
  perform public.check_request();
  perform set_config('request.headers', 'not json', true);
  perform public.check_request();
  r := r || E'\nok   the request check lets the public part through, named or not';
  perform set_config('request.headers', '{"accept-profile":"private"}', true);
  begin
    perform public.check_request();
    r := r || E'\nFAIL a read of the private part got through';
  exception when insufficient_privilege then
    r := r || E'\nok   a read of the private part is turned away';
  end;
  perform set_config('request.headers', '{"content-profile":"private"}', true);
  begin
    perform public.check_request();
    r := r || E'\nFAIL a write to the private part got through';
  exception when insufficient_privilege then
    r := r || E'\nok   a write to the private part is turned away';
  end;
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('request.headers', '{"accept-profile":"public"}', true);
  perform public.check_request();
  perform set_config('request.headers', '{"accept-profile":"auth"}', true);
  begin
    perform public.check_request();
    r := r || E'\nFAIL a visitor''s read of the sign-ins got through';
  exception when insufficient_privilege then
    r := r || E'\nok   a visitor is checked the same way';
  end;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_tool, true);
  perform set_config('request.headers', '{}', true);
  perform set_config('request.path', '/rest/v1/rpc/connector_my_projects', true);
  perform public.check_request();
  perform set_config('request.path', '/rest/v1/decisions', true);
  begin
    perform public.check_request();
    r := r || E'\nFAIL an AI tool reached a table';
  exception when insufficient_privilege then
    r := r || E'\nok   an AI tool still reaches the connector''s functions and nothing else';
  end;

  perform set_config('role', 'none', true);
  raise exception E'Only Bobbin saves Bobbin''s work (all rolled back):%', r;
end;
$$;
