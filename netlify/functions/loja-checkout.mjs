// Cria o pedido e o pagamento no Mercado Pago DO LOJISTA. Preço e estoque saem do banco, nunca do navegador.
import { env, json, faltando, sb, tokenDoLojista, UUID } from '../lib/conecta.mjs'

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/

export default async (req) => {
  if (req.method !== 'POST') return json(405, { erro: 'metodo' })
  if (faltando(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SITE_URL']).length) return json(503, { erro: 'configuracao' })
  let b
  try { b = await req.json() } catch { return json(400, { erro: 'corpo' }) }
  const seller = String(b.seller || '')
  const nome = String(b.nome || '').trim().slice(0, 120)
  const email = String(b.email || '').trim().toLowerCase()
  const itens = Array.isArray(b.itens) ? b.itens : []
  if (!UUID.test(seller)) return json(400, { erro: 'loja' })
  if (!nome || !EMAIL.test(email)) return json(400, { erro: 'comprador' })
  if (!itens.length || itens.length > 20) return json(400, { erro: 'itens' })
  const pedidos = new Map()
  for (const it of itens) {
    const id = String(it.id || ''), qtd = Math.floor(Number(it.qtd))
    if (!UUID.test(id) || !(qtd >= 1 && qtd <= 99)) return json(400, { erro: 'itens' })
    pedidos.set(id, (pedidos.get(id) || 0) + qtd)
  }

  try {
    const token = await tokenDoLojista(seller)
    if (!token) return json(409, { erro: 'sem_pagamento' })

    const ids = [...pedidos.keys()].join(',')
    const prods = await sb(`products?select=id,name,site_title,sale_price,unit_price,quantity,image_url&user_id=eq.${seller}&is_published=eq.true&is_visible_on_site=eq.true&id=in.(${ids})`)
    if (!prods || prods.length !== pedidos.size) return json(409, { erro: 'indisponivel' })

    const linhas = []
    for (const p of prods) {
      const qtd = pedidos.get(p.id)
      const preco = Number(p.sale_price || p.unit_price)
      if (!(preco > 0)) return json(409, { erro: 'indisponivel', produto: p.name })
      if (Number(p.quantity) < qtd) return json(409, { erro: 'estoque', produto: p.site_title || p.name, disponivel: Number(p.quantity) })
      linhas.push({ id: p.id, nome: p.site_title || p.name, qtd, preco: Math.round(preco * 100) / 100, foto: p.image_url || null })
    }
    const total = Math.round(linhas.reduce((s, l) => s + l.preco * l.qtd, 0) * 100) / 100

    const [pedido] = await sb('pedidos_loja', {
      method: 'POST', prefer: 'return=representation',
      body: [{ user_id: seller, itens: linhas.map(({ id, nome, qtd, preco }) => ({ id, nome, qtd, preco })), total, comprador_nome: nome, comprador_email: email }],
    })

    const site = env('SITE_URL').replace(/\/$/, '')
    const pct = Math.max(0, Math.min(10, Number(env('CONECTA_COMISSAO_PCT') || 0)))
    const pref = {
      items: linhas.map(l => ({ id: l.id, title: l.nome.slice(0, 250), quantity: l.qtd, unit_price: l.preco, currency_id: 'BRL', ...(l.foto ? { picture_url: l.foto } : {}) })),
      payer: { name: nome, email },
      external_reference: pedido.id,
      notification_url: `${site}/.netlify/functions/loja-webhook?seller=${seller}`,
      back_urls: {
        success: `${site}/loja/${seller}?pedido=${pedido.id}&status=ok`,
        pending: `${site}/loja/${seller}?pedido=${pedido.id}&status=pendente`,
        failure: `${site}/loja/${seller}?pedido=${pedido.id}&status=falhou`,
      },
      auto_return: 'approved',
      ...(pct > 0 ? { marketplace_fee: Math.round(total * pct) / 100 } : {}),
    }
    const r = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'x-idempotency-key': pedido.id },
      body: JSON.stringify(pref),
    })
    const d = await r.json().catch(() => ({}))
    if (!r.ok || !d.init_point) {
      console.error('[loja] preferência', r.status, d.message || '')
      return json(502, { erro: 'mercadopago' })
    }
    await sb(`pedidos_loja?id=eq.${pedido.id}`, { method: 'PATCH', body: { mp_preference_id: d.id }, prefer: 'return=minimal' })
    return json(200, { url: d.init_point, pedido: pedido.id, total })
  } catch (e) {
    console.error('[loja] checkout', e.message)
    return json(500, { erro: 'interno' })
  }
}
