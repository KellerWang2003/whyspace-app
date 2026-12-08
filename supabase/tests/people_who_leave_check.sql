-- Checks for people who leave (migration keep_names_when_people_leave).
-- Paste into the Supabase SQL editor and run it on a database with the seed, like the other
-- checks. It makes up people inside one transaction, tries what should and shouldn't happen when
-- one of them leaves, then throws an error on purpose so everything rolls back. Every line in the
-- error message should start with "ok".
--
-- The people, all members of the pilot workspace, so in every project:
-- Ada stays. Ben leaves the workspace. Cy stays until his account is deleted at the end.
-- Then three workspaces of their own check who gets a workspace whose owner deletes their account.

do $$
declare
  r text := '';
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  a_uid uuid := gen_random_uuid();  -- Ada: stays
  b_uid uuid := gen_random_uuid();  -- Ben: leaves
  c_uid uuid := gen_random_uuid();  -- Cy: stays, then deletes his account
  ada uuid;
  ben uuid;
  cy uuid;
  tied1 uuid;      -- tied, on Ben, with Ada on it too
  tied2 uuid;      -- tied, on Ada, with Ben on it too
  open1 uuid;      -- open, on Ben, which Ben added
  adas uuid;       -- open, which Ada added
  past1 uuid;      -- over, Ben hosted, Ada and Ben went
  past2 uuid;      -- over, Ben hosted, then moved to a time that hasn't ended
  soon uuid;       -- hasn't ended, Ben scheduled and hosts it, Ada and Ben invited
  dec uuid;        -- Ada decided it with Ben
  dec2 uuid;       -- Ada's, nobody else on it yet
  adas_line uuid;  -- Ada's Duet told Ben something
  bens_line uuid;  -- Ben's own Duet's line
  from_ben uuid;   -- a notice Ben sent Ada
  to_ben uuid;     -- a notice Ada sent Ben
  art1 uuid;       -- Ben added it and owns it
  art2 uuid;       -- Ada added it, Ben owns it
  dm uuid;         -- Ada and Ben's DM
  grp uuid;        -- a group with Ada, Ben and Cy
  -- Workspaces of their own, for deleted accounts
  d_uid uuid := gen_random_uuid();
  e_uid uuid := gen_random_uuid();
  f_uid uuid := gen_random_uuid();
  j_uid uuid := gen_random_uuid();
  h_uid uuid := gen_random_uuid();
  l_uid uuid := gen_random_uuid();
  k_uid uuid := gen_random_uuid();
  dee uuid; eli uuid; fay uuid; gus uuid; jo uuid; hal uuid; ivy uuid; lou uuid; kim uuid;
  w1 uuid; w2 uuid; w3 uuid;
  v uuid;
  n int;
  b boolean;
  b2 boolean;
