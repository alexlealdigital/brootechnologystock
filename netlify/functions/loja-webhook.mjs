// Aviso do Mercado Pago. Não confiamos no corpo: buscamos o pagamento na API com o token do lojista
// e só então registramos a venda (uma vez só, mesmo com avisos repetidos).
import { json, sb, tokenDoLojista, UUID } from '../lib/conecta.mjs'

const FORMA = { credit_card: 'credito', debit_card: 'debito', prepaid_card: 'debito', bank_transfer: 'pix', ticket: 'boleto', account_money: 'pix', atm: 'boleto' }

export default async (req) => {
  const url = new URL(req.url)
  const seller = url.searchParams.get('seller') || ''
  if (!UUID.test(seller)) return json(200, { ok: true, ignorado: 'loja' })
  let b = {}
  try { b = await req.json() } catch { /* MP às vezes manda só a query */ }
  const tipo = b.type || b.topic || url.searchParams.get('type') || url.searchParams.get('topic')
  const id = String((b.data && b.data.id) || url.searchParams.get('data.id') || url.searchParams.get('id') || '')
  if (tipo !== 'payment' || !/^\d+$/.test(id)) return json(200, { ok: true, ignorado: tipo || 'sem_tipo' })

  try {
    const token = await tokenDoLojista(seller)
    if (!token) return json(200, { ok: true, ignorado: 'sem_conexao' })
    const r = await fetch(`https://api.mercadopago.com/v1/payments/${id}`, { headers: { authorization: `Bearer ${token}` } })
    if (!r.ok) return json(502, { erro: 'consulta' }) // o MP tenta de novo
    const p = await r.json()
    const pedido = String(p.external_reference || '')
    if (!UUID.test(pedido)) return json(200, { ok: true, ignorado: 'referencia' })
    const taxa = (p.fee_details || []).reduce((s, f) => s + Number(f.amount || 0), 0)
    const forma = FORMA[p.payment_type_id] || 'pix'
    const res = await sb('rpc/conecta_aplicar_pagamento', {
      method: 'POST',
      body: { p_pedido: pedido, p_seller: seller, p_payment_id: String(p.id), p_status: String(p.status), p_valor: Number(p.transaction_amount), p_forma: forma, p_taxa: Math.round(taxa * 100) / 100 },
    })
    return json(200, { ok: true, resultado: res })
  } catch (e) {
    console.error('[loja] webhook', e.message)
    return json(500, { erro: 'interno' })
  }
}
