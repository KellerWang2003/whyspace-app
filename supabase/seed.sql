-- Starter data: Litterbox Labs, two teams, six people and four weeks of real
-- work, so every screen of the app has something in it the first time someone
-- signs in.
--
-- Whiskr is a swipe app for cat playdates. Its story: the brand starts red,
-- research finds cats can't see red, the brand changes to blue, and a promo
-- end card in red then clashes with that change.
-- Recall turns course PDFs into cited practice questions.
--
-- Part 1: the workspace, the two projects, the people, their decisions and
--   knots, the clash, and an invite for Keller.
-- Part 2: everything else the screens show: four empty projects, artifacts,
--   meetings, milestones, a decision's details, the AI chats decisions came
--   from, chats, Duet, notices for Today, who is working on what, summaries
--   and saved views.
-- Parts 3 to 5: the owner, when each decision was logged, and the versions
--   and archived decisions a decision's History shows.
-- Part 6: the context doc at the top of each thread and project, and what
--   two artifacts were built from.
--
-- Nobody here has an account yet. The last statement prints an invite code for
-- Keller; join with it in the app to claim Keller's profile.
-- Dates count back from the day part 1 ran, so the four weeks look recent.
-- Part 2's times of day are Pacific time.
-- Run it on a new database (the Supabase SQL editor works). Running it again
-- is safe: a part that's already in skips itself.

create temporary table if not exists seed_output (keller_invite_code text);

-- Part 1 ------------------------------------------------------------------------

do $$
declare
  day0 timestamptz := date_trunc('day', now());
  ws uuid;
  whiskr uuid;
  recall uuid;
  -- people
  keller uuid;
  christine uuid;
  trevor uuid;
  kelly uuid;
  jordan uuid;
  sam uuid;
  -- threads
  w_research uuid;
  w_app uuid;
  w_brand uuid;
  w_marketing uuid;
  r_interviews uuid;
  r_concept uuid;
  r_prototype uuid;
  r_crit uuid;
  -- decisions
  d_indoor uuid;
  d_red uuid;
  d_swipe uuid;
  d_instagram uuid;
  d_home uuid;
  d_fullscreen uuid;
  d_austin uuid;
  d_move uuid;
  d_dot uuid;
  d_purr uuid;
  d_logo uuid;
  d_blue uuid;
  d_pounce uuid;
  d_short uuid;
  d_bluecard uuid;
  d_redcard uuid;
  d_lecture uuid;
  d_midterms uuid;
  d_five uuid;
  d_pdfs uuid;
  d_mock uuid;
  d_flow uuid;
  d_cite uuid;
  d_four uuid;
  d_failures uuid;
  d_split uuid;
  v_code text;
begin
  if exists (select 1 from public.workspaces where name = 'Litterbox Labs') then
    raise notice 'Litterbox Labs is already seeded. Nothing to do.';
    return;
  end if;

  -- Workspace and projects -------------------------------------------------

  -- The pilot workspace: Whyspace is tested here, so its AI has no monthly limit (ai_credits).
  insert into public.workspaces (name, created_at, plan)
  values ('Litterbox Labs', day0 - interval '29 days', 'pilot')
  returning id into ws;

  insert into public.projects (workspace_id, name, brief, created_at)
  values (ws, 'Whiskr', 'A swipe app for cat playdates.', day0 - interval '29 days')
  returning id into whiskr;

  insert into public.projects (workspace_id, name, brief, created_at)
  values (ws, 'Recall', 'Turns course PDFs into cited practice questions.', day0 - interval '28 days')
  returning id into recall;

  -- People (no accounts yet) ----------------------------------------------

  insert into public.profiles (name, email, title) values
    ('Keller', 'keller@whiskr.example', 'Chief marketing officer') returning id into keller;
  insert into public.profiles (name, email, title) values
    ('Christine', 'christine@whiskr.example', 'CEO') returning id into christine;
  insert into public.profiles (name, email, title) values
    ('Trevor', 'trevor@whiskr.example', 'Chief research officer') returning id into trevor;
  insert into public.profiles (name, email, title) values
    ('Kelly', 'kelly@whiskr.example', 'Chief product officer') returning id into kelly;
  insert into public.profiles (name, email, title) values
    ('Jordan Kim', 'jordan.kim@studio.example', 'AI Studio teammate') returning id into jordan;
  insert into public.profiles (name, email, title) values
    ('Sam Rivera', 'sam.rivera@studio.example', 'AI Studio teammate') returning id into sam;

  insert into public.project_members (project_id, profile_id, joined_at) values
    (whiskr, keller, day0 - interval '29 days'),
    (whiskr, christine, day0 - interval '29 days'),
    (whiskr, trevor, day0 - interval '29 days'),
    (whiskr, kelly, day0 - interval '29 days'),
    (recall, keller, day0 - interval '28 days'),
    (recall, jordan, day0 - interval '28 days'),
    (recall, sam, day0 - interval '28 days');

  -- Threads -----------------------------------------------------------------

  insert into public.threads (project_id, name, position) values (whiskr, 'Research', 1) returning id into w_research;
  insert into public.threads (project_id, name, position) values (whiskr, 'App', 2) returning id into w_app;
  insert into public.threads (project_id, name, position) values (whiskr, 'Brand', 3) returning id into w_brand;
  insert into public.threads (project_id, name, position) values (whiskr, 'Marketing', 4) returning id into w_marketing;
  insert into public.threads (project_id, name, position) values (recall, 'Interviews', 1) returning id into r_interviews;
  insert into public.threads (project_id, name, position) values (recall, 'Concept', 2) returning id into r_concept;
  insert into public.threads (project_id, name, position) values (recall, 'Prototype', 3) returning id into r_prototype;
  insert into public.threads (project_id, name, position) values (recall, 'Final crit', 4) returning id into r_crit;

  -- Whiskr decisions --------------------------------------------------------

  -- Week 1
  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_research, 'Start with indoor cats in apartments',
    'Owners of indoor cats told us playdates are the hardest thing for them to arrange, so they need us most.',
    'confirmed', christine, day0 - interval '27 days' + interval '15 hours')
  returning id into d_indoor;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_brand, 'Use red as the brand color',
    'Red feels playful and stands out.',
    'confirmed', trevor, day0 - interval '26 days' + interval '17 hours')
  returning id into d_red;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_app, 'Build the swipe card before profiles',
    'Swiping is the one part we can test with real cats in two weeks.',
    'confirmed', kelly, day0 - interval '25 days' + interval '16 hours')
  returning id into d_swipe;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_marketing, 'Reach cat owners on Instagram first',
    'Most owners in our survey said that''s where they find new pet products.',
    'confirmed', keller, day0 - interval '24 days' + interval '18 hours')
  returning id into d_instagram;

  -- Week 2
  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_research, 'Test with cats at their owners'' homes, not in a studio',
    'Cats only act like themselves in places they know. In the studio they hid under a chair.',
    'confirmed', trevor, day0 - interval '20 days' + interval '14 hours')
  returning id into d_home;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_app, 'Make the swipe card fill the whole screen',
    'Paws miss small targets, and a full-screen card is easy to hit.',
    'confirmed', kelly, day0 - interval '18 days' + interval '16 hours')
  returning id into d_fullscreen;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_marketing, 'Launch in Austin first',
    'Two partner shelters there can bring cats to our test days, and owners can meet in person.',
    'confirmed', christine, day0 - interval '16 days' + interval '19 hours')
  returning id into d_austin;

  -- Week 3: the cat test changes everything
  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_research, 'Make things move to get cats'' attention',
    'In user testing, all 3 cats ignored the still card and chased anything that moved.',
    'confirmed', trevor, day0 - interval '12 days' + interval '15 hours')
  returning id into d_move;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_app, 'Add a moving dot that shows cats where to swipe',
    'Cats follow a moving dot, so it shows them where to swipe. It beat wiggling the whole card, which was hard for a paw to hit.',
    'confirmed', kelly, day0 - interval '12 days' + interval '18 hours')
  returning id into d_dot;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_app, 'Add a purring sound to the dot',
    'Research found that cats pay attention to purring sounds.',
    'confirmed', trevor, day0 - interval '11 days' + interval '14 hours')
  returning id into d_purr;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_brand, 'Add the swipe dot to the logo',
    'Cats already know the dot from the app, so they''ll recognize the logo.',
    'confirmed', trevor, day0 - interval '11 days' + interval '17 hours')
  returning id into d_logo;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, replaces_id, decided_at)
  values (whiskr, w_brand, 'Change the brand color from red to blue',
    'Research found that cats can''t see red. Blue is the color they see best.',
    'confirmed', trevor, d_red, day0 - interval '10 days' + interval '16 hours')
  returning id into d_blue;

  -- Week 4: the promo video
  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_marketing, 'Start the promo video with a real cat clip',
    'Seeing a real cat chase the screen explains the app in a second.',
    'confirmed', keller, day0 - interval '5 days' + interval '17 hours')
  returning id into d_pounce;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_marketing, 'Make the promo video 15 seconds',
    'Cats lose interest fast.',
    'confirmed', keller, day0 - interval '2 days' + interval '15 hours')
  returning id into d_short;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_marketing, 'Use blue for the promo title card',
    'It follows the brand color change, since cats see blue best.',
    'confirmed', keller, day0 - interval '1 day' + interval '16 hours')
  returning id into d_bluecard;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_marketing, 'Make the end card red, like the old logo',
    'People know the red logo from the posters.',
    'confirmed', keller, now() - interval '3 hours')
  returning id into d_redcard;

  -- Recall decisions --------------------------------------------------------

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (recall, r_interviews, 'Focus on students reviewing one lecture at a time',
    'Students couldn''t tell what they understood after rereading their notes.',
    'confirmed', jordan, day0 - interval '26 days' + interval '20 hours')
  returning id into d_lecture;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (recall, r_interviews, 'Interview students the week before midterms',
    'That''s when they actually review, so they still remember what went wrong.',
    'confirmed', sam, day0 - interval '23 days' + interval '19 hours')
  returning id into d_midterms;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (recall, r_concept, 'Generate five practice questions from one course PDF',
    'It''s a full loop two people can build and test before the prototype is due.',
    'confirmed', keller, day0 - interval '19 days' + interval '21 hours')
  returning id into d_five;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (recall, r_concept, 'Use the course''s own PDFs, not textbook chapters',
    'Lecture slides match what''s on the exam, so practicing with them feels worth it.',
    'confirmed', sam, day0 - interval '17 days' + interval '18 hours')
  returning id into d_pdfs;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (recall, r_prototype, 'Build a clickable mock with prewritten questions',
    'It''s the fastest way to show the flow at concept review.',
    'confirmed', keller, day0 - interval '15 days' + interval '20 hours')
  returning id into d_mock;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, replaces_id, decided_at)
  values (recall, r_prototype, 'Build one working upload-to-feedback flow',
    'Studio feedback: test real model mistakes, not a mock.',
    'confirmed', keller, d_mock, day0 - interval '12 days' + interval '21 hours')
  returning id into d_flow;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (recall, r_concept, 'Attach a source page to every answer explanation',
    'In our first evaluation, 2 of 15 questions had no supporting passage, and students couldn''t check them.',
    'confirmed', jordan, day0 - interval '8 days' + interval '22 hours')
  returning id into d_cite;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (recall, r_prototype, 'Test with four classmates before the final crit',
    'Four people is enough to see the same mistake twice.',
    'confirmed', sam, day0 - interval '5 days' + interval '19 hours')
  returning id into d_four;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (recall, r_crit, 'Show model failures alongside the successful demo',
    'The critique needs proof that we iterated.',
    'confirmed', jordan, day0 - interval '3 days' + interval '20 hours')
  returning id into d_failures;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (recall, r_crit, 'How should we split the demo and evaluation story?',
    null,
    'open', keller, day0 - interval '1 day' + interval '21 hours')
  returning id into d_split;

  -- Where decisions came from -----------------------------------------------

  insert into public.decision_sources (decision_id, kind, label, tool, quote) values
    (d_indoor, 'research', 'Owner interviews, 12 people', null, null),
    (d_red, 'doc', 'Brand moodboard', 'Figma', null),
    (d_swipe, 'meeting', 'Product planning', null, null),
    (d_instagram, 'research', 'Owner survey, 48 responses', null, null),
    (d_home, 'chat', '#research', 'Slack', 'Studio cats just hide under the chair.'),
    (d_fullscreen, 'test', 'Paw test with Mochi', null, null),
    (d_austin, 'meeting', 'Weekly sync', null, null),
    (d_move, 'test', 'User testing with 3 cats', null, null),
    (d_move, 'chat', 'Trevor''s chat with Claude', 'Claude', 'She only looks when something moves.'),
    (d_dot, 'test', 'Kelly''s two prototypes', 'Claude Code', 'The dot beat the wiggling card.'),
    (d_purr, 'research', 'Cat research, 3 sources', 'Perplexity', null),
    (d_logo, 'doc', 'Logo explorations', 'Figma', null),
    (d_blue, 'research', 'Cat vision research', 'Claude', 'Cats see red as gray.'),
    (d_pounce, 'test', 'Luna pounces at 0:42', null, null),
    (d_short, 'chat', 'Keller''s chat with Claude', 'Claude', 'Let''s keep it short, like 15 seconds.'),
    (d_bluecard, 'chat', 'Keller''s chat with Claude', 'Claude', 'Title card in the brand blue, white type.'),
    (d_redcard, 'chat', 'Keller''s chat with Claude', 'Claude', 'End on the red logo card people know.'),
    (d_lecture, 'research', 'Six classmate interviews', null, null),
    (d_midterms, 'chat', '#recall', 'Slack', null),
    (d_five, 'meeting', 'Concept review', null, 'Upload, practice, check the explanation, and return to the source.'),
    (d_pdfs, 'research', 'Syllabus check across 4 courses', null, null),
    (d_mock, 'doc', 'Prototype plan', 'Figma', null),
    (d_flow, 'meeting', 'Studio feedback', null, null),
    (d_cite, 'chat', 'Jordan''s session in Grok Build', 'Grok Build', 'Only return questions with a supporting passage and a page number we can link back to.'),
    (d_four, 'meeting', 'Weekly check-in', null, null),
    (d_failures, 'test', 'First evaluation, 15 questions', null, null);

  -- Knots: the follow-up work ---------------------------------------------

  insert into public.knots (project_id, decision_id, title, state, assignee_id, created_by, due_on, tied_at, created_at) values
    (whiskr, d_pounce, 'Review the posters and video before launch', 'open', christine, christine, (day0 + interval '3 days')::date, null, day0 - interval '4 days'),
    (whiskr, d_blue, 'Change the posters from red to blue', 'open', keller, trevor, (day0 + interval '2 days')::date, null, day0 - interval '10 days'),
    (whiskr, d_short, 'Plan the 15-second promo video', 'in_progress', keller, keller, (day0 + interval '4 days')::date, null, day0 - interval '2 days'),
    (whiskr, d_dot, 'Add the moving dot to the swipe card', 'in_progress', kelly, kelly, (day0 + interval '1 day')::date, null, day0 - interval '12 days'),
    (whiskr, d_blue, 'Change the app from red to blue', 'tied', kelly, trevor, null, day0 - interval '8 days', day0 - interval '10 days'),
    (whiskr, d_logo, 'Add the swipe dot to the logo', 'tied', trevor, trevor, null, day0 - interval '9 days', day0 - interval '11 days'),
    (whiskr, d_move, 'Review the cat test videos', 'tied', trevor, trevor, null, day0 - interval '11 days', day0 - interval '12 days'),
    (recall, d_flow, 'Connect Recall''s upload, quiz, and feedback screens', 'in_progress', keller, keller, (day0 + interval '5 days')::date, null, day0 - interval '12 days'),
    (recall, d_cite, 'Design a source citation that opens the right PDF page', 'open', keller, jordan, (day0 + interval '6 days')::date, null, day0 - interval '8 days'),
    (recall, d_five, 'Evaluate generated questions on three course PDFs', 'open', jordan, jordan, (day0 + interval '3 days')::date, null, day0 - interval '6 days'),
    (recall, d_four, 'Schedule four classmate tests', 'open', sam, sam, (day0 + interval '2 days')::date, null, day0 - interval '5 days'),
    (recall, d_split, 'Outline our critique story and divide presentation roles', 'open', jordan, keller, (day0 + interval '7 days')::date, null, day0 - interval '1 day'),
    (recall, d_lecture, 'Interview six classmates about reviewing lectures', 'tied', jordan, jordan, null, day0 - interval '25 days', day0 - interval '27 days');

  -- The clash: Duet caught a red end card after the brand changed to blue ----

  insert into public.clashes (project_id, decision_id, clashes_with_id, note, state, raised_by, created_at)
  values (whiskr, d_redcard, d_blue,
    'The end card brings back red, but the brand changed to blue because cats can''t see red.',
    'open', null, now() - interval '3 hours');

  -- An invite for Keller, from Christine --------------------------------------

  v_code := private.new_invite_code();
  insert into public.invites (project_id, email, code_hash, invited_by)
  values (whiskr, 'keller@whiskr.example', private.invite_code_hash(v_code), christine);
  insert into seed_output (keller_invite_code) values (v_code);
