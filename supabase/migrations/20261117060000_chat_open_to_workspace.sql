-- Chat is open within a workspace (Keller, Nov 16 and 17).
-- Who you could chat with followed your projects: only the people you share one with. Chat
-- doesn't follow projects anymore. You can DM anyone you can see in a workspace, start a group
-- with them, or add them to one.
-- * A member sees everyone in the workspace, so a member chats with anyone in it, whether or
--   not it has a project yet.
-- * With limited access you see the members, the people in your projects and the people you're
--   in a chat with, so those are who you chat with. Nobody is looked up by email.
-- * Once you're in a chat with someone, you see who they are.
-- * What's inside a project doesn't change. A decision's card on a message and a chat's linked
--   threads still show only to the people in that project.

-- Whether someone is in a chat with you, or wrote in one of your chats: in the
-- workspace given, or in any of yours. A chat only counts while you're in its workspace.
create function private.shares_chat_with(p_profile_id uuid, p_workspace_id uuid default null)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.chat_members mine
    join public.chats c on c.id = mine.chat_id
    where mine.profile_id = private.my_profile_id()
      and (p_workspace_id is null or c.workspace_id = p_workspace_id)
      and private.is_workspace_member(c.workspace_id)
      and (
        exists (
          select 1 from public.chat_members theirs
          where theirs.chat_id = c.id and theirs.profile_id = p_profile_id
        )
        or exists (
          select 1 from public.chat_messages said
          where said.chat_id = c.id and said.author_id = p_profile_id and not said.only_for_author
        )
      )
  )
$$;

-- With limited access you also see the people you're in a chat with: that they're
-- in the workspace, their name and their photo.
alter policy "See who is in your workspace" on public.workspace_members
  using (
    private.is_workspace_member(workspace_id)
    and (
      not limited
      or profile_id = (select private.my_profile_id())
      or private.is_full_member(workspace_id)
      or private.shares_project_in(workspace_id, profile_id)
      or private.was_in_my_project(profile_id, workspace_id)
      or private.shares_chat_with(profile_id, workspace_id)
    )
  );

alter policy "See yourself and the people you work with" on public.profiles
  using (
    user_id = (select auth.uid())
    or private.shares_project_with(id)
    or private.shares_workspace_with(id)
    or private.was_in_my_project(id)
    or private.shares_chat_with(id)
  );

alter policy "See photos of people you work with" on storage.objects
  using (
    bucket_id = 'avatars'
    and (
      private.try_uuid((storage.foldername(name))[1]) = (select private.my_profile_id())
      or private.shares_project_with(private.try_uuid((storage.foldername(name))[1]))
      or private.shares_workspace_with(private.try_uuid((storage.foldername(name))[1]))
      or private.was_in_my_project(private.try_uuid((storage.foldername(name))[1]))
      or private.shares_chat_with(private.try_uuid((storage.foldername(name))[1]))
    )
  );

-- Whether you can chat with someone in a workspace: they're in it now, and you can see that
-- they are. It asks what "See who is in your workspace" asks, so whoever a workspace lists
-- for you is someone you can chat with there.
create function private.can_chat_with(p_workspace_id uuid, p_profile_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id
      and m.profile_id = p_profile_id
      and m.left_at is null
      and private.is_workspace_member(p_workspace_id)
      and (
        not m.limited
        or private.is_full_member(p_workspace_id)
        or private.shares_project_in(p_workspace_id, p_profile_id)
        or private.was_in_my_project(p_profile_id, p_workspace_id)
        or private.shares_chat_with(p_profile_id, p_workspace_id)
      )
  )
$$;

-- Anyone in a group adds anyone they can chat with in its workspace.
alter policy "Members add people they work with to groups" on public.chat_members
  with check (
    private.is_chat_member(chat_id)
    and private.chat_kind_of(chat_id) = 'group'
    and private.can_chat_with(private.chat_workspace(chat_id), profile_id)
  );

-- Start a chat in a workspace with anyone you can chat with there: one person and no name is
-- your DM with them there (made once); anything else is a new group. Without a workspace it's
-- the one the linked threads are in, or your only one.
create or replace function private.start_chat(p_people uuid[], p_name text, p_thread_ids uuid[], p_workspace_id uuid)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_ws uuid := p_workspace_id;
  v_mine uuid[];
  v_others uuid[];
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_person uuid;
  v_thread uuid;
  v_id uuid;
begin
  if v_me is null then
    raise exception 'Sign in to start a chat.' using errcode = '42501';
  end if;

  if v_ws is null and coalesce(cardinality(p_thread_ids), 0) > 0 then
    v_ws := private.project_workspace(private.thread_project(p_thread_ids[1]));
  end if;
  if v_ws is null then
    select array_agg(m.workspace_id) into v_mine
    from public.workspace_members m where m.profile_id = v_me and m.left_at is null;
    if coalesce(cardinality(v_mine), 0) <> 1 then
      raise exception 'Say which workspace this chat is in.' using errcode = '22023';
    end if;
    v_ws := v_mine[1];
  end if;
  if not private.is_workspace_member(v_ws) then
    raise exception 'You''re not in this workspace.' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct x), '{}') into v_others
  from unnest(coalesce(p_people, '{}'::uuid[])) as x
  where x is not null and x <> v_me;

  if cardinality(v_others) = 0 then
    raise exception 'Pick at least one person.' using errcode = '22023';
  end if;

  -- The same sentence for someone outside the workspace and for someone in it you can't see,
  -- so it never says who is in a workspace.
  foreach v_person in array v_others loop
    if not private.can_chat_with(v_ws, v_person) then
      raise exception 'You can only chat with people in this workspace.' using errcode = '42501';
    end if;
  end loop;

  foreach v_thread in array coalesce(p_thread_ids, '{}'::uuid[]) loop
    if not private.is_project_member(private.thread_project(v_thread))
       or private.project_workspace(private.thread_project(v_thread)) is distinct from v_ws then
      raise exception 'You can only link threads from your projects.' using errcode = '42501';
    end if;
  end loop;

  if cardinality(v_others) = 1 and v_name is null then
    select c.id into v_id
    from public.chats c
    where c.kind = 'dm'
      and c.workspace_id = v_ws
      and exists (select 1 from public.chat_members m where m.chat_id = c.id and m.profile_id = v_me)
      and exists (select 1 from public.chat_members m where m.chat_id = c.id and m.profile_id = v_others[1])
    limit 1;

    if v_id is null then
      insert into public.chats (kind, created_by, workspace_id) values ('dm', v_me, v_ws) returning id into v_id;
      insert into public.chat_members (chat_id, profile_id) values (v_id, v_me), (v_id, v_others[1]);
    end if;
  else
    if v_name is null then
      select left(string_agg(split_part(p.name, ' ', 1), ', ' order by p.name), 80) into v_name
      from public.profiles p where p.id = any (v_others);
    end if;
    insert into public.chats (kind, name, created_by, workspace_id)
    values ('group', v_name, v_me, v_ws) returning id into v_id;
    insert into public.chat_members (chat_id, profile_id)
    select v_id, x from unnest(array_append(v_others, v_me)) as x;
  end if;

  insert into public.chat_threads (chat_id, thread_id)
  select v_id, t from unnest(coalesce(p_thread_ids, '{}'::uuid[])) as t
  on conflict do nothing;

  return v_id;
end;
$$;

-- Who can call what --------------------------------------------------------------------

grant execute on all functions in schema private to authenticated, service_role;
