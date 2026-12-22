-- BrooStock 010: categorias da loja virtual na ordem definida pelo lojista
-- ONDE RODAR: Supabase do BROOSTOCK (icazserwvgkiertzboww), SQL Editor.
-- Pode rodar mais de uma vez. Nao apaga nada.

-- 1) Ordem das categorias (a lista de Categorias em Produtos)
alter table public.categories add column if not exists ordem integer not null default 0;

-- 2) A vitrine publica le os nomes, na ordem do lojista
create or replace function public.loja_categorias(p_seller uuid)
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(c.name order by c.ordem, c.name), '{}')
  from public.categories c where c.user_id = p_seller;
$$;
revoke all on function public.loja_categorias(uuid) from public;
grant execute on function public.loja_categorias(uuid) to anon, authenticated;

-- CONFERENCIA: ordem_1 = 1, funcao_1 = 1
select
  (select count(*) from information_schema.columns where table_schema = 'public'
     and table_name = 'categories' and column_name = 'ordem') as ordem_1,
  (select count(*) from pg_proc where proname = 'loja_categorias') as funcao_1;
