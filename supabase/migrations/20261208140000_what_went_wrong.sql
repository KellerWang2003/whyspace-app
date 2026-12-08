-- What went wrong on people's screens (Keller, Dec 8 2026, from the engineering audit).
--
-- When a screen broke for someone, nobody at Whyspace knew: the error only went to that person's
-- own browser console. Now the app tells the database (lib/errors.ts): what broke, where in the
-- app, and in which app and browser. It is kept in Whyspace's own database, not sent to another
-- company, and nobody reads it through the app. To read it, in the SQL editor:
--
--   select at, kind, message, route, app from private.app_errors order by at desc limit 50;
--
-- A broken screen can throw over and over, so one person's app is heard 20 times an hour and
-- everyone's together 500 times a day; the rest is dropped without a word. A month is kept.

create table private.app_errors (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  -- Who was signed in. Empty once they're gone.
  profile_id uuid references public.profiles (id) on delete set null,
  -- screen: a page broke while drawing. window: something else threw. promise: something failed
  -- in the background and nothing caught it.
  kind text not null check (kind in ('screen', 'window', 'promise')),
  message text not null check (char_length(message) between 1 and 500),
  stack text check (stack is null or char_length(stack) <= 4000),
  -- The page's link with every id taken out, like #/p/:id/t/:id.
  route text check (route is null or char_length(route) <= 200),
  -- web or desktop, and the browser as it names itself.
  app text check (app is null or char_length(app) <= 300)
);
comment on table private.app_errors is 'What went wrong on people''s screens, as their app reported it (report_error). Read it in the SQL editor: nothing in the app shows it. A month is kept.';
create index app_errors_at_idx on private.app_errors (at desc);
create index app_errors_profile_idx on private.app_errors (profile_id, at desc);
alter table private.app_errors enable row level security;
revoke all on table private.app_errors from public, anon, authenticated;

create function private.report_error(p_kind text, p_message text, p_stack text, p_route text, p_app text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_message text := left(btrim(coalesce(p_message, '')), 500);
begin
  if v_me is null or v_message = '' or p_kind is null or p_kind not in ('screen', 'window', 'promise') then
    return;
  end if;
  if (
    select count(*) from private.app_errors e where e.profile_id = v_me and e.at > now() - interval '1 hour'
  ) >= 20 then
    return;
  end if;
  if (select count(*) from private.app_errors e where e.at > now() - interval '1 day') >= 500 then
    return;
  end if;
  delete from private.app_errors e where e.at < now() - interval '30 days';
  insert into private.app_errors (profile_id, kind, message, stack, route, app)
  values (
    v_me, p_kind, v_message,
    nullif(left(coalesce(p_stack, ''), 4000), ''),
    nullif(left(coalesce(p_route, ''), 200), ''),
    nullif(left(coalesce(p_app, ''), 300), '')
  );
end;
$$;
revoke all on function private.report_error(text, text, text, text, text) from public, anon;
grant execute on function private.report_error(text, text, text, text, text) to authenticated, service_role;

create function public.report_error(
  p_kind text,
  p_message text,
  p_stack text default null,
  p_route text default null,
  p_app text default null
) returns void
language sql volatile security invoker set search_path = ''
as $$
  select private.report_error(p_kind, p_message, p_stack, p_route, p_app)
$$;
comment on function public.report_error(text, text, text, text, text) is 'The app says a screen broke for the person signed in: what, where in the app, and in which app and browser. Kept in private.app_errors. It never answers and never fails.';
revoke all on function public.report_error(text, text, text, text, text) from public, anon;
grant execute on function public.report_error(text, text, text, text, text) to authenticated, service_role;
