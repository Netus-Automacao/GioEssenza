-- Contador de acessos do site (visitantes por dia, semana, mês e ano).
-- Não guarda o IP: o servidor do site guarda só um código (hash) gerado a partir dele.
-- Cada visitante conta uma vez por dia. Os acessos da administradora não entram:
--  · no aparelho em que ela entrou no painel, o site nem registra a visita;
--  · os códigos de IP usados por ela no painel ficam em site_owner_ips e são
--    descontados dos números (inclusive das visitas antigas vindas desse IP).

create table if not exists public.site_visits (
  day date not null,
  visitor text not null,
  first_path text not null default '',
  created_at timestamptz not null default now(),
  primary key (day, visitor)
);
create index if not exists site_visits_visitor_idx on public.site_visits (visitor);
alter table public.site_visits enable row level security;
drop policy if exists "site visits admin read" on public.site_visits;
create policy "site visits admin read" on public.site_visits for select to authenticated using (public.is_admin());

create table if not exists public.site_owner_ips (
  visitor text primary key,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
alter table public.site_owner_ips enable row level security;
drop policy if exists "owner ips admin read" on public.site_owner_ips;
create policy "owner ips admin read" on public.site_owner_ips for select to authenticated using (public.is_admin());

-- registra a visita (chamada pelo servidor do site, com o código já calculado)
create or replace function public.log_visit(p_visitor text, p_path text)
returns void language sql security definer set search_path = public as $$
  insert into site_visits (day, visitor, first_path)
  select (now() at time zone 'America/Sao_Paulo')::date, left(p_visitor, 64), left(coalesce(p_path, ''), 200)
  where length(coalesce(p_visitor, '')) between 16 and 64
  on conflict (day, visitor) do nothing;
$$;
revoke all on function public.log_visit(text, text) from public;
grant execute on function public.log_visit(text, text) to anon, authenticated;

-- marca o IP atual como da administradora (só funciona logada no painel)
create or replace function public.mark_owner_visitor(p_visitor text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if length(coalesce(p_visitor, '')) not between 16 and 64 then return; end if;
  insert into site_owner_ips (visitor) values (left(p_visitor, 64))
  on conflict (visitor) do update set last_seen = now();
end $$;
revoke all on function public.mark_owner_visitor(text) from public;
grant execute on function public.mark_owner_visitor(text) to authenticated;

-- números do painel: visitantes únicos no período, sem a administradora
create or replace function public.visit_stats(p_from date, p_to date)
returns table (day date, visitors int, new_visitors int)
language sql stable security definer set search_path = public as $$
  with clean as (
    select v.day, v.visitor from site_visits v
    where not exists (select 1 from site_owner_ips o where o.visitor = v.visitor)
  ), firsts as (
    select visitor, min(day) as first_day from clean group by visitor
  )
  select c.day, count(*)::int, count(*) filter (where f.first_day = c.day)::int
  from clean c join firsts f using (visitor)
  where public.is_admin() and c.day between p_from and p_to
  group by c.day order by c.day;
$$;
create or replace function public.visit_unique(p_from date, p_to date)
returns int language sql stable security definer set search_path = public as $$
  select case when public.is_admin() then (
    select count(distinct v.visitor)::int from site_visits v
    where v.day between p_from and p_to
      and not exists (select 1 from site_owner_ips o where o.visitor = v.visitor)
  ) else 0 end;
$$;
revoke all on function public.visit_stats(date, date) from public;
revoke all on function public.visit_unique(date, date) from public;
grant execute on function public.visit_stats(date, date) to authenticated;
grant execute on function public.visit_unique(date, date) to authenticated;
