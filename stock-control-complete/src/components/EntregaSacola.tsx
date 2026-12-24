import { useEffect, useMemo, useState } from 'react'
import { Loader2, MapPin, MessageCircle, Truck } from 'lucide-react'
import {
  ENDERECO_VAZIO, enderecoDoCep, entregaDaLoja, formatarCep, prazoTexto, soDigitos,
  type Endereco, type EntregaDaLoja, type EscolhaEntrega, type OpcaoFrete,
} from '@/lib/entrega'

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const campo = 'w-full h-12 rounded-2xl border border-black/15 px-4 bg-white text-[#141414] placeholder:text-gray-400 focus:outline-none focus:border-black/40'

type Tipo = 'retirada' | 'combinar' | 'envio'

/** Bolinha de escolha bem visível, na cor da loja (o rádio nativo some no modo escuro do celular). */
function Marcador({ ativo }: { ativo: boolean }) {
  return (
    <span aria-hidden="true"
      className="mt-0.5 shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center transition"
      style={ativo ? { background: 'var(--loja, #141414)', borderColor: 'var(--loja, #141414)' } : { borderColor: '#9ca3af' }}>
      {ativo && <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--loja-txt, #fff)' }} />}
    </span>
  )
}

const bordaAtiva = { borderColor: 'var(--loja, #141414)', boxShadow: '0 0 0 1px var(--loja, #141414)' }

/**
 * Etapa "Como você quer receber?" da sacola. Mostra só o que a loja oferece; loja sem entregas
 * configuradas não mostra nada (a compra segue como antes). Avisa o pai da escolha e do frete.
 */
export function EntregaSacola({ seller, itens, onMudar }: {
  seller: string
  itens: { id: string; qtd: number }[]
  /** escolha completa (ou null se falta algo), frete e se a loja pede entrega */
  onMudar: (r: { escolha: EscolhaEntrega | null; frete: number; exige: boolean }) => void
}) {
  const [cfg, setCfg] = useState<EntregaDaLoja | null>(null)
  const [tipo, setTipo] = useState<Tipo | null>(null)
  const [telefone, setTelefone] = useState('')
  const [end, setEnd] = useState<Endereco>(ENDERECO_VAZIO)
  const [opcoes, setOpcoes] = useState<OpcaoFrete[] | null>(null)
  const [servico, setServico] = useState<number | null>(null)
  const [cotando, setCotando] = useState(false)
  const [motivo, setMotivo] = useState<string | null>(null)
  const chaveItens = useMemo(() => JSON.stringify(itens), [itens])

  useEffect(() => {
    let vivo = true
    entregaDaLoja(seller, itens).then(c => {
      if (!vivo) return
      setCfg(c)
      if (c?.configurada) {
        const so = [c.retirada && 'retirada', c.combinar && 'combinar', c.envio && 'envio'].filter(Boolean) as Tipo[]
        if (so.length === 1) setTipo(so[0])
      }
    })
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seller])

  // Sacola mudou: a cotação antiga não vale mais
  useEffect(() => { setOpcoes(null); setServico(null) }, [chaveItens])

  async function cotar(cep: string) {
    if (soDigitos(cep).length !== 8) return
    setCotando(true); setMotivo(null); setServico(null)
    const [r, auto] = await Promise.all([entregaDaLoja(seller, itens, cep), enderecoDoCep(cep)])
    setCotando(false)
    if (auto) setEnd(e => ({ ...e, ...Object.fromEntries(Object.entries(auto).filter(([, v]) => v)) }))
    const op = r?.opcoes ?? []
    setOpcoes(op)
    setMotivo(op.length ? null : r?.motivo ?? 'cotacao')
    if (op.length) setServico(op[0].id)
  }

  const fone = soDigitos(telefone)
  const enderecoOk = soDigitos(end.cep).length === 8 && end.rua.trim() && end.numero.trim() && end.bairro.trim() && end.cidade.trim() && /^[A-Za-z]{2}$/.test(end.uf)
  const escolhido = opcoes?.find(o => o.id === servico) ?? null
  const exige = !!cfg?.configurada

  useEffect(() => {
    let escolha: EscolhaEntrega | null = null
    let frete = 0
    if (tipo === 'retirada') escolha = { tipo }
    else if (tipo === 'combinar' && fone.length >= 10) escolha = { tipo, telefone: fone }
    else if (tipo === 'envio' && escolhido && enderecoOk && fone.length >= 10) {
      escolha = { tipo, servico: escolhido.id, endereco: { ...end, cep: soDigitos(end.cep), uf: end.uf.toUpperCase() }, telefone: fone }
      frete = escolhido.preco
    }
    onMudar({ escolha, frete, exige })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo, fone, enderecoOk, escolhido?.id, escolhido?.preco, end, exige])

  if (!cfg) return null
  if (!cfg.configurada) return null

  const Opcao = ({ v, icone, titulo, texto }: { v: Tipo; icone: React.ReactNode; titulo: string; texto: string }) => (
    <label className="flex items-start gap-3 p-3 rounded-2xl border border-black/15 cursor-pointer transition focus-within:ring-2 focus-within:ring-black/30" style={tipo === v ? bordaAtiva : undefined}>
      <input type="radio" name="entrega" checked={tipo === v} onChange={() => setTipo(v)} className="sr-only" />
      <Marcador ativo={tipo === v} />
      <span className="text-[#141414] shrink-0 mt-0.5">{icone}</span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{titulo}</span>
        <span className="block text-xs text-gray-500">{texto}</span>
      </span>
    </label>
  )

  const set = (k: keyof Endereco) => (e: React.ChangeEvent<HTMLInputElement>) => setEnd(x => ({ ...x, [k]: e.target.value }))

  return (
    <fieldset className="pb-4">
      <legend className="text-sm font-semibold text-[#141414] mb-2">Como você quer receber?</legend>
      <div className="space-y-2">
        {cfg.envio && <Opcao v="envio" icone={<Truck className="w-4 h-4" />} titulo="Receber em casa" texto="Correios ou transportadora, com rastreio." />}
        {cfg.retirada && <Opcao v="retirada" icone={<MapPin className="w-4 h-4" />} titulo="Retirar na loja" texto={cfg.retiradaEndereco || 'Sem frete. A loja avisa quando estiver separado.'} />}
        {cfg.combinar && <Opcao v="combinar" icone={<MessageCircle className="w-4 h-4" />} titulo="Combinar a entrega" texto="A loja chama você no WhatsApp para combinar." />}
      </div>

      {tipo === 'envio' && (
        <div className="mt-3 space-y-3">
          <div className="flex gap-2">
            <input value={formatarCep(end.cep)} inputMode="numeric" autoComplete="postal-code" placeholder="Seu CEP" aria-label="CEP"
              onChange={e => { const v = soDigitos(e.target.value).slice(0, 8); setEnd(x => ({ ...x, cep: v })); if (v.length === 8) cotar(v); else { setOpcoes(null); setServico(null) } }}
              className={`${campo} flex-1`} />
            <button type="button" onClick={() => cotar(end.cep)} disabled={soDigitos(end.cep).length !== 8 || cotando}
              className="h-12 px-4 rounded-2xl border border-black/15 text-sm font-semibold disabled:opacity-50">
              {cotando ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Calcular'}
            </button>
          </div>

          {opcoes && opcoes.length > 0 && (
            <div className="space-y-2" role="radiogroup" aria-label="Opções de frete">
              {opcoes.map(o => (
                <label key={o.id} className="flex items-center gap-3 p-3 rounded-2xl border border-black/15 cursor-pointer transition focus-within:ring-2 focus-within:ring-black/30" style={servico === o.id ? bordaAtiva : undefined}>
                  <input type="radio" name="frete" checked={servico === o.id} onChange={() => setServico(o.id)} className="sr-only" />
                  <Marcador ativo={servico === o.id} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold truncate">{o.empresa} {o.nome}</span>
                    <span className="block text-xs text-gray-500">{prazoTexto(o.prazo)}{o.destaque ? ` · ${o.destaque}` : ''}</span>
                  </span>
                  <span className="text-sm font-semibold">{brl(o.preco)}</span>
                </label>
              ))}
            </div>
          )}
          {opcoes && opcoes.length === 0 && !cotando && (
            <p className="text-xs text-amber-700 bg-amber-50 rounded-xl p-3">
              {motivo === 'medidas'
                ? 'Esta loja ainda não informou as medidas de um dos produtos. Escolha outra forma de entrega ou fale com a loja.'
                : 'Não encontramos frete para este CEP agora. Confira o CEP ou escolha outra forma de entrega.'}
            </p>
          )}

          {opcoes && opcoes.length > 0 && (
            <div className="grid grid-cols-6 gap-2">
              <input value={end.rua} onChange={set('rua')} placeholder="Rua" autoComplete="address-line1" aria-label="Rua" maxLength={120} className={`${campo} col-span-6`} />
              <input value={end.numero} onChange={set('numero')} placeholder="Número" aria-label="Número" maxLength={20} className={`${campo} col-span-2`} />
              <input value={end.complemento} onChange={set('complemento')} placeholder="Complemento" autoComplete="address-line2" aria-label="Complemento" maxLength={60} className={`${campo} col-span-4`} />
              <input value={end.bairro} onChange={set('bairro')} placeholder="Bairro" aria-label="Bairro" maxLength={60} className={`${campo} col-span-6`} />
              <input value={end.cidade} onChange={set('cidade')} placeholder="Cidade" autoComplete="address-level2" aria-label="Cidade" maxLength={60} className={`${campo} col-span-4`} />
              <input value={end.uf} onChange={e => setEnd(x => ({ ...x, uf: e.target.value.replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase() }))} placeholder="UF" autoComplete="address-level1" aria-label="Estado (UF)" className={`${campo} col-span-2 text-center`} />
            </div>
          )}
        </div>
      )}

      {(tipo === 'envio' || tipo === 'combinar') && (
        <input value={telefone} onChange={e => setTelefone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel"
          placeholder="Seu WhatsApp com DDD" aria-label="WhatsApp com DDD" maxLength={20} className={`${campo} mt-3`} />
      )}
    </fieldset>
  )
}
