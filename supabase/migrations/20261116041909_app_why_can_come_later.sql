-- The why can come later. A decision can be confirmed before anyone writes its
-- why, so deciding an open question and saving an answer work without one.
-- The app shows that the why is missing ("No reason yet").

alter table public.decisions drop constraint decisions_confirmed_need_a_why;

comment on table public.decisions is 'What the team decided and why. The why can come later: a decision can be logged or confirmed without it, and the app shows that it''s missing.';
