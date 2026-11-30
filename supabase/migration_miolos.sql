-- MIOLOS DISPONÍVEIS — rode uma vez no Supabase → SQL Editor (não altera nada que já existe)
create table if not exists public.miolos (
  id uuid primary key default gen_random_uuid(),
  product text not null default '',      -- ex.: Agenda, Planner, Caderno, Livro de receitas
  subtype text not null default '',      -- ex.: Datada, Não datada, Horizontal, Vertical
  name text not null default '',         -- ex.: Modelo 1
  description text not null default '',
  pages jsonb not null default '[]'::jsonb,  -- [{ "full": url, "thumb": url }]
  page_from int not null default 1,
  page_to int not null default 1,
  pdf_pages int not null default 0,
  published boolean not null default false,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists miolos_product_pos on public.miolos (product, subtype, position);
alter table public.miolos enable row level security;
drop policy if exists "miolos read" on public.miolos;
drop policy if exists "miolos write" on public.miolos;
create policy "miolos read" on public.miolos for select using (published or auth.role() = 'authenticated');
create policy "miolos write" on public.miolos for all to authenticated using (true) with check (true);
