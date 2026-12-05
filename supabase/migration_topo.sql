-- Topo de bolo: tabela de preços pública (lida pela página do produto, editada só pelas administradoras)
-- e pasta "referencias" para as fotos de referência que o cliente envia.
create table if not exists public.topo_config (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.topo_config enable row level security;
drop policy if exists "topo read" on public.topo_config;
create policy "topo read" on public.topo_config for select using (true);
drop policy if exists "topo admin" on public.topo_config;
create policy "topo admin" on public.topo_config for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.topo_config to anon, authenticated;
grant insert, update, delete on public.topo_config to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('referencias', 'referencias', true, 8388608, array['image/jpeg','image/png','image/webp','image/heic','image/heif','image/gif'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "referencias read" on storage.objects;
create policy "referencias read" on storage.objects for select using (bucket_id = 'referencias');
drop policy if exists "referencias upload" on storage.objects;
create policy "referencias upload" on storage.objects for insert to anon, authenticated with check (bucket_id = 'referencias');
drop policy if exists "referencias admin delete" on storage.objects;
create policy "referencias admin delete" on storage.objects for delete to authenticated using (bucket_id = 'referencias' and public.is_admin());
