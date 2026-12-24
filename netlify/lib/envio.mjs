// Ponte de entrega: Melhor Envio DO LOJISTA (cada loja conecta a própria conta; o frete sai do saldo dela).
// Variáveis no Netlify (nunca no código):
//   ME_CLIENT_ID, ME_CLIENT_SECRET → aplicativo da Broo no Melhor Envio (Integrações > Área Dev)
//   ME_SANDBOX=1 (opcional)        → usa o ambiente de testes do Melhor Envio
//   ME_EMAIL (opcional)            → e-mail técnico no User-Agent (o Melhor Envio exige um)
// Reaproveita SITE_URL, CONECTA_SEGREDO e o Supabase do Conecta (lib/conecta.mjs).
import { env, sb, UUID } from './conecta.mjs'

export const ME_BASE = () => (env('ME_SANDBOX') === '1' ? 'https://sandbox.melhorenvio.com.br' : 'https://www.melhorenvio.com.br')
const UA = () => `BrooStock (${env('ME_EMAIL') || 'entrega.broo@zohomail.com'})`

// Pede de uma vez tudo o que a etiqueta vai precisar depois, para o lojista não autorizar de novo.
export const ME_ESCOPOS = [
  'users-read', 'shipping-calculate', 'cart-read', 'cart-write', 'shipping-checkout',
  'shipping-generate', 'shipping-print', 'shipping-tracking', 'orders-read',
].join(' ')

export const redirectUriME = () => `${env('SITE_URL').replace(/\/$/, '')}/.netlify/functions/conecta-me-retorno`

export function urlAutorizacao(state) {
  const u = new URL(`${ME_BASE()}/oauth/authorize`)
  u.searchParams.set('client_id', env('ME_CLIENT_ID'))
  u.searchParams.set('redirect_uri', redirectUriME())
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('scope', ME_ESCOPOS)
  u.searchParams.set('state', state)
  return u.toString()
}

async function trocarTokenME(params) {
  const r = await fetch(`${ME_BASE()}/oauth/token`, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': UA() },
    body: JSON.stringify({ client_id: env('ME_CLIENT_ID'), client_secret: env('ME_CLIENT_SECRET'), ...params }),
  })
  const d = await r.json().catch(() => ({}))
  if (!r.ok || !d.access_token) throw new Error(`oauth-me ${r.status}: ${d.message || d.error || 'sem token'}`)
  return d
}

async function salvarTokenME(userId, d, novo) {
  await sb('conecta_me?on_conflict=user_id', {
    method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
    body: [{
      user_id: userId, access_token: d.access_token, refresh_token: d.refresh_token ?? null,
      expira_em: d.expires_in ? new Date(Date.now() + d.expires_in * 1000).toISOString() : null,
      atualizado_em: new Date().toISOString(),
      ...(novo ? { conectado_em: new Date().toISOString() } : {}),
    }],
  })
}

export async function conectarMEComCodigo(userId, code) {
  const d = await trocarTokenME({ grant_type: 'authorization_code', code, redirect_uri: redirectUriME() })
  await salvarTokenME(userId, d, true)
}

/** Token do Melhor Envio do lojista, renovado quando falta menos de 7 dias para vencer. */
export async function tokenME(userId) {
  const rows = await sb(`conecta_me?select=access_token,refresh_token,expira_em&user_id=eq.${userId}`)
  const t = rows && rows[0]
  if (!t) return null
  const venceLogo = t.expira_em && new Date(t.expira_em).getTime() - Date.now() < 7 * 86400000
  if (venceLogo && t.refresh_token) {
    try {
      const d = await trocarTokenME({ grant_type: 'refresh_token', refresh_token: t.refresh_token })
      await salvarTokenME(userId, d, false)
      return d.access_token
    } catch (e) {
      console.error('[envio] falha ao renovar token', e.message)
    }
  }
  return t.access_token
}

export const soDigitos = s => String(s ?? '').replace(/\D/g, '')

/** Produto com peso e as três medidas: dá para cotar. */
export const temMedidas = p => [p.peso_g, p.altura_cm, p.largura_cm, p.comprimento_cm].every(v => Number(v) > 0)

/**
 * Medidas de envio de um produto: as da caixa escolhida (P, M, G...) ou as próprias (sob medida).
 * Devolve { a, l, c, peso_g, caixa_g } ou null se faltar algo.
 */
export function medidasDoProduto(p, caixas) {
  const cx = p.caixa_id ? caixas.find(x => x.id === p.caixa_id) : null
  const peso = Number(p.peso_g)
  if (!(peso > 0)) return null
  if (cx) return { a: Number(cx.altura_cm), l: Number(cx.largura_cm), c: Number(cx.comprimento_cm), peso_g: peso, caixa_g: Number(cx.peso_caixa_g) || 0 }
  if (!temMedidas(p)) return null
  return { a: Number(p.altura_cm), l: Number(p.largura_cm), c: Number(p.comprimento_cm), peso_g: peso, caixa_g: 0 }
}

