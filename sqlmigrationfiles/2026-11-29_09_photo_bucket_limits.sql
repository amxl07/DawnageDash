-- Free-plan storage guard: both apps upload 1200x1600 JPEG at q0.75 (~150-400 KB).
-- Reject raw camera files (they were 2/3 of the bucket before the 2026-11-28 re-encode).
-- WebP is allowed for the planned SDK 57 manipulate().saveAsync({ format: WEBP }) uploads.
update storage.buckets
set file_size_limit = 2097152, -- 2 MiB
    allowed_mime_types = array['image/jpeg', 'image/webp']
where id = 'progress_photos';
