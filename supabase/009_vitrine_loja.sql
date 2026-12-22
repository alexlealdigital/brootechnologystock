-- BrooStock 009: vitrine da loja virtual (dados da empresa, logo, cor e produtos em destaque)
-- ONDE RODAR: Supabase do BROOSTOCK (icazserwvgkiertzboww), SQL Editor.
-- Pode rodar mais de uma vez. Não apaga nada.

-- 1) Dados da vitrine de cada lojista
create table if not exists public.loja_config (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  nome          text check (nome is null or length(nome) <= 60),
  slogan        text check (slogan is null or length(slogan) <= 90),
  logo_url      text check (logo_url is null or length(logo_url) <= 500),
  cor           text not null default '#17B0CF' check (cor ~ '^#[0-9A-Fa-f]{6}$'),
  whatsapp      text check (whatsapp is null or whatsapp ~ '^[0-9]{10,13}$'),
  instagram     text check (instagram is null or instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  cidade        text check (cidade is null or length(cidade) <= 60),
  endereco      text check (endereco is null or length(endereco) <= 140),
  horario       text check (horario is null or length(horario) <= 90),
  documento     text check (documento is null or length(documento) <= 20),
  sobre         text check (sobre is null or length(sobre) <= 400),
  atualizado_em timestamptz not null default now()
);
alter table public.loja_config enable row level security;
revoke all on public.loja_config from anon, authenticated;
grant select, insert, update on public.loja_config to authenticated;

drop policy if exists loja_config_dono on public.loja_config;
create policy loja_config_dono on public.loja_config
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 2) Leitura pública da vitrine (só estes campos)
create or replace function public.loja_publica(p_seller uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'nome', c.nome, 'slogan', c.slogan, 'logo_url', c.logo_url, 'cor', c.cor,
    'whatsapp', c.whatsapp, 'instagram', c.instagram, 'cidade', c.cidade,
    'endereco', c.endereco, 'horario', c.horario, 'documento', c.documento, 'sobre', c.sobre)
  from public.loja_config c where c.user_id = p_seller;
$$;
revoke all on function public.loja_publica(uuid) from public;
grant execute on function public.loja_publica(uuid) to anon, authenticated;

-- 3) Produto em destaque (escolhido pelo lojista)
alter table public.products add column if not exists destaque boolean not null default false;
grant select (destaque) on public.products to anon;

-- CONFERÊNCIA: tabela_1 = 1, funcao_1 = 1, destaque_1 = 1, destaque_publico = true
select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'loja_config') as tabela_1,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'loja_publica') as funcao_1,
  (select count(*) from information_schema.columns where table_schema = 'public'
     and table_name = 'products' and column_name = 'destaque') as destaque_1,
  has_column_privilege('anon', 'public.products', 'destaque', 'SELECT') as destaque_publico;
