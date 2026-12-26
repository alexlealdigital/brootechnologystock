import { useState } from 'react'
import { toast } from 'sonner'
import { Copy, ExternalLink, X } from 'lucide-react'

export const EMISSOR_NACIONAL = 'https://www.nfse.gov.br/EmissorNacional'
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** Explica o caminho grátis: nota de serviço no Emissor Nacional, com a conta gov.br. */
export function BlocoGovBr() {
  return (
    <div className="space-y-2 text-sm">
      <p className="text-muted-foreground">
        O MEI que presta serviço emite a nota de graça no <strong className="text-foreground">Emissor Nacional</strong> do governo, entrando com a conta gov.br (selo prata ou ouro). Não precisa de certificado.
      </p>
      <p className="text-muted-foreground">Em cada pedido pago, toque em <strong className="text-foreground">Emitir nota</strong>: o BrooStock separa os dados para você copiar e colar lá.</p>
      <a href={EMISSOR_NACIONAL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-primary text-primary-foreground font-medium">
        <ExternalLink size={16} /> Abrir o Emissor Nacional
      </a>
    </div>
  )
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Pedido = { total: number; comprador_nome: string | null; comprador_email?: string | null; itens?: any }

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  if (!valor) return null
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{rotulo}</p>
        <p className="text-sm break-words">{valor}</p>
      </div>
      <button type="button" onClick={() => { navigator.clipboard?.writeText(valor); toast.success(`${rotulo} copiado.`) }}
        aria-label={`Copiar ${rotulo}`} className="shrink-0 w-10 h-10 rounded-lg border border-border flex items-center justify-center hover:border-primary"><Copy size={15} /></button>
    </div>
  )
}

/** Sem certificado: dados do pedido prontos para copiar no Emissor Nacional. */
export function NotaGovBr({ pedido, onFechar, onLigar }: { pedido: Pedido; onFechar: () => void; onLigar: () => void }) {
  const [tipo, setTipo] = useState<'servico' | 'produto' | null>(null)
  const itens = Array.isArray(pedido.itens) ? pedido.itens : []
  const descricao = itens.map((i: { nome: string; qtd: number }) => `${i.nome}${i.qtd > 1 ? ` (${i.qtd})` : ''}`).join(', ')
  return (
    <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-[100] sm:p-4" onClick={onFechar}>
      <div role="dialog" aria-modal="true" aria-labelledby="titulo-govbr" onClick={e => e.stopPropagation()}
        className="bg-card text-foreground border border-border w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[94vh] overflow-y-auto">
        <div className="sticky top-0 bg-card z-10 px-5 pt-5 pb-3 border-b border-border flex items-start justify-between gap-3">
          <div>
            <h2 id="titulo-govbr" className="text-lg font-semibold">{tipo === 'servico' ? 'Nota de serviço grátis' : 'Nota fiscal'}</h2>
            <p className="text-xs text-muted-foreground mt-0.5">{tipo === 'servico' ? 'No Emissor Nacional, com a sua conta gov.br' : 'Você ainda não ligou a nota com certificado'}</p>
          </div>
          <button onClick={onFechar} aria-label="Fechar" className="w-10 h-10 -mr-2 flex items-center justify-center"><X className="w-5 h-5" /></button>
        </div>
        {tipo !== 'servico' ? (
          <div className="px-5 py-5 space-y-4">
            <p className="text-sm font-medium">O que foi vendido neste pedido?</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setTipo('servico')} className="h-12 rounded-lg border border-border hover:border-primary text-sm font-medium">Um serviço</button>
              <button type="button" onClick={() => setTipo('produto')} aria-pressed={tipo === 'produto'}
                className={`h-12 rounded-lg border text-sm font-medium ${tipo === 'produto' ? 'border-primary bg-primary/10' : 'border-border hover:border-primary'}`}>Um produto</button>
            </div>
            {tipo === 'produto' && (
              <div className="rounded-lg border border-amber-400/40 bg-amber-400/10 p-3 text-sm space-y-2">
                <p className="text-amber-100">Venda de produto pede nota de produto (NF-e). Ela não sai no site do governo de graça e precisa do certificado digital A1 da empresa.</p>
                <button onClick={onLigar} className="h-10 px-4 rounded-lg bg-primary text-primary-foreground font-medium">Ligar a nota com certificado</button>
              </div>
            )}
          </div>
        ) : (
        <div className="px-5 py-5 space-y-4">
          <ol className="text-sm text-muted-foreground list-decimal pl-5 space-y-1">
            <li>Abra o Emissor Nacional e entre com o gov.br.</li>
            <li>Toque em Emitir NFS-e e cole os dados abaixo.</li>
            <li>Peça o CPF ao cliente, se ele quiser a nota no nome dele.</li>
          </ol>
          <div className="space-y-2">
            <Linha rotulo="Cliente" valor={pedido.comprador_nome || ''} />
            <Linha rotulo="E-mail do cliente" valor={pedido.comprador_email || ''} />
            <Linha rotulo="Descrição" valor={descricao} />
            <Linha rotulo="Valor" valor={brl(Number(pedido.total)).replace('R$', '').trim()} />
          </div>
          <a href={EMISSOR_NACIONAL} target="_blank" rel="noreferrer" className="h-12 rounded-xl bg-primary text-primary-foreground font-semibold flex items-center justify-center gap-2"><ExternalLink size={18} /> Abrir o Emissor Nacional</a>
          <p className="text-xs text-muted-foreground text-center">Quer a nota com um toque? <button onClick={onLigar} className="text-primary underline">Ligue a nota com certificado A1</button>.</p>
        </div>
        )}
      </div>
    </div>
  )
}
