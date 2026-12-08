-- Access rule checks for the app build (the migrations named app_*, from 20261116011342).
-- Paste into the Supabase SQL editor and run it on a database with the seed,
-- after access_rules_check.sql. Like that one, it makes up people inside one
-- transaction (two Whiskr members, a Recall member and someone in no project),
-- tries what each should and shouldn't be able to do, then throws an error on
-- purpose so everything rolls back. The made-up people are put straight into a
-- project, so they have limited access to the workspace. The workspace's owner
-- signs in too, as a member, to start a project.
-- Read the results in that error message: every line should start with "ok".

do $$
declare
  r text := '';
  w_uid uuid := gen_random_uuid();   -- signs in as a Whiskr member
  w2_uid uuid := gen_random_uuid();  -- signs in as another Whiskr member
  c_uid uuid := gen_random_uuid();   -- signs in as a Recall member
  x_uid uuid := gen_random_uuid();   -- signs in, but is in no project
  k_uid uuid;                        -- the workspace's owner, a member
  w_profile uuid;
  w2_profile uuid;
  c_profile uuid;
  o_profile uuid;  -- someone who isn't in the workspace
  -- From the seed
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  -- Keller owns the workspace. His profile has his own email once he has signed in.
  keller uuid := coalesce(
    (select id from public.profiles where email = 'keller@whiskr.example'),
    (select owner_id from public.workspaces where name = 'Litterbox Labs')
  );
  trevor uuid := (select id from public.profiles where email = 'trevor@whiskr.example');
  jordan uuid := (select id from public.profiles where email = 'jordan.kim@studio.example');
  whiskr_brand uuid;
  recall_concept uuid;
  d_blue uuid;
  d_move uuid;
  d_five uuid;
  seed_clash uuid;
  w1 uuid;
  a15 uuid;
  k_posters uuid;
  poster_review uuid;
  brand_chat uuid;
  keller_duet_chat uuid;
  keller_action uuid;
  trevor_tool_chat uuid;
  keller_notice uuid;
  whiskr_artifacts int;
  recall_artifacts int;
  whiskr_activity int;
  whiskr_summaries int;
  -- Made during the checks
  my_action uuid;
  my_inbox uuid;
  v_project uuid;
  my_artifact uuid;
  my_artifact2 uuid;
  my_meeting uuid;
  my_decision uuid;
  my_tool_chat uuid;
  my_clash uuid;
  v_dm uuid;
  v_dm2 uuid;
  v_group uuid;
  k_msg uuid;
  my_msg uuid;
  my_duet uuid;
  my_duet_msg uuid;
  my_notice uuid;
  n int;
  v text;
  ok boolean;
