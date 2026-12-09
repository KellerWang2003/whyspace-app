-- Clash emails, built and kept off (Keller, Dec 8 2026, UX audit fix 8: "we need to figure out some
-- problem with the clashes first. We can build it and we'll turn it on later").
--
-- Settings › Notifications offers a Clashes email, and nothing sent one. Now, when a clash becomes
-- one both people see (Whyspace records it at once for a decision made in Whyspace, and once the
-- person whose AI tool logged a decision keeps theirs or asks why), the person whose decision it goes
-- against is owed one email: "Keller's decision may go against yours", with Open the decision. It
-- waits ten minutes, and goes only if they still haven't seen the clash in Whyspace, it's still open,
-- they're still in the project and they still get Clashes emails. One a day old is dropped.
--
-- Every open app asks whether one is due in its person's projects (clash_emails_waiting), and when one
-- is, asks the clash-emails Edge Function, which sends what's due through Resend. Only the function
-- reads what's owed and marks it sent (clash_emails_claim, clash_email_sent, with the secret key).
--
-- OFF until Keller says so: private.email_switches.clashes is false, so nothing is owed, nothing is
-- due and the app never asks the function. To turn clash emails on, deploy the clash-emails function,
-- then run:
--   update private.email_switches set clashes = true;
-- Turning it off again stops any that are waiting. Nothing here changes a table, rule or function
-- that was there before: it adds a trigger on clashes that never stands in the way of one.

-- The switch ---------------------------------------------------------------------------------------

create table private.email_switches (
  only_row boolean primary key default true check (only_row),
  -- Clash emails. Off until Keller turns them on.
  clashes boolean not null default false
);
comment on table private.email_switches is 'Which of Whyspace''s own emails are on: one row, changed by hand in the SQL editor.';
alter table private.email_switches enable row level security;
revoke all on table private.email_switches from public, anon, authenticated;
insert into private.email_switches default values;

create function private.clash_emails_on() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select s.clashes from private.email_switches s where s.only_row), false)
$$;
comment on function private.clash_emails_on() is 'Whether clash emails are on (private.email_switches).';
revoke all on function private.clash_emails_on() from public, anon, authenticated;

-- What's owed --------------------------------------------------------------------------------------

create table private.clash_emails (
  clash_id uuid primary key references public.clashes (id) on delete cascade,
  to_profile uuid not null references public.profiles (id) on delete cascade,
  owed_at timestamptz not null default now(),
  sending_until timestamptz,
  tries integer not null default 0 check (tries >= 0),
  outcome text check (outcome in ('sent', 'seen', 'settled', 'off', 'left', 'no_address', 'late', 'failed')),
  done_at timestamptz
);
comment on table private.clash_emails is 'The clash emails Whyspace owes: one for each clash both people see, to the person whose decision it goes against, and what became of it. Only the clash-emails Edge Function reads it, through clash_emails_claim.';
comment on column private.clash_emails.sending_until is 'The function is sending it until then, so two asks never send it twice.';
comment on column private.clash_emails.outcome is 'sent; seen: they saw the clash in Whyspace first; settled: it closed, or went back to being held; off: they turned Clashes emails off; left: they''re no longer in the project; no_address: no account email; late: a day passed; failed: Resend took none of three tries. Empty while it waits.';
create index clash_emails_waiting_idx on private.clash_emails (owed_at) where outcome is null;
create index clash_emails_to_idx on private.clash_emails (to_profile);
alter table private.clash_emails enable row level security;
revoke all on table private.clash_emails from public, anon, authenticated;

-- A clash becomes one both people see: recorded open and not held, or let go of by its person.
-- One email for each clash, to whoever decided what it goes against, unless that's the same person.
-- A clash found again on new words is one both people see anew, so it's owed anew once the last one
-- was done with.
create function private.clash_email_owed() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_mine uuid;
  v_theirs uuid;
begin
  if new.state <> 'open' or new.held then
    return null;
  end if;
  if tg_op = 'UPDATE' and old.state = 'open' and not old.held then
    return null;
  end if;
  if not private.clash_emails_on() then
    return null;
  end if;
  select d.author_id into v_mine from public.decisions d where d.id = new.decision_id;
  select d.author_id into v_theirs from public.decisions d where d.id = new.clashes_with_id;
  if v_theirs is null or v_theirs is not distinct from v_mine then
    return null;
  end if;
  insert into private.clash_emails (clash_id, to_profile) values (new.id, v_theirs)
  on conflict (clash_id) do update
  set to_profile = excluded.to_profile, owed_at = now(), sending_until = null, tries = 0,
      outcome = null, done_at = null
  where private.clash_emails.outcome is not null;
  return null;
exception when others then
  -- An email never stands in the way of a clash.
  raise warning 'No clash email for %: %', new.id, sqlerrm;
  return null;
end;
$$;
revoke all on function private.clash_email_owed() from public, anon, authenticated;

create trigger clashes_email_owed after insert or update of state, held on public.clashes
  for each row execute function private.clash_email_owed();

-- Whether one is due ------------------------------------------------------------------------------
-- For the app: how many clash emails are due in your projects, so it only asks the function when
-- there's something to send. Always 0 while clash emails are off.

create function private.clash_emails_waiting() returns integer
language sql stable security definer set search_path = ''
as $$
  select case when not private.clash_emails_on() then 0 else (
    select count(*)::integer
    from private.clash_emails e
    join public.clashes c on c.id = e.clash_id
    where e.outcome is null
      and e.owed_at <= now() - interval '10 minutes'
      and (e.sending_until is null or e.sending_until < now())
      and private.is_project_member(c.project_id)
  ) end
$$;
revoke all on function private.clash_emails_waiting() from public, anon;
grant execute on function private.clash_emails_waiting() to authenticated, service_role;

