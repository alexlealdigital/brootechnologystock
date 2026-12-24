import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useParams } from 'wouter'
import { toast } from 'sonner'
import {
  Search, Store, ShoppingBag, Minus, Plus, X, Loader2, MessageCircle, Instagram, MapPin, Clock,
  FileText, ShieldCheck, Package, Truck, RefreshCw, CreditCard, Lock, ChevronRight, ArrowRight, Check,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { finalizarCompra, lojaAceitaPagamento } from '@/lib/conecta'
import { EntregaSacola } from '@/components/EntregaSacola'
import type { EscolhaEntrega } from '@/lib/entrega'
import {
  COLUNAS_VITRINE, TROCAS_PADRAO, abasDaLoja, brl, carregarCategoriasDaLoja, carregarLojaPublica, clarear, corValida,
  descontoPct, escolherDestaques, linkWhatsapp, nomeDoProduto, precoAntigo, precoDe, rotuloDocumento, seloDe,
  supabasePublico, textoSobre, type LojaPublica, type ProdutoVitrine,
  chaveItem, escolhaCompleta, fichaDe, fotosDo, gruposDe, rotuloEscolha, temOpcoes, type Escolha,
} from '@/lib/vitrine'

/**
 * Vitrine pública da loja virtual: /loja/:sellerId.
 * Visual editorial: fundo claro e quente, fotos grandes, tipografia forte e a cor da marca só nos detalhes.
 * A query SEMPRE filtra por sellerId e roda sem login (cliente público): todo mundo vê a mesma loja.
 */

const RETORNO: Record<string, [string, string]> = {
  ok: ['Pagamento aprovado!', 'Obrigado pela compra. A loja já recebeu o seu pedido e o recibo foi para o seu e-mail.'],
  pendente: ['Pagamento em análise', 'Assim que o Mercado Pago confirmar, a loja recebe o seu pedido.'],
  falhou: ['O pagamento não foi concluído', 'Nada foi cobrado. Você pode tentar de novo.'],
}

const TITULO = { fontFamily: 'Poppins, Inter, sans-serif' } as const

type Tema = CSSProperties & { '--loja': string; '--loja-txt': string; '--loja-suave': string; '--loja-fundo': string; '--loja-texto': string }
type Info = 'pagamento' | 'entrega' | 'trocas'

export default function StoreCatalog() {
  const { sellerId } = useParams<{ sellerId?: string }>()
  const [loja, setLoja] = useState<LojaPublica | null>(null)
  const [ordemCategorias, setOrdemCategorias] = useState<string[] | null>(null)
  const [produtos, setProdutos] = useState<ProdutoVitrine[]>([])
  const [carregando, setCarregando] = useState(true)
  const [busca, setBusca] = useState('')
  const [categoria, setCategoria] = useState('todas')
  const [aberto, setAberto] = useState<ProdutoVitrine | null>(null)
  const [contato, setContato] = useState<ProdutoVitrine | null>(null)
  const [info, setInfo] = useState<Info | null>(null)
  const [aceitaPagamento, setAceitaPagamento] = useState(false)
  // Sacola: uma linha por produto + opção escolhida (Legging M e Legging G são duas linhas)
  const [carrinho, setCarrinho] = useState<Record<string, { id: string; qtd: number; escolha: Escolha }>>({})
  const [carrinhoAberto, setCarrinhoAberto] = useState(false)
  const [retorno, setRetorno] = useState(() => new URLSearchParams(window.location.search).get('status'))

  useEffect(() => {
    if (!sellerId) { setCarregando(false); return }
    let vivo = true
    ;(async () => {
      const [cfg, aceita, cats] = await Promise.all([carregarLojaPublica(sellerId), lojaAceitaPagamento(sellerId), carregarCategoriasDaLoja(sellerId)])
      const consulta = (colunas: string) => supabasePublico().from('products').select(colunas)
        .eq('user_id', sellerId).eq('is_published', true).eq('is_visible_on_site', true)
        .order('site_order', { ascending: true })
      // Bancos sem as colunas novas (SQL 009/012 ainda não rodados) continuam abrindo a loja
      let { data, error } = await consulta(COLUNAS_VITRINE)
      for (const tirar of [', ficha', ', site_fotos, opcoes, ficha', ', destaque, site_fotos, opcoes, ficha']) {
        if (!error) break
        ;({ data, error } = await consulta(COLUNAS_VITRINE.replace(tirar, '')))
      }
      if (!vivo) return
      if (error) toast.error('Não deu para carregar os produtos. Atualize a página.')
      setLoja(cfg)
      setOrdemCategorias(cats)
      setAceitaPagamento(aceita)
      setProdutos(((data as unknown) as ProdutoVitrine[]) ?? [])
      setCarregando(false)
    })()
    return () => { vivo = false }
  }, [sellerId])

  const cor = corValida(loja?.cor)
  // Cor clara (bege, amarelo) não serve como texto sobre fundo claro: aí o texto usa o quase preto
  const corClara = textoSobre(cor) !== '#FFFFFF'
  const tema: Tema = {
    '--loja': cor, '--loja-txt': textoSobre(cor), '--loja-suave': clarear(cor, 0.88), '--loja-fundo': clarear(cor, 0.96),
    '--loja-texto': corClara ? '#141414' : cor,
  }
  const nomeLoja = loja?.nome?.trim() || 'Loja virtual'

  useEffect(() => {
    document.title = loja?.nome ? `${loja.nome} · Loja virtual` : 'Loja virtual'
  }, [loja?.nome])

  const categorias = useMemo(() => abasDaLoja(ordemCategorias, produtos), [ordemCategorias, produtos])
  const topo = useMemo(() => escolherDestaques(produtos), [produtos])
  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    const cat = categoria.toLocaleLowerCase('pt-BR')
    return produtos.filter(p =>
      (categoria === 'todas' || p.category?.trim().toLocaleLowerCase('pt-BR') === cat) &&
      (!termo || nomeDoProduto(p).toLowerCase().includes(termo) || (p.site_description ?? '').toLowerCase().includes(termo)))
  }, [produtos, busca, categoria])

  const adicionar = (p: ProdutoVitrine, escolha: Escolha = {}) => {
    // Produto com tamanho/cor: abre a ficha para o cliente escolher antes
    if (temOpcoes(p) && !escolhaCompleta(p, escolha)) { setAberto(p); return }
    const max = Math.max(0, Number(p.quantity ?? 99))
    const noCarrinho = Object.values(carrinho).filter(l => l.id === p.id).reduce((s, l) => s + l.qtd, 0)
    if (noCarrinho >= max) { toast.error('Não há mais unidades em estoque.'); return }
    const k = chaveItem(p.id, escolha)
    setCarrinho(c => ({ ...c, [k]: { id: p.id, escolha, qtd: (c[k]?.qtd || 0) + 1 } }))
    const rot = rotuloEscolha(p, escolha)
    toast.success(`${nomeDoProduto(p)}${rot ? ` (${rot})` : ''} na sacola.`)
  }
  const itensCarrinho = Object.entries(carrinho)
    .map(([chave, l]) => ({ chave, p: produtos.find(x => x.id === l.id)!, qtd: l.qtd, escolha: l.escolha }))
    .filter(i => i.p)
  const totalCarrinho = itensCarrinho.reduce((s, i) => s + precoDe(i.p) * i.qtd, 0)
  const qtdCarrinho = itensCarrinho.reduce((s, i) => s + i.qtd, 0)

  const abrirWhatsapp = (texto: string) => {
    if (loja?.whatsapp) window.open(linkWhatsapp(loja.whatsapp, texto), '_blank', 'noopener,noreferrer')
  }
  const perguntar = (p: ProdutoVitrine) => {
    if (loja?.whatsapp) abrirWhatsapp(`Olá! Vi na sua loja virtual e tenho interesse em: ${nomeDoProduto(p)} (${brl(precoDe(p))}).`)
    else setContato(p)
  }

  // Botões de confiança: só os que têm conteúdo real
  const confianca: { chave: Info | 'whats'; icone: ReactNode; texto: string }[] = [
    ...(aceitaPagamento ? [{ chave: 'pagamento' as const, icone: <ShieldCheck className="w-4 h-4" />, texto: 'Compra segura' }] : []),
    ...(loja?.entrega ? [{ chave: 'entrega' as const, icone: <Truck className="w-4 h-4" />, texto: 'Entrega' }] : []),
    { chave: 'trocas' as const, icone: <RefreshCw className="w-4 h-4" />, texto: 'Trocas' },
    ...(loja?.whatsapp ? [{ chave: 'whats' as const, icone: <MessageCircle className="w-4 h-4" />, texto: 'Fale com a loja' }] : []),
  ]

  if (!sellerId) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] flex items-center justify-center p-4 text-gray-900">
        <div className="text-center max-w-sm">
          <Store className="w-10 h-10 mx-auto text-gray-400 mb-3" />
          <p className="font-medium">Link de loja incompleto</p>
          <p className="text-sm text-gray-500 mt-1">Peça à loja o link completo (algo como /loja/xxxxxxxx).</p>
        </div>
      </div>
    )
  }

  return (
    <div style={tema} className="min-h-screen bg-[#FAF9F7] text-[#141414] antialiased" lang="pt-BR">
      {/* Topo */}
      <header className="sticky top-0 z-30 bg-[#FAF9F7]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center gap-3">
          <Marca loja={loja} nome={nomeLoja} tamanho={38} />
          <div className="min-w-0 flex-1">
            <h1 className="font-semibold text-[16px] leading-tight truncate tracking-tight" style={TITULO}>{nomeLoja}</h1>
            {loja?.cidade && <p className="text-[11px] text-gray-500 truncate">{loja.cidade}</p>}
          </div>
          {aceitaPagamento && (
            <button
              onClick={() => setCarrinhoAberto(true)}
              aria-label={`Sacola, ${qtdCarrinho} ${qtdCarrinho === 1 ? 'item' : 'itens'}`}
              className="relative w-11 h-11 rounded-full flex items-center justify-center hover:bg-black/5 transition"
            >
              <ShoppingBag className="w-[22px] h-[22px]" strokeWidth={1.6} />
              {qtdCarrinho > 0 && (
                <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center bg-[var(--loja)] text-[var(--loja-txt)]">{qtdCarrinho}</span>
              )}
            </button>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-5 pb-36">
        {carregando ? <Esqueleto /> : (
          <>
            {/* Abertura editorial */}
            {!busca && (
              <section className="pt-2 pb-6">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--loja-texto)]">
                  {topo.rotulo === 'Destaque' ? 'Seleção da loja' : 'Chegou agora'}
                </p>
                <h2 className="mt-2 text-[30px] sm:text-[44px] leading-[1.05] font-semibold tracking-tight max-w-2xl" style={TITULO}>
                  {loja?.slogan || nomeLoja}
                </h2>
              </section>
            )}

            {!busca && topo.itens.length > 0 && (
              <Vitrine itens={topo.itens} rotulo={topo.rotulo} aceita={aceitaPagamento} onAbrir={setAberto} onComprar={adicionar} onPerguntar={perguntar} />
            )}

            {/* Confiança: botões que explicam */}
            {!busca && produtos.length > 0 && (
              <ul className="mt-6 -mx-5 px-5 flex gap-2 overflow-x-auto no-scrollbar">
                {confianca.map(c => (
                  <li key={c.chave} className="shrink-0">
                    <button
                      onClick={() => (c.chave === 'whats' ? abrirWhatsapp(`Olá, ${nomeLoja}! Vim pela loja virtual.`) : setInfo(c.chave))}
                      className="h-10 pl-3 pr-4 rounded-full bg-white border border-black/[0.08] text-[13px] font-medium inline-flex items-center gap-2 hover:border-black/20 transition shadow-[0_1px_2px_rgba(0,0,0,.04)]"
                    >
                      <span className="w-6 h-6 rounded-full flex items-center justify-center bg-[var(--loja-suave)] text-[var(--loja-texto)]">{c.icone}</span>
                      {c.texto}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {/* Busca e categorias */}
            <div className="mt-8 scroll-mt-20">
              <label className="flex items-center gap-2 h-12 rounded-2xl bg-white border border-black/[0.08] px-4 focus-within:border-black/30 transition">
                <Search className="w-[18px] h-[18px] text-gray-400 shrink-0" strokeWidth={1.8} />
                <span className="sr-only">Buscar produtos</span>
                <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="O que você procura?"
                  className="flex-1 min-w-0 bg-transparent outline-none text-[15px] placeholder:text-gray-400" type="search" enterKeyHint="search" />
                {busca && <button onClick={() => setBusca('')} aria-label="Limpar busca" className="w-8 h-8 -mr-2 flex items-center justify-center text-gray-400"><X className="w-4 h-4" /></button>}
              </label>
              {categorias.length > 0 && (
                <nav aria-label="Categorias" className="mt-4 -mx-5 px-5 flex gap-6 overflow-x-auto no-scrollbar border-b border-black/[0.07]">
                  {['todas', ...categorias].map(c => {
                    const ativo = categoria === c
                    return (
                      <button key={c} onClick={() => setCategoria(c)} aria-pressed={ativo}
                        className={`shrink-0 h-11 text-[14px] transition border-b-2 -mb-px ${ativo ? 'font-semibold border-[#141414] text-[#141414]' : 'font-medium border-transparent text-gray-500 hover:text-gray-800'}`}>
                        {c === 'todas' ? 'Tudo' : c}
                      </button>
                    )
                  })}
                </nav>
              )}
            </div>

            {/* Produtos */}
            <section aria-labelledby="titulo-produtos" className="mt-6">
              <div className="flex items-baseline justify-between mb-4">
                <h2 id="titulo-produtos" className="text-[20px] font-semibold tracking-tight" style={TITULO}>
                  {busca ? 'Resultado da busca' : categoria === 'todas' ? 'Todos os produtos' : categoria}
                </h2>
                <span className="text-xs text-gray-500">{filtrados.length} {filtrados.length === 1 ? 'peça' : 'peças'}</span>
              </div>
              {filtrados.length === 0 ? (
                <div className="rounded-3xl bg-white p-10 text-center">
                  <Package className="w-8 h-8 mx-auto text-gray-300" strokeWidth={1.5} />
                  <p className="mt-3 font-medium">{produtos.length ? 'Nada encontrado' : 'Novidades chegando'}</p>
                  <p className="text-sm text-gray-500 mt-1">{produtos.length ? 'Tente outra palavra ou veja todas as categorias.' : 'Esta loja ainda não publicou produtos. Volte em breve.'}</p>
                </div>
              ) : (
                <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3 gap-y-7 sm:gap-x-5">
                  {filtrados.map(p => (
                    <li key={p.id}>
                      <Cartao p={p} aceita={aceitaPagamento} onAbrir={() => setAberto(p)} onComprar={() => adicionar(p)} onPerguntar={() => perguntar(p)} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <SobreLoja loja={loja} nome={nomeLoja} />
          </>
        )}
      </main>

      <footer className="border-t border-black/[0.07]">
        <div className="max-w-6xl mx-auto px-5 py-8 text-xs text-gray-500 space-y-3">
          {aceitaPagamento && (
            <p className="flex items-center gap-2"><Lock className="w-3.5 h-3.5" /> Pagamento protegido pelo Mercado Pago · Pix e cartão</p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>© {new Date().getFullYear()} {nomeLoja}{loja?.documento ? ` · ${rotuloDocumento(loja.documento)}` : ''}</span>
            <a href="/" className="hover:text-gray-800">Loja criada com <strong className="font-semibold">BrooStock</strong></a>
          </div>
        </div>
      </footer>

      {/* Barra da sacola */}
      {aceitaPagamento && qtdCarrinho > 0 && !carrinhoAberto && !aberto && !info && (
        <div className="fixed bottom-0 inset-x-0 z-40 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-6 bg-gradient-to-t from-[#FAF9F7] via-[#FAF9F7]/90 to-transparent pointer-events-none">
          <button onClick={() => setCarrinhoAberto(true)}
            className="pointer-events-auto mx-auto max-w-md w-full flex items-center justify-between gap-3 rounded-full pl-6 pr-2 h-14 shadow-[0_12px_32px_rgba(0,0,0,.22)] bg-[#141414] text-white">
            <span className="flex items-center gap-2 text-[15px] font-medium"><ShoppingBag className="w-5 h-5" strokeWidth={1.8} /> Sacola · {qtdCarrinho}</span>
            <span className="h-10 px-4 rounded-full bg-[var(--loja)] text-[var(--loja-txt)] font-semibold flex items-center gap-1.5">{brl(totalCarrinho)} <ArrowRight className="w-4 h-4" /></span>
          </button>
        </div>
      )}

      {retorno && RETORNO[retorno] && (
        <Modal onFechar={() => { history.replaceState(null, '', window.location.pathname); setRetorno(null) }} rotulo={RETORNO[retorno][0]}>
          <div className="p-6 text-center">
            <div className={`mx-auto w-14 h-14 rounded-full flex items-center justify-center ${retorno === 'ok' ? 'bg-emerald-100 text-emerald-600' : retorno === 'pendente' ? 'bg-amber-100 text-amber-600' : 'bg-gray-100 text-gray-600'}`}>
              {retorno === 'ok' ? <ShieldCheck className="w-7 h-7" /> : retorno === 'pendente' ? <Clock className="w-7 h-7" /> : <X className="w-7 h-7" />}
            </div>
            <h2 className="mt-4 text-xl font-semibold" style={TITULO}>{RETORNO[retorno][0]}</h2>
            <p className="mt-2 text-sm text-gray-600 leading-relaxed">{RETORNO[retorno][1]}</p>
            <button onClick={() => { history.replaceState(null, '', window.location.pathname); setRetorno(null) }}
              className="mt-6 w-full h-12 rounded-full font-semibold bg-[#141414] text-white">Continuar comprando</button>
          </div>
        </Modal>
      )}

      {info && (
        <PainelInfo
          tipo={info} loja={loja} nome={nomeLoja} aceita={aceitaPagamento}
          onFechar={() => setInfo(null)} onWhatsapp={loja?.whatsapp ? () => abrirWhatsapp(`Olá, ${nomeLoja}! Tenho uma dúvida.`) : undefined}
        />
      )}

      {aberto && (
        <FolhaProduto
          p={aberto} loja={loja} aceita={aceitaPagamento} temWhatsapp={!!loja?.whatsapp}
          onFechar={() => setAberto(null)}
          onComprar={e => { adicionar(aberto, e); setAberto(null) }}
          onPerguntar={() => perguntar(aberto)}
          onInfo={t => setInfo(t)}
        />
      )}

      {carrinhoAberto && (
        <Carrinho
          seller={sellerId} itens={itensCarrinho} total={totalCarrinho}
          onQtd={(chave, qtd) => setCarrinho(c => { const n = { ...c }; if (qtd <= 0) delete n[chave]; else n[chave] = { ...n[chave], qtd }; return n })}
          onClose={() => setCarrinhoAberto(false)}
        />
      )}

      {contato && <ContactModal product={contato} onClose={() => setContato(null)} />}
    </div>
  )
}

// ---------- peças ----------

function Marca({ loja, nome, tamanho }: { loja: LojaPublica | null; nome: string; tamanho: number }) {
  const iniciais = nome.split(/\s+/).filter(Boolean).slice(0, 2).map(s => s[0]?.toUpperCase()).join('') || 'L'
  return loja?.logo_url ? (
    <img src={loja.logo_url} alt={`Logo de ${nome}`} width={tamanho} height={tamanho}
      className="object-contain bg-white ring-1 ring-black/[0.08] shrink-0" style={{ width: tamanho, height: tamanho, borderRadius: Math.round(tamanho * 0.26) }} />
  ) : (
    <span aria-hidden="true" className="flex items-center justify-center font-semibold shrink-0 bg-[var(--loja)] text-[var(--loja-txt)]"
      style={{ width: tamanho, height: tamanho, borderRadius: Math.round(tamanho * 0.26), fontSize: tamanho * 0.36, ...TITULO }}>
      {iniciais}
    </span>
  )
}

function Foto({ p, className = '' }: { p: ProdutoVitrine; className?: string }) {
  return p.image_url ? (
    <img src={p.image_url} alt={nomeDoProduto(p)} loading="lazy" className={`w-full h-full object-cover ${className}`} />
  ) : (
    <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-[var(--loja-fundo)] text-[var(--loja)]">
      <Package className="w-9 h-9 opacity-40" strokeWidth={1.3} aria-hidden="true" />
      <span className="text-[11px] font-medium text-gray-400">Foto em breve</span>
    </div>
  )
}

const TOM_SELO = {
  oferta: 'bg-[var(--loja)] text-[var(--loja-txt)]',
  acabando: 'bg-white/95 text-[#141414]',
  esgotado: 'bg-[#141414]/85 text-white',
}

function Cartao({ p, aceita, onAbrir, onComprar, onPerguntar }: {
  p: ProdutoVitrine; aceita: boolean; onAbrir: () => void; onComprar: () => void; onPerguntar: () => void
}) {
  const selo = seloDe(p)
  const esgotado = Number(p.quantity ?? 1) <= 0
  const de = precoAntigo(p)
  return (
    <article className="group">
      <div className="relative aspect-[4/5] rounded-[20px] overflow-hidden bg-[#EFEDE9]">
        <button onClick={onAbrir} className="absolute inset-0" aria-label={`Ver ${nomeDoProduto(p)}`}>
          <Foto p={p} className={`transition duration-500 group-hover:scale-[1.04] ${esgotado ? 'opacity-50 grayscale' : ''}`} />
        </button>
        {selo && <span className={`absolute top-3 left-3 rounded-full px-2.5 py-1 text-[11px] font-semibold shadow-sm ${TOM_SELO[selo.tom]}`}>{selo.texto}</span>}
        {aceita ? (
          !esgotado && (
            <button onClick={temOpcoes(p) ? onAbrir : onComprar} aria-label={temOpcoes(p) ? `Escolher opções de ${nomeDoProduto(p)}` : `Adicionar ${nomeDoProduto(p)} à sacola`}
              className="absolute bottom-3 right-3 w-10 h-10 rounded-full bg-white/95 text-[#141414] shadow-[0_4px_14px_rgba(0,0,0,.15)] flex items-center justify-center active:scale-90 transition hover:bg-[var(--loja)] hover:text-[var(--loja-txt)]">
              <Plus className="w-5 h-5" strokeWidth={2} />
            </button>
          )
        ) : (
          <button onClick={onPerguntar} aria-label={`Pedir ${nomeDoProduto(p)} pelo WhatsApp`}
            className="absolute bottom-3 right-3 w-10 h-10 rounded-full bg-white/95 text-emerald-600 shadow-[0_4px_14px_rgba(0,0,0,.15)] flex items-center justify-center active:scale-90 transition">
            <MessageCircle className="w-5 h-5" />
          </button>
        )}
      </div>
      <button onClick={onAbrir} className="mt-3 block w-full text-left">
        {p.category && <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-400">{p.category}</p>}
        <h3 className="mt-0.5 text-[14px] leading-snug font-medium line-clamp-2">{nomeDoProduto(p)}</h3>
        {gruposDe(p)[0] && <p className="mt-0.5 text-[11px] text-gray-500 truncate">{gruposDe(p)[0].valores.join(' · ')}</p>}
        <p className="mt-1.5 flex items-baseline gap-2">
          <span className="text-[15px] font-semibold">{brl(precoDe(p))}</span>
          {de && <span className="text-xs text-gray-400 line-through">{brl(de)}</span>}
        </p>
      </button>
    </article>
  )
}

function Vitrine({ itens, rotulo, aceita, onAbrir, onComprar, onPerguntar }: {
  itens: ProdutoVitrine[]; rotulo: string; aceita: boolean
  onAbrir: (p: ProdutoVitrine) => void; onComprar: (p: ProdutoVitrine) => void; onPerguntar: (p: ProdutoVitrine) => void
}) {
  const trilho = useRef<HTMLDivElement>(null)
  const [atual, setAtual] = useState(0)
  const aoRolar = () => {
    const el = trilho.current
    if (!el || !el.firstElementChild) return
    const passo = (el.firstElementChild as HTMLElement).offsetWidth + 12
    setAtual(Math.min(itens.length - 1, Math.round(el.scrollLeft / passo)))
  }
  return (
    <section aria-label="Vitrine" className="relative">
      <div ref={trilho} onScroll={aoRolar} className="-mx-5 px-5 flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar scroll-px-5">
        {itens.map(p => {
          const pct = descontoPct(p)
          const esgotado = Number(p.quantity ?? 1) <= 0
          const de = precoAntigo(p)
          return (
            <article key={p.id} className="snap-start shrink-0 w-[86%] sm:w-[48%] lg:w-[38%] relative rounded-[28px] overflow-hidden bg-[#EFEDE9] aspect-[4/5]">
              <button onClick={() => onAbrir(p)} className="absolute inset-0" aria-label={`Ver ${nomeDoProduto(p)}`}><Foto p={p} /></button>
              <div className="absolute inset-x-0 bottom-0 pt-24 pb-5 px-5 bg-gradient-to-t from-black/75 via-black/35 to-transparent text-white pointer-events-none">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] opacity-90">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--loja)]" /> {pct ? `${pct}% off` : rotulo}
                </span>
                <h3 className="mt-1.5 text-[22px] leading-tight font-semibold tracking-tight line-clamp-2" style={TITULO}>{nomeDoProduto(p)}</h3>
                <div className="mt-3 flex items-end justify-between gap-3 pointer-events-auto">
                  <p className="leading-tight">
                    {de && <span className="block text-xs line-through opacity-70">{brl(de)}</span>}
                    <span className="text-[22px] font-semibold">{brl(precoDe(p))}</span>
                  </p>
                  {aceita ? (
                    <button onClick={() => (temOpcoes(p) ? onAbrir(p) : onComprar(p))} disabled={esgotado}
                      className="h-11 px-5 rounded-full bg-white text-[#141414] text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 active:scale-95 transition">
                      {esgotado ? 'Esgotado' : <>Comprar <ArrowRight className="w-4 h-4" /></>}
                    </button>
                  ) : (
                    <button onClick={() => onPerguntar(p)} className="h-11 px-5 rounded-full bg-white text-[#141414] text-sm font-semibold inline-flex items-center gap-1.5 active:scale-95 transition">
                      <MessageCircle className="w-4 h-4" /> Pedir
                    </button>
                  )}
                </div>
              </div>
            </article>
          )
        })}
      </div>
      {itens.length > 1 && (
        <div className="mt-3 flex justify-center gap-1.5" aria-hidden="true">
          {itens.map((p, i) => <span key={p.id} className={`h-1 rounded-full transition-all duration-300 ${i === atual ? 'w-6 bg-[#141414]' : 'w-2 bg-black/15'}`} />)}
        </div>
      )}
    </section>
  )
}

function SobreLoja({ loja, nome }: { loja: LojaPublica | null; nome: string }) {
  if (!loja) return null
  const linhas = [
    loja.endereco || loja.cidade ? { icone: <MapPin className="w-4 h-4" />, texto: [loja.endereco, loja.cidade].filter(Boolean).join(' · ') } : null,
    loja.horario ? { icone: <Clock className="w-4 h-4" />, texto: loja.horario } : null,
    loja.documento ? { icone: <FileText className="w-4 h-4" />, texto: rotuloDocumento(loja.documento) } : null,
  ].filter(Boolean) as { icone: ReactNode; texto: string }[]
  if (!loja.sobre && !linhas.length && !loja.whatsapp && !loja.instagram) return null
  return (
    <section aria-labelledby="titulo-sobre" className="mt-16 rounded-[28px] bg-white p-6 sm:p-10 grid sm:grid-cols-[auto_1fr] gap-6 items-start">
      <Marca loja={loja} nome={nome} tamanho={72} />
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-400">Sobre a loja</p>
        <h2 id="titulo-sobre" className="mt-1 text-[24px] font-semibold tracking-tight" style={TITULO}>{nome}</h2>
        {loja.sobre && <p className="mt-3 text-[15px] text-gray-600 leading-relaxed whitespace-pre-line max-w-2xl">{loja.sobre}</p>}
        {linhas.length > 0 && (
          <ul className="mt-5 space-y-2.5 text-sm text-gray-700">
            {linhas.map((l, i) => <li key={i} className="flex items-start gap-2.5"><span className="text-gray-400 mt-0.5">{l.icone}</span><span>{l.texto}</span></li>)}
          </ul>
        )}
        {(loja.whatsapp || loja.instagram) && (
          <div className="mt-6 flex flex-wrap gap-2">
            {loja.whatsapp && (
              <a href={linkWhatsapp(loja.whatsapp, `Olá, ${nome}! Vim pela loja virtual.`)} target="_blank" rel="noopener noreferrer"
                className="h-11 px-5 rounded-full bg-[#141414] text-white text-sm font-semibold inline-flex items-center gap-2">
                <MessageCircle className="w-4 h-4" /> Conversar no WhatsApp
              </a>
            )}
            {loja.instagram && (
              <a href={`https://instagram.com/${loja.instagram}`} target="_blank" rel="noopener noreferrer"
                className="h-11 px-5 rounded-full border border-black/15 text-sm font-semibold inline-flex items-center gap-2">
                <Instagram className="w-4 h-4" /> @{loja.instagram}
              </a>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

function Esqueleto() {
  return (
    <div className="animate-pulse pt-2" aria-label="Carregando a loja">
      <div className="h-3 w-28 rounded bg-black/10" />
      <div className="mt-3 h-8 w-3/4 rounded bg-black/10" />
      <div className="mt-6 flex gap-3"><div className="w-[86%] shrink-0 aspect-[4/5] rounded-[28px] bg-black/[0.07]" /></div>
      <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map(i => <div key={i} className="aspect-[4/5] rounded-[20px] bg-black/[0.07]" />)}
      </div>
    </div>
  )
}

function useFecharComEsc(onFechar: () => void) {
  const ref = useRef(onFechar)
  ref.current = onFechar
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') ref.current() }
    window.addEventListener('keydown', f)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', f); document.body.style.overflow = antes }
  }, [])
}

/** Folha que sobe de baixo no celular e vira janela central no computador. */
function Modal({ children, onFechar, rotulo, largo = false }: { children: ReactNode; onFechar: () => void; rotulo: string; largo?: boolean }) {
  useFecharComEsc(onFechar)
  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-6 animate-[fadeIn_.15s_ease-out]" onClick={onFechar}>
      <div role="dialog" aria-modal="true" aria-label={rotulo} onClick={e => e.stopPropagation()}
        className={`bg-white text-[#141414] w-full ${largo ? 'sm:max-w-3xl' : 'sm:max-w-md'} rounded-t-[28px] sm:rounded-[28px] max-h-[94vh] overflow-y-auto shadow-2xl animate-[subir_.22s_ease-out]`}>
        {children}
      </div>
    </div>
  )
}

function PainelInfo({ tipo, loja, nome, aceita, onFechar, onWhatsapp }: {
  tipo: Info; loja: LojaPublica | null; nome: string; aceita: boolean; onFechar: () => void; onWhatsapp?: () => void
}) {
  const conteudo: Record<Info, { icone: ReactNode; titulo: string; corpo: ReactNode }> = {
    pagamento: {
      icone: <ShieldCheck className="w-6 h-6" />,
      titulo: 'Compra segura',
      corpo: (
        <ul className="space-y-4">
          <Item icone={<CreditCard className="w-4 h-4" />} titulo="Pix ou cartão" texto="Pague à vista no Pix ou parcele no cartão, na tela do Mercado Pago." />
          <Item icone={<Lock className="w-4 h-4" />} titulo="Seus dados protegidos" texto={`Os dados do cartão vão direto para o Mercado Pago. ${nome} não vê nem guarda esses dados.`} />
          <Item icone={<FileText className="w-4 h-4" />} titulo="Recibo no seu e-mail" texto="Assim que o pagamento é aprovado, o comprovante chega no e-mail que você informar." />
        </ul>
      ),
    },
    entrega: {
      icone: <Truck className="w-6 h-6" />,
      titulo: 'Entrega',
      corpo: <p className="text-[15px] leading-relaxed text-gray-700 whitespace-pre-line">{loja?.entrega}</p>,
    },
    trocas: {
      icone: <RefreshCw className="w-6 h-6" />,
      titulo: 'Trocas e devoluções',
      corpo: <p className="text-[15px] leading-relaxed text-gray-700 whitespace-pre-line">{loja?.trocas || TROCAS_PADRAO}</p>,
    },
  }
  const c = conteudo[tipo]
  return (
    <Modal onFechar={onFechar} rotulo={c.titulo}>
      <div className="relative px-6 pt-7 pb-6 bg-[var(--loja-fundo)]">
        <button onClick={onFechar} aria-label="Fechar" className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/80 flex items-center justify-center"><X className="w-5 h-5" /></button>
        <span className="w-12 h-12 rounded-2xl flex items-center justify-center bg-[var(--loja)] text-[var(--loja-txt)]">{c.icone}</span>
        <h2 className="mt-4 text-[22px] font-semibold tracking-tight" style={TITULO}>{c.titulo}</h2>
        <p className="text-sm text-gray-500">{nome}</p>
      </div>
      <div className="px-6 py-6">
        {c.corpo}
        {tipo === 'pagamento' && aceita && (
          <p className="mt-6 flex items-center gap-2 text-xs text-gray-500"><ShieldCheck className="w-4 h-4" /> Pagamento processado pelo Mercado Pago.</p>
        )}
        {onWhatsapp && (
          <button onClick={onWhatsapp} className="mt-6 w-full h-12 rounded-full border border-black/15 font-semibold inline-flex items-center justify-center gap-2">
            <MessageCircle className="w-4 h-4" /> Ainda com dúvida? Fale com a loja
          </button>
        )}
      </div>
    </Modal>
  )
}

function Item({ icone, titulo, texto }: { icone: ReactNode; titulo: string; texto: string }) {
  return (
    <li className="flex gap-3">
      <span className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center bg-[var(--loja-suave)] text-[#141414]">{icone}</span>
      <div><p className="font-semibold text-[15px]">{titulo}</p><p className="text-sm text-gray-600 leading-relaxed mt-0.5">{texto}</p></div>
    </li>
  )
}

function FolhaProduto({ p, loja, aceita, temWhatsapp, onFechar, onComprar, onPerguntar, onInfo }: {
  p: ProdutoVitrine; loja: LojaPublica | null; aceita: boolean; temWhatsapp: boolean
  onFechar: () => void; onComprar: (e: Escolha) => void; onPerguntar: () => void; onInfo: (t: Info) => void
}) {
  const fotos = fotosDo(p)
  const grupos = gruposDe(p)
  const [foto, setFoto] = useState(0)
  const [escolha, setEscolha] = useState<Escolha>(() =>
    Object.fromEntries(grupos.filter(g => g.valores.length === 1).map(g => [g.nome, g.valores[0]])))
  const falta = grupos.find(g => !escolha[g.nome])
  const trilho = useRef<HTMLDivElement>(null)
  const irPara = (i: number) => { setFoto(i); trilho.current?.scrollTo({ left: i * trilho.current.clientWidth, behavior: 'smooth' }) }
  const q = Number(p.quantity ?? 1)
  const esgotado = q <= 0
  const de = precoAntigo(p)
  const pct = descontoPct(p)
  const linhas: { t: Info; icone: ReactNode; titulo: string; sub: string }[] = [
    ...(aceita ? [{ t: 'pagamento' as const, icone: <ShieldCheck className="w-4 h-4" />, titulo: 'Compra segura', sub: 'Pix ou cartão no Mercado Pago' }] : []),
    ...(loja?.entrega ? [{ t: 'entrega' as const, icone: <Truck className="w-4 h-4" />, titulo: 'Entrega', sub: loja.entrega.split('\n')[0].slice(0, 60) }] : []),
    { t: 'trocas' as const, icone: <RefreshCw className="w-4 h-4" />, titulo: 'Trocas e devoluções', sub: loja?.trocas ? loja.trocas.split('\n')[0].slice(0, 60) : 'Até 7 dias depois de receber' },
  ]
  return (
    <Modal onFechar={onFechar} rotulo={nomeDoProduto(p)} largo>
      <div className="sm:grid sm:grid-cols-2">
        <div className="relative aspect-[4/5] sm:aspect-auto sm:sticky sm:top-0 sm:self-start sm:h-[min(94vh,760px)] bg-[#EFEDE9] sm:rounded-l-[28px] overflow-hidden">
          {fotos.length > 1 ? (
            <div ref={trilho} onScroll={e => setFoto(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
              className="absolute inset-0 flex overflow-x-auto snap-x snap-mandatory no-scrollbar">
              {fotos.map((u, i) => (
                <img key={u} src={u} alt={`${nomeDoProduto(p)}, foto ${i + 1} de ${fotos.length}`} loading={i ? 'lazy' : 'eager'}
                  className="w-full h-full shrink-0 snap-center object-cover" />
              ))}
            </div>
          ) : <div className="absolute inset-0"><Foto p={p} /></div>}
          {fotos.length > 1 && (
            <div className="absolute bottom-3 inset-x-0 flex justify-center gap-1.5">
              {fotos.map((u, i) => (
                <button key={u} onClick={() => irPara(i)} aria-label={`Ver foto ${i + 1}`}
                  className={`h-1.5 rounded-full transition-all ${i === foto ? 'w-6 bg-white' : 'w-1.5 bg-white/60'}`} />
              ))}
            </div>
          )}
          {pct && <span className="absolute top-4 left-4 rounded-full px-3 py-1 text-xs font-semibold bg-[var(--loja)] text-[var(--loja-txt)]">-{pct}%</span>}
          <button onClick={onFechar} aria-label="Fechar" className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/90 shadow flex items-center justify-center sm:hidden"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6 sm:p-8 flex flex-col">
          <div className="hidden sm:flex justify-end -mt-2 -mr-2"><button onClick={onFechar} aria-label="Fechar" className="w-10 h-10 rounded-full hover:bg-black/5 flex items-center justify-center"><X className="w-5 h-5" /></button></div>
          {p.category && <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gray-400">{p.category}</p>}
          <h2 className="mt-1 text-[26px] leading-tight font-semibold tracking-tight" style={TITULO}>{nomeDoProduto(p)}</h2>
          <div className="mt-3 flex items-baseline gap-3">
            <span className="text-[28px] font-semibold">{brl(precoDe(p))}</span>
            {de && <span className="text-base text-gray-400 line-through">{brl(de)}</span>}
          </div>
          {de && <p className="text-sm font-medium text-emerald-700">Você economiza {brl(de - precoDe(p))}</p>}
          {aceita && !esgotado && <p className="mt-1 text-sm text-gray-500">À vista no Pix ou parcelado no cartão</p>}
          <p className={`mt-3 inline-flex items-center gap-1.5 text-sm font-medium ${esgotado ? 'text-red-600' : q <= 3 ? 'text-amber-700' : 'text-emerald-700'}`}>
            <span className={`w-2 h-2 rounded-full ${esgotado ? 'bg-red-500' : q <= 3 ? 'bg-amber-500' : 'bg-emerald-500'}`} />
            {esgotado ? 'Esgotado no momento' : q <= 3 ? `Só ${q} ${q === 1 ? 'disponível' : 'disponíveis'}` : 'Disponível para envio'}
          </p>
          {fotos.length > 1 && (
            <div className="mt-4 hidden sm:flex gap-2">
              {fotos.map((u, i) => (
                <button key={u} onClick={() => irPara(i)} aria-label={`Ver foto ${i + 1}`}
                  className={`w-14 h-16 rounded-lg overflow-hidden ring-2 transition ${i === foto ? 'ring-[#141414]' : 'ring-transparent opacity-70 hover:opacity-100'}`}>
                  <img src={u} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}

          {grupos.map(g => (
            <fieldset key={g.nome} className="mt-5">
              <legend className="text-sm font-semibold">
                {g.nome}{escolha[g.nome] && <span className="font-normal text-gray-500">: {escolha[g.nome]}</span>}
              </legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {g.valores.map(v => {
                  const ativo = escolha[g.nome] === v
                  return (
                    <button key={v} type="button" aria-pressed={ativo} onClick={() => setEscolha(e => ({ ...e, [g.nome]: v }))}
                      className={`min-w-[48px] h-11 px-4 rounded-full text-sm font-medium border transition inline-flex items-center justify-center gap-1.5 ${ativo ? 'bg-[#141414] text-white border-[#141414]' : 'bg-white border-black/15 hover:border-black/40'}`}>
                      {ativo && <Check className="w-3.5 h-3.5" />}{v}
                    </button>
                  )
                })}
              </div>
            </fieldset>
          ))}

          {p.site_description && <p className="mt-5 text-[15px] text-gray-700 leading-relaxed whitespace-pre-line">{p.site_description}</p>}

          {fichaDe(p).length > 0 && (
            <div className="mt-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gray-400">Ficha técnica</p>
              <dl className="mt-2 rounded-2xl bg-[#FAF9F7] divide-y divide-black/[0.06] text-sm">
                {fichaDe(p).map(l => (
                  <div key={l.nome} className="flex justify-between gap-4 px-4 py-2.5">
                    <dt className="text-gray-500">{l.nome}</dt>
                    <dd className="font-medium text-right">{l.valor}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          <div className="mt-6 grid gap-2">
            {aceita && (
              <button onClick={() => onComprar(escolha)} disabled={esgotado || !!falta}
                className="h-14 rounded-full font-semibold text-[15px] inline-flex items-center justify-center gap-2 bg-[#141414] text-white disabled:bg-gray-200 disabled:text-gray-500 active:scale-[.99] transition">
                <ShoppingBag className="w-5 h-5" strokeWidth={1.8} /> {esgotado ? 'Esgotado' : falta ? `Escolha ${falta.nome.toLowerCase()}` : 'Adicionar à sacola'}
              </button>
            )}
            <button onClick={onPerguntar}
              className={`h-12 rounded-full font-semibold inline-flex items-center justify-center gap-2 ${aceita ? 'border border-black/15' : 'bg-[#141414] text-white h-14'}`}>
              <MessageCircle className="w-4 h-4" /> {temWhatsapp ? (aceita ? 'Tirar dúvida no WhatsApp' : 'Pedir pelo WhatsApp') : 'Enviar uma pergunta'}
            </button>
          </div>

          <ul className="mt-6 divide-y divide-black/[0.07] border-y border-black/[0.07]">
            {linhas.map(l => (
              <li key={l.t}>
                <button onClick={() => onInfo(l.t)} className="w-full py-3.5 flex items-center gap-3 text-left">
                  <span className="w-9 h-9 rounded-full flex items-center justify-center bg-[var(--loja-fundo)] text-[#141414]">{l.icone}</span>
                  <span className="flex-1 min-w-0"><span className="block text-sm font-semibold">{l.titulo}</span><span className="block text-xs text-gray-500 truncate">{l.sub}</span></span>
                  <ChevronRight className="w-4 h-4 text-gray-400" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Modal>
  )
}

// Pergunta por e-mail (quando a loja não tem WhatsApp): vai para Contatos do lojista
function ContactModal({ product, onClose }: { product: ProdutoVitrine; onClose: () => void }) {
  const [form, setForm] = useState({
    name: '', email: '', phone: '',
    message: `Olá, tenho interesse em ${nomeDoProduto(product)}. Gostaria de mais informações.`,
  })
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    setEnviando(true)
    // Sem user_id: o gatilho fn_set_contact_owner põe o dono do produto (o lojista).
    const { error } = await supabase.from('contacts').insert([{
      name: form.name, email: form.email, phone: form.phone,
      subject: `Interesse: ${nomeDoProduto(product)}`, message: form.message, product_id: product.id,
    }])
    setEnviando(false)
    if (error) { toast.error('Não deu para enviar. Tente de novo.'); return }
    toast.success('Pergunta enviada! A loja responde no seu e-mail.')
    onClose()
  }

  const campo = 'w-full h-12 rounded-2xl border border-black/15 px-4 bg-white text-[#141414] placeholder:text-gray-400 focus:outline-none focus:border-black/40'
  return (
    <Modal onFechar={onClose} rotulo="Enviar uma pergunta">
      <form onSubmit={enviar} className="p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold" style={TITULO}>Enviar uma pergunta</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="w-10 h-10 -mr-2 flex items-center justify-center"><X className="w-5 h-5" /></button>
        </div>
        <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Seu nome" autoComplete="name" className={campo} />
        <input required type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="Seu e-mail" autoComplete="email" inputMode="email" className={campo} />
        <input type="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="Telefone (opcional)" autoComplete="tel" inputMode="tel" className={campo} />
        <textarea required rows={4} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} className={`${campo} h-auto py-3`} />
        <button type="submit" disabled={enviando} className="w-full h-12 rounded-full font-semibold bg-[#141414] text-white disabled:opacity-60">
          {enviando ? 'Enviando…' : 'Enviar pergunta'}
        </button>
      </form>
    </Modal>
  )
}

// Sacola: nome e e-mail do comprador e pagamento no Mercado Pago do lojista
function Carrinho({ seller, itens, total, onQtd, onClose }: {
  seller: string
  itens: { chave: string; p: ProdutoVitrine; qtd: number; escolha: Escolha }[]
  total: number
  onQtd: (chave: string, qtd: number) => void
  onClose: () => void
}) {
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [ent, setEnt] = useState<{ escolha: EscolhaEntrega | null; frete: number; exige: boolean }>({ escolha: null, frete: 0, exige: false })
  const itensEntrega = useMemo(() => itens.map(i => ({ id: i.p.id, qtd: i.qtd })), [itens])
  const totalComFrete = total + (ent.escolha ? ent.frete : 0)
  const faltaEntrega = ent.exige && !ent.escolha

  async function pagar(e: React.FormEvent) {
    e.preventDefault()
    if (!itens.length) return
    if (faltaEntrega) { toast.error('Escolha como você quer receber e complete os dados.'); return }
    setEnviando(true)
    const r = await finalizarCompra(seller, itens.map(i => ({ id: i.p.id, qtd: i.qtd, opcoes: i.escolha })), nome.trim(), email.trim(), ent.escolha)
    if (r.url) { window.location.href = r.url; return }
    setEnviando(false)
    if (r.erro === 'estoque') toast.error(`${r.produto}: só ${r.disponivel} em estoque.`)
    else if (r.erro === 'comprador') toast.error('Confira o seu nome e e-mail.')
    else if (r.erro === 'indisponivel') toast.error('Um produto saiu da loja. Atualize a página.')
    else if (r.erro === 'opcoes') toast.error(`${r.produto}: as opções mudaram. Remova e escolha de novo.`)
    else if (r.erro === 'frete') toast.error('O valor do frete mudou. Toque em Calcular de novo.')
    else if (r.erro === 'endereco') toast.error('Confira o endereço de entrega.')
    else if (r.erro === 'telefone') toast.error('Informe o seu WhatsApp com DDD.')
    else if (r.erro === 'entrega') toast.error('Escolha como você quer receber.')
    else if (r.erro === 'sem_pagamento') toast.error('Esta loja não está recebendo pagamentos agora. Fale com ela pelo WhatsApp.')
    else toast.error('Não deu para abrir o pagamento. Tente de novo.')
  }

  const campo = 'w-full h-12 rounded-2xl border border-black/15 px-4 bg-white text-[#141414] placeholder:text-gray-400 focus:outline-none focus:border-black/40'
  return (
    <Modal onFechar={onClose} rotulo="Sacola">
      <form onSubmit={pagar} className="p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold" style={TITULO}>Sua sacola</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="w-10 h-10 -mr-2 flex items-center justify-center"><X className="w-5 h-5" /></button>
        </div>
        {itens.length === 0 ? (
          <div className="py-10 text-center">
            <ShoppingBag className="w-8 h-8 mx-auto text-gray-300" strokeWidth={1.5} />
            <p className="mt-3 text-sm text-gray-500">Sua sacola está vazia.</p>
          </div>
        ) : (
          <ul className="mt-2 divide-y divide-black/[0.07]">
            {itens.map(({ chave, p, qtd, escolha }) => (
              <li key={chave} className="py-4 flex items-center gap-3">
                <div className="w-16 h-20 rounded-xl overflow-hidden bg-[#EFEDE9] shrink-0"><Foto p={p} /></div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm line-clamp-2">{nomeDoProduto(p)}</p>
                  {rotuloEscolha(p, escolha) && <p className="text-xs text-gray-500">{rotuloEscolha(p, escolha)}</p>}
                  <p className="text-sm font-semibold mt-1">{brl(precoDe(p) * qtd)}</p>
                </div>
                <div className="flex items-center rounded-full border border-black/15">
                  <button type="button" aria-label="Menos um" onClick={() => onQtd(chave, qtd - 1)} className="w-10 h-10 flex items-center justify-center"><Minus className="w-4 h-4" /></button>
                  <span className="w-6 text-center text-sm font-semibold">{qtd}</span>
                  <button type="button" aria-label="Mais um" onClick={() => onQtd(chave, Math.min(qtd + 1, Number(p.quantity ?? 99)))} className="w-10 h-10 flex items-center justify-center"><Plus className="w-4 h-4" /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {itens.length > 0 && <div className="pt-4 border-t border-black/[0.07]"><EntregaSacola seller={seller} itens={itensEntrega} onMudar={setEnt} /></div>}
        <div className="py-4 border-t border-black/[0.07] space-y-1">
          {ent.escolha && ent.frete > 0 && (
            <>
              <div className="flex items-center justify-between text-sm text-gray-600"><span>Produtos</span><span>{brl(total)}</span></div>
              <div className="flex items-center justify-between text-sm text-gray-600"><span>Frete</span><span>{brl(ent.frete)}</span></div>
            </>
          )}
          <div className="flex items-center justify-between"><span className="text-gray-600">Total</span><span className="text-xl font-semibold">{brl(totalComFrete)}</span></div>
        </div>
        <div className="space-y-3">
          <input required value={nome} onChange={e => setNome(e.target.value)} placeholder="Seu nome" autoComplete="name" maxLength={120} className={campo} />
          <input required type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Seu e-mail (para o recibo)" autoComplete="email" inputMode="email" className={campo} />
        </div>
        <button type="submit" disabled={enviando || !itens.length || faltaEntrega}
          className="w-full mt-4 h-14 rounded-full font-semibold text-[15px] inline-flex items-center justify-center gap-2 bg-[#141414] text-white disabled:opacity-60">
          {enviando ? <><Loader2 className="w-4 h-4 animate-spin" /> Abrindo o pagamento…</> : <><Lock className="w-4 h-4" /> Pagar {brl(totalComFrete)}</>}
        </button>
        <p className="text-xs text-gray-500 text-center mt-3">Pix ou cartão, na tela segura do Mercado Pago.</p>
      </form>
    </Modal>
  )
}

