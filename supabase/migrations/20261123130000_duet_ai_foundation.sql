-- What every AI feature of Whyspace's own shares in the database: the owner's AI switch and the
-- usage log. Whyspace's AI is the Duet's, and it runs in one place: the `duet` Edge Function, which
-- holds the Claude key and reads the record as the person asking. That function has no secret key
-- for the database, so everything here works with a member's own sign-in.
--
-- 1. The AI switch. The owner can turn Whyspace's AI off for the whole workspace. It's on by
--    default. Every AI job reads it before it asks Claude anything.
-- 2. The usage log. Every call to Claude leaves one row: which job, which model, which version of
--    the prompt, how many tokens and what it cost. Nothing is capped yet; the log is there so a
--    bad answer can be traced and a budget is quick to add. Only the workspace's owner reads it.

-- The AI switch -----------------------------------------------------------------------

alter table public.workspaces
  add column ai_on boolean not null default true;
comment on column public.workspaces.ai_on is 'Whether Whyspace''s own AI runs in this workspace: Duets answer with Claude, made by Anthropic. Only the owner changes it. On by default. AI tools people connect (Claude, ChatGPT) are their own and don''t depend on it.';

-- The owner's rule on workspaces let them rename it. It now covers the switch too, so it's named
-- for both. Members still change nothing: the rule is the same, only its name is new.
alter policy "The owner renames the workspace" on public.workspaces
  rename to "The owner changes the workspace";

-- The guard keeps saying what can change here: the name, and now the switch.
create or replace function private.guard_workspace() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.owner_id is distinct from old.owner_id
          or new.id is distinct from old.id
          or new.created_at is distinct from old.created_at) then
    raise exception 'Only the workspace''s name and its AI switch can change here.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create function private.ai_on(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select w.ai_on from public.workspaces w where w.id = p_workspace_id), false)
$$;
comment on function private.ai_on(uuid) is 'Whether Whyspace''s AI is on for this workspace. False for a workspace that isn''t there.';

-- The usage log -----------------------------------------------------------------------

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete set null,
  profile_id uuid references public.profiles (id) on delete set null,
  run_id uuid not null default gen_random_uuid(),
  job text not null check (job ~ '^[a-z][a-z0-9-]{0,39}$'),
  model text not null check (char_length(model) between 1 and 80),
  prompt_version text not null check (char_length(prompt_version) between 1 and 80),
  input_tokens integer not null default 0 check (input_tokens between 0 and 100000000),
  cache_write_tokens integer not null default 0 check (cache_write_tokens between 0 and 100000000),
  cache_read_tokens integer not null default 0 check (cache_read_tokens between 0 and 100000000),
  output_tokens integer not null default 0 check (output_tokens between 0 and 100000000),
  requests integer not null default 1 check (requests between 0 and 1000),
  cost_usd numeric(12, 6) not null default 0 check (cost_usd between 0 and 10000),
  outcome text not null default 'end' check (outcome in ('end', 'cut', 'refused', 'failed')),
  created_at timestamptz not null default now()
);
comment on table public.ai_usage is 'One row for every call Whyspace''s AI makes to Claude: the job, the model, the version of the prompt, the tokens and the cost. Written only by the duet Edge Function, through log_ai_usage. Kept when its workspace or person is gone, since the cost was still paid.';
comment on column public.ai_usage.profile_id is 'The person the call was made for: who asked, or whose decision was checked.';
comment on column public.ai_usage.run_id is 'Groups the calls of one piece of work, like the two steps of one clash check. A call on its own gets its own.';
comment on column public.ai_usage.job is 'Which AI job called, like ask.';
comment on column public.ai_usage.prompt_version is 'The house rules'' version and the job''s prompt version, like house-1+ask-1.';
comment on column public.ai_usage.input_tokens is 'Tokens read at full price. Tokens written to and read from Claude''s cache are counted beside it.';
comment on column public.ai_usage.output_tokens is 'Tokens Claude wrote, its thinking included.';
comment on column public.ai_usage.requests is 'How many requests the call took: more than one when Claude opened a doc before it answered.';
comment on column public.ai_usage.cost_usd is 'What the call cost in US dollars, at the prices in the duet function''s shared Claude file.';
comment on column public.ai_usage.outcome is 'end: Claude finished. cut: it ran out of room. refused: it declined. failed: the request didn''t go through.';

