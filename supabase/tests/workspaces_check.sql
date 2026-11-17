-- Checks for workspaces of your own (migration workspaces_of_your_own).
-- Paste into the Supabase SQL editor and run it on a database with the seed,
-- like the other checks. It makes up people inside one transaction, tries what
-- each should and shouldn't be able to do, then throws an error on purpose so
-- everything rolls back. Every line in the error message should start with "ok".
--
-- The people: Nina creates an account and a workspace, Tidepool, which she owns.
-- She invites Sol to the whole workspace, so he's a member, in every project.
-- She invites Xavi to one project and Eve to two, so they have limited access.
-- A tester is put straight into Whiskr, so they have limited access to the pilot.
--
-- Creating a workspace is closed for now. The check proves that first, then
-- opens it for itself, inside the same transaction, to check the rest as it
-- will work once it opens.

do $$
declare
  r text := '';
  n_uid uuid := gen_random_uuid();  -- Nina: creates an account, then Tidepool
  s_uid uuid := gen_random_uuid();  -- Sol: invited to the whole workspace, so a member
  x_uid uuid := gen_random_uuid();  -- Xavi: invited to one project, so he has limited access
  e_uid uuid := gen_random_uuid();  -- Eve: has an account and no invite, then one to two projects
  u_uid uuid := gen_random_uuid();  -- someone who hasn't confirmed their email
  w_uid uuid := gen_random_uuid();  -- a tester put straight into Whiskr
  p_uid uuid := gen_random_uuid();  -- a new person, whose account the server makes
  k_uid uuid;                       -- the pilot's owner
  w_profile uuid;
  ws uuid := (select id from public.workspaces where name = 'Litterbox Labs');
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  keller uuid;
  outsider uuid;
  newcomer uuid;
  tide uuid;
  second uuid;
  again uuid;
  elsewhere uuid;
  reef uuid;
  kelp uuid;
  shoal uuid;
  code1 text;
  code2 text;
  code3 text;
  invite_code text;
  invite1 uuid;
  invite2 uuid;
  invite3 uuid;
  an_invite uuid;
  other_invite uuid;
  dm uuid;
  dm2 uuid;
  dm3 uuid;
  grp uuid;
  nina uuid;
  sol uuid;
  xavi uuid;
  eve uuid;
  n int;
  n2 int;
  b boolean;
  v text;
