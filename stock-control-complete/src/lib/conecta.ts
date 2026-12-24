import { supabase } from '@/lib/supabase'
import type { EscolhaEntrega } from '@/lib/entrega'

/** Conecta: loja virtual que recebe no Mercado Pago do próprio lojista. */
export type StatusConexao = { conectado: boolean; desde: string | null; disponivel: boolean }

export async function statusConexao(): Promise<StatusConexao> {
  const { data, error } = await supabase.rpc('conecta_status')
  if (error) return { conectado: false, desde: null, disponivel: false } // SQL 006 ainda não rodou
  const linha = Array.isArray(data) ? data[0] : null
  return { conectado: !!linha?.conectado, desde: linha?.conectado_em ?? null, disponivel: true }
}

/** Abre a tela de autorização do Mercado Pago. Devolve o motivo quando não dá. */
export async function conectarMercadoPago(): Promise<'ok' | 'pro' | 'configuracao' | 'erro'> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) return 'erro'
  try {
    const r = await fetch('/.netlify/functions/conecta-mp-inicio', { method: 'POST', headers: { authorization: `Bearer ${token}` } })
    const d = await r.json().catch(() => ({}))
    if (r.status === 403) return 'pro'
    if (r.status === 503) return 'configuracao'
    if (!r.ok || !d.url) return 'erro'
    window.location.href = d.url
    return 'ok'
  } catch {
    return 'erro'
  }
}

export async function desconectarMercadoPago(): Promise<boolean> {
  const { error } = await supabase.rpc('conecta_desconectar')
  return !error
}

export async function lojaAceitaPagamento(seller: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('loja_aceita_pagamento', { p_seller: seller })
  return !error && data === true
}

export type ItemCarrinho = { id: string; qtd: number; opcoes?: Record<string, string> }

export async function finalizarCompra(seller: string, itens: ItemCarrinho[], nome: string, email: string, entrega?: EscolhaEntrega | null):
  Promise<{ url?: string; erro?: string; produto?: string; disponivel?: number }> {
  try {
    const r = await fetch('/.netlify/functions/loja-checkout', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seller, itens, nome, email, ...(entrega ? { entrega } : {}) }),
    })
    const d = await r.json().catch(() => ({}))
    if (r.ok && d.url) return { url: d.url }
    return { erro: d.erro || 'erro', produto: d.produto, disponivel: d.disponivel }
  } catch {
    return { erro: 'rede' }
  }
}
