import { describe, expect, it } from 'vitest'
import { curarOpcoes, enderecoValido, montarVolume, opcoesValidas, temMedidas } from '../../../netlify/lib/envio.mjs'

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

  describe('caixas da loja', () => {
    const P = { id: 'p', nome: 'P', altura_cm: 8, largura_cm: 11, comprimento_cm: 16, peso_caixa_g: 60 }
    const M = { id: 'm', nome: 'M', altura_cm: 12, largura_cm: 20, comprimento_cm: 30, peso_caixa_g: 200 }
    const G = { id: 'g', nome: 'G', altura_cm: 25, largura_cm: 30, comprimento_cm: 40, peso_caixa_g: 400 }
    const caixas = [G, P, M]
    const leg = { id: 'l1', peso_g: 250, caixa_id: 'p' }

    it('um produto na caixa P vai na P, com o peso da caixa vazia somado', () => {
      const v = montarVolume([{ p: leg, qtd: 1, preco: 89.9 }], caixas)
      expect(v.caixa).toEqual({ id: 'p', nome: 'P' })
      expect(v.pacote).toEqual({ height: 8, width: 11, length: 16, weight: 0.31 })
    })

    it('três produtos da P vão juntos na menor caixa onde cabem (M)', () => {
      const v = montarVolume([{ p: leg, qtd: 3, preco: 89.9 }], caixas)
      expect(v.caixa?.nome).toBe('M')
      expect(v.pacote?.weight).toBe(0.95)
    })

    it('produto sob medida maior que todas as caixas vai solto para o Melhor Envio dividir', () => {
      const tapete = { id: 't', peso_g: 2000, altura_cm: 10, largura_cm: 20, comprimento_cm: 90 }
      const v = montarVolume([{ p: tapete, qtd: 1, preco: 150 }], caixas)
      expect(v.pacote).toBeNull()
      expect(v.produtos).toEqual([{ id: 't', height: 10, width: 20, length: 90, weight: 2, insurance_value: 150, quantity: 1 }])
    })

    it('sem peso ou sem caixa e sem medidas, avisa que falta medida', () => {
      expect(montarVolume([{ p: { id: 'x', caixa_id: 'p' }, qtd: 1, preco: 10 }], caixas).faltaMedida).toBe(true)
      expect(montarVolume([{ p: { id: 'x', peso_g: 100 }, qtd: 1, preco: 10 }], caixas).faltaMedida).toBe(true)
    })
  })
})
