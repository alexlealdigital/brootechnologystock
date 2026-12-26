import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { CheckCircle2, ExternalLink, Copy, Store, Wallet, Package, Loader2, Unplug, Paintbrush, Truck, Receipt, FileText } from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { Button } from '@/components/ui/Button'
import { supabase } from '@/lib/supabase'
import { VitrineConfig, DestaquesConfig } from '@/components/VitrineConfig'
import { EntregaConfig } from '@/components/EntregaConfig'
import { resumoEntrega } from '@/lib/entrega'
import { FiscalConfig } from '@/components/FiscalConfig'
import { EmitirNota } from '@/components/EmitirNota'
import { NotaGovBr } from '@/components/NotaGovBr'
import { consultarNota, minhaEmpresaFiscal, notasDosPedidos, type EmpresaSalva, type Nota } from '@/lib/fiscal'
import { conectarMercadoPago, desconectarMercadoPago, statusConexao, type StatusConexao } from '@/lib/conecta'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Pedido = { id: string; status: string; total: number; comprador_nome: string | null; comprador_email?: string | null; criado_em: string; forma_pagamento: string | null; frete?: number | null; entrega?: any; itens?: any }

const MSG_RETORNO: Record<string, [string, 'ok' | 'erro']> = {
  ok: ['Mercado Pago conectado! As vendas da loja caem direto na sua conta.', 'ok'],
  cancelado: ['Conexão cancelada. Você pode conectar quando quiser.', 'erro'],
  expirou: ['O link de conexão expirou. Toque em Conectar de novo.', 'erro'],
  erro: ['Não deu para conectar agora. Tente de novo em instantes.', 'erro'],
}
const MSG_RETORNO_ME: Record<string, [string, 'ok' | 'erro']> = {
  ok: ['Melhor Envio conectado! Agora informe o CEP de saída e salve as formas de entrega.', 'ok'],
  cancelado: ['Conexão com o Melhor Envio cancelada.', 'erro'],
  expirou: ['O link de conexão expirou. Toque em Conectar Melhor Envio de novo.', 'erro'],
  erro: ['Não deu para conectar o Melhor Envio agora. Tente de novo em instantes.', 'erro'],
}
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const ROTULO_STATUS: Record<string, string> = { pendente: 'Aguardando pagamento', pago: 'Pago', recusado: 'Recusado', cancelado: 'Cancelado', divergente: 'Conferir' }

