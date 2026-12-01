-- GRUPOS NA PÁGINA DE ARTES — rode uma vez no Supabase → SQL Editor (não altera nada que já existe)
-- grupo: título sob o qual a galeria aparece em /artes (ex.: Infantil, Florais e delicadas). Vazio = "Mais artes".
alter table public.art_galleries add column if not exists grupo text not null default '';
