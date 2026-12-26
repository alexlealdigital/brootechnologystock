import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, Copy, ExternalLink, Loader2, MessageCircle, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { supabase } from '@/lib/supabase'
import { formatarCep } from '@/lib/entrega'
import {
  consultarNota, docValido, emitirNota, enderecoDoCepFiscal, formatarDoc, formatarNcm, soDigitos, sugerirNcm, textoWhatsappNota,
  type Destinatario, type EmpresaSalva, type Nota,
} from '@/lib/fiscal'

const campo = 'w-full h-11 px-3 rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary'
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

type Item = { id: string; nome: string; qtd: number; preco: number }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PedidoNota = { id: string; total: number; frete?: number | null; itens?: Item[]; comprador_nome: string | null; comprador_email?: string | null; entrega?: any }
type Sugestao = { codigo: string; descricao: string }

function destDoPedido(p: PedidoNota): Destinatario {
  const a = p.entrega?.tipo === 'envio' ? p.entrega.endereco : null
  return {
    nome: p.comprador_nome || '', doc: '', email: p.comprador_email || '',
    cep: a?.cep || '', rua: a?.rua || '', numero: a?.numero || '', complemento: a?.complemento || '', bairro: a?.bairro || '', cidade: a?.cidade || '', uf: a?.uf || '',
  }
}

