-- Videos in Add artifact (Keller, Dec 13): the artifact-files store also takes mp4, mov and webm videos, and up to
-- 50 MB a file, the most a project keeps without raising Supabase's global file limit. The app still keeps pictures,
-- PDFs and text to 10 MB (app/add-menu.tsx). Who may add, see and remove a file is unchanged.

update storage.buckets
set
  file_size_limit = 52428800,
  allowed_mime_types = array[
    'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/plain', 'text/markdown', 'text/csv',
    'video/mp4', 'video/quicktime', 'video/webm'
  ]
where id = 'artifact-files';
