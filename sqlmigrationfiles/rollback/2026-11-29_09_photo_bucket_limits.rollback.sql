-- Restores the pre-2026-11-29 limits (20 MiB, any image type).
update storage.buckets
set file_size_limit = 20971520,
    allowed_mime_types = array['image/*']
where id = 'progress_photos';
