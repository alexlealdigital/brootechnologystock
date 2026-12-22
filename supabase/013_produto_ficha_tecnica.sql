-- BrooStock 013: ficha tecnica do produto (altura, peso, material...) na loja virtual
-- ONDE RODAR: Supabase do BROOSTOCK (icazserwvgkiertzboww), SQL Editor.
-- Pode rodar mais de uma vez. Nao apaga nada.
alter table public.products add column if not exists ficha jsonb not null default '[]'::jsonb;
alter table public.products drop constraint if exists products_ficha_formato;
alter table public.products add constraint products_ficha_formato
  check (jsonb_typeof(ficha) = 'array' and jsonb_array_length(ficha) <= 12);
grant select (ficha) on public.products to anon;

-- CONFERENCIA: coluna_1 = 1, publico = true
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'products' and column_name = 'ficha') as coluna_1,
  has_column_privilege('anon', 'public.products', 'ficha', 'SELECT') as publico;
