import { describe, expect, it } from 'vitest'
import { despesasNoPeriodo, diasAte, limiteAnual, limiteDoAno, prazoDasn, proximoDas, receitaPorMes, termometro } from './mei'

const venda = (date: string, valor: number, product_id = 'p1') =>
  ({ type: 'saida', reason: 'venda', quantity: 1, sale_price: valor, date, product_id })

describe('teto do MEI', () => {
  it('segue a LC 238/2026', () => {
    expect(limiteAnual(2026)).toBe(81_000)
    expect(limiteAnual(2027)).toBe(110_000)
    expect(limiteAnual(2028)).toBe(140_000)
    expect(limiteAnual(2031)).toBe(140_000)
  })
  it('é proporcional no ano da abertura', () => {
    expect(limiteDoAno(2027, '2027-07-15')).toBe(55_000) // 6 meses de 110 mil
    expect(limiteDoAno(2027, '2020-01-01')).toBe(110_000)
  })
})

describe('termômetro', () => {
  it('soma só vendas do ano e prevê o estouro', () => {
    const movs = [
      venda('2026-12-01T10:00:00', 1000), venda('2027-01-10T10:00:00', 30_000),
      venda('2027-02-10T10:00:00', 30_000), { type: 'entrada', reason: 'compra', quantity: 5, sale_price: 999, date: '2027-02-11' },
    ]
    const t = termometro(movs, new Date(2027, 2, 15), null) // 15/03/2027
    expect(t.faturado).toBe(60_000)
    expect(t.limite).toBe(110_000)
    expect(Math.round(t.pct)).toBe(55)
    expect(t.estouraEm?.getFullYear()).toBe(2027)
    expect(t.nivel).toBe('alerta')
  })
  it('sem vendas fica ok', () => {
    const t = termometro([], new Date(2027, 5, 1), null)
    expect(t.nivel).toBe('ok')
    expect(t.estouraEm).toBeNull()
  })
  it('separa comércio e serviço', () => {
    const m = receitaPorMes([venda('2027-04-02', 100, 'srv'), venda('2027-04-03', 50)], 2027, id => id === 'srv')
    expect(m[3]).toEqual({ mes: 3, comercio: 50, servicos: 100 })
  })
})

describe('agenda', () => {
  it('DAS vence no dia 20; depois do dia 20, o próximo é no mês seguinte', () => {
    expect(proximoDas(new Date(2027, 0, 10)).getDate()).toBe(20)
    expect(proximoDas(new Date(2027, 0, 21)).getMonth()).toBe(1)
    expect(diasAte(new Date(2027, 0, 10), proximoDas(new Date(2027, 0, 10)))).toBe(10)
  })
  it('DASN até 31 de maio, do ano anterior', () => {
    expect(prazoDasn(new Date(2027, 2, 1))).toEqual({ prazo: new Date(2027, 4, 31), anoReferencia: 2026 })
    expect(prazoDasn(new Date(2027, 6, 1)).anoReferencia).toBe(2027)
  })
})

describe('despesas', () => {
  const desp = [
    { id: '1', descricao: 'Aluguel', categoria: 'aluguel', valor: 500, data: '2027-01-05', recorrente: true, encerrada_em: null },
    { id: '2', descricao: 'Sacolas', categoria: 'embalagem', valor: 80, data: '2027-02-10', recorrente: false, encerrada_em: null },
    { id: '3', descricao: 'Internet', categoria: 'internet', valor: 100, data: '2027-01-31', recorrente: true, encerrada_em: '2027-02-01' },
  ]
  it('recorrente conta uma vez por mês e para quando encerra', () => {
    // fevereiro: aluguel 500 + sacolas 80 + internet (dia 28) 100
    expect(despesasNoPeriodo(desp, new Date(2027, 1, 1), new Date(2027, 1, 28, 23, 59))).toBe(680)
    // março: só aluguel
    expect(despesasNoPeriodo(desp, new Date(2027, 2, 1), new Date(2027, 2, 31, 23, 59))).toBe(500)
    // antes de começar: nada
    expect(despesasNoPeriodo(desp, new Date(2026, 11, 1), new Date(2026, 11, 31))).toBe(0)
  })
})
