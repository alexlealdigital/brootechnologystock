-- BrooStock — 005: aceita "dinheiro" como forma de pagamento.
-- ONDE RODAR: Supabase do BROOSTOCK (icazserwvgkiertzboww), SQL Editor. Rodado em 21/12/2026.
-- A coluna movements.payment_method usa o tipo payment_method_enum; basta acrescentar o valor.
alter type public.payment_method_enum add value if not exists 'dinheiro';

-- CONFERÊNCIA (rode separado): a lista deve terminar com dinheiro
-- select unnest(enum_range(null::public.payment_method_enum)) as formas;