create function public.clash_emails_waiting() returns integer
language sql stable set search_path = ''
as $$
  select private.clash_emails_waiting()
$$;
comment on function public.clash_emails_waiting() is 'How many clash emails are due in your projects. The app asks the clash-emails Edge Function to send them only when there are some. Always 0 while clash emails are off.';
revoke all on function public.clash_emails_waiting() from public, anon;
grant execute on function public.clash_emails_waiting() to authenticated, service_role;

-- Sending -----------------------------------------------------------------------------------------
-- Only the clash-emails function calls these, with the secret key.

-- Closes what no longer needs an email, then holds up to p_limit due ones for two minutes and
-- answers what each says.
create function private.clash_emails_claim(p_limit integer) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_out jsonb;
begin
  if not private.clash_emails_on() then
    return '[]'::jsonb;
  end if;

  update private.clash_emails e set outcome = 'late', done_at = now()
  where e.outcome is null and e.owed_at <= now() - interval '1 day';

  update private.clash_emails e set outcome = 'settled', done_at = now()
  from public.clashes c
  where e.outcome is null and c.id = e.clash_id and (c.state <> 'open' or c.held);

  update private.clash_emails e set outcome = 'seen', done_at = now()
  where e.outcome is null
    and exists (select 1 from public.clash_views v where v.clash_id = e.clash_id and v.profile_id = e.to_profile);

  update private.clash_emails e set outcome = 'left', done_at = now()
  from public.clashes c
  where e.outcome is null and c.id = e.clash_id
    and not exists (select 1 from public.project_members m where m.project_id = c.project_id and m.profile_id = e.to_profile);

  update private.clash_emails e set outcome = 'off', done_at = now()
  where e.outcome is null
    and exists (select 1 from public.member_settings s where s.profile_id = e.to_profile and not s.email_clashes);

  update private.clash_emails e set outcome = 'no_address', done_at = now()
  where e.outcome is null
    and not exists (
      select 1 from public.profiles p join auth.users u on u.id = p.user_id
      where p.id = e.to_profile and nullif(btrim(u.email), '') is not null
    );

  with due as (
    select e.clash_id
    from private.clash_emails e
    where e.outcome is null
      and e.owed_at <= now() - interval '10 minutes'
      and (e.sending_until is null or e.sending_until < now())
    order by e.owed_at
    limit greatest(least(coalesce(p_limit, 10), 50), 1)
    for update skip locked
  ),
  held as (
    update private.clash_emails e
    set sending_until = now() + interval '2 minutes', tries = e.tries + 1
    from due
    where e.clash_id = due.clash_id
    returning e.clash_id, e.to_profile, e.owed_at
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'clash_id', h.clash_id,
           'owed_at', h.owed_at,
           'to', lower(btrim(u.email)),
           'by', mine_by.name,
           'mine', mine.title,
           'theirs', theirs.title,
           'project', p.name,
           'project_id', c.project_id,
           'decision_id', c.decision_id
         ) order by h.clash_id), '[]'::jsonb)
  into v_out
  from held h
  join public.clashes c on c.id = h.clash_id
  join public.decisions mine on mine.id = c.decision_id
  join public.decisions theirs on theirs.id = c.clashes_with_id
  join public.projects p on p.id = c.project_id
  join public.profiles them on them.id = h.to_profile
  join auth.users u on u.id = them.user_id
  left join public.profiles mine_by on mine_by.id = mine.author_id;

  return v_out;
end;
$$;
comment on function private.clash_emails_claim(integer) is 'For the clash-emails function: closes the clash emails that no longer need sending, then holds up to p_limit due ones for two minutes and answers who each goes to and what it says.';
revoke all on function private.clash_emails_claim(integer) from public, anon, authenticated;

-- What became of one: sent, or tried again on the next ask, up to three tries.
create function private.clash_email_sent(p_clash_id uuid, p_sent boolean) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_sent then
    update private.clash_emails set outcome = 'sent', done_at = now(), sending_until = null
    where clash_id = p_clash_id and outcome is null;
  else
    update private.clash_emails
    set sending_until = null,
        outcome = case when tries >= 3 then 'failed' end,
        done_at = case when tries >= 3 then now() end
    where clash_id = p_clash_id and outcome is null;
  end if;
end;
$$;
comment on function private.clash_email_sent(uuid, boolean) is 'For the clash-emails function: marks a clash email sent, or lets it be tried again on the next ask, up to three tries.';
revoke all on function private.clash_email_sent(uuid, boolean) from public, anon, authenticated;

create function public.clash_emails_claim(p_limit integer default 10) returns jsonb
language sql volatile set search_path = ''
as $$
  select private.clash_emails_claim(p_limit)
$$;
comment on function public.clash_emails_claim(integer) is 'The clash emails that are due, held for two minutes while they''re sent. Only the clash-emails Edge Function asks, with the secret key.';
revoke all on function public.clash_emails_claim(integer) from public, anon, authenticated;
grant execute on function public.clash_emails_claim(integer) to service_role;

create function public.clash_email_sent(p_clash_id uuid, p_sent boolean) returns void
language sql volatile set search_path = ''
as $$
  select private.clash_email_sent(p_clash_id, p_sent)
$$;
comment on function public.clash_email_sent(uuid, boolean) is 'Marks a clash email sent, or lets it be tried again. Only the clash-emails Edge Function asks, with the secret key.';
revoke all on function public.clash_email_sent(uuid, boolean) from public, anon, authenticated;
grant execute on function public.clash_email_sent(uuid, boolean) to service_role;
grant execute on function private.clash_emails_claim(integer) to service_role;
grant execute on function private.clash_email_sent(uuid, boolean) to service_role;
