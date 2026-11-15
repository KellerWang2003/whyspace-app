-- Files on decisions: one private bucket, up to three files per decision,
-- readable only by members of that decision's project.
-- Path: <project id>/<decision id>/<file name>

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'decision-files',
  'decision-files',
  false,
  10485760,
  array['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf']
);

create function private.try_uuid(p_text text) returns uuid
language plpgsql immutable set search_path = ''
as $$
begin
  return p_text::uuid;
exception when others then
  return null;
end;
$$;

create function private.decision_file_count(p_project_id uuid, p_decision_id uuid) returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::integer
  from storage.objects o
  where o.bucket_id = 'decision-files'
    and o.name like p_project_id::text || '/' || p_decision_id::text || '/%'
$$;

grant execute on function private.try_uuid(text) to authenticated, service_role;
grant execute on function private.decision_file_count(uuid, uuid) to authenticated, service_role;

create policy "Members see files in their projects" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'decision-files'
    and private.is_project_member(private.try_uuid((storage.foldername(name))[1]))
  );

create policy "Authors attach up to three files" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'decision-files'
    and array_length(storage.foldername(name), 1) = 2
    and private.is_decision_author(private.try_uuid((storage.foldername(name))[2]))
    and private.decision_project(private.try_uuid((storage.foldername(name))[2]))
        = private.try_uuid((storage.foldername(name))[1])
    and private.decision_file_count(
          private.try_uuid((storage.foldername(name))[1]),
          private.try_uuid((storage.foldername(name))[2])
        ) < 3
  );

create policy "Authors remove their decision files" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'decision-files'
    and private.is_decision_author(private.try_uuid((storage.foldername(name))[2]))
  );
