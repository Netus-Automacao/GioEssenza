-- Troca o endereço das imagens do Supabase pelo do Cloudflare R2 em todas as tabelas do site.
-- Rode SÓ depois de a cópia terminar com "COMPLETO". Troque o valor de novo antes de rodar.
-- Para trocar de endereço depois (ex.: domínio próprio), use o endereço atual em antigo.
do $$
declare
  antigo text := 'https://wybtptkmhfzcjtsfistc.supabase.co/storage/v1/object/public/images/';
  novo   text := 'https://TROQUE-PELO-ENDERECO-DO-R2/'; -- com barra no fim
  c record; n bigint;
begin
  if novo like '%TROQUE%' or novo !~ '^https://[^/]+/$' then raise exception 'Preencha o endereço do R2 em "novo" (https://.../ com barra no fim).'; end if;
  -- a troca de endereço não é uma edição do pedido: não registra no histórico nem muda a data
  alter table public.orders disable trigger user;
  alter table public.receipts disable trigger user;
  for c in
    select k.table_name t, k.column_name col, k.data_type tp
    from information_schema.columns k join information_schema.tables b using (table_schema, table_name)
    where k.table_schema = 'public' and b.table_type = 'BASE TABLE' and k.data_type in ('text', 'jsonb') and k.is_generated = 'NEVER'
  loop
    execute format('update public.%I set %I = replace(%I::text, $1, $2)::%s where strpos(%I::text, $1) > 0', c.t, c.col, c.col, c.tp, c.col) using antigo, novo;
    get diagnostics n = row_count;
    if n > 0 then raise notice '%.%: % linhas', c.t, c.col, n; end if;
  end loop;
  alter table public.orders enable trigger user;
  alter table public.receipts enable trigger user;
end $$;
