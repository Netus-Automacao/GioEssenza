-- =========================================================================
-- Gio Essenza — Recibos + Gestão de vendas (rode uma vez no SQL Editor)
-- Pode ser executado mais de uma vez sem duplicar nada. Não apaga dados.
-- =========================================================================
create extension if not exists pgcrypto;

-- -------------------------------------------------------------------------
-- 1. Administradora: só quem está nesta lista acessa pedidos, recibos e
--    relatórios. Estar logada não basta (protege mesmo se o cadastro público
--    de contas do Supabase for ligado por engano).
-- -------------------------------------------------------------------------
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
-- sem políticas: ninguém lê/escreve pela API; só pelo SQL Editor.

-- usuárias que já existem hoje no projeto viram administradoras
insert into public.admins (user_id) select id from auth.users on conflict do nothing;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- -------------------------------------------------------------------------
-- 2. Pedidos: número sequencial, origem (site/manual), proteção contra
--    duplicidade, data de atualização e histórico de alterações.
-- -------------------------------------------------------------------------
alter table public.orders add column if not exists number bigint generated always as identity;
alter table public.orders add column if not exists source text not null default 'site';
alter table public.orders add column if not exists client_ref uuid;
alter table public.orders add column if not exists updated_at timestamptz not null default now();

do $$ begin
  alter table public.orders add constraint orders_number_key unique (number);
