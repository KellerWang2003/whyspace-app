-- App build, part 7: more file stores.
-- avatars: profile photos. Path: <profile id>/<file name>. You see the photos of
--   people you share a project with, and change only your own.
-- project-covers: cover pictures on All projects. Path: <project id>/<file name>.
--   Members of the project see and change them.
-- artifact-files: small uploads kept as artifacts.
--   Path: <project id>/<artifact id>/<file name>. Members of the project see
--   them and add them to the project's artifacts; whoever added or owns the
--   artifact removes them.
-- All three are private: the app shows files through signed links.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  ('project-covers', 'project-covers', false, 10485760, array['image/png', 'image/jpeg', 'image/webp']),
  ('artifact-files', 'artifact-files', false, 10485760,
    array['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/plain', 'text/markdown', 'text/csv']);

-- Profile photos

create policy "See photos of people you work with" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars'
    and (
      private.try_uuid((storage.foldername(name))[1]) = (select private.my_profile_id())
      or private.shares_project_with(private.try_uuid((storage.foldername(name))[1]))
    )
  );

create policy "Add your own photo" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and array_length(storage.foldername(name), 1) = 1
    and private.try_uuid((storage.foldername(name))[1]) = (select private.my_profile_id())
  );

create policy "Replace your own photo" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and private.try_uuid((storage.foldername(name))[1]) = (select private.my_profile_id())
  )
  with check (
    bucket_id = 'avatars'
    and array_length(storage.foldername(name), 1) = 1
    and private.try_uuid((storage.foldername(name))[1]) = (select private.my_profile_id())
  );

create policy "Remove your own photo" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and private.try_uuid((storage.foldername(name))[1]) = (select private.my_profile_id())
  );

-- Project covers

create policy "Members see their project covers" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'project-covers'
    and private.is_project_member(private.try_uuid((storage.foldername(name))[1]))
  );

create policy "Members add project covers" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'project-covers'
    and array_length(storage.foldername(name), 1) = 1
    and private.is_project_member(private.try_uuid((storage.foldername(name))[1]))
  );

create policy "Members replace project covers" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'project-covers'
    and private.is_project_member(private.try_uuid((storage.foldername(name))[1]))
  )
  with check (
    bucket_id = 'project-covers'
    and array_length(storage.foldername(name), 1) = 1
    and private.is_project_member(private.try_uuid((storage.foldername(name))[1]))
  );

create policy "Members remove project covers" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'project-covers'
    and private.is_project_member(private.try_uuid((storage.foldername(name))[1]))
  );

-- Artifact uploads

create policy "Members see artifact files" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'artifact-files'
    and private.is_project_member(private.try_uuid((storage.foldername(name))[1]))
  );

create policy "Members upload artifact files" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'artifact-files'
    and array_length(storage.foldername(name), 1) = 2
    and private.is_project_member(private.try_uuid((storage.foldername(name))[1]))
    and private.artifact_project(private.try_uuid((storage.foldername(name))[2]))
        = private.try_uuid((storage.foldername(name))[1])
  );

create policy "Owners and adders remove artifact files" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'artifact-files'
    and private.can_remove_artifact(private.try_uuid((storage.foldername(name))[2]))
  );
