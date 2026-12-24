import { describe, expect, it } from 'vitest'
import { curarOpcoes, enderecoValido, opcoesValidas, temMedidas } from '../../../netlify/lib/envio.mjs'

describe('ponte de entrega (Melhor Envio)', () => {
  it('ignora serviços com erro ou sem preço e usa o preço do lojista quando houver', () => {
    const r = opcoesValidas([
      { id: 1, name: 'PAC', price: '22.40', custom_price: '20.10', delivery_time: 8, custom_delivery_time: 9, company: { name: 'Correios' } },
      { id: 2, name: 'SEDEX', error: 'Indisponível' },
      { id: 3, name: 'Expresso', price: null },
    ])
    expect(r).toEqual([{ id: 1, nome: 'PAC', empresa: 'Correios', preco: 20.1, prazo: 9 }])
  })

  it('escolhe até 3: mais barato, custo-benefício e mais rápido, em ordem de preço', () => {
    const op = [
      { id: 1, nome: 'PAC', empresa: 'Correios', preco: 20, prazo: 9 },
      { id: 2, nome: 'SEDEX', empresa: 'Correios', preco: 45, prazo: 2 },
      { id: 3, nome: '.Package', empresa: 'Jadlog', preco: 24, prazo: 5 },
      { id: 4, nome: 'Caro', empresa: 'X', preco: 90, prazo: 6 },
    ]
    const r = curarOpcoes(op)
    expect(r.map(o => [o.id, o.destaque])).toEqual([[1, 'Mais barato'], [3, 'Custo-benefício'], [2, 'Mais rápido']])
    expect(curarOpcoes([])).toEqual([])
  })

  it('confere o endereço do comprador', () => {
    const ok = enderecoValido({ cep: '70.040-010', rua: 'SBS Q2', numero: '10', bairro: 'Asa Sul', cidade: 'Brasília', uf: 'df' })
    expect(ok).toMatchObject({ cep: '70040010', uf: 'DF', complemento: '' })
    expect(enderecoValido({ cep: '700', rua: 'x', numero: '1', bairro: 'b', cidade: 'c', uf: 'DF' })).toBeNull()
    expect(enderecoValido({ cep: '70040010', rua: 'x', numero: '', bairro: 'b', cidade: 'c', uf: 'DF' })).toBeNull()
  })

  it('só cota produto com peso e as três medidas', () => {
    expect(temMedidas({ peso_g: 300, altura_cm: 4, largura_cm: 20, comprimento_cm: 30 })).toBe(true)
    expect(temMedidas({ peso_g: 300, altura_cm: 4, largura_cm: null, comprimento_cm: 30 })).toBe(false)
  })
})