exception when duplicate_table or duplicate_object then null; end $$;
do $$ begin
  alter table public.orders add constraint orders_source_check check (source in ('site','manual'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.orders add constraint orders_client_ref_key unique (client_ref);
exception when duplicate_table or duplicate_object then null; end $$;

create index if not exists orders_created_at_idx on public.orders (created_at desc);
create index if not exists orders_status_idx on public.orders (status);

-- regras de acesso: o site só CRIA pedidos novos vindos do site;
-- ver, editar, criar manual e excluir é só da administradora
drop policy if exists "orders insert public" on public.orders;
drop policy if exists "orders admin" on public.orders;
create policy "orders insert public" on public.orders for insert to anon, authenticated
  with check (status = 'novo' and notes = '' and source = 'site');
create policy "orders admin" on public.orders for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create table if not exists public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  at timestamptz not null default now(),
  by_user uuid default auth.uid(),
  kind text not null,              -- criado | status | editado
  old_status text,
  new_status text,
  changes jsonb not null default '{}'::jsonb
);
create index if not exists order_events_order_idx on public.order_events (order_id, at);
alter table public.order_events enable row level security;
drop policy if exists "order events admin read" on public.order_events;
create policy "order events admin read" on public.order_events for select to authenticated using (public.is_admin());

create or replace function public.orders_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare ch jsonb := '{}'::jsonb; k text;
begin
  if tg_op = 'INSERT' then
    insert into order_events (order_id, kind, new_status, changes)
    values (new.id, 'criado', new.status, jsonb_build_object('source', new.source, 'total', new.total));
    return new;
  end if;
  new.updated_at := now();
  -- número, origem e data de criação de um pedido do site não mudam
  new.number := old.number;
  new.client_ref := old.client_ref;
  if old.source = 'site' then new.source := 'site'; new.created_at := old.created_at; end if;
  if new.status is distinct from old.status then
    insert into order_events (order_id, kind, old_status, new_status) values (new.id, 'status', old.status, new.status);
  end if;
  foreach k in array array['customer','phone','items','total','created_at','delivery','payment','notes'] loop
    if (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
      ch := ch || jsonb_build_object(k, jsonb_build_object('de', to_jsonb(old) -> k, 'para', to_jsonb(new) -> k));
    end if;
  end loop;
  if ch <> '{}'::jsonb then insert into order_events (order_id, kind, changes) values (new.id, 'editado', ch); end if;
  return new;
end $$;
drop trigger if exists orders_audit_ins on public.orders;
drop trigger if exists orders_audit_upd on public.orders;
create trigger orders_audit_ins after insert on public.orders for each row execute function public.orders_audit();
create trigger orders_audit_upd before update on public.orders for each row execute function public.orders_audit();

-- -------------------------------------------------------------------------
-- 3. Recibos: numeração anual (0001/26, 0002/26 … reinicia em 0001/27)
-- -------------------------------------------------------------------------
create table if not exists public.receipt_counters (
  year int primary key,
  last int not null default 0
);
alter table public.receipt_counters enable row level security;
drop policy if exists "receipt counters admin read" on public.receipt_counters;
create policy "receipt counters admin read" on public.receipt_counters for select to authenticated using (public.is_admin());

create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  year int not null,
  seq int not null,
  number text generated always as (lpad(seq::text, 4, '0') || '/' || lpad((year % 100)::text, 2, '0')) stored,
  order_id uuid references public.orders(id) on delete set null,
  order_number bigint,                 -- guarda o nº do pedido mesmo se ele for excluído
  customer text not null default '',
  phone text not null default '',
  order_date date,
  issue_date date not null default (now() at time zone 'America/Sao_Paulo')::date,
  items jsonb not null default '[]'::jsonb,   -- [{description, qty, unit, subtotal}]
  total numeric(12,2) not null default 0 check (total >= 0),
  notes text not null default '',
  status text not null default 'emitido' check (status in ('emitido','cancelado')),
  cancel_reason text not null default '',
  canceled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (year, seq)
);
create index if not exists receipts_order_idx on public.receipts (order_id);
create index if not exists receipts_issue_idx on public.receipts (issue_date desc);
alter table public.receipts enable row level security;
drop policy if exists "receipts admin" on public.receipts;
drop policy if exists "receipts admin select" on public.receipts;
drop policy if exists "receipts admin insert" on public.receipts;
drop policy if exists "receipts admin update" on public.receipts;
-- sem política de exclusão: recibo nunca é apagado, só cancelado
create policy "receipts admin select" on public.receipts for select to authenticated using (public.is_admin());
create policy "receipts admin insert" on public.receipts for insert to authenticated with check (public.is_admin());
create policy "receipts admin update" on public.receipts for update to authenticated using (public.is_admin()) with check (public.is_admin());

create table if not exists public.receipt_events (
  id bigint generated always as identity primary key,
  receipt_id uuid not null references public.receipts(id) on delete cascade,
  at timestamptz not null default now(),
  by_user uuid default auth.uid(),
  kind text not null,               -- emitido | editado | cancelado | reativado
  changes jsonb not null default '{}'::jsonb
);
create index if not exists receipt_events_idx on public.receipt_events (receipt_id, at);
alter table public.receipt_events enable row level security;
drop policy if exists "receipt events admin read" on public.receipt_events;
create policy "receipt events admin read" on public.receipt_events for select to authenticated using (public.is_admin());

-- data/hora oficial da loja (horário de Brasília)
create or replace function public.store_now() returns timestamp
language sql stable as $$ select now() at time zone 'America/Sao_Paulo' $$;

-- número gerado no banco. O "insert … on conflict do update" trava a linha
-- do ano: dois recibos criados ao mesmo tempo recebem números diferentes.
-- Se a gravação falhar, o contador volta junto (nada fica pulado à toa).
create or replace function public.receipts_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare y int;
begin
  if tg_op = 'INSERT' then
    y := extract(year from public.store_now())::int;
    insert into receipt_counters (year, last) values (y, 1)
      on conflict (year) do update set last = receipt_counters.last + 1
      returning last into new.seq;
    new.year := y;
    new.status := 'emitido'; new.canceled_at := null; new.cancel_reason := '';
    new.created_at := now(); new.updated_at := now();
    if new.order_id is not null then
      select number into new.order_number from orders where id = new.order_id;
    end if;
    return new;
  end if;
  -- edição: o número, o ano e a data de criação nunca mudam
  new.year := old.year; new.seq := old.seq; new.created_at := old.created_at; new.order_id := old.order_id;
  new.order_number := old.order_number;
  new.updated_at := now();
  if new.status = 'cancelado' and old.status <> 'cancelado' then new.canceled_at := now(); end if;
  if new.status = 'emitido' then new.canceled_at := null; end if;
  return new;
end $$;

create or replace function public.receipts_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare ch jsonb := '{}'::jsonb; k text; kd text;
begin
  if tg_op = 'INSERT' then
    insert into receipt_events (receipt_id, kind, changes)
    values (new.id, 'emitido', jsonb_build_object('numero', new.number, 'total', new.total, 'pedido', new.order_number));
    return null;
  end if;
  foreach k in array array['customer','phone','order_date','issue_date','items','total','notes','cancel_reason'] loop
    if (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
      ch := ch || jsonb_build_object(k, jsonb_build_object('de', to_jsonb(old) -> k, 'para', to_jsonb(new) -> k));
    end if;
  end loop;
  kd := case when new.status = 'cancelado' and old.status <> 'cancelado' then 'cancelado'
             when new.status = 'emitido' and old.status = 'cancelado' then 'reativado' else 'editado' end;
  if kd <> 'editado' or ch <> '{}'::jsonb then
    insert into receipt_events (receipt_id, kind, changes) values (new.id, kd, ch);
  end if;
  return null;
end $$;

drop trigger if exists receipts_before on public.receipts;
drop trigger if exists receipts_after on public.receipts;
create trigger receipts_before before insert or update on public.receipts for each row execute function public.receipts_before();
create trigger receipts_after after insert or update on public.receipts for each row execute function public.receipts_after();

-- -------------------------------------------------------------------------
-- 4. Configurações internas (imagem da assinatura do recibo).
--    Separado de "settings", que é público.
-- -------------------------------------------------------------------------
create table if not exists public.admin_settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now()
);
alter table public.admin_settings enable row level security;
drop policy if exists "admin settings" on public.admin_settings;
create policy "admin settings" on public.admin_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- -------------------------------------------------------------------------
-- 5. Pesquisas e visualizações do catálogo (anônimas: sem nome, IP ou
--    identificação do visitante). O site só registra; só a administradora lê.
-- -------------------------------------------------------------------------
create table if not exists public.search_logs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  term text not null check (char_length(term) between 2 and 80),
  results int not null default 0 check (results >= 0 and results <= 10000)
);
create index if not exists search_logs_created_idx on public.search_logs (created_at desc);
alter table public.search_logs enable row level security;
drop policy if exists "search logs insert" on public.search_logs;
drop policy if exists "search logs admin" on public.search_logs;
create policy "search logs insert" on public.search_logs for insert to anon, authenticated
  with check (created_at > now() - interval '5 minutes' and created_at < now() + interval '5 minutes');
