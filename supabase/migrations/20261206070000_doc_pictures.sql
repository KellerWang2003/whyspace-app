-- Pictures in docs (Keller, Dec 6 2026).
-- A doc an AI tool saves can carry pictures: a chart it drew, a screenshot, or a picture
-- from the web. The connector stores each one in Whyspace, beside the project, and the
-- doc's text points at it as pictures/<project id>/<sha256>.<ext>, so the app shows the stored copy
-- and never loads a picture from another site.
--
-- * doc-pictures: a private store. Path: <project id>/<sha256 of the bytes>.<ext>. The
--   same picture saved twice is the same file. Everyone in the project sees its pictures,
--   through signed links, like every other file.
-- * An AI tool's token is nobody outside the connector's functions (connector_for_ai_tools),
--   and that holds for the store too. So the connector first asks
--   connector_reserve_pictures, which checks the tool and the project like every connector
--   function, and notes the exact paths it may write for ten minutes. The store lets that
--   tool, for that member, add those files and nothing else.
-- * Nothing is ever replaced or removed here: a file's name is its content.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('doc-pictures', 'doc-pictures', false, 5242880,
    array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml']);

-- The paths a connected AI tool may write, for a few minutes ------------------------------

create table private.picture_uploads (
  path text primary key check (path ~ '^[0-9a-f-]{36}/[0-9a-f]{64}\.(png|jpg|webp|gif|svg)$'),
  user_id uuid not null,
  client_id uuid not null,
  reserved_at timestamptz not null default now(),
  expires_at timestamptz not null
);
comment on table private.picture_uploads is 'The doc pictures a connected AI tool may add to the doc-pictures store: one path each, for its member and that tool, until expires_at. Written by connector_reserve_pictures, read by the store''s rule.';
revoke all on table private.picture_uploads from public, anon, authenticated;

create function private.may_add_picture(p_path text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from private.picture_uploads u
    where u.path = p_path
      and u.user_id = (select auth.uid())
      and u.client_id = private.tool_client()
      and u.expires_at > now()
  )
$$;
comment on function private.may_add_picture(text) is 'Whether this request''s AI tool reserved this doc picture''s path for its member in the last ten minutes (connector_reserve_pictures).';
revoke all on function private.may_add_picture(text) from public, anon;
grant execute on function private.may_add_picture(text) to authenticated, service_role;

create function private.reserve_picture_paths(p_project_id uuid, p_pictures jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_client uuid := private.tool_client();
  v_item jsonb;
  v_sha text;
  v_ext text;
  v_path text;
  v_stored boolean;
  v_out jsonb := '[]'::jsonb;
begin
  -- Only for the connector, after private.connector_enter() let this request act as its member.
  if v_user is null or v_client is null or coalesce(current_setting('whyspace.connector', true), '') <> 'on' then
    raise exception 'Only a connected AI tool can use this.' using errcode = '42501';
  end if;

  delete from private.picture_uploads where expires_at < now() - interval '1 day';

  if (select count(*) from private.picture_uploads u
      where u.user_id = v_user and u.reserved_at > now() - interval '1 hour')
     + jsonb_array_length(p_pictures) > 200 then
    raise exception 'That''s a lot of pictures in an hour. Try again later.' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_pictures) loop
    v_sha := v_item ->> 'sha';
    v_ext := case v_item ->> 'type'
      when 'image/png' then 'png'
      when 'image/jpeg' then 'jpg'
      when 'image/webp' then 'webp'
      when 'image/gif' then 'gif'
      when 'image/svg+xml' then 'svg'
    end;
    if v_sha is null or v_sha !~ '^[0-9a-f]{64}$' or v_ext is null then
      raise exception 'A picture is a PNG, JPEG, WebP, GIF or SVG.' using errcode = '22023';
    end if;
    if coalesce((v_item ->> 'bytes')::bigint, 0) not between 1 and 5242880 then
      raise exception 'Keep each picture under 5 MB.' using errcode = '22023';
    end if;

    v_path := p_project_id::text || '/' || v_sha || '.' || v_ext;
    v_stored := exists (select 1 from storage.objects o where o.bucket_id = 'doc-pictures' and o.name = v_path);
    if not v_stored then
      insert into private.picture_uploads (path, user_id, client_id, expires_at)
      values (v_path, v_user, v_client, now() + interval '10 minutes')
      on conflict (path) do update
        set user_id = excluded.user_id, client_id = excluded.client_id,
            reserved_at = excluded.reserved_at, expires_at = excluded.expires_at;
    end if;
    v_out := v_out || jsonb_build_object('sha', v_sha, 'path', v_path, 'stored', v_stored);
  end loop;
  return v_out;
end;
$$;
comment on function private.reserve_picture_paths(uuid, jsonb) is 'For connector_reserve_pictures: notes the doc picture paths this AI tool may add for its member, and says which are stored already.';
revoke all on function private.reserve_picture_paths(uuid, jsonb) from public, anon;
grant execute on function private.reserve_picture_paths(uuid, jsonb) to authenticated, service_role;

-- What the connector calls -----------------------------------------------------------------

create function public.connector_reserve_pictures(p_project_id uuid, p_pictures jsonb) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_me uuid;
begin
  select o_profile into v_me from private.connector_enter();
  if v_me is null then
    raise exception 'You aren''t in a workspace yet. Create or join one in Whyspace first.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_pictures) is distinct from 'array' or jsonb_array_length(p_pictures) = 0 then
    raise exception 'Send the pictures as a list.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_pictures) > 12 then
    raise exception 'Send up to 12 pictures with a doc.' using errcode = '22023';
  end if;
  -- The project's own access rule decides: it has to be one the member is in, and live.
  if p_project_id is null
     or not exists (select 1 from public.projects p where p.id = p_project_id and p.archived_at is null) then
    raise exception 'That project isn''t one of yours.' using errcode = '42501';
  end if;
  return jsonb_build_object('pictures', private.reserve_picture_paths(p_project_id, p_pictures));
end;
$$;
comment on function public.connector_reserve_pictures(uuid, jsonb) is 'For the connector: before it stores the pictures of a doc an AI tool saves, names each one''s path in the doc-pictures store (<project>/<sha256>.<ext>), says which are stored already, and lets this tool add the rest for ten minutes.';
revoke all on function public.connector_reserve_pictures(uuid, jsonb) from public, anon;
grant execute on function public.connector_reserve_pictures(uuid, jsonb) to authenticated, service_role;

-- The store's rules ----------------------------------------------------------------------

create policy "Members see doc pictures" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'doc-pictures'
    and private.is_project_member(private.try_uuid((storage.foldername(name))[1]))
  );

create policy "AI tools add the doc pictures they reserved" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'doc-pictures'
    and array_length(storage.foldername(name), 1) = 1
    and private.may_add_picture(name)
  );
