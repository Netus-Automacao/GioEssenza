-- Miolos: caminho do PDF na pasta do computador (o PDF não sobe para o site). Rode uma vez.
alter table public.miolos add column if not exists source_path text not null default '';
