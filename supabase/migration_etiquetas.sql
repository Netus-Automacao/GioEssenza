-- ARTES PARA ETIQUETA ESCOLAR — rode uma vez no Supabase → SQL Editor (não altera nada que já existe)
-- section: em qual aba a galeria aparece ("artes" = Artes disponíveis, "etiquetas" = Artes para etiqueta escolar)
alter table public.art_galleries add column if not exists section text not null default 'artes';
-- name: nome da arte mostrado na legenda (ex.: "Homem Aranha"); vazio = "Modelo 01"
alter table public.art_items add column if not exists name text not null default '';
create index if not exists art_galleries_section on public.art_galleries (section, position);
