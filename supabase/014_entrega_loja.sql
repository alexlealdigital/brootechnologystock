-- 014 · Entrega da loja virtual (ponte de entrega)
-- Projeto Supabase: BrooStock (icazserwvgkiertzboww). Rodar com "Run without RLS".
-- Idempotente: pode rodar de novo sem estragar nada.
--
-- O que faz:
--  1. products: peso e medidas da embalagem (para cotar o frete).
--  2. loja_entrega: como o cliente recebe (retirar, combinar no WhatsApp, envio pelo Melhor Envio).
--  3. conecta_me: token do Melhor Envio DO LOJISTA (só o servidor lê).
--  4. pedidos_loja: frete e entrega escolhida em cada pedido.
--  5. RPCs: loja_entrega_publica (loja aberta), conecta_me_status / conecta_me_desconectar (app).
--  6. conecta_aplicar_pagamento: a taxa do Mercado Pago passa a ser dividida só pelos produtos
--     (o frete entra no total pago, mas não é venda de produto).

-- 1. Peso e medidas
alter table public.products add column if not exists peso_g integer check (peso_g is null or peso_g between 1 and 30000);
alter table public.products add column if not exists altura_cm numeric(5,1) check (altura_cm is null or altura_cm between 0.5 and 200);
alter table public.products add column if not exists largura_cm numeric(5,1) check (largura_cm is null or largura_cm between 0.5 and 200);
alter table public.products add column if not exists comprimento_cm numeric(5,1) check (comprimento_cm is null or comprimento_cm between 0.5 and 200);
grant select (peso_g, altura_cm, largura_cm, comprimento_cm) on public.products to anon;

