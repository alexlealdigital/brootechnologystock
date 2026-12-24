// Cria o pedido e o pagamento no Mercado Pago DO LOJISTA. Preço e estoque saem do banco, nunca do navegador.
import { env, json, faltando, sb, tokenDoLojista, UUID } from '../lib/conecta.mjs'
import { validarEscolha } from '../lib/opcoes.mjs'
import { cotarSacola, enderecoValido, entregaDaLoja, itensDoBanco, soDigitos } from '../lib/envio.mjs'

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/

/**
 * Entrega escolhida pelo comprador, conferida com o que a loja oferece. Loja que ainda não
 * configurou entregas segue como antes (sem etapa de entrega). O frete do envio é recotado aqui.
 * Devolve { entrega, frete } ou { erro }.
 */
async function resolverEntrega(seller, pedido, itensBrutos) {
  const loja = await entregaDaLoja(seller)
  if (!loja) return { entrega: null, frete: 0 }
  const tipo = String(pedido?.tipo || '')
  const telefone = soDigitos(pedido?.telefone).slice(0, 13)
  if (tipo === 'retirada' && loja.retirada) return { entrega: { tipo, endereco_loja: loja.retiradaEndereco || null }, frete: 0 }
  if (tipo === 'combinar' && loja.combinar) {
    if (telefone.length < 10) return { erro: 'telefone' }
    return { entrega: { tipo, telefone }, frete: 0 }
  }
  if (tipo === 'envio' && loja.envio) {
    const endereco = enderecoValido(pedido?.endereco)
    if (!endereco) return { erro: 'endereco' }
    if (telefone.length < 10) return { erro: 'telefone' }
    const itens = await itensDoBanco(seller, itensBrutos)
    if (!itens) return { erro: 'indisponivel' }
    const { opcoes } = await cotarSacola(seller, loja, itens, endereco.cep)
    const s = opcoes.find(o => o.id === Number(pedido?.servico))
    if (!s) return { erro: 'frete' } // a cotação mudou ou o serviço saiu: o comprador recalcula
    return {
      entrega: { tipo, servico: { id: s.id, nome: s.nome, empresa: s.empresa, prazo: s.prazo }, endereco, telefone },
      frete: s.preco,
    }
  }
  return { erro: 'entrega' }
}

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
  // Mesmo produto com opções diferentes (M e G) vira duas linhas; o estoque é conferido pela soma
  const pedidos = new Map()
  for (const it of itens) {
    const id = String(it.id || ''), qtd = Math.floor(Number(it.qtd))
    if (!UUID.test(id) || !(qtd >= 1 && qtd <= 99)) return json(400, { erro: 'itens' })
    const escolha = it.opcoes && typeof it.opcoes === 'object' ? it.opcoes : {}
    const chave = `${id}|${JSON.stringify(Object.entries(escolha).sort())}`
    const atual = pedidos.get(chave)
    pedidos.set(chave, { id, escolha, qtd: (atual?.qtd || 0) + qtd })
  }

  try {
    const token = await tokenDoLojista(seller)
    if (!token) return json(409, { erro: 'sem_pagamento' })

    const ids = [...new Set([...pedidos.values()].map(p => p.id))]
    const filtro = `user_id=eq.${seller}&is_published=eq.true&is_visible_on_site=eq.true&id=in.(${ids.join(',')})`
    let prods
    try {
      prods = await sb(`products?select=id,name,site_title,sale_price,unit_price,quantity,image_url,opcoes&${filtro}`)
    } catch {
      prods = await sb(`products?select=id,name,site_title,sale_price,unit_price,quantity,image_url&${filtro}`) // antes do SQL 012
    }
    if (!prods || prods.length !== ids.length) return json(409, { erro: 'indisponivel' })
    const porId = new Map(prods.map(p => [p.id, p]))

    const somaPorProduto = new Map()
    for (const pd of pedidos.values()) somaPorProduto.set(pd.id, (somaPorProduto.get(pd.id) || 0) + pd.qtd)

    const linhas = []
    for (const pd of pedidos.values()) {
      const p = porId.get(pd.id)
      const nomeP = p.site_title || p.name
      const preco = Number(p.sale_price || p.unit_price)
      if (!(preco > 0)) return json(409, { erro: 'indisponivel', produto: p.name })
      const rotulo = validarEscolha(p.opcoes, pd.escolha)
      if (rotulo === null) return json(409, { erro: 'opcoes', produto: nomeP })
      if (Number(p.quantity) < somaPorProduto.get(pd.id)) return json(409, { erro: 'estoque', produto: nomeP, disponivel: Number(p.quantity) })
      linhas.push({ id: p.id, nome: rotulo ? `${nomeP} · ${rotulo}` : nomeP, opcoes: rotulo || null, qtd: pd.qtd, preco: Math.round(preco * 100) / 100, foto: p.image_url || null })
    }
    const subtotal = Math.round(linhas.reduce((s, l) => s + l.preco * l.qtd, 0) * 100) / 100
    const ent = await resolverEntrega(seller, b.entrega, itens)
    if (ent.erro) return json(409, { erro: ent.erro })
    const frete = Math.round(Number(ent.frete || 0) * 100) / 100
    const total = Math.round((subtotal + frete) * 100) / 100

    const [pedido] = await sb('pedidos_loja', {
      method: 'POST', prefer: 'return=representation',
      body: [{ user_id: seller, itens: linhas.map(({ id, nome, qtd, preco, opcoes }) => ({ id, nome, qtd, preco, ...(opcoes ? { opcoes } : {}) })), total, frete, entrega: ent.entrega, comprador_nome: nome, comprador_email: email }],
    })

    const site = env('SITE_URL').replace(/\/$/, '')
    const pct = Math.max(0, Math.min(10, Number(env('CONECTA_COMISSAO_PCT') || 0)))
    const pref = {
      items: [
        ...linhas.map(l => ({ id: l.id, title: l.nome.slice(0, 250), quantity: l.qtd, unit_price: l.preco, currency_id: 'BRL', ...(l.foto ? { picture_url: l.foto } : {}) })),
        ...(frete > 0 ? [{ id: 'frete', title: `Frete · ${ent.entrega.servico.empresa} ${ent.entrega.servico.nome}`.trim().slice(0, 250), quantity: 1, unit_price: frete, currency_id: 'BRL' }] : []),
      ],
      payer: { name: nome, email },
      external_reference: pedido.id,
      notification_url: `${site}/.netlify/functions/loja-webhook?seller=${seller}`,
      back_urls: {
        success: `${site}/loja/${seller}?pedido=${pedido.id}&status=ok`,
        pending: `${site}/loja/${seller}?pedido=${pedido.id}&status=pendente`,
        failure: `${site}/loja/${seller}?pedido=${pedido.id}&status=falhou`,
      },
      auto_return: 'approved',
      ...(pct > 0 ? { marketplace_fee: Math.round(subtotal * pct) / 100 } : {}),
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