end;
$$;

-- Part 2 ------------------------------------------------------------------------
-- Everything else the screens show, on top of part 1: four empty projects, each
-- project's and thread's look, artifacts, meetings, milestones, a decision's
-- details, the AI chats decisions came from, chats, Duet, notices for Today,
-- who is working on what, summaries and saved views.
-- It finds part 1's rows by name, so it also runs on a database where part 1
-- ran earlier and people already joined.

-- Helpers for this run only. seed_at is a past time: a day counted from today and
-- a Pacific time of day. Today's story runs until about 13:20, so earlier in the
-- day everything moves back by the same amount, which keeps its order and keeps
-- it in the past. seed_on is a time as it is, which can be in the future.
create function pg_temp.seed_at(p_day date, p_days integer, p_time time) returns timestamptz
language sql stable
as $$
  select least(
    ((p_day + p_days) + p_time) at time zone 'America/Los_Angeles'
      - greatest(interval '0', ((p_day + time '13:20') at time zone 'America/Los_Angeles') - now()),
    now() - interval '1 minute'
  )
$$;

create function pg_temp.seed_on(p_day date, p_days integer, p_time time) returns timestamptz
language sql stable
as $$
  select ((p_day + p_days) + p_time) at time zone 'America/Los_Angeles'
$$;

create function pg_temp.seed_attend(
  p_meeting uuid, p_people uuid[], p_response public.meeting_response default 'accepted'
) returns void
language sql
as $$
  insert into public.meeting_attendees (meeting_id, project_id, profile_id, response, responded_at)
  select m.id, m.project_id, x, p_response, case when p_response = 'invited' then null else m.created_at end
  from public.meetings m, unnest(p_people) as x
  where m.id = p_meeting
$$;

create function pg_temp.seed_message(
  p_chat uuid, p_author uuid, p_body text, p_at timestamptz,
  p_by_duet boolean default false, p_reply_to uuid default null, p_quote uuid default null,
  p_from uuid default null, p_sure public.duet_sure default null, p_caught uuid default null,
  p_clash uuid default null, p_ask uuid default null, p_cards uuid[] default '{}'
) returns uuid
language plpgsql
as $$
declare
  v_id uuid;
begin
  insert into public.chat_messages (
    chat_id, author_id, by_duet, body, reply_to_id, quote_id, answered_from_id, sure,
    caught_decision_id, clash_id, duet_action_id, created_at
  )
  values (p_chat, p_author, p_by_duet, p_body, p_reply_to, p_quote, p_from, p_sure, p_caught, p_clash, p_ask, p_at)
  returning id into v_id;

  insert into public.chat_message_decisions (message_id, decision_id, position)
  select v_id, c, (ord - 1)::integer from unnest(p_cards) with ordinality as x(c, ord);
  return v_id;
end;
$$;

-- One turn in a Duet chat: the question, the answer 20 seconds later, and what the answer cites.
create function pg_temp.seed_duet_turn(
  p_chat uuid, p_question text, p_answer text, p_at timestamptz, p_refs uuid[] default '{}'
) returns void
language plpgsql
as $$
declare
  v_answer uuid;
begin
  insert into public.duet_messages (chat_id, role, body, created_at) values (p_chat, 'member', p_question, p_at);
  insert into public.duet_messages (chat_id, role, body, created_at)
  values (p_chat, 'duet', p_answer, p_at + interval '20 seconds')
  returning id into v_answer;

  insert into public.duet_message_refs (message_id, decision_id, position)
  select v_answer, r, (ord - 1)::integer from unnest(p_refs) with ordinality as x(r, ord);
end;
$$;

do $$
declare
  ws uuid;
  day0 timestamptz;
  v_today date;
  v_at timestamptz;
  v_monday date;
  i integer;
  -- projects
  whiskr uuid;
  recall uuid;
  holiday uuid;
  seedround uuid;
  panel uuid;
  android uuid;
  -- people
  keller uuid;
  christine uuid;
  trevor uuid;
  kelly uuid;
  jordan uuid;
  sam uuid;
  -- threads
  w_research uuid;
  w_brand uuid;
  w_app uuid;
  w_marketing uuid;
  r_interviews uuid;
  r_concept uuid;
  r_prototype uuid;
  r_crit uuid;
  -- decisions
  d_red uuid;
  d_austin uuid;
  d_move uuid;
  d_dot uuid;
  d_purr uuid;
  d_logo uuid;
  d_blue uuid;
  d_pounce uuid;
  d_short uuid;
  d_bluecard uuid;
  d_redcard uuid;
  d_lecture uuid;
  d_five uuid;
  d_flow uuid;
  d_cite uuid;
  d_failures uuid;
  d_split uuid;
  d_posters uuid;
  d_beside uuid;
  d_three uuid;
  v_clash uuid;
  v_clash_at timestamptz;
  -- knots
  k_review uuid;
  k_posters uuid;
  k_promo uuid;
  k_dot uuid;
  k_app_blue uuid;
  k_logo uuid;
  k_videos uuid;
  k_connect uuid;
  k_cite uuid;
  k_eval uuid;
  k_tests uuid;
  k_story uuid;
  k_interviews uuid;
  -- artifacts
  w1 uuid;
  w2 uuid;
  w3 uuid;
  w4 uuid;
  w5 uuid;
  w6 uuid;
  w7 uuid;
  w8 uuid;
  a11 uuid;
  a12 uuid;
  a13 uuid;
  a14 uuid;
  a15 uuid;
  a16 uuid;
  a17 uuid;
  -- meetings
  m_first_test uuid;
  m_video_review uuid;
  m_poster_review uuid;
  m_print_proof uuid;
  m_vet uuid;
  m_screens uuid;
  m_checkin uuid;
  m_scope uuid;
  m_synthesis uuid;
  m_desk_crit uuid;
  m_concept_review uuid;
  m_final_crit uuid;
  v_sync uuid;
  -- AI chats decisions came from
  tc_opening uuid;
  tc_plan uuid;
  tc_feedback uuid;
  tc_attention uuid;
  tc_see uuid;
  tc_swipe uuid;
  tc_cite uuid;
  tc_themes uuid;
  tc_concept uuid;
  -- chats and messages
  c_brand uuid;
  c_marketing uuid;
  c_kelly uuid;
  c_trevor uuid;
  c_christine uuid;
  c_jordan uuid;
  c_kelly_trevor uuid;
  b1 uuid;
  b3 uuid;
  b5 uuid;
  m1 uuid;
  q uuid;
  -- what each Duet did
  du1 uuid;
  du2 uuid;
  du3 uuid;
  du4 uuid;
  du5 uuid;
  du6 uuid;
  du7 uuid;
  du8 uuid;
  du9 uuid;
  du10 uuid;
  du11 uuid;
  du20 uuid;
  -- Duet chats and notices
  v_chat uuid;
  n uuid;
