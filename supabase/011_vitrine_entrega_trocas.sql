-- BrooStock 011: textos de Entrega e Trocas na vitrine da loja virtual
-- ONDE RODAR: Supabase do BROOSTOCK (icazserwvgkiertzboww), SQL Editor.
-- Pode rodar mais de uma vez. Nao apaga nada.

alter table public.loja_config add column if not exists entrega text check (entrega is null or length(entrega) <= 400);
alter table public.loja_config add column if not exists trocas  text check (trocas  is null or length(trocas)  <= 400);

create or replace function public.loja_publica(p_seller uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('nome', c.nome, 'slogan', c.slogan, 'logo_url', c.logo_url, 'cor', c.cor,
    'whatsapp', c.whatsapp, 'instagram', c.instagram, 'cidade', c.cidade, 'endereco', c.endereco,
    'horario', c.horario, 'documento', c.documento, 'sobre', c.sobre, 'entrega', c.entrega, 'trocas', c.trocas)
  from public.loja_config c where c.user_id = p_seller;
$$;
revoke all on function public.loja_publica(uuid) from public;
grant execute on function public.loja_publica(uuid) to anon, authenticated;

-- CONFERENCIA: colunas_2 = 2
select count(*) as colunas_2 from information_schema.columns
where table_schema = 'public' and table_name = 'loja_config' and column_name in ('entrega','trocas');
