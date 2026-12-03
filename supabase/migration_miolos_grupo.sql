-- Miolos: grupo da vitrine (ex.: Agendas e planners, Cadernos). Rode uma vez.
alter table public.miolos add column if not exists grupo text not null default '';
