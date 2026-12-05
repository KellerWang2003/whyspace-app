-- Which projects you're working in (Keller, Dec 5). A project is active for you while you work in
-- it, and for 2 hours after, then it's inactive again. Active projects in the nav reads it.
--
-- Working in a project is anything you do there: the app notes it while you're on one of the
-- project's pages (touch_project), and the connector notes it each time one of your AI tools
-- reads or saves something in it (connector_touch_project). Each of your projects keeps only the
-- last time and where it came from, never what you did.
--
-- Only you see your own times. The 2 hours live in the app, so this keeps no state of its own.

create table public.project_work (
  project_id uuid not null references public.projects (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  last_at timestamptz not null default now(),
  tool text check (tool is null or char_length(btrim(tool)) between 1 and 40),
  primary key (project_id, profile_id),
  constraint project_work_member_fkey foreign key (project_id, profile_id)
    references public.project_members (project_id, profile_id) on delete cascade
);
comment on table public.project_work is 'The last time each person worked in each of their projects, in the app or through an AI tool. Only they read it, and only the two functions below write it.';
comment on column public.project_work.tool is 'The AI tool it came from, like Claude. Empty for the app.';
create index project_work_profile_idx on public.project_work (profile_id, last_at desc);

alter table public.project_work enable row level security;
revoke all on table public.project_work from anon, authenticated;
grant select on table public.project_work to authenticated;

create policy "You see when you last worked in your projects" on public.project_work
  for select to authenticated
  using (profile_id = (select private.my_profile_id()));

-- The one place a time is written. Writes at most once a minute for each project and person, so
-- clicking around doesn't write on every click.
create function private.note_work(p_project_id uuid, p_profile_id uuid, p_tool text)
returns void
language sql volatile security definer set search_path = ''
as $$
  insert into public.project_work as w (project_id, profile_id, last_at, tool)
  select p_project_id, p_profile_id, now(), nullif(left(btrim(coalesce(p_tool, '')), 40), '')
  where private.in_project(p_project_id, p_profile_id)
  on conflict (project_id, profile_id) do update
    set last_at = excluded.last_at, tool = excluded.tool
    where w.last_at < now() - interval '1 minute'
       or w.tool is distinct from excluded.tool
$$;
comment on function private.note_work(uuid, uuid, text) is 'Notes that someone worked in one of their projects just now. Does nothing for a project they aren''t in.';
revoke all on function private.note_work(uuid, uuid, text) from public, anon;
-- Like every helper here: the private schema isn't reachable through the API.
grant execute on function private.note_work(uuid, uuid, text) to authenticated, service_role;

-- The app: you're on one of the project's pages.
create function public.touch_project(p_project_id uuid) returns void
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_me uuid := (select private.my_profile_id());
begin
  if v_me is null then
    raise exception 'Sign in to Whyspace first.' using errcode = '42501';
  end if;
  perform private.note_work(p_project_id, v_me, null);
end;
$$;
comment on function public.touch_project(uuid) is 'The app notes that you''re working in a project you''re in. Nothing for one you aren''t in.';
revoke all on function public.touch_project(uuid) from public, anon;
grant execute on function public.touch_project(uuid) to authenticated, service_role;

-- The connector: one of your AI tools read or saved something in a project.
create function public.connector_touch_project(p_project_id uuid) returns void
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_tool text;
  v_me uuid;
begin
  select o_tool, o_profile into v_tool, v_me from private.connector_enter();
  perform private.note_work(p_project_id, v_me, v_tool);
end;
$$;
comment on function public.connector_touch_project(uuid) is 'The connector notes that the member''s AI tool worked in a project, with the tool''s name. Nothing for a project they aren''t in.';
revoke all on function public.connector_touch_project(uuid) from public, anon;
grant execute on function public.connector_touch_project(uuid) to authenticated, service_role;
