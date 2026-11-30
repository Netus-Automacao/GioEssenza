-- Miolos: guardar o PDF em área PRIVADA para mudar as páginas sem recarregar (rode uma vez)
alter table public.miolos add column if not exists pdf_path text not null default '';
insert into storage.buckets (id, name, public, file_size_limit) values ('pdfs', 'pdfs', false, 52428800)
on conflict (id) do update set public = false;
drop policy if exists "pdfs admin" on storage.objects;
create policy "pdfs admin" on storage.objects for all to authenticated using (bucket_id = 'pdfs') with check (bucket_id = 'pdfs');
