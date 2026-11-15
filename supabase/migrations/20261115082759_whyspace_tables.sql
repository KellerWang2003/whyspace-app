-- Whyspace tables.
-- A workspace holds projects, a project holds threads, and the core row is a
-- decision with its why. Knots are the follow-up work a decision creates, and
-- a clash marks two decisions that disagree.
-- There is no users table: Supabase Auth owns accounts (auth.users), and a
-- profile is the person. A profile can exist before its person has an account,
-- which is how invited and seeded teammates show up.

create schema if not exists private;
comment on schema private is 'Helpers for access rules. Not exposed through the API.';

create type public.decision_state as enum ('open', 'inferred', 'confirmed');
comment on type public.decision_state is 'open: a question the team has not decided yet. inferred: picked up from a chat or meeting, waiting for a person to confirm. confirmed: the team agreed.';

create type public.source_kind as enum ('chat', 'meeting', 'doc', 'research', 'test');
create type public.knot_state as enum ('open', 'in_progress', 'tied');
create type public.clash_state as enum ('open', 'resolved');

-- Workspaces and projects -----------------------------------------------------

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now()
);
comment on table public.workspaces is 'A company or studio, like Litterbox Labs. People see a workspace through the projects they are in.';

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  brief text check (brief is null or char_length(brief) <= 280),
  created_at timestamptz not null default now(),
  unique (workspace_id, name)
);
comment on table public.projects is 'A team''s shared space inside a workspace, like Whiskr. Only its members see it.';

-- People ------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  email text not null unique check (email = lower(btrim(email)) and email like '%_@_%'),
  title text check (title is null or char_length(title) <= 80),
  created_at timestamptz not null default now()
);
comment on table public.profiles is 'A person. user_id links to their Supabase Auth account once they join; it is empty for someone invited or seeded who has not joined yet. No passwords here: Auth keeps those.';
comment on column public.profiles.title is 'What they do, like Chief product officer. Everyone in a project is a member; there are no lead roles.';

create table public.project_members (
  project_id uuid not null references public.projects (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (project_id, profile_id)
);
comment on table public.project_members is 'Who is in which project. Everyone is a member, with the same rights.';
create index project_members_profile_id_idx on public.project_members (profile_id);

-- Threads -------------------------------------------------------------------------

create table public.threads (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (project_id, name),
  unique (id, project_id)
);
comment on table public.threads is 'A strand of work inside a project, like Research or Brand.';

-- Decisions ------------------------------------------------------------------------

create table public.decisions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  thread_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  why text check (why is null or char_length(why) <= 2000),
  state public.decision_state not null default 'confirmed',
  author_id uuid not null references public.profiles (id) on delete restrict,
  replaces_id uuid,
  decided_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, project_id),
  constraint decisions_thread_fkey foreign key (thread_id, project_id)
    references public.threads (id, project_id) on delete set null (thread_id),
  constraint decisions_replaces_fkey foreign key (replaces_id, project_id)
    references public.decisions (id, project_id) on delete set null (replaces_id),
  constraint decisions_not_self_replacing check (replaces_id is null or replaces_id <> id),
  constraint decisions_need_a_why check (state = 'open' or char_length(btrim(coalesce(why, ''))) > 0)
);
comment on table public.decisions is 'What the team decided and why. Every decision except an open question needs its why.';
comment on column public.decisions.replaces_id is 'The earlier decision this one changes, like blue replacing red.';
comment on column public.decisions.decided_at is 'When the team decided, which can be earlier than when it was logged (created_at).';
create index decisions_project_decided_idx on public.decisions (project_id, decided_at desc);
create index decisions_thread_id_idx on public.decisions (thread_id, project_id);
create index decisions_author_id_idx on public.decisions (author_id);
create index decisions_replaces_id_idx on public.decisions (replaces_id, project_id);

