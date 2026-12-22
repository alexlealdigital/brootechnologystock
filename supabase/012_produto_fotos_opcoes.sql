-- BrooStock 012: fotos extras e opcoes (tamanho, cor) dos produtos da loja virtual
-- ONDE RODAR: Supabase do BROOSTOCK (icazserwvgkiertzboww), SQL Editor.
-- Pode rodar mais de uma vez. Nao apaga nada.

-- 1) Ate 3 fotos alem da principal, e ate 2 grupos de opcoes com ate 12 valores cada
alter table public.products add column if not exists site_fotos text[] not null default '{}';
alter table public.products add column if not exists opcoes jsonb not null default '[]'::jsonb;
alter table public.products drop constraint if exists products_site_fotos_max;
alter table public.products add constraint products_site_fotos_max check (cardinality(site_fotos) <= 3);
alter table public.products drop constraint if exists products_opcoes_formato;
alter table public.products add constraint products_opcoes_formato
  check (jsonb_typeof(opcoes) = 'array' and jsonb_array_length(opcoes) <= 2);

-- 2) A vitrine publica pode ler as duas colunas
grant select (site_fotos, opcoes) on public.products to anon;

-- 3) A venda da loja leva a opcao escolhida para a nota da movimentacao
create or replace function public.conecta_aplicar_pagamento(
  p_pedido uuid, p_seller uuid, p_payment_id text, p_status text, p_valor numeric, p_forma text, p_taxa numeric
) returns text language plpgsql security definer set search_path = public as $$
declare
  v public.pedidos_loja%rowtype; v_item jsonb; v_canal uuid; v_sub numeric;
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
      v_forma::public.payment_method_enum, round(coalesce(p_taxa, 0) * v_sub / v.total, 2), v_canal,
      'Loja virtual - pedido ' || left(v.id::text, 8) || coalesce(' - ' || nullif(v_item->>'opcoes', ''), ''), now());
  end loop;
  update public.pedidos_loja set status = 'pago', mp_payment_id = p_payment_id, forma_pagamento = v_forma,
    taxa = coalesce(p_taxa, 0), pago_em = now(), aplicado_em = now() where id = v.id;
  return 'aplicado';
end $$;
revoke all on function public.conecta_aplicar_pagamento(uuid, uuid, text, text, numeric, text, numeric) from public, anon, authenticated;

-- CONFERENCIA: colunas_2 = 2, publico = true
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'products'
     and column_name in ('site_fotos','opcoes')) as colunas_2,
  has_column_privilege('anon', 'public.products', 'opcoes', 'SELECT') as publico;
