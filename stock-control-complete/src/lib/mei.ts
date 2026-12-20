// Regras do MEI usadas no painel "Meu MEI".
// Fonte do teto: Lei Complementar 238/2026 (R$ 81 mil até 2026, R$ 110 mil em 2027,
// R$ 140 mil a partir de 2028). Se a lei mudar, ajuste só LIMITES abaixo.

export const LIMITES: Record<number, number> = {
  2026: 81_000,
  2027: 110_000,
  2028: 140_000,
}

export type Atividade = 'comercio' | 'servicos' | 'ambos'

export type MeiConfig = {
  user_id?: string
  ativo: boolean
  atividade: Atividade
  abertura: string | null // AAAA-MM-DD
  das_valor: number | null
  das_dia: number
}

export const MEI_PADRAO: MeiConfig = { ativo: true, atividade: 'comercio', abertura: null, das_valor: null, das_dia: 20 }

/** Teto anual do ano (anos depois do último conhecido repetem o último). */
export function limiteAnual(ano: number): number {
  const anos = Object.keys(LIMITES).map(Number).sort((a, b) => a - b)
  if (ano <= anos[0]) return LIMITES[anos[0]]
  let v = LIMITES[anos[0]]
  for (const a of anos) if (a <= ano) v = LIMITES[a]
  return v
}

/**
 * No ano em que o MEI abriu, o teto é proporcional: (teto ÷ 12) × meses de atividade,
 * contando o mês da abertura inteiro.
 */
export function limiteDoAno(ano: number, abertura: string | null): number {
  const teto = limiteAnual(ano)
  if (!abertura) return teto
  const d = new Date(abertura + 'T12:00:00')
  if (isNaN(d.getTime()) || d.getFullYear() !== ano) return teto
  const meses = 12 - d.getMonth()
  return Math.round((teto / 12) * meses * 100) / 100
}

type Venda = { type: string; reason?: string; quantity: number; sale_price?: number | null; date?: string; created_at?: string; product_id?: string }

const dataDe = (m: Venda) => new Date(m.date || m.created_at || '')

/** Faturamento bruto (vendas) de um ano, mês a mês, separando comércio e serviço. */
export function receitaPorMes(
  movimentos: Venda[], ano: number, ehServico: (productId?: string) => boolean = () => false,
): { mes: number; comercio: number; servicos: number }[] {
  const meses = Array.from({ length: 12 }, (_, i) => ({ mes: i, comercio: 0, servicos: 0 }))
  for (const m of movimentos) {
    if (m.type !== 'saida' || m.reason !== 'venda') continue
    const d = dataDe(m)
    if (isNaN(d.getTime()) || d.getFullYear() !== ano) continue
    const v = (m.quantity || 0) * (m.sale_price || 0)
    if (ehServico(m.product_id)) meses[d.getMonth()].servicos += v
    else meses[d.getMonth()].comercio += v
  }
  return meses
}

export type Termometro = {
  ano: number
  limite: number
  faturado: number
  pct: number            // 0..∞ (pode passar de 100)
  restante: number
  mediaMensal: number
  previsaoAno: number     // se continuar no ritmo atual
  estouraEm: Date | null  // mês previsto em que passa do teto (null = não passa)
  nivel: 'ok' | 'atencao' | 'alerta' | 'estourou'
}

/** Quanto do teto já foi usado e quando ele estoura, no ritmo atual. */
export function termometro(movimentos: Venda[], hoje: Date, abertura: string | null): Termometro {
  const ano = hoje.getFullYear()
  const limite = limiteDoAno(ano, abertura)
  const meses = receitaPorMes(movimentos, ano)
  const faturado = meses.reduce((s, m) => s + m.comercio + m.servicos, 0)

  const ab = abertura ? new Date(abertura + 'T12:00:00') : null
  const inicio = ab && ab.getFullYear() === ano ? ab.getMonth() : 0
  // meses decorridos contando o atual pela fração de dias
  const diasNoMes = new Date(ano, hoje.getMonth() + 1, 0).getDate()
  const decorridos = Math.max(0.5, hoje.getMonth() - inicio + hoje.getDate() / diasNoMes)
  const mediaMensal = faturado / decorridos
  const mesesNoAno = 12 - inicio
  const previsaoAno = mediaMensal * mesesNoAno

  let estouraEm: Date | null = null
  if (faturado >= limite) estouraEm = hoje
  else if (mediaMensal > 0 && previsaoAno > limite) {
    const mesesAteEstourar = (limite - faturado) / mediaMensal
    const d = new Date(hoje)
    d.setDate(d.getDate() + Math.ceil(mesesAteEstourar * 30.4))
    estouraEm = d.getFullYear() === ano ? d : null
  }

  const pct = limite > 0 ? (faturado / limite) * 100 : 0
  const nivel: Termometro['nivel'] = pct >= 100 ? 'estourou' : (pct >= 80 || estouraEm) ? 'alerta' : pct >= 60 ? 'atencao' : 'ok'
  return { ano, limite, faturado, pct, restante: Math.max(0, limite - faturado), mediaMensal, previsaoAno, estouraEm, nivel }
}

