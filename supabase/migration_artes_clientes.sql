-- Artes para clientes com marca d'água: as artes originais ficam guardadas num
-- armazenamento privado (só a administradora vê). A marca d'água é aplicada na hora de baixar.
insert into storage.buckets (id, name, public) values ('artes-clientes', 'artes-clientes', false)
on conflict (id) do update set public = false;
drop policy if exists "artes clientes admin select" on storage.objects;
drop policy if exists "artes clientes admin insert" on storage.objects;
drop policy if exists "artes clientes admin update" on storage.objects;
drop policy if exists "artes clientes admin delete" on storage.objects;
create policy "artes clientes admin select" on storage.objects for select to authenticated using (bucket_id = 'artes-clientes' and public.is_admin());
create policy "artes clientes admin insert" on storage.objects for insert to authenticated with check (bucket_id = 'artes-clientes' and public.is_admin());
create policy "artes clientes admin update" on storage.objects for update to authenticated using (bucket_id = 'artes-clientes' and public.is_admin());
create policy "artes clientes admin delete" on storage.objects for delete to authenticated using (bucket_id = 'artes-clientes' and public.is_admin());
