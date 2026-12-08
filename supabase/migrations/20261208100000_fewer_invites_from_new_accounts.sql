-- Fewer invites from new accounts (Keller, Dec 8 2026, from the engineering audit).
--
-- An invite is an email Whyspace sends to an address the inviter types, with the inviter's name
-- and the workspace's name in it. Anyone can create an account, so a new account could send 40
-- emails a day to strangers, saying what it liked in those two names. Now an account sends at most
-- 15 invites a day in its first week, and 40 a day after that, as before. The workspace Edge
-- Function also keeps links out of the names it puts in an email.
--
-- Only the limit changes in the function below. The rest is as it was.

create or replace function private.create_workspace_invite(p_workspace_id uuid, p_email text, p_project_id uuid)
returns table (invite_id uuid, added boolean)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_person uuid;
  v_limited boolean;
  v_id uuid;
begin
  if v_me is null or not private.is_full_member(p_workspace_id) then
    raise exception 'Only members of this workspace can invite people to it.' using errcode = '42501';
  end if;
  if p_project_id is not null
     and private.project_workspace(p_project_id) is distinct from p_workspace_id then
    raise exception 'That project isn''t in this workspace.' using errcode = '42501';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 254 then
    raise exception '% doesn''t look like an email.', coalesce(nullif(left(v_email, 60), ''), 'That')
      using errcode = '22023';
  end if;

  -- Someone with an account who's already here needs no email.
  select p.id, m.limited into v_person, v_limited
  from public.profiles p
  join public.workspace_members m on m.profile_id = p.id
  where p.email = v_email and p.user_id is not null
    and m.workspace_id = p_workspace_id and m.left_at is null;
  if found then
    if not v_limited then
      raise exception '% is already in this workspace.', v_email using errcode = '23505';
    end if;
    if p_project_id is null then
      raise exception '% has limited access here. The owner can make them a member in Settings.', v_email
        using errcode = '23505';
    end if;
    if exists (
      select 1 from public.project_members m where m.project_id = p_project_id and m.profile_id = v_person
    ) then
      raise exception '% is already in this project.', v_email using errcode = '23505';
    end if;
    insert into public.project_members (project_id, profile_id) values (p_project_id, v_person);
    return query select null::uuid, true;
    return;
  end if;

  -- An invite to the whole workspace that's still waiting covers every project.
  if p_project_id is not null and exists (
    select 1 from public.invites i
    where i.workspace_id = p_workspace_id and i.email = v_email and i.project_id is null
      and i.accepted_at is null and i.expires_at > now()
  ) then
    raise exception '% is already invited to the whole workspace.', v_email using errcode = '23505';
  end if;

  -- Each invite is an email to someone, so there's a limit on how many go out: 40 a day, and 15
  -- a day in an account's first week.
  if (
    select count(*) from public.invites i
    where i.invited_by = v_me and i.created_at > now() - interval '1 day'
  ) >= (
    select case when p.created_at > now() - interval '7 days' then 15 else 40 end
    from public.profiles p where p.id = v_me
  ) then
    raise exception 'That''s a lot of invites for one day. Send more tomorrow.' using errcode = '54000';
  end if;
  if (
    select count(*) from public.invites i
    where i.workspace_id = p_workspace_id and i.email = v_email and i.created_at > now() - interval '1 day'
  ) >= 3 then
    raise exception '% was invited a few times today. Try again tomorrow.', v_email using errcode = '54000';
  end if;

  -- An earlier invite to the same place stops working. One to the whole workspace
  -- takes the place of every earlier invite, and invites to other projects wait
  -- together: using one of them uses them all (use_invite).
  update public.invites i set expires_at = now()
  where i.workspace_id = p_workspace_id and i.email = v_email
    and i.accepted_at is null and i.expires_at > now()
    and (p_project_id is null or i.project_id = p_project_id);

  -- The hash of a code nobody knows, until the server issues the real one.
  insert into public.invites (workspace_id, project_id, email, code_hash, invited_by)
  values (
    p_workspace_id, p_project_id, v_email,
    encode(sha256(extensions.gen_random_bytes(32)), 'hex'),
    v_me
  )
  returning id into v_id;
  return query select v_id, false;
end;
$$;
