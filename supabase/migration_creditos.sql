-- Créditos de clientes ("crédito em haver"): quando a loja fica devendo para a cliente
-- e ela prefere deixar o valor guardado para uma próxima compra.
-- amount > 0: crédito a favor da cliente · amount < 0: crédito usado / devolvido
create table if not exists public.customer_credits (
  id uuid primary key default gen_random_uuid(),
  customer text not null,
  phone text not null default '',
  amount numeric(10,2) not null check (amount <> 0),
  reference text not null default '',
  notes text not null default '',
  day date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  created_at timestamptz not null default now()
);
create index if not exists customer_credits_customer_idx on public.customer_credits (lower(customer));
alter table public.customer_credits enable row level security;
drop policy if exists "customer credits admin" on public.customer_credits;
create policy "customer credits admin" on public.customer_credits for all to authenticated using (public.is_admin()) with check (public.is_admin());
