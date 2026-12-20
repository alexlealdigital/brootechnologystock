import { useEffect, useMemo, useState } from 'react'
import { CalendarClock, FileText, Settings2 } from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { TermometroMei } from '@/components/TermometroMei'
import { useInventoryContext } from '@/contexts/InventoryContext'
import { useNegocio } from '@/contexts/NegocioContext'
import { Atividade, brl, diasAte, limiteDoAno, prazoDasn, proximoDas, receitaPorMes, termometro } from '@/lib/mei'
import { registrarTela } from '@/lib/eventos'
import { toast } from 'sonner'

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
const quando = (n: number) => n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`

export default function MeuMei() {
  const { movements, products, isLoaded } = useInventoryContext()
  const { disponivel, carregado, mei, meiSalvo, salvarMei } = useNegocio()
  const [form, setForm] = useState(mei)
  const [ano, setAno] = useState(new Date().getFullYear())
  useEffect(() => { registrarTela('meu-mei') }, [])
  useEffect(() => { setForm(mei) }, [mei])

  const hoje = new Date()
  const ehServico = useMemo(() => {
    const s = new Set(products.filter((p: any) => p.is_service).map((p: any) => p.id))
    return (id?: string) => mei.atividade === 'servicos' || (mei.atividade === 'ambos' && !!id && s.has(id))
  }, [products, mei.atividade])
  const t = useMemo(() => termometro(movements as any, hoje, mei.abertura), [movements, mei.abertura]) // eslint-disable-line react-hooks/exhaustive-deps
  const meses = useMemo(() => receitaPorMes(movements as any, ano, ehServico), [movements, ano, ehServico])
  const totalAno = meses.reduce((s, m) => ({ c: s.c + m.comercio, v: s.v + m.servicos }), { c: 0, v: 0 })
  const das = proximoDas(hoje, mei.das_dia)
  const dasn = prazoDasn(hoje)

  if (!isLoaded || !carregado) return <AppShell title="Meu MEI"><p className="text-muted-foreground">Carregando...</p></AppShell>
  if (!disponivel) return <AppShell title="Meu MEI"><p className="text-muted-foreground">Esta área estará disponível em instantes.</p></AppShell>

  const salvar = async () => {
    if (await salvarMei(form)) toast.success('Dados do MEI salvos.')
  }

  return (
    <AppShell title="Meu MEI">
      {!meiSalvo && (
        <Card className="p-4 mb-5 border-primary/40 bg-primary/5 text-sm">
          Confira os dados do seu MEI no fim da página para o limite e os lembretes saírem certos.
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-6">
        <div className="lg:col-span-2"><TermometroMei t={t} /></div>
        <Card className="p-5">
          <h3 className="text-md font-bold flex items-center gap-2 mb-3"><CalendarClock size={18} className="text-primary" /> Agenda</h3>
          <ul className="space-y-3 text-sm">
            <li>
              <p className="font-medium">DAS do mês</p>
              <p className="text-muted-foreground text-xs">
                Vence {das.toLocaleDateString('pt-BR')} ({quando(diasAte(hoje, das))})
                {mei.das_valor ? <> · {brl(mei.das_valor)}</> : null}
              </p>
            </li>
            <li>
              <p className="font-medium">Declaração anual (DASN-SIMEI) de {dasn.anoReferencia}</p>
              <p className="text-muted-foreground text-xs">Até {dasn.prazo.toLocaleDateString('pt-BR')} ({quando(diasAte(hoje, dasn.prazo))})</p>
            </li>
          </ul>
          <p className="text-[11px] text-muted-foreground mt-3">O DAS e a declaração são feitos no Portal do Empreendedor (gov.br). O BrooStock só lembra.</p>
        </Card>
      </div>

      <Card className="p-5 mb-6">
        <div className="flex items-center justify-between gap-3 mb-1 flex-wrap">
          <h3 className="text-md font-bold flex items-center gap-2"><FileText size={18} className="text-primary" /> Faturamento para a declaração</h3>
          <select value={ano} onChange={e => setAno(Number(e.target.value))} aria-label="Ano"
                  className="bg-secondary/40 border border-border rounded-md px-2 py-1 text-sm">
            {[hoje.getFullYear(), hoje.getFullYear() - 1].map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
        <p className="text-xs text-muted-foreground mb-3">Receita bruta das vendas registradas, mês a mês. Teto de {ano}: {brl(limiteDoAno(ano, mei.abertura))}.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground border-b border-border/60">
                <th className="py-1.5 font-medium">Mês</th>
                <th className="py-1.5 font-medium text-right">Comércio</th>
                {mei.atividade !== 'comercio' && <th className="py-1.5 font-medium text-right">Serviços</th>}
              </tr>
            </thead>
            <tbody>
              {meses.map(m => (
                <tr key={m.mes} className="border-b border-border/30">
                  <td className="py-1.5">{MESES[m.mes]}</td>
                  <td className="py-1.5 text-right">{brl(m.comercio)}</td>
                  {mei.atividade !== 'comercio' && <td className="py-1.5 text-right">{brl(m.servicos)}</td>}
                </tr>
              ))}
              <tr className="font-bold">
                <td className="py-2">Total</td>
                <td className="py-2 text-right">{brl(totalAno.c)}</td>
                {mei.atividade !== 'comercio' && <td className="py-2 text-right">{brl(totalAno.v)}</td>}
              </tr>
            </tbody>
          </table>
        </div>
        {mei.atividade === 'ambos' && (
          <p className="text-[11px] text-muted-foreground mt-2">Para separar serviço de comércio, marque "É um serviço" no cadastro do produto.</p>
        )}
      </Card>

      <Card className="p-5">
        <h3 className="text-md font-bold flex items-center gap-2 mb-4"><Settings2 size={18} className="text-primary" /> Dados do seu MEI</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="text-sm">
            <span className="block mb-1 text-muted-foreground">O que você vende</span>
            <select value={form.atividade} onChange={e => setForm({ ...form, atividade: e.target.value as Atividade })}
                    className="w-full bg-secondary/40 border border-border rounded-md px-3 h-10">
              <option value="comercio">Produtos (comércio)</option>
              <option value="servicos">Serviços</option>
              <option value="ambos">Produtos e serviços</option>
            </select>
          </label>
          <label className="text-sm">
            <span className="block mb-1 text-muted-foreground">Data de abertura do MEI</span>
            <input type="date" value={form.abertura || ''} onChange={e => setForm({ ...form, abertura: e.target.value || null })}
                   className="w-full bg-secondary/40 border border-border rounded-md px-3 h-10" />
          </label>
          <label className="text-sm">
            <span className="block mb-1 text-muted-foreground">Valor do seu DAS (opcional)</span>
            <input type="number" inputMode="decimal" min={0} step="0.01" value={form.das_valor ?? ''} placeholder="Ex: 81,05"
                   onChange={e => setForm({ ...form, das_valor: e.target.value === '' ? null : Number(e.target.value) })}
                   className="w-full bg-secondary/40 border border-border rounded-md px-3 h-10" />
          </label>
          <label className="text-sm">
            <span className="block mb-1 text-muted-foreground">Dia do vencimento do DAS</span>
            <input type="number" inputMode="numeric" min={1} max={28} value={form.das_dia}
                   onChange={e => setForm({ ...form, das_dia: Math.min(28, Math.max(1, Number(e.target.value) || 20)) })}
                   className="w-full bg-secondary/40 border border-border rounded-md px-3 h-10" />
          </label>
        </div>
        <p className="text-[11px] text-muted-foreground mt-3">Quem abriu o MEI no meio do ano tem limite proporcional aos meses de atividade: o BrooStock já calcula isso pela data de abertura.</p>
        <Button onClick={salvar} className="mt-4">Salvar</Button>
      </Card>
    </AppShell>
  )
}
