import { useEffect, useMemo, useState } from 'react'
import { Plus, Receipt, Repeat, Trash2, X } from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { useNegocio } from '@/contexts/NegocioContext'
import { brl, CATEGORIAS_DESPESA, despesasNoPeriodo } from '@/lib/mei'
import { registrarTela, useAbandono } from '@/lib/eventos'

const hojeISO = () => new Date().toISOString().slice(0, 10)
const rotuloCat = (k: string) => CATEGORIAS_DESPESA.find(c => c.k === k)?.label || 'Outros'

export default function Despesas() {
  const { disponivel, carregado, despesas, addDespesa, encerrarDespesa, removerDespesa } = useNegocio()
  const [aberto, setAberto] = useState(false)
  const [form, setForm] = useState({ descricao: '', categoria: 'aluguel', valor: '', data: hojeISO(), recorrente: true })
  const [salvando, setSalvando] = useState(false)
  const salvou = useAbandono('despesa', aberto)
  useEffect(() => { registrarTela('despesas') }, [])

  const hoje = new Date()
  const inicioMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1)
  const fimMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0, 23, 59)
  const totalMes = useMemo(() => despesasNoPeriodo(despesas, inicioMes, fimMes), [despesas]) // eslint-disable-line react-hooks/exhaustive-deps
  const fixas = despesas.filter(d => d.recorrente && !d.encerrada_em)
  const totalFixas = fixas.reduce((s, d) => s + d.valor, 0)

  if (!carregado) return <AppShell title="Despesas"><p className="text-muted-foreground">Carregando...</p></AppShell>
  if (!disponivel) return <AppShell title="Despesas"><p className="text-muted-foreground">Esta área estará disponível em instantes.</p></AppShell>

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    const valor = Number(String(form.valor).replace(',', '.'))
    if (!form.descricao.trim() || !(valor > 0)) return
    setSalvando(true)
    const ok = await addDespesa({ descricao: form.descricao.trim(), categoria: form.categoria, valor, data: form.data, recorrente: form.recorrente })
    setSalvando(false)
    if (ok) {
      salvou(); setAberto(false)
      setForm({ descricao: '', categoria: 'aluguel', valor: '', data: hojeISO(), recorrente: true })
    }
  }

  const mesAtualISO = hojeISO().slice(0, 8) + '01'

  return (
    <AppShell title="Despesas" actions={<Button onClick={() => setAberto(true)} size="sm"><Plus size={16} className="mr-1" /> Nova despesa</Button>}>
      <div className="grid grid-cols-2 gap-4 mb-5">
        <Card className="p-4">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-bold mb-1">Despesas deste mês</p>
          <p className="text-lg font-bold text-red-400">{brl(totalMes)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-bold mb-1">Fixas por mês</p>
          <p className="text-lg font-bold">{brl(totalFixas)}</p>
        </Card>
      </div>
      <p className="text-xs text-muted-foreground mb-4">As despesas entram no lucro do Painel: lucro = vendas − custo dos produtos − taxas − despesas.</p>

      {despesas.length === 0 ? (
        <Card className="p-8 text-center">
          <Receipt className="mx-auto text-muted-foreground mb-3" size={28} />
          <p className="font-semibold">Nenhuma despesa ainda</p>
          <p className="text-sm text-muted-foreground mt-1">Comece pelas fixas: aluguel, internet, embalagens. Assim o seu lucro fica de verdade.</p>
          <Button onClick={() => setAberto(true)} className="mt-4"><Plus size={16} className="mr-1" /> Lançar a primeira</Button>
        </Card>
      ) : (
        <Card className="divide-y divide-border/50">
          {despesas.map(d => (
            <div key={d.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium min-w-0 break-words">{d.descricao}</p>
                <p className="font-bold whitespace-nowrap">{brl(d.valor)}</p>
              </div>
              <div className="flex items-center justify-between gap-2 mt-1">
                <p className="text-xs text-muted-foreground min-w-0">
                  {rotuloCat(d.categoria)} ·{' '}
                  {d.recorrente
                    ? <span className="inline-flex items-center gap-1"><Repeat size={12} className="shrink-0" /> todo mês desde {new Date(d.data + 'T12:00').toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' })}
                        {d.encerrada_em && <> até {new Date(d.encerrada_em + 'T12:00').toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' })}</>}</span>
                    : new Date(d.data + 'T12:00').toLocaleDateString('pt-BR')}
                </p>
                <div className="flex items-center gap-1 shrink-0">
                  {d.recorrente && !d.encerrada_em && (
                    <button onClick={() => encerrarDespesa(d.id, mesAtualISO)} className="text-xs text-muted-foreground hover:text-foreground px-2.5 py-1.5 rounded border border-border/60"
                            title="Para de repetir a partir do próximo mês">Encerrar</button>
                  )}
                  <button onClick={() => { if (confirm('Apagar esta despesa?')) void removerDespesa(d.id) }}
                          className="p-2 text-muted-foreground hover:text-red-400" aria-label={`Apagar ${d.descricao}`}><Trash2 size={16} /></button>
                </div>
              </div>
            </div>
          ))}
        </Card>
      )}

      {aberto && (
        <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-[100] p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-despesa">
          <Card className="w-full sm:max-w-md p-6 relative bg-card rounded-b-none sm:rounded-lg">
            <button onClick={() => setAberto(false)} className="absolute top-4 right-4" aria-label="Fechar"><X size={20} /></button>
            <h3 id="titulo-despesa" className="text-xl font-bold mb-4">Nova despesa</h3>
            <form onSubmit={enviar} className="space-y-4">
              <label className="block text-sm">
                <span className="block mb-1 text-muted-foreground">Descrição</span>
                <input required maxLength={120} value={form.descricao} onChange={e => setForm({ ...form, descricao: e.target.value })}
                       placeholder="Ex: Aluguel da loja" className="w-full bg-secondary/40 border border-border rounded-md px-3 h-10" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm">
                  <span className="block mb-1 text-muted-foreground">Valor (R$)</span>
                  <input required inputMode="decimal" value={form.valor} onChange={e => setForm({ ...form, valor: e.target.value })}
                         placeholder="0,00" className="w-full bg-secondary/40 border border-border rounded-md px-3 h-10" />
                </label>
                <label className="block text-sm">
                  <span className="block mb-1 text-muted-foreground">{form.recorrente ? 'Começa em' : 'Data'}</span>
                  <input type="date" required value={form.data} onChange={e => setForm({ ...form, data: e.target.value })}
                         className="w-full bg-secondary/40 border border-border rounded-md px-3 h-10" />
                </label>
              </div>
              <label className="block text-sm">
                <span className="block mb-1 text-muted-foreground">Tipo</span>
                <select value={form.categoria} onChange={e => setForm({ ...form, categoria: e.target.value })}
                        className="w-full bg-secondary/40 border border-border rounded-md px-3 h-10">
                  {CATEGORIAS_DESPESA.map(c => <option key={c.k} value={c.k}>{c.label}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.recorrente} onChange={e => setForm({ ...form, recorrente: e.target.checked })} className="w-4 h-4" />
                Repete todo mês
              </label>
              <Button type="submit" disabled={salvando} className="w-full">{salvando ? 'Salvando…' : 'Salvar despesa'}</Button>
            </form>
          </Card>
        </div>
      )}
    </AppShell>
  )
}