-- 2. Como o cliente recebe
create table if not exists public.loja_entrega (
  user_id           uuid primary key references auth.users(id) on delete cascade,
  retirada          boolean not null default false,
  retirada_endereco text check (retirada_endereco is null or length(retirada_endereco) <= 160),
  combinar          boolean not null default false,
  envio             boolean not null default false,
  cep_origem        text check (cep_origem is null or cep_origem ~ '^[0-9]{8}$'),
  atualizado_em     timestamptz not null default now()
);
alter table public.loja_entrega enable row level security;
revoke all on public.loja_entrega from anon, authenticated;
grant select, insert, update on public.loja_entrega to authenticated;
drop policy if exists loja_entrega_dono on public.loja_entrega;
create policy loja_entrega_dono on public.loja_entrega
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 3. Token do Melhor Envio do lojista (nenhuma policy: só a service role do servidor lê e grava)
create table if not exists public.conecta_me (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  access_token  text not null,
  refresh_token text,
  expira_em     timestamptz,
  conectado_em  timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.conecta_me enable row level security;
revoke all on public.conecta_me from anon, authenticated;

-- 4. Frete e entrega no pedido
alter table public.pedidos_loja add column if not exists frete numeric(12,2) not null default 0 check (frete >= 0);
alter table public.pedidos_loja add column if not exists entrega jsonb;
alter table public.pedidos_loja add column if not exists rastreio text;

-- 5. RPCs
create or replace function public.loja_entrega_publica(p_seller uuid)
returns table (retirada boolean, retirada_endereco text, combinar boolean, envio boolean)
language sql stable security definer set search_path = public as $$
  select e.retirada,
         case when e.retirada then e.retirada_endereco end,
         e.combinar,
         e.envio and e.cep_origem is not null and exists (select 1 from public.conecta_me m where m.user_id = e.user_id)
  from public.loja_entrega e where e.user_id = p_seller;
$$;
revoke all on function public.loja_entrega_publica(uuid) from public;
grant execute on function public.loja_entrega_publica(uuid) to anon, authenticated;

create or replace function public.conecta_me_status()
returns table (conectado boolean, conectado_em timestamptz)
language sql stable security definer set search_path = public as $$
  select true, m.conectado_em from public.conecta_me m where m.user_id = auth.uid();
$$;
revoke all on function public.conecta_me_status() from public, anon;
grant execute on function public.conecta_me_status() to authenticated;

create or replace function public.conecta_me_desconectar()
returns void language sql security definer set search_path = public as $$
  delete from public.conecta_me where user_id = auth.uid();
$$;
revoke all on function public.conecta_me_desconectar() from public, anon;
grant execute on function public.conecta_me_desconectar() to authenticated;

-- 6. Pagamento: igual ao do SQL 012, com a taxa dividida só pelos produtos (total - frete)
create or replace function public.conecta_aplicar_pagamento(
  p_pedido uuid, p_seller uuid, p_payment_id text, p_status text, p_valor numeric, p_forma text, p_taxa numeric
) returns text language plpgsql security definer set search_path = public as $$
declare
  v public.pedidos_loja%rowtype; v_item jsonb; v_canal uuid; v_sub numeric; v_base numeric;
  v_forma text := case when p_forma in ('credito','debito','pix','dinheiro','boleto') then p_forma else 'pix' end;
begin
  select * into v from public.pedidos_loja where id = p_pedido and user_id = p_seller for update;
  if not found then return 'pedido_inexistente'; end if;
  if v.aplicado_em is not null then return 'ja_aplicado'; end if;
  if p_status <> 'approved' then
    update public.pedidos_loja set status = case when p_status = 'rejected' then 'recusado'
      when p_status in ('cancelled','refunded','charged_back') then 'cancelado' else status end,
      mp_payment_id = coalesce(mp_payment_id, p_payment_id) where id = v.id;
    return 'nao_aprovado';
  end if;
  if abs(coalesce(p_valor, 0) - v.total) > 0.01 then
    update public.pedidos_loja set status = 'divergente', mp_payment_id = p_payment_id where id = v.id;
    return 'valor_divergente';
  end if;
  v_base := greatest(v.total - coalesce(v.frete, 0), 0.01);
  select id into v_canal from public.channels where user_id = v.user_id and name = 'Loja virtual' limit 1;
  if v_canal is null then
    begin
      insert into public.channels (user_id, name) values (v.user_id, 'Loja virtual') returning id into v_canal;
    exception when others then v_canal := null;
    end;
  end if;
  for v_item in select * from jsonb_array_elements(v.itens) loop
    v_sub := (v_item->>'preco')::numeric * (v_item->>'qtd')::int;
    insert into public.movements (user_id, product_id, type, reason, quantity, sale_price, payment_method, fee_amount, channel_id, notes, date)
    values (v.user_id, (v_item->>'id')::uuid, 'saida', 'venda', (v_item->>'qtd')::int, (v_item->>'preco')::numeric,
      v_forma::public.payment_method_enum, round(coalesce(p_taxa, 0) * v_sub / v_base, 2), v_canal,
      'Loja virtual - pedido ' || left(v.id::text, 8) || coalesce(' - ' || nullif(v_item->>'opcoes', ''), ''), now());
  end loop;
  update public.pedidos_loja set status = 'pago', mp_payment_id = p_payment_id, forma_pagamento = v_forma,
    taxa = coalesce(p_taxa, 0), pago_em = now(), aplicado_em = now() where id = v.id;
  return 'aplicado';
end $$;
revoke all on function public.conecta_aplicar_pagamento(uuid, uuid, text, text, numeric, text, numeric) from public, anon, authenticated;

-- CONFERENCIA: medidas_4 = 4, tabelas_2 = 2, colunas_pedido_3 = 3
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'products'
     and column_name in ('peso_g','altura_cm','largura_cm','comprimento_cm')) as medidas_4,
  (select count(*) from information_schema.tables where table_schema = 'public'
     and table_name in ('loja_entrega','conecta_me')) as tabelas_2,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'pedidos_loja'
     and column_name in ('frete','entrega','rastreio')) as colunas_pedido_3;
