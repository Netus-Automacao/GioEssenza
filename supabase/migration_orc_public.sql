-- Dados públicos para o "Tamanho personalizado" na página do produto:
-- só a área da folha (Silhouette) e o nome/preço por folha dos papéis ativos — nada de custos.
create or replace function public.orc_public()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'sheet', coalesce((select data->'sheet' from orc_config where id = 1), '{"w":210,"h":297,"ml":22.5,"mr":22.5,"mt":31.5,"mb":31.5,"gap":4,"safety":0}'::jsonb),
    'papers', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'price', price_sheet) order by position) from orc_papers where active), '[]'::jsonb)
  );
$$;
revoke all on function public.orc_public() from public;
grant execute on function public.orc_public() to anon, authenticated;