const ordenar3 = (a, l, c) => [a, l, c].sort((x, y) => y - x)

/**
 * Monta o volume da sacola. Com as caixas da loja: a menor caixa onde cabe tudo (volume total e o
 * maior item, em qualquer posição), com o peso dos produtos + o da caixa vazia. Se nenhuma caixa
 * serve (ou a loja não cadastrou caixas), manda os itens soltos e o Melhor Envio divide em volumes.
 */
export function montarVolume(itens, caixas = []) {
  const med = itens.map(i => ({ i, m: medidasDoProduto(i.p, caixas) }))
  if (med.some(x => !x.m)) return { pacote: null, produtos: [], caixa: null, faltaMedida: true }
  const volTotal = med.reduce((s, { i, m }) => s + m.a * m.l * m.c * i.qtd, 0)
  const pesoItens = med.reduce((s, { i, m }) => s + m.peso_g * i.qtd, 0)
  const maior = med.map(({ m }) => ordenar3(m.a, m.l, m.c)).reduce((acc, d) => acc.map((v, k) => Math.max(v, d[k])), [0, 0, 0])
  const candidatas = [...caixas]
    .map(cx => ({ cx, d: ordenar3(Number(cx.altura_cm), Number(cx.largura_cm), Number(cx.comprimento_cm)) }))
    .filter(({ d }) => d[0] * d[1] * d[2] >= volTotal - 0.01 && d.every((v, k) => v >= maior[k]))
    .sort((x, y) => x.d[0] * x.d[1] * x.d[2] - y.d[0] * y.d[1] * y.d[2])
  if (candidatas.length) {
    const { cx } = candidatas[0]
    const pesoKg = Math.max(0.01, Math.round(pesoItens + (Number(cx.peso_caixa_g) || 0)) / 1000)
    return {
      pacote: { height: Number(cx.altura_cm), width: Number(cx.largura_cm), length: Number(cx.comprimento_cm), weight: pesoKg },
      produtos: [], caixa: { id: cx.id, nome: cx.nome }, faltaMedida: false,
    }
  }
  return {
    pacote: null, caixa: null, faltaMedida: false,
    produtos: med.map(({ i, m }) => ({
      id: String(i.p.id), height: m.a, width: m.l, length: m.c,
      weight: Math.round(m.peso_g + m.caixa_g) / 1000,
      insurance_value: Math.round(Number(i.preco) * 100) / 100, quantity: i.qtd,
    })),
  }
}

/**
 * Cota no Melhor Envio. itens = [{ p: produto do banco, qtd, preco }].
 * Devolve só os serviços disponíveis: [{ id, nome, empresa, preco, prazo }].
 */
export async function cotarME(token, cepOrigem, cepDestino, itens, caixas = []) {
  const volume = montarVolume(itens, caixas)
  const seguro = Math.round(itens.reduce((s, i) => s + Number(i.preco) * i.qtd, 0) * 100) / 100
  const payload = {
    from: { postal_code: soDigitos(cepOrigem) },
    to: { postal_code: soDigitos(cepDestino) },
    ...(volume.pacote
      ? { package: volume.pacote, options: { receipt: false, own_hand: false, insurance_value: seguro } }
      : { products: volume.produtos, options: { receipt: false, own_hand: false } }),
  }
  const r = await fetch(`${ME_BASE()}/api/v2/me/shipment/calculate`, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json', authorization: `Bearer ${token}`, 'user-agent': UA() },
    body: JSON.stringify(payload),
  })
  if (r.status === 401) throw new Error('me-401')
  if (!r.ok) throw new Error(`me-${r.status}`)
  const dados = await r.json()
  return opcoesValidas(dados)
}

export function opcoesValidas(dados) {
  const out = []
  for (const it of Array.isArray(dados) ? dados : []) {
    if (it.error || !it.price) continue
    const preco = Math.round(Number(it.custom_price ?? it.price) * 100) / 100
    if (!(preco > 0)) continue
    out.push({
      id: Number(it.id), nome: String(it.name || ''), empresa: String(it.company?.name || ''),
      preco, prazo: Number(it.custom_delivery_time ?? it.delivery_time) || null,
    })
  }
  return out
}

