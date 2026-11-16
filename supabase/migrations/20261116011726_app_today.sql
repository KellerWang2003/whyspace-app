-- App build, part 6: Today, Home and saved views.
-- Notices are things for one member: a decision to review or confirm, a change
-- for their work, a possible misalignment, a meeting invite, or a mention.
-- Whyspace writes most of them; members ask each other to review or confirm a
-- decision. Each member can skip cards in Needs you for later. Activity says who
-- is working on what, and in which tool. Summaries are what Whyspace wrote about
-- a project or a thread, for Home, While you were away and Today's recaps.
-- Saved views keep each member's views on the Decisions and Knots pages.

create type public.notice_kind as enum ('review', 'change', 'alert', 'invite', 'mention');
comment on type public.notice_kind is 'review: a decision to review or confirm. change: a decision changed something you work on. alert: a possible misalignment. invite: a meeting invite. mention: someone mentioned you.';
create type public.notice_need as enum ('decide', 'do');
comment on type public.notice_need is 'What a notice needs from you: decide (confirm, review or sign off) or do (a knot). Empty means it''s just so you know.';
create type public.activity_state as enum ('active', 'idle');
create type public.summary_kind as enum ('standing', 'week');
comment on type public.summary_kind is 'standing: where a project or thread stands now. week: what changed this week.';
create type public.views_page as enum ('decisions', 'knots');

-- Notices --------------------------------------------------------------------------------

create table public.notices (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  recipient_id uuid not null,
  sender_id uuid default private.my_profile_id(),
  by_whyspace boolean not null default false,
  kind public.notice_kind not null,
  need public.notice_need,
  summary text not null check (char_length(btrim(summary)) between 1 and 200),
  body text check (body is null or char_length(body) <= 1000),
  source text check (source is null or char_length(source) <= 120),
  touches text check (touches is null or char_length(touches) <= 120),
  choices jsonb check (choices is null or jsonb_typeof(choices) = 'array'),
  decision_id uuid,
  knot_id uuid,
  meeting_id uuid,
  read_at timestamptz,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, project_id),
  constraint notices_recipient_fkey foreign key (project_id, recipient_id)
    references public.project_members (project_id, profile_id) on delete cascade,
  constraint notices_sender_fkey foreign key (project_id, sender_id)
    references public.project_members (project_id, profile_id) on delete set null (sender_id),
  constraint notices_decision_fkey foreign key (decision_id, project_id)
    references public.decisions (id, project_id) on delete cascade,
  constraint notices_knot_fkey foreign key (knot_id, project_id)
    references public.knots (id, project_id) on delete cascade,
  constraint notices_meeting_fkey foreign key (meeting_id, project_id)
    references public.meetings (id, project_id) on delete cascade
);
comment on table public.notices is 'Something for one member, in one project: a decision to review, a change for their work, a possible misalignment, a meeting invite or a mention. Today''s Needs you and recaps read them.';
comment on column public.notices.sender_id is 'Who it''s from: the member who wrote it, or whose change made Whyspace write it.';
comment on column public.notices.by_whyspace is 'Whyspace wrote it. Otherwise its sender did.';
comment on column public.notices.source is 'What it came from, like Trevor''s brand update or Your chat with Claude.';
comment on column public.notices.touches is 'Which of the member''s things it touches, like Your posters.';
comment on column public.notices.choices is 'Answers to pick from, each a label and the decision it saves: [{"label": "...", "decision": "..."}].';
comment on column public.notices.knot_id is 'For a notice that needs doing, the knot. Tying the knot clears the notice.';
comment on column public.notices.done_at is 'When the member handled it. Handled notices move to Handled.';
create index notices_recipient_idx on public.notices (recipient_id, done_at, created_at desc);
create index notices_project_recipient_idx on public.notices (project_id, recipient_id);
create index notices_sender_idx on public.notices (project_id, sender_id);
create index notices_decision_idx on public.notices (decision_id, project_id);
create index notices_knot_idx on public.notices (knot_id, project_id);
create index notices_meeting_idx on public.notices (meeting_id, project_id);

create function private.can_see_notice(p_notice_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.notices n
    where n.id = p_notice_id
      and (n.recipient_id = private.my_profile_id() or (n.sender_id = private.my_profile_id() and not n.by_whyspace))
  )
$$;

create function private.is_notice_sender(p_notice_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.notices n
    where n.id = p_notice_id and n.sender_id = private.my_profile_id() and not n.by_whyspace
  )
$$;

create function private.is_notice_recipient(p_notice_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.notices n where n.id = p_notice_id and n.recipient_id = private.my_profile_id())
$$;

