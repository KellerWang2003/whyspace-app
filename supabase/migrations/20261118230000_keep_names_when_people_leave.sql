-- When someone leaves (Keller, Nov 18).
-- Leaving a workspace or a project takes your rows out of project_members. Until now that also
-- took you off everything those rows were the key for: knots you tied, meetings you went to,
-- decisions you made with a teammate, what you asked a teammate's Duet, notices you sent and
-- artifacts you own. Names went blank across the app, and a Duet's line about a teammate who
-- left named the Duet's owner instead. Keller picked: past work keeps the name of the person
-- who left, and open work lets them go.
-- * Kept: a tied knot's people, the host and guests of a meeting that's over, who decided a
--   decision with its author, the teammate in a Duet's line, who sent a notice and who owns an
--   artifact. These now point at the person's profile, which stays when they leave, instead of
--   at their place in the project. Anyone new on them is still someone in the project.
-- * Let go: knots that aren't tied and meetings that haven't ended. A tied knot that opens again,
--   or a meeting moved to a time that hasn't ended, lets go of the people who left too.
-- * What only the person who left could see still goes with them: their Duet's lines, notices
--   to them and what they were working on.
-- * Work whose person left can still be cleared: anyone in the project can cancel a meeting its
--   scheduler left, delete a knot its creator left, or remove an artifact when nobody who added
--   or owns it is still in the project.
-- * Deleting an account in Supabase takes that person out of every workspace, as being removed
--   does. A workspace they owned goes to the member with an account who joined it first, so
--   someone can still run it. With nobody like that, it stays as it is.
-- * A DM with someone who left stays, to read. Nobody writes in it anymore, except notes only
--   the writer sees.

-- Whether someone is in a project right now.
create function private.in_project(p_project_id uuid, p_profile_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.project_members m
    where m.project_id = p_project_id and m.profile_id = p_profile_id
  )
$$;

-- Past work points at the person, not at their place in the project --------------------

alter table public.knots
  drop constraint knots_assignee_fkey,
  add constraint knots_assignee_fkey
    foreign key (assignee_id) references public.profiles (id) on delete set null;

alter table public.knot_assignees
  drop constraint knot_assignees_member_fkey,
  add constraint knot_assignees_member_fkey
    foreign key (profile_id) references public.profiles (id) on delete cascade;

alter table public.meetings
  drop constraint meetings_host_fkey,
  add constraint meetings_host_fkey
    foreign key (host_id) references public.profiles (id) on delete set null;

alter table public.meeting_attendees
  drop constraint meeting_attendees_member_fkey,
  add constraint meeting_attendees_member_fkey
    foreign key (profile_id) references public.profiles (id) on delete cascade;

alter table public.decision_deciders
  drop constraint decision_deciders_member_fkey,
  add constraint decision_deciders_member_fkey
    foreign key (profile_id) references public.profiles (id) on delete cascade;

alter table public.duet_actions
  drop constraint duet_actions_teammate_fkey,
  add constraint duet_actions_teammate_fkey
    foreign key (teammate_id) references public.profiles (id) on delete set null;

alter table public.notices
  drop constraint notices_sender_fkey,
  add constraint notices_sender_fkey
    foreign key (sender_id) references public.profiles (id) on delete set null;

alter table public.artifacts
  drop constraint artifacts_owner_fkey,
  add constraint artifacts_owner_fkey
    foreign key (owner_id) references public.profiles (id) on delete set null;

-- Someone new on a piece of work is in its project, as the old keys made sure. The column to
-- check is the trigger's argument. A row that keeps the person it had is left alone, so past
-- work with someone who left can still change in other ways.
create function private.only_people_in_the_project() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_person uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
begin
  if v_person is null
     or (tg_op = 'UPDATE'
         and new.project_id is not distinct from old.project_id
         and v_person is not distinct from (to_jsonb(old) ->> tg_argv[0])::uuid) then
    return new;
  end if;
  if not private.in_project(new.project_id, v_person) then
    raise exception 'They''re not in this project.' using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger knots_people_in_project
  before insert or update of assignee_id, project_id on public.knots
  for each row execute function private.only_people_in_the_project('assignee_id');
create trigger knot_assignees_people_in_project
  before insert or update of profile_id, project_id on public.knot_assignees
  for each row execute function private.only_people_in_the_project('profile_id');
create trigger meetings_people_in_project
  before insert or update of host_id, project_id on public.meetings
  for each row execute function private.only_people_in_the_project('host_id');
create trigger meeting_attendees_people_in_project
  before insert or update of profile_id, project_id on public.meeting_attendees
  for each row execute function private.only_people_in_the_project('profile_id');
create trigger decision_deciders_people_in_project
  before insert or update of profile_id, project_id on public.decision_deciders
  for each row execute function private.only_people_in_the_project('profile_id');
create trigger duet_actions_people_in_project
  before insert or update of teammate_id, project_id on public.duet_actions
  for each row execute function private.only_people_in_the_project('teammate_id');
create trigger notices_people_in_project
  before insert or update of sender_id, project_id on public.notices
  for each row execute function private.only_people_in_the_project('sender_id');
create trigger artifacts_people_in_project
  before insert or update of owner_id, project_id on public.artifacts
  for each row execute function private.only_people_in_the_project('owner_id');

-- Open work lets go ----------------------------------------------------------------------