/** Até 3 opções, como na BrooStore: mais barata, melhor custo-benefício e mais rápida. */
export function curarOpcoes(opcoes) {
  if (!opcoes.length) return []
  const FATOR_DIA = 2
  const prazo = o => o.prazo ?? 999
  const barata = [...opcoes].sort((a, b) => a.preco - b.preco || prazo(a) - prazo(b))[0]
  const rapida = [...opcoes].sort((a, b) => prazo(a) - prazo(b) || a.preco - b.preco)[0]
  const resto = opcoes.filter(o => o.id !== barata.id && o.id !== rapida.id)
  const equilibrio = resto.length ? [...resto].sort((a, b) => a.preco + prazo(a) * FATOR_DIA - (b.preco + prazo(b) * FATOR_DIA))[0] : null
  const sel = []
  const add = (o, destaque) => { if (o && !sel.some(x => x.id === o.id)) sel.push({ ...o, destaque }) }
  add(barata, 'Mais barato')
  add(equilibrio, 'Custo-benefício')
  add(rapida, 'Mais rápido')
  for (const o of opcoes) { if (sel.length >= 3) break; add(o, '') }
  return sel.sort((a, b) => a.preco - b.preco).slice(0, 3)
}

/** Como a loja entrega: linha de loja_entrega + se o envio está de fato pronto (conectado e com CEP). */
export async function entregaDaLoja(seller) {
  const rows = await sb(`loja_entrega?select=retirada,retirada_endereco,combinar,envio,cep_origem&user_id=eq.${seller}`)
  const e = rows && rows[0]
  if (!e) return null
  let envio = false
  if (e.envio && e.cep_origem) {
    const m = await sb(`conecta_me?select=user_id&user_id=eq.${seller}`)
    envio = !!(m && m.length)
  }
  return { retirada: !!e.retirada, retiradaEndereco: e.retirada_endereco || '', combinar: !!e.combinar, envio, cepOrigem: e.cep_origem || '' }
}

const UF = /^[A-Z]{2}$/
/** Endereço do comprador para o envio: só o necessário, limpo e com tamanho limitado. */
export function enderecoValido(a) {
  if (!a || typeof a !== 'object') return null
  const t = (v, n) => String(v ?? '').trim().slice(0, n)
  const e = {
    cep: soDigitos(a.cep).slice(0, 8), rua: t(a.rua, 120), numero: t(a.numero, 20), complemento: t(a.complemento, 60),
    bairro: t(a.bairro, 60), cidade: t(a.cidade, 60), uf: t(a.uf, 2).toUpperCase(),
  }
  if (e.cep.length !== 8 || !e.rua || !e.numero || !e.bairro || !e.cidade || !UF.test(e.uf)) return null
  return e
}

export async function itensDoBanco(seller, itens) {
  const soma = new Map()
  for (const it of itens) {
    const id = String(it.id || ''), qtd = Math.floor(Number(it.qtd))
    if (!UUID.test(id) || !(qtd >= 1 && qtd <= 99)) return null
    soma.set(id, (soma.get(id) || 0) + qtd)
  }
  if (!soma.size || soma.size > 20) return null
  const ids = [...soma.keys()]
  const filtro = `user_id=eq.${seller}&is_published=eq.true&id=in.(${ids.join(',')})`
  const base = 'id,sale_price,unit_price,peso_g,altura_cm,largura_cm,comprimento_cm'
  let prods
  try { prods = await sb(`products?select=${base},caixa_id&${filtro}`) } catch { prods = await sb(`products?select=${base}&${filtro}`) } // antes do SQL 015
  if (!prods || prods.length !== ids.length) return null
  return prods.map(p => ({ p, qtd: soma.get(p.id), preco: Number(p.sale_price || p.unit_price) }))
}

/** Cotação do envio para a sacola; [] quando não dá (sem medidas, CEP fora de área etc.). */
export async function cotarSacola(seller, entrega, itens, cep) {
  if (!entrega?.envio || soDigitos(cep).length !== 8) return { opcoes: [], motivo: 'cep' }
  const caixas = await caixasDaLoja(seller)
  if (montarVolume(itens, caixas).faltaMedida) return { opcoes: [], motivo: 'medidas' }
  const token = await tokenME(seller)
  if (!token) return { opcoes: [], motivo: 'conexao' }
  try {
    return { opcoes: curarOpcoes(await cotarME(token, entrega.cepOrigem, cep, itens, caixas)), motivo: null }
  } catch (e) {
    console.error('[envio] cotação', e.message)
    return { opcoes: [], motivo: 'cotacao' }
  }
}


/** Caixas cadastradas pela loja ([] antes do SQL 015 ou se não houver). */
export async function caixasDaLoja(seller) {
  try {
    const r = await sb(`loja_caixas?select=id,nome,altura_cm,largura_cm,comprimento_cm,peso_caixa_g&user_id=eq.${seller}&order=ordem`)
    return Array.isArray(r) ? r : []
  } catch {
    return []
  }
}
