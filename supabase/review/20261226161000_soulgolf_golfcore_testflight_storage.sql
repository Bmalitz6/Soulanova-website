-- Apply to the isolated SoulGolf content project.
-- No storage policy grants clients access to this private bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('soulgolf-golfcore-testflight', 'soulgolf-golfcore-testflight', false, 1500000, array['application/json'])
on conflict (id) do nothing;