/** Janela de emissão: cliente, endereço e NCM confirmado com um toque. Mostra o resultado com PDF e WhatsApp. */
export function EmitirNota({ pedido, empresa, nomeLoja, notaAtual, onFechar, onMudou }: {
  pedido: PedidoNota; empresa: EmpresaSalva; nomeLoja: string; notaAtual?: Nota; onFechar: () => void; onMudou: (n: Nota) => void
}) {
  const [tipo, setTipo] = useState<'nfe' | 'nfse'>(empresa.nfe ? 'nfe' : 'nfse')
  const [dest, setDest] = useState<Destinatario>(() => destDoPedido(pedido))
  const [descricao, setDescricao] = useState(empresa.descricao_servico || '')
  const [ncms, setNcms] = useState<Record<string, string>>({})
  const [salvos, setSalvos] = useState<Record<string, string>>({})
  const [sugestoes, setSugestoes] = useState<Record<string, Sugestao[] | 'buscando' | 'limite'>>({})
  const [trocando, setTrocando] = useState<Record<string, boolean>>({})
  // Uma nota de teste não vale como a nota de verdade: em produção, o pedido pode ter uma nova.
  // A nota valendo abre sempre, mesmo com a loja de volta ao modo teste.
  const doAmbiente = notaAtual && (notaAtual.ambiente === empresa.ambiente || notaAtual.ambiente === 'producao') ? notaAtual : undefined
  const [nota, setNota] = useState<Nota | undefined>(doAmbiente && doAmbiente.status !== 'erro' ? doAmbiente : undefined)
  const [erro, setErro] = useState<string | null>(doAmbiente?.status === 'erro' ? doAmbiente.mensagem : null)
  const [enviando, setEnviando] = useState(false)
  const tentativas = useRef(0)
  const itens = (pedido.itens ?? []) as Item[]
  const telefone = soDigitos(pedido.entrega?.telefone || '')

  // NCM já salvo nos produtos; para os que não têm, já busca sugestões
  useEffect(() => {
    const ids = [...new Set(itens.map(i => i.id))]
    if (!ids.length) return
    supabase.from('products').select('id,ncm').in('id', ids).then(({ data }) => {
      const mapa: Record<string, string> = {}
      for (const p of (data ?? []) as { id: string; ncm: string | null }[]) if (p.ncm) mapa[p.id] = p.ncm
      setSalvos(mapa)
      for (const it of itens) if (!mapa[it.id]) buscar(it)
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function buscar(it: Item, texto?: string) {
    setSugestoes(s => ({ ...s, [it.id]: 'buscando' }))
    const r = await sugerirNcm(texto || it.nome)
    setSugestoes(s => ({ ...s, [it.id]: r }))
  }

  // Nota em processamento: confere a cada 4 s no primeiro minuto e depois a cada 20 s, por uns 5 minutos.
  // Passa dos 3 minutos em que o servidor libera a nota que não chegou à Focus.
  useEffect(() => {
    if (nota?.status !== 'processando') return
    if (tentativas.current >= 27) return
    const t = setTimeout(async () => {
      tentativas.current++
      const n = await consultarNota(nota.id)
      if (!n) { setNota(x => x && { ...x }); return } // falha de conexão: continua tentando
      onMudou(n)
      if (n.status === 'erro') { setErro(n.mensagem); setNota(undefined) } else setNota(n)
    }, tentativas.current < 15 ? 4000 : 20000)
    return () => clearTimeout(t)
  }, [nota]) // eslint-disable-line react-hooks/exhaustive-deps

  const mudar = (p: Partial<Destinatario>) => setDest(d => ({ ...d, ...p }))
  async function aoDigitarCep(v: string) {
    const d = soDigitos(v).slice(0, 8)
    mudar({ cep: d })
    if (d.length !== 8) return
    const e = await enderecoDoCepFiscal(d)
    if (e) setDest(x => ({ ...x, rua: x.rua || e.rua, bairro: x.bairro || e.bairro, cidade: e.cidade || x.cidade, uf: e.uf || x.uf }))
  }

  const ncmDe = (id: string) => soDigitos(ncms[id] || (!trocando[id] ? salvos[id] : '') || '')
  const faltaNcm = tipo === 'nfe' ? itens.find(i => ncmDe(i.id).length !== 8) : undefined

  async function emitir() {
    if (dest.nome.trim().length < 2) { toast.error('Informe o nome do cliente.'); return }
    if (!docValido(dest.doc)) { toast.error('Confira o CPF ou CNPJ do cliente.'); return }
    if (tipo === 'nfe') {
      if (soDigitos(dest.cep).length !== 8 || !dest.rua || !dest.bairro || !dest.cidade || dest.uf.length !== 2) { toast.error('Complete o endereço do cliente.'); return }
      if (faltaNcm) { toast.error(`Escolha o NCM de "${faltaNcm.nome}".`); return }
    }
    setEnviando(true); setErro(null)
    const r = await emitirNota({ pedido_id: pedido.id, tipo, dest, ncms: Object.fromEntries(itens.map(i => [i.id, ncmDe(i.id)])), descricao })
    setEnviando(false)
    if (!r.nota) { setErro(r.mensagem ?? 'Não deu para emitir agora.'); return }
    onMudou(r.nota)
    tentativas.current = 0
    if (r.nota.status === 'erro') { setErro(r.nota.mensagem || 'A Receita recusou a nota.'); return }
    setNota(r.nota)
  }

  const zap = nota?.danfe_url ? `https://wa.me/${telefone.length >= 10 ? `55${telefone}` : ''}?text=${encodeURIComponent(textoWhatsappNota(nota, nomeLoja))}` : ''

  return (
    <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-[100] sm:p-4" onClick={onFechar}>
      <div role="dialog" aria-modal="true" aria-labelledby="titulo-nota" onClick={e => e.stopPropagation()}
        className="bg-card text-foreground border border-border w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[94vh] overflow-y-auto">
        <div className="sticky top-0 bg-card z-10 px-5 pt-5 pb-3 border-b border-border flex items-start justify-between gap-3">
          <div>
            <h2 id="titulo-nota" className="text-lg font-semibold">Nota fiscal</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Pedido de {pedido.comprador_nome || 'cliente'} · {brl(Number(pedido.total))}</p>
          </div>
          <button onClick={onFechar} aria-label="Fechar" className="w-10 h-10 -mr-2 flex items-center justify-center"><X className="w-5 h-5" /></button>
        </div>

        {nota ? (
          <div className="px-5 py-6 space-y-4">
            {nota.status === 'processando' && (
              <div className="text-center space-y-2">
                <Loader2 className="mx-auto animate-spin text-primary" size={34} />
                <p className="font-medium">A Receita está conferindo a nota</p>
                <p className="text-sm text-muted-foreground">Costuma levar menos de um minuto. Pode fechar: o status aparece no pedido.</p>
              </div>
            )}
            {nota.status === 'autorizada' && (
              <>
                <div className="text-center space-y-1">
                  <CheckCircle2 className="mx-auto text-emerald-400" size={40} />
                  <p className="text-lg font-semibold">Nota autorizada{nota.numero ? ` nº ${nota.numero}` : ''}</p>
                  {nota.ambiente === 'homologacao' && <p className="text-xs text-amber-300">Nota de teste, sem valor fiscal.</p>}
                </div>
                {nota.danfe_url ? (
                  <div className="grid gap-2">
                    <a href={nota.danfe_url} target="_blank" rel="noreferrer" className="h-12 rounded-xl bg-primary text-primary-foreground font-semibold flex items-center justify-center gap-2"><ExternalLink size={18} /> Abrir PDF</a>
                    <a href={zap} target="_blank" rel="noreferrer" className="h-12 rounded-xl bg-[#25D366] text-white font-semibold flex items-center justify-center gap-2"><MessageCircle size={18} /> Mandar no WhatsApp</a>
                    <Button variant="outline" onClick={() => { navigator.clipboard?.writeText(nota.danfe_url!); toast.success('Link da nota copiado.') }}><Copy size={14} /> Copiar link</Button>
                  </div>
                ) : <p className="text-sm text-muted-foreground text-center">O PDF fica pronto em instantes. Abra o pedido de novo para pegar o link.</p>}
              </>
            )}
            {nota.status === 'cancelada' && <p className="text-center text-sm text-muted-foreground">Essa nota foi cancelada.</p>}
          </div>
        ) : (
          <div className="px-5 py-5 space-y-5">
            {erro && (
              <div className="rounded-lg border border-red-400/40 bg-red-400/10 p-3 text-sm flex gap-2">
                <AlertTriangle size={16} className="text-red-400 shrink-0 mt-0.5" />
                <div><p className="font-medium text-red-300">A nota não saiu</p><p className="text-muted-foreground">{erro}</p><p className="text-xs text-muted-foreground mt-1">Corrija abaixo e tente de novo.</p></div>
              </div>
            )}

            {empresa.ambiente === 'homologacao' && <p className="text-xs rounded-lg bg-amber-400/10 border border-amber-400/30 text-amber-200 px-3 py-2">Modo teste: a nota sai sem valor fiscal.</p>}

            {empresa.nfe && empresa.nfse && (
              <div role="radiogroup" className="grid grid-cols-2 gap-2">
                {(['nfe', 'nfse'] as const).map(t => (
                  <button key={t} type="button" role="radio" aria-checked={tipo === t} onClick={() => setTipo(t)}
                    className={`h-11 rounded-lg border text-sm font-medium ${tipo === t ? 'border-primary bg-primary/15' : 'border-border text-muted-foreground'}`}>
                    {t === 'nfe' ? 'Produto (NF-e)' : 'Serviço (NFS-e)'}
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-2">
              <p className="text-sm font-medium">Cliente</p>
              <input value={dest.nome} onChange={e => mudar({ nome: e.target.value })} placeholder="Nome completo" aria-label="Nome do cliente" className={campo} />
              <input value={formatarDoc(dest.doc)} onChange={e => mudar({ doc: soDigitos(e.target.value).slice(0, 14) })} inputMode="numeric" placeholder="CPF ou CNPJ" aria-label="CPF ou CNPJ" className={campo} />
              {soDigitos(dest.doc).length >= 11 && !docValido(dest.doc) && <p className="text-xs text-red-300">Esse CPF/CNPJ não confere.</p>}
              <input value={dest.email} onChange={e => mudar({ email: e.target.value })} type="email" inputMode="email" placeholder="E-mail (a nota vai para ele)" aria-label="E-mail do cliente" className={campo} />
            </div>

            {tipo === 'nfe' && (
              <div className="space-y-2">
                <p className="text-sm font-medium">Endereço do cliente</p>
                <div className="grid grid-cols-[1fr_5rem] gap-2">
                  <input value={formatarCep(dest.cep)} onChange={e => aoDigitarCep(e.target.value)} inputMode="numeric" placeholder="CEP" aria-label="CEP" className={campo} />
                  <input value={dest.uf} onChange={e => mudar({ uf: e.target.value.toUpperCase().slice(0, 2) })} placeholder="UF" aria-label="UF" className={campo} />
                </div>
                <input value={dest.rua} onChange={e => mudar({ rua: e.target.value })} placeholder="Rua" aria-label="Rua" className={campo} />
                <div className="grid grid-cols-[5rem_1fr] gap-2">
                  <input value={dest.numero} onChange={e => mudar({ numero: e.target.value })} placeholder="Nº" aria-label="Número" className={campo} />
                  <input value={dest.complemento} onChange={e => mudar({ complemento: e.target.value })} placeholder="Complemento" aria-label="Complemento" className={campo} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input value={dest.bairro} onChange={e => mudar({ bairro: e.target.value })} placeholder="Bairro" aria-label="Bairro" className={campo} />
                  <input value={dest.cidade} onChange={e => mudar({ cidade: e.target.value })} placeholder="Cidade" aria-label="Cidade" className={campo} />
                </div>
              </div>
            )}

            {tipo === 'nfe' ? (
              <div className="space-y-3">
                <div>
                  <p className="text-sm font-medium">Produtos e NCM</p>
                  <p className="text-xs text-muted-foreground">O NCM é o código fiscal do produto. Toque no que combina: ele fica salvo para as próximas notas.</p>
                </div>
                {itens.map(it => {
                  const salvo = salvos[it.id]
                  const sug = sugestoes[it.id]
                  const escolhido = ncmDe(it.id)
                  return (
                    <div key={it.id} className="rounded-lg border border-border/60 p-3 space-y-2">
                      <p className="text-sm"><span className="font-medium">{it.nome}</span> <span className="text-muted-foreground">× {it.qtd}</span></p>
                      {salvo && !trocando[it.id] ? (
                        <p className="text-sm flex items-center gap-2"><CheckCircle2 size={15} className="text-emerald-400" /> NCM {formatarNcm(salvo)}
                          <button type="button" onClick={() => { setTrocando(t => ({ ...t, [it.id]: true })); if (!sug || sug === 'limite') buscar(it) }} className="text-xs text-primary underline">trocar</button></p>
                      ) : (
                        <>
                          {sug === 'buscando' && <p className="text-xs text-muted-foreground flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> Procurando o código certo…</p>}
                          {Array.isArray(sug) && sug.length > 0 && (
                            <div role="radiogroup" aria-label={`NCM de ${it.nome}`} className="grid gap-1.5">
                              <p className="text-xs text-muted-foreground flex items-center gap-1"><Sparkles size={12} className="text-primary" /> Sugestões</p>
                              {sug.map(s => {
                                const ativo = escolhido === s.codigo
                                return (
                                  <button key={s.codigo} type="button" role="radio" aria-checked={ativo} onClick={() => setNcms(n => ({ ...n, [it.id]: s.codigo }))}
                                    className={`text-left rounded-lg border px-3 py-2 text-sm ${ativo ? 'border-primary bg-primary/15' : 'border-border hover:border-primary/50'}`}>
                                    <span className="font-mono font-medium">{formatarNcm(s.codigo)}</span>
                                    <span className="block text-xs text-muted-foreground line-clamp-2">{s.descricao}</span>
                                  </button>
                                )
                              })}
                            </div>
                          )}
                          {sug === 'limite' && <p className="text-xs text-amber-300">Você fez muitas buscas de NCM na última hora. Espere um pouco ou digite o NCM (está na nota de compra do fornecedor).</p>}
                          {Array.isArray(sug) && sug.length === 0 && <p className="text-xs text-muted-foreground">Não achamos sugestão pelo nome. Digite o NCM (está na nota de compra do fornecedor).</p>}
                          <input value={formatarNcm(ncms[it.id] || '')} onChange={e => setNcms(n => ({ ...n, [it.id]: soDigitos(e.target.value).slice(0, 8) }))}
                            inputMode="numeric" placeholder="Ou digite o NCM (8 números)" aria-label={`NCM de ${it.nome}`} className={campo} />
                        </>
                      )}
                    </div>
                  )
                })}
                {Number(pedido.frete) > 0 && <p className="text-xs text-muted-foreground">Frete de {brl(Number(pedido.frete))} entra na nota.</p>}
              </div>
            ) : (
              <label className="block text-sm space-y-1">
                <span className="font-medium">Descrição do serviço</span>
                <textarea value={descricao} onChange={e => setDescricao(e.target.value)} rows={3} placeholder="O que foi feito" className={`${campo} h-auto py-2`} />
              </label>
            )}

            <Button onClick={emitir} disabled={enviando} className="w-full h-12 bg-primary text-primary-foreground text-base">
              {enviando ? <><Loader2 size={18} className="animate-spin" /> Enviando para a Receita…</> : `Emitir nota · ${brl(Number(pedido.total))}`}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
