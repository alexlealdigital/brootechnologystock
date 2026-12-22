-- BrooStock 007: vitrine publica (/loja) para quem abre sem login
-- ONDE RODAR: Supabase do BROOSTOCK (icazserwvgkiertzboww), SQL Editor.
--
-- Problema: a loja do lojista so mostrava os produtos para quem estava logado.
-- O comprador abre o link sem login (papel "anon") e via "Nenhum produto".
-- O que faz:
--   1. Visitante sem login le SO os produtos publicados e visiveis na loja.
--   2. E so as colunas da vitrine: custo, codigo de barras e limites ficam fechados.
-- Pode rodar mais de uma vez.

-- 1) regra de leitura para o visitante
drop policy if exists products_vitrine_publica on public.products;
create policy products_vitrine_publica on public.products
  for select to anon
  using (is_published = true and is_visible_on_site = true);

-- 2) so as colunas da vitrine (as que existirem na tabela)
revoke select on public.products from anon;
do $$
declare
  c text;
begin
  foreach c in array array['id','user_id','name','sku','category','quantity','unit_price','sale_price',
                           'image_url','site_title','site_description','site_slug','site_order',
                           'is_published','is_visible_on_site'] loop
    if exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'products' and column_name = c) then
      execute format('grant select (%I) on public.products to anon', c);
    end if;
  end loop;
end $$;

-- CONFERENCIA: regra_1 = 1, colunas_vitrine = 15 (ou o total que existir), custo_fechado = true
select
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'products'
     and policyname = 'products_vitrine_publica') as regra_1,
  (select count(*) from information_schema.column_privileges where table_schema = 'public'
     and table_name = 'products' and grantee = 'anon' and privilege_type = 'SELECT') as colunas_vitrine,
  not has_column_privilege('anon', 'public.products', 'cost_price', 'SELECT') as custo_fechado;
