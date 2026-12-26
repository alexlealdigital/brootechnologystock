import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const PEDIDO = '6f1c2d3e-0000-4000-8000-000000000001'
const banco = vi.hoisted(() => ({ notas: [] as Record<string, unknown>[] }))

vi.mock('../../../netlify/lib/conecta.mjs', async original => ({
  ...(await original<Record<string, unknown>>()),
  faltando: () => [],
  usuarioDaSessao: async () => ({ id: 'u1', email: 'bruna@exemplo.com' }),
  temPro: async () => true,
  sb: async (q: string, o: { method?: string; body?: Record<string, unknown>[] | Record<string, unknown> } = {}) => {
    if (q.startsWith('fiscal_empresa')) return [{ cnpj: '11222333000181', razao_social: 'Loja da Bruna', regime: 4, uf: 'DF', codigo_municipio: '5300108', codigo_servico: '010101', descricao_servico: 'Artes', nfse: true, ambiente: 'homologacao' }]
    if (q.startsWith('pedidos_loja')) return [{ id: PEDIDO, status: 'pago', itens: [], total: 50, frete: 0, forma_pagamento: 'pix' }]
    if (q.startsWith('fiscal_tokens')) return [{ token_homologacao: 'teste', token_producao: null }]
    if (q === 'notas_fiscais') { banco.notas.push({ id: 'n1', criado_em: new Date().toISOString(), ...(o.body as Record<string, unknown>[])[0] }); return [banco.notas[banco.notas.length - 1]] }
    if (o.method === 'PATCH') { Object.assign(banco.notas[0], o.body); return [banco.notas[0]] }
    return banco.notas.filter(n => n.status === 'processando' || n.status === 'autorizada')
  },
}))

// @ts-expect-error função do servidor, sem tipos
import emitir from '../../../netlify/functions/fiscal-emitir.mjs'

const pedir = async () => {
  const r: Response = await emitir(new Request('https://exemplo.com', {
    method: 'POST', body: JSON.stringify({ pedido_id: PEDIDO, tipo: 'nfse', dest: { nome: 'Rafa Lima', doc: '52998224725' } }),
  }))
  return { status: r.status, d: await r.json() }
}

describe('Focus sem resposta', () => {
  const limites: number[] = []
  let envios = 0
  // A Focus "trava": só termina quando o limite de tempo aborta a chamada
  const travada = (_: string, o: RequestInit = {}) => new Promise<Response>((_ok, falha) => {
    if (o.method === 'POST') envios++
    o.signal?.addEventListener('abort', () => falha(o.signal?.reason))
  })

  beforeEach(() => {
    banco.notas = []; limites.length = 0; envios = 0
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
      limites.push(ms)
      const c = new AbortController()
      setTimeout(() => c.abort(new Error('tempo')), 5)
      return c.signal
    })
  })
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('responde com a nota em análise, e um novo toque não envia outra', async () => {
    vi.stubGlobal('fetch', travada)
    const a = await pedir()
    expect(a.status).toBe(200)
    expect(a.d.nota.status).toBe('processando')
    expect(limites).toEqual([5000, 2000])
    const b = await pedir()
    expect(b.d.nota.id).toBe(a.d.nota.id)
    expect(envios).toBe(1)
    expect(banco.notas).toHaveLength(1)
  })

  it('se a nota entrou mesmo assim, a consulta traz o resultado', async () => {
    vi.stubGlobal('fetch', (u: string, o?: RequestInit) => o?.method === 'POST' ? travada(u, o)
      : Promise.resolve(new Response(JSON.stringify({ status: 'autorizado', numero: '7' }), { status: 200 })))
    const { d } = await pedir()
    expect(d.nota).toMatchObject({ status: 'autorizada', numero: '7' })
    expect(envios).toBe(1)
  })
})
