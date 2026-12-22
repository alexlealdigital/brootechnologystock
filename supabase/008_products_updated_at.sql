-- BrooStock 008: coluna que faltava para o gatilho do estoque
-- ONDE RODAR: Supabase do BROOSTOCK (icazserwvgkiertzboww), SQL Editor.
-- Rodado em 21/12/2026.
--
-- Problema: o gatilho fn_adjust_product_stock (que baixa o estoque a cada movimentação)
-- grava products.updated_at, mas a coluna não existia. Toda movimentação falhava,
-- inclusive a venda da loja virtual (achado no teste de R$ 1).
-- Pode rodar mais de uma vez. Não apaga nada.

alter table public.products
  add column if not exists updated_at timestamptz not null default now();

-- CONFERÊNCIA: coluna_ok = 1
select count(*) as coluna_ok
from information_schema.columns
where table_schema = 'public' and table_name = 'products' and column_name = 'updated_at';
