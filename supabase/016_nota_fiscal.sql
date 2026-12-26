-- 016 · Nota fiscal (ponte Focus NFe) · projeto BrooStock (icazserwvgkiertzboww)
--  1. products: NCM e origem da mercadoria (o BrooStock sugere, o lojista confirma com um toque).
--  2. fiscal_empresa: dados fiscais da loja (o dono lê; quem grava é o servidor, junto com a Focus).
--  3. fiscal_tokens: tokens da empresa na Focus (só o servidor lê).
--  4. notas_fiscais: cada nota emitida, com status, número e links do PDF e do XML.
--  5. fiscal_resumo(): notas valendo no mês e o limite do plano.
-- Pode rodar de novo sem problema.

-- 1) Produto
alter table public.products add column if not exists ncm text check (ncm is null or ncm ~ '^[0-9]{8}$');
alter table public.products add column if not exists origem smallint not null default 0 check (origem between 0 and 8);

-- 2) Dados fiscais da loja
create table if not exists public.fiscal_empresa (
  user_id              uuid primary key references auth.users(id) on delete cascade,
  cnpj                 text not null check (cnpj ~ '^[0-9]{14}$'),
  razao_social         text not null check (length(razao_social) between 2 and 120),
  nome_fantasia        text check (nome_fantasia is null or length(nome_fantasia) <= 60),
  regime               smallint not null default 4 check (regime in (1, 2, 3, 4)),
  inscricao_estadual   text check (inscricao_estadual is null or inscricao_estadual ~ '^[0-9]{2,14}$'),
  inscricao_municipal  text check (inscricao_municipal is null or inscricao_municipal ~ '^[0-9A-Za-z]{1,20}$'),
  cep                  text not null check (cep ~ '^[0-9]{8}$'),
  logradouro           text not null check (length(logradouro) between 2 and 120),
  numero               text not null check (length(numero) between 1 and 20),
  complemento          text check (complemento is null or length(complemento) <= 60),
  bairro               text not null check (length(bairro) between 1 and 60),
  municipio            text not null check (length(municipio) between 2 and 60),
  uf                   text not null check (uf ~ '^[A-Z]{2}$'),
  codigo_municipio     text check (codigo_municipio is null or codigo_municipio ~ '^[0-9]{7}$'),
  telefone             text check (telefone is null or telefone ~ '^[0-9]{10,11}$'),
  email                text check (email is null or length(email) <= 254),
  nfe                  boolean not null default true,
  nfse                 boolean not null default false,
  codigo_servico       text check (codigo_servico is null or codigo_servico ~ '^[0-9]{6}$'),
  descricao_servico    text check (descricao_servico is null or length(descricao_servico) <= 400),
  focus_id             bigint,
  certificado_validade timestamptz,
  ambiente             text not null default 'homologacao' check (ambiente in ('homologacao', 'producao')),
  limite_mes           int not null default 100 check (limite_mes between 0 and 100000),
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now()
);
alter table public.fiscal_empresa enable row level security;
revoke all on public.fiscal_empresa from anon, authenticated;
grant select on public.fiscal_empresa to authenticated;
drop policy if exists fiscal_empresa_dono_le on public.fiscal_empresa;
create policy fiscal_empresa_dono_le on public.fiscal_empresa
  for select to authenticated using (user_id = auth.uid());

-- 3) Tokens da empresa na Focus: ninguém lê pelo app, só o servidor (service role)
create table if not exists public.fiscal_tokens (
  user_id           uuid primary key references auth.users(id) on delete cascade,
  token_homologacao text,
  token_producao    text,
  atualizado_em     timestamptz not null default now()
);
alter table public.fiscal_tokens enable row level security;
revoke all on public.fiscal_tokens from anon, authenticated;

-- 4) Notas emitidas
create table if not exists public.notas_fiscais (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  pedido_id     uuid references public.pedidos_loja(id) on delete set null,
  tipo          text not null check (tipo in ('nfe', 'nfse')),
  ambiente      text not null check (ambiente in ('homologacao', 'producao')),
  ref           text not null unique check (ref ~ '^[a-z0-9-]{6,50}$'),
  status        text not null default 'processando' check (status in ('processando', 'autorizada', 'erro', 'cancelada')),
  numero        text,
  serie         text,
  chave         text,
  mensagem      text check (mensagem is null or length(mensagem) <= 1000),
  danfe_url     text,
  xml_url       text,
  valor         numeric(12,2) not null default 0,
  destinatario  text check (destinatario is null or length(destinatario) <= 120),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists notas_fiscais_user_idx on public.notas_fiscais (user_id, criado_em desc);
create index if not exists notas_fiscais_pedido_idx on public.notas_fiscais (pedido_id);
-- No máximo uma nota viva (processando ou autorizada) por pedido em cada ambiente (ajuste da 017)
create unique index if not exists notas_fiscais_uma_por_pedido_ambiente on public.notas_fiscais (pedido_id, ambiente)
  where pedido_id is not null and status in ('processando', 'autorizada');
create unique index if not exists fiscal_empresa_cnpj_unico on public.fiscal_empresa (cnpj);
alter table public.notas_fiscais enable row level security;
revoke all on public.notas_fiscais from anon, authenticated;
grant select on public.notas_fiscais to authenticated;
drop policy if exists notas_fiscais_dono_le on public.notas_fiscais;
create policy notas_fiscais_dono_le on public.notas_fiscais
  for select to authenticated using (user_id = auth.uid());

-- 5) Resumo do mês (notas valendo; as de teste não contam)
create or replace function public.fiscal_notas_mes(p_user uuid)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.notas_fiscais
   where user_id = p_user and ambiente = 'producao' and status in ('processando', 'autorizada')
     and criado_em >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
$$;
revoke all on function public.fiscal_notas_mes(uuid) from public, anon, authenticated;

create or replace function public.fiscal_resumo()
returns table (notas_mes int, limite_mes int, ambiente text)
language sql stable security definer set search_path = public as $$
  select public.fiscal_notas_mes(auth.uid()), e.limite_mes, e.ambiente
    from public.fiscal_empresa e where e.user_id = auth.uid();
$$;
revoke all on function public.fiscal_resumo() from public, anon;
grant execute on function public.fiscal_resumo() to authenticated;

-- CONFERENCIA: colunas_produto_2 = 2, tabelas_3 = 3, funcoes_2 = 2
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'products'
     and column_name in ('ncm', 'origem')) as colunas_produto_2,
  (select count(*) from information_schema.tables where table_schema = 'public'
     and table_name in ('fiscal_empresa', 'fiscal_tokens', 'notas_fiscais')) as tabelas_3,
  (select count(*) from pg_proc where proname in ('fiscal_notas_mes', 'fiscal_resumo')) as funcoes_2;
