-- The demo account (Keller, Dec 16, lib/demo.ts): whatever a demo changed in the demo story goes back each time the
-- demo account signs in or the app opens with it, so the story can be shown again and again. Only the demo account
-- calls it, and it only ever touches the demo story's workspace (Keller's workspace on live, made by hand).
--
-- The story's clock is one message in it (Lena's question about the old and new logo), sent two hours before the
-- story's "now". Everything made after that moment is what a demo added, and goes; what a demo changed goes back to
-- the story's first version. Then every time in the workspace moves up by (now - that moment), so the story reads as
-- happening right now; events move by whole calendar days in Pacific time, so "today at 4 PM" stays today at 4 PM.
-- The tables' own triggers stay out of it, so nothing new is written, checked or sent while it runs.

create or replace function public.demo_starts_over()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  ws constant uuid := '3ec7348c-d8f1-4818-a84e-695099ed4282';
  the_story constant text := 'Can the launch post show the old and new logo side by side?';
  me uuid;
  people uuid[];
  p uuid[];
  ch uuid[];
  anchor timestamptz;
  local_day date;
  d interval;
  days int;
  tbl text;
  t record;
  sets text;
  quiet constant text[] := array['decisions', 'decision_versions', 'artifacts', 'artifact_versions', 'context_docs',
    'context_versions', 'clashes', 'clash_views', 'duet_actions', 'knots', 'chat_members', 'project_members',
    'projects', 'threads', 'meeting_attendees'];