create function private.guard_notice() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.project_id, new.recipient_id, new.sender_id, new.by_whyspace, new.kind, new.need,
          new.summary, new.body, new.source, new.touches, new.choices, new.decision_id, new.knot_id,
          new.meeting_id, new.created_at)
         is distinct from
         (old.project_id, old.recipient_id, old.sender_id, old.by_whyspace, old.kind, old.need,
          old.summary, old.body, old.source, old.touches, old.choices, old.decision_id, old.knot_id,
          old.meeting_id, old.created_at) then
    raise exception 'Only whether you read or handled it can change.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger notices_guard before update on public.notices
  for each row execute function private.guard_notice();

alter table public.notices enable row level security;

create policy "See notices to you and from you" on public.notices
  for select to authenticated
  using (
    private.is_project_member(project_id)
    and (recipient_id = (select private.my_profile_id())
         or (sender_id = (select private.my_profile_id()) and not by_whyspace))
  );

create policy "Members ask members" on public.notices
  for insert to authenticated
  with check (
    private.is_project_member(project_id)
    and sender_id = (select private.my_profile_id())
    and not by_whyspace
  );

create policy "Mark your notices read or handled" on public.notices
  for update to authenticated
  using (recipient_id = (select private.my_profile_id()))
  with check (recipient_id = (select private.my_profile_id()));

create policy "Senders take back what they sent" on public.notices
  for delete to authenticated
  using (sender_id = (select private.my_profile_id()) and not by_whyspace);

create table public.notice_artifacts (
  notice_id uuid not null,
  project_id uuid not null,
  artifact_id uuid not null,
  context text check (context is null or char_length(context) <= 200),
  position integer not null default 0,
  primary key (notice_id, artifact_id),
  constraint notice_artifacts_notice_fkey foreign key (notice_id, project_id)
    references public.notices (id, project_id) on delete cascade,
  constraint notice_artifacts_artifact_fkey foreign key (artifact_id, project_id)
    references public.artifacts (id, project_id) on delete cascade
);
comment on table public.notice_artifacts is 'The artifacts a notice is about, each with a line on what it shows now, like Posters · still red.';
create index notice_artifacts_notice_idx on public.notice_artifacts (notice_id, project_id);
create index notice_artifacts_artifact_idx on public.notice_artifacts (artifact_id, project_id);

alter table public.notice_artifacts enable row level security;

create policy "See what your notices are about" on public.notice_artifacts
  for select to authenticated using (private.can_see_notice(notice_id));

create policy "Senders add what a notice is about" on public.notice_artifacts
  for insert to authenticated with check (private.is_notice_sender(notice_id));

create policy "Senders remove what a notice is about" on public.notice_artifacts
  for delete to authenticated using (private.is_notice_sender(notice_id));

-- Skipped cards in Needs you ------------------------------------------------------------

create function private.owns_duet_action(p_action_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.duet_actions a where a.id = p_action_id and a.owner_id = private.my_profile_id())
$$;

create table public.skipped_needs (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null default private.my_profile_id() references public.profiles (id) on delete cascade,
  decision_id uuid references public.decisions (id) on delete cascade,
  knot_id uuid references public.knots (id) on delete cascade,
  notice_id uuid references public.notices (id) on delete cascade,
  duet_action_id uuid references public.duet_actions (id) on delete cascade,
  skipped_at timestamptz not null default now(),
  constraint skipped_needs_one_thing check (num_nonnulls(decision_id, knot_id, notice_id, duet_action_id) = 1)
);
comment on table public.skipped_needs is 'Cards a member skipped in Needs you: out of the stack for now, not done. They wait in the skipped list until put back. Only they see them.';
create unique index skipped_needs_once on public.skipped_needs (profile_id, coalesce(decision_id, knot_id, notice_id, duet_action_id));
create index skipped_needs_decision_idx on public.skipped_needs (decision_id);
create index skipped_needs_knot_idx on public.skipped_needs (knot_id);
create index skipped_needs_notice_idx on public.skipped_needs (notice_id);
create index skipped_needs_duet_action_idx on public.skipped_needs (duet_action_id);

alter table public.skipped_needs enable row level security;

create policy "See the cards you skipped" on public.skipped_needs
  for select to authenticated using (profile_id = (select private.my_profile_id()));

create policy "Skip cards that are yours to see" on public.skipped_needs
  for insert to authenticated
  with check (
    profile_id = (select private.my_profile_id())
    and (decision_id is null or private.is_project_member(private.decision_project(decision_id)))
    and (knot_id is null or private.is_project_member(private.knot_project(knot_id)))
    and (notice_id is null or private.is_notice_recipient(notice_id))
    and (duet_action_id is null or private.owns_duet_action(duet_action_id))
  );

create policy "Put skipped cards back" on public.skipped_needs
  for delete to authenticated using (profile_id = (select private.my_profile_id()));

-- Who is working on what ----------------------------------------------------------------

