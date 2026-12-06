-- AI credits (Keller, Dec 5): each workspace gets a monthly pool of credits for Whyspace's own AI,
-- and everyone in it draws from it. A credit is one cent of what Claude costs, so the usage log
-- (ai_usage.cost_usd, written after every call) is already the meter: nothing new is counted.
--
-- 1. The plan. Free gets 300 credits a month for the workspace, Pro 600 for each member (the
--    owner and members; limited access draws from the pool and adds nothing to it). Pilot has no
--    limit, for a workspace Whyspace is tested in. Every workspace starts on Free. Nobody changes
--    the plan from the app until there's billing: it's set by hand in the SQL editor.
-- 2. Extra credits for one month, by hand: a row in ai_credit_grants.
-- 3. The room left. Used up to 90%: fine. From 90%: low. From 100%: out, and Bobbin's answers
--    pause (questions, replies in chats, Latest updates). From 125%: stopped, and the record
--    keeping pauses too (clash checks, logging from chats, context docs). The duet function asks
--    before every call, with the asker's sign-in (ai_room) or an AI tool's (connector_ai_room).
-- 4. What the app shows: the plan, the meter and the reset date for everyone in the workspace
--    (my_ai_credits), and who used how much for the owner only (ai_credits_by_person).
--
-- A month is a calendar month in UTC, and unused credits don't carry over.

-- The plan ---------------------------------------------------------------------------

alter table public.workspaces
  add column plan text not null default 'free' check (plan in ('free', 'pro', 'pilot'));
comment on column public.workspaces.plan is 'Free: 300 AI credits a month for the workspace. Pro: 600 a month for each member. Pilot: no limit, for a workspace Whyspace is tested in. Set by hand until there''s billing: the owner can''t change it.';

-- The owner still changes only the name and the AI switch. The plan joins what they can't.
create or replace function private.guard_workspace() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.owner_id is distinct from old.owner_id
          or new.id is distinct from old.id
          or new.created_at is distinct from old.created_at
          or new.plan is distinct from old.plan) then
    raise exception 'Only the workspace''s name and its AI switch can change here.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Extra credits ----------------------------------------------------------------------

create table public.ai_credit_grants (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  month date not null check (month = date_trunc('month', month)::date),
  credits integer not null check (credits > 0),
  note text,
  created_at timestamptz not null default now()
);
comment on table public.ai_credit_grants is 'Extra AI credits for one workspace for one month, on top of its plan. Added by hand in the SQL editor; nobody reads or writes it from the app.';
comment on column public.ai_credit_grants.month is 'The first day of the month the credits are for.';
create index ai_credit_grants_workspace_idx on public.ai_credit_grants (workspace_id, month);

alter table public.ai_credit_grants enable row level security;
revoke all on table public.ai_credit_grants from anon, authenticated;

-- The meter --------------------------------------------------------------------------

create function private.ai_month_start() returns timestamptz
language sql stable set search_path = ''
as $$
  select date_trunc('month', now() at time zone 'utc') at time zone 'utc'
$$;
comment on function private.ai_month_start() is 'When this month''s AI credits started: midnight UTC on the 1st.';

-- The one place the sizes live.
create function private.ai_allowance(p_workspace_id uuid) returns numeric
language sql stable security definer set search_path = ''
as $$
  select
    case w.plan
      when 'pilot' then null
      when 'pro' then 600 * (
        select count(*) from public.workspace_members m
        where m.workspace_id = w.id and m.left_at is null and not m.limited
      )
      else 300
    end
    + coalesce((
      select sum(g.credits) from public.ai_credit_grants g
      where g.workspace_id = w.id
        and g.month = (private.ai_month_start() at time zone 'utc')::date
    ), 0)
  from public.workspaces w
  where w.id = p_workspace_id
$$;
comment on function private.ai_allowance(uuid) is 'This month''s AI credits for a workspace: its plan''s, plus any extra for this month. Empty for no limit.';

create function private.ai_used(p_workspace_id uuid) returns numeric
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(u.cost_usd), 0) * 100
  from public.ai_usage u
  where u.workspace_id = p_workspace_id and u.created_at >= private.ai_month_start()
$$;
comment on function private.ai_used(uuid) is 'The AI credits a workspace used this month: what its calls to Claude cost, in cents.';