begin
  -- The demo account alone, signed in itself (never an AI tool's token).
  if auth.jwt() ->> 'client_id' is not null then
    raise exception 'Not for AI tools.' using errcode = '42501';
  end if;
  select pr.id into me
  from auth.users u join public.profiles pr on pr.user_id = u.id
  where u.id = auth.uid() and lower(u.email) = 'demo@whyspace.app';
  if me is null then
    raise exception 'Only the demo account starts the demo over.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.workspace_members where workspace_id = ws and profile_id = me and left_at is null) then
    return;
  end if;

  select m.created_at + interval '2 hours' into anchor
  from public.chat_messages m join public.chats c on c.id = m.chat_id
  where c.workspace_id = ws and not m.by_duet and m.body = the_story
  order by m.created_at limit 1;
  if anchor is null then
    return;
  end if;
  local_day := (anchor at time zone 'America/Los_Angeles')::date;
  select array_agg(id) into p from public.projects where workspace_id = ws;
  select array_agg(id) into ch from public.chats where workspace_id = ws;
  select array_agg(profile_id) into people from public.workspace_members where workspace_id = ws;

  -- 1. What a demo added goes -------------------------------------------------------------------------
  delete from public.chat_messages where chat_id = any(ch) and created_at > anchor;
  delete from public.chats where workspace_id = ws and created_at > anchor;
  delete from public.duet_messages where chat_id in (select id from public.duet_chats where workspace_id = ws) and created_at > anchor;
  delete from public.duet_chats where workspace_id = ws and created_at > anchor;
  delete from public.duet_log_asks where workspace_id = ws and created_at > anchor;
  delete from public.duet_logs where workspace_id = ws and created_at > anchor;
  delete from public.meeting_asks where workspace_id = ws and created_at > anchor;
  delete from public.duet_actions where project_id = any(p) and happened_at > anchor;
  delete from public.notices where project_id = any(p) and created_at > anchor;
  delete from public.clash_views where clash_id in (select id from public.clashes where project_id = any(p));
  delete from public.clashes where project_id = any(p) and created_at > anchor;
  delete from public.clash_checks where project_id = any(p) and created_at > anchor;
  delete from public.meetings where project_id = any(p) and created_at > anchor;
  delete from public.knots where project_id = any(p) and created_at > anchor;
  delete from public.decision_artifacts where project_id = any(p) and created_at > anchor;
  delete from public.decision_links where project_id = any(p) and created_at > anchor;
  delete from public.knot_links where project_id = any(p) and created_at > anchor;
  delete from public.artifact_sources where project_id = any(p) and created_at > anchor;
  delete from public.artifacts where project_id = any(p) and created_at > anchor;
  delete from public.decisions where project_id = any(p) and created_at > anchor;
  delete from public.summaries where project_id = any(p) and written_at > anchor;
  delete from public.activity where project_id = any(p) and started_at > anchor;
  delete from public.project_work where project_id = any(p) and last_at > anchor;
  delete from public.skipped_needs where profile_id = any(people);
  delete from public.stars where profile_id = any(people) and created_at > anchor;
  delete from public.tool_chats where profile_id = any(people) and started_at > anchor;
  delete from public.threads where project_id = any(p) and created_at > anchor;
  delete from public.projects where workspace_id = ws and created_at > anchor;
  select array_agg(id) into p from public.projects where workspace_id = ws;

  -- 2. What a demo changed goes back -------------------------------------------------------------------
  foreach tbl in array quiet loop
    execute format('alter table public.%I disable trigger user', tbl);
  end loop;

  -- Decisions: their first version, not archived, not folded
  update public.decisions d set title = v.title, why = v.why, state = v.state, version = v.number,
         withdrawn_at = null, withdrawn_by = null, folded_into = null, updated_at = d.created_at
  from public.decision_versions v
  where d.project_id = any(p) and d.updated_at > anchor and v.decision_id = d.id and v.number = 1;
  update public.decisions set withdrawn_at = null, withdrawn_by = null, folded_into = null
  where project_id = any(p) and (withdrawn_at is not null or folded_into is not null);
  delete from public.decision_versions where project_id = any(p) and number > 1;

  -- Artifacts: their first version, not archived
  update public.artifacts a set body = v.body, version = 1, updated_at = a.created_at
  from public.artifact_versions v
  where a.project_id = any(p) and a.updated_at > anchor and v.artifact_id = a.id and v.number = 1;
  update public.artifacts set archived_at = null, archived_by = null where project_id = any(p) and archived_at is not null;
  delete from public.artifact_versions where project_id = any(p) and number > 1;

  -- Context docs: the first version Whyspace wrote
  update public.context_docs c set body = v.body, number = 1, written_at = v.written_at, covers_at = v.covers_at, writing_until = null
  from public.context_versions v
  where c.project_id = any(p) and v.doc_id = c.id and v.number = 1 and c.number > 1;
  delete from public.context_versions where project_id = any(p) and number > 1;

  -- The sign-up clash is open, and waits in Keller's Needs you (seen before, not handled)
  update public.clashes set state = 'open', answer = null, answer_note = null, answered_by = null, answered_at = null,
         asked_at = null, resolved_by = null, resolved_at = null, dismissed_by = null, dismissed_at = null,
         dismissed_words = null, dismissed_against_words = null, held = false
  where project_id = any(p);
  insert into public.clash_views (clash_id, profile_id, seen_at, done_at)
  select id, me, anchor - interval '2 hours', null from public.clashes where project_id = any(p);

  -- Lena's question waits for Keller
  update public.duet_actions set answer = null, answered_at = null, saved_decision_id = null
  where project_id = any(p) and kind = 'asked';

  -- Tasks as the story set them
  update public.knots k set state = s.state::knot_state, assignee_id = s.who,
         tied_at = case when s.state = 'tied' then coalesce(k.tied_at, k.created_at + interval '2 days') else null end,
         updated_at = k.created_at
  from (values
    ('Build the sign-up screen', 'in_progress', '00aff271-2813-432e-9838-7ee2ce9fcce1'::uuid),
    ('Decide how streaks handle a missed day', 'open', me),
    ('Write the App Store description', 'open', '7f6a8a49-9fa0-47f0-a56e-daa4bf0e79fb'::uuid),
    ('Take the App Store screenshots', 'in_progress', '502eab36-c9e4-4483-a9a2-cfe42ed5701f'::uuid),
    ('Write the launch post', 'open', me),
    ('Book the last six interviews', 'in_progress', 'b11e5f7a-3b30-4366-b53f-f00eb0b3e833'::uuid),
    ('Sum up all twelve interviews', 'open', 'b11e5f7a-3b30-4366-b53f-f00eb0b3e833'::uuid),
    ('Export the app icon at every size', 'open', '502eab36-c9e4-4483-a9a2-cfe42ed5701f'::uuid),
    ('Write the habit app case study', 'in_progress', me),
    ('Design the three onboarding screens', 'tied', '502eab36-c9e4-4483-a9a2-cfe42ed5701f'::uuid),
    ('Draw the new logo', 'tied', '502eab36-c9e4-4483-a9a2-cfe42ed5701f'::uuid),
    ('Write the interview guide', 'tied', 'b11e5f7a-3b30-4366-b53f-f00eb0b3e833'::uuid)
  ) s(title, state, who)
  where k.project_id = any(p) and k.title = s.title;

  -- Chats unread for Keller (Priya's was read a day before)
  update public.chat_members cm set last_read_at = anchor - case when c.kind = 'dm' and exists (
      select 1 from public.chat_members o where o.chat_id = c.id and o.profile_id = 'b11e5f7a-3b30-4366-b53f-f00eb0b3e833')
      then interval '1 day' else interval '20 hours' end
  from public.chats c
  where c.id = cm.chat_id and c.workspace_id = ws and cm.profile_id = me;

  -- Keller last looked at his projects two evenings before, and all four are pinned in order
  update public.project_members pm set pinned = true, last_seen_at = ((local_day - 2) + time '18:00') at time zone 'America/Los_Angeles',
         pin_position = case pr.name when 'Habit app 2.0' then 1 when 'Brand refresh' then 2 when 'User research' then 3 else 4 end
  from public.projects pr
  where pr.id = pm.project_id and pr.workspace_id = ws and pm.profile_id = me;
  update public.projects set archived_at = null where workspace_id = ws;
  update public.threads set archived_at = null where project_id = any(p);

  -- Keller hasn't answered the events others invited him to
  update public.meeting_attendees a set response = case when m.host_id = me then 'accepted'::meeting_response else 'invited'::meeting_response end,
         responded_at = case when m.host_id = me then anchor - interval '2 days' end
  from public.meetings m
  where m.id = a.meeting_id and m.project_id = any(p) and a.profile_id = me;

  foreach tbl in array quiet loop
    execute format('alter table public.%I enable trigger user', tbl);
  end loop;

  -- 3. The story moves up to now ----------------------------------------------------------------------
  d := now() - anchor;
  if d < interval '1 minute' then
    return;
  end if;
  days := (now() at time zone 'America/Los_Angeles')::date - local_day;
  select array_agg(id) into ch from public.chats where workspace_id = ws;
  for t in select * from (values
    ('activity', 'project_id = any($1)'), ('artifact_sources', 'project_id = any($1)'),
    ('artifact_versions', 'project_id = any($1)'), ('artifacts', 'project_id = any($1)'),
    ('clash_checks', 'project_id = any($1)'), ('clashes', 'project_id = any($1)'),
    ('context_docs', 'project_id = any($1)'), ('context_versions', 'project_id = any($1)'),
    ('decision_artifacts', 'project_id = any($1)'), ('decision_doc_checks', 'project_id = any($1)'),
    ('decision_links', 'project_id = any($1)'), ('decision_meanings', 'project_id = any($1)'),
    ('decision_versions', 'project_id = any($1)'), ('decisions', 'project_id = any($1)'),
    ('duet_actions', 'project_id = any($1)'), ('github_work', 'project_id = any($1)'),
    ('knot_assignees', 'project_id = any($1)'), ('knot_links', 'project_id = any($1)'),
    ('knots', 'project_id = any($1)'), ('meeting_attendees', 'project_id = any($1)'),
    ('meetings', 'project_id = any($1)'), ('milestones', 'project_id = any($1)'),
    ('notices', 'project_id = any($1)'), ('project_members', 'project_id = any($1)'),
    ('project_repos', 'project_id = any($1)'), ('project_work', 'project_id = any($1)'),
    ('saved_views', 'project_id = any($1)'), ('summaries', 'project_id = any($1)'),
    ('threads', 'project_id = any($1)'),
    ('projects', 'workspace_id = $5'), ('chats', 'workspace_id = $5'), ('duet_chats', 'workspace_id = $5'),
    ('duet_logs', 'workspace_id = $5'), ('duet_log_asks', 'workspace_id = $5'), ('meeting_asks', 'workspace_id = $5'),
    ('chat_members', 'chat_id = any($2)'), ('chat_messages', 'chat_id = any($2)'), ('chat_threads', 'chat_id = any($2)'),
    ('duet_messages', 'chat_id in (select id from public.duet_chats where workspace_id = $5)'),
    ('clash_views', 'clash_id in (select id from public.clashes where project_id = any($1))'),
    ('decision_options', 'decision_id in (select id from public.decisions where project_id = any($1))'),
    ('decision_replies', 'decision_id in (select id from public.decisions where project_id = any($1))'),
    ('decision_sources', 'decision_id in (select id from public.decisions where project_id = any($1))'),
    ('knot_comments', 'knot_id in (select id from public.knots where project_id = any($1))'),
    ('skipped_needs', 'profile_id = any($6)'), ('stars', 'profile_id = any($6)'), ('tool_chats', 'profile_id = any($6)')
  ) v(tbl, cond) loop
    select string_agg(
             case
               when c.data_type = 'date' then format('%I = %I + $3', c.column_name, c.column_name)
               when (t.tbl = 'meetings' and c.column_name in ('starts_at', 'ends_at'))
                 or (t.tbl = 'meeting_asks' and c.column_name = 'meeting_at')
                 then format('%I = %I + $3 * interval ''1 day''', c.column_name, c.column_name)
               else format('%I = %I + $4', c.column_name, c.column_name)
             end, ', ')
      into sets
    from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = t.tbl
      and c.data_type in ('timestamp with time zone', 'date');
    if sets is not null then
      execute format('alter table public.%I disable trigger user', t.tbl);
      execute format('update public.%I set %s where %s', t.tbl, sets, t.cond) using p, ch, days, d, ws, people;
      execute format('alter table public.%I enable trigger user', t.tbl);
    end if;
  end loop;
end;
$$;

revoke all on function public.demo_starts_over() from public, anon;
grant execute on function public.demo_starts_over() to authenticated;
