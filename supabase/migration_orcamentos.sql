-- Gio Essenza — Orçamentos (fase 1): insumos, papéis vendidos por folha, receitas de encadernação,
-- configurações de custo e orçamentos salvos. Tudo restrito às administradoras (is_admin()).
-- Pode rodar de novo sem duplicar a estrutura.

create table if not exists public.orc_insumos (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'material' check (category in ('material','pronto','embalagem')),
  pack_price numeric(12,2) not null default 0 check (pack_price >= 0),
  pack_qty numeric(12,3) not null default 1 check (pack_qty > 0),
  unit text not null default 'un',
  link text not null default '',
  notes text not null default '',
  position int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.orc_papers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price_sheet numeric(12,2) not null default 0 check (price_sheet >= 0),
  items jsonb not null default '[]'::jsonb,          -- [{insumo_id, qty}] gasto por folha impressa
  minutes_sheet numeric(8,2) not null default 5,     -- tempo de impressão + corte por folha
  active boolean not null default true,
  position int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.orc_recipes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  area text not null default 'encadernacao',
  sale_price numeric(12,2) not null default 0,
  hours numeric(8,2) not null default 0,
  items jsonb not null default '[]'::jsonb,          -- [{insumo_id, qty}]
  margin numeric(5,2),                               -- % desejada (vazio = padrão)
  notes text not null default '',
  position int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.orc_config (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.orc_quotes (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity,
  created_at timestamptz not null default now(),
  kind text not null default 'papelaria',
  customer text not null default '',
  phone text not null default '',
  total numeric(12,2) not null default 0,
  sheets int,
  data jsonb not null default '{}'::jsonb,
  notes text not null default ''
);

do $$ declare t text; begin
  foreach t in array array['orc_insumos','orc_papers','orc_recipes','orc_config','orc_quotes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "orc admin" on public.%I', t);
    execute format('create policy "orc admin" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Perda (%) por insumo: vazio = padrão dos materiais (orc_config.data.loss)
alter table public.orc_insumos add column if not exists loss numeric(5,2);