create index ai_usage_workspace_idx on public.ai_usage (workspace_id, created_at desc);
create index ai_usage_profile_idx on public.ai_usage (profile_id);
create index ai_usage_run_idx on public.ai_usage (run_id);

alter table public.ai_usage enable row level security;
revoke insert, update, delete, truncate on table public.ai_usage from anon, authenticated;

create policy "The owner sees the workspace's AI use" on public.ai_usage
  for select to authenticated using (private.is_workspace_owner(workspace_id));

-- The one way a row gets in. Other server code with a member in hand calls this: the connector's
-- own functions do, for the checks they run with an AI tool's token.
create function private.log_ai_usage(
  p_workspace_id uuid,
  p_profile_id uuid,
  p_job text,
  p_model text,
  p_prompt_version text,
  p_input_tokens integer,
  p_cache_write_tokens integer,
  p_cache_read_tokens integer,
  p_output_tokens integer,
  p_requests integer,
  p_cost_usd numeric,
  p_outcome text,
  p_run_id uuid
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_profile_id is null or not private.in_workspace(p_workspace_id, p_profile_id) then
    raise exception 'Only people in a workspace use its AI.' using errcode = '42501';
  end if;
  insert into public.ai_usage (
    workspace_id, profile_id, run_id, job, model, prompt_version,
    input_tokens, cache_write_tokens, cache_read_tokens, output_tokens, requests, cost_usd, outcome
  ) values (
    p_workspace_id, p_profile_id, coalesce(p_run_id, gen_random_uuid()), p_job, p_model, p_prompt_version,
    coalesce(p_input_tokens, 0), coalesce(p_cache_write_tokens, 0), coalesce(p_cache_read_tokens, 0),
    coalesce(p_output_tokens, 0), coalesce(p_requests, 1), coalesce(p_cost_usd, 0), coalesce(p_outcome, 'end')
  ) returning id into v_id;
  return v_id;
end;
$$;
comment on function private.log_ai_usage(uuid, uuid, text, text, text, integer, integer, integer, integer, integer, numeric, text, uuid) is 'Adds one row to the usage log for a person in a workspace, and answers its id.';

-- What the duet function calls with the asker's own sign-in. The row is always under the caller's
-- own name, so the most a member could do by calling it themselves is pad their own numbers.
create function public.log_ai_usage(
  p_workspace_id uuid,
  p_job text,
  p_model text,
  p_prompt_version text,
  p_input_tokens integer default 0,
  p_cache_write_tokens integer default 0,
  p_cache_read_tokens integer default 0,
  p_output_tokens integer default 0,
  p_requests integer default 1,
  p_cost_usd numeric default 0,
  p_outcome text default 'end',
  p_run_id uuid default null
) returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  return private.log_ai_usage(
    p_workspace_id, v_me, p_job, p_model, p_prompt_version,
    p_input_tokens, p_cache_write_tokens, p_cache_read_tokens, p_output_tokens,
    p_requests, p_cost_usd, p_outcome, p_run_id
  );
end;
$$;
comment on function public.log_ai_usage(uuid, text, text, text, integer, integer, integer, integer, integer, numeric, text, uuid) is 'The duet Edge Function logs one call to Claude, made for the person signed in. Answers the row''s id.';

revoke all on function public.log_ai_usage(uuid, text, text, text, integer, integer, integer, integer, integer, numeric, text, uuid) from public, anon;
grant execute on function public.log_ai_usage(uuid, text, text, text, integer, integer, integer, integer, integer, numeric, text, uuid) to authenticated, service_role;

grant execute on all functions in schema private to authenticated, service_role;
