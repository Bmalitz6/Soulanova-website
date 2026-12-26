insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('soulgolf-austria-testflight', 'soulgolf-austria-testflight', false, 512000, array['application/json'])
on conflict (id) do nothing;
