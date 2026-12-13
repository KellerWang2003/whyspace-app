-- Checks for videos in the artifact-files store (the migration video_uploads). Paste into the Supabase SQL editor and
-- run it. It only reads. Every line should start with "ok".

select case when file_size_limit = 52428800 then 'ok   the store takes files up to 50 MB'
            else 'FAIL the store''s limit is ' || coalesce(file_size_limit::text, 'none') end as result
from storage.buckets where id = 'artifact-files'
union all
select case when allowed_mime_types @> array['video/mp4', 'video/quicktime', 'video/webm']
            then 'ok   it takes mp4, mov and webm videos'
            else 'FAIL it doesn''t take every video kind' end
from storage.buckets where id = 'artifact-files'
union all
select case when allowed_mime_types @> array['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf',
                                               'text/plain', 'text/markdown', 'text/csv']
            then 'ok   it still takes pictures, PDFs and text'
            else 'FAIL it lost a kind it took before' end
from storage.buckets where id = 'artifact-files'
union all
select case when count(*) = 3 then 'ok   its three access rules are unchanged'
            else 'FAIL it has ' || count(*) || ' access rules' end
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and (coalesce(qual, '') || coalesce(with_check, '')) like '%artifact-files%';