create policy "search logs admin" on public.search_logs for select to authenticated using (public.is_admin());

create table if not exists public.product_views (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  product_id uuid not null references public.products(id) on delete cascade
);
create index if not exists product_views_idx on public.product_views (created_at desc, product_id);
alter table public.product_views enable row level security;
drop policy if exists "product views insert" on public.product_views;
drop policy if exists "product views admin" on public.product_views;
create policy "product views insert" on public.product_views for insert to anon, authenticated
  with check (created_at > now() - interval '5 minutes' and created_at < now() + interval '5 minutes');
create policy "product views admin" on public.product_views for select to authenticated using (public.is_admin());

-- -------------------------------------------------------------------------
-- 6. Permissões de API (Supabase expõe o schema public às roles abaixo)
-- -------------------------------------------------------------------------
grant select, insert, update on public.receipts to authenticated;
grant select on public.receipt_events, public.order_events, public.receipt_counters to authenticated;
grant select, insert, update on public.admin_settings to authenticated;
-- o visitante só consegue informar o termo/produto; data e id vêm do banco
revoke all on public.search_logs, public.product_views from anon, authenticated;
grant insert (term, results) on public.search_logs to anon, authenticated;
grant insert (product_id) on public.product_views to anon, authenticated;
grant select on public.search_logs, public.product_views to authenticated;
revoke all on public.admins from anon, authenticated;
revoke insert, update, delete on public.receipt_events, public.order_events, public.receipt_counters from anon, authenticated;
revoke delete on public.receipts from anon, authenticated;