/** Próximo vencimento do DAS (dia configurado; padrão dia 20). */
export function proximoDas(hoje: Date, dia = 20): Date {
  const d = new Date(hoje.getFullYear(), hoje.getMonth(), dia)
  if (hoje.getDate() > dia) d.setMonth(d.getMonth() + 1)
  return d
}

/** Prazo da declaração anual (DASN-SIMEI) referente ao ano anterior: 31 de maio. */
export function prazoDasn(hoje: Date): { prazo: Date; anoReferencia: number } {
  const prazo = new Date(hoje.getFullYear(), 4, 31)
  if (hoje > new Date(hoje.getFullYear(), 4, 31, 23, 59)) prazo.setFullYear(prazo.getFullYear() + 1)
  return { prazo, anoReferencia: prazo.getFullYear() - 1 }
}

export function diasAte(hoje: Date, alvo: Date): number {
  const a = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
  const b = new Date(alvo.getFullYear(), alvo.getMonth(), alvo.getDate())
  return Math.round((b.getTime() - a.getTime()) / 86_400_000)
}

// ---------------- Despesas ----------------
export type Despesa = {
  id: string
  descricao: string
  categoria: string
  valor: number
  data: string            // AAAA-MM-DD
  recorrente: boolean
  encerrada_em: string | null
}

export const CATEGORIAS_DESPESA: { k: string; label: string }[] = [
  { k: 'aluguel', label: 'Aluguel' },
  { k: 'contas', label: 'Água, luz e gás' },
  { k: 'internet', label: 'Internet e telefone' },
  { k: 'embalagem', label: 'Embalagens' },
  { k: 'transporte', label: 'Transporte e frete' },
  { k: 'marketing', label: 'Divulgação' },
  { k: 'pessoal', label: 'Ajudante' },
  { k: 'impostos', label: 'DAS e impostos' },
  { k: 'outros', label: 'Outros' },
]

const mesIndex = (d: Date) => d.getFullYear() * 12 + d.getMonth()

/**
 * Total de despesas entre duas datas (inclusive).
 * Recorrente conta uma vez por mês, do mês de "data" até "encerrada_em" (ou sempre),
 * no mesmo dia do mês; avulsa conta na própria data.
 */
export function despesasNoPeriodo(despesas: Despesa[], inicio: Date, fim: Date): number {
  let total = 0
  for (const d of despesas) {
    const base = new Date(d.data + 'T12:00:00')
    if (isNaN(base.getTime())) continue
    if (!d.recorrente) {
      if (base >= inicio && base <= fim) total += Number(d.valor) || 0
      continue
    }
    const fimRec = d.encerrada_em ? new Date(d.encerrada_em + 'T12:00:00') : null
    for (let k = Math.max(mesIndex(base), mesIndex(inicio)); k <= mesIndex(fim); k++) {
      const ano = Math.floor(k / 12), mes = k % 12
      const ultimoDia = new Date(ano, mes + 1, 0).getDate()
      const ocorr = new Date(ano, mes, Math.min(base.getDate(), ultimoDia), 12)
      if (ocorr < base || ocorr < inicio || ocorr > fim) continue
      if (fimRec && mesIndex(ocorr) > mesIndex(fimRec)) continue
      total += Number(d.valor) || 0
    }
  }
  return Math.round(total * 100) / 100
}

export const brl = (v: number) => (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
