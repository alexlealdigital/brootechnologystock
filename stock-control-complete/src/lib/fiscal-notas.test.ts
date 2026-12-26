import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'teste' } } }) } },
}))

import { notaDoPedido, sugerirNcm, type Nota } from './fiscal'

const nota = (id: string, ambiente: Nota['ambiente'], status: Nota['status']): Nota => ({
  id, ambiente, status, pedido_id: 'p1', tipo: 'nfe', numero: null, mensagem: null, danfe_url: null, valor: 10, destinatario: 'Bruna Sousa', criado_em: '2026-12-26T12:00:00Z',
})

describe('nota que representa o pedido', () => {
  it('um teste mais novo não esconde a nota valendo', () => {
    const l = [nota('real', 'producao', 'autorizada'), nota('teste', 'homologacao', 'autorizada')]
    expect(notaDoPedido(l, 'homologacao')?.id).toBe('real')
    expect(notaDoPedido(l, 'producao')?.id).toBe('real')
  })
  it('valendo: teste em análise não trava o pedido', () => {
    expect(notaDoPedido([nota('teste', 'homologacao', 'processando')], 'producao')).toBeUndefined()
  })
  it('teste: nota valendo recusada não impede ver o teste', () => {
    const l = [nota('teste', 'homologacao', 'autorizada'), nota('real', 'producao', 'erro')]
    expect(notaDoPedido(l, 'homologacao')?.id).toBe('teste')
    expect(notaDoPedido(l, 'producao')?.id).toBe('real')
  })
  it('no mesmo ambiente, fica a mais recente', () => {
    expect(notaDoPedido([nota('a', 'producao', 'erro'), nota('b', 'producao', 'processando')], 'producao')?.id).toBe('b')
  })
})

describe('sugestão de NCM', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('separa limite de buscas de nada encontrado', async () => {
    vi.stubGlobal('fetch', async () => new Response('{"erro":"limite"}', { status: 429 }))
    expect(await sugerirNcm('caneca')).toBe('limite')
    vi.stubGlobal('fetch', async () => new Response('{"sugestoes":[]}', { status: 200 }))
    expect(await sugerirNcm('caneca')).toEqual([])
  })
})
