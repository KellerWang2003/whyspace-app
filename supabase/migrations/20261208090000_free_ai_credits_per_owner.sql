-- Free AI credits per owner, with a daily cap (Keller, Dec 8 2026, from the engineering audit).
--
-- Anyone can create an account and up to 20 workspaces, and every Free workspace had its own 300
-- AI credits a month. So one account could use 6,000, and deleting a workspace and making a new
-- one started the count again. Three things change:
--
-- 1. Free credits are counted per owner. Every Free workspace someone owns draws from the same
--    300 a month, and what a workspace used still counts after it's deleted. Pro and Pilot are
--    counted as before.
-- 2. All Free workspaces together can use only so many credits a day (2,000 to start, which is
--    $20). Past that, Whyspace's AI says it's busy in Free workspaces until the next day (UTC).
--    It keeps a wave of made-up accounts from running up Claude's bill.
-- 3. One person can make only so many AI calls an hour (600 to start), on Free and Pro.
--
-- The two numbers live in one row of private.ai_limits, to change by hand in the SQL editor:
--   update private.ai_limits set free_credits_a_day = 5000;
--
-- "Busy" is an answer of its own from ai_room, beside fine, low, out and stopped. The duet Edge
-- Function answers it like Claude being out of reach, and the meter in Settings doesn't move.

create table private.ai_limits (
  only_row boolean primary key default true check (only_row),
  -- What all Free workspaces together may use in a day (UTC), in credits. One credit is one cent.
  free_credits_a_day integer not null default 2000 check (free_credits_a_day >= 0),
  -- How many AI calls one person may make in an hour, on Free and Pro.
  calls_an_hour_each integer not null default 600 check (calls_an_hour_each >= 0)
);
comment on table private.ai_limits is 'The limits that keep Whyspace''s AI from being run up: one row, changed by hand in the SQL editor.';
alter table private.ai_limits enable row level security;
revoke all on table private.ai_limits from public, anon, authenticated;
insert into private.ai_limits default values;

create index ai_usage_created_idx on public.ai_usage (created_at desc);
create index ai_usage_profile_time_idx on public.ai_usage (profile_id, created_at desc);

-- The credits a workspace has used this month. A Free workspace counts with its owner's other
-- Free workspaces, and with what its owner used in workspaces that have since been deleted.
create or replace function private.ai_used(p_workspace_id uuid) returns numeric
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_plan text;
  v_owner uuid;
  v_used numeric;
begin
  select w.plan, w.owner_id into v_plan, v_owner from public.workspaces w where w.id = p_workspace_id;
  if v_plan is distinct from 'free' then
    select coalesce(sum(u.cost_usd), 0) * 100 into v_used
    from public.ai_usage u
    where u.workspace_id = p_workspace_id and u.created_at >= private.ai_month_start();
    return v_used;
  end if;
  select coalesce(sum(u.cost_usd), 0) * 100 into v_used
  from public.ai_usage u
  where u.created_at >= private.ai_month_start()
    and (
      u.workspace_id in (
        select o.id from public.workspaces o where o.owner_id = v_owner and o.plan = 'free'
      )
      or (u.workspace_id is null and u.profile_id = v_owner)
    );
  return v_used;
end;
$$;
comment on function private.ai_used(uuid) is 'The AI credits a workspace has used this month. Free workspaces of one owner share the count, and a deleted workspace''s use stays in it.';

-- Whether Whyspace's AI is too busy for this person in this workspace right now: Free workspaces
-- have used the day's credits between them, or this person has made too many calls this hour.
create function private.ai_busy(p_workspace_id uuid, p_profile_id uuid) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_plan text;
  v_limits private.ai_limits;
begin
  select w.plan into v_plan from public.workspaces w where w.id = p_workspace_id;
  if v_plan is null or v_plan = 'pilot' then
    return false;
  end if;
  select * into v_limits from private.ai_limits l limit 1;
  if not found then
    return false;
  end if;
  if (
    select count(*) from public.ai_usage u
    where u.profile_id = p_profile_id and u.created_at > now() - interval '1 hour'
  ) >= v_limits.calls_an_hour_each then
    return true;
  end if;
  if v_plan = 'free' and (
    select coalesce(sum(u.cost_usd), 0) * 100
    from public.ai_usage u
    left join public.workspaces w on w.id = u.workspace_id
    where u.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'
      and (w.id is null or w.plan = 'free')
  ) >= v_limits.free_credits_a_day then
    return true;
  end if;
  return false;
end;
$$;
comment on function private.ai_busy(uuid, uuid) is 'Whether Whyspace''s AI is too busy for someone right now: Free workspaces used the day''s credits between them, or the person made too many calls this hour (private.ai_limits). Never on Pilot.';
grant execute on function private.ai_busy(uuid, uuid) to authenticated, service_role;

-- The room left, as the duet Edge Function asks before every call. New: busy.
create or replace function public.ai_room(p_workspace_id uuid) returns text
language plpgsql stable set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
begin
  if v_me is null or not private.in_workspace(p_workspace_id, v_me) then
    raise exception 'Only people in a workspace use its AI.' using errcode = '42501';
  end if;
  if private.ai_busy(p_workspace_id, v_me) then
    return 'busy';
  end if;
  return private.ai_room(p_workspace_id);
end;
$$;
comment on function public.ai_room(uuid) is 'How much of this month''s AI credits your workspace has left: fine, low (90% used), out (all used: answers pause) or stopped (25% over: the record keeping pauses too). Or busy: try again later. The duet Edge Function asks before every call.';

create or replace function public.connector_ai_room(p_workspace_id uuid) returns text
language plpgsql set search_path = ''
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
  if private.ai_busy(p_workspace_id, v_me) then
    return 'busy';
  end if;
  return private.ai_room(p_workspace_id);
end;
$$;

comment on column public.workspaces.plan is 'Free: 300 AI credits a month, shared by its owner''s Free workspaces. Pro: 600 a month for each member. Pilot: no limit, for a workspace Whyspace is tested in. Set by hand until there''s billing: the owner can''t change it.';
