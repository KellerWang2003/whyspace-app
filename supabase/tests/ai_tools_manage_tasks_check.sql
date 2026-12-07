-- Checks for AI tools finding, adding and changing tasks (the migration ai_tools_manage_tasks).
-- Paste into the Supabase SQL editor and run it on a database with the seed, after that
-- migration. Like the other check files, it makes up people and tools inside one
-- transaction, tries what each should and shouldn't be able to do, then throws an error on
-- purpose so everything rolls back.
-- Read the results in that error message: every line should start with "ok".
--
-- Each API request is its own transaction, so between requests these checks switch the
-- connector's pass off again by hand (the "new request" lines).

do $$
declare
  r text := '';
  m_uid uuid := gen_random_uuid();   -- a member of Litterbox Labs
  o_uid uuid := gen_random_uuid();   -- another member, also called Morgan
  l_uid uuid := gen_random_uuid();   -- someone with limited access, in Whiskr only
  m_profile uuid;
  o_profile uuid;
  l_profile uuid;
  claude uuid := gen_random_uuid();
  chatgpt uuid := gen_random_uuid();
  -- From the seed
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  holiday uuid := (select id from public.projects where name = 'Holiday campaign');
  labs uuid := (select workspace_id from public.projects where name = 'Whiskr');
  kelly uuid := (select id from public.profiles where email = 'kelly@whiskr.example');
  trevor uuid := (select id from public.profiles where email = 'trevor@whiskr.example');
  christine uuid := (select id from public.profiles where email = 'christine@whiskr.example');
  keller uuid := (select id from public.profiles where email = 'keller@whiskr.example');
  w_thread uuid := (select id from public.threads where project_id = (select id from public.projects where name = 'Whiskr') and archived_at is null order by position limit 1);
  w_thread2 uuid := (select id from public.threads where project_id = (select id from public.projects where name = 'Whiskr') and archived_at is null order by position offset 1 limit 1);
  r_thread uuid := (select id from public.threads where project_id = (select id from public.projects where name = 'Recall') order by position limit 1);
  w_decision uuid := (select id from public.decisions where project_id = (select id from public.projects where name = 'Whiskr') and withdrawn_at is null order by decided_at limit 1);
  r_decision uuid := (select id from public.decisions where project_id = (select id from public.projects where name = 'Recall') and withdrawn_at is null order by decided_at limit 1);
  r_task uuid := (select id from public.knots where project_id = (select id from public.projects where name = 'Recall') and state <> 'tied' order by created_at limit 1);
  -- Made during the checks
  as_member text;
  as_claude text;
  as_chatgpt text;
  as_limited_claude text;
  j jsonb;
  made uuid;
  team uuid;
  nobodys uuid;
  hol uuid;
  archived_thread uuid;
  n int;
  v text;
  open_in_whiskr int;
  done_in_whiskr int;