begin
  select id into whiskr_brand from public.threads where project_id = whiskr and name = 'Brand';
  select id into recall_concept from public.threads where project_id = recall and name = 'Concept';
  select id into d_blue from public.decisions where project_id = whiskr and title = 'Change the brand color from red to blue';
  select id into d_move from public.decisions where project_id = whiskr and title = 'Make things move to get cats'' attention';
  select id into d_five from public.decisions where project_id = recall and title = 'Generate five practice questions from one course PDF';
  select c.id into seed_clash from public.clashes c join public.decisions d on d.id = c.decision_id
    where d.title = 'Make the end card red, like the old logo';
  select id into w1 from public.artifacts where project_id = whiskr and name = 'Brand guidelines';
  select id into a15 from public.artifacts where project_id = recall and name = 'Recall · working prototype';
  select id into k_posters from public.knots where project_id = whiskr and title = 'Change the posters from red to blue';
  select id into poster_review from public.meetings where project_id = whiskr and title = 'Poster and video review';
  select id into brand_chat from public.chats where name = 'Brand team';
  select id into keller_duet_chat from public.duet_chats where profile_id = keller limit 1;
  select id into keller_action from public.duet_actions where owner_id = keller limit 1;
  select id into trevor_tool_chat from public.tool_chats where profile_id = trevor limit 1;
  select id into keller_notice from public.notices where recipient_id = keller limit 1;
  select count(*) into whiskr_artifacts from public.artifacts where project_id = whiskr;
  select count(*) into recall_artifacts from public.artifacts where project_id = recall;
  select count(*) into whiskr_activity from public.activity where project_id = whiskr;
  select count(*) into whiskr_summaries from public.summaries where project_id = whiskr and profile_id is null;

  -- Made-up accounts and profiles, only inside this transaction.
  insert into auth.users (id, email, aud, role) values
    (w_uid, 'rls.whiskr@test.example', 'authenticated', 'authenticated'),
    (w2_uid, 'rls.whiskr2@test.example', 'authenticated', 'authenticated'),
    (c_uid, 'rls.recall@test.example', 'authenticated', 'authenticated'),
    (x_uid, 'rls.stranger@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (w_uid, 'Whiskr tester', 'rls.whiskr@test.example')
    returning id into w_profile;
  insert into public.profiles (user_id, name, email) values (w2_uid, 'Second tester', 'rls.whiskr2@test.example')
    returning id into w2_profile;
  insert into public.profiles (user_id, name, email) values (c_uid, 'Recall tester', 'rls.recall@test.example')
    returning id into c_profile;
  insert into public.project_members (project_id, profile_id) values
    (whiskr, w_profile), (whiskr, w2_profile), (recall, c_profile);
  insert into public.profiles (name, email) values ('Outside tester', 'rls.outside@test.example')
    returning id into o_profile;
  select user_id into k_uid from public.profiles where id = keller;
  if k_uid is null then
    k_uid := gen_random_uuid();
    insert into auth.users (id, email, aud, role) values (k_uid, 'rls.owner@test.example', 'authenticated', 'authenticated');
    update public.profiles set user_id = k_uid where id = keller;
  end if;

  -- What the server would have written for the Whiskr tester: a question their
  -- Duet passed on, a notice, a meeting invite, and a teammate's photo.
  insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary, question)
  values (whiskr, w_profile, trevor, 'asked', 'when the posters go up', 'When do the posters go up?')
  returning id into my_action;
  insert into public.notices (project_id, recipient_id, sender_id, by_whyspace, kind, summary)
  values (whiskr, w_profile, trevor, true, 'change', 'The brand changed to blue')
  returning id into my_inbox;
  insert into public.meeting_attendees (meeting_id, project_id, profile_id) values (poster_review, whiskr, w_profile);
  insert into storage.objects (bucket_id, name) values ('avatars', trevor || '/photo.png');

  -- Signed out -----------------------------------------------------------------
  perform set_config('role', 'anon', true);
  select count(*) into n from public.artifacts;
  r := r || format(E'\n%s signed out: sees no artifacts (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.search_all('purr');
    r := r || E'\nFAIL signed out: can search';
  exception when others then
    r := r || E'\nok   signed out: can''t search';
  end;
  perform set_config('role', 'none', true);

  -- Signed in, but in no project ----------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', x_uid, 'role', 'authenticated')::text, true);
  select (select count(*) from public.artifacts) + (select count(*) from public.meetings)
       + (select count(*) from public.chats) + (select count(*) from public.notices)
       + (select count(*) from public.activity) into n;
  r := r || format(E'\n%s outsider: sees no artifacts, meetings, chats, notices or activity (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.create_project(ws, 'Outsider project');
    r := r || E'\nFAIL outsider: started a project in Litterbox Labs';
  exception when others then
    r := r || E'\nok   outsider: can''t start a project in Litterbox Labs';
  end;
  perform set_config('role', 'none', true);

  -- The owner, a member of the workspace ------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', k_uid, 'role', 'authenticated')::text, true);
  begin
    v_project := public.create_project(ws, 'Tester project', null, 'rocket', 'leaf');
    select count(*) into n from public.projects where id = v_project;
    r := r || format(E'\n%s owner: a member starts a project and is in it (sees %s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
    perform public.add_project_member(v_project, w_profile);
    select count(*) into n from public.project_members where project_id = v_project and profile_id = w_profile;
    r := r || format(E'\n%s owner: adds the Whiskr member to it (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  exception when others then
    r := r || E'\nFAIL owner: couldn''t start a project (' || sqlerrm || ')';
  end;
  perform set_config('role', 'none', true);

  -- A Whiskr member --------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', w_uid, 'role', 'authenticated')::text, true);

  -- Projects, threads, pins and settings
  update public.projects set color = 'sky' where id = whiskr;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: changes Whiskr''s color (%s row changed)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  update public.projects set color = 'rose' where id = recall;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: can''t change Recall (%s rows changed)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    update public.projects set workspace_id = gen_random_uuid() where id = whiskr;
    r := r || E'\nFAIL Whiskr member: moved Whiskr to another workspace';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t move Whiskr to another workspace';
  end;
  begin
    perform public.create_project(ws, 'Another project');
    r := r || E'\nFAIL Whiskr member: started a project with limited access to the workspace';
  exception when others then
    r := r || format(E'\n%s Whiskr member: with limited access, can''t start a project (%s)', case when sqlerrm like 'With limited access you can''t start a project.%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  update public.threads set intent = 'Checking the rules.' where id = whiskr_brand;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: edits a thread''s intent (%s row changed)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  update public.threads set intent = 'Checking the rules.' where id = recall_concept;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: can''t edit a Recall thread (%s rows changed)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    update public.threads set project_id = v_project where id = whiskr_brand;
    r := r || E'\nFAIL Whiskr member: moved a thread to another project';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t move a thread to another project they''re in';
  end;
  update public.project_members set pinned = false where project_id = whiskr and profile_id = w_profile;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: unpins Whiskr for themselves (%s row changed)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  update public.project_members set pinned = false where project_id = whiskr and profile_id = keller;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: can''t unpin it for Keller (%s rows changed)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    update public.project_members set joined_at = now() - interval '1 year' where project_id = whiskr and profile_id = w_profile;
    r := r || E'\nFAIL Whiskr member: changed when they joined';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t change when they joined';
  end;
  begin
    insert into public.member_settings (duet_level) values ('draft');
    select count(*) into n from public.member_settings;
    r := r || format(E'\n%s Whiskr member: saves their settings and sees only theirs (saw %s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t save their settings (' || sqlerrm || ')';
  end;
  begin
    insert into public.member_settings (profile_id, duet_level) values (w2_profile, 'off');
    r := r || E'\nFAIL Whiskr member: saved someone else''s settings';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t save someone else''s settings';
  end;
  begin
    insert into public.hidden_threads (thread_id) values (whiskr_brand);
    r := r || E'\nok   Whiskr member: hides a Whiskr thread for themselves';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t hide a thread (' || sqlerrm || ')';
  end;
  begin
    insert into public.hidden_threads (thread_id) values (recall_concept);
    r := r || E'\nFAIL Whiskr member: hid a Recall thread';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t hide a thread outside their projects';
  end;

  -- Artifacts
  select count(*) into n from public.artifacts;
  r := r || format(E'\n%s Whiskr member: sees Whiskr''s %s artifacts and none of Recall''s (saw %s)',
    case when n = whiskr_artifacts then 'ok  ' else 'FAIL' end, whiskr_artifacts, n);
  begin
    insert into public.artifacts (project_id, thread_id, name, url) values (whiskr, whiskr_brand, 'Tester link', 'https://example.com')
    returning id into my_artifact;
    select added_by = w_profile into ok from public.artifacts where id = my_artifact;
    r := r || format(E'\n%s Whiskr member: adds an artifact, written as themselves', case when ok then 'ok  ' else 'FAIL' end);
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t add an artifact (' || sqlerrm || ')';
  end;
  begin
    insert into public.artifacts (project_id, name, url, added_by) values (whiskr, 'Pretending', 'https://example.com', trevor);
    r := r || E'\nFAIL Whiskr member: added an artifact as Trevor';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t add an artifact as someone else';
  end;
  begin
    insert into public.artifacts (project_id, name, url) values (recall, 'Sneaking in', 'https://example.com');
    r := r || E'\nFAIL Whiskr member: added an artifact to Recall';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t add an artifact to Recall';
  end;
  update public.artifacts set summary = 'Checked by a teammate' where id = w1;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: updates Trevor''s artifact (%s row changed)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  delete from public.artifacts where id = w1;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: can''t remove Trevor''s artifact (%s rows removed)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  insert into public.artifacts (project_id, name, body) values (whiskr, 'Pasted note', 'Some pasted text.') returning id into my_artifact2;
  delete from public.artifacts where id = my_artifact2;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: can''t delete a doc they added, only archive it (%s rows removed)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  -- The one delete the app makes: taking back the artifact of an upload that just failed.
  insert into public.artifacts (project_id, name, file_path) values (whiskr, 'Upload that failed', whiskr || '/x/failed.pdf') returning id into my_artifact2;
  delete from public.artifacts where id = my_artifact2;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: takes back the artifact of an upload that just failed (%s row removed)', case when n = 1 then 'ok  ' else 'FAIL' end, n);

  -- Meetings and milestones
  begin
    insert into public.meetings (project_id, title, starts_at, ends_at)
    values (whiskr, 'Tester meeting', now() + interval '1 day', now() + interval '1 day 30 minutes')
    returning id into my_meeting;
    insert into public.meeting_attendees (meeting_id, project_id, profile_id) values (my_meeting, whiskr, trevor);
    r := r || E'\nok   Whiskr member: schedules a meeting and invites Trevor';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t schedule a meeting (' || sqlerrm || ')';
  end;
  begin
    insert into public.meeting_attendees (meeting_id, project_id, profile_id) values (my_meeting, whiskr, jordan);
    r := r || E'\nFAIL Whiskr member: invited someone outside Whiskr to a Whiskr meeting';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t invite someone outside Whiskr to a meeting';
  end;
  delete from public.meetings where id = poster_review;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: can''t cancel Keller''s meeting (%s rows removed)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  update public.meeting_attendees set response = 'accepted' where meeting_id = poster_review and profile_id = w_profile;
  get diagnostics n = row_count;
  select responded_at is not null into ok from public.meeting_attendees where meeting_id = poster_review and profile_id = w_profile;
  r := r || format(E'\n%s Whiskr member: accepts their invite (%s row changed, time kept)', case when n = 1 and ok then 'ok  ' else 'FAIL' end, n);
  update public.meeting_attendees set response = 'declined' where meeting_id = poster_review and profile_id = keller;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: can''t answer Keller''s invite (%s rows changed)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.milestones (project_id, name, due_on) values (whiskr, 'Tester milestone', current_date + 30);
    r := r || E'\nok   Whiskr member: adds a milestone';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t add a milestone (' || sqlerrm || ')';
  end;

  -- Knots
  begin
    insert into public.knot_assignees (knot_id, project_id, profile_id) values (k_posters, whiskr, w_profile);
    insert into public.knot_comments (knot_id, body) values (k_posters, 'I can help with this.');
    r := r || E'\nok   Whiskr member: joins a knot and comments on it';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t join or comment on a knot (' || sqlerrm || ')';
  end;
  begin
    insert into public.knot_assignees (knot_id, project_id, profile_id) values (k_posters, whiskr, jordan);
    r := r || E'\nFAIL Whiskr member: put someone outside Whiskr on a knot';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t put someone outside Whiskr on a knot';
  end;
  begin
    insert into public.knot_comments (knot_id, author_id, body) values (k_posters, trevor, 'Pretending.');
    r := r || E'\nFAIL Whiskr member: commented as Trevor';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t comment as someone else';
  end;
  begin
    insert into public.knot_links (knot_id, project_id, decision_id) values (k_posters, whiskr, d_five);
    r := r || E'\nFAIL Whiskr member: linked a knot to a Recall decision';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t link a knot to another project''s decision';
  end;
  select count(*) into n from public.knot_comments where author_id = jordan;
  r := r || format(E'\n%s Whiskr member: doesn''t see Recall''s knot comments (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Decisions: guesses, confirming, AI chats and a decision's details
  begin
    insert into public.decisions (project_id, title, state) values (whiskr, 'A guess with no why yet', 'inferred');
    r := r || E'\nok   Whiskr member: logs a guess without a why';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t log a guess without a why (' || sqlerrm || ')';
  end;
  begin
    insert into public.decisions (project_id, thread_id, title, why, state)
    values (whiskr, whiskr_brand, 'Use zebra stripes on the tester card', 'Checking the rules.', 'inferred')
    returning id into my_decision;
    update public.decisions set state = 'confirmed', confirmed_by = trevor where id = my_decision;
    select confirmed_by = w_profile and confirmed_at is not null into ok from public.decisions where id = my_decision;
    r := r || format(E'\n%s Whiskr member: confirms their guess and it reads "Confirmed by" them, not who they typed', case when ok then 'ok  ' else 'FAIL' end);
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t confirm their guess (' || sqlerrm || ')';
  end;
  begin
    update public.decisions set state = 'confirmed' where author_id = w_profile and title = 'A guess with no why yet';
    get diagnostics n = row_count;
    r := r || format(E'\n%s Whiskr member: confirms a guess before its why (%s row changed)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t confirm a guess without a why (' || sqlerrm || ')';
  end;
  select count(*) into n from public.tool_chats;
  r := r || format(E'\n%s Whiskr member: doesn''t see anyone else''s AI chats (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.tool_chats (tool, title) values ('Claude', 'Tester chat') returning id into my_tool_chat;
    insert into public.decisions (project_id, title, state, logged_by_tool, tool_chat_id)
    values (whiskr, 'Logged from my own chat', 'inferred', 'Claude', my_tool_chat);
    r := r || E'\nok   Whiskr member: logs a guess from their own AI chat';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t log from their own AI chat (' || sqlerrm || ')';
  end;
  begin
    insert into public.tool_chats (profile_id, tool) values (trevor, 'Claude');
    r := r || E'\nFAIL Whiskr member: added an AI chat for Trevor';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t add an AI chat for someone else';
  end;
  begin
    insert into public.decisions (project_id, title, state, tool_chat_id) values (whiskr, 'From Trevor''s chat', 'inferred', trevor_tool_chat);
    r := r || E'\nFAIL Whiskr member: logged a decision from Trevor''s AI chat';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t log a decision from someone else''s AI chat';
  end;
  begin
    insert into public.decision_replies (decision_id, body) values (d_blue, 'Checking the rules.');
    r := r || E'\nok   Whiskr member: replies on Trevor''s decision';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t reply (' || sqlerrm || ')';
  end;
  begin
    insert into public.decision_replies (decision_id, author_id, body) values (d_blue, trevor, 'Pretending.');
    r := r || E'\nFAIL Whiskr member: replied as Trevor';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t reply as someone else';
  end;
  update public.decision_replies set body = 'Changed by someone else' where author_id = trevor;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: can''t edit Trevor''s reply (%s rows changed)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.decision_options (decision_id, title, why_not) values (my_decision, 'Plain stripes', 'Too quiet');
    insert into public.decision_links (project_id, decision_id, follows_id) values (whiskr, my_decision, d_blue);
    insert into public.decision_deciders (decision_id, project_id, profile_id) values (my_decision, whiskr, w2_profile);
    insert into public.decision_artifacts (project_id, decision_id, artifact_id) values (whiskr, my_decision, w1);
    r := r || E'\nok   Whiskr member: adds options, what it builds on, who decided with them and what it reaches';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t add a decision''s details (' || sqlerrm || ')';
  end;
  begin
    insert into public.decision_options (decision_id, title) values (d_blue, 'Sneaky option');
    r := r || E'\nFAIL Whiskr member: added an option to Trevor''s decision';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t add options to someone else''s decision';
  end;
  begin
    insert into public.decision_links (project_id, decision_id, follows_id) values (whiskr, d_blue, d_move);
    r := r || E'\nFAIL Whiskr member: said what Trevor''s decision builds on';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t say what someone else''s decision builds on';
  end;
  begin
    insert into public.decision_links (project_id, decision_id, follows_id) values (whiskr, my_decision, d_five);
    r := r || E'\nFAIL Whiskr member: built on a Recall decision';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t build on another project''s decision';
  end;
  begin
    insert into public.decision_deciders (decision_id, project_id, profile_id) values (my_decision, whiskr, jordan);
    r := r || E'\nFAIL Whiskr member: named someone outside Whiskr as a decider';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t name someone outside Whiskr as a decider';
  end;
  begin
    insert into public.decision_artifacts (project_id, decision_id, artifact_id) values (whiskr, my_decision, a15);
    r := r || E'\nFAIL Whiskr member: linked a decision to a Recall artifact';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t link a decision to another project''s artifact';
  end;
  begin
    insert into public.decision_sources (decision_id, kind, label, artifact_id) values (my_decision, 'doc', 'Recall prototype', a15);
    r := r || E'\nFAIL Whiskr member: used a Recall artifact as a source';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t use another project''s artifact as a source';
  end;

  -- Search, and clashes: only the person whose decision clashes answers
  select count(*) into n from public.search_all('zebra');
  r := r || format(E'\n%s Whiskr member: finds their decision by a word (found %s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*), count(*) filter (where project_id is distinct from whiskr) into n, v from public.search_all('purr');
  r := r || format(E'\n%s Whiskr member: search finds Whiskr''s purring sound and nothing from Recall (%s found, %s elsewhere)',
    case when n > 0 and v = '0' then 'ok  ' else 'FAIL' end, n, v);
  begin
    perform public.answer_clash(seed_clash, 'took_theirs');
    r := r || E'\nFAIL Whiskr member: answered Keller''s clash';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t answer a clash on someone else''s decision';
  end;
  begin
    insert into public.clashes (project_id, decision_id, clashes_with_id, note, raised_by)
    values (whiskr, my_decision, d_blue, 'Zebra stripes bring back red.', w_profile)
    returning id into my_clash;
    perform public.answer_clash(my_clash, 'kept_mine', 'The stripes are tiny.');
    select state = 'open' and answered_by = w_profile into ok from public.clashes where id = my_clash;
    r := r || format(E'\n%s Whiskr member: keeps their side with a reason, and the clash stays open', case when ok then 'ok  ' else 'FAIL' end);
    perform public.answer_clash(my_clash, 'took_theirs');
    select c.state = 'resolved' and d.withdrawn_at is not null into ok
    from public.clashes c join public.decisions d on d.id = c.decision_id where c.id = my_clash;
    r := r || format(E'\n%s Whiskr member: takes the other side, which resolves the clash and withdraws theirs', case when ok then 'ok  ' else 'FAIL' end);
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t answer their own clash (' || sqlerrm || ')';
  end;
  select count(*) into n from public.search_all('zebra');
  r := r || format(E'\n%s Whiskr member: a withdrawn decision leaves search (found %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Chats
  begin
    v_dm := public.start_chat(array[keller]);
    v_dm2 := public.start_chat(array[keller]);
    r := r || format(E'\n%s Whiskr member: opens their DM with Keller, the same one each time', case when v_dm = v_dm2 then 'ok  ' else 'FAIL' end);
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t open a DM (' || sqlerrm || ')';
  end;
  -- Chat is open within the workspace: you chat with anyone you can see in it. With limited
  -- access that isn't everyone.
  select count(*) into n from public.profiles where id = jordan;
  r := r || format(E'\n%s Whiskr member: doesn''t see Jordan, who is only in Recall (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.start_chat(array[jordan]);
    r := r || E'\nFAIL Whiskr member: started a chat with someone they can''t see';
  exception when others then
    r := r || format(E'\n%s Whiskr member: can''t chat with someone in the workspace they don''t see (%s)', case when sqlerrm = 'You can only chat with people in this workspace.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.start_chat(array[o_profile]);
    r := r || E'\nFAIL Whiskr member: started a chat with someone outside the workspace';
  exception when others then
    r := r || format(E'\n%s Whiskr member: is told the same about someone outside the workspace (%s)', case when sqlerrm = 'You can only chat with people in this workspace.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.start_chat(array[keller], null, array[recall_concept]);
    r := r || E'\nFAIL Whiskr member: linked a Recall thread to a chat';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t link a thread outside their projects';
  end;
  begin
    v_group := public.start_chat(array[keller, w2_profile], 'Tester group', array[whiskr_brand]);
    select count(*) into n from public.chat_threads where chat_id = v_group;
    r := r || format(E'\n%s Whiskr member: starts a group linked to Brand (%s thread linked)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t start a group (' || sqlerrm || ')';
  end;
  select count(*) into n from public.chats;
  r := r || format(E'\n%s Whiskr member: sees only the chats they''re in (saw %s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.chat_messages (chat_id, body) values (v_dm, 'Hi Keller.') returning id into my_msg;
    insert into public.chat_message_decisions (message_id, decision_id) values (my_msg, d_blue);
    r := r || E'\nok   Whiskr member: writes in their DM with a decision card';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t write in their DM (' || sqlerrm || ')';
  end;
  begin
    insert into public.chat_message_decisions (message_id, decision_id) values (my_msg, d_five);
    r := r || E'\nFAIL Whiskr member: put a Recall decision card on a message';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t put another project''s decision on a message';
  end;
  begin
    insert into public.chat_messages (chat_id, author_id, body) values (v_dm, keller, 'Pretending.');
    r := r || E'\nFAIL Whiskr member: wrote as Keller';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t write as someone else';
  end;
  begin
    insert into public.chat_messages (chat_id, body) values (brand_chat, 'Sneaking in.');
    r := r || E'\nFAIL Whiskr member: wrote in a chat they''re not in';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t write in a chat they''re not in';
  end;
  begin
    insert into public.chat_members (chat_id, profile_id) values (v_group, trevor);
    r := r || E'\nok   Whiskr member: adds Trevor to their group';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t add Trevor to their group (' || sqlerrm || ')';
  end;
  begin
    insert into public.chat_members (chat_id, profile_id) values (v_group, jordan);
    r := r || E'\nFAIL Whiskr member: added someone they can''t see to their group';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t add someone they don''t see to their group';
  end;
  begin
    insert into public.chat_members (chat_id, profile_id) values (v_group, o_profile);
    r := r || E'\nFAIL Whiskr member: added someone outside the workspace';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t add someone outside the workspace';
  end;
  -- Keller, a member, sees everyone in the workspace, so he adds Jordan. In a group with him,
  -- the tester sees who he is and can chat with him.
  perform set_config('request.jwt.claims', json_build_object('sub', k_uid, 'role', 'authenticated')::text, true);
  begin
    insert into public.chat_members (chat_id, profile_id) values (v_group, jordan);
    r := r || E'\nok   the owner: adds Jordan, who is in none of the tester''s projects, to the tester''s group';
  exception when others then
    r := r || E'\nFAIL the owner: couldn''t add Jordan to the tester''s group (' || sqlerrm || ')';
  end;
  begin
    insert into public.chat_members (chat_id, profile_id) values (v_group, o_profile);
    r := r || E'\nFAIL the owner: added someone outside the workspace to a group';
  exception when others then
    r := r || E'\nok   the owner: can''t add someone outside the workspace to a group';
  end;
  -- What's inside a project stays there: he links a Recall thread to the group and puts a Recall
  -- decision on a message, and the tester, who is only in Whiskr, gets neither.
  begin
    insert into public.chat_threads (chat_id, thread_id) values (v_group, recall_concept);
    insert into public.chat_messages (chat_id, body) values (v_group, 'Five questions, as decided.') returning id into k_msg;
    insert into public.chat_message_decisions (message_id, decision_id) values (k_msg, d_five);
    r := r || E'\nok   the owner: links a Recall thread to the group and writes there with a Recall decision';
  exception when others then
    r := r || E'\nFAIL the owner: couldn''t link a Recall thread or write in the group (' || sqlerrm || ')';
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', w_uid, 'role', 'authenticated')::text, true);
  select (select count(*) from public.profiles where id = jordan) * 10 + (select count(*) from public.projects where id = recall) into n;
  r := r || format(E'\n%s Whiskr member: in a group with Jordan, sees who he is, and still nothing of Recall (%s)', case when n = 10 then 'ok  ' else 'FAIL' end, n);
  select (select count(*) from public.chat_messages where id = k_msg) * 100
       + (select count(*) from public.threads where id = recall_concept) * 10
       + (select count(*) from public.decisions where id = d_five) into n;
  r := r || format(E'\n%s Whiskr member: reads what Keller wrote there, and sees neither the Recall thread nor the decision (%s)', case when n = 100 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.start_chat(array[jordan]);
    select count(*) into n from public.chats;
    r := r || format(E'\n%s Whiskr member: and now chats with him on his own (%s chats)', case when n = 3 then 'ok  ' else 'FAIL' end, n);
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t chat with someone in a group with them (' || sqlerrm || ')';
  end;
  begin
    insert into public.chat_members (chat_id, profile_id) values (v_dm, trevor);
    r := r || E'\nFAIL Whiskr member: added a third person to a DM';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t add a third person to a DM';
  end;
  insert into public.chat_messages (chat_id, body) values (v_group, 'Hello, group.');
  insert into public.chat_messages (chat_id, body, only_for_author) values (v_group, 'A note only I see.', true);

  -- Duet
  begin
    insert into public.duet_chats (title) values (null) returning id into my_duet;
    insert into public.duet_messages (chat_id, role, body) values (my_duet, 'member', 'Why is the brand blue?') returning id into my_duet_msg;
    insert into public.duet_message_refs (message_id, decision_id) values (my_duet_msg, d_blue);
    select count(*) into n from public.duet_chats;
    r := r || format(E'\n%s Whiskr member: chats with their Duet and sees only their own Duet chats (saw %s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t chat with their Duet (' || sqlerrm || ')';
  end;
  begin
    insert into public.duet_messages (chat_id, role, body) values (keller_duet_chat, 'member', 'Sneaking in.');
    r := r || E'\nFAIL Whiskr member: wrote in Keller''s Duet chat';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t write in someone else''s Duet chat';
  end;
  begin
    insert into public.duet_message_refs (message_id, decision_id) values (my_duet_msg, d_five);
    r := r || E'\nFAIL Whiskr member: cited a Recall decision';
  exception when others then
    r := r || E'\nok   Whiskr member: their Duet can''t cite another project''s decision';
  end;
  select count(*) into n from public.duet_actions;
  r := r || format(E'\n%s Whiskr member: sees only what their own Duet did (saw %s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  update public.duet_actions set answer = 'Next Friday.' where id = my_action;
  get diagnostics n = row_count;
  select answered_at is not null into ok from public.duet_actions where id = my_action;
  r := r || format(E'\n%s Whiskr member: answers what their Duet passed on (%s row changed, time kept)', case when n = 1 and ok then 'ok  ' else 'FAIL' end, n);
  begin
    update public.duet_actions set summary = 'Something else' where id = my_action;
    r := r || E'\nFAIL Whiskr member: rewrote what their Duet did';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t rewrite what their Duet did';
  end;
  update public.duet_actions set answer = 'Pretending.' where id = keller_action;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: can''t answer for Keller''s Duet (%s rows changed)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.duet_actions (project_id, owner_id, kind, summary) values (whiskr, w_profile, 'answered', 'made up');
    r := r || E'\nFAIL Whiskr member: wrote their Duet''s log from the app';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t write their Duet''s log from the app';
  end;

  -- Notices, skipped cards, activity, summaries and saved views
  select count(*) into n from public.notices;
  r := r || format(E'\n%s Whiskr member: sees only notices to them (saw %s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.notices (project_id, recipient_id, kind, need, summary, decision_id)
    values (whiskr, keller, 'review', 'decide', 'Can you check my zebra stripes?', my_decision)
    returning id into my_notice;
    insert into public.notice_artifacts (notice_id, project_id, artifact_id, context) values (my_notice, whiskr, w1, 'Brand guidelines');
    r := r || E'\nok   Whiskr member: asks Keller to review a decision, with an artifact';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t ask Keller to review (' || sqlerrm || ')';
  end;
  begin
    insert into public.notices (project_id, recipient_id, by_whyspace, kind, summary) values (whiskr, keller, true, 'alert', 'Pretending to be Whyspace');
    r := r || E'\nFAIL Whiskr member: sent a notice as Whyspace';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t send a notice as Whyspace';
  end;
  begin
    insert into public.notices (project_id, recipient_id, sender_id, kind, summary) values (whiskr, keller, trevor, 'review', 'Pretending to be Trevor');
    r := r || E'\nFAIL Whiskr member: sent a notice as Trevor';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t send a notice as someone else';
  end;
  begin
    insert into public.notice_artifacts (notice_id, project_id, artifact_id) values (my_inbox, whiskr, w1);
    r := r || E'\nFAIL Whiskr member: changed a notice Whyspace wrote';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t add to a notice Whyspace wrote';
  end;
  update public.notices set read_at = now() where id = my_inbox;
  get diagnostics n = row_count;
  r := r || format(E'\n%s Whiskr member: marks a notice read (%s row changed)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    update public.notices set summary = 'Something else' where id = my_inbox;
    r := r || E'\nFAIL Whiskr member: rewrote a notice';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t rewrite a notice';
  end;
  begin
    insert into public.skipped_needs (decision_id) values (d_blue);
    r := r || E'\nok   Whiskr member: skips a card for later';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t skip a card (' || sqlerrm || ')';
  end;
  begin
    insert into public.skipped_needs (decision_id) values (d_five);
    r := r || E'\nFAIL Whiskr member: skipped a Recall decision';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t skip a card from another project';
  end;
  begin
    insert into public.skipped_needs (notice_id) values (keller_notice);
    r := r || E'\nFAIL Whiskr member: skipped Keller''s notice';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t skip someone else''s notice';
  end;
  select count(*) into n from public.activity;
  r := r || format(E'\n%s Whiskr member: sees what Whiskr is working on and nothing from Recall (saw %s of %s)',
    case when n = whiskr_activity then 'ok  ' else 'FAIL' end, n, whiskr_activity);
  begin
    insert into public.activity (project_id, doing) values (whiskr, 'Checking the rules');
    r := r || E'\nok   Whiskr member: says what they''re working on';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t say what they''re working on (' || sqlerrm || ')';
  end;
  begin
    insert into public.activity (project_id, profile_id, doing) values (whiskr, trevor, 'Pretending');
    r := r || E'\nFAIL Whiskr member: said what Trevor is working on';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t say what someone else is working on';
  end;
  select count(*) into n from public.summaries;
  r := r || format(E'\n%s Whiskr member: reads Whiskr''s summaries but not ones written for Keller (saw %s of %s)',
    case when n = whiskr_summaries then 'ok  ' else 'FAIL' end, n, whiskr_summaries);
  begin
    insert into public.summaries (project_id, kind, body) values (whiskr, 'week', 'Made up.');
    r := r || E'\nFAIL Whiskr member: wrote a summary';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t write summaries (only the server does)';
  end;
  begin
    insert into public.saved_views (project_id, page, name, filters) values (whiskr, 'decisions', 'Zebra', '{"state": "all"}');
    select count(*) into n from public.saved_views;
    r := r || format(E'\n%s Whiskr member: saves a view and sees only their own (saw %s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t save a view (' || sqlerrm || ')';
  end;
  begin
    insert into public.saved_views (project_id, page, name) values (recall, 'knots', 'Sneaky');
    r := r || E'\nFAIL Whiskr member: saved a view in Recall';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t save a view in another project';
  end;
  select count(*) into n from public.my_connected_tools();
  r := r || format(E'\n%s Whiskr member: lists their connected AI tools (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Files
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('avatars', w_profile || '/me.png', w_uid::text);
    r := r || E'\nok   Whiskr member: uploads their photo';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t upload their photo (' || sqlerrm || ')';
  end;
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('avatars', trevor || '/fake.png', w_uid::text);
    r := r || E'\nFAIL Whiskr member: uploaded a photo for Trevor';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t upload someone else''s photo';
  end;
  select count(*) into n from storage.objects where bucket_id = 'avatars';
  r := r || format(E'\n%s Whiskr member: sees their photo and Trevor''s (saw %s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('project-covers', whiskr || '/cover.png', w_uid::text);
    r := r || E'\nok   Whiskr member: uploads a cover for Whiskr';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t upload a cover (' || sqlerrm || ')';
  end;
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('project-covers', recall || '/cover.png', w_uid::text);
    r := r || E'\nFAIL Whiskr member: uploaded a cover for Recall';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t upload a cover for another project';
  end;
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('artifact-files', whiskr || '/' || my_artifact || '/notes.txt', w_uid::text);
    r := r || E'\nok   Whiskr member: uploads a file for a Whiskr artifact';
  exception when others then
    r := r || E'\nFAIL Whiskr member: couldn''t upload an artifact file (' || sqlerrm || ')';
  end;
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('artifact-files', whiskr || '/' || a15 || '/sneaky.txt', w_uid::text);
    r := r || E'\nFAIL Whiskr member: filed an upload under a Recall artifact';
  exception when others then
    r := r || E'\nok   Whiskr member: can''t file an upload under another project''s artifact';
  end;
  perform set_config('role', 'none', true);

  -- Another Whiskr member, in the tester's group ---------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', w2_uid, 'role', 'authenticated')::text, true);
  select count(*) into n from public.chat_messages where chat_id = v_group;
  r := r || format(E'\n%s another member: sees the group''s two messages but not the tester''s private note (saw %s of 3)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.chats where id = v_dm;
  r := r || format(E'\n%s another member: doesn''t see the tester''s DM with Keller (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.notices;
  r := r || format(E'\n%s another member: doesn''t see notices between other people (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  -- A Recall member -----------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c_uid, 'role', 'authenticated')::text, true);
  select count(*) into n from public.artifacts;
  r := r || format(E'\n%s Recall member: sees Recall''s %s artifacts and none of Whiskr''s (saw %s)',
    case when n = recall_artifacts then 'ok  ' else 'FAIL' end, recall_artifacts, n);
  select count(*) into n from public.search_all('purr');
  r := r || format(E'\n%s Recall member: search finds nothing from Whiskr (found %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.knot_comments where author_id = jordan;
  r := r || format(E'\n%s Recall member: sees Jordan''s knot comment (saw %s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from storage.objects where bucket_id in ('artifact-files', 'project-covers');
  r := r || format(E'\n%s Recall member: sees no Whiskr covers or files (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  -- With limited access you see the photos of people in your projects, not of everyone in the workspace.
  select count(*) into n from storage.objects
    where bucket_id = 'avatars' and name in (trevor || '/photo.png', w_profile || '/me.png');
  r := r || format(E'\n%s Recall member: doesn''t see the photos of people who are only in Whiskr (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select (select count(*) from public.meetings where project_id = whiskr) + (select count(*) from public.chats)
       + (select count(*) from public.duet_actions) + (select count(*) from public.summaries where project_id = whiskr) into n;
  r := r || format(E'\n%s Recall member: sees no Whiskr meetings or summaries, and no one else''s chats or Duet (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  raise exception E'App access rule checks (all rolled back):%', r;
end;
$$;
