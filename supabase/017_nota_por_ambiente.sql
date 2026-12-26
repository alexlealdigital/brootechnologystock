-- 017 · BrooStock (icazserwvgkiertzboww) · ajustes da nota fiscal
-- 1. Uma nota viva por pedido EM CADA AMBIENTE: a nota de teste não impede a nota valendo.
-- 2. Um CNPJ pertence a uma conta só.
-- Pode rodar de novo sem problema.

drop index if exists public.notas_fiscais_uma_por_pedido;
create unique index if not exists notas_fiscais_uma_por_pedido_ambiente on public.notas_fiscais (pedido_id, ambiente)
  where pedido_id is not null and status in ('processando', 'autorizada');

create unique index if not exists fiscal_empresa_cnpj_unico on public.fiscal_empresa (cnpj);

-- CONFERENCIA: indice_novo = 1, indice_antigo = 0, cnpj_unico = 1
select
  (select count(*) from pg_indexes where schemaname = 'public' and indexname = 'notas_fiscais_uma_por_pedido_ambiente') as indice_novo,
  (select count(*) from pg_indexes where schemaname = 'public' and indexname = 'notas_fiscais_uma_por_pedido') as indice_antigo,
  (select count(*) from pg_indexes where schemaname = 'public' and indexname = 'fiscal_empresa_cnpj_unico') as cnpj_unico;