begin
  select id, created_at into ws, day0 from public.workspaces where name = 'Litterbox Labs';
  if ws is null then
    raise notice 'Run part 1 first: Litterbox Labs isn''t here yet.';
    return;
  end if;
  -- Part 1's today: it made the workspace 29 days before it. Part 2's today is the
  -- same day, or the day before when it's still that day in California.
  day0 := day0 + interval '29 days';
  v_today := least(day0::date, (now() at time zone 'America/Los_Angeles')::date);

  select id into whiskr from public.projects where workspace_id = ws and name = 'Whiskr';
  select id into recall from public.projects where workspace_id = ws and name = 'Recall';

  if exists (select 1 from public.artifacts where project_id = whiskr) then
    raise notice 'Part 2 is already in. Nothing to do.';
    return;
  end if;

  select id into keller from public.profiles where email = 'keller@whiskr.example';
  select id into christine from public.profiles where email = 'christine@whiskr.example';
  select id into trevor from public.profiles where email = 'trevor@whiskr.example';
  select id into kelly from public.profiles where email = 'kelly@whiskr.example';
  select id into jordan from public.profiles where email = 'jordan.kim@studio.example';
  select id into sam from public.profiles where email = 'sam.rivera@studio.example';

  select id into w_research from public.threads where project_id = whiskr and name = 'Research';
  select id into w_brand from public.threads where project_id = whiskr and name = 'Brand';
  select id into w_app from public.threads where project_id = whiskr and name = 'App';
  select id into w_marketing from public.threads where project_id = whiskr and name = 'Marketing';
  select id into r_interviews from public.threads where project_id = recall and name = 'Interviews';
  select id into r_concept from public.threads where project_id = recall and name = 'Concept';
  select id into r_prototype from public.threads where project_id = recall and name = 'Prototype';
  select id into r_crit from public.threads where project_id = recall and name = 'Final crit';

  select id into d_red from public.decisions where project_id = whiskr and title = 'Use red as the brand color';
  select id into d_austin from public.decisions where project_id = whiskr and title = 'Launch in Austin first';
  select id into d_move from public.decisions where project_id = whiskr and title = 'Make things move to get cats'' attention';
  select id into d_dot from public.decisions where project_id = whiskr and title = 'Add a moving dot that shows cats where to swipe';
  select id into d_purr from public.decisions where project_id = whiskr and title = 'Add a purring sound to the dot';
  select id into d_logo from public.decisions where project_id = whiskr and title = 'Add the swipe dot to the logo';
  select id into d_blue from public.decisions where project_id = whiskr and title = 'Change the brand color from red to blue';
  select id into d_pounce from public.decisions where project_id = whiskr and title = 'Start the promo video with a real cat clip';
  select id into d_short from public.decisions where project_id = whiskr and title = 'Make the promo video 15 seconds';
  select id into d_bluecard from public.decisions where project_id = whiskr and title = 'Use blue for the promo title card';
  select id into d_redcard from public.decisions where project_id = whiskr and title = 'Make the end card red, like the old logo';
  select id into d_lecture from public.decisions where project_id = recall and title = 'Focus on students reviewing one lecture at a time';
  select id into d_five from public.decisions where project_id = recall and title = 'Generate five practice questions from one course PDF';
  select id into d_flow from public.decisions where project_id = recall and title = 'Build one working upload-to-feedback flow';
  select id into d_cite from public.decisions where project_id = recall and title = 'Attach a source page to every answer explanation';
  select id into d_failures from public.decisions where project_id = recall and title = 'Show model failures alongside the successful demo';
  select id into d_split from public.decisions where project_id = recall and title = 'How should we split the demo and evaluation story?';
  select id, created_at into v_clash, v_clash_at from public.clashes where decision_id = d_redcard and clashes_with_id = d_blue;

  select id into k_review from public.knots where project_id = whiskr and title = 'Review the posters and video before launch';
  select id into k_posters from public.knots where project_id = whiskr and title = 'Change the posters from red to blue';
  select id into k_promo from public.knots where project_id = whiskr and title = 'Plan the 15-second promo video';
  select id into k_dot from public.knots where project_id = whiskr and title = 'Add the moving dot to the swipe card';
  select id into k_app_blue from public.knots where project_id = whiskr and title = 'Change the app from red to blue';
  select id into k_logo from public.knots where project_id = whiskr and title = 'Add the swipe dot to the logo';
  select id into k_videos from public.knots where project_id = whiskr and title = 'Review the cat test videos';
  select id into k_connect from public.knots where project_id = recall and title = 'Connect Recall''s upload, quiz, and feedback screens';
  select id into k_cite from public.knots where project_id = recall and title = 'Design a source citation that opens the right PDF page';
  select id into k_eval from public.knots where project_id = recall and title = 'Evaluate generated questions on three course PDFs';
  select id into k_tests from public.knots where project_id = recall and title = 'Schedule four classmate tests';
  select id into k_story from public.knots where project_id = recall and title = 'Outline our critique story and divide presentation roles';
  select id into k_interviews from public.knots where project_id = recall and title = 'Interview six classmates about reviewing lectures';

  if num_nulls(
    whiskr, recall, keller, christine, trevor, kelly, jordan, sam,
    w_research, w_brand, w_app, w_marketing, r_interviews, r_concept, r_prototype, r_crit,
    d_red, d_austin, d_move, d_dot, d_purr, d_logo, d_blue, d_pounce, d_short, d_bluecard, d_redcard,
    d_lecture, d_five, d_flow, d_cite, d_failures, d_split, v_clash,
    k_review, k_posters, k_promo, k_dot, k_app_blue, k_logo, k_videos,
    k_connect, k_cite, k_eval, k_tests, k_story, k_interviews
  ) > 0 then
    raise exception 'Part 2 builds on part 1''s projects, people, threads, decisions and knots, and some are missing or renamed.';
  end if;

  -- Projects: their look, and four more with nothing in them yet ------------------

  update public.projects set icon = 'cat', color = 'apricot', created_by = christine where id = whiskr;
  update public.projects set icon = 'graduation', color = 'sky', created_by = keller where id = recall;

  insert into public.projects (workspace_id, name, icon, color, created_by, created_at)
  values (ws, 'Holiday campaign', 'gift', 'rose', christine, day0 - interval '2 days') returning id into holiday;
  insert into public.projects (workspace_id, name, icon, color, created_by, created_at)
  values (ws, 'Seed round', 'sprout', 'leaf', christine, day0 - interval '3 days') returning id into seedround;
  insert into public.projects (workspace_id, name, icon, color, created_by, created_at)
  values (ws, 'Cat owner panel', 'users', 'lavender', trevor, day0 - interval '4 days') returning id into panel;
  insert into public.projects (workspace_id, name, icon, color, created_by, created_at)
  values (ws, 'Android app', 'phone', 'leaf', kelly, day0 - interval '7 days') returning id into android;

  insert into public.project_members (project_id, profile_id, joined_at, last_seen_at) values
    (holiday, christine, day0 - interval '2 days', pg_temp.seed_at(v_today, -1, '09:20')),
    (holiday, keller, day0 - interval '2 days', null),
    (seedround, christine, day0 - interval '3 days', pg_temp.seed_at(v_today, -1, '09:30')),
    (panel, trevor, day0 - interval '4 days', pg_temp.seed_at(v_today, -2, '16:00')),
    (panel, kelly, day0 - interval '4 days', null),
    (android, kelly, day0 - interval '7 days', pg_temp.seed_at(v_today, -3, '11:00'));

  -- Threads: the order, colors, icons and intents the team picked --------------------

  update public.threads set position = 1, color = 'orange', icon = 'flask', created_by = trevor,
    intent = 'Find out what makes a cat look at a screen.' where id = w_research;
  update public.threads set position = 2, color = 'blue', icon = 'palette', created_by = trevor,
    intent = 'Give Whiskr a look that cats can see and owners like.' where id = w_brand;
  update public.threads set position = 3, color = 'yellow', icon = 'phone', created_by = kelly,
    intent = 'Make the swipe card something a cat will actually use.' where id = w_app;
  update public.threads set position = 4, color = 'green', icon = 'megaphone', created_by = keller,
    intent = 'Get cat owners to download Whiskr.' where id = w_marketing;
  update public.threads set color = 'orange', icon = 'messages', created_by = jordan,
    intent = 'Learn how students really review a lecture.' where id = r_interviews;
  update public.threads set color = 'blue', icon = 'bulb', created_by = keller,
    intent = 'Decide what Recall makes from one course PDF.' where id = r_concept;
  update public.threads set color = 'yellow', icon = 'wrench', created_by = keller,
    intent = 'Get one real upload-to-feedback loop working before the crit.' where id = r_prototype;
  update public.threads set color = 'green', icon = 'presentation', created_by = jordan,
    intent = 'Show what Recall does, where it fails, and what we changed.' where id = r_crit;

  -- Last visits, for While you were away, and everyone's settings ---------------------

  update public.project_members set last_seen_at = pg_temp.seed_at(v_today, -5, '18:00') where project_id = whiskr and profile_id = keller;
  update public.project_members set last_seen_at = pg_temp.seed_at(v_today, -1, '09:00') where project_id = whiskr and profile_id = christine;
  update public.project_members set last_seen_at = pg_temp.seed_at(v_today, 0, '08:00') where project_id = whiskr and profile_id = trevor;
  update public.project_members set last_seen_at = pg_temp.seed_at(v_today, 0, '09:00') where project_id = whiskr and profile_id = kelly;
  update public.project_members set last_seen_at = pg_temp.seed_at(v_today, -1, '20:00') where project_id = recall and profile_id = keller;
  update public.project_members set last_seen_at = pg_temp.seed_at(v_today, -1, '22:00') where project_id = recall and profile_id = jordan;
  update public.project_members set last_seen_at = pg_temp.seed_at(v_today, -2, '19:00') where project_id = recall and profile_id = sam;

  insert into public.member_settings (profile_id, duet_level) values
    (keller, 'answer'), (christine, 'answer'), (trevor, 'answer'), (kelly, 'answer'), (jordan, 'answer'), (sam, 'off')
  on conflict (profile_id) do nothing;

  -- Artifacts: links to the work where it lives ----------------------------------------

  insert into public.artifacts (project_id, thread_id, name, kind, source, location, url, summary, version, owner_id, added_by, created_at, updated_at)
  values (whiskr, w_brand, 'Brand guidelines', 'design', 'Figma', 'Whiskr / Brand', 'https://figma.com',
    'Blue brand color, swipe dot in the logo · 18 frames', 'v3', trevor, trevor,
    pg_temp.seed_at(v_today, -27, '11:00'), pg_temp.seed_at(v_today, -10, '11:00'))
  returning id into w1;

  insert into public.artifacts (project_id, thread_id, name, kind, source, location, body, summary, owner_id, added_by, created_at, updated_at)
  values (whiskr, w_research, 'Cat research', 'ai_output', 'Whyspace', 'Uploaded · research.md',
    E'What cats see and hear\n\nCats see blue and yellow best. Red looks like a dull gray to them, so red buttons and posters fade away.\n\nCats notice movement before color. A small moving dot catches their eye faster than a still picture.\n\nCats tune in to purring and soft, high sounds, and look toward where the sound came from.\n\nFound with Perplexity, from 3 sources on cat vision and hearing.',
    'Perplexity · what cats see and hear', trevor, trevor,
    pg_temp.seed_at(v_today, -11, '10:00'), pg_temp.seed_at(v_today, -10, '09:00'))
  returning id into w2;

  insert into public.artifacts (project_id, thread_id, name, kind, source, location, url, summary, owner_id, added_by, created_at, updated_at)
  values (whiskr, w_research, 'Cat test videos', 'video', 'Google Drive', 'Whiskr / Footage', 'https://drive.google.com',
    'Luna, Mochi and Biscuit · 3 clips', trevor, trevor,
    pg_temp.seed_at(v_today, -13, '13:00'), pg_temp.seed_at(v_today, -13, '13:00'))
  returning id into w3;

  insert into public.artifacts (project_id, thread_id, name, kind, source, location, url, summary, owner_id, added_by, created_at, updated_at)
  values (whiskr, w_app, 'App design', 'design', 'Figma', 'Whiskr / App', 'https://figma.com',
    'Swipe card with the moving dot · 24 frames', kelly, kelly,
    pg_temp.seed_at(v_today, -24, '10:00'), pg_temp.seed_at(v_today, -1, '15:00'))
  returning id into w4;

  insert into public.artifacts (project_id, thread_id, name, kind, source, location, url, summary, owner_id, added_by, created_at, updated_at)
  values (whiskr, w_app, 'Whiskr prototype', 'prototype', 'Link', 'whiskr-proto.vercel.app', 'https://vercel.com',
    'Swipe card with the moving dot', kelly, kelly,
    pg_temp.seed_at(v_today, -24, '10:30'), pg_temp.seed_at(v_today, 0, '10:40'))
  returning id into w5;

  insert into public.artifacts (project_id, thread_id, name, kind, source, location, url, summary, owner_id, added_by, created_at, updated_at)
  values (whiskr, w_marketing, 'Posters', 'design', 'Figma', 'Whiskr / Marketing', 'https://figma.com',
    '3 posters · still in red', keller, keller,
    pg_temp.seed_at(v_today, -20, '14:00'), pg_temp.seed_at(v_today, -14, '14:00'))
  returning id into w6;

  insert into public.artifacts (project_id, thread_id, name, kind, source, location, url, body, summary, owner_id, added_by, created_at, updated_at)
  values (whiskr, w_marketing, 'Promo video plan', 'doc', 'Google Drive', 'Whiskr / Marketing', 'https://docs.google.com',
    E'Promo video plan\n\n0–5 s: Luna''s real pounce from testing.\n5–10 s: The moving dot leads a swipe and purrs.\n10–15 s: The logo on a blue end card.',
    'From Claude · 15 seconds, 3 shots', keller, keller,
    pg_temp.seed_at(v_today, -2, '08:30'), pg_temp.seed_at(v_today, 0, '11:35'))
  returning id into w7;

  insert into public.artifacts (project_id, thread_id, name, kind, source, location, url, summary, owner_id, added_by, created_at, updated_at)
  values (whiskr, w_marketing, 'Promo video', 'video', 'Runway', 'Whiskr promo', 'https://runwayml.com',
    'Set up from the plan', keller, keller,
    pg_temp.seed_at(v_today, -1, '17:00'), pg_temp.seed_at(v_today, 0, '11:50'))
  returning id into w8;

  insert into public.artifacts (project_id, thread_id, name, kind, source, location, url, summary, owner_id, added_by, created_at, updated_at)
  values (recall, r_interviews, 'Recall · classmate interviews', 'doc', 'Google Drive', 'Recall / Interviews', 'https://drive.google.com',
    '6 interviews · lecture-review habits', jordan, jordan,
    pg_temp.seed_at(v_today, -27, '18:00'), pg_temp.seed_at(v_today, 0, '09:00'))
  returning id into a11;

  insert into public.artifacts (project_id, thread_id, name, kind, source, location, url, summary, owner_id, added_by, created_at, updated_at)
  values (recall, r_interviews, 'Recall · research themes', 'ai_output', 'Claude', 'Chat · research themes', 'https://claude.ai',
    'Claude synthesis · linked to interview quotes', jordan, jordan,
    pg_temp.seed_at(v_today, -26, '19:00'), pg_temp.seed_at(v_today, -1, '14:00'))
  returning id into a12;

  insert into public.artifacts (project_id, thread_id, name, kind, source, location, url, summary, owner_id, added_by, created_at, updated_at)
  values (recall, r_concept, 'Recall · concept exploration', 'design', 'Figma', 'Recall / Concept', 'https://figma.com',
    '3 directions · selected PDF-to-practice loop', keller, keller,
    pg_temp.seed_at(v_today, -21, '16:00'), pg_temp.seed_at(v_today, 0, '08:40'))
  returning id into a13;

  insert into public.artifacts (project_id, thread_id, name, kind, source, location, url, summary, owner_id, added_by, created_at, updated_at)
  values (recall, r_concept, 'AI Studio · project brief', 'doc', 'Notion', 'AI Studio', 'https://notion.so',
    'Two-person project · prototype first, then the final crit', jordan, jordan,
    pg_temp.seed_at(v_today, -28, '12:00'), pg_temp.seed_at(v_today, -1, '12:00'))
  returning id into a14;

  insert into public.artifacts (project_id, thread_id, name, kind, source, location, url, summary, owner_id, added_by, created_at, updated_at)
  values (recall, r_prototype, 'Recall · working prototype', 'prototype', 'Link', 'recall-proto.vercel.app', 'https://vercel.com',
    'PDF upload, 5 questions, feedback, source preview', keller, keller,
    pg_temp.seed_at(v_today, -12, '20:00'), pg_temp.seed_at(v_today, 0, '12:15'))
  returning id into a15;

  insert into public.artifacts (project_id, thread_id, name, kind, source, location, url, summary, owner_id, added_by, created_at, updated_at)
  values (recall, r_prototype, 'ai-studio/recall', 'repo', 'GitHub', 'ai-studio/recall', 'https://github.com',
    'feat/source-citations · PR #7 · evaluation in progress', jordan, jordan,
    pg_temp.seed_at(v_today, -12, '20:30'), pg_temp.seed_at(v_today, -1, '19:30'))
  returning id into a16;

  insert into public.artifacts (project_id, thread_id, name, kind, source, location, url, summary, owner_id, added_by, created_at, updated_at)
  values (recall, r_crit, 'Recall · critique outline', 'doc', 'Google Drive', 'Recall / Final crit', 'https://docs.google.com',
    'Problem, demo, evaluation failures, next iteration', jordan, jordan,
    pg_temp.seed_at(v_today, -4, '15:00'), pg_temp.seed_at(v_today, 0, '09:45'))
  returning id into a17;

  -- The AI chats decisions were logged from -------------------------------------------

  insert into public.tool_chats (profile_id, tool, title, started_at, last_logged_at, reviewed_at)
  select keller, 'Claude', 'Promo video opening', decided_at - interval '20 minutes', decided_at, decided_at + interval '10 minutes'
  from public.decisions where id = d_pounce
  returning id into tc_opening;

  insert into public.tool_chats (profile_id, tool, title, started_at, last_logged_at, reviewed_at)
  values (keller, 'Claude', 'Promo video plan',
    (select decided_at - interval '15 minutes' from public.decisions where id = d_short),
    (select decided_at from public.decisions where id = d_redcard), null)
  returning id into tc_plan;

  insert into public.tool_chats (profile_id, tool, title, started_at, last_logged_at, reviewed_at)
  values (keller, 'ChatGPT', 'Recall feedback screen',
    pg_temp.seed_at(v_today, -1, '20:30'), pg_temp.seed_at(v_today, -1, '20:55'), null)
  returning id into tc_feedback;

  insert into public.tool_chats (profile_id, tool, title, started_at, last_logged_at, reviewed_at)
  select trevor, 'Claude', 'Cat attention', decided_at - interval '30 minutes', decided_at, decided_at + interval '1 hour'
  from public.decisions where id = d_move
  returning id into tc_attention;

  insert into public.tool_chats (profile_id, tool, title, started_at, last_logged_at, reviewed_at)
  select trevor, 'Claude', 'What cats see', decided_at - interval '40 minutes', decided_at, decided_at + interval '20 minutes'
  from public.decisions where id = d_blue
  returning id into tc_see;

  insert into public.tool_chats (profile_id, tool, title, started_at, last_logged_at, reviewed_at)
  select kelly, 'Claude Code', 'Swipe card prototypes', decided_at - interval '2 hours', decided_at, decided_at + interval '15 minutes'
  from public.decisions where id = d_dot
  returning id into tc_swipe;

  insert into public.tool_chats (profile_id, tool, title, started_at, last_logged_at, reviewed_at)
  select jordan, 'Grok Build', 'Source citations', decided_at - interval '1 hour', decided_at, null
  from public.decisions where id = d_cite
  returning id into tc_cite;

  insert into public.tool_chats (profile_id, tool, title, started_at, last_logged_at, reviewed_at)
  select jordan, 'Claude', 'Interview themes', decided_at - interval '45 minutes', decided_at, decided_at + interval '30 minutes'
  from public.decisions where id = d_lecture
  returning id into tc_themes;

  insert into public.tool_chats (profile_id, tool, title, started_at, last_logged_at, reviewed_at)
  select keller, 'Claude', 'Recall concept', decided_at - interval '25 minutes', decided_at, decided_at + interval '5 minutes'
  from public.decisions where id = d_five
  returning id into tc_concept;

  -- Decisions: which tool logged them, and a decide-by date for the open question -----
  -- Keep when each was last changed.

  alter table public.decisions disable trigger decisions_touch;
  update public.decisions set logged_by_tool = 'Claude', tool_chat_id = tc_attention where id = d_move;
  update public.decisions set logged_by_tool = 'Claude Code', tool_chat_id = tc_swipe where id = d_dot;
  update public.decisions set logged_by_tool = 'Perplexity' where id = d_purr;
  update public.decisions set logged_by_tool = 'Figma' where id in (d_red, d_logo);
  update public.decisions set logged_by_tool = 'Claude', tool_chat_id = tc_see where id = d_blue;
  update public.decisions set logged_by_tool = 'Claude', tool_chat_id = tc_opening where id = d_pounce;
  update public.decisions set logged_by_tool = 'Claude', tool_chat_id = tc_plan where id in (d_short, d_bluecard, d_redcard);
  update public.decisions set logged_by_tool = 'Claude', tool_chat_id = tc_themes where id = d_lecture;
  update public.decisions set logged_by_tool = 'Claude', tool_chat_id = tc_concept where id = d_five;
  update public.decisions set logged_by_tool = 'Grok Build', tool_chat_id = tc_cite where id = d_cite;
  update public.decisions set decide_by = v_today + 4 where id = d_split;
  alter table public.decisions enable trigger decisions_touch;

  -- Three new decisions: one caught in a group chat, two from Keller's chat with ChatGPT.
  -- An AI tool can log a decision without its why.
  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at, created_at)
  values (whiskr, w_brand, 'Make the posters blue, like the brand', null, 'confirmed', keller,
    pg_temp.seed_at(v_today, 0, '09:52'), pg_temp.seed_at(v_today, 0, '09:52'))
  returning id into d_posters;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at, created_at, logged_by_tool, tool_chat_id)
  values (recall, r_prototype, 'Open the source page beside the question',
    'Students can check an answer without losing their place.', 'confirmed', keller,
    pg_temp.seed_at(v_today, -1, '20:40'), pg_temp.seed_at(v_today, -1, '20:40'), 'ChatGPT', tc_feedback)
  returning id into d_beside;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at, created_at, logged_by_tool, tool_chat_id)
  values (recall, r_prototype, 'Keep each explanation to three sentences', null, 'confirmed', keller,
    pg_temp.seed_at(v_today, -1, '20:55'), pg_temp.seed_at(v_today, -1, '20:55'), 'ChatGPT', tc_feedback)
  returning id into d_three;

  -- Where decisions came from: clips, feedback and the artifacts behind them -----------

  update public.decision_sources set kind = 'clip', artifact_id = w3 where decision_id = d_pounce and label = 'Luna pounces at 0:42';
  update public.decision_sources set kind = 'feedback' where decision_id = d_flow and label = 'Studio feedback';
  update public.decision_sources set artifact_id = w2 where decision_id in (d_purr, d_blue) and kind = 'research';
  update public.decision_sources set artifact_id = a11 where decision_id = d_lecture and kind = 'research';
  update public.decision_sources set artifact_id = a16 where decision_id = d_failures and kind = 'test';

  insert into public.decision_sources (decision_id, kind, label, tool, quote, artifact_id) values
    (d_move, 'clip', 'Luna pounces at 0:42', null, null, w3),
    (d_cite, 'test', 'First evaluation, 15 questions', null, null, a16),
    (d_beside, 'chat', 'Keller''s chat with ChatGPT', 'ChatGPT', 'Open the page next to the question so they don''t lose their place.', null),
    (d_three, 'chat', 'Keller''s chat with ChatGPT', 'ChatGPT', 'Keep each explanation to three sentences.', null);

  -- Options the team weighed ----------------------------------------------------------

  insert into public.decision_options (decision_id, title, why_not, position) values
    (d_dot, 'Wiggle the whole card', 'Hard for a paw to hit', 1),
    (d_dot, 'A feather toy', 'Covered the cat''s photo', 2),
    (d_logo, 'Keep the dot in the app only', 'Cats wouldn''t spot it on posters', 1),
    (d_blue, 'Keep red for small details', 'Cats still can''t see it', 1),
    (d_short, '30 seconds', 'Too long for cats', 1),
    (d_pounce, 'Start with the logo', 'Doesn''t show what the app does', 1),
    (d_five, 'Summaries of whole courses', 'Too big to build before the prototype is due', 1);

  -- Replies, what decisions build on, and who decided with whom ------------------------

  insert into public.decision_replies (decision_id, author_id, body, created_at, updated_at) values
    (d_blue, keller, 'Posters too? They''re mostly for owners.', pg_temp.seed_at(v_today, -10, '10:15'), pg_temp.seed_at(v_today, -10, '10:15')),
    (d_blue, trevor, 'Yes, cats see them too.', pg_temp.seed_at(v_today, -10, '10:40'), pg_temp.seed_at(v_today, -10, '10:40'));

  insert into public.decision_links (project_id, decision_id, follows_id) values
    (whiskr, d_dot, d_move),
    (whiskr, d_purr, d_dot),
    (whiskr, d_logo, d_purr),
    (whiskr, d_pounce, d_logo),
    (whiskr, d_pounce, d_blue),
    (whiskr, d_bluecard, d_blue),
    (recall, d_five, d_lecture),
    (recall, d_cite, d_five),
    (recall, d_flow, d_five),
    (recall, d_failures, d_flow);

  insert into public.decision_deciders (decision_id, project_id, profile_id) values
    (d_five, recall, jordan),
    (d_flow, recall, jordan);

  -- Knots: their thread, priority, the tool and prompt to start them, and more people
  -- Keep when each was last changed.

  alter table public.knots disable trigger knots_tied_at;
  update public.knots set thread_id = w_marketing, priority = 'medium', tool = 'Claude',
    description = 'Check both match this week''s decisions.',
    prompt = E'Use the Whyspace MCP to read Whiskr''s Marketing thread.\n\nThen check the posters and the promo video against its decisions. List anything that doesn''t match, with the fix.'
  where id = k_review;
  update public.knots set thread_id = w_marketing, priority = 'high', tool = 'Figma', is_update = true,
    description = 'Cats can''t see red. Add the swipe dot too.',
    prompt = 'Change the 3 posters from red to the blue in brand guidelines v3, and add the dot from the logo. Cats can''t see red.'
  where id = k_posters;
  update public.knots set thread_id = w_marketing, priority = 'high', tool = 'Claude',
    description = 'Start with a real cat clip. Use blue, not red.',
    prompt = E'Use the Whyspace MCP to read Whiskr''s Marketing thread and the promo video plan.\n\nThen plan the 15-second promo video:\n1. A one-line idea.\n2. A shot list: seconds, shot, text on screen.\n3. Start with Luna''s real clip, use blue, end on the dot.\n\nAsk me before changing anything already decided.'
  where id = k_promo;
  update public.knots set thread_id = w_app, priority = 'high', tool = 'Claude Code',
    description = 'The dot moves toward the swipe and purrs.',
    prompt = E'Use the Whyspace MCP to read Whiskr''s App thread.\n\nThen add the dot to the swipe card: it moves toward the swipe direction and purrs. Use the blue color tokens.'
  where id = k_dot;
  update public.knots set thread_id = w_app, priority = 'medium', tool = 'Claude Code', is_update = true,
    description = 'The buttons are still red.',
    prompt = E'Use the Whyspace MCP to read the decision "Change the brand color from red to blue" in Whiskr''s Brand thread.\n\nThen replace red in the app with the blue tokens from brand guidelines v3. Cats can''t see red.'
  where id = k_app_blue;
  update public.knots set thread_id = w_brand, priority = 'medium', tool = 'Claude',
    description = 'One guidelines page: sizes, motion, do and don''t.',
    prompt = E'Use the Whyspace MCP to read Whiskr''s Brand thread.\n\nThen draft a brand guidelines page for the dot in the logo: sizes, motion, and do and don''t examples.'
  where id = k_logo;
  update public.knots set thread_id = w_research, priority = 'medium', tool = 'Claude',
    description = 'Note what each cat reacted to.',
    prompt = E'Use the Whyspace MCP to read Whiskr''s Research thread.\n\nThen summarize the cat test videos: what each cat reacted to, with timestamps.'
  where id = k_videos;
  update public.knots set thread_id = r_prototype, priority = 'high', tool = 'Claude Code',
    description = 'Use Jordan’s endpoint. Design loading, failure and retry states.',
    prompt = E'Use the Whyspace MCP to read Recall''s Prototype thread and the decision "Build one working upload-to-feedback flow".\n\nThen connect the upload, quiz and feedback screens to Jordan''s endpoint, with loading, failure and retry states.'
  where id = k_connect;
  update public.knots set thread_id = r_prototype, priority = 'high', tool = 'Claude',
    description = 'Verify an answer without losing the question.',
    prompt = E'Use the Whyspace MCP to read Recall''s Concept thread and the decision "Attach a source page to every answer explanation".\n\nThen propose 3 ways a citation opens the right PDF page without leaving the question. Pick one and say why.'
  where id = k_cite;
  update public.knots set thread_id = r_prototype, priority = 'high', tool = 'Claude', state = 'in_progress',
    description = 'Score 15 questions for support, correctness and clarity.',
    prompt = E'Use the Whyspace MCP to read Recall''s Prototype thread and the decision "Generate five practice questions from one course PDF".\n\nThen score 15 generated questions from three course PDFs for support, correctness and clarity, in one table.'
  where id = k_eval;
  update public.knots set thread_id = r_interviews, priority = 'medium', tool = 'Claude',
    description = 'Each brings one course PDF.',
    prompt = E'Use the Whyspace MCP to read Recall''s Interviews thread and the classmate interviews.\n\nThen write a short message inviting four classmates to test the prototype, each bringing one course PDF, with three time slots.'
  where id = k_tests;
  update public.knots set thread_id = r_crit, priority = 'medium', tool = 'Claude',
    prompt = E'Use the Whyspace MCP to read Recall''s Final crit thread: "Show model failures alongside the successful demo" and the critique outline.\n\nThen outline our critique story in 5 beats and split the roles: Jordan on evaluation, Keller on interaction changes.'
  where id = k_story;
  update public.knots set thread_id = r_interviews, priority = 'high', tool = 'Claude',
    prompt = E'Use the Whyspace MCP to read Recall''s Interviews thread.\n\nThen write a 6-question interview guide about how classmates review lectures before an exam.'
  where id = k_interviews;
  alter table public.knots enable trigger knots_tied_at;

  insert into public.knot_assignees (knot_id, project_id, profile_id, added_at) values
    (k_review, whiskr, keller, day0 - interval '4 days'),
    (k_promo, whiskr, christine, day0 - interval '2 days'),
    (k_story, recall, keller, day0 - interval '1 day');

  insert into public.knot_comments (knot_id, author_id, body, created_at, updated_at) values
    (k_story, jordan, 'Can you cover the interaction changes? I’ll take evaluation.',
      pg_temp.seed_at(v_today, -1, '21:50'), pg_temp.seed_at(v_today, -1, '21:50'));

  -- The artifacts each decision reaches. With a knot, the artifact needs an update
  -- until that knot is tied.

  insert into public.decision_artifacts (project_id, decision_id, artifact_id, knot_id) values
    (whiskr, d_move, w5, null),
    (whiskr, d_move, w4, null),
    (whiskr, d_dot, w4, null),
    (whiskr, d_dot, w5, k_dot),
    (whiskr, d_purr, w5, k_dot),
    (whiskr, d_red, w1, null),
    (whiskr, d_red, w6, null),
    (whiskr, d_logo, w1, k_logo),
    (whiskr, d_logo, w6, k_posters),
    (whiskr, d_logo, w8, null),
    (whiskr, d_blue, w1, null),
    (whiskr, d_blue, w4, k_app_blue),
    (whiskr, d_blue, w5, k_app_blue),
    (whiskr, d_blue, w6, k_posters),
    (whiskr, d_posters, w6, k_posters),
    (whiskr, d_short, w7, null),
    (whiskr, d_short, w8, k_promo),
    (whiskr, d_bluecard, w7, null),
    (whiskr, d_bluecard, w8, k_promo),
    (whiskr, d_redcard, w7, null),
    (whiskr, d_pounce, w7, null),
    (whiskr, d_pounce, w8, k_promo),
    (recall, d_lecture, a12, null),
    (recall, d_five, a13, null),
    (recall, d_five, a15, null),
    (recall, d_cite, a15, k_cite),
    (recall, d_cite, a16, null),
    (recall, d_flow, a15, k_connect),
    (recall, d_flow, a16, null),
    (recall, d_failures, a17, k_story),
    (recall, d_split, a17, null),
    (recall, d_beside, a15, null),
    (recall, d_three, a15, null);

  -- Meetings and milestones ---------------------------------------------------------------

  insert into public.meetings (project_id, title, agenda, starts_at, ends_at, host_id, created_by, created_at)
  values (whiskr, 'First cat test', 'Try the swipe card with three cats in their own homes.',
    pg_temp.seed_on(v_today, -13, '11:00'), pg_temp.seed_on(v_today, -13, '11:40'), kelly, kelly, pg_temp.seed_at(v_today, -16, '15:00'))
  returning id into m_first_test;
  perform pg_temp.seed_attend(m_first_test, array[kelly, trevor]);

  insert into public.meetings (project_id, title, agenda, starts_at, ends_at, host_id, created_by, created_at)
  values (whiskr, 'Cat video review', 'Go through the test videos and note what each cat reacted to.',
    pg_temp.seed_on(v_today, -12, '14:00'), pg_temp.seed_on(v_today, -12, '14:16'), trevor, trevor, pg_temp.seed_at(v_today, -13, '16:00'))
  returning id into m_video_review;
  perform pg_temp.seed_attend(m_video_review, array[trevor, kelly]);

  insert into public.meetings (project_id, title, agenda, starts_at, ends_at, host_id, created_by, created_at)
  values (whiskr, 'Poster and video review', 'Check the posters and the promo video against this week''s decisions before launch.',
    pg_temp.seed_on(v_today, 3, '10:00'), pg_temp.seed_on(v_today, 3, '11:00'), keller, keller, pg_temp.seed_at(v_today, -4, '12:00'))
  returning id into m_poster_review;
  perform pg_temp.seed_attend(m_poster_review, array[keller, christine, trevor, kelly]);

  insert into public.meetings (project_id, title, starts_at, ends_at, host_id, created_by, created_at)
  values (whiskr, 'Print proof call',
    pg_temp.seed_on(v_today, 3, '10:30'), pg_temp.seed_on(v_today, 3, '11:00'), keller, keller, pg_temp.seed_at(v_today, -2, '16:00'))
  returning id into m_print_proof;
  perform pg_temp.seed_attend(m_print_proof, array[keller]);

  insert into public.meetings (project_id, title, agenda, starts_at, ends_at, host_id, created_by, created_at)
  values (whiskr, 'Vet call about the purr', 'Ask the vet how loud the purr can be.',
    pg_temp.seed_on(v_today, 3, '16:00'), pg_temp.seed_on(v_today, 3, '16:30'), trevor, trevor, pg_temp.seed_at(v_today, 0, '10:30'))
  returning id into m_vet;
  perform pg_temp.seed_attend(m_vet, array[trevor]);
  perform pg_temp.seed_attend(m_vet, array[keller], 'invited');

  insert into public.meetings (project_id, title, starts_at, ends_at, host_id, created_by, created_at)
  values (whiskr, 'App store screenshots',
    pg_temp.seed_on(v_today, 2, '14:00'), pg_temp.seed_on(v_today, 2, '15:00'), kelly, kelly, pg_temp.seed_at(v_today, -1, '11:00'))
  returning id into m_screens;
  perform pg_temp.seed_attend(m_screens, array[kelly, keller]);

  -- The weekly sync, every Monday since the kickoff and the next two.
  v_monday := v_today - (extract(isodow from v_today)::integer - 1) - 21;
  for i in 0..5 loop
    insert into public.meetings (project_id, title, starts_at, ends_at, repeats, host_id, created_by, created_at)
    values (whiskr, 'Weekly sync', pg_temp.seed_on(v_monday, 7 * i, '09:30'), pg_temp.seed_on(v_monday, 7 * i, '10:00'),
      'Every Monday', christine, christine, day0 - interval '29 days')
    returning id into v_sync;
    perform pg_temp.seed_attend(v_sync, array[christine, keller, trevor, kelly]);
  end loop;

  insert into public.meetings (project_id, title, agenda, starts_at, ends_at, host_id, created_by, created_at)
  values (recall, 'Recall prototype check-in', 'Walk through the upload, quiz and feedback screens with real PDFs.',
    pg_temp.seed_on(v_today, 1, '18:00'), pg_temp.seed_on(v_today, 1, '19:00'), keller, keller, pg_temp.seed_at(v_today, -3, '20:00'))
  returning id into m_checkin;
  perform pg_temp.seed_attend(m_checkin, array[keller, jordan, sam]);

  insert into public.meetings (project_id, title, starts_at, ends_at, host_id, created_by, created_at)
  values (recall, 'Scope our working AI prototype',
    pg_temp.seed_on(v_today, -13, '15:00'), pg_temp.seed_on(v_today, -13, '15:45'), jordan, jordan, pg_temp.seed_at(v_today, -14, '10:00'))
  returning id into m_scope;
  perform pg_temp.seed_attend(m_scope, array[jordan, keller]);

  insert into public.meetings (project_id, title, starts_at, ends_at, host_id, created_by, created_at)
  values (recall, 'Interview synthesis',
    pg_temp.seed_on(v_today, -24, '16:00'), pg_temp.seed_on(v_today, -24, '17:00'), jordan, jordan, pg_temp.seed_at(v_today, -26, '10:00'))
  returning id into m_synthesis;
  perform pg_temp.seed_attend(m_synthesis, array[jordan, keller]);

  insert into public.meetings (project_id, title, starts_at, ends_at, host_id, created_by, created_at)
  values (recall, 'Studio desk crit',
    pg_temp.seed_on(v_today, -6, '10:00'), pg_temp.seed_on(v_today, -6, '11:00'), jordan, jordan, pg_temp.seed_at(v_today, -9, '10:00'))
  returning id into m_desk_crit;
  perform pg_temp.seed_attend(m_desk_crit, array[jordan, keller]);

  insert into public.meetings (project_id, title, agenda, starts_at, ends_at, host_id, created_by, created_at)
  values (recall, 'Concept review', 'Pick what Recall makes from one course PDF.',
    pg_temp.seed_on(v_today, -19, '12:00'), pg_temp.seed_on(v_today, -19, '13:00'), keller, keller, pg_temp.seed_at(v_today, -22, '10:00'))
  returning id into m_concept_review;
  perform pg_temp.seed_attend(m_concept_review, array[keller, jordan, sam]);

  insert into public.meetings (project_id, title, agenda, starts_at, ends_at, host_id, created_by, created_at)
  values (recall, 'Final crit', 'Show the demo, the failures and what we changed.',
    pg_temp.seed_on(v_today, 26, '13:00'), pg_temp.seed_on(v_today, 26, '15:00'), jordan, jordan, pg_temp.seed_at(v_today, -20, '10:00'))
  returning id into m_final_crit;
  perform pg_temp.seed_attend(m_final_crit, array[jordan, keller, sam]);

  insert into public.milestones (project_id, name, due_on, done_at, created_by, created_at) values
    (whiskr, 'Kickoff', v_today - 29, pg_temp.seed_at(v_today, -29, '17:00'), christine, day0 - interval '29 days'),
    (whiskr, 'First cat test', v_today - 13, pg_temp.seed_at(v_today, -13, '17:00'), christine, day0 - interval '29 days'),
    (whiskr, 'Cat-testable prototype', v_today + 3, null, christine, day0 - interval '29 days'),
    (whiskr, 'Launch campaign', v_today + 20, null, christine, day0 - interval '29 days'),
    (recall, 'Kickoff', v_today - 28, pg_temp.seed_at(v_today, -28, '17:00'), jordan, day0 - interval '28 days'),
    (recall, 'Concept review', v_today - 19, pg_temp.seed_at(v_today, -19, '17:00'), jordan, day0 - interval '28 days'),
    (recall, 'Prototype due', v_today + 5, null, jordan, day0 - interval '28 days'),
    (recall, 'Usability test', v_today + 12, null, jordan, day0 - interval '28 days'),
    (recall, 'Final crit', v_today + 26, null, jordan, day0 - interval '28 days');

  -- What each knot came from: decisions, meetings and artifacts --------------------------

  insert into public.knot_links (knot_id, project_id, decision_id, meeting_id, artifact_id) values
    (k_review, whiskr, d_blue, null, null),
    (k_review, whiskr, d_short, null, null),
    (k_review, whiskr, null, m_poster_review, null),
    (k_review, whiskr, null, null, w6),
    (k_review, whiskr, null, null, w8),
    (k_posters, whiskr, d_logo, null, null),
    (k_posters, whiskr, null, null, w1),
    (k_posters, whiskr, null, null, w6),
    (k_promo, whiskr, d_pounce, null, null),
    (k_promo, whiskr, d_blue, null, null),
    (k_promo, whiskr, null, m_poster_review, null),
    (k_promo, whiskr, null, null, w7),
    (k_promo, whiskr, null, null, w1),
    (k_dot, whiskr, d_purr, null, null),
    (k_dot, whiskr, null, m_video_review, null),
    (k_dot, whiskr, null, m_first_test, null),
    (k_dot, whiskr, null, null, w5),
    (k_dot, whiskr, null, null, w4),
    (k_app_blue, whiskr, null, null, w1),
    (k_app_blue, whiskr, null, null, w5),
    (k_logo, whiskr, d_dot, null, null),
    (k_logo, whiskr, null, null, w1),
    (k_videos, whiskr, null, m_video_review, null),
    (k_videos, whiskr, null, null, w3),
    (k_videos, whiskr, null, null, w2),
    (k_connect, recall, null, m_checkin, null),
    (k_connect, recall, null, null, a15),
    (k_connect, recall, null, null, a16),
    (k_cite, recall, null, null, a15),
    (k_cite, recall, null, null, a13),
    (k_eval, recall, null, null, a15),
    (k_tests, recall, null, null, a11),
    (k_story, recall, d_failures, null, null),
    (k_story, recall, null, m_scope, null),
    (k_story, recall, null, null, a17),
    (k_interviews, recall, null, null, a11),
    (k_interviews, recall, null, null, a12);

  -- What each Duet did ---------------------------------------------------------------------

  insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary, question, decision_id, sure, happened_at)
  values (whiskr, keller, kelly, 'answered', 'the promo video opens on Luna''s clip', 'What does the promo video open on?',
    d_pounce, 'sure', pg_temp.seed_at(v_today, 0, '09:40'))
  returning id into du1;

  insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary, decision_id, sure, happened_at)
  values (whiskr, keller, keller, 'precedent', 'blue for the promo title card, from Trevor''s brand decision',
    d_bluecard, 'fairly', pg_temp.seed_at(v_today, 0, '10:12'))
  returning id into du2;

  insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary, question, decision_id, sure, happened_at)
  values (whiskr, keller, trevor, 'answered', 'the promo video is 15 seconds', 'How long will the promo video be?',
    d_short, 'sure', pg_temp.seed_at(v_today, 0, '11:05'))
  returning id into du3;

  insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary, question, thread_id, happened_at)
  values (whiskr, keller, christine, 'asked', 'whether the posters go up before the video', 'Do the posters go up before the video?',
    w_marketing, pg_temp.seed_at(v_today, 0, '12:40'))
  returning id into du10;

  insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary, question, decision_id, sure, happened_at)
  values (recall, keller, jordan, 'answered', 'the demo shows model failures next to the successes', 'Does the demo show the failures too?',
    d_failures, 'sure', pg_temp.seed_at(v_today, -1, '16:20'))
  returning id into du4;

  insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary, question, decision_id, sure, happened_at)
  values (whiskr, trevor, keller, 'answered', 'the brand is blue because cats can''t see red', 'Why is the brand blue now?',
    d_blue, 'sure', pg_temp.seed_at(v_today, 0, '09:05'))
  returning id into du5;

  insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary, question, thread_id, happened_at)
  values (whiskr, trevor, kelly, 'asked', 'whether the posters keep the swipe dot', 'Do the posters keep the swipe dot?',
    w_brand, pg_temp.seed_at(v_today, -1, '14:30'))
  returning id into du6;

  insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary, question, decision_id, sure, happened_at)
  values (whiskr, kelly, trevor, 'answered', 'the dot purrs when it moves', 'Does the dot make a sound?',
    d_purr, 'sure', pg_temp.seed_at(v_today, 0, '10:50'))
  returning id into du7;

  insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary, question, thread_id, happened_at)
  values (whiskr, christine, keller, 'asked', 'whether the launch date moves', 'Does the launch date move?',
    w_marketing, pg_temp.seed_at(v_today, 0, '08:30'))
  returning id into du8;

  insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary, question, decision_id, sure, happened_at)
  values (recall, jordan, keller, 'answered', 'the product is for students reviewing one lecture at a time', 'Who is Recall for?',
    d_lecture, 'sure', pg_temp.seed_at(v_today, -1, '15:10'))
  returning id into du9;

  insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary, question, decision_id, sure, happened_at)
  values (whiskr, trevor, kelly, 'answered', 'the app uses the brand blue, because cats can''t see red', 'Which blue should the app use?',
    d_blue, 'sure', pg_temp.seed_at(v_today, 0, '09:30'))
  returning id into du11;

  insert into public.duet_actions (project_id, owner_id, teammate_id, kind, summary, question, decision_id, sure, happened_at)
  values (whiskr, keller, kelly, 'answered', 'the app should open on a cat clip too, like the promo video',
    'Should the app open on a cat clip, like the promo video?', d_pounce, 'unsure', pg_temp.seed_at(v_today, 0, '11:30'))
  returning id into du20;

  -- Chats: two groups linked to their threads, and DMs ------------------------------------

  insert into public.chats (kind, name, created_by, created_at)
  values ('group', 'Brand team', kelly, pg_temp.seed_at(v_today, -9, '11:00')) returning id into c_brand;
  insert into public.chat_threads (chat_id, thread_id, linked_at) values (c_brand, w_brand, pg_temp.seed_at(v_today, -9, '11:00'));
  insert into public.chat_members (chat_id, profile_id, joined_at, last_read_at) values
    (c_brand, kelly, pg_temp.seed_at(v_today, -9, '11:00'), pg_temp.seed_at(v_today, 0, '09:52')),
    (c_brand, trevor, pg_temp.seed_at(v_today, -9, '11:00'), pg_temp.seed_at(v_today, 0, '09:52')),
    (c_brand, keller, pg_temp.seed_at(v_today, -9, '11:00'), pg_temp.seed_at(v_today, 0, '09:52'));

  b1 := pg_temp.seed_message(c_brand, kelly, '@Trevor do the posters keep the swipe dot?', pg_temp.seed_at(v_today, -1, '14:30'), p_ask => du6);
  perform pg_temp.seed_message(c_brand, trevor, 'No decision of Trevor’s covers this yet, so I passed it to Trevor.',
    pg_temp.seed_at(v_today, -1, '14:30:20'), p_by_duet => true, p_reply_to => b1);
  b3 := pg_temp.seed_message(c_brand, kelly, '@Trevor which blue should the app use?', pg_temp.seed_at(v_today, 0, '09:30'));
  perform pg_temp.seed_message(c_brand, trevor, 'The brand blue. Research found that cats can’t see red, so I changed the brand from red to blue.',
    pg_temp.seed_at(v_today, 0, '09:30:20'), p_by_duet => true, p_reply_to => b3, p_from => d_blue, p_sure => 'sure', p_cards => array[d_blue]);
  b5 := pg_temp.seed_message(c_brand, keller, 'Then the posters go blue too.', pg_temp.seed_at(v_today, 0, '09:52'), p_caught => d_posters);

  insert into public.decision_sources (decision_id, kind, label, quote, chat_message_id)
  values (d_posters, 'chat', 'Brand team', 'Then the posters go blue too.', b5);

  insert into public.chats (kind, name, created_by, created_at)
  values ('group', 'Marketing team', christine, pg_temp.seed_at(v_today, -8, '09:00')) returning id into c_marketing;
  insert into public.chat_threads (chat_id, thread_id, linked_at) values (c_marketing, w_marketing, pg_temp.seed_at(v_today, -8, '09:00'));
  insert into public.chat_members (chat_id, profile_id, joined_at, last_read_at) values
    (c_marketing, christine, pg_temp.seed_at(v_today, -8, '09:00'), pg_temp.seed_at(v_today, 0, '10:20')),
    (c_marketing, keller, pg_temp.seed_at(v_today, -8, '09:00'), pg_temp.seed_at(v_today, -1, '16:52')),
    (c_marketing, kelly, pg_temp.seed_at(v_today, -8, '09:00'), pg_temp.seed_at(v_today, 0, '10:20'));

  m1 := pg_temp.seed_message(c_marketing, christine, 'Can we see a first cut of the promo video by Friday?', pg_temp.seed_at(v_today, -1, '16:40'));
  perform pg_temp.seed_message(c_marketing, keller, 'Yes. It’ll be 15 seconds.', pg_temp.seed_at(v_today, -1, '16:52'), p_quote => m1, p_caught => d_short);
  perform pg_temp.seed_message(c_marketing, kelly, 'I can record the app screens for it.', pg_temp.seed_at(v_today, 0, '10:20'));

  -- Keller and Kelly: two answers from Keller's Duet, one it wasn't sure of.
  insert into public.chats (kind, created_by, created_at) values ('dm', kelly, pg_temp.seed_at(v_today, -20, '10:00')) returning id into c_kelly;
  insert into public.chat_members (chat_id, profile_id, joined_at, last_read_at) values
    (c_kelly, keller, pg_temp.seed_at(v_today, -20, '10:00'), pg_temp.seed_at(v_today, 0, '11:30:20')),
    (c_kelly, kelly, pg_temp.seed_at(v_today, -20, '10:00'), pg_temp.seed_at(v_today, 0, '11:30:20'));
  q := pg_temp.seed_message(c_kelly, kelly, 'What does the promo video open on?', pg_temp.seed_at(v_today, 0, '09:40'));
  perform pg_temp.seed_message(c_kelly, keller, 'The promo video opens on Luna''s clip.', pg_temp.seed_at(v_today, 0, '09:40:20'),
    p_by_duet => true, p_reply_to => q, p_from => d_pounce, p_sure => 'sure', p_cards => array[d_pounce]);
  q := pg_temp.seed_message(c_kelly, kelly, 'Should the app open on a cat clip, like the promo video?', pg_temp.seed_at(v_today, 0, '11:30'));
  perform pg_temp.seed_message(c_kelly, keller, 'The app should open on a cat clip too, like the promo video.', pg_temp.seed_at(v_today, 0, '11:30:20'),
    p_by_duet => true, p_reply_to => q, p_from => d_pounce, p_sure => 'unsure', p_cards => array[d_pounce]);

  -- Keller and Trevor: two answers, and the clash.
  insert into public.chats (kind, created_by, created_at) values ('dm', trevor, pg_temp.seed_at(v_today, -20, '11:00')) returning id into c_trevor;
  insert into public.chat_members (chat_id, profile_id, joined_at, last_read_at) values
    (c_trevor, keller, pg_temp.seed_at(v_today, -20, '11:00'), pg_temp.seed_at(v_today, 0, '09:05:20')),
    (c_trevor, trevor, pg_temp.seed_at(v_today, -20, '11:00'), pg_temp.seed_at(v_today, 0, '11:05:20'));
  q := pg_temp.seed_message(c_trevor, keller, 'Why is the brand blue now?', pg_temp.seed_at(v_today, 0, '09:05'));
  perform pg_temp.seed_message(c_trevor, trevor, 'The brand is blue because cats can''t see red.', pg_temp.seed_at(v_today, 0, '09:05:20'),
    p_by_duet => true, p_reply_to => q, p_from => d_blue, p_sure => 'sure', p_cards => array[d_blue]);
  q := pg_temp.seed_message(c_trevor, trevor, 'How long will the promo video be?', pg_temp.seed_at(v_today, 0, '11:05'));
  perform pg_temp.seed_message(c_trevor, keller, 'The promo video is 15 seconds, because cats lose interest fast.', pg_temp.seed_at(v_today, 0, '11:05:20'),
    p_by_duet => true, p_reply_to => q, p_from => d_short, p_sure => 'sure', p_cards => array[d_short]);
  perform pg_temp.seed_message(c_trevor, keller, 'Keller’s decision clashes with Trevor’s, so I brought you both in.',
    least(v_clash_at + interval '1 minute', now() - interval '1 minute'),
    p_by_duet => true, p_clash => v_clash, p_cards => array[d_redcard, d_blue]);

  -- Keller and Christine: a question each, both waiting for their person.
  insert into public.chats (kind, created_by, created_at) values ('dm', christine, pg_temp.seed_at(v_today, -25, '09:00')) returning id into c_christine;
  insert into public.chat_members (chat_id, profile_id, joined_at, last_read_at) values
    (c_christine, keller, pg_temp.seed_at(v_today, -25, '09:00'), pg_temp.seed_at(v_today, 0, '08:30:20')),
    (c_christine, christine, pg_temp.seed_at(v_today, -25, '09:00'), pg_temp.seed_at(v_today, 0, '12:40:20'));
  q := pg_temp.seed_message(c_christine, keller, 'Does the launch date move?', pg_temp.seed_at(v_today, 0, '08:30'), p_ask => du8);
  perform pg_temp.seed_message(c_christine, christine, 'No decision of Christine’s covers this yet, so I passed it to Christine.', pg_temp.seed_at(v_today, 0, '08:30:20'),
    p_by_duet => true, p_reply_to => q);
  q := pg_temp.seed_message(c_christine, christine, 'Do the posters go up before the video?', pg_temp.seed_at(v_today, 0, '12:40'), p_ask => du10);
  perform pg_temp.seed_message(c_christine, keller, 'No decision of Keller’s covers this yet, so I passed it to Keller.', pg_temp.seed_at(v_today, 0, '12:40:20'),
    p_by_duet => true, p_reply_to => q);

  -- Keller and Jordan: each Duet answered the other.
  insert into public.chats (kind, created_by, created_at) values ('dm', jordan, pg_temp.seed_at(v_today, -27, '20:00')) returning id into c_jordan;
  insert into public.chat_members (chat_id, profile_id, joined_at, last_read_at) values
    (c_jordan, keller, pg_temp.seed_at(v_today, -27, '20:00'), pg_temp.seed_at(v_today, -1, '16:20:20')),
    (c_jordan, jordan, pg_temp.seed_at(v_today, -27, '20:00'), pg_temp.seed_at(v_today, -1, '16:20:20'));
  q := pg_temp.seed_message(c_jordan, keller, 'Who is Recall for?', pg_temp.seed_at(v_today, -1, '15:10'));
  perform pg_temp.seed_message(c_jordan, jordan, 'The product is for students reviewing one lecture at a time.', pg_temp.seed_at(v_today, -1, '15:10:20'),
    p_by_duet => true, p_reply_to => q, p_from => d_lecture, p_sure => 'sure', p_cards => array[d_lecture]);
  q := pg_temp.seed_message(c_jordan, jordan, 'Does the demo show the failures too?', pg_temp.seed_at(v_today, -1, '16:20'));
  perform pg_temp.seed_message(c_jordan, keller, 'The demo shows model failures next to the successes.', pg_temp.seed_at(v_today, -1, '16:20:20'),
    p_by_duet => true, p_reply_to => q, p_from => d_failures, p_sure => 'sure', p_cards => array[d_failures]);

  -- Kelly and Trevor.
  insert into public.chats (kind, created_by, created_at) values ('dm', trevor, pg_temp.seed_at(v_today, -15, '13:00')) returning id into c_kelly_trevor;
  insert into public.chat_members (chat_id, profile_id, joined_at, last_read_at) values
    (c_kelly_trevor, kelly, pg_temp.seed_at(v_today, -15, '13:00'), pg_temp.seed_at(v_today, 0, '10:50:20')),
    (c_kelly_trevor, trevor, pg_temp.seed_at(v_today, -15, '13:00'), pg_temp.seed_at(v_today, 0, '10:50:20'));
  q := pg_temp.seed_message(c_kelly_trevor, trevor, 'Does the dot make a sound?', pg_temp.seed_at(v_today, 0, '10:50'));
  perform pg_temp.seed_message(c_kelly_trevor, kelly, 'The dot purrs when it moves.', pg_temp.seed_at(v_today, 0, '10:50:20'),
    p_by_duet => true, p_reply_to => q, p_from => d_purr, p_sure => 'sure', p_cards => array[d_purr]);

  -- Keller's chats with his Duet, latest first ------------------------------------------

  v_at := pg_temp.seed_at(v_today, 0, '13:10');
  insert into public.duet_chats (profile_id, created_at, updated_at) values (keller, v_at, v_at + interval '200 seconds') returning id into v_chat;
  perform pg_temp.seed_duet_turn(v_chat, 'Draft this week’s marketing update',
    'The promo video is 15 seconds. It starts with a real cat clip and opens on a blue title card, in the brand color.',
    v_at, array[d_pounce, d_bluecard, d_short]);
  perform pg_temp.seed_duet_turn(v_chat, 'Make it shorter for Slack',
    'Promo video update: 15 seconds, opening on a real cat clip and a blue title card.',
    v_at + interval '3 minutes');

  v_at := pg_temp.seed_at(v_today, 0, '12:20');
  insert into public.duet_chats (profile_id, created_at, updated_at) values (keller, v_at, v_at + interval '200 seconds') returning id into v_chat;
  perform pg_temp.seed_duet_turn(v_chat, 'Do the posters need to change?',
    'Yes. Trevor changed the brand color from red to blue and said cats see the posters too. You decided this morning to make the posters blue.',
    v_at, array[d_blue, d_posters]);
  perform pg_temp.seed_duet_turn(v_chat, 'And the end card?',
    'Your end card is still red, like the old logo, so it clashes with Trevor’s decision. You can talk it over with Trevor from Today.',
    v_at + interval '3 minutes', array[d_redcard, d_blue]);

  v_at := pg_temp.seed_at(v_today, 0, '11:15');
  insert into public.duet_chats (profile_id, created_at, updated_at) values (keller, v_at, v_at + interval '20 seconds') returning id into v_chat;
  perform pg_temp.seed_duet_turn(v_chat, 'How long should the promo video be?',
    'You decided on 15 seconds, because cats lose interest fast. I told Trevor when he asked.',
    v_at, array[d_short]);

  v_at := pg_temp.seed_at(v_today, 0, '08:45');
  insert into public.duet_chats (profile_id, created_at, updated_at) values (keller, v_at, v_at + interval '20 seconds') returning id into v_chat;
  perform pg_temp.seed_duet_turn(v_chat, 'What should the promo video open with?',
    'You decided to start it with a real cat clip. Seeing a real cat chase the screen explains the app in a second.',
    v_at, array[d_pounce]);

  v_at := pg_temp.seed_at(v_today, -1, '21:10');
  insert into public.duet_chats (profile_id, created_at, updated_at) values (keller, v_at, v_at + interval '200 seconds') returning id into v_chat;
  perform pg_temp.seed_duet_turn(v_chat, 'Catch me up on Recall',
    'We switched to a real AI loop: one working upload-to-feedback flow, because studio feedback asked us to test real model mistakes. Jordan also decided to attach a source page to every answer explanation.',
    v_at, array[d_flow, d_cite]);
  perform pg_temp.seed_duet_turn(v_chat, 'What’s still open there?',
    'One decision, and it’s yours: how to split the demo and evaluation story for the final crit.',
    v_at + interval '3 minutes', array[d_split]);

  v_at := pg_temp.seed_at(v_today, -3, '20:15');
  insert into public.duet_chats (profile_id, created_at, updated_at) values (keller, v_at, v_at + interval '20 seconds') returning id into v_chat;
  perform pg_temp.seed_duet_turn(v_chat, 'Why five practice questions?',
    'You decided to generate five practice questions from one course PDF. It’s a full loop two people can build and test before the prototype is due.',
    v_at, array[d_five]);

  v_at := pg_temp.seed_at(v_today, -5, '17:40');
  insert into public.duet_chats (profile_id, created_at, updated_at) values (keller, v_at, v_at + interval '20 seconds') returning id into v_chat;
  perform pg_temp.seed_duet_turn(v_chat, 'What does the logo look like now?',
    'Trevor added the swipe dot to the logo, so cats recognize it from the app. Its color changed from red to blue with the rest of the brand.',
    v_at, array[d_logo, d_blue]);

  v_at := pg_temp.seed_at(v_today, -7, '16:20');
  insert into public.duet_chats (profile_id, created_at, updated_at) values (keller, v_at, v_at + interval '20 seconds') returning id into v_chat;
  perform pg_temp.seed_duet_turn(v_chat, 'How does the app get cats’ attention?',
    'It moves. In user testing, all 3 cats ignored the still card and chased anything that moved, so Kelly added a moving dot that shows cats where to swipe, with a purring sound.',
    v_at, array[d_move, d_dot, d_purr]);

  -- Notices for Today: what needs each person, and what changed for them ------------------

  insert into public.notices (project_id, recipient_id, sender_id, by_whyspace, kind, need, summary, body, source, touches, decision_id, knot_id, created_at)
  values (whiskr, keller, trevor, true, 'alert', 'do', 'Cats can''t see red. Change your posters to blue.',
    'Trevor changed the brand color. Your knot and Figma prompt are ready.', 'Trevor''s brand update', 'Your posters',
    d_blue, k_posters, pg_temp.seed_at(v_today, -10, '09:30'))
  returning id into n;
  insert into public.notice_artifacts (notice_id, project_id, artifact_id, context, position) values
    (n, whiskr, w1, 'Brand guidelines · now blue', 0),
    (n, whiskr, w6, 'Posters · still red', 1);

  insert into public.notices (project_id, recipient_id, sender_id, by_whyspace, kind, need, summary, body, source, touches, decision_id, knot_id, read_at, done_at, created_at)
  values (whiskr, kelly, trevor, true, 'alert', 'do', 'Cats can''t see red. Change the app to blue.',
    'Trevor changed the brand color. Your knot and Claude Code prompt are ready.', 'Trevor''s brand update', 'Your app design and prototype',
    d_blue, k_app_blue, pg_temp.seed_at(v_today, -10, '10:00'), (select tied_at from public.knots where id = k_app_blue),
    pg_temp.seed_at(v_today, -10, '09:30'))
  returning id into n;
  insert into public.notice_artifacts (notice_id, project_id, artifact_id, context, position) values
    (n, whiskr, w1, 'Brand guidelines · now blue', 0),
    (n, whiskr, w5, 'Whiskr prototype · buttons still red', 1);

  insert into public.notices (project_id, recipient_id, sender_id, by_whyspace, kind, need, summary, body, source, touches, decision_id, created_at)
  values (whiskr, trevor, keller, true, 'mention', 'decide', 'Keller''s promo video plan uses your brand guidelines',
    'Check that it uses the new blue.', 'Keller''s chat with Claude', 'Your brand guidelines',
    d_short, pg_temp.seed_at(v_today, 0, '11:40'))
  returning id into n;
  insert into public.notice_artifacts (notice_id, project_id, artifact_id, context, position) values
    (n, whiskr, w7, 'Promo video plan', 0),
    (n, whiskr, w1, 'Brand guidelines', 1);

  insert into public.notices (project_id, recipient_id, sender_id, by_whyspace, kind, summary, body, source, touches, decision_id, created_at)
  values (whiskr, christine, keller, true, 'change', 'This week: the brand changed to blue, and the app got a moving dot',
    'Keller made the promo video 15 seconds. The posters are still red.', 'Weekly digest', 'Marketing, which you follow',
    d_short, pg_temp.seed_at(v_today, 0, '08:00'))
  returning id into n;
  insert into public.notice_artifacts (notice_id, project_id, artifact_id, context, position) values
    (n, whiskr, w7, 'Promo video plan · 15 seconds', 0);

  insert into public.notices (project_id, recipient_id, sender_id, by_whyspace, kind, summary, body, source, touches, decision_id, read_at, created_at)
  values (whiskr, keller, trevor, true, 'change', 'Make things move to get cats'' attention',
    'Trevor marked this important. Your posters and video should move too.', 'Trevor''s chat with Claude', 'Your posters and promo video',
    d_move, pg_temp.seed_at(v_today, -12, '12:00'), pg_temp.seed_at(v_today, -12, '09:00'))
  returning id into n;
  insert into public.notice_artifacts (notice_id, project_id, artifact_id, context, position) values
    (n, whiskr, w3, 'Luna pounces · 0:42', 0),
    (n, whiskr, w5, 'Whiskr prototype', 1);

  insert into public.notices (project_id, recipient_id, sender_id, by_whyspace, kind, summary, body, source, touches, decision_id, read_at, created_at)
  values (whiskr, christine, trevor, true, 'change', 'Make things move to get cats'' attention',
    'Trevor marked this important. The posters and the video should move too.', 'Trevor''s chat with Claude', 'Marketing, which you follow',
    d_move, pg_temp.seed_at(v_today, -12, '13:00'), pg_temp.seed_at(v_today, -12, '09:00'))
  returning id into n;
  insert into public.notice_artifacts (notice_id, project_id, artifact_id, context, position) values
    (n, whiskr, w3, 'Luna pounces · 0:42', 0),
    (n, whiskr, w5, 'Whiskr prototype', 1);

  insert into public.notices (project_id, recipient_id, sender_id, by_whyspace, kind, need, summary, body, source, touches, decision_id, created_at)
  values (whiskr, keller, christine, false, 'review', 'decide', 'Does the Instagram plan still work for Austin?',
    'We launch in Austin first. Check that your Instagram plan still fits.', 'Christine''s question', 'Your Instagram plan',
    d_austin, pg_temp.seed_at(v_today, -1, '10:15'));

  insert into public.notices (project_id, recipient_id, sender_id, by_whyspace, kind, summary, body, meeting_id, created_at)
  values (whiskr, keller, trevor, false, 'invite', 'Vet call about the purr', 'Ask the vet how loud the purr can be.',
    m_vet, pg_temp.seed_at(v_today, 0, '10:30'));

  insert into public.notices (project_id, recipient_id, sender_id, by_whyspace, kind, need, summary, body, source, touches, decision_id, created_at)
  select recall, keller, jordan, true, 'review', 'decide', 'Jordan proposed a source page on every answer',
    'Check how citations fit your feedback screen.', 'Jordan’s source-citation implementation update', 'Your feedback screen',
    d_cite, least(decided_at + interval '30 minutes', now() - interval '1 minute')
  from public.decisions where id = d_cite
  returning id into n;
  insert into public.notice_artifacts (notice_id, project_id, artifact_id, context, position) values
    (n, recall, a16, 'Endpoint changes · verified source passages', 0),
    (n, recall, a15, 'Feedback screen and source preview', 1);

  insert into public.notices (project_id, recipient_id, sender_id, by_whyspace, kind, need, summary, body, source, touches, choices, decision_id, created_at)
  values (recall, keller, jordan, true, 'alert', 'decide', 'Two questions have no source passage',
    'Reject them, or show an unavailable state?', 'Jordan’s first question evaluation · 15 questions', 'Your working prototype',
    '[{"label": "Remove them", "decision": "Remove questions that have no source page"}, {"label": "Show as unavailable", "decision": "Show questions with no source page as unavailable"}]'::jsonb,
    d_five, pg_temp.seed_at(v_today, 0, '09:10'))
  returning id into n;
  insert into public.notice_artifacts (notice_id, project_id, artifact_id, context, position) values
    (n, recall, a16, 'Evaluation cases and source-support results', 0),
    (n, recall, a15, 'Current behavior for unsupported answers', 1);

  insert into public.notices (project_id, recipient_id, sender_id, by_whyspace, kind, summary, body, source, touches, decision_id, read_at, created_at)
  values (recall, keller, jordan, false, 'mention', 'Jordan mentioned you in the critique outline',
    '“Can you show the interaction changes? I’ll cover evaluation.”', 'Comment in Recall · critique outline', 'Your part of the critique',
    d_split, pg_temp.seed_at(v_today, -1, '22:30'), pg_temp.seed_at(v_today, -1, '21:50'))
  returning id into n;
  insert into public.notice_artifacts (notice_id, project_id, artifact_id, context, position) values
    (n, recall, a17, 'The critique outline where Jordan mentioned you', 0),
    (n, recall, a15, 'Interaction changes for the demo', 1);

  -- Who is working on what right now --------------------------------------------------------

  insert into public.activity (project_id, profile_id, thread_id, artifact_id, doing, tool, tool_doing, state, started_at, updated_at) values
    (whiskr, keller, w_marketing, w7, 'Promo video', 'Claude', 'Planning the promo video', 'active', now() - interval '25 minutes', now() - interval '1 minute'),
    (whiskr, kelly, w_app, w5, 'Swipe card', 'Claude Code', 'Adding the purr to the dot', 'active', now() - interval '40 minutes', now() - interval '2 minutes'),
    (whiskr, trevor, w_research, w2, 'Cat research', 'Perplexity', 'Researching what cats hear', 'active', now() - interval '1 hour', now() - interval '5 minutes'),
    (whiskr, christine, w_brand, null, 'Read the week''s decisions', null, null, 'idle', now() - interval '1 day', now() - interval '1 day'),
    (recall, keller, r_prototype, a15, 'Recall feedback and source preview', 'Claude', 'Exploring citation states', 'active', now() - interval '1 hour', now() - interval '3 minutes'),
    (recall, jordan, r_prototype, a16, 'Recall evaluation on three course PDFs', 'Grok Build', 'Scoring questions against sources', 'active', now() - interval '45 minutes', now() - interval '4 minutes'),
    (recall, sam, r_interviews, null, 'Scheduling classmate tests', null, null, 'idle', now() - interval '3 hours', now() - interval '3 hours');

  -- What Whyspace wrote: where each project and thread stands, and the week --------------

  v_at := pg_temp.seed_at(v_today, 0, '07:00');
  insert into public.summaries (project_id, thread_id, profile_id, kind, body, written_at) values
    (whiskr, null, null, 'standing', 'Whiskr is a swipe app for cats. The brand color changed from red to blue, and a moving dot shows cats where to swipe.', v_at),
    (recall, null, null, 'standing', 'Recall turns one PDF into five cited questions. How to split the crit story is still open.', v_at),
    (whiskr, w_research, null, 'standing', 'Cats only notice things that move.', v_at),
    (whiskr, w_brand, null, 'standing', 'The brand color changed from red to blue, because cats can''t see red. The logo now has the swipe dot.', v_at),
    (whiskr, w_app, null, 'standing', 'A moving dot shows cats where to swipe, and it purrs.', v_at),
    (whiskr, w_marketing, null, 'standing', 'The promo video is 15 seconds and starts with a real cat clip.', v_at),
    (recall, r_interviews, null, 'standing', 'Students review one lecture at a time.', v_at),
    (recall, r_concept, null, 'standing', 'Recall makes five cited questions from one course PDF.', v_at),
    (recall, r_prototype, null, 'standing', 'One working loop before the prototype is due. Keller does the interaction and Jordan the generation.', v_at),
    (recall, r_crit, null, 'standing', 'The crit shows the demo, the failures and what changed.', v_at),
    (whiskr, null, null, 'week', 'The brand color is now blue, but the posters are still red. Keller planned a 15-second promo video.', v_at),
    (whiskr, null, keller, 'week', 'You made the promo video 15 seconds. Your posters are still red.', v_at),
    (whiskr, null, trevor, 'week', 'The app is blue now. Keller''s posters are still red.', v_at),
    (whiskr, null, kelly, 'week', 'The app is blue and the dot purrs. Keller planned the promo video.', v_at),
    (recall, null, null, 'week', 'We switched to a real AI loop. Two questions lacked sources.', v_at);

  -- Keller's saved views in Whiskr --------------------------------------------------------

  insert into public.saved_views (profile_id, project_id, page, name, filters, locked, position) values
    (keller, whiskr, 'decisions', 'All',
      '{"thread": "all", "state": "all", "update": false, "week": false, "layout": "list", "group": "thread"}', true, 0),
    (keller, whiskr, 'decisions', 'Open questions',
      '{"thread": "all", "state": "empty", "update": false, "week": false, "layout": "list", "group": "thread"}', false, 1),
    (keller, whiskr, 'decisions', 'Needs update',
      '{"thread": "all", "state": "all", "update": true, "week": false, "layout": "list", "group": "thread"}', false, 2),
    (keller, whiskr, 'decisions', 'Marketing map',
      jsonb_build_object('thread', w_marketing, 'state', 'all', 'update', false, 'week', false, 'layout', 'map', 'group', 'person'), false, 3),
    (keller, whiskr, 'knots', 'All',
      '{"thread": "all", "status": "all", "owner": "all", "due": "any", "layout": "list"}', true, 0),
    (keller, whiskr, 'knots', 'My open knots',
      jsonb_build_object('thread', 'all', 'status', 'open', 'owner', keller, 'due', 'any', 'layout', 'list'), false, 1),
    (keller, whiskr, 'knots', 'Due this week',
      '{"thread": "all", "status": "open", "owner": "all", "due": "week", "layout": "list"}', false, 2);