/** Loja virtual (Pro): conecta o Mercado Pago do lojista e mostra o link e os pedidos. */
export default function LojaVirtual() {
  const [st, setSt] = useState<StatusConexao | null>(null)
  const [uid, setUid] = useState<string>('')
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState<'pro' | 'configuracao' | null>(null)
  const [fiscal, setFiscal] = useState<EmpresaSalva | null | 'indisponivel'>(null)
  const [notas, setNotas] = useState<Record<string, Nota>>({})
  const [emitindo, setEmitindo] = useState<Pedido | null>(null)
  const [govbr, setGovbr] = useState<Pedido | null>(null)
  const [nomeLoja, setNomeLoja] = useState('')
  const rodadas = useRef(0)

  async function carregar() {
    const { data } = await supabase.auth.getUser()
    setUid(data.user?.id ?? '')
    setSt(await statusConexao())
    const base = 'id,status,total,comprador_nome,comprador_email,criado_em,forma_pagamento,itens'
    const r1 = await supabase.from('pedidos_loja').select(`${base},frete,entrega`).order('criado_em', { ascending: false }).limit(20)
    const r = r1.error ? await supabase.from('pedidos_loja').select(base).order('criado_em', { ascending: false }).limit(20) : r1 // antes do SQL 014
    const lista = ((r.data ?? []) as unknown) as Pedido[]
    setPedidos(lista)
    await carregarFiscal(lista)
  }

  async function carregarFiscal(lista = pedidos) {
    const e = await minhaEmpresaFiscal()
    setFiscal(e)
    if (e && e !== 'indisponivel') {
      setNomeLoja(e.nome_fantasia || e.razao_social)
      setNotas(await notasDosPedidos(lista.filter(p => p.status === 'pago').map(p => p.id), e.ambiente))
    }
  }

  // Notas em análise: confere ao abrir a página (ou fechar a janela da nota) e depois a cada 30 s, por uns 5 minutos
  useEffect(() => {
    if (emitindo) { rodadas.current = 0; return } // a janela aberta já confere sozinha
    const pendentes = Object.entries(notas).filter(([, n]) => n.status === 'processando')
    if (!pendentes.length) { rodadas.current = 0; return }
    if (rodadas.current >= 11) return
    const t = setTimeout(async () => {
      rodadas.current++
      const novas = await Promise.all(pendentes.map(([, n]) => consultarNota(n.id)))
      setNotas(m => {
        const r = { ...m }
        pendentes.forEach(([pedidoId, antiga], i) => { const n = novas[i]; if (n && r[pedidoId]?.id === antiga.id) r[pedidoId] = n })
        return r
      })
    }, rodadas.current === 0 ? 0 : 30000)
    return () => clearTimeout(t)
  }, [notas, emitindo])

  function abrirNota(p: Pedido) {
    if (!fiscal || fiscal === 'indisponivel') { setGovbr(p); return }
    setEmitindo(p)
  }

  useEffect(() => {
    carregar()
    const params = new URLSearchParams(window.location.search)
    const q = params.get('mp'), qm = params.get('me')
    const ret = (q && MSG_RETORNO[q]) || (qm && MSG_RETORNO_ME[qm])
    if (ret) {
      const [m, tipo] = ret
      if (tipo === 'ok') toast.success(m); else toast.error(m)
      history.replaceState(null, '', '/integracoes')
      if (qm) setTimeout(() => document.getElementById('entrega')?.scrollIntoView({ behavior: 'smooth' }), 400)
    }
  }, [])

  const link = uid ? `${window.location.origin}/loja/${uid}` : ''

  async function conectar() {
    setOcupado(true)
    const r = await conectarMercadoPago()
    if (r !== 'ok') {
      setOcupado(false)
      if (r === 'pro' || r === 'configuracao') setAviso(r)
      else toast.error('Não deu para abrir o Mercado Pago. Tente de novo.')
    }
  }

  async function desconectar() {
    if (!confirm('Desconectar o Mercado Pago? A loja volta a mostrar só o botão de WhatsApp até você conectar de novo.')) return
    if (await desconectarMercadoPago()) { toast.success('Mercado Pago desconectado.'); carregar() }
    else toast.error('Não deu para desconectar agora.')
  }

  return (
    <AppShell title="Loja virtual">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm leading-relaxed">
          Sua loja vende pela internet e o dinheiro cai <strong>direto na sua conta Mercado Pago</strong>, sem comissão do BrooStock.
          Cada venda paga baixa o estoque e entra no lucro sozinha.
        </div>

        {st && !st.disponivel && (
          <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-4 text-sm">
            A loja virtual ainda está sendo ativada na sua conta. Tente de novo mais tarde.
          </div>
        )}

        {/* Passo 1: Mercado Pago */}
        <section className="rounded-xl border border-border/60 bg-card/40 p-5">
          <div className="flex items-start gap-3">
            <Wallet className="text-primary shrink-0 mt-0.5" size={22} />
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold">1. Conecte sua conta Mercado Pago</h2>
              {st?.conectado ? (
                <>
                  <p className="mt-1 text-sm text-emerald-400 flex items-center gap-1.5"><CheckCircle2 size={16} /> Conectada{st.desde ? ` desde ${new Date(st.desde).toLocaleDateString('pt-BR')}` : ''}.</p>
                  <button onClick={desconectar} className="mt-3 text-xs text-muted-foreground hover:text-red-400 inline-flex items-center gap-1"><Unplug size={14} /> Desconectar</button>
                </>
              ) : (
                <>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Não tem conta? Crie grátis no app do Mercado Pago, com o seu CPF ou o CNPJ do MEI. Depois toque em Conectar e autorize o BrooStock.
                  </p>
                  <Button onClick={conectar} disabled={ocupado || !st?.disponivel} className="mt-3 bg-primary text-primary-foreground">
                    {ocupado ? <><Loader2 size={16} className="animate-spin" /> Abrindo…</> : 'Conectar Mercado Pago'}
                  </Button>
                  {aviso === 'pro' && <p className="mt-3 text-sm text-amber-300">A loja virtual faz parte do plano Pro, que chega em breve. Entre na lista de aviso na página de planos.</p>}
                  {aviso === 'configuracao' && <p className="mt-3 text-sm text-amber-300">A conexão com o Mercado Pago está em manutenção. Tente de novo mais tarde.</p>}
                </>
              )}
            </div>
          </div>
        </section>

        {/* Passo 2: entrega */}
        <section id="entrega" className="rounded-xl border border-border/60 bg-card/40 p-5 scroll-mt-20">
          <div className="flex items-start gap-3">
            <Truck className="text-primary shrink-0 mt-0.5" size={22} />
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold">2. Escolha como o cliente recebe</h2>
              <p className="mt-1 mb-4 text-sm text-muted-foreground">Ligue as formas que você usa. O cliente escolhe na sacola, antes de pagar.</p>
              <EntregaConfig />
            </div>
          </div>
        </section>

        {/* Passo 3: vitrine */}
        <section className="rounded-xl border border-border/60 bg-card/40 p-5">
          <div className="flex items-start gap-3">
            <Paintbrush className="text-primary shrink-0 mt-0.5" size={22} />
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold">3. Monte a sua vitrine</h2>
              <p className="mt-1 mb-4 text-sm text-muted-foreground">Logo, cor e os dados da sua empresa. É o que o cliente vê no topo e no fim da loja.</p>
              <VitrineConfig />
            </div>
          </div>
        </section>

        {/* Passo 4: produtos e destaques */}
        <section className="rounded-xl border border-border/60 bg-card/40 p-5">
          <div className="flex items-start gap-3">
            <Package className="text-primary shrink-0 mt-0.5" size={22} />
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold">4. Publique e destaque os produtos</h2>
              <p className="mt-1 mb-4 text-sm text-muted-foreground">Em Produtos, toque em Publicar no que você quer vender. Aqui, escolha até 6 para ficarem em destaque. Preço e estoque vêm do BrooStock: produto sem estoque aparece como esgotado.</p>
              <DestaquesConfig />
            </div>
          </div>
        </section>

        {/* Passo 5: link */}
        <section className="rounded-xl border border-border/60 bg-card/40 p-5">
          <div className="flex items-start gap-3">
            <Store className="text-primary shrink-0 mt-0.5" size={22} />
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold">5. Divulgue o link da sua loja</h2>
              <p className="mt-1 text-sm text-muted-foreground">Coloque na bio do Instagram e mande no WhatsApp.</p>
              {link && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <code className="text-xs bg-secondary/40 border border-border rounded-md px-2.5 py-2 break-all basis-full">{link}</code>
                  <Button variant="outline" size="sm" onClick={() => { navigator.clipboard?.writeText(link); toast.success('Link copiado.') }}><Copy size={14} /> Copiar</Button>
                  <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary px-2"><ExternalLink size={14} /> Abrir</a>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Passo 6: nota fiscal */}
        <section id="nota" className="rounded-xl border border-border/60 bg-card/40 p-5 scroll-mt-20">
          <div className="flex items-start gap-3">
            <Receipt className="text-primary shrink-0 mt-0.5" size={22} />
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold">6. Ligue a nota fiscal</h2>
              <p className="mt-1 mb-4 text-sm text-muted-foreground">Emita a nota de cada venda paga: com um toque, usando o certificado digital da empresa, ou de graça no site do governo.</p>
              <FiscalConfig onMudou={() => carregarFiscal()} />
            </div>
          </div>
        </section>

        {/* Pedidos */}
        <section className="rounded-xl border border-border/60 bg-card/40 p-5">
          <h2 className="font-semibold">Pedidos da loja</h2>
          {pedidos.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Nenhum pedido ainda. Quando alguém comprar, aparece aqui, e a venda entra sozinha em Movimentações.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border/50">
              {pedidos.map(p => (
                <li key={p.id} className="py-2.5 flex items-start justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{p.comprador_nome || 'Cliente'}</p>
                    <p className="text-xs text-muted-foreground">{new Date(p.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · {ROTULO_STATUS[p.status] ?? p.status}</p>
                    {resumoEntrega(p.entrega) && (
                      <p className="text-xs text-muted-foreground mt-0.5 flex items-start gap-1"><Truck size={12} className="mt-0.5 shrink-0" />
                        <span>{resumoEntrega(p.entrega)}{Number(p.frete) > 0 ? ` · frete ${brl(Number(p.frete))}` : ''}</span></p>
                    )}
                  </div>
                  <div className="shrink-0 flex flex-col items-end gap-1.5">
                    <span className={`font-semibold ${p.status === 'pago' ? 'text-emerald-400' : 'text-muted-foreground'}`}>{brl(Number(p.total))}</span>
                    {p.status === 'pago' && fiscal !== 'indisponivel' && <BotaoNota nota={notas[p.id]} onClick={() => abrirNota(p)} />}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {govbr && <NotaGovBr pedido={govbr} onFechar={() => setGovbr(null)}
        onLigar={() => { setGovbr(null); setTimeout(() => document.getElementById('nota')?.scrollIntoView({ behavior: 'smooth' }), 100) }} />}
      {emitindo && fiscal && fiscal !== 'indisponivel' && (
        <EmitirNota pedido={emitindo} empresa={fiscal} nomeLoja={nomeLoja} notaAtual={notas[emitindo.id]}
          onFechar={() => setEmitindo(null)} onMudou={n => setNotas(m => ({ ...m, [emitindo.id]: n }))} />
      )}
    </AppShell>
  )
}

function BotaoNota({ nota, onClick }: { nota?: Nota; onClick: () => void }) {
  const base = 'inline-flex items-center gap-1 rounded-full border px-2.5 h-8 text-xs font-medium'
  if (nota?.status === 'autorizada') return <button onClick={onClick} className={`${base} border-emerald-400/50 text-emerald-300`}><FileText size={13} /> Nota{nota.numero ? ` nº ${nota.numero}` : ''}{nota.ambiente === 'homologacao' ? ' · teste' : ''}</button>
  if (nota?.status === 'processando') return <button onClick={onClick} className={`${base} border-border text-muted-foreground`}><Loader2 size={13} className="animate-spin" /> Nota em análise</button>
  if (nota?.status === 'erro') return <button onClick={onClick} className={`${base} border-red-400/50 text-red-300`}><FileText size={13} /> Nota recusada · ver</button>
  return <button onClick={onClick} className={`${base} border-primary/60 text-primary hover:bg-primary/10`}><FileText size={13} /> Emitir nota</button>
}
