-- ============================================================================
-- BrooStock — 004: MEI, despesas, medição de experiência e lista do plano Pro
-- ONDE RODAR: Supabase do BROOSTOCK (o mesmo de VITE_SUPABASE_URL do Netlify
-- do brootechstock), SQL Editor, NO COMPUTADOR. Não é o Supabase da BrooStore.
--
-- O que faz (pode rodar mais de uma vez; não apaga nada):
--   1) mei_config      — dados do MEI de cada conta (atividade, abertura, DAS)
--   2) expenses        — despesas do negócio (fixas/recorrentes ou avulsas)
--   3) products.is_service — marca o que é serviço (relatório anual do MEI)
--   4) app_events      — medição de atrito (erros, lentidão, abandono, marcos)
--                         o cliente só GRAVA os próprios eventos; ler é só você
--   5) pro_interesse   — lista "Quero ser avisado" do plano Pro (landing)
--   6) Se a regra "exige licença" (passo 002) já estiver ligada, ela também
--      passa a valer para mei_config e expenses.
--   7) vw_saude_clientes — visão para você ler no SQL Editor (saúde de cada
--      cliente: último acesso, erros, marcos da jornada)
-- ============================================================================

create extension if not exists pgcrypto;

-- 1) MEI ----------------------------------------------------------------------
create table if not exists public.mei_config (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  ativo       boolean not null default true,
  atividade   text    not null default 'comercio' check (atividade in ('comercio','servicos','ambos')),
  abertura    date,
  das_valor   numeric(10,2) check (das_valor is null or das_valor between 0 and 10000),
  das_dia     smallint not null default 20 check (das_dia between 1 and 28),
  updated_at  timestamptz not null default now()
);
alter table public.mei_config enable row level security;
drop policy if exists mei_config_own on public.mei_config;
create policy mei_config_own on public.mei_config
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 2) DESPESAS ----------------------------------------------------------------
create table if not exists public.expenses (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  descricao   text not null check (length(descricao) between 1 and 120),
  categoria   text not null default 'outros'
              check (categoria in ('aluguel','contas','internet','embalagem','transporte','marketing','pessoal','impostos','outros')),
  valor       numeric(12,2) not null check (valor > 0 and valor < 10000000),
  data        date not null default current_date,
  recorrente  boolean not null default false,       -- repete todo mês a partir de "data"
  encerrada_em date,                                -- recorrente que parou (mês final, inclusive)
  created_at  timestamptz not null default now()
);
create index if not exists expenses_user_data_idx on public.expenses (user_id, data desc);
alter table public.expenses enable row level security;
drop policy if exists expenses_own on public.expenses;
create policy expenses_own on public.expenses
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 3) SERVIÇO NO PRODUTO --------------------------------------------------------
alter table public.products add column if not exists is_service boolean not null default false;

-- 4) MEDIÇÃO (DEX) -------------------------------------------------------------
create table if not exists public.app_events (
  id         bigserial primary key,
  user_id    uuid default auth.uid(),
  evento     text not null check (length(evento) between 2 and 40),
  tela       text check (tela is null or length(tela) <= 60),
  detalhe    jsonb check (detalhe is null or length(detalhe::text) <= 2000),
  criado_em  timestamptz not null default now()
);
create index if not exists app_events_user_idx on public.app_events (user_id, criado_em desc);
create index if not exists app_events_evento_idx on public.app_events (evento, criado_em desc);
alter table public.app_events enable row level security;
drop policy if exists app_events_insere_proprio on public.app_events;
create policy app_events_insere_proprio on public.app_events
  for insert to authenticated
  with check (user_id = auth.uid());
-- sem policy de select/update/delete: o cliente não lê nem apaga eventos
revoke all on public.app_events from anon;
grant insert on public.app_events to authenticated;
grant usage, select on sequence public.app_events_id_seq to authenticated;

-- 5) LISTA DO PLANO PRO ---------------------------------------------------------
create table if not exists public.pro_interesse (
  email      text primary key check (length(email) between 6 and 254 and position(chr(64) in email) > 1 and position(' ' in email) = 0),
  origem     text check (origem is null or length(origem) <= 40),
  criado_em  timestamptz not null default now()
);
alter table public.pro_interesse enable row level security;
drop policy if exists pro_interesse_qualquer_um_entra on public.pro_interesse;
create policy pro_interesse_qualquer_um_entra on public.pro_interesse
  for insert to anon, authenticated
  with check (true);
revoke all on public.pro_interesse from anon, authenticated;
grant insert on public.pro_interesse to anon, authenticated;

-- 6) LICENÇA: se o passo 002 já está ligado, vale para as tabelas novas -------
do $$
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'movements'
             and policyname = 'movements_exige_licenca')
     and to_regprocedure('public.has_active_license(text)') is not null then
    execute 'drop policy if exists mei_config_exige_licenca on public.mei_config';
    execute $p$create policy mei_config_exige_licenca on public.mei_config as restrictive for all to authenticated
      using (public.has_active_license(auth.jwt() ->> 'email'))
      with check (public.has_active_license(auth.jwt() ->> 'email'))$p$;
    execute 'drop policy if exists expenses_exige_licenca on public.expenses';
    execute $p$create policy expenses_exige_licenca on public.expenses as restrictive for all to authenticated
      using (public.has_active_license(auth.jwt() ->> 'email'))
      with check (public.has_active_license(auth.jwt() ->> 'email'))$p$;
  end if;
end $$;

-- 7) SAÚDE DE CADA CLIENTE (só para você, no SQL Editor) -----------------------
create or replace view public.vw_saude_clientes with (security_invoker = true) as
select u.email,
       u.created_at::date                                              as conta_criada,
       max(e.criado_em)                                                as ultimo_evento,
       count(*) filter (where e.evento = 'erro' and e.criado_em > now() - interval '7 days')  as erros_7d,
       count(*) filter (where e.evento = 'lento' and e.criado_em > now() - interval '7 days') as lentidao_7d,
       count(*) filter (where e.evento = 'abandono' and e.criado_em > now() - interval '30 days') as abandonos_30d,
       bool_or(e.evento = 'marco' and e.detalhe ->> 'marco' = 'primeiro_produto') as fez_primeiro_produto,
       bool_or(e.evento = 'marco' and e.detalhe ->> 'marco' = 'primeira_venda')   as fez_primeira_venda,
       count(*) filter (where e.evento = 'opiniao' and e.detalhe ->> 'nota' = 'boa')  as opinioes_boas,
       count(*) filter (where e.evento = 'opiniao' and e.detalhe ->> 'nota' = 'ruim') as opinioes_ruins
  from auth.users u
  left join public.app_events e on e.user_id = u.id
 group by u.email, u.created_at;
revoke all on public.vw_saude_clientes from anon, authenticated;

-- CONFERÊNCIA (o SQL Editor mostra só este resultado)
select
  (select count(*) from information_schema.tables where table_schema = 'public'
     and table_name in ('mei_config','expenses','app_events','pro_interesse')) as tabelas_ok_4,
  (select count(*) from information_schema.columns where table_schema = 'public'
     and table_name = 'products' and column_name = 'is_service')               as servico_ok_1,
  (select count(*) from pg_policies where schemaname = 'public'
     and tablename in ('mei_config','expenses','app_events','pro_interesse'))  as regras;