create table public.decision_sources (
  id uuid primary key default gen_random_uuid(),
  decision_id uuid not null references public.decisions (id) on delete cascade,
  kind public.source_kind not null,
  label text not null check (char_length(btrim(label)) between 1 and 120),
  tool text check (tool is null or char_length(tool) <= 40),
  quote text check (quote is null or char_length(quote) <= 500),
  url text check (url is null or url ~ '^https?://'),
  created_at timestamptz not null default now()
);
comment on table public.decision_sources is 'Where a decision came from or what backs its why: a chat, a meeting, a doc, research or a test.';
create index decision_sources_decision_id_idx on public.decision_sources (decision_id);

-- Knots -----------------------------------------------------------------------------

create table public.knots (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  decision_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  state public.knot_state not null default 'open',
  assignee_id uuid,
  created_by uuid not null references public.profiles (id) on delete restrict,
  due_on date,
  tied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint knots_decision_fkey foreign key (decision_id, project_id)
    references public.decisions (id, project_id) on delete set null (decision_id),
  constraint knots_assignee_fkey foreign key (project_id, assignee_id)
    references public.project_members (project_id, profile_id) on delete set null (assignee_id)
);
comment on table public.knots is 'Follow-up work a decision creates, like changing the posters after the brand turned blue. Open, in progress, or tied.';
create index knots_project_id_idx on public.knots (project_id, state);
create index knots_decision_id_idx on public.knots (decision_id, project_id);
create index knots_assignee_idx on public.knots (project_id, assignee_id);
create index knots_created_by_idx on public.knots (created_by);

-- Clashes ------------------------------------------------------------------------

create table public.clashes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  decision_id uuid not null,
  clashes_with_id uuid not null,
  note text not null check (char_length(btrim(note)) between 1 and 500),
  state public.clash_state not null default 'open',
  raised_by uuid references public.profiles (id) on delete set null,
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  constraint clashes_decision_fkey foreign key (decision_id, project_id)
    references public.decisions (id, project_id) on delete cascade,
  constraint clashes_with_fkey foreign key (clashes_with_id, project_id)
    references public.decisions (id, project_id) on delete cascade,
  constraint clashes_two_decisions check (decision_id <> clashes_with_id),
  unique (decision_id, clashes_with_id)
);
comment on table public.clashes is 'Two decisions that disagree, like a red end card after the brand changed to blue. Stays open until someone resolves it.';
comment on column public.clashes.raised_by is 'Who raised it. Empty when Duet caught it.';
create index clashes_project_id_idx on public.clashes (project_id, state);
create index clashes_decision_id_idx on public.clashes (decision_id, project_id);
create index clashes_with_id_idx on public.clashes (clashes_with_id, project_id);
create index clashes_raised_by_idx on public.clashes (raised_by);
create index clashes_resolved_by_idx on public.clashes (resolved_by);

-- Invites ---------------------------------------------------------------------------

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  code_hash text not null unique,
  invited_by uuid references public.profiles (id) on delete set null,
  accepted_by uuid references public.profiles (id) on delete set null,
  accepted_at timestamptz,
  expires_at timestamptz not null default now() + interval '14 days',
  created_at timestamptz not null default now()
);
comment on table public.invites is 'Nobody signs up on their own. A member invites someone by email to a project; the invite knows the workspace through the project. Only a hash of the code is stored.';
create index invites_project_id_idx on public.invites (project_id);
create index invites_email_idx on public.invites (email);
create index invites_invited_by_idx on public.invites (invited_by);
create index invites_accepted_by_idx on public.invites (accepted_by);

-- Housekeeping triggers --------------------------------------------------------

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger decisions_touch before update on public.decisions
  for each row execute function private.touch_updated_at();

create function private.knot_tied_at() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.state <> 'tied' then
    new.tied_at := null;
  elsif tg_op = 'INSERT' then
    new.tied_at := coalesce(new.tied_at, now());
  elsif old.state <> 'tied' then
    new.tied_at := now();
  end if;
  return new;
end;
$$;

create trigger knots_tied_at before insert or update on public.knots
  for each row execute function private.knot_tied_at();