end;
$$;

drop function pg_temp.seed_at(date, integer, time);
drop function pg_temp.seed_on(date, integer, time);
drop function pg_temp.seed_attend(uuid, uuid[], public.meeting_response);
drop function pg_temp.seed_message(uuid, uuid, text, timestamptz, boolean, uuid, uuid, uuid, public.duet_sure, uuid, uuid, uuid, uuid[]);
drop function pg_temp.seed_duet_turn(uuid, text, text, timestamptz, uuid[]);

-- Part 3: the pilot's owner is Keller (workspaces of your own, Nov 16).
update public.workspaces
set owner_id = (select id from public.profiles where name = 'Keller' or name ilike 'keller %' order by created_at limit 1)
where name = 'Litterbox Labs' and owner_id is null;

-- Part 4: each decision was logged when it was decided (as it would be from Whyspace or an AI tool at the time),
-- not when the seed ran, so Home's Latest updates shows the week's decisions, not every decision ever made.
update public.decisions set created_at = decided_at where created_at > decided_at;
-- V1 of each decision was saved when it was logged, through the AI tool that logged it.
update public.decision_versions v set saved_at = d.created_at, tool = d.logged_by_tool
from public.decisions d
where v.decision_id = d.id and v.number = 1 and v.kind = 'logged'
  and (v.saved_at is distinct from d.created_at or v.tool is distinct from d.logged_by_tool);