begin
  insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
    (n_uid, 'nina@tidepool.example', '{"name": "Nina Park"}', now()),
    (s_uid, 'sol@tidepool.example', '{}', now()),
    (x_uid, 'xavi@elsewhere.example', '{"name": "Xavi"}', now()),
    (e_uid, 'eve@elsewhere.example', '{"name": "Eve"}', now()),
    (u_uid, 'unconfirmed@test.example', '{"name": "Una"}', null),
    (w_uid, 'ws.whiskr@test.example', '{}', now()),
    (p_uid, 'new.person@test.example', '{}', null);
  insert into public.profiles (user_id, name, email) values (w_uid, 'Whiskr tester', 'ws.whiskr@test.example')
    returning id into w_profile;
  insert into public.project_members (project_id, profile_id) values (whiskr, w_profile);
  select owner_id into keller from public.workspaces where id = ws;
  -- Someone in Recall who isn't in Whiskr: they have limited access, since members are in both.
  select id into outsider from public.profiles p
    where not exists (select 1 from public.project_members m where m.project_id = whiskr and m.profile_id = p.id)
      and exists (select 1 from public.project_members m where m.project_id = recall and m.profile_id = p.id)
    limit 1;

  -- The pilot -------------------------------------------------------------------
  select p.name into v from public.profiles p where p.id = keller;
  r := r || format(E'\n%s pilot: Keller owns Litterbox Labs (owner %s)', case when v ilike 'keller%' then 'ok  ' else 'FAIL' end, v);
  select count(*) into n from public.workspace_members where workspace_id = ws and profile_id = keller and left_at is null and not limited;
  r := r || format(E'\n%s pilot: the owner is a member (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.workspace_members m join public.projects p on p.workspace_id = m.workspace_id
    where m.left_at is null and not m.limited
      and not exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.profile_id = m.profile_id);
  r := r || format(E'\n%s pilot: every member is in every project of their workspace (%s missing)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.workspace_members m
    where m.left_at is null and m.limited
      and not exists (
        select 1 from public.project_members pm join public.projects p on p.id = pm.project_id
        where p.workspace_id = m.workspace_id and pm.profile_id = m.profile_id
      );
  r := r || format(E'\n%s pilot: everyone with limited access is in a project (%s aren''t)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.project_members pm join public.projects p on p.id = pm.project_id
    where not exists (
      select 1 from public.workspace_members m
      where m.workspace_id = p.workspace_id and m.profile_id = pm.profile_id and m.left_at is null
    );
  r := r || format(E'\n%s pilot: everyone in a project is in its workspace (%s aren''t)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.workspace_members where workspace_id = ws and profile_id = w_profile and left_at is null and limited;
  r := r || format(E'\n%s pilot: put straight into Whiskr, the tester is in the workspace with limited access (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.chats where workspace_id is distinct from ws;
  r := r || format(E'\n%s pilot: every chat is in Litterbox Labs (%s aren''t)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.duet_chats where workspace_id is distinct from ws;
  r := r || format(E'\n%s pilot: every Duet chat is in Litterbox Labs (%s aren''t)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- Creating a workspace is closed for now ------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', n_uid, 'role', 'authenticated')::text, true);
  begin
    perform public.create_workspace('Tidepool');
    r := r || E'\nFAIL closed: a new account made a workspace';
  exception when others then
    r := r || format(E'\n%s closed: nobody signed in can create a workspace yet (%s)', case when sqlerrm like 'permission denied for function create_workspace%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', w_uid, 'role', 'authenticated')::text, true);
  begin
    perform public.create_workspace('A second one');
    r := r || E'\nFAIL closed: someone already in a workspace made another';
  exception when others then
    r := r || format(E'\n%s closed: nor can someone who is already in a workspace (%s)', case when sqlerrm like 'permission denied for function create_workspace%' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('role', 'none', true);
  select count(*) into n from public.profiles where user_id = n_uid;
  r := r || format(E'\n%s closed: trying leaves no profile behind (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  -- From here on, as it will be once creating a workspace opens. This rolls back with the rest.
  grant execute on function public.create_workspace(text, text) to authenticated;

  -- Someone who hasn't confirmed their email ----------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_uid, 'role', 'authenticated')::text, true);
  begin
    perform public.create_workspace('Unconfirmed');
    r := r || E'\nFAIL unconfirmed: made a workspace';
  exception when others then
    r := r || format(E'\n%s unconfirmed: can''t make a workspace before confirming their email (%s)', case when sqlerrm = 'Confirm your email first.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('role', 'none', true);

  -- Nina creates an account and Tidepool -------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', n_uid, 'role', 'authenticated')::text, true);
  select count(*) into n from public.workspaces;
  r := r || format(E'\n%s new account: sees no workspace yet (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.create_workspace('   ');
    r := r || E'\nFAIL new account: made a workspace with no name';
  exception when others then
    r := r || E'\nok   new account: a workspace needs a name';
  end;
  tide := public.create_workspace('Tidepool');
  select id, name into nina, v from public.profiles where user_id = n_uid;
  r := r || format(E'\n%s new account: creating a workspace made her profile from her account (%s)', case when v = 'Nina Park' then 'ok  ' else 'FAIL' end, v);
  select count(*) into n from public.workspaces where id = tide and owner_id = nina;
  r := r || format(E'\n%s Nina: owns Tidepool (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.workspace_members where workspace_id = tide and profile_id = nina and left_at is null and not limited;
  r := r || format(E'\n%s Nina: its owner is a member (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.workspaces;
  r := r || format(E'\n%s Nina: sees only Tidepool, not Litterbox Labs (saw %s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.profiles where id <> nina;
  r := r || format(E'\n%s Nina: sees nobody from Litterbox Labs (saw %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select (select count(*) from public.projects) + (select count(*) from public.decisions)
       + (select count(*) from public.chats) + (select count(*) from public.duet_chats) into n;
  r := r || format(E'\n%s Nina: a new workspace starts empty (saw %s things)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  reef := public.create_project(tide, 'Reef');
  kelp := public.create_project(tide, 'Kelp');
  select count(*) into n from public.projects;
  select count(*) into n2 from public.project_members where profile_id = nina and pinned;
  r := r || format(E'\n%s Nina: starts two projects in Tidepool, pinned for her (sees %s, %s pinned)', case when n = 2 and n2 = 2 then 'ok  ' else 'FAIL' end, n, n2);
  select invite_id, added into invite1, b from public.create_workspace_invite(tide, 'Sol@Tidepool.example');
  select count(*) into n from public.invites where id = invite1 and email = 'sol@tidepool.example' and project_id is null;
  r := r || format(E'\n%s Nina: invites Sol to the whole workspace by email (%s invite)', case when n = 1 and not b then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.issue_invite_code(invite1);
    r := r || E'\nFAIL Nina: got the invite''s code herself';
  exception when others then
    r := r || E'\nok   Nina: the code goes out by email and she never sees it';
  end;
  begin
    insert into public.invites (workspace_id, email, code_hash, invited_by)
    values (tide, 'own.code@test.example', repeat('a', 64), nina);
    r := r || E'\nFAIL Nina: wrote an invite with a code of her own';
  exception when others then
    r := r || E'\nok   Nina: can''t write an invite with a code of her own';
  end;
  begin
    perform public.create_workspace_invite(tide, 'not an email');
    r := r || E'\nFAIL Nina: invited something that isn''t an email';
  exception when others then
    r := r || E'\nok   Nina: can''t invite something that isn''t an email';
  end;
  begin
    perform public.create_workspace_invite(ws, 'sol@tidepool.example');
    r := r || E'\nFAIL Nina: invited someone to Litterbox Labs';
  exception when others then
    r := r || format(E'\n%s Nina: can''t invite anyone to Litterbox Labs (%s)', case when sqlerrm = 'Only members of this workspace can invite people to it.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.create_workspace_invite(tide, 'someone.new@test.example', whiskr);
    r := r || E'\nFAIL Nina: invited someone to Tidepool and to Whiskr, in another workspace';
  exception when others then
    r := r || format(E'\n%s Nina: an invite can''t name a project in another workspace (%s)', case when sqlerrm = 'That project isn''t in this workspace.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    select count(*) into n from public.invites where code_hash is not null;
    r := r || E'\nFAIL Nina: read the hashes of invite codes';
  exception when others then
    r := r || E'\nok   Nina: can''t read the hashes of invite codes';
  end;
  perform public.create_workspace_invite(tide, 'sol@tidepool.example');
  select count(*) into n from public.invites where workspace_id = tide and email = 'sol@tidepool.example' and expires_at > now();
  r := r || format(E'\n%s Nina: inviting Sol again leaves one invite that works (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select invite_id into invite2 from public.create_workspace_invite(tide, 'sol@tidepool.example');
  begin
    perform public.create_workspace_invite(tide, 'sol@tidepool.example');
    r := r || E'\nFAIL Nina: emailed the same person a fourth time in a day';
  exception when others then
    r := r || E'\nok   Nina: the same person gets three invites a day at most';
  end;
  perform public.create_workspace_invite(tide, 'unconfirmed@test.example');
  perform public.create_workspace_invite(tide, 'cancel.me@test.example');
  select id into other_invite from public.invites where email = 'cancel.me@test.example';
  select invite_id into invite3 from public.create_workspace_invite(tide, 'xavi@elsewhere.example', kelp);
  select count(*) into n from public.invites where id = invite3 and project_id = kelp;
  r := r || format(E'\n%s Nina: invites Xavi to Kelp only (%s invite)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  -- An invite to the whole workspace covers every project.
  perform public.create_workspace_invite(tide, 'both@test.example', reef);
  perform public.create_workspace_invite(tide, 'both@test.example');
  select count(*), bool_and(project_id is null) into n, b from public.invites
    where workspace_id = tide and email = 'both@test.example' and expires_at > now();
  r := r || format(E'\n%s Nina: an invite to the whole workspace takes the place of one to a project (%s works)', case when n = 1 and b then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.create_workspace_invite(tide, 'both@test.example', kelp);
    r := r || E'\nFAIL Nina: invited someone to a project while their invite to the whole workspace waits';
  exception when others then
    r := r || format(E'\n%s Nina: while it waits, they can''t be invited to one project (%s)', case when sqlerrm = 'both@test.example is already invited to the whole workspace.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('role', 'none', true);

  -- The server gives the invites their codes, for the emails ---------------------------
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  begin
    code1 := public.issue_invite_code(invite1);
    r := r || E'\nFAIL server: gave a code to the invite that was replaced';
  exception when others then
    code1 := 'AAAA-AAAA-AAAA-AAAA';
    r := r || E'\nok   server: the invite that was replaced gets no code';
  end;
  code2 := public.issue_invite_code(invite2);
  r := r || format(E'\n%s server: gives the invite a long code for the email (%s)', case when code2 ~ '^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$' then 'ok  ' else 'FAIL' end, regexp_replace(code2, '[A-Z2-9]', 'X', 'g'));
  code3 := public.issue_invite_code(invite3);
  perform set_config('role', 'none', true);

  -- Unconfirmed accounts get no invites by email ----------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u_uid, 'role', 'authenticated')::text, true);
  select count(*) into n from public.my_invites();
  r := r || format(E'\n%s unconfirmed: sees no invites for their email (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  -- Eve holds Sol's code but another email ----------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', e_uid, 'role', 'authenticated')::text, true);
  begin
    perform public.accept_my_invite(p_code => code2);
    r := r || E'\nFAIL Eve: used an invite sent to someone else';
  exception when others then
    r := r || E'\nok   Eve: can''t use an invite sent to someone else';
  end;
  select count(*) into n from public.invites;
  r := r || format(E'\n%s Eve: sees no invites (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.my_invites();
  r := r || format(E'\n%s Eve: has none waiting for her either (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  elsewhere := public.create_workspace('Elsewhere');
  select id into eve from public.profiles where user_id = e_uid;
  -- With no invite there is no way in: no link to open, and nothing she can write herself.
  begin
    insert into public.workspace_members (workspace_id, profile_id) values (tide, eve);
    r := r || E'\nFAIL Eve: put herself in Tidepool';
  exception when others then
    r := r || E'\nok   Eve: can''t put herself in a workspace';
  end;
  begin
    insert into public.project_members (project_id, profile_id) values (reef, eve);
    r := r || E'\nFAIL Eve: put herself in Reef';
  exception when others then
    r := r || E'\nok   Eve: can''t put herself in a project';
  end;
  begin
    perform public.add_project_member(reef, eve);
    r := r || E'\nFAIL Eve: added herself to Reef';
  exception when others then
    r := r || format(E'\n%s Eve: can''t add herself to a project (%s)', case when sqlerrm = 'Only members of this workspace can add people to a project.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  select (select count(*) from public.workspaces where id = tide) + (select count(*) from public.projects where workspace_id = tide)
       + (select count(*) from public.profiles where id = nina) into n;
  r := r || format(E'\n%s Eve: sees nothing of Tidepool (saw %s things)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  -- An AI tool holding Sol's token is not Sol signing in ----------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', s_uid, 'role', 'authenticated', 'client_id', gen_random_uuid())::text, true);
  select count(*) into n from public.my_invites();
  r := r || format(E'\n%s AI tool: sees none of Sol''s invites (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.accept_my_invite(p_code => code2);
    r := r || E'\nFAIL AI tool: used Sol''s invite';
  exception when others then
    r := r || E'\nok   AI tool: can''t use Sol''s invite';
  end;
  begin
    perform public.create_workspace('Made by a tool');
    r := r || E'\nFAIL AI tool: made a workspace';
  exception when others then
    r := r || E'\nok   AI tool: can''t make a workspace';
  end;
  perform set_config('role', 'none', true);

  -- Sol, invited to the whole workspace, accepts while signed in ------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', s_uid, 'role', 'authenticated')::text, true);
  select count(*), max(workspace_name) into n, v from public.my_invites();
  r := r || format(E'\n%s Sol: sees the invite to %s (%s)', case when n = 1 and v = 'Tidepool' then 'ok  ' else 'FAIL' end, v, n);
  begin
    perform public.accept_my_invite(p_invite_id => invite1);
    r := r || E'\nFAIL Sol: used the invite that was replaced';
  exception when others then
    r := r || E'\nok   Sol: the earlier invite stopped working';
  end;
  begin
    perform public.accept_my_invite(p_invite_id => other_invite);
    r := r || E'\nFAIL Sol: used someone else''s invite by its id';
  exception when others then
    r := r || E'\nok   Sol: can''t use someone else''s invite by its id';
  end;
  perform public.accept_my_invite(p_code => code2);
  select id into sol from public.profiles where user_id = s_uid;
  select count(*) into n from public.workspace_members where workspace_id = tide and left_at is null;
  r := r || format(E'\n%s Sol: the emailed code lets him straight in (%s in the workspace)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.workspace_members where workspace_id = tide and profile_id = sol and not limited;
  r := r || format(E'\n%s Sol: invited to the whole workspace, he''s a member (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.profiles where id = nina;
  r := r || format(E'\n%s Sol: sees Nina (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.projects;
  r := r || format(E'\n%s Sol: a member is in every project (sees %s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.project_members where profile_id = sol and pinned;
  r := r || format(E'\n%s Sol: they''re in All projects, not pinned for him (%s pinned)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  shoal := public.create_project(tide, 'Shoal');
  select count(*) into n from public.project_members where project_id = shoal and profile_id = sol and pinned;
  r := r || format(E'\n%s Sol: starts Shoal, which is pinned for him (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.project_members where project_id = shoal and profile_id = nina and not pinned;
  r := r || format(E'\n%s Sol: Nina, a member, is in Shoal from the start, not pinned (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  -- The email is how people find their way back, so its link opens the workspace again.
  again := public.accept_my_invite(p_code => code2);
  select count(*) into n from public.workspace_members where workspace_id = tide and left_at is null;
  select count(*) into n2 from public.project_members where profile_id = sol;
  r := r || format(E'\n%s Sol: the link in the invite he used opens Tidepool again, and changes nothing (%s in the workspace, %s projects)', case when again = tide and n = 2 and n2 = 3 then 'ok  ' else 'FAIL' end, n, n2);
  update public.workspaces set name = 'Sol''s' where id = tide;
  select name into v from public.workspaces where id = tide;
  r := r || format(E'\n%s Sol: a member can''t rename the workspace (%s)', case when v = 'Tidepool' then 'ok  ' else 'FAIL' end, v);
  delete from public.workspaces where id = tide;
  select count(*) into n from public.workspaces where id = tide;
  r := r || format(E'\n%s Sol: a member can''t delete it (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.transfer_workspace(tide, sol);
    r := r || E'\nFAIL Sol: made himself the owner';
  exception when others then
    r := r || E'\nok   Sol: can''t make himself the owner';
  end;
  begin
    perform public.cancel_invite(other_invite);
    r := r || E'\nFAIL Sol: cancelled Nina''s invite';
  exception when others then
    r := r || E'\nok   Sol: can''t cancel an invite Nina sent';
  end;
  perform set_config('role', 'none', true);

  -- Xavi, invited to Kelp only, has limited access ------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', x_uid, 'role', 'authenticated')::text, true);
  select count(*) into n from public.workspaces where id = tide;
  r := r || format(E'\n%s Xavi: an invite doesn''t let him in until he uses it (sees %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*), max(workspace_name || ' / ' || project_name || ' / ' || invited_by_name) into n, v from public.my_invites();
  r := r || format(E'\n%s Xavi: sees the invite waiting for him (%s)', case when n = 1 and v = 'Tidepool / Kelp / Nina Park' then 'ok  ' else 'FAIL' end, v);
  perform public.accept_my_invite(p_invite_id => invite3);
  select id into xavi from public.profiles where user_id = x_uid;
  select count(*) into n from public.workspace_members where workspace_id = tide and profile_id = xavi and left_at is null and limited;
  r := r || format(E'\n%s Xavi: using it lets him in, with limited access (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.project_members where project_id = kelp and profile_id = xavi and pinned;
  r := r || format(E'\n%s Xavi: and into Kelp, the project it named, pinned for him (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.projects;
  r := r || format(E'\n%s Xavi: sees Kelp and no other project (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.profiles where id in (nina, sol);
  r := r || format(E'\n%s Xavi: sees Nina and Sol, the members, who are in Kelp too (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.my_invites();
  r := r || format(E'\n%s Xavi: nothing is waiting for him anymore (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  again := public.accept_my_invite(p_code => code3);
  r := r || format(E'\n%s Xavi: the link in the invite he used opens Tidepool again', case when again = tide then 'ok  ' else 'FAIL' end);
  select count(*) into n from public.invites;
  r := r || format(E'\n%s Xavi: doesn''t see who is invited (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.create_workspace_invite(tide, 'friend@test.example', kelp);
    r := r || E'\nFAIL Xavi: invited someone with limited access';
  exception when others then
    r := r || format(E'\n%s Xavi: with limited access he can''t invite anyone, even to Kelp (%s)', case when sqlerrm = 'Only members of this workspace can invite people to it.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.create_project(tide, 'Drift');
    r := r || E'\nFAIL Xavi: started a project with limited access';
  exception when others then
    r := r || format(E'\n%s Xavi: or start a project (%s)', case when sqlerrm = 'With limited access you can''t start a project. Ask the owner to make you a member.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.add_project_member(kelp, sol);
    r := r || E'\nFAIL Xavi: added someone to Kelp with limited access';
  exception when others then
    r := r || format(E'\n%s Xavi: or add anyone to Kelp (%s)', case when sqlerrm = 'Only members of this workspace can add people to a project.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.remove_project_member(kelp, sol);
    r := r || E'\nFAIL Xavi: took someone out of Kelp with limited access';
  exception when others then
    r := r || format(E'\n%s Xavi: or take anyone out of it (%s)', case when sqlerrm = 'Only members of this workspace can remove people from a project.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.make_member(tide, xavi);
    r := r || E'\nFAIL Xavi: made himself a member';
  exception when others then
    r := r || format(E'\n%s Xavi: or make himself a member (%s)', case when sqlerrm = 'Only the owner can change someone''s access.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    update public.workspace_members set limited = false where workspace_id = tide and profile_id = xavi;
    get diagnostics n = row_count;
  exception when others then
    n := 0;
  end;
  r := r || format(E'\n%s Xavi: or change his access himself (%s rows changed)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  -- Sol, a member, invites and adds people too -----------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', s_uid, 'role', 'authenticated')::text, true);
  perform public.create_workspace_invite(tide, 'teammate.invited@test.example', shoal);
  select count(*) into n from public.invites where email = 'teammate.invited@test.example' and workspace_id = tide and project_id = shoal and invited_by = sol;
  r := r || format(E'\n%s Sol: a member invites someone too, to Shoal (%s invite)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  perform public.create_workspace_invite(tide, 'another.invited@test.example', reef);
  select count(*) into n from public.invites where email = 'another.invited@test.example' and workspace_id = tide and project_id = reef and invited_by = sol;
  r := r || format(E'\n%s Sol: and to Reef, which Nina started, since members are in every project (%s invite)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.remove_member(tide, nina);
    r := r || E'\nFAIL Sol: a member removed someone from the workspace';
  exception when others then
    r := r || format(E'\n%s Sol: only the owner removes people from the workspace (%s)', case when sqlerrm = 'Only the owner can remove people.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.remove_project_member(reef, nina);
    r := r || E'\nFAIL Sol: took a member out of a project';
  exception when others then
    r := r || format(E'\n%s Sol: can''t take a member out of a project (%s)', case when sqlerrm = 'Members are in every project. The owner can limit their access in Settings.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.make_member(tide, xavi);
    r := r || E'\nFAIL Sol: a member made someone a member';
  exception when others then
    r := r || format(E'\n%s Sol: only the owner makes someone a member (%s)', case when sqlerrm = 'Only the owner can change someone''s access.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.limit_member(tide, nina, reef);
    r := r || E'\nFAIL Sol: a member limited someone''s access';
  exception when others then
    r := r || format(E'\n%s Sol: or limits someone''s access (%s)', case when sqlerrm = 'Only the owner can change someone''s access.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('role', 'none', true);

  -- Nina invites Eve to two projects ------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', n_uid, 'role', 'authenticated')::text, true);
  select count(*) into n from public.profiles where name = 'Eve';
  r := r || format(E'\n%s Nina: doesn''t see Eve, who is in none of her workspaces (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  -- An AI tool holding Nina's token is not Nina. The connector's rules say so, once they're in the database.
  if to_regprocedure('private.acting_as_member()') is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', n_uid, 'role', 'authenticated', 'client_id', gen_random_uuid())::text, true);
    begin
      perform public.create_workspace_invite(tide, 'from.a.tool@test.example');
      r := r || E'\nFAIL AI tool: invited someone with Nina''s token';
    exception when others then
      r := r || E'\nok   AI tool: can''t invite anyone with Nina''s token';
    end;
    begin
      perform public.remove_member(tide, sol);
      r := r || E'\nFAIL AI tool: removed Sol with Nina''s token';
    exception when others then
      r := r || E'\nok   AI tool: can''t remove Sol with Nina''s token';
    end;
    begin
      perform public.remove_project_member(kelp, xavi);
      r := r || E'\nFAIL AI tool: took Xavi out of Kelp with Nina''s token';
    exception when others then
      r := r || E'\nok   AI tool: can''t take Xavi out of Kelp with Nina''s token';
    end;
    begin
      perform public.make_member(tide, xavi);
      r := r || E'\nFAIL AI tool: made Xavi a member with Nina''s token';
    exception when others then
      r := r || E'\nok   AI tool: can''t change Xavi''s access with Nina''s token';
    end;
    perform set_config('request.jwt.claims', json_build_object('sub', n_uid, 'role', 'authenticated')::text, true);
  end if;
  perform public.create_workspace_invite(tide, 'eve@elsewhere.example', reef);
  perform public.create_workspace_invite(tide, 'eve@elsewhere.example', shoal);
  select count(*) into n from public.invites where workspace_id = tide and email = 'eve@elsewhere.example' and accepted_at is null and expires_at > now();
  r := r || format(E'\n%s Nina: invites Eve to Reef and to Shoal, and both invites wait (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', e_uid, 'role', 'authenticated')::text, true);
  select count(*), max(workspace_name), max(id::text)::uuid into n, v, an_invite from public.my_invites();
  r := r || format(E'\n%s Eve: sees one invite to %s waiting, for both (%s)', case when n = 1 and v = 'Tidepool' then 'ok  ' else 'FAIL' end, v, n);
  begin
    perform public.accept_my_invite(p_code => code2);
    r := r || E'\nFAIL Eve: got in with the invite Sol used';
  exception when others then
    r := r || format(E'\n%s Eve: the invite Sol used opens nothing for her (%s)', case when sqlerrm = 'This invite doesn''t work anymore. It may be used or expired.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform public.accept_my_invite(p_invite_id => an_invite);
  select count(*) into n from public.project_members where project_id in (reef, shoal) and profile_id = eve and pinned;
  r := r || format(E'\n%s Eve: using it puts her in both projects, pinned for her (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.workspace_members where workspace_id = tide and profile_id = eve and left_at is null and limited;
  r := r || format(E'\n%s Eve: with limited access (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.my_invites();
  r := r || format(E'\n%s Eve: nothing is waiting for her anymore (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.projects where workspace_id = tide;
  r := r || format(E'\n%s Eve: sees Reef and Shoal, not Kelp (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.profiles where id in (nina, sol);
  r := r || format(E'\n%s Eve: sees the members (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  select (select count(*) from public.profiles where id = xavi) + (select count(*) from public.workspace_members where profile_id = xavi) into n;
  r := r || format(E'\n%s Eve: doesn''t see Xavi, whose limited access is to a project she''s not in (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.workspace_members where workspace_id = tide;
  r := r || format(E'\n%s Eve: in Tidepool she sees the two members and herself (%s)', case when n = 3 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);
  select count(*) into n from public.invites where workspace_id = tide and email = 'eve@elsewhere.example' and accepted_by = eve;
  r := r || format(E'\n%s Eve: both invites are used (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', x_uid, 'role', 'authenticated')::text, true);
  select (select count(*) from public.profiles where id = eve) + (select count(*) from public.workspace_members where profile_id = eve) into n;
  r := r || format(E'\n%s Xavi: doesn''t see Eve either (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  -- Chat is open within a workspace: you chat with anyone you can see in it. With limited access
  -- that's the members, the people in your projects and the people you're in a chat with.
  begin
    perform public.start_chat(array[eve]);
    r := r || E'\nFAIL Xavi: started a chat with someone he can''t see';
  exception when others then
    r := r || format(E'\n%s Xavi: can''t chat with Eve, who he doesn''t see (%s)', case when sqlerrm = 'You can only chat with people in this workspace.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.start_chat(array[keller], p_workspace_id => tide);
    r := r || E'\nFAIL Xavi: started a chat with someone outside the workspace';
  exception when others then
    r := r || format(E'\n%s Xavi: is told the same about someone outside the workspace (%s)', case when sqlerrm = 'You can only chat with people in this workspace.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  -- A group: anyone in it adds anyone they can chat with, and nobody else.
  begin
    grp := public.start_chat(array[sol], 'Tide group');
    select count(*) into n from public.chats where id = grp and workspace_id = tide and kind = 'group';
    r := r || format(E'\n%s Xavi: starts a group with Sol, a member (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  exception when others then
    r := r || E'\nFAIL Xavi: couldn''t start a group with Sol (' || sqlerrm || ')';
  end;
  begin
    insert into public.chat_members (chat_id, profile_id) values (grp, eve);
    r := r || E'\nFAIL Xavi: added someone he can''t see to a group';
  exception when others then
    r := r || E'\nok   Xavi: can''t add Eve to the group';
  end;
  begin
    insert into public.chat_members (chat_id, profile_id) values (grp, keller);
    r := r || E'\nFAIL Xavi: added someone outside the workspace to a group';
  exception when others then
    r := r || E'\nok   Xavi: can''t add someone outside the workspace to it';
  end;
  -- Sol, a member, sees everyone in the workspace, so he adds Eve.
  perform set_config('request.jwt.claims', json_build_object('sub', s_uid, 'role', 'authenticated')::text, true);
  begin
    insert into public.chat_members (chat_id, profile_id) values (grp, eve);
    select count(*) into n from public.chat_members where chat_id = grp;
    r := r || format(E'\n%s Sol: a member adds Eve to the group (%s in it)', case when n = 3 then 'ok  ' else 'FAIL' end, n);
  exception when others then
    r := r || E'\nFAIL Sol: couldn''t add Eve to the group (' || sqlerrm || ')';
  end;
  begin
    insert into public.chat_members (chat_id, profile_id) values (grp, keller);
    r := r || E'\nFAIL Sol: added someone outside the workspace to a group';
  exception when others then
    r := r || E'\nok   Sol: can''t add someone outside the workspace to it';
  end;
  -- Once you're in a chat with someone you see who they are, and can chat with them.
  perform set_config('request.jwt.claims', json_build_object('sub', x_uid, 'role', 'authenticated')::text, true);
  select (select count(*) from public.profiles where id = eve) + (select count(*) from public.workspace_members where workspace_id = tide and profile_id = eve) into n;
  r := r || format(E'\n%s Xavi: in a group with Eve, he sees who she is (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.projects where workspace_id = tide;
  r := r || format(E'\n%s Xavi: and still sees only his own project (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    dm3 := public.start_chat(array[eve]);
    insert into public.chat_messages (chat_id, body) values (dm3, 'Are you at the reef?');
    select count(*) into n from public.chats where id = dm3 and workspace_id = tide and kind = 'dm';
    r := r || format(E'\n%s Xavi: now chats with Eve, who is in none of his projects (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  exception when others then
    r := r || E'\nFAIL Xavi: couldn''t chat with Eve (' || sqlerrm || ')';
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', e_uid, 'role', 'authenticated')::text, true);
  select (select count(*) from public.profiles where id = xavi) + (select count(*) from public.workspace_members where workspace_id = tide and profile_id = xavi) into n;
  r := r || format(E'\n%s Eve: sees who Xavi is, now that he''s in a chat with her (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  select (select count(*) from public.chats where id in (dm3, grp)) * 10 + (select count(*) from public.chat_messages where chat_id = dm3) into n;
  r := r || format(E'\n%s Eve: has the DM and the group, and reads what he wrote (%s)', case when n = 21 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.projects where workspace_id = tide;
  r := r || format(E'\n%s Eve: still sees Reef and Shoal, not Kelp (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  -- The chats go again, so the rest runs as it would without them.
  perform set_config('role', 'none', true);
  delete from public.chats where id in (dm3, grp);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', e_uid, 'role', 'authenticated')::text, true);
  select (select count(*) from public.profiles where id = xavi) + (select count(*) from public.workspace_members where profile_id = xavi) into n;
  r := r || format(E'\n%s Eve: with no chat between them, she doesn''t see Xavi anymore (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', json_build_object('sub', x_uid, 'role', 'authenticated')::text, true);
  begin
    perform public.start_chat(array[eve]);
    r := r || E'\nFAIL Xavi: started a chat with Eve when no chat is left between them';
  exception when others then
    r := r || E'\nok   Xavi: and he can''t chat with her anymore';
  end;
  dm2 := public.start_chat(array[sol]);
  select count(*) into n from public.chats where id = dm2 and workspace_id = tide;
  r := r || format(E'\n%s Xavi: chats with Sol, a member, who is in Kelp with him (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  -- Any member adds someone with limited access to another project, and takes them out of one.
  perform set_config('request.jwt.claims', json_build_object('sub', s_uid, 'role', 'authenticated')::text, true);
  perform public.add_project_member(shoal, xavi);
  select count(*) into n from public.project_members where project_id = shoal and profile_id = xavi and pinned;
  r := r || format(E'\n%s Sol: a member adds Xavi to Shoal, pinned for him (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  perform public.remove_project_member(shoal, xavi);
  select (select count(*) from public.project_members where project_id = shoal and profile_id = xavi) * 10
       + (select count(*) from public.workspace_members where workspace_id = tide and profile_id = xavi and left_at is null) into n;
  r := r || format(E'\n%s Sol: and takes him out again: Xavi keeps Kelp, so he stays in Tidepool (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  -- Nina, the owner, changes Xavi's access ------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', n_uid, 'role', 'authenticated')::text, true);
  perform public.make_member(tide, xavi);
  select count(*), count(*) filter (where pinned) into n, n2 from public.project_members where profile_id = xavi;
  r := r || format(E'\n%s Nina: the owner makes Xavi a member: he''s in every project, and only Kelp is pinned (%s projects, %s pinned)', case when n = 3 and n2 = 1 then 'ok  ' else 'FAIL' end, n, n2);
  perform set_config('request.jwt.claims', json_build_object('sub', x_uid, 'role', 'authenticated')::text, true);
  select (select count(*) from public.projects) + (select count(*) from public.profiles where id = eve) into n;
  r := r || format(E'\n%s Xavi: a member now, he sees every project and Eve (%s)', case when n = 4 then 'ok  ' else 'FAIL' end, n);
  perform public.create_workspace_invite(tide, 'xavi.invited@test.example');
  select count(*) into n from public.invites where email = 'xavi.invited@test.example' and invited_by = xavi;
  r := r || format(E'\n%s Xavi: and invites someone (%s invite)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', json_build_object('sub', n_uid, 'role', 'authenticated')::text, true);
  perform public.limit_member(tide, xavi, kelp);
  select count(*), bool_and(project_id = kelp) into n, b from public.project_members where profile_id = xavi;
  select count(*) into n2 from public.workspace_members where workspace_id = tide and profile_id = xavi and limited and left_at is null;
  r := r || format(E'\n%s Nina: limits Xavi to Kelp: he leaves the other projects (%s project)', case when n = 1 and b and n2 = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.limit_member(tide, nina, reef);
    r := r || E'\nFAIL Nina: limited her own access';
  exception when others then
    r := r || format(E'\n%s Nina: can''t limit her own access (%s)', case when sqlerrm = 'The owner is always a member.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.limit_member(tide, sol, whiskr);
    r := r || E'\nFAIL Nina: limited Sol to a project in another workspace';
  exception when others then
    r := r || format(E'\n%s Nina: can''t limit Sol to a project in another workspace (%s)', case when sqlerrm = 'Pick a project in this workspace.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.make_member(tide, keller);
    r := r || E'\nFAIL Nina: made someone outside the workspace a member';
  exception when others then
    r := r || format(E'\n%s Nina: can''t make someone outside the workspace a member (%s)', case when sqlerrm = 'They''re not in this workspace anymore.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  -- Projects for someone with limited access
  select added into b from public.create_workspace_invite(tide, 'xavi@elsewhere.example', reef);
  select count(*) into n from public.project_members where project_id = reef and profile_id = xavi;
  r := r || format(E'\n%s Nina: inviting Xavi to Reef adds him straight away, with no email (%s)', case when b and n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.create_workspace_invite(tide, 'xavi@elsewhere.example', reef);
    r := r || E'\nFAIL Nina: invited someone to a project they''re in';
  exception when others then
    r := r || format(E'\n%s Nina: can''t invite him to a project he''s in (%s)', case when sqlerrm = 'xavi@elsewhere.example is already in this project.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.create_workspace_invite(tide, 'xavi@elsewhere.example');
    r := r || E'\nFAIL Nina: invited someone with limited access to the whole workspace';
  exception when others then
    r := r || format(E'\n%s Nina: an invite doesn''t make him a member, changing his access does (%s)', case when sqlerrm = 'xavi@elsewhere.example has limited access here. The owner can make them a member in Settings.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.create_workspace_invite(tide, 'sol@tidepool.example', reef);
    r := r || E'\nFAIL Nina: invited a member';
  exception when others then
    r := r || format(E'\n%s Nina: can''t invite a member again (%s)', case when sqlerrm = 'sol@tidepool.example is already in this workspace.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform public.remove_project_member(kelp, xavi);
  select (select count(*) from public.project_members where project_id = kelp and profile_id = xavi) * 10
       + (select count(*) from public.workspace_members where workspace_id = tide and profile_id = xavi and left_at is null) into n;
  r := r || format(E'\n%s Nina: takes Xavi out of Kelp, and he keeps Reef (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.remove_project_member(kelp, xavi);
    r := r || E'\nFAIL Nina: removed someone who isn''t in Kelp';
  exception when others then
    r := r || format(E'\n%s Nina: can''t remove someone who isn''t in Kelp (%s)', case when sqlerrm = 'They''re not in this project anymore.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.remove_project_member(kelp, sol);
    r := r || E'\nFAIL Nina: took a member out of a project';
  exception when others then
    r := r || format(E'\n%s Nina: even the owner can''t take a member out of one project (%s)', case when sqlerrm = 'Members are in every project. The owner can limit their access in Settings.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.remove_project_member(kelp, nina);
    r := r || E'\nFAIL Nina: a member left a project';
  exception when others then
    r := r || format(E'\n%s Nina: a member can''t leave one project (%s)', case when sqlerrm = 'Members are in every project. You can leave the workspace instead.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.remove_member(tide, nina);
    r := r || E'\nFAIL Nina: the owner removed herself';
  exception when others then
    r := r || E'\nok   Nina: the owner can''t remove herself';
  end;
  begin
    perform public.remove_member(tide, keller);
    r := r || E'\nFAIL Nina: removed someone who isn''t in the workspace';
  exception when others then
    r := r || format(E'\n%s Nina: can''t remove someone who isn''t in the workspace (%s)', case when sqlerrm = 'They''re not in this workspace anymore.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform public.add_project_member(kelp, xavi);
  select count(*) into n from public.project_members where profile_id = xavi;
  r := r || format(E'\n%s Nina: adds Xavi back to Kelp (%s projects)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.add_project_member(reef, keller);
    r := r || E'\nFAIL Nina: added someone from another workspace to Reef';
  exception when others then
    r := r || format(E'\n%s Nina: can''t add someone from another workspace (%s)', case when sqlerrm = 'Invite them to the workspace first.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform public.cancel_invite(other_invite);
  select count(*) into n from public.invites where id = other_invite and expires_at > now();
  r := r || format(E'\n%s Nina: cancels an invite she sent (%s still work)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  update public.workspaces set name = 'Tidepool Studio' where id = tide;
  select name into v from public.workspaces where id = tide;
  r := r || format(E'\n%s Nina: the owner renames it (%s)', case when v = 'Tidepool Studio' then 'ok  ' else 'FAIL' end, v);
  begin
    update public.workspaces set owner_id = sol where id = tide;
    r := r || E'\nFAIL Nina: changed the owner without handing it over';
  exception when others then
    r := r || E'\nok   Nina: the owner changes only through handing over';
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', x_uid, 'role', 'authenticated')::text, true);
  select (select count(*) from public.profiles where id = eve) + (select count(*) from public.workspace_members where profile_id = eve) into n;
  r := r || format(E'\n%s Xavi: in Reef with Eve now, he sees her (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', json_build_object('sub', n_uid, 'role', 'authenticated')::text, true);

  -- Chats live in the workspace
  dm := public.start_chat(array[sol]);
  insert into public.chat_messages (chat_id, body) values (dm, 'See you at the reef.');
  insert into public.duet_chats (title) values ('Tide tables');
  select count(*) into n from public.chats where workspace_id = tide;
  r := r || format(E'\n%s Nina: her DM with Sol is in Tidepool (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.duet_chats where workspace_id = tide;
  r := r || format(E'\n%s Nina: her Duet chat is in Tidepool (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.start_chat(array[keller], p_workspace_id => tide);
    r := r || E'\nFAIL Nina: started a chat with someone outside the workspace';
  exception when others then
    r := r || format(E'\n%s Nina: can''t chat with someone outside the workspace (%s)', case when sqlerrm = 'You can only chat with people in this workspace.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;

  begin
    perform public.leave_workspace(tide);
    r := r || E'\nFAIL Nina: the owner left without handing it over';
  exception when others then
    r := r || E'\nok   Nina: the owner hands it over before leaving';
  end;
  begin
    perform public.transfer_workspace(tide, keller);
    r := r || E'\nFAIL Nina: handed it to someone outside the workspace';
  exception when others then
    r := r || E'\nok   Nina: can''t hand it to someone outside the workspace';
  end;
  begin
    perform public.transfer_workspace(tide, nina);
    r := r || E'\nFAIL Nina: handed it to herself';
  exception when others then
    r := r || format(E'\n%s Nina: can''t hand it to herself (%s)', case when sqlerrm = 'You already own this workspace.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform public.transfer_workspace(tide, sol);
  perform public.leave_workspace(tide);
  select (select count(*) from public.workspaces) + (select count(*) from public.projects)
       + (select count(*) from public.chats) + (select count(*) from public.chat_messages)
       + (select count(*) from public.duet_chats) + (select count(*) from public.profiles where id <> nina) into n;
  r := r || format(E'\n%s Nina: hands it to Sol and leaves, and sees nothing of it (saw %s things)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', s_uid, 'role', 'authenticated')::text, true);
  select count(*) into n from public.projects;
  r := r || format(E'\n%s Sol: the owner now, and still in every project (%s)', case when n = 3 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.profiles where id = nina;
  r := r || format(E'\n%s Sol: still sees Nina''s name on what she did (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.workspace_members where workspace_id = tide and left_at is null;
  r := r || format(E'\n%s Sol: three people are in the workspace now (%s)', case when n = 3 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.chat_messages where chat_id = dm;
  r := r || format(E'\n%s Sol: keeps the DM with Nina (%s message)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select invite_id into an_invite from public.create_workspace_invite(tide, 'nina@tidepool.example');
  perform set_config('role', 'none', true);

  -- Xavi leaves a project ---------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', x_uid, 'role', 'authenticated')::text, true);
  insert into public.duet_chats (title) values ('Currents');
  perform public.remove_project_member(reef, xavi);
  select count(*) into n from public.projects;
  r := r || format(E'\n%s Xavi: leaves Reef himself, and keeps Kelp (sees %s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.remove_project_member(reef, sol);
    r := r || E'\nFAIL Xavi: removed Sol from a project he left';
  exception when others then
    r := r || format(E'\n%s Xavi: out of Reef, he can''t take anyone out of it (%s)', case when sqlerrm = 'Only people in this project can do that.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  select (select count(*) from public.profiles where id = eve) + (select count(*) from public.workspace_members where profile_id = eve) into n;
  r := r || format(E'\n%s Xavi: out of Reef, he no longer sees Eve (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', json_build_object('sub', e_uid, 'role', 'authenticated')::text, true);
  select (select count(*) from public.profiles where id = xavi) + (select count(*) from public.workspace_members where profile_id = xavi) into n;
  r := r || format(E'\n%s Eve: still sees Xavi''s name on what he did in Reef, though he''s in none of her projects now (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  -- Sol, the owner now, removes Xavi ----------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', s_uid, 'role', 'authenticated')::text, true);
  perform public.remove_member(tide, xavi);
  select count(*) into n from public.workspace_members where workspace_id = tide and left_at is null;
  r := r || format(E'\n%s Sol: the owner removes Xavi (%s people left)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.profiles where id = xavi;
  r := r || format(E'\n%s Sol: still sees Xavi''s name on what he did (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.remove_member(tide, xavi);
    r := r || E'\nFAIL Sol: removed Xavi twice';
  exception when others then
    r := r || format(E'\n%s Sol: removing him again says he''s gone (%s)', case when sqlerrm = 'They''re not in this workspace anymore.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', e_uid, 'role', 'authenticated')::text, true);
  select count(*) into n from public.profiles where id = xavi;
  r := r || format(E'\n%s Eve: and still does now that he''s out of the workspace (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);
  select count(*) into n from public.duet_chats where workspace_id = tide and profile_id = xavi;
  r := r || format(E'\n%s Xavi: his Duet chats in Tidepool went with him (%s left)', case when n = 0 then 'ok  ' else 'FAIL' end, n);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', x_uid, 'role', 'authenticated')::text, true);
  select (select count(*) from public.workspaces) + (select count(*) from public.projects)
       + (select count(*) from public.chats) + (select count(*) from public.profiles where id <> xavi) into n;
  r := r || format(E'\n%s Xavi: removed, he sees nothing of Tidepool (saw %s things)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.accept_my_invite(p_code => code3);
    r := r || E'\nFAIL Xavi: got back in with the invite he used';
  exception when others then
    r := r || format(E'\n%s Xavi: removed, the invite he used opens nothing (%s)', case when sqlerrm = 'This invite doesn''t work anymore. It may be used or expired.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    insert into public.workspace_members (workspace_id, profile_id) values (tide, xavi)
      on conflict (workspace_id, profile_id) do update set left_at = null;
    r := r || E'\nFAIL Xavi: put himself back in';
  exception when others then
    r := r || E'\nok   Xavi: can''t put himself back in';
  end;
  perform set_config('role', 'none', true);

  -- Nina comes back -----------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', n_uid, 'role', 'authenticated')::text, true);
  perform public.accept_my_invite(p_invite_id => an_invite);
  select (select count(*) from public.workspaces) + (select count(*) from public.chats) into n;
  r := r || format(E'\n%s Nina: invited back, she''s in again with her DM (%s)', case when n = 2 then 'ok  ' else 'FAIL' end, n);
  select count(*), count(*) filter (where pinned) into n, n2 from public.project_members where profile_id = nina;
  r := r || format(E'\n%s Nina: a member again, she''s in every project, none pinned (%s projects, %s pinned)', case when n = 3 and n2 = 0 then 'ok  ' else 'FAIL' end, n, n2);
  perform set_config('role', 'none', true);

  -- A changed email reaches the profile ---------------------------------------------------
  update auth.users set email = 'Nina@Reef.example' where id = n_uid;
  select email into v from public.profiles where id = nina;
  r := r || format(E'\n%s Nina: her new email reaches her profile (%s)', case when v = 'nina@reef.example' then 'ok  ' else 'FAIL' end, v);
  update auth.users set email = 'sol@tidepool.example-2' where id = x_uid;
  update auth.users set email = 'nina@reef.example' where id = x_uid;
  select email into v from public.profiles where id = xavi;
  r := r || format(E'\n%s Xavi: an email someone else has leaves his profile as it was (%s)', case when v = 'sol@tidepool.example-2' then 'ok  ' else 'FAIL' end, v);

  -- Sol hands Tidepool to Eve, who deletes it ----------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', s_uid, 'role', 'authenticated')::text, true);
  perform public.transfer_workspace(tide, eve);
  select count(*) into n from public.workspace_members where workspace_id = tide and profile_id = eve and left_at is null and not limited;
  select count(*) into n2 from public.project_members where profile_id = eve and project_id in (reef, kelp, shoal);
  r := r || format(E'\n%s Sol: hands it to Eve, who had limited access: the owner is a member, in every project (%s projects)', case when n = 1 and n2 = 3 then 'ok  ' else 'FAIL' end, n2);
  delete from public.workspaces where id = tide;
  select count(*) into n from public.workspaces where id = tide;
  r := r || format(E'\n%s Sol: a member again, he can''t delete it (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  perform set_config('request.jwt.claims', json_build_object('sub', e_uid, 'role', 'authenticated')::text, true);
  delete from public.workspaces where id = tide;
  perform set_config('role', 'none', true);
  select (select count(*) from public.workspaces where id = tide) + (select count(*) from public.projects where workspace_id = tide)
       + (select count(*) from public.chats where id in (dm, dm2)) + (select count(*) from public.duet_chats where workspace_id = tide)
       + (select count(*) from public.invites where workspace_id = tide) + (select count(*) from public.workspace_members where workspace_id = tide) into n;
  r := r || format(E'\n%s Eve: the new owner deletes it, with its projects, chats and invites (%s left)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.profiles where id in (nina, sol, xavi, eve);
  r := r || format(E'\n%s Eve: the people keep their accounts (%s)', case when n = 4 then 'ok  ' else 'FAIL' end, n);

  -- The tester, with limited access to the pilot, in two workspaces -----------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', w_uid, 'role', 'authenticated')::text, true);
  select count(*) into n from public.workspace_members where workspace_id = ws and profile_id = keller;
  r := r || format(E'\n%s Whiskr tester: with limited access, sees the owner, a member (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select (select count(*) from public.profiles where id = outsider) + (select count(*) from public.workspace_members where profile_id = outsider) into n;
  r := r || format(E'\n%s Whiskr tester: doesn''t see someone who is only in Recall (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.workspace_members m
    where m.workspace_id = ws and m.limited and m.profile_id <> w_profile
      and not exists (select 1 from public.project_members pm where pm.project_id = whiskr and pm.profile_id = m.profile_id);
  r := r || format(E'\n%s Whiskr tester: or anyone with limited access who isn''t in Whiskr (%s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  dm := public.start_chat(array[keller]);
  select count(*) into n from public.chats where id = dm and workspace_id = ws;
  r := r || format(E'\n%s Whiskr tester: a chat started without a workspace lands in his only one (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.create_workspace_invite(ws, 'new.person@test.example', whiskr);
    r := r || E'\nFAIL Whiskr tester: invited someone with limited access';
  exception when others then
    r := r || format(E'\n%s Whiskr tester: can''t invite anyone, even to Whiskr (%s)', case when sqlerrm = 'Only members of this workspace can invite people to it.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.create_project(ws, 'Side project');
    r := r || E'\nFAIL Whiskr tester: started a project with limited access';
  exception when others then
    r := r || format(E'\n%s Whiskr tester: or start a project (%s)', case when sqlerrm = 'With limited access you can''t start a project. Ask the owner to make you a member.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  second := public.create_workspace('Second studio');
  begin
    perform public.create_workspace_invite(second, 'eve@elsewhere.example', whiskr);
    r := r || E'\nFAIL Whiskr tester: invited someone to his workspace and to Whiskr, in another';
  exception when others then
    r := r || format(E'\n%s Whiskr tester: in his own workspace, an invite can''t name a project of another (%s)', case when sqlerrm = 'That project isn''t in this workspace.' then 'ok  ' else 'FAIL' end, sqlerrm);
  end;
  begin
    perform public.start_chat(array[keller], 'Launch');
    r := r || E'\nFAIL Whiskr tester: started a chat without saying which of two workspaces';
  exception when others then
    r := r || E'\nok   Whiskr tester: in two workspaces, a new chat says which one';
  end;
  -- A workspace with no project yet: its people chat all the same. It's undone again, so the rest
  -- runs as it would without it.
  begin
    perform set_config('role', 'none', true);
    perform private.add_to_workspace(second, keller, false);
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', w_uid, 'role', 'authenticated')::text, true);
    begin
      dm3 := public.start_chat(array[keller], p_workspace_id => second);
      select count(*) into n from public.chats where id = dm3 and workspace_id = second and kind = 'dm';
      r := r || format(E'\n%s Whiskr tester: chats with a member of his second workspace, which has no project (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
    exception when others then
      r := r || E'\nFAIL Whiskr tester: couldn''t chat in a workspace with no project (' || sqlerrm || ')';
    end;
    raise exception 'undo';
  exception when others then
    if sqlerrm <> 'undo' then
      r := r || E'\nFAIL Whiskr tester: the check of a workspace with no project stopped (' || sqlerrm || ')';
    end if;
  end;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', w_uid, 'role', 'authenticated')::text, true);
  select count(*) into n from public.workspace_members where workspace_id = second;
  r := r || format(E'\n%s Whiskr tester: and that is undone again (%s in his second workspace)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    insert into public.duet_chats (title, workspace_id) values ('Not mine', elsewhere);
    r := r || E'\nFAIL Whiskr tester: started a Duet chat in a workspace he''s not in';
  exception when others then
    r := r || E'\nok   Whiskr tester: can''t start a Duet chat in a workspace he''s not in';
  end;
  insert into public.duet_chats (title, workspace_id) values ('Second thoughts', second);
  select count(*) into n from public.duet_chats where workspace_id = second;
  r := r || format(E'\n%s Whiskr tester: starts a Duet chat in his second workspace (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  begin
    perform public.account_of_email('new.person@test.example');
    r := r || E'\nFAIL Whiskr tester: looked up whether an email has an account';
  exception when others then
    r := r || E'\nok   Whiskr tester: can''t look up whether an email has an account';
  end;
  begin
    perform public.workspace_files(ws);
    r := r || E'\nFAIL Whiskr tester: listed the workspace''s files';
  exception when others then
    r := r || E'\nok   Whiskr tester: can''t list the workspace''s files';
  end;
  begin
    perform public.leave_workspace(ws);
    select (select count(*) from public.projects) + (select count(*) from public.chats) into n;
    r := r || format(E'\n%s Whiskr tester: leaves Litterbox Labs, its projects and its chats (sees %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  exception when others then
    r := r || E'\nFAIL Whiskr tester: couldn''t leave: ' || sqlerrm;
  end;
  select count(*) into n from public.workspaces;
  r := r || format(E'\n%s Whiskr tester: keeps his own workspace, and sees nobody else''s (sees %s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  -- Keller, the pilot's owner ---------------------------------------------------------------
  select user_id into k_uid from public.profiles where id = keller;
  if k_uid is null then
    k_uid := gen_random_uuid();
    insert into auth.users (id, email, email_confirmed_at) values (k_uid, 'keller.owner@test.example', now());
    update public.profiles set user_id = k_uid where id = keller;
  end if;
  select count(*) into n2 from public.workspace_members where workspace_id = ws;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', k_uid, 'role', 'authenticated')::text, true);
  select count(*) into n from public.workspace_members where workspace_id = ws;
  r := r || format(E'\n%s Keller: a member sees everyone who is or was in the workspace (%s of %s)', case when n = n2 then 'ok  ' else 'FAIL' end, n, n2);
  select invite_id into an_invite from public.create_workspace_invite(ws, 'new.person@test.example', whiskr);
  select count(*) into n from public.invites where id = an_invite and workspace_id = ws and project_id = whiskr;
  r := r || format(E'\n%s Keller: invites someone to Whiskr only (%s invite)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  if outsider is not null then
    perform public.make_member(ws, outsider);
    select count(*) into n from public.projects p
      where p.workspace_id = ws
        and not exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.profile_id = outsider);
    r := r || format(E'\n%s Keller: makes someone who was only in Recall a member, in every project (%s missing)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
    perform public.limit_member(ws, outsider, recall);
    select count(*), bool_and(pm.project_id = recall) into n, b from public.project_members pm
      join public.projects p on p.id = pm.project_id
      where p.workspace_id = ws and pm.profile_id = outsider;
    r := r || format(E'\n%s Keller: and limits them to Recall again (%s project)', case when n = 1 and b then 'ok  ' else 'FAIL' end, n);
  end if;
  perform set_config('role', 'none', true);

  -- The server accepts an invite for a new account --------------------------------------------
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  invite_code := public.issue_invite_code(an_invite);
  select project_name, has_account into v, b from public.invite_preview(invite_code);
  r := r || format(E'\n%s server: the invite preview names Whiskr, for someone with no account yet (%s)', case when v = 'Whiskr' and not b then 'ok  ' else 'FAIL' end, v);
  select confirmed into b from public.account_of_email('NEW.person@test.example');
  r := r || format(E'\n%s server: finds the account that isn''t confirmed yet (confirmed: %s)', case when b is false then 'ok  ' else 'FAIL' end, b);
  begin
    perform public.accept_invite(invite_code, e_uid, 'Eve');
    r := r || E'\nFAIL server: accepted an invite for an account with a different email';
  exception when others then
    r := r || E'\nok   server: can''t accept an invite for an account with a different email';
  end;
  perform public.accept_invite(invite_code, p_uid, 'New Person');
  select id into newcomer from public.profiles where user_id = p_uid;
  select count(*) into n from public.project_members where profile_id = newcomer and project_id = whiskr;
  r := r || format(E'\n%s server: accepting puts them in Whiskr (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  select count(*) into n from public.workspace_members where profile_id = newcomer and workspace_id = ws and left_at is null and limited;
  r := r || format(E'\n%s server: and in Litterbox Labs, with limited access (%s)', case when n = 1 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  -- The new person leaves their only project -----------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  select count(*), max(name) into n, v from public.projects;
  r := r || format(E'\n%s new person: sees Whiskr and no other project (%s)', case when n = 1 and v = 'Whiskr' then 'ok  ' else 'FAIL' end, n);
  perform public.remove_project_member(whiskr, newcomer);
  select (select count(*) from public.workspaces) + (select count(*) from public.projects) into n;
  r := r || format(E'\n%s new person: leaving Whiskr, their only project, takes them out of Litterbox Labs (sees %s)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  perform set_config('role', 'none', true);

  -- The owner deletes the pilot, with everything in it ----------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', k_uid, 'role', 'authenticated')::text, true);
  begin
    delete from public.workspaces where id = ws;
    perform set_config('role', 'none', true);
    select (select count(*) from public.workspaces where id = ws) + (select count(*) from public.projects where workspace_id = ws)
         + (select count(*) from public.decisions) + (select count(*) from public.knots) + (select count(*) from public.chats where workspace_id = ws)
         + (select count(*) from public.duet_chats where workspace_id = ws) + (select count(*) from public.notices) into n;
    r := r || format(E'\n%s Keller: the owner can delete Litterbox Labs with everything in it (%s left)', case when n = 0 then 'ok  ' else 'FAIL' end, n);
  exception when others then
    perform set_config('role', 'none', true);
    r := r || E'\nFAIL Keller: couldn''t delete Litterbox Labs: ' || sqlerrm;
  end;

  raise exception E'Workspace checks (all rolled back):%', r;
end;
$$;
