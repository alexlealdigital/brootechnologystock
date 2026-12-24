-- 015 · Caixas da loja (P, M, G e sob medida)
-- Projeto Supabase: BrooStock (icazserwvgkiertzboww). Rodar com "Run without RLS". Idempotente.
-- O lojista cadastra as caixas que usa uma vez; cada produto só aponta a caixa (um toque).
-- Na sacola, o servidor escolhe sozinho a menor caixa onde cabe tudo e soma os pesos.

create table if not exists public.loja_caixas (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  nome           text not null check (length(nome) between 1 and 20),
  altura_cm      numeric(5,1) not null check (altura_cm between 0.5 and 100),
  largura_cm     numeric(5,1) not null check (largura_cm between 0.5 and 100),
  comprimento_cm numeric(5,1) not null check (comprimento_cm between 0.5 and 100),
  peso_caixa_g   integer not null default 0 check (peso_caixa_g between 0 and 5000),
  ordem          smallint not null default 0,
  criado_em      timestamptz not null default now()
);
create index if not exists loja_caixas_user on public.loja_caixas (user_id, ordem);
alter table public.loja_caixas enable row level security;
revoke all on public.loja_caixas from anon, authenticated;
grant select, insert, update, delete on public.loja_caixas to authenticated;
drop policy if exists loja_caixas_dono on public.loja_caixas;
create policy loja_caixas_dono on public.loja_caixas
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.products add column if not exists caixa_id uuid references public.loja_caixas(id) on delete set null;

-- CONFERENCIA: caixas_1 = 1, coluna_1 = 1
select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'loja_caixas') as caixas_1,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'products' and column_name = 'caixa_id') as coluna_1;