-- Part 5: logged means decided (Nov 25). Every decision is decided or open, and each change is a
-- version. Keller reworded his promo video opening through Claude once he found Luna's clip, Kelly
-- added to the why of his title card in Whyspace, and Jordan changed Sam's classmate test before Sam
-- brought his first version back. Jordan's source page decision was logged as a guess, back when an AI
-- tool's decisions waited to be confirmed. Two decisions are archived.
do $$
declare
  whiskr uuid := (select id from public.projects where name = 'Whiskr');
  recall uuid := (select id from public.projects where name = 'Recall');
  w_marketing uuid := (select id from public.threads where project_id = (select id from public.projects where name = 'Whiskr') and name = 'Marketing');
  r_prototype uuid := (select id from public.threads where project_id = (select id from public.projects where name = 'Recall') and name = 'Prototype');
  christine uuid := (select id from public.profiles where email = 'christine@whiskr.example');
  kelly uuid := (select id from public.profiles where email = 'kelly@whiskr.example');
  jordan uuid := (select id from public.profiles where email = 'jordan.kim@studio.example');
  sam uuid := (select id from public.profiles where email = 'sam.rivera@studio.example');
  v_d public.decisions;
begin
  if whiskr is null or recall is null
     or exists (select 1 from public.decision_versions v where v.project_id in (whiskr, recall) and v.number > 1) then
    return;
  end if;

  alter table public.decisions disable trigger decisions_version;
  alter table public.decisions disable trigger decisions_versions_kept;
  alter table public.decisions disable trigger decisions_touch;

  select * into v_d from public.decisions where project_id = whiskr and title = 'Start the promo video with a real cat clip';
  update public.decision_versions
  set title = 'Start the promo video with a cat clip', why = 'A cat chasing the screen explains the app in a second.'
  where decision_id = v_d.id and number = 1;
  insert into public.decision_versions (decision_id, project_id, number, title, why, state, kind, saved_by, tool, saved_at)
  values (v_d.id, v_d.project_id, 2, v_d.title, v_d.why, v_d.state, 'edited', v_d.author_id, 'Claude', v_d.created_at + interval '2 hours');
  update public.decisions set version = 2 where id = v_d.id;

  select * into v_d from public.decisions where project_id = whiskr and title = 'Use blue for the promo title card';
  update public.decision_versions set why = 'Cats see blue best.' where decision_id = v_d.id and number = 1;
  insert into public.decision_versions (decision_id, project_id, number, title, why, state, kind, saved_by, tool, saved_at)
  values (v_d.id, v_d.project_id, 2, v_d.title, v_d.why, v_d.state, 'edited', kelly, null,
    least(v_d.created_at + interval '3 hours', now() - interval '1 hour'));
  update public.decisions set version = 2 where id = v_d.id;

  select * into v_d from public.decisions where project_id = recall and title = 'Test with four classmates before the final crit';
  insert into public.decision_versions (decision_id, project_id, number, title, why, state, kind, restored_from, saved_by, tool, saved_at) values
    (v_d.id, v_d.project_id, 2, 'Test with six classmates before the final crit', 'More people, more mistakes to learn from.',
      v_d.state, 'edited', null, jordan, null, v_d.created_at + interval '1 day'),
    (v_d.id, v_d.project_id, 3, v_d.title, v_d.why, v_d.state, 'restored', 1, sam, null, v_d.created_at + interval '1 day 2 hours');
  update public.decisions set version = 3 where id = v_d.id;

  update public.decision_versions v set was_guess = true
  from public.decisions d
  where v.decision_id = d.id and v.number = 1 and d.project_id = recall and d.title = 'Attach a source page to every answer explanation';

  alter table public.decisions enable trigger decisions_touch;
  alter table public.decisions enable trigger decisions_versions_kept;
  alter table public.decisions enable trigger decisions_version;

  -- Archived: the studio shoot, once the video opened on Luna's clip at home, and students writing their
  -- own questions, once the prototype became one working loop.
  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at, created_at, withdrawn_at, withdrawn_by)
  select whiskr, w_marketing, 'Shoot the promo video in a studio', 'Clean light shows the app clearly.', 'confirmed', kelly,
    d.decided_at - interval '4 days', d.decided_at - interval '4 days', d.decided_at + interval '1 hour', christine
  from public.decisions d where d.project_id = whiskr and d.title = 'Start the promo video with a real cat clip';
  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at, created_at, withdrawn_at, withdrawn_by)
  select recall, r_prototype, 'Let students write their own practice questions', 'They know what they got wrong.', 'confirmed', jordan,
    d.decided_at - interval '2 days', d.decided_at - interval '2 days', d.decided_at + interval '2 hours', sam
  from public.decisions d where d.project_id = recall and d.title = 'Build one working upload-to-feedback flow';
