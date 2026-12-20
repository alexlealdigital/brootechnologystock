// Dados do negócio que não são estoque: configuração do MEI e despesas.
// Se as tabelas ainda não existirem no Supabase, "disponivel" fica falso e as telas
// novas se escondem, sem quebrar o resto do app.
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { Despesa, MEI_PADRAO, MeiConfig } from '@/lib/mei'
import { iniciarMedicao, registrarMarco } from '@/lib/eventos'

type NovaDespesa = Omit<Despesa, 'id' | 'encerrada_em'>

interface NegocioCtx {
  disponivel: boolean
  carregado: boolean
  mei: MeiConfig
  meiSalvo: boolean
  despesas: Despesa[]
  salvarMei: (c: Partial<MeiConfig>) => Promise<boolean>
  addDespesa: (d: NovaDespesa) => Promise<boolean>
  encerrarDespesa: (id: string, mes: string) => Promise<void>
  removerDespesa: (id: string) => Promise<void>
}

const Ctx = createContext<NegocioCtx | undefined>(undefined)
const faltaTabela = (m?: string) => !!m && /relation|does not exist|schema cache/i.test(m)

export function NegocioProvider({ children }: { children: React.ReactNode }) {
  const [uid, setUid] = useState<string | null>(null)
  const [disponivel, setDisponivel] = useState(true)
  const [carregado, setCarregado] = useState(false)
  const [mei, setMei] = useState<MeiConfig>(MEI_PADRAO)
  const [meiSalvo, setMeiSalvo] = useState(false)
  const [despesas, setDespesas] = useState<Despesa[]>([])

  const carregar = useCallback(async (id: string) => {
    const [c, d] = await Promise.all([
      supabase.from('mei_config').select('*').eq('user_id', id).maybeSingle(),
      supabase.from('expenses').select('*').eq('user_id', id).order('data', { ascending: false }),
    ])
    if (faltaTabela(c.error?.message) || faltaTabela(d.error?.message)) {
      setDisponivel(false); setCarregado(true); return
    }
    if (c.data) { setMei({ ...MEI_PADRAO, ...c.data, das_valor: c.data.das_valor === null ? null : Number(c.data.das_valor) }); setMeiSalvo(true) }
    else { setMei(MEI_PADRAO); setMeiSalvo(false) }
    setDespesas((d.data || []).map((x: any) => ({ ...x, valor: Number(x.valor) })))
    setCarregado(true)
  }, [])

  useEffect(() => {
    const aplicar = (id: string | null) => {
      setUid(id); iniciarMedicao(id)
      if (id) void carregar(id)
      else { setDespesas([]); setMei(MEI_PADRAO); setMeiSalvo(false); setCarregado(false) }
    }
    supabase.auth.getSession().then(({ data }) => aplicar(data.session?.user?.id || null))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => aplicar(s?.user?.id || null))
    return () => data.subscription?.unsubscribe()
  }, [carregar])

  const salvarMei = async (parcial: Partial<MeiConfig>) => {
    if (!uid) return false
    const novo = { ...mei, ...parcial }
    const { error } = await supabase.from('mei_config').upsert({
      user_id: uid, ativo: novo.ativo, atividade: novo.atividade, abertura: novo.abertura || null,
      das_valor: novo.das_valor, das_dia: novo.das_dia, updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' })
    if (error) { toast.error('Não deu para salvar. Tente de novo.'); return false }
    setMei(novo); setMeiSalvo(true); registrarMarco('mei_configurado')
    return true
  }

  const addDespesa = async (d: NovaDespesa) => {
    if (!uid) return false
    const { data, error } = await supabase.from('expenses').insert([{ ...d, user_id: uid }]).select('*').single()
    if (error || !data) { toast.error('Não deu para salvar a despesa.'); return false }
    setDespesas(prev => [{ ...data, valor: Number(data.valor) }, ...prev])
    registrarMarco('primeira_despesa')
    return true
  }

  const encerrarDespesa = async (id: string, mes: string) => {
    const { error } = await supabase.from('expenses').update({ encerrada_em: mes }).eq('id', id)
    if (error) { toast.error('Não deu para encerrar.'); return }
    setDespesas(prev => prev.map(x => x.id === id ? { ...x, encerrada_em: mes } : x))
  }

  const removerDespesa = async (id: string) => {
    const { error } = await supabase.from('expenses').delete().eq('id', id)
    if (error) { toast.error('Não deu para apagar.'); return }
    setDespesas(prev => prev.filter(x => x.id !== id))
  }

  return (
    <Ctx.Provider value={{ disponivel, carregado, mei, meiSalvo, despesas, salvarMei, addDespesa, encerrarDespesa, removerDespesa }}>
      {children}
    </Ctx.Provider>
  )
}

export function useNegocio() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useNegocio deve ser usado dentro de NegocioProvider')
  return c
}