create table public.activity (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  profile_id uuid not null default private.my_profile_id(),
  thread_id uuid,
  artifact_id uuid,
  doing text not null check (char_length(btrim(doing)) between 1 and 120),
  tool text check (tool is null or char_length(btrim(tool)) between 1 and 40),
  tool_doing text check (tool_doing is null or char_length(tool_doing) <= 120),
  state public.activity_state not null default 'active',
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint activity_member_fkey foreign key (project_id, profile_id)
    references public.project_members (project_id, profile_id) on delete cascade,
  constraint activity_thread_fkey foreign key (thread_id, project_id)
    references public.threads (id, project_id) on delete set null (thread_id),
  constraint activity_artifact_fkey foreign key (artifact_id, project_id)
    references public.artifacts (id, project_id) on delete set null (artifact_id)
);
comment on table public.activity is 'What each member, and their AI tool, is working on, for Working now. High level only, never prompts. Real activity comes from the connector and the overlay later.';
comment on column public.activity.doing is 'What they''re working on, like Promo video.';
comment on column public.activity.tool_doing is 'What their AI tool is doing, like Planning the promo video.';
create index activity_project_idx on public.activity (project_id, state, updated_at desc);
create index activity_member_idx on public.activity (project_id, profile_id);
create index activity_thread_idx on public.activity (thread_id, project_id);
create index activity_artifact_idx on public.activity (artifact_id, project_id);

create trigger activity_touch before update on public.activity
  for each row execute function private.touch_updated_at();
create trigger activity_keep_project before update on public.activity
  for each row execute function private.keep_in_project();

alter table public.activity enable row level security;

create policy "Members see what everyone is working on" on public.activity
  for select to authenticated using (private.is_project_member(project_id));

create policy "Members say what they're working on" on public.activity
  for insert to authenticated
  with check (profile_id = (select private.my_profile_id()) and private.is_project_member(project_id));

create policy "Members update what they're working on" on public.activity
  for update to authenticated
  using (profile_id = (select private.my_profile_id()))
  with check (profile_id = (select private.my_profile_id()));

create policy "Members clear what they were working on" on public.activity
  for delete to authenticated using (profile_id = (select private.my_profile_id()));

-- Summaries Whyspace writes -------------------------------------------------------------

create table public.summaries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  thread_id uuid,
  profile_id uuid references public.profiles (id) on delete cascade,
  kind public.summary_kind not null,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  written_at timestamptz not null default now(),
  constraint summaries_thread_fkey foreign key (thread_id, project_id)
    references public.threads (id, project_id) on delete cascade
);
comment on table public.summaries is 'What Whyspace wrote about a project or a thread: where it stands, or what changed this week. A summary with a member is written for them alone, opening with their own part. Only the server writes these; the newest of each kind is the one shown.';
create index summaries_project_idx on public.summaries (project_id, kind, written_at desc);
create index summaries_thread_idx on public.summaries (thread_id, project_id);
create index summaries_profile_idx on public.summaries (profile_id);

alter table public.summaries enable row level security;

create policy "Members read summaries meant for them" on public.summaries
  for select to authenticated
  using (
    private.is_project_member(project_id)
    and (profile_id is null or profile_id = (select private.my_profile_id()))
  );

-- Saved views -----------------------------------------------------------------------------

create table public.saved_views (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null default private.my_profile_id() references public.profiles (id) on delete cascade,
  project_id uuid references public.projects (id) on delete cascade,
  page public.views_page not null,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  filters jsonb not null default '{}' check (jsonb_typeof(filters) = 'object'),
  sort_key text check (sort_key is null or char_length(sort_key) <= 40),
  sort_desc boolean not null default false,
  locked boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.saved_views is 'A member''s saved views on the Decisions and Knots pages, each with its own filters, sort and layout. With no project, the view is for their knots across projects. Only they see them; members without any get the built-in views.';
create index saved_views_profile_idx on public.saved_views (profile_id, page, project_id, position);
create index saved_views_project_idx on public.saved_views (project_id);

create trigger saved_views_touch before update on public.saved_views
  for each row execute function private.touch_updated_at();

alter table public.saved_views enable row level security;

create policy "See your saved views" on public.saved_views
  for select to authenticated using (profile_id = (select private.my_profile_id()));

create policy "Save views in your projects" on public.saved_views
  for insert to authenticated
  with check (
    profile_id = (select private.my_profile_id())
    and (project_id is null or private.is_project_member(project_id))
  );

create policy "Change your saved views" on public.saved_views
  for update to authenticated
  using (profile_id = (select private.my_profile_id()))
  with check (
    profile_id = (select private.my_profile_id())
    and (project_id is null or private.is_project_member(project_id))
  );

create policy "Delete your saved views" on public.saved_views
  for delete to authenticated using (profile_id = (select private.my_profile_id()));

grant execute on all functions in schema private to authenticated, service_role;