end;
$$;

-- Part 6: context docs and Built from (Nov 25). Each thread and each project opens with the short doc
-- Whyspace wrote from its decisions, docs and knots. The Brand thread's has three versions: Christine's
-- line in the second is kept in the third. Two artifacts say what they were built from. Every doc covers
-- everything above, so none is due for a rewrite when the app first opens. The four empty projects have
-- none: there's nothing to write about yet.
create function pg_temp.seed_context(p_project uuid, p_thread text, p_body text, p_by uuid) returns void
language plpgsql
as $$
declare
  v_thread uuid;
  v_doc uuid;
begin
  if p_thread is not null then
    select id into v_thread from public.threads where project_id = p_project and name = p_thread;
  end if;
  insert into public.context_docs (project_id, thread_id, body, number, by_whyspace, written_by, written_at, covers_at)
  values (p_project, v_thread, p_body, 1, true, p_by, now() - interval '20 minutes', clock_timestamp())
  returning id into v_doc;
  insert into public.context_versions (doc_id, project_id, number, body, by_whyspace, written_by, note, covers_at, written_at)
  values (v_doc, p_project, 1, p_body, true, p_by, 'First version', clock_timestamp(), now() - interval '20 minutes');
end;
$$;

do $$
declare
  ws uuid;
  whiskr uuid;
  recall uuid;
  keller uuid;
  christine uuid;
  kelly uuid;
  v_brand uuid;
  v_doc uuid;
  v_first text;
  v_mine text;
  v_now text;