-- Leaving a project takes you off its knots that aren't tied and its meetings that haven't
-- ended. Not when the project or the person is going too: that takes everything with it.
create function private.let_go_of_open_work() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.projects p where p.id = old.project_id)
     or not exists (select 1 from public.profiles p where p.id = old.profile_id) then
    return old;
  end if;

  update public.knots k set assignee_id = null
  where k.project_id = old.project_id and k.assignee_id = old.profile_id and k.state <> 'tied';
  delete from public.knot_assignees a
  using public.knots k
  where k.id = a.knot_id and a.project_id = old.project_id and a.profile_id = old.profile_id
    and k.state <> 'tied';

  update public.meetings m set host_id = null
  where m.project_id = old.project_id and m.host_id = old.profile_id and m.ends_at > now();
  delete from public.meeting_attendees a
  using public.meetings m
  where m.id = a.meeting_id and a.project_id = old.project_id and a.profile_id = old.profile_id
    and m.ends_at > now();
  return old;
end;
$$;

create trigger project_members_let_go after delete on public.project_members
  for each row execute function private.let_go_of_open_work();

-- A tied knot that opens again lets go of the people who left.
create function private.reopened_knot_lets_go() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.state = 'tied' and new.state <> 'tied' then
    if new.assignee_id is not null and not private.in_project(new.project_id, new.assignee_id) then
      new.assignee_id := null;
    end if;
    delete from public.knot_assignees a
    where a.knot_id = new.id and not private.in_project(a.project_id, a.profile_id);
  end if;
  return new;
end;
$$;

create trigger knots_reopened_let_go before update of state on public.knots
  for each row execute function private.reopened_knot_lets_go();

-- A meeting that was over and moves to a time that hasn't ended lets go of the people who left.
create function private.moved_meeting_lets_go() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.ends_at <= now() and new.ends_at > now() then
    if new.host_id is not null and not private.in_project(new.project_id, new.host_id) then
      new.host_id := null;
    end if;
    delete from public.meeting_attendees a
    where a.meeting_id = new.id and not private.in_project(a.project_id, a.profile_id);
  end if;
  return new;
end;
$$;

create trigger meetings_moved_let_go before update of starts_at, ends_at on public.meetings
  for each row execute function private.moved_meeting_lets_go();

-- Work whose person left can still be cleared --------------------------------------------

alter policy "Schedulers cancel meetings" on public.meetings
  using (
    created_by = (select private.my_profile_id())
    or (private.is_project_member(project_id) and not private.in_project(project_id, created_by))
  );

alter policy "Creators delete knots" on public.knots
  using (
    created_by = private.my_profile_id()
    or (private.is_project_member(project_id) and not private.in_project(project_id, created_by))
  );

alter policy "Owners and adders remove artifacts" on public.artifacts
  using (
    added_by = (select private.my_profile_id())
    or owner_id = (select private.my_profile_id())
    or (
      private.is_project_member(project_id)
      and not private.in_project(project_id, added_by)
      and not private.in_project(project_id, owner_id)
    )
  );

-- An artifact's stored file goes with it, for the same people.
create or replace function private.can_remove_artifact(p_artifact_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.artifacts a
    where a.id = p_artifact_id
      and (
        a.added_by = private.my_profile_id()
        or a.owner_id = private.my_profile_id()
        or (
          private.is_project_member(a.project_id)
          and not private.in_project(a.project_id, a.added_by)
          and not private.in_project(a.project_id, a.owner_id)
        )
      )
  )
$$;

-- A deleted account leaves every workspace -------------------------------------------------

-- Deleting an account in Supabase keeps the profile, without the account (profiles.user_id
-- becomes null), so the names on past work stay. It takes them out of every workspace too.
-- A workspace they owned goes to the member with an account who joined it first, members
-- before people with limited access. With nobody like that, nobody could open it anyway, so
-- it stays as it is: if they create an account again with the same email, it's theirs again.
create function private.out_with_the_account() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_ws record;
  v_next uuid;
begin
  for v_ws in
    select w.id, w.owner_id
    from public.workspace_members m
    join public.workspaces w on w.id = m.workspace_id
    where m.profile_id = new.id and m.left_at is null
    order by w.id
    for update of w
  loop
    if v_ws.owner_id = new.id then
      v_next := null;
      select m.profile_id into v_next
      from public.workspace_members m
      join public.profiles p on p.id = m.profile_id
      where m.workspace_id = v_ws.id and m.left_at is null and m.profile_id <> new.id
        and p.user_id is not null
      order by m.limited, m.joined_at, p.created_at
      limit 1;
      if v_next is null then
        continue;
      end if;
      update public.workspaces set owner_id = v_next where id = v_ws.id;
    end if;
    perform private.take_out_of_workspace(v_ws.id, new.id);
  end loop;
  return new;
end;
$$;

create trigger profiles_out_with_the_account after update of user_id on public.profiles
  for each row when (old.user_id is not null and new.user_id is null)
  execute function private.out_with_the_account();

-- A DM with someone who left stays, to read ------------------------------------------------

-- Whether you can write in a chat you're in: any group, or a DM with someone you can still
-- chat with.
create function private.can_write_in(p_chat_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_chat_member(p_chat_id)
    and (
      private.chat_kind_of(p_chat_id) = 'group'
      or not exists (
        select 1 from public.chat_members m
        where m.chat_id = p_chat_id
          and m.profile_id <> private.my_profile_id()
          and not private.can_chat_with(private.chat_workspace(p_chat_id), m.profile_id)
      )
    )
$$;

-- A note only you see, like the one that says a decision was saved, still goes in.
alter policy "Members write as themselves" on public.chat_messages
  with check (
    author_id = (select private.my_profile_id())
    and (
      private.can_write_in(chat_id)
      or (only_for_author and private.is_chat_member(chat_id))
    )
  );
