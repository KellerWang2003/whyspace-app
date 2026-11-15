-- Starter data: Litterbox Labs, two teams, six people and four weeks of real
-- decisions, so the app isn't empty the first time someone signs in.
--
-- Whiskr is a swipe app for cat playdates. Its story: the brand starts red,
-- research finds cats can't see red, the brand changes to blue, and a promo
-- end card in red then clashes with that change.
-- Recall turns course PDFs into cited practice questions.
--
-- Nobody here has an account yet. The last statement prints an invite code for
-- Keller; join with it in the app to claim Keller's profile.
-- Dates count back from today, so the four weeks always look recent.
-- Run once on an empty database (the Supabase SQL editor works).

create temporary table if not exists seed_output (keller_invite_code text);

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

  insert into public.workspaces (name, created_at)
  values ('Litterbox Labs', day0 - interval '29 days')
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
    'inferred', keller, day0 - interval '2 days' + interval '15 hours')
  returning id into d_short;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_marketing, 'Use blue for the promo title card',
    'It follows the brand color change, since cats see blue best.',
    'inferred', keller, day0 - interval '1 day' + interval '16 hours')
  returning id into d_bluecard;

  insert into public.decisions (project_id, thread_id, title, why, state, author_id, decided_at)
  values (whiskr, w_marketing, 'Make the end card red, like the old logo',
    'People know the red logo from the posters.',
    'inferred', keller, now() - interval '3 hours')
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
    'inferred', jordan, day0 - interval '8 days' + interval '22 hours')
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
    (d_cite, 'chat', 'Jordan''s session in Cursor', 'Cursor', 'Only return questions with a supporting passage and a page number we can link back to.'),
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

select keller_invite_code from seed_output;
