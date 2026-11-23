-- The order of your pinned projects in the sidebar, which you set by dragging them. Yours alone, like
-- your pin: the rule "Members update their own pin and last visit" already lets you change only your
-- own row. Empty: not placed yet, so it sits after the ones you placed, oldest project first.

alter table public.project_members
  add column pin_position integer check (pin_position is null or pin_position >= 0);

comment on column public.project_members.pin_position is 'Where this project sits among this member''s pinned projects in the sidebar, from 0. Empty: after the placed ones, oldest first.';