begin
  -- Made-up accounts, tools and connections, only inside this transaction.
  insert into auth.users (id, email) values
    (m_uid, 'tasks.member@test.example'), (o_uid, 'tasks.other@test.example'), (l_uid, 'tasks.limited@test.example');
  insert into public.profiles (user_id, name, email) values (m_uid, 'Morgan Member', 'tasks.member@test.example')
    returning id into m_profile;
  insert into public.profiles (user_id, name, email) values (o_uid, 'Morgan Other', 'tasks.other@test.example')
    returning id into o_profile;
  insert into public.profiles (user_id, name, email) values (l_uid, 'Lee Limited', 'tasks.limited@test.example')
    returning id into l_profile;
  insert into public.workspace_members (workspace_id, profile_id, limited) values
    (labs, m_profile, false), (labs, o_profile, false);
  insert into public.project_members (project_id, profile_id) values (whiskr, l_profile);
  insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_name, client_type, token_endpoint_auth_method) values
    (claude, 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code,refresh_token', 'Claude', 'public', 'none'),
    (chatgpt, 'dynamic', 'https://chatgpt.com/connector_platform_oauth_redirect', 'authorization_code,refresh_token', 'ChatGPT', 'public', 'none');
  insert into auth.oauth_consents (id, user_id, client_id, scopes) values
    (gen_random_uuid(), m_uid, claude, 'email'), (gen_random_uuid(), m_uid, chatgpt, 'email'),
    (gen_random_uuid(), l_uid, claude, 'email');
  insert into public.threads (project_id, name, archived_at) values (whiskr, 'Old thread', now())
    returning id into archived_thread;

  as_member := json_build_object('sub', m_uid, 'role', 'authenticated')::text;
  as_claude := json_build_object('sub', m_uid, 'role', 'authenticated', 'client_id', claude)::text;
  as_chatgpt := json_build_object('sub', m_uid, 'role', 'authenticated', 'client_id', chatgpt)::text;
  as_limited_claude := json_build_object('sub', l_uid, 'role', 'authenticated', 'client_id', claude)::text;

  select count(*) filter (where state <> 'tied'), count(*) filter (where state = 'tied')
  into open_in_whiskr, done_in_whiskr from public.knots where project_id = whiskr;
  select count(*) into n from public.project_members where profile_id = m_profile and project_id in (whiskr, recall);
  r := r || format(E'\n%s setup: Morgan is in every project (%s of 2), Whiskr has %s open and %s done tasks, threads and decisions to use',
    case when n = 2 and open_in_whiskr > 0 and done_in_whiskr > 0 and w_thread is not null and w_thread2 is not null
              and r_thread is not null and w_decision is not null and r_decision is not null and r_task is not null
         then 'ok  ' else 'FAIL' end, n, open_in_whiskr, done_in_whiskr);

  -- Finding tasks ------------------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_claude, true);
  j := public.connector_find_tasks(null, whiskr, null, null, null, null, 50);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s find: open tasks by default, in progress first (%s of %s, first %s)',
    case when jsonb_array_length(j -> 'tasks') = open_in_whiskr
              and not exists (select 1 from jsonb_array_elements(j -> 'tasks') t where t ->> 'status' = 'done')
              and j -> 'tasks' -> 0 ->> 'status' = 'in_progress'
              and j -> 'tasks' -> 0 ->> 'project' = 'Whiskr' and j -> 'tasks' -> 0 ? 'assignees'
         then 'ok  ' else 'FAIL' end, jsonb_array_length(j -> 'tasks'), open_in_whiskr, j -> 'tasks' -> 0 ->> 'status');

  j := public.connector_find_tasks(null, whiskr, null, null, 'done', null, 50);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s find: done ones when asked, each with the day it was done (%s of %s)',
    case when jsonb_array_length(j -> 'tasks') = done_in_whiskr
              and not exists (select 1 from jsonb_array_elements(j -> 'tasks') t where t ->> 'status' <> 'done' or not t ? 'done_on')
         then 'ok  ' else 'FAIL' end, jsonb_array_length(j -> 'tasks'), done_in_whiskr);

  j := public.connector_find_tasks(null, whiskr, null, 'kelly', 'all', null, 50);
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.knots k
  where k.project_id = whiskr and (k.assignee_id = kelly or exists (select 1 from public.knot_assignees a where a.knot_id = k.id and a.profile_id = kelly));
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s find: a first name finds the tasks that person is on (%s of %s)',
    case when jsonb_array_length(j -> 'tasks') = n and n > 0 then 'ok  ' else 'FAIL' end, jsonb_array_length(j -> 'tasks'), n);

  j := public.connector_find_tasks('posters', null, null, null, 'all', null, 50);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s find: words find the tasks that have them (%s)',
    case when jsonb_array_length(j -> 'tasks') >= 1
              and not exists (select 1 from jsonb_array_elements(j -> 'tasks') t
                              where lower((t ->> 'title') || coalesce(t ->> 'description', '')) not like '%poster%')
         then 'ok  ' else 'FAIL' end, jsonb_array_length(j -> 'tasks'));

  j := public.connector_find_tasks(null, null, null, null, 'all', null, 50);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s find: across every project Morgan is in, Recall''s too (%s)',
    case when exists (select 1 from jsonb_array_elements(j -> 'tasks') t where (t ->> 'project_id')::uuid = recall)
              and exists (select 1 from jsonb_array_elements(j -> 'tasks') t where (t ->> 'project_id')::uuid = whiskr)
         then 'ok  ' else 'FAIL' end, jsonb_array_length(j -> 'tasks'));

  j := public.connector_find_tasks(null, null, null, 'me', null, null, 50);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s find: me finds nothing before Morgan is on a task (%s)',
    case when jsonb_array_length(j -> 'tasks') = 0 then 'ok  ' else 'FAIL' end, jsonb_array_length(j -> 'tasks'));

  begin
    perform public.connector_find_tasks(null, whiskr, null, 'Morgan', null, null, 50);
    r := r || E'\nFAIL find: guessed which Morgan';
  exception when others then
    r := r || format(E'\n%s find: a first name two people share asks for the full name (%s)',
      case when sqlerrm like 'More than one person in Whiskr goes by Morgan: Morgan Member, Morgan Other.%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_find_tasks(null, whiskr, null, null, 'finished', null, 50);
    r := r || E'\nFAIL find: took a status it doesn''t have';
  exception when others then
    r := r || format(E'\n%s find: a status it doesn''t have is turned away (%s)',
      case when sqlerrm like 'Send status as open, to_do%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request

  -- Adding a task ------------------------------------------------------------------------------------
  j := public.connector_create_task(whiskr, '  Write   the press note ', w_thread, 'Two paragraphs for the launch.', null, '2026-12-18', w_decision);
  perform set_config('whyspace.connector', '', true);  -- new request
  made := (j -> 'task' ->> 'id')::uuid;
  r := r || format(E'\n%s create: adds a task on Morgan, named as sent without the extra spaces (%s)',
    case when j ->> 'saved' = 'new' and j -> 'task' ->> 'title' = 'Write the press note' and j -> 'task' ->> 'status' = 'to_do'
              and j -> 'task' -> 'assignees' = '["Morgan Member"]'::jsonb and j -> 'task' ->> 'due_on' = '2026-12-18'
              and (j -> 'task' ->> 'thread_id')::uuid = w_thread and (j -> 'task' -> 'from_decision' ->> 'id')::uuid = w_decision
              and j -> 'task' ->> 'added_by' = 'Morgan Member'
         then 'ok  ' else 'FAIL' end, j);
  perform set_config('role', 'none', true);
  select count(*) into n from public.knots
  where id = made and created_by = m_profile and assignee_id = m_profile and state = 'open' and project_id = whiskr;
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s create: saved in Morgan''s name, as if added in Whyspace', case when n = 1 then 'ok  ' else 'FAIL' end);

  j := public.connector_create_task(whiskr, 'WRITE THE PRESS NOTE', w_thread);
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.knots where project_id = whiskr and lower(title) = 'write the press note';
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s create: the same title still open in the same thread finds the task already there (%s, %s row)',
    case when j ->> 'saved' = 'exists' and (j -> 'task' ->> 'id')::uuid = made and n = 1 then 'ok  ' else 'FAIL' end, j ->> 'saved', n);

  j := public.connector_create_task(whiskr, 'Film the cat cafe', w_thread, null, array['kelly', 'Trevor', 'Kelly']);
  perform set_config('whyspace.connector', '', true);  -- new request
  team := (j -> 'task' ->> 'id')::uuid;
  perform set_config('role', 'none', true);
  select count(*) into n from public.knots k where k.id = team and k.assignee_id = kelly
    and (select array_agg(a.profile_id) from public.knot_assignees a where a.knot_id = k.id) = array[trevor];
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s create: on the people named, the first one owns it, each once (%s)',
    case when n = 1 and j -> 'task' -> 'assignees' = '["Kelly", "Trevor"]'::jsonb then 'ok  ' else 'FAIL' end, j -> 'task' -> 'assignees');

  j := public.connector_create_task(whiskr, 'Pick a cafe', null, null, array[]::text[]);
  perform set_config('whyspace.connector', '', true);  -- new request
  nobodys := (j -> 'task' ->> 'id')::uuid;
  r := r || format(E'\n%s create: an empty list leaves it on nobody, and no thread keeps it on the project (%s)',
    case when j ->> 'saved' = 'new' and not (j -> 'task' ? 'assignees') and not (j -> 'task' ? 'thread_id') then 'ok  ' else 'FAIL' end, j -> 'task');

  begin
    perform public.connector_create_task(whiskr, 'For a stranger', null, null, array['Jordan']);
    r := r || E'\nFAIL create: put someone outside the project on a task';
  exception when others then
    r := r || format(E'\n%s create: someone outside the project is turned away, with who is in it (%s)',
      case when sqlerrm like 'Nobody in Whiskr goes by Jordan. People in Whiskr: Christine, Keller, Kelly, %Trevor.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_create_task(whiskr, '   ');
    r := r || E'\nFAIL create: added a task with no title';
  exception when others then
    r := r || format(E'\n%s create: a task needs a title (%s)', case when sqlerrm = 'A task needs a title.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_create_task(whiskr, repeat('t', 201));
    r := r || E'\nFAIL create: added a task with a 201 character title';
  exception when others then
    r := r || format(E'\n%s create: a title stays under 200 characters (%s)', case when sqlerrm like 'Keep the title under 200%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_create_task(whiskr, 'Wrong place', r_thread);
    r := r || E'\nFAIL create: put a Whiskr task in a Recall thread';
  exception when others then
    r := r || format(E'\n%s create: a thread from another project is turned away (%s)', case when sqlerrm like 'That thread isn''t in this project%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_create_task(whiskr, 'In the attic', archived_thread);
    r := r || E'\nFAIL create: added a task to an archived thread';
  exception when others then
    r := r || format(E'\n%s create: an archived thread asks to restore it first (%s)', case when sqlerrm like 'That thread is archived%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_create_task(whiskr, 'From elsewhere', null, null, null, null, r_decision);
    r := r || E'\nFAIL create: tied a Whiskr task to a Recall decision';
  exception when others then
    r := r || format(E'\n%s create: a decision from another project is turned away (%s)', case when sqlerrm = 'That decision isn''t in this project.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_create_task(gen_random_uuid(), 'Nowhere');
    r := r || E'\nFAIL create: added a task to a project that isn''t there';
  exception when others then
    r := r || format(E'\n%s create: a project that isn''t theirs is turned away (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request

  -- One task in full ---------------------------------------------------------------------------------
  j := public.connector_task(made);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s get: the task with its description and the decision it came from',
    case when (j ->> 'id')::uuid = made and j ->> 'description' = 'Two paragraphs for the launch.'
              and j -> 'from_decision' ? 'title' and not (j ? 'comments') then 'ok  ' else 'FAIL' end);
  begin
    perform public.connector_task(gen_random_uuid());
    r := r || E'\nFAIL get: found a task that isn''t there';
  exception when others then
    r := r || format(E'\n%s get: a task that isn''t theirs is turned away (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request

  -- Changing a task ----------------------------------------------------------------------------------
  j := public.connector_update_task(made, null, null, 'in_progress');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s update: moves it to In progress, and says only that changed (%s)',
    case when j ->> 'did' = 'updated' and j -> 'changed' = '["status"]'::jsonb and j -> 'task' ->> 'status' = 'in_progress'
              and j -> 'task' ->> 'title' = 'Write the press note' and j -> 'task' ->> 'due_on' = '2026-12-18'
         then 'ok  ' else 'FAIL' end, j -> 'changed');

  j := public.connector_update_task(made, null, null, 'done', null, null, null, null, 'Sent to Christine.');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.knots where id = made and state = 'tied' and tied_at is not null;
  select count(*) + n into n from public.knot_comments where knot_id = made and author_id = m_profile and body = 'Sent to Christine.';
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s update: marks it done with a comment in Morgan''s name (%s)',
    case when n = 2 and j -> 'changed' = '["status", "comment"]'::jsonb and j -> 'task' ->> 'status' = 'done' and j -> 'task' ? 'done_on'
         then 'ok  ' else 'FAIL' end, j -> 'changed');

  j := public.connector_task(made);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s get: its comments, with who wrote them (%s)',
    case when j -> 'comments' -> 0 ->> 'by' = 'Morgan Member' and j -> 'comments' -> 0 ->> 'text' = 'Sent to Christine.' then 'ok  ' else 'FAIL' end, j -> 'comments');

  j := public.connector_update_task(made, null, null, 'to_do');
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.knots where id = made and state = 'open' and tied_at is null;
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s update: opens it again', case when n = 1 and not (j -> 'task' ? 'done_on') then 'ok  ' else 'FAIL' end);

  j := public.connector_update_task(made, 'Write the launch press note', '', null, 'none', null, null, w_thread2);
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.knots
  where id = made and title = 'Write the launch press note' and description is null and due_on is null and thread_id = w_thread2;
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s update: renames it, clears its description and due date, and moves it to another thread (%s)',
    case when n = 1 and j -> 'changed' = '["title", "description", "due_on", "thread"]'::jsonb then 'ok  ' else 'FAIL' end, j -> 'changed');

  j := public.connector_update_task(made, 'Write the launch press note', null, 'to_do', null, null, null, w_thread2);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s update: the same again changes nothing (%s)',
    case when j ->> 'did' = 'unchanged' and j -> 'changed' = '[]'::jsonb then 'ok  ' else 'FAIL' end, j ->> 'did');

  j := public.connector_update_task(team, null, null, null, null, array['christine'], array['Kelly']);
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.knots k where k.id = team and k.assignee_id = trevor
    and (select array_agg(a.profile_id) from public.knot_assignees a where a.knot_id = k.id) = array[christine];
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s update: takes off who it''s on, so it moves to the next person on it, and puts someone else on (%s)',
    case when n = 1 and j -> 'task' -> 'assignees' = '["Trevor", "Christine"]'::jsonb and j -> 'changed' = '["assignees"]'::jsonb
         then 'ok  ' else 'FAIL' end, j -> 'task' -> 'assignees');

  j := public.connector_update_task(nobodys, null, null, null, '2026-12-20', array['me']);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s update: me puts the person chatting on a task nobody was on (%s)',
    case when j -> 'task' -> 'assignees' = '["Morgan Member"]'::jsonb and j -> 'task' ->> 'due_on' = '2026-12-20' then 'ok  ' else 'FAIL' end, j -> 'task');

  j := public.connector_find_tasks(null, null, null, 'me', null, '2026-12-31', 50);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s find: me with a due date finds what Morgan has due by then (%s)',
    case when jsonb_array_length(j -> 'tasks') = 1 and (j -> 'tasks' -> 0 ->> 'id')::uuid = nobodys then 'ok  ' else 'FAIL' end, jsonb_array_length(j -> 'tasks'));

  begin
    perform public.connector_update_task(team, null, null, null, null, null, array['Keller']);
    r := r || E'\nFAIL update: took off someone who wasn''t on it';
  exception when others then
    r := r || format(E'\n%s update: taking off someone who isn''t on it says who is (%s)',
      case when sqlerrm like 'Nobody on this task goes by Keller. People on this task: Christine, Trevor.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_update_task(team, null, null, null, 'next friday');
    r := r || E'\nFAIL update: took a due date it can''t read';
  exception when others then
    r := r || format(E'\n%s update: a due date it can''t read asks for YYYY-MM-DD (%s)', case when sqlerrm like 'Send the due date as YYYY-MM-DD%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_update_task(team, null, null, null, '2026-02-30');
    r := r || E'\nFAIL update: took a day that isn''t there';
  exception when others then
    r := r || format(E'\n%s update: a day that isn''t there asks again (%s)', case when sqlerrm like 'Send the due date as YYYY-MM-DD%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_update_task(team, null, null, 'tied');
    r := r || E'\nFAIL update: took the database''s word for done';
  exception when others then
    r := r || format(E'\n%s update: a status it doesn''t have is turned away (%s)', case when sqlerrm like 'Send status as to_do%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_update_task(team, '  ');
    r := r || E'\nFAIL update: emptied a title';
  exception when others then
    r := r || format(E'\n%s update: a title can''t be emptied (%s)', case when sqlerrm like 'A task needs a title%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_update_task(team, null, null, null, null, null, null, r_thread);
    r := r || E'\nFAIL update: moved a Whiskr task to a Recall thread';
  exception when others then
    r := r || format(E'\n%s update: a thread from another project is turned away (%s)', case when sqlerrm like 'That thread isn''t in this task''s project%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_update_task(team, 'Half changed', null, null, null, array['Jordan']);
    r := r || E'\nFAIL update: put someone outside the project on a task';
  exception when others then
    r := r || format(E'\n%s update: someone outside the project is turned away (%s)', case when sqlerrm like 'Nobody in Whiskr goes by Jordan%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.knots where id = team and title = 'Film the cat cafe';
  perform set_config('role', 'authenticated', true);
  r := r || format(E'\n%s update: a refused change changes nothing at all', case when n = 1 then 'ok  ' else 'FAIL' end);

  -- An archived project stays as it is
  j := public.connector_create_task(holiday, 'Order the cards');
  perform set_config('whyspace.connector', '', true);  -- new request
  hol := (j -> 'task' ->> 'id')::uuid;
  perform set_config('role', 'none', true);
  update public.projects set archived_at = now() where id = holiday;
  perform set_config('role', 'authenticated', true);
  begin
    perform public.connector_update_task(hol, null, null, 'done');
    r := r || E'\nFAIL archived: changed a task in an archived project';
  exception when others then
    r := r || format(E'\n%s archived: a task in an archived project stays as it is (%s)', case when sqlerrm like 'That task''s project is archived%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_create_task(holiday, 'Another card');
    r := r || E'\nFAIL archived: added a task to an archived project';
  exception when others then
    r := r || format(E'\n%s archived: no new tasks in an archived project (%s)', case when sqlerrm like 'That project is archived%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  j := public.connector_find_tasks(null, null, null, null, 'all', null, 50);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s archived: find leaves archived projects out',
    case when not exists (select 1 from jsonb_array_elements(j -> 'tasks') t where (t ->> 'project_id')::uuid = holiday) then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'none', true);

  -- Someone with limited access, like in Whyspace -----------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_limited_claude, true);
  j := public.connector_create_task(whiskr, 'Lee''s checklist', null, null, array['Keller']);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s limited: their tool adds a task in the project they''re in, on a teammate (%s)',
    case when j ->> 'saved' = 'new' and j -> 'task' -> 'assignees' = '["Keller"]'::jsonb then 'ok  ' else 'FAIL' end, j ->> 'saved');
  j := public.connector_update_task(team, null, null, 'done');
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s limited: and marks a Whiskr task done (%s)', case when j -> 'task' ->> 'status' = 'done' then 'ok  ' else 'FAIL' end, j ->> 'did');
  j := public.connector_find_tasks(null, null, null, null, 'all', null, 50);
  perform set_config('whyspace.connector', '', true);  -- new request
  r := r || format(E'\n%s limited: find shows Whiskr''s tasks and nothing from Recall',
    case when not exists (select 1 from jsonb_array_elements(j -> 'tasks') t where (t ->> 'project_id')::uuid <> whiskr)
              and jsonb_array_length(j -> 'tasks') > 0 then 'ok  ' else 'FAIL' end);
  begin
    perform public.connector_create_task(recall, 'Sneaking in');
    r := r || E'\nFAIL limited: added a task to Recall, which they aren''t in';
  exception when others then
    r := r || format(E'\n%s limited: can''t add a task to a project they aren''t in (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_task(r_task);
    r := r || E'\nFAIL limited: read a Recall task';
  exception when others then
    r := r || format(E'\n%s limited: can''t read a task in a project they aren''t in (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_update_task(r_task, null, null, 'done');
    r := r || E'\nFAIL limited: changed a Recall task';
  exception when others then
    r := r || format(E'\n%s limited: or change one (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  begin
    perform public.connector_find_tasks(null, recall);
    r := r || E'\nFAIL limited: listed Recall''s tasks';
  exception when others then
    r := r || format(E'\n%s limited: or list them (%s)', case when sqlstate = '42501' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('whyspace.connector', '', true);  -- new request
  perform set_config('role', 'none', true);
  select count(*) into n from public.knots where id = r_task and state <> 'tied';
  r := r || format(E'\n%s limited: the Recall task is untouched', case when n = 1 then 'ok  ' else 'FAIL' end);

  -- The person themselves, without a tool --------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_member, true);
  begin
    perform public.connector_create_task(whiskr, 'Without a tool');
    r := r || E'\nFAIL member: called the connector''s function without a tool';
  exception when others then
    r := r || format(E'\n%s member: the connector''s functions are for AI tools only (%s)', case when sqlerrm like 'Only a connected AI tool%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  insert into public.knots (project_id, title) values (whiskr, 'Added in Whyspace');
  update public.knots set state = 'tied' where project_id = whiskr and title = 'Added in Whyspace';
  get diagnostics n = row_count;
  r := r || format(E'\n%s member: still adds tasks and marks them done in Whyspace as before', case when n = 1 then 'ok  ' else 'FAIL' end);
  perform set_config('role', 'none', true);

  -- Nobody signed in ----------------------------------------------------------------------------------
  select count(*) into n from information_schema.routine_privileges
  where routine_schema = 'public'
    and routine_name in ('connector_find_tasks', 'connector_task', 'connector_create_task', 'connector_update_task')
    and grantee in ('anon', 'PUBLIC');
  r := r || format(E'\n%s anon: can''t call any of the four (%s grants)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Disconnecting works at once ---------------------------------------------------------------------
  update auth.oauth_consents set revoked_at = now() where user_id = m_uid and client_id = chatgpt;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', as_chatgpt, true);
  begin
    perform public.connector_update_task(made, null, null, 'done');
    r := r || E'\nFAIL a disconnected tool: still changed a task';
  exception when others then
    r := r || format(E'\n%s a disconnected tool: is turned away at once (%s)', case when sqlstate = '28000' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  begin
    perform public.connector_find_tasks();
    r := r || E'\nFAIL a disconnected tool: still listed tasks';
  exception when others then
    r := r || format(E'\n%s a disconnected tool: can''t list them either (%s)', case when sqlstate = '28000' then 'ok  ' else 'FAIL' end, sqlstate);
  end;
  perform set_config('whyspace.connector', '', true);
  perform set_config('role', 'none', true);

  raise exception E'Task checks (all rolled back):%', r;
end;
$$;