begin
  -- Made-up accounts and profiles, only inside this transaction.
  insert into auth.users (id, email, aud, role) values
    (a_uid, 'leave.ada@test.example', 'authenticated', 'authenticated'),
    (b_uid, 'leave.ben@test.example', 'authenticated', 'authenticated'),
    (c_uid, 'leave.cy@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (a_uid, 'Ada Stays', 'leave.ada@test.example')
    returning id into ada;
  insert into public.profiles (user_id, name, email) values (b_uid, 'Ben Leaves', 'leave.ben@test.example')
    returning id into ben;
  insert into public.profiles (user_id, name, email) values (c_uid, 'Cy Deletes', 'leave.cy@test.example')
    returning id into cy;
  perform private.add_to_workspace(ws, ada, false);
  perform private.add_to_workspace(ws, ben, false);
  perform private.add_to_workspace(ws, cy, false);

  -- Ben's work in Whiskr, past and open.
  insert into public.knots (project_id, title, state, assignee_id, created_by)
    values (whiskr, 'Leave test: tied on Ben', 'tied', ben, ada) returning id into tied1;
  insert into public.knot_assignees (knot_id, project_id, profile_id) values (tied1, whiskr, ada);
  insert into public.knots (project_id, title, state, assignee_id, created_by)
    values (whiskr, 'Leave test: tied on Ada', 'tied', ada, ada) returning id into tied2;
  insert into public.knot_assignees (knot_id, project_id, profile_id) values (tied2, whiskr, ben);
  insert into public.knots (project_id, title, state, assignee_id, created_by)
    values (whiskr, 'Leave test: open on Ben', 'open', ben, ben) returning id into open1;
  insert into public.knot_assignees (knot_id, project_id, profile_id) values (open1, whiskr, ada);
  insert into public.knots (project_id, title, state, assignee_id, created_by)
    values (whiskr, 'Leave test: Ada''s', 'open', ada, ada) returning id into adas;

  insert into public.meetings (project_id, title, starts_at, ends_at, host_id, created_by)
    values (whiskr, 'Leave test: past', now() - interval '2 days', now() - interval '2 days' + interval '1 hour', ben, ben)
    returning id into past1;
  insert into public.meetings (project_id, title, starts_at, ends_at, host_id, created_by)
    values (whiskr, 'Leave test: past, moved later', now() - interval '3 days', now() - interval '3 days' + interval '1 hour', ben, ben)
    returning id into past2;
  insert into public.meetings (project_id, title, starts_at, ends_at, host_id, created_by)
    values (whiskr, 'Leave test: soon', now() + interval '1 day', now() + interval '1 day' + interval '1 hour', ben, ben)
    returning id into soon;
  insert into public.meeting_attendees (meeting_id, project_id, profile_id) values
    (past1, whiskr, ada), (past1, whiskr, ben),
    (past2, whiskr, ada), (past2, whiskr, ben),
    (soon, whiskr, ada), (soon, whiskr, ben);

  insert into public.decisions (project_id, title, why, state, author_id)
    values (whiskr, 'Leave test: decided together', 'Testing.', 'confirmed', ada) returning id into dec;
  insert into public.decision_deciders (decision_id, project_id, profile_id) values (dec, whiskr, ben);
  insert into public.decisions (project_id, title, why, state, author_id)
    values (whiskr, 'Leave test: Ada alone', 'Testing.', 'confirmed', ada) returning id into dec2;

  insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary)
    values (whiskr, ada, ben, 'answered', 'Leave test: told Ben') returning id into adas_line;
  insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary)
    values (whiskr, ben, ada, 'answered', 'Leave test: told Ada') returning id into bens_line;

  insert into public.notices (project_id, recipient_id, sender_id, kind, summary)
    values (whiskr, ada, ben, 'mention', 'Leave test: from Ben') returning id into from_ben;
  insert into public.notices (project_id, recipient_id, sender_id, kind, summary)
    values (whiskr, ben, ada, 'mention', 'Leave test: to Ben') returning id into to_ben;

  insert into public.artifacts (project_id, name, url, owner_id, added_by)
    values (whiskr, 'Leave test: Ben''s', 'https://example.com/ben', ben, ben) returning id into art1;
  insert into public.artifacts (project_id, name, url, owner_id, added_by)
    values (whiskr, 'Leave test: Ada added, Ben owns', 'https://example.com/ada', ben, ada) returning id into art2;

  insert into public.chats (kind, created_by, workspace_id) values ('dm', ada, ws) returning id into dm;
  insert into public.chat_members (chat_id, profile_id) values (dm, ada), (dm, ben);
  insert into public.chat_messages (chat_id, author_id, body) values (dm, ben, 'Before I go');
  insert into public.chats (kind, name, created_by, workspace_id) values ('group', 'Leave test', ada, ws)
    returning id into grp;
  insert into public.chat_members (chat_id, profile_id) values (grp, ada), (grp, ben), (grp, cy);

  -- Ben leaves -----------------------------------------------------------------------
  perform private.take_out_of_workspace(ws, ben);

  select count(*) into n from public.project_members where profile_id = ben;
  r := r || format(E'\n%s Ben is in no project (in %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Past work keeps his name.
  select assignee_id = ben into b from public.knots where id = tied1;
  r := r || format(E'\n%s a tied knot stays on Ben', case when b then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.knot_assignees where knot_id = tied2 and profile_id = ben;
  r := r || format(E'\n%s Ben stays among a tied knot''s people', case when n = 1 then 'ok  ' else 'FAIL' end);
  select host_id = ben into b from public.meetings where id = past1;
  r := r || format(E'\n%s a meeting that''s over keeps Ben as its host', case when b then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.meeting_attendees where meeting_id = past1;
  r := r || format(E'\n%s a meeting that''s over keeps both its guests (has %s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.decision_deciders where decision_id = dec and profile_id = ben;
  r := r || format(E'\n%s Ben stays on the decision he decided with Ada', case when n = 1 then 'ok  ' else 'FAIL' end);
  select teammate_id = ben into b from public.duet_actions where id = adas_line;
  r := r || format(E'\n%s Ada''s Duet still says it told Ben', case when b then 'ok  ' else 'FAIL' end);
  select sender_id = ben into b from public.notices where id = from_ben;
  r := r || format(E'\n%s a notice Ben sent still says it''s from him', case when b then 'ok  ' else 'FAIL' end);
  select owner_id = ben into b from public.artifacts where id = art1;
  r := r || format(E'\n%s an artifact Ben owns still names him', case when b then 'ok  ' else 'FAIL' end);

  -- Open work lets him go.
  select assignee_id is null into b from public.knots where id = open1;
  r := r || format(E'\n%s an open knot on Ben is nobody''s now', case when b then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.knot_assignees where knot_id = open1 and profile_id = ada;
  r := r || format(E'\n%s Ada stays on that open knot', case when n = 1 then 'ok  ' else 'FAIL' end);
  select host_id is null into b from public.meetings where id = soon;
  r := r || format(E'\n%s a meeting that hasn''t ended has no host now', case when b then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.meeting_attendees where meeting_id = soon and profile_id = ben;
  r := r || format(E'\n%s Ben is off a meeting that hasn''t ended', case when n = 0 then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.meeting_attendees where meeting_id = soon and profile_id = ada;
  r := r || format(E'\n%s Ada stays on it', case when n = 1 then 'ok  ' else 'FAIL' end);

  -- What only he could see goes with him.
  select count(*) into n from public.duet_actions where id = bens_line;
  r := r || format(E'\n%s Ben''s own Duet''s lines go', case when n = 0 then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.notices where id = to_ben;
  r := r || format(E'\n%s notices to Ben go', case when n = 0 then 'ok  ' else 'FAIL' end);

  -- Past work with him can still change in other ways, and a tied knot that opens again lets
  -- go of him.
  begin
    update public.knots set title = 'Leave test: tied on Ben, renamed' where id = tied1;
    update public.decisions set why = 'Testing, again.' where id = dec;
    r := r || E'\nok   past work with Ben can still be renamed';
  exception when others then
    r := r || format(E'\nFAIL past work with Ben can''t be renamed: %s', sqlerrm);
  end;
  update public.knots set state = 'open' where id in (tied1, tied2);
  select assignee_id is null into b from public.knots where id = tied1;
  r := r || format(E'\n%s a tied knot on Ben that opens again is nobody''s', case when b then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.knot_assignees where knot_id = tied1 and profile_id = ada;
  r := r || format(E'\n%s Ada stays on it', case when n = 1 then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.knot_assignees where knot_id = tied2 and profile_id = ben;
  r := r || format(E'\n%s Ben is off the other tied knot once it opens again', case when n = 0 then 'ok  ' else 'FAIL' end);
  select assignee_id = ada into b from public.knots where id = tied2;
  r := r || format(E'\n%s it stays on Ada', case when b then 'ok  ' else 'FAIL' end);

  -- A meeting that was over and moves to a time that hasn't ended lets go of him.
  update public.meetings set starts_at = now() + interval '2 days', ends_at = now() + interval '2 days' + interval '1 hour'
  where id = past2;
  select host_id is null into b from public.meetings where id = past2;
  r := r || format(E'\n%s a meeting moved to later has no host now', case when b then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.meeting_attendees where meeting_id = past2 and profile_id = ben;
  r := r || format(E'\n%s Ben is off it', case when n = 0 then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.meeting_attendees where meeting_id = past2 and profile_id = ada;
  r := r || format(E'\n%s Ada stays on it', case when n = 1 then 'ok  ' else 'FAIL' end);

  -- Nothing new goes to him: anyone new on a piece of work is in its project.
  begin
    update public.knots set assignee_id = ben where id = adas;
    r := r || E'\nFAIL a knot can go to Ben';
  exception when others then
    r := r || E'\nok   a knot can''t go to Ben';
  end;
  begin
    insert into public.knot_assignees (knot_id, project_id, profile_id) values (adas, whiskr, ben);
    r := r || E'\nFAIL Ben can be put on a knot';
  exception when others then
    r := r || E'\nok   Ben can''t be put on a knot';
  end;
  begin
    insert into public.meeting_attendees (meeting_id, project_id, profile_id) values (soon, whiskr, ben);
    r := r || E'\nFAIL Ben can be invited to a meeting';
  exception when others then
    r := r || E'\nok   Ben can''t be invited to a meeting';
  end;
  begin
    update public.meetings set host_id = ben where id = soon;
    r := r || E'\nFAIL Ben can host a meeting';
  exception when others then
    r := r || E'\nok   Ben can''t host a meeting';
  end;
  begin
    insert into public.decision_deciders (decision_id, project_id, profile_id) values (dec2, whiskr, ben);
    r := r || E'\nFAIL a decision can be decided with Ben';
  exception when others then
    r := r || E'\nok   a decision can''t be decided with Ben';
  end;
  begin
    insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary)
      values (whiskr, ada, ben, 'answered', 'Leave test: told Ben again');
    r := r || E'\nFAIL a Duet can tell Ben something new';
  exception when others then
    r := r || E'\nok   a Duet can''t tell Ben something new';
  end;
  begin
    insert into public.notices (project_id, recipient_id, sender_id, kind, summary)
      values (whiskr, ada, ben, 'mention', 'Leave test: from Ben again');
    r := r || E'\nFAIL a notice can be from Ben';
  exception when others then
    r := r || E'\nok   a notice can''t be from Ben';
  end;
  begin
    insert into public.artifacts (project_id, name, url, owner_id, added_by)
      values (whiskr, 'Leave test: new', 'https://example.com/new', ben, ada);
    r := r || E'\nFAIL an artifact can belong to Ben';
  exception when others then
    r := r || E'\nok   an artifact can''t belong to Ben';
  end;
  begin
    update public.knots set assignee_id = cy where id = adas;
    insert into public.knot_assignees (knot_id, project_id, profile_id) values (adas, whiskr, ada);
    insert into public.decision_deciders (decision_id, project_id, profile_id) values (dec2, whiskr, cy);
    r := r || E'\nok   work can still go to people in the project';
  exception when others then
    r := r || format(E'\nFAIL work can''t go to people in the project: %s', sqlerrm);
  end;

  -- Work whose person left can still be cleared, by anyone in the project.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c_uid, 'role', 'authenticated')::text, true);
  select private.can_remove_artifact(art1), private.can_remove_artifact(art2) into b, b2;
  r := r || format(E'\n%s Cy can remove the stored file of an artifact nobody here added or owns', case when b then 'ok  ' else 'FAIL' end);
  r := r || format(E'\n%s but not of one Ada added', case when not b2 then 'ok  ' else 'FAIL' end);
  delete from public.meetings where id = soon;
  delete from public.knots where id = open1;
  delete from public.knots where id = adas;
  delete from public.artifacts where id = art1;
  delete from public.artifacts where id = art2;
  perform set_config('role', 'none', true);
  select count(*) into n from public.meetings where id = soon;
  r := r || format(E'\n%s Cy can cancel a meeting Ben scheduled', case when n = 0 then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.knots where id = open1;
  r := r || format(E'\n%s Cy can delete a knot Ben added', case when n = 0 then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.knots where id = adas;
  r := r || format(E'\n%s Cy still can''t delete a knot Ada added', case when n = 1 then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.artifacts where id = art1;
  r := r || format(E'\n%s nobody deletes an artifact, whoever added it: Cy archives it instead (nothing_deletes_a_decision)', case when n = 1 then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.artifacts where id = art2;
  r := r || format(E'\n%s Cy still can''t remove an artifact Ada added', case when n = 1 then 'ok  ' else 'FAIL' end);

  -- A DM with someone who left stays, to read. A group goes on.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a_uid, 'role', 'authenticated')::text, true);
  select count(*) into n from public.chat_messages where chat_id = dm;
  r := r || format(E'\n%s Ada can still read her DM with Ben (%s message)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.chat_messages (chat_id, author_id, body) values (dm, ada, 'Are you there?');
    r := r || E'\nFAIL Ada can still write to Ben';
  exception when others then
    r := r || E'\nok   Ada can''t write to Ben anymore';
  end;
  begin
    insert into public.chat_messages (chat_id, author_id, body, by_duet, only_for_author)
      values (dm, ada, 'Saved as your decision.', true, true);
    insert into public.chat_messages (chat_id, author_id, body) values (grp, ada, 'Still here.');
    r := r || E'\nok   a note only Ada sees still goes in the DM, and the group goes on';
  exception when others then
    r := r || format(E'\nFAIL Ada can''t write a note to herself or in the group: %s', sqlerrm);
  end;
  perform set_config('role', 'none', true);

  -- A deleted account leaves every workspace -------------------------------------------
  delete from auth.users where id = c_uid;
  select left_at is not null into b from public.workspace_members where workspace_id = ws and profile_id = cy;
  r := r || format(E'\n%s Cy is out of the pilot once his account is deleted', case when b then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.project_members where profile_id = cy;
  r := r || format(E'\n%s and in none of its projects (in %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.profiles where id = cy and user_id is null and name = 'Cy Deletes';
  r := r || format(E'\n%s his name stays for his past work', case when n = 1 then 'ok  ' else 'FAIL' end);

  -- A workspace he owned goes to the member with an account who joined it first, members before
  -- people with limited access.
  insert into auth.users (id, email, aud, role) values
    (d_uid, 'leave.dee@test.example', 'authenticated', 'authenticated'),
    (e_uid, 'leave.eli@test.example', 'authenticated', 'authenticated'),
    (f_uid, 'leave.fay@test.example', 'authenticated', 'authenticated'),
    (j_uid, 'leave.jo@test.example', 'authenticated', 'authenticated'),
    (h_uid, 'leave.hal@test.example', 'authenticated', 'authenticated'),
    (l_uid, 'leave.lou@test.example', 'authenticated', 'authenticated'),
    (k_uid, 'leave.kim@test.example', 'authenticated', 'authenticated');
  insert into public.profiles (user_id, name, email) values (d_uid, 'Dee', 'leave.dee@test.example') returning id into dee;
  insert into public.profiles (user_id, name, email) values (e_uid, 'Eli', 'leave.eli@test.example') returning id into eli;
  insert into public.profiles (user_id, name, email) values (f_uid, 'Fay', 'leave.fay@test.example') returning id into fay;
  insert into public.profiles (user_id, name, email) values (null, 'Gus', 'leave.gus@test.example') returning id into gus;
  insert into public.profiles (user_id, name, email) values (j_uid, 'Jo', 'leave.jo@test.example') returning id into jo;
  insert into public.profiles (user_id, name, email) values (h_uid, 'Hal', 'leave.hal@test.example') returning id into hal;
  insert into public.profiles (user_id, name, email) values (null, 'Ivy', 'leave.ivy@test.example') returning id into ivy;
  insert into public.profiles (user_id, name, email) values (l_uid, 'Lou', 'leave.lou@test.example') returning id into lou;
  insert into public.profiles (user_id, name, email) values (k_uid, 'Kim', 'leave.kim@test.example') returning id into kim;

  -- Dee's: Gus joined first but has no account, Eli next with limited access, then Jo and Fay.
  insert into public.workspaces (name, owner_id) values ('Leave test one', dee) returning id into w1;
  perform private.add_to_workspace(w1, gus, false);
  perform private.add_to_workspace(w1, eli, true);
  perform private.add_to_workspace(w1, jo, false);
  perform private.add_to_workspace(w1, fay, false);
  update public.workspace_members set joined_at = now() - interval '6 days' where workspace_id = w1 and profile_id = dee;
  update public.workspace_members set joined_at = now() - interval '5 days' where workspace_id = w1 and profile_id = gus;
  update public.workspace_members set joined_at = now() - interval '4 days' where workspace_id = w1 and profile_id = eli;
  update public.workspace_members set joined_at = now() - interval '2 days' where workspace_id = w1 and profile_id = jo;
  update public.workspace_members set joined_at = now() - interval '1 day' where workspace_id = w1 and profile_id = fay;
  -- Hal's: only Ivy, who has no account.
  insert into public.workspaces (name, owner_id) values ('Leave test two', hal) returning id into w2;
  perform private.add_to_workspace(w2, ivy, false);
  -- Lou's: only Kim, with limited access.
  insert into public.workspaces (name, owner_id) values ('Leave test three', lou) returning id into w3;
  perform private.add_to_workspace(w3, kim, true);

  delete from auth.users where id in (d_uid, h_uid, l_uid);
  select owner_id into v from public.workspaces where id = w1;
  r := r || format(E'\n%s Dee''s workspace goes to Jo, the first member with an account (went to %s)',
    case when v = jo then 'ok  ' else 'FAIL' end, coalesce((select name from public.profiles where id = v), 'nobody'));
  select left_at is not null into b from public.workspace_members where workspace_id = w1 and profile_id = dee;
  r := r || format(E'\n%s and Dee is out of it', case when b then 'ok  ' else 'FAIL' end);
  select owner_id = hal into b from public.workspaces where id = w2;
  r := r || format(E'\n%s Hal''s workspace, with nobody else who has an account, stays his', case when b then 'ok  ' else 'FAIL' end);
  select left_at is null into b from public.workspace_members where workspace_id = w2 and profile_id = hal;
  r := r || format(E'\n%s and he stays in it, so it''s his again if he comes back', case when b then 'ok  ' else 'FAIL' end);
  select owner_id = kim into b from public.workspaces where id = w3;
  r := r || format(E'\n%s Lou''s workspace goes to Kim, who had limited access', case when b then 'ok  ' else 'FAIL' end);
  select not limited into b from public.workspace_members where workspace_id = w3 and profile_id = kim;
  r := r || format(E'\n%s and Kim is a member now, as an owner is', case when b then 'ok  ' else 'FAIL' end);

  raise exception E'People who leave: rolled back on purpose. Results:%', r;
end;
$$;
