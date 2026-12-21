-- BrooStock — 006: Conecta (loja virtual com o Mercado Pago do próprio lojista)
-- ONDE RODAR: Supabase do BROOSTOCK (icazserwvgkiertzboww), SQL Editor.
--
-- O que faz:
--   1. conecta_mp: guarda a autorização do Mercado Pago de cada lojista (tokens).
--      Ninguém lê essa tabela pelo app: só as funções do servidor (service role).
--   2. pedidos_loja: cada compra feita na loja virtual. O lojista vê os pedidos dele.
--   3. conecta_aplicar_pagamento: quando o Mercado Pago confirma o pagamento, registra
--      a venda (saída) de cada item, uma vez só, mesmo que o aviso chegue repetido.
--   4. Funções pequenas para o app saber se a conta está conectada.
-- Pode rodar mais de uma vez. Não apaga nada que já existe.

create extension if not exists pgcrypto;

-- 1) Autorização do Mercado Pago (segredo: só o servidor lê)
create table if not exists public.conecta_mp (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  mp_user_id    bigint,
  access_token  text not null,
  refresh_token text,
  public_key    text,
  expira_em     timestamptz,
  conectado_em  timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.conecta_mp enable row level security;
revoke all on public.conecta_mp from anon, authenticated;

-- 2) Pedidos da loja virtual
create table if not exists public.pedidos_loja (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  status           text not null default 'pendente'
                   check (status in ('pendente','pago','recusado','cancelado','divergente')),
  itens            jsonb not null,
  total            numeric(12,2) not null check (total > 0),
  comprador_nome   text check (comprador_nome is null or length(comprador_nome) <= 120),
  comprador_email  text check (comprador_email is null or length(comprador_email) <= 254),
  mp_preference_id text,
  mp_payment_id    text unique,
  forma_pagamento  text,
  taxa             numeric(12,2) not null default 0,
  criado_em        timestamptz not null default now(),
  pago_em          timestamptz,
  aplicado_em      timestamptz
);
create index if not exists pedidos_loja_user_idx on public.pedidos_loja (user_id, criado_em desc);
alter table public.pedidos_loja enable row level security;
revoke all on public.pedidos_loja from anon, authenticated;
grant select on public.pedidos_loja to authenticated;
drop policy if exists pedidos_loja_dono_le on public.pedidos_loja;
create policy pedidos_loja_dono_le on public.pedidos_loja
  for select to authenticated using (user_id = auth.uid());

-- 3) Status da conexão, para o dono da conta
create or replace function public.conecta_status()
returns table (conectado boolean, mp_user_id bigint, conectado_em timestamptz)
language sql stable security definer set search_path = public as $$
  select true, c.mp_user_id, c.conectado_em from public.conecta_mp c where c.user_id = auth.uid();
$$;
revoke all on function public.conecta_status() from public, anon;
grant execute on function public.conecta_status() to authenticated;

create or replace function public.conecta_desconectar()
returns void language sql security definer set search_path = public as $$
  delete from public.conecta_mp where user_id = auth.uid();
$$;
revoke all on function public.conecta_desconectar() from public, anon;
grant execute on function public.conecta_desconectar() to authenticated;

-- A loja pública só mostra "Comprar" se o lojista conectou o Mercado Pago
create or replace function public.loja_aceita_pagamento(p_seller uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conecta_mp where user_id = p_seller);
$$;
revoke all on function public.loja_aceita_pagamento(uuid) from public;
grant execute on function public.loja_aceita_pagamento(uuid) to anon, authenticated;

-- 4) Aplica o pagamento confirmado (só o servidor chama)
create or replace function public.conecta_aplicar_pagamento(
  p_pedido uuid, p_seller uuid, p_payment_id text, p_status text,
  p_valor numeric, p_forma text, p_taxa numeric
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v public.pedidos_loja%rowtype;
  v_item jsonb;
  v_canal uuid;
  v_sub numeric;
  v_forma text := case when p_forma in ('credito','debito','pix','dinheiro','boleto') then p_forma else 'pix' end;
begin
  select * into v from public.pedidos_loja where id = p_pedido and user_id = p_seller for update;
  if not found then return 'pedido_inexistente'; end if;
  if v.aplicado_em is not null then return 'ja_aplicado'; end if;

  if p_status <> 'approved' then
    update public.pedidos_loja
       set status = case when p_status in ('rejected') then 'recusado'
                         when p_status in ('cancelled','refunded','charged_back') then 'cancelado'
                         else status end,
           mp_payment_id = coalesce(mp_payment_id, p_payment_id)
     where id = v.id;
    return 'nao_aprovado';
  end if;

  if abs(coalesce(p_valor, 0) - v.total) > 0.01 then
    update public.pedidos_loja set status = 'divergente', mp_payment_id = p_payment_id where id = v.id;
    return 'valor_divergente';
  end if;

  -- canal "Loja virtual" do lojista (cria se não existir; se a tabela exigir outro campo, segue sem canal)
  select id into v_canal from public.channels where user_id = v.user_id and name = 'Loja virtual' limit 1;
  if v_canal is null then
    begin
      insert into public.channels (user_id, name) values (v.user_id, 'Loja virtual') returning id into v_canal;
    exception when others then v_canal := null;
    end;
  end if;

  for v_item in select * from jsonb_array_elements(v.itens) loop
    v_sub := (v_item->>'preco')::numeric * (v_item->>'qtd')::int;
    insert into public.movements
      (user_id, product_id, type, reason, quantity, sale_price, payment_method, fee_amount, channel_id, notes, date)
    values
      (v.user_id, (v_item->>'id')::uuid, 'saida', 'venda', (v_item->>'qtd')::int,
       (v_item->>'preco')::numeric, v_forma::public.payment_method_enum,
       round(coalesce(p_taxa, 0) * v_sub / v.total, 2), v_canal,
       'Loja virtual · pedido ' || left(v.id::text, 8), now());
  end loop;

  update public.pedidos_loja
     set status = 'pago', mp_payment_id = p_payment_id, forma_pagamento = v_forma,
         taxa = coalesce(p_taxa, 0), pago_em = now(), aplicado_em = now()
   where id = v.id;
  return 'aplicado';
end $$;
revoke all on function public.conecta_aplicar_pagamento(uuid, uuid, text, text, numeric, text, numeric) from public, anon, authenticated;

-- CONFERÊNCIA (deve mostrar tabelas_ok = 2 e funcoes_ok = 4)
select
  (select count(*) from information_schema.tables where table_schema = 'public'
     and table_name in ('conecta_mp','pedidos_loja')) as tabelas_ok,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
     and p.proname in ('conecta_status','conecta_desconectar','loja_aceita_pagamento','conecta_aplicar_pagamento')) as funcoes_ok;