begin
  select id into ws from public.workspaces where name = 'Litterbox Labs';
  select id into whiskr from public.projects where workspace_id = ws and name = 'Whiskr';
  select id into recall from public.projects where workspace_id = ws and name = 'Recall';
  if whiskr is null or recall is null or not exists (select 1 from public.artifacts where project_id = whiskr) then
    raise notice 'Run parts 1 and 2 first.';
    return;
  end if;
  if exists (select 1 from public.context_docs where project_id in (whiskr, recall)) then
    raise notice 'Part 6 is already in. Nothing to do.';
    return;
  end if;

  select id into keller from public.profiles where email = 'keller@whiskr.example';
  select id into christine from public.profiles where email = 'christine@whiskr.example';
  select id into kelly from public.profiles where email = 'kelly@whiskr.example';

  -- Built from: a plain link from an artifact to what it was built from, in the same project.
  insert into public.artifact_sources (project_id, artifact_id, source_id, added_by, created_at)
  select a.project_id, a.id, s.id, x.who, now() - interval '2 days'
  from (values
    (whiskr, 'Whiskr prototype', 'App design', kelly),
    (whiskr, 'Promo video', 'Promo video plan', keller),
    (recall, 'Recall · working prototype', 'ai-studio/recall', keller)
  ) as x(project, artifact, source, who)
  join public.artifacts a on a.project_id = x.project and a.name = x.artifact
  join public.artifacts s on s.project_id = x.project and s.name = x.source;

  -- Whiskr
  perform pg_temp.seed_context(whiskr, null,
    E'Whiskr is a swipe app for cat playdates.\n\n'
    'Research found that cats notice movement and can''t see red, so the brand changed from red to blue and the swipe card got a moving dot that purrs. Brand is blue, with the swipe dot in the logo. App has the full-screen swipe card, and Kelly is finishing the moving dot. Marketing plans an Austin launch on Instagram with a 15-second promo video.\n\n'
    'Still open: the posters and the promo''s end card are still red, and Christine reviews both before launch.',
    keller);
  perform pg_temp.seed_context(whiskr, 'Research',
    E'Finding out what makes a cat look at a screen.\n\n'
    'The team tests indoor cats in apartments, at their owners'' homes rather than in a studio. Cats notice movement first, so things on screen should move. Cat research sums up what cats see and hear, and Trevor reviewed the three test videos.',
    keller);
  perform pg_temp.seed_context(whiskr, 'App',
    E'Making the swipe card something a cat will actually use.\n\n'
    'The swipe card comes before profiles and fills the whole screen. A moving dot shows cats where to swipe, and it purrs. The app is blue now, and the Whiskr prototype is built from the app design.\n\n'
    'Kelly is still adding the moving dot to the swipe card.',
    keller);
  perform pg_temp.seed_context(whiskr, 'Marketing',
    E'Getting cat owners to download Whiskr.\n\n'
    'Whiskr launches in Austin first and reaches cat owners on Instagram. The promo video is 15 seconds, starts with a real cat clip and has a blue title card, as Keller''s promo video plan sets out. Its end card is red, like the old logo, which goes against the brand''s switch to blue.\n\n'
    'The posters are still red, and Keller is changing them to blue. Christine reviews the posters and the video before launch.',
    keller);

  -- Whiskr's Brand thread: Whyspace's first version, Christine's edit, and Whyspace's rewrite that keeps her line.
  select id into v_brand from public.threads where project_id = whiskr and name = 'Brand';
  v_first := E'A look for Whiskr that cats can see and owners like.\n\nThe brand color is red, and Trevor is adding the swipe dot to the logo.';
  v_mine := E'A look for Whiskr that cats can see and owners like. Owners should find it warm, not cute.\n\nThe brand color is red, and Trevor is adding the swipe dot to the logo.';
  v_now := E'A look for Whiskr that cats can see and owners like. Owners should find it warm, not cute.\n\n'
    'The brand color changed from red to blue, because cats can''t see red, and the logo now has the swipe dot. The brand guidelines are on v3, and the posters should be blue like the brand.';
  insert into public.context_docs (project_id, thread_id, body, number, by_whyspace, written_by, written_at, covers_at)
  values (whiskr, v_brand, v_now, 3, true, keller, now() - interval '20 minutes', clock_timestamp())
  returning id into v_doc;
  insert into public.context_versions (doc_id, project_id, number, body, by_whyspace, written_by, note, covers_at, written_at) values
    (v_doc, whiskr, 1, v_first, true, keller, 'First version', now() - interval '5 days', now() - interval '5 days'),
    (v_doc, whiskr, 2, v_mine, false, christine, null, now() - interval '5 days', now() - interval '3 days'),
    (v_doc, whiskr, 3, v_now, true, keller, 'After 2 new decisions', clock_timestamp(), now() - interval '20 minutes');

  -- Recall
  perform pg_temp.seed_context(recall, null,
    E'Recall turns course PDFs into cited practice questions.\n\n'
    'Interviews showed that students review one lecture at a time, so Concept settled on five cited questions from one course PDF. Prototype is building the real upload-to-feedback loop: Keller has the screens and citations, Jordan the evaluation. Final crit will show the demo with its failures.\n\n'
    'Still open: how to split the demo and the evaluation story. Sam is scheduling four classmate tests.',
    keller);
  perform pg_temp.seed_context(recall, 'Interviews',
    E'Learning how students really review a lecture.\n\n'
    'Jordan interviewed six classmates. The team focuses on students reviewing one lecture at a time, and interviews them the week before midterms. The interviews and their themes are in the classmate interviews and research themes docs.\n\n'
    'Sam still has to schedule four classmate tests.',
    keller);
  perform pg_temp.seed_context(recall, 'Concept',
    E'Deciding what Recall makes from one course PDF.\n\n'
    'Recall makes five practice questions from one of the course''s own PDFs, not textbook chapters, and every answer explanation shows its source page. The concept exploration shows the PDF-to-practice loop the team picked.',
    keller);
  perform pg_temp.seed_context(recall, 'Prototype',
    E'Getting one real upload-to-feedback loop working before the crit.\n\n'
    'After a clickable mock with prewritten questions, the team is building one working upload-to-feedback flow. The source page opens beside the question, and each explanation stays at three sentences. The working prototype is built from the ai-studio/recall repo, and four classmates test it before the final crit.\n\n'
    'Keller is connecting the upload, quiz and feedback screens and designing a citation that opens the right PDF page. Jordan is evaluating the questions on three course PDFs.',
    keller);
  perform pg_temp.seed_context(recall, 'Final crit',
    E'Showing what Recall does, where it fails and what changed.\n\n'
    'The crit shows the model''s failures alongside the working demo, as the critique outline sets out.\n\n'
    'Still open: how to split the demo and the evaluation story. Jordan is outlining it and dividing the presentation roles.',
    keller);
end;
$$;

drop function pg_temp.seed_context(uuid, text, text, uuid);

select keller_invite_code from seed_output;