create function private.ai_room(p_workspace_id uuid) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_allowance numeric;
  v_used numeric;
begin
  if not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    return 'stopped';
  end if;
  v_allowance := private.ai_allowance(p_workspace_id);
  if v_allowance is null then
    return 'fine';
  end if;
  v_used := private.ai_used(p_workspace_id);
  if v_used >= v_allowance * 1.25 then
    return 'stopped';
  elsif v_used >= v_allowance then
    return 'out';
  elsif v_used >= v_allowance * 0.9 then
    return 'low';
  end if;
  return 'fine';
end;
$$;
comment on function private.ai_room(uuid) is 'How much of this month''s AI credits a workspace has left. fine: under 90% used. low: 90% or more. out: all of it, so Bobbin''s answers pause. stopped: 25% over, so the record keeping pauses too.';

grant execute on function private.ai_month_start() to authenticated, service_role;
grant execute on function private.ai_allowance(uuid) to authenticated, service_role;
grant execute on function private.ai_used(uuid) to authenticated, service_role;
grant execute on function private.ai_room(uuid) to authenticated, service_role;

-- What the duet function asks before each call ----------------------------------------

create function public.ai_room(p_workspace_id uuid) returns text
language plpgsql stable set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
begin
  if v_me is null or not private.in_workspace(p_workspace_id, v_me) then
    raise exception 'Only people in a workspace use its AI.' using errcode = '42501';
  end if;
  return private.ai_room(p_workspace_id);
end;
$$;
comment on function public.ai_room(uuid) is 'The duet function asks this with the asker''s sign-in before every call to Claude: fine, low, out or stopped.';
revoke all on function public.ai_room(uuid) from public, anon;
grant execute on function public.ai_room(uuid) to authenticated, service_role;

-- The same for a clash check an AI tool asked for, with the tool's token.
create function public.connector_ai_room(p_workspace_id uuid) returns text
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
begin
  select * into v_client, v_tool, v_me from private.connector_enter();
  if v_me is null or not private.in_workspace(p_workspace_id, v_me) then
    raise exception 'Only people in a workspace use its AI.' using errcode = '42501';
  end if;
  return private.ai_room(p_workspace_id);
end;
$$;
comment on function public.connector_ai_room(uuid) is 'The duet function asks this with an AI tool''s token before the clash check the tool asked for: fine, low, out or stopped.';
revoke all on function public.connector_ai_room(uuid) from public, anon;
grant execute on function public.connector_ai_room(uuid) to authenticated, service_role;

-- What the app shows -----------------------------------------------------------------

create function public.my_ai_credits()
returns table (workspace_id uuid, plan text, allowance numeric, used numeric, resets_on date, state text)
language sql stable set search_path = ''
as $$
  select
    w.id,
    w.plan,
    private.ai_allowance(w.id),
    round(private.ai_used(w.id), 2),
    ((private.ai_month_start() at time zone 'utc') + interval '1 month')::date,
    private.ai_room(w.id)
  from public.workspaces w
  join public.workspace_members m on m.workspace_id = w.id
  where m.profile_id = private.my_profile_id() and m.left_at is null
$$;
comment on function public.my_ai_credits() is 'For each workspace you''re in: its plan, this month''s AI credits (empty for no limit), how many are used, the day they reset (UTC) and the room left.';
revoke all on function public.my_ai_credits() from public, anon;
grant execute on function public.my_ai_credits() to authenticated, service_role;

create function public.ai_credits_by_person(p_workspace_id uuid)
returns table (profile_id uuid, used numeric)
language plpgsql stable set search_path = ''
as $$
begin
  if not private.is_workspace_owner(p_workspace_id) then
    raise exception 'Only the owner sees who used the AI credits.' using errcode = '42501';
  end if;
  return query
    select u.profile_id, round(sum(u.cost_usd) * 100, 2)
    from public.ai_usage u
    where u.workspace_id = p_workspace_id and u.created_at >= private.ai_month_start()
    group by u.profile_id
    order by 2 desc;
end;
$$;
comment on function public.ai_credits_by_person(uuid) is 'Who used how many of the workspace''s AI credits this month, most first. Only for the owner, who is the only one who reads the usage log.';
revoke all on function public.ai_credits_by_person(uuid) from public, anon;
grant execute on function public.ai_credits_by_person(uuid) to authenticated, service_role;
