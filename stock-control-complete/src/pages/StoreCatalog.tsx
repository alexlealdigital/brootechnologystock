import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useParams } from 'wouter'
import { toast } from 'sonner'
import {
  Search, Store, ShoppingBag, Minus, Plus, X, Loader2, MessageCircle, Instagram, MapPin, Clock,
  FileText, ShieldCheck, QrCode, Package, ChevronRight,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { finalizarCompra, lojaAceitaPagamento } from '@/lib/conecta'
import {
  COLUNAS_VITRINE, abasDaLoja, brl, carregarCategoriasDaLoja, carregarLojaPublica, corValida, descontoPct, escolherDestaques, linkWhatsapp,
  nomeDoProduto, precoAntigo, precoDe, rotuloDocumento, seloDe, supabasePublico, textoSobre, type LojaPublica, type ProdutoVitrine,
} from '@/lib/vitrine'

/**
 * Vitrine pública da loja virtual: /loja/:sellerId.
 * Cada lojista tem a própria vitrine (nome, logo, cor, dados da empresa e destaques do SQL 009).
 * A query SEMPRE filtra por sellerId: sem isso, apareceriam produtos de outros lojistas.
 */

const RETORNO: Record<string, [string, string]> = {
  ok: ['Pagamento aprovado!', 'Obrigado pela compra. A loja já recebeu o seu pedido.'],
  pendente: ['Pagamento em análise', 'Assim que o Mercado Pago confirmar, a loja recebe o seu pedido.'],
  falhou: ['O pagamento não foi concluído', 'Nada foi cobrado. Você pode tentar de novo.'],
}

type Tema = CSSProperties & { '--loja': string; '--loja-txt': string }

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
  const [aceitaPagamento, setAceitaPagamento] = useState(false)
  const [carrinho, setCarrinho] = useState<Record<string, number>>({})
  const [carrinhoAberto, setCarrinhoAberto] = useState(false)
  const [retorno, setRetorno] = useState(() => new URLSearchParams(window.location.search).get('status'))
  const listaRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!sellerId) { setCarregando(false); return }
    let vivo = true
    ;(async () => {
      const [cfg, aceita, cats] = await Promise.all([carregarLojaPublica(sellerId), lojaAceitaPagamento(sellerId), carregarCategoriasDaLoja(sellerId)])
      const consulta = (colunas: string) => supabasePublico().from('products').select(colunas)
        .eq('user_id', sellerId).eq('is_published', true).eq('is_visible_on_site', true)
        .order('site_order', { ascending: true })
      let { data, error } = await consulta(COLUNAS_VITRINE)
      // Antes do SQL 009 a coluna "destaque" não existe: a loja continua abrindo sem destaques.
      if (error) ({ data, error } = await consulta(COLUNAS_VITRINE.replace(', destaque', '')))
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
  const tema: Tema = { '--loja': cor, '--loja-txt': textoSobre(cor) }
  const nomeLoja = loja?.nome?.trim() || 'Loja virtual'

  useEffect(() => {
    document.title = loja?.nome ? `${loja.nome} · Loja virtual` : 'Loja virtual'
  }, [loja?.nome])

  const categorias = useMemo(() => abasDaLoja(ordemCategorias, produtos), [ordemCategorias, produtos])
  const destaques = useMemo(() => escolherDestaques(produtos), [produtos])
  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    return produtos.filter(p =>
      (categoria === 'todas' || p.category?.trim().toLocaleLowerCase('pt-BR') === categoria.toLocaleLowerCase('pt-BR')) &&
      (!termo || nomeDoProduto(p).toLowerCase().includes(termo) || (p.site_description ?? '').toLowerCase().includes(termo)))
  }, [produtos, busca, categoria])

  const adicionar = (p: ProdutoVitrine) => {
    const max = Math.max(0, Number(p.quantity ?? 99))
    const atual = carrinho[p.id] || 0
    if (atual >= max) { toast.error('Não há mais unidades em estoque.'); return }
    setCarrinho(c => ({ ...c, [p.id]: atual + 1 }))
    toast.success(`${nomeDoProduto(p)} no carrinho.`)
  }
  const itensCarrinho = produtos.filter(p => carrinho[p.id]).map(p => ({ p, qtd: carrinho[p.id] }))
  const totalCarrinho = itensCarrinho.reduce((s, i) => s + precoDe(i.p) * i.qtd, 0)
  const qtdCarrinho = itensCarrinho.reduce((s, i) => s + i.qtd, 0)

  const perguntar = (p: ProdutoVitrine) => {
    if (loja?.whatsapp) {
      window.open(linkWhatsapp(loja.whatsapp, `Olá! Vi na sua loja virtual e tenho interesse em: ${nomeDoProduto(p)} (${brl(precoDe(p))}).`), '_blank', 'noopener,noreferrer')
    } else {
      setContato(p)
    }
  }

  if (!sellerId) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4 text-gray-900">
        <div className="text-center max-w-sm">
          <Store className="w-10 h-10 mx-auto text-gray-400 mb-3" />
          <p className="font-medium">Link de loja incompleto</p>
          <p className="text-sm text-gray-500 mt-1">Peça à loja o link completo (algo como /loja/xxxxxxxx).</p>
        </div>
      </div>
    )
  }

  return (
    <div style={tema} className="min-h-screen bg-[#F5F6F8] text-gray-900 antialiased" lang="pt-BR">
      {/* Topo */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-gray-200/80">
        <div className="max-w-6xl mx-auto px-4 pt-3 pb-3">
          <div className="flex items-center gap-3">
            <Marca loja={loja} nome={nomeLoja} tamanho={44} />
            <div className="min-w-0 flex-1">
              <h1 className="font-bold text-[17px] leading-tight truncate" style={{ fontFamily: 'Poppins, Inter, sans-serif' }}>{nomeLoja}</h1>
              {loja?.slogan && <p className="text-xs text-gray-500 truncate">{loja.slogan}</p>}
            </div>
            {aceitaPagamento && (
              <button
                onClick={() => qtdCarrinho && setCarrinhoAberto(true)}
                aria-label={`Carrinho, ${qtdCarrinho} ${qtdCarrinho === 1 ? 'item' : 'itens'}`}
                className="relative w-11 h-11 rounded-full bg-gray-100 flex items-center justify-center"
              >
                <ShoppingBag className="w-5 h-5" />
                {qtdCarrinho > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[20px] h-5 px-1 rounded-full text-[11px] font-bold flex items-center justify-center bg-[var(--loja)] text-[var(--loja-txt)]">{qtdCarrinho}</span>
                )}
              </button>
            )}
          </div>
          <label className="mt-3 flex items-center gap-2 h-11 rounded-full bg-gray-100 px-4 focus-within:ring-2 focus-within:ring-[var(--loja)]">
            <Search className="w-4 h-4 text-gray-500 shrink-0" />
            <span className="sr-only">Buscar produtos</span>
            <input
              value={busca}
              onChange={e => setBusca(e.target.value)}
              placeholder={`Buscar em ${nomeLoja}`}
              className="flex-1 min-w-0 bg-transparent outline-none text-[15px] placeholder:text-gray-500"
              type="search"
              enterKeyHint="search"
            />
          </label>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 pb-32">
        {carregando ? (
          <Esqueleto />
        ) : (
          <>
            {/* Destaques ou faixa da marca */}
            {!busca && (destaques.length > 0
              ? <Destaques itens={destaques} aceita={aceitaPagamento} onAbrir={setAberto} onComprar={adicionar} onPerguntar={perguntar} />
              : <FaixaMarca loja={loja} nome={nomeLoja} onVer={() => listaRef.current?.scrollIntoView({ behavior: 'smooth' })} vazio={!produtos.length} />)}

            {/* Confiança */}
            {!busca && produtos.length > 0 && (
              <ul className="mt-4 -mx-4 px-4 flex gap-2 overflow-x-auto no-scrollbar text-xs text-gray-700">
                {aceitaPagamento && <Selo icone={<QrCode className="w-4 h-4" />} texto="Pix e cartão" />}
                {aceitaPagamento && <Selo icone={<ShieldCheck className="w-4 h-4" />} texto="Pagamento seguro" />}
                {loja?.whatsapp && <Selo icone={<MessageCircle className="w-4 h-4" />} texto="Atendimento no WhatsApp" />}
                {!aceitaPagamento && <Selo icone={<Package className="w-4 h-4" />} texto="Estoque sempre atualizado" />}
              </ul>
            )}

            {/* Categorias */}
            {categorias.length > 0 && (
              <nav aria-label="Categorias" className="mt-5 -mx-4 px-4 flex gap-2 overflow-x-auto no-scrollbar">
                {['todas', ...categorias].map(c => {
                  const ativo = categoria === c
                  return (
                    <button
                      key={c}
                      onClick={() => setCategoria(c)}
                      aria-pressed={ativo}
                      className={`shrink-0 h-10 px-4 rounded-full text-sm font-medium border transition ${ativo ? 'bg-[var(--loja)] text-[var(--loja-txt)] border-transparent' : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'}`}
                    >
                      {c === 'todas' ? 'Tudo' : c}
                    </button>
                  )
                })}
              </nav>
            )}

            {/* Produtos */}
            <section ref={listaRef} aria-labelledby="titulo-produtos" className="mt-5 scroll-mt-32">
              <div className="flex items-baseline justify-between mb-3">
                <h2 id="titulo-produtos" className="font-bold text-lg" style={{ fontFamily: 'Poppins, Inter, sans-serif' }}>
                  {busca ? 'Resultado da busca' : categoria === 'todas' ? 'Produtos' : categoria}
                </h2>
                <span className="text-xs text-gray-500">{filtrados.length} {filtrados.length === 1 ? 'item' : 'itens'}</span>
              </div>
              {filtrados.length === 0 ? (
                <div className="rounded-2xl bg-white border border-gray-200 p-8 text-center">
                  <Package className="w-8 h-8 mx-auto text-gray-300" />
                  <p className="mt-2 font-medium">{produtos.length ? 'Nada encontrado' : 'Esta loja ainda não tem produtos à venda'}</p>
                  <p className="text-sm text-gray-500 mt-1">{produtos.length ? 'Tente outra palavra ou veja todas as categorias.' : 'Volte em breve.'}</p>
                </div>
              ) : (
                <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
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

      <footer className="border-t border-gray-200 bg-white">
        <div className="max-w-6xl mx-auto px-4 py-6 text-xs text-gray-500 flex flex-wrap items-center justify-between gap-2">
          <span>© {new Date().getFullYear()} {nomeLoja}{aceitaPagamento ? ' · Pagamentos pelo Mercado Pago' : ''}</span>
          <a href="/" className="hover:text-gray-700">Loja criada com <strong className="font-semibold">BrooStock</strong></a>
        </div>
      </footer>

      {/* Barra do carrinho */}
      {aceitaPagamento && qtdCarrinho > 0 && !carrinhoAberto && !aberto && (
        <button
          onClick={() => setCarrinhoAberto(true)}
          className="fixed bottom-4 inset-x-4 z-40 mx-auto max-w-md flex items-center justify-between gap-3 rounded-2xl px-5 h-14 shadow-2xl bg-[var(--loja)] text-[var(--loja-txt)]"
        >
          <span className="flex items-center gap-2 font-semibold"><ShoppingBag className="w-5 h-5" /> Ver carrinho · {qtdCarrinho}</span>
          <span className="font-bold">{brl(totalCarrinho)}</span>
        </button>
      )}

      {retorno && RETORNO[retorno] && (
        <div role="status" className="fixed top-4 inset-x-4 z-50 mx-auto max-w-md rounded-2xl bg-white shadow-2xl border p-4">
          <p className="font-semibold">{RETORNO[retorno][0]}</p>
          <p className="text-sm text-gray-600 mt-1">{RETORNO[retorno][1]}</p>
          <button
            onClick={() => { history.replaceState(null, '', window.location.pathname); setRetorno(null) }}
            className="mt-3 h-10 px-4 rounded-full text-sm font-semibold bg-[var(--loja)] text-[var(--loja-txt)]"
          >
            Continuar comprando
          </button>
        </div>
      )}

      {aberto && (
        <FolhaProduto
          p={aberto}
          aceita={aceitaPagamento}
          temWhatsapp={!!loja?.whatsapp}
          onFechar={() => setAberto(null)}
          onComprar={() => { adicionar(aberto); setAberto(null) }}
          onPerguntar={() => perguntar(aberto)}
        />
      )}

      {carrinhoAberto && (
        <Carrinho
          seller={sellerId}
          itens={itensCarrinho}
          total={totalCarrinho}
          onQtd={(id, qtd) => setCarrinho(c => { const n = { ...c }; if (qtd <= 0) delete n[id]; else n[id] = qtd; return n })}
          onClose={() => setCarrinhoAberto(false)}
        />
      )}

      {contato && <ContactModal product={contato} onClose={() => setContato(null)} />}
    </div>
  )
}

// ---------- peças ----------

function Marca({ loja, nome, tamanho, invertida = false }: { loja: LojaPublica | null; nome: string; tamanho: number; invertida?: boolean }) {
  const iniciais = nome.split(/\s+/).filter(Boolean).slice(0, 2).map(s => s[0]?.toUpperCase()).join('') || 'L'
  return loja?.logo_url ? (
    <img src={loja.logo_url} alt={`Logo de ${nome}`} width={tamanho} height={tamanho}
      className="rounded-xl object-contain bg-white border border-gray-200 shrink-0" style={{ width: tamanho, height: tamanho }} />
  ) : (
    <span aria-hidden="true" className={`rounded-xl flex items-center justify-center font-bold shrink-0 ${invertida ? 'bg-white text-[var(--loja)]' : 'bg-[var(--loja)] text-[var(--loja-txt)]'}`}
      style={{ width: tamanho, height: tamanho, fontSize: tamanho * 0.38, fontFamily: 'Poppins, Inter, sans-serif' }}>
      {iniciais}
    </span>
  )
}

function Selo({ icone, texto }: { icone: React.ReactNode; texto: string }) {
  return (
    <li className="shrink-0 flex items-center gap-1.5 rounded-full bg-white border border-gray-200 px-3 h-9 whitespace-nowrap">
      <span className="text-[var(--loja)] shrink-0" style={{ filter: 'saturate(1.1)' }}>{icone}</span>
      <span>{texto}</span>
    </li>
  )
}

function Foto({ p, className = '' }: { p: ProdutoVitrine; className?: string }) {
  return p.image_url ? (
    <img src={p.image_url} alt={nomeDoProduto(p)} loading="lazy" className={`w-full h-full object-cover ${className}`} />
  ) : (
    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-gray-100 to-gray-200">
      <Package className="w-10 h-10 text-gray-300" aria-hidden="true" />
    </div>
  )
}

function Preco({ p, grande = false }: { p: ProdutoVitrine; grande?: boolean }) {
  const de = precoAntigo(p)
  return (
    <div className="leading-tight">
      {de && <p className={`text-gray-400 line-through ${grande ? 'text-sm' : 'text-xs'}`}>{brl(de)}</p>}
      <p className={`font-bold ${grande ? 'text-2xl' : 'text-base'}`}>{brl(precoDe(p))}</p>
      {grande && descontoPct(p) && <p className="text-xs font-semibold text-emerald-600 mt-0.5">Economize {brl((de ?? 0) - precoDe(p))}</p>}
    </div>
  )
}

const TOM_SELO = {
  oferta: 'bg-[var(--loja)] text-[var(--loja-txt)]',
  acabando: 'bg-amber-400 text-gray-900',
  esgotado: 'bg-gray-900/80 text-white',
}

function Cartao({ p, aceita, onAbrir, onComprar, onPerguntar }: {
  p: ProdutoVitrine; aceita: boolean; onAbrir: () => void; onComprar: () => void; onPerguntar: () => void
}) {
  const selo = seloDe(p)
  const esgotado = Number(p.quantity ?? 1) <= 0
  return (
    <article className="group h-full flex flex-col rounded-2xl bg-white border border-gray-200/80 overflow-hidden shadow-[0_1px_2px_rgba(16,24,40,.04)] hover:shadow-md transition">
      <button onClick={onAbrir} className="relative aspect-square bg-gray-100 overflow-hidden text-left" aria-label={`Ver ${nomeDoProduto(p)}`}>
        <Foto p={p} className={`group-hover:scale-[1.03] transition duration-300 ${esgotado ? 'opacity-50 grayscale' : ''}`} />
        {selo && <span className={`absolute top-2 left-2 rounded-full px-2 py-0.5 text-[11px] font-bold ${TOM_SELO[selo.tom]}`}>{selo.texto}</span>}
      </button>
      <div className="p-3 flex flex-col flex-1">
        <button onClick={onAbrir} className="text-left">
          <h3 className="text-sm font-medium leading-snug line-clamp-2 min-h-[2.5em]">{nomeDoProduto(p)}</h3>
        </button>
        <div className="flex items-end justify-between gap-2 mt-auto pt-2">
          <Preco p={p} />
          {aceita ? (
            <button
              onClick={onComprar}
              disabled={esgotado}
              aria-label={`Adicionar ${nomeDoProduto(p)} ao carrinho`}
              className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center bg-[var(--loja)] text-[var(--loja-txt)] disabled:bg-gray-200 disabled:text-gray-400 active:scale-95 transition"
            >
              <Plus className="w-5 h-5" />
            </button>
          ) : (
            <button
              onClick={onPerguntar}
              aria-label={`Pedir ${nomeDoProduto(p)}`}
              className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center bg-emerald-500 text-white active:scale-95 transition"
            >
              <MessageCircle className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

function Destaques({ itens, aceita, onAbrir, onComprar, onPerguntar }: {
  itens: ProdutoVitrine[]; aceita: boolean; onAbrir: (p: ProdutoVitrine) => void; onComprar: (p: ProdutoVitrine) => void; onPerguntar: (p: ProdutoVitrine) => void
}) {
  const trilho = useRef<HTMLDivElement>(null)
  const [atual, setAtual] = useState(0)
  const aoRolar = () => {
    const el = trilho.current
    if (!el) return
    setAtual(Math.round(el.scrollLeft / Math.max(1, el.clientWidth * 0.9)))
  }
  return (
    <section aria-label="Produtos em destaque" className="mt-4">
      <div ref={trilho} onScroll={aoRolar} className="-mx-4 px-4 flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar">
        {itens.map(p => {
          const pct = descontoPct(p)
          const esgotado = Number(p.quantity ?? 1) <= 0
          return (
            <article key={p.id} className="snap-center shrink-0 w-[88%] sm:w-[60%] lg:w-[44%] rounded-3xl overflow-hidden text-[var(--loja-txt)] bg-[var(--loja)] relative">
              <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_100%_0%,rgba(255,255,255,.28),transparent_55%)] pointer-events-none" />
              <div className="relative grid grid-cols-[1fr_44%] min-h-[200px]">
                <div className="p-5 flex flex-col">
                  <span className="text-[11px] font-bold uppercase tracking-wider opacity-80">{pct ? `${pct}% off` : 'Destaque'}</span>
                  <h3 className="mt-1 font-bold text-xl leading-tight line-clamp-3" style={{ fontFamily: 'Poppins, Inter, sans-serif' }}>{nomeDoProduto(p)}</h3>
                  <div className="mt-2">
                    {precoAntigo(p) && <p className="text-sm line-through opacity-70">{brl(precoAntigo(p) ?? 0)}</p>}
                    <p className="text-2xl font-extrabold">{brl(precoDe(p))}</p>
                  </div>
                  <div className="mt-auto pt-3 flex gap-2">
                    {aceita ? (
                      <button onClick={() => onComprar(p)} disabled={esgotado}
                        className="h-10 px-4 rounded-full bg-white text-gray-900 text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-60">
                        <ShoppingBag className="w-4 h-4" /> {esgotado ? 'Esgotado' : 'Comprar'}
                      </button>
                    ) : (
                      <button onClick={() => onPerguntar(p)} className="h-10 px-4 rounded-full bg-white text-gray-900 text-sm font-bold inline-flex items-center gap-1.5">
                        <MessageCircle className="w-4 h-4" /> Pedir
                      </button>
                    )}
                    <button onClick={() => onAbrir(p)} className="h-10 px-3 rounded-full text-sm font-semibold inline-flex items-center opacity-90" style={{ border: '1.5px solid currentColor' }} aria-label={`Detalhes de ${nomeDoProduto(p)}`}>
                      Ver <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <button onClick={() => onAbrir(p)} className="relative m-3 ml-0 rounded-2xl overflow-hidden bg-white/15" aria-label={`Ver ${nomeDoProduto(p)}`}>
                  <Foto p={p} />
                </button>
              </div>
            </article>
          )
        })}
      </div>
      {itens.length > 1 && (
        <div className="mt-2 flex justify-center gap-1.5" aria-hidden="true">
          {itens.map((p, i) => <span key={p.id} className={`h-1.5 rounded-full transition-all ${i === atual ? 'w-5 bg-[var(--loja)]' : 'w-1.5 bg-gray-300'}`} />)}
        </div>
      )}
    </section>
  )
}

function FaixaMarca({ loja, nome, onVer, vazio }: { loja: LojaPublica | null; nome: string; onVer: () => void; vazio: boolean }) {
  return (
    <section className="mt-4 rounded-3xl overflow-hidden relative bg-[var(--loja)] text-[var(--loja-txt)] p-6 sm:p-8">
      <div className="absolute inset-0 bg-[radial-gradient(90%_120%_at_100%_0%,rgba(255,255,255,.3),transparent_60%)] pointer-events-none" />
      <div className="relative flex items-center gap-4">
        <Marca loja={loja} nome={nome} tamanho={64} invertida />
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider opacity-80">Boas-vindas</p>
          <h2 className="font-bold text-2xl leading-tight" style={{ fontFamily: 'Poppins, Inter, sans-serif' }}>{nome}</h2>
          {loja?.slogan && <p className="text-sm opacity-90 mt-0.5">{loja.slogan}</p>}
        </div>
      </div>
      {!vazio && (
        <button onClick={onVer} className="relative mt-5 h-11 px-5 rounded-full bg-white text-gray-900 text-sm font-bold inline-flex items-center gap-1.5">
          Ver produtos <ChevronRight className="w-4 h-4" />
        </button>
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
  ].filter(Boolean) as { icone: React.ReactNode; texto: string }[]
  if (!loja.sobre && !linhas.length && !loja.whatsapp && !loja.instagram) return null
  return (
    <section aria-labelledby="titulo-sobre" className="mt-8 rounded-3xl bg-white border border-gray-200 p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <Marca loja={loja} nome={nome} tamanho={48} />
        <h2 id="titulo-sobre" className="font-bold text-lg" style={{ fontFamily: 'Poppins, Inter, sans-serif' }}>Sobre {nome}</h2>
      </div>
      {loja.sobre && <p className="mt-3 text-sm text-gray-700 leading-relaxed whitespace-pre-line">{loja.sobre}</p>}
      {linhas.length > 0 && (
        <ul className="mt-4 space-y-2 text-sm text-gray-700">
          {linhas.map((l, i) => <li key={i} className="flex items-start gap-2"><span className="text-gray-400 mt-0.5">{l.icone}</span><span>{l.texto}</span></li>)}
        </ul>
      )}
      {(loja.whatsapp || loja.instagram) && (
        <div className="mt-5 flex flex-wrap gap-2">
          {loja.whatsapp && (
            <a href={linkWhatsapp(loja.whatsapp, `Olá, ${nome}! Vim pela loja virtual.`)} target="_blank" rel="noopener noreferrer"
              className="h-11 px-5 rounded-full bg-emerald-500 text-white text-sm font-semibold inline-flex items-center gap-2">
              <MessageCircle className="w-4 h-4" /> Chamar no WhatsApp
            </a>
          )}
          {loja.instagram && (
            <a href={`https://instagram.com/${loja.instagram}`} target="_blank" rel="noopener noreferrer"
              className="h-11 px-5 rounded-full border border-gray-300 text-sm font-semibold inline-flex items-center gap-2">
              <Instagram className="w-4 h-4" /> @{loja.instagram}
            </a>
          )}
        </div>
      )}
    </section>
  )
}

function Esqueleto() {
  return (
    <div className="animate-pulse" aria-label="Carregando a loja">
      <div className="mt-4 h-48 rounded-3xl bg-gray-200" />
      <div className="mt-5 flex gap-2">{[0, 1, 2].map(i => <div key={i} className="h-10 w-24 rounded-full bg-gray-200" />)}</div>
      <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map(i => <div key={i} className="aspect-[3/4] rounded-2xl bg-gray-200" />)}
      </div>
    </div>
  )
}

function useFecharComEsc(onFechar: () => void) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }
    window.addEventListener('keydown', f)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', f); document.body.style.overflow = antes }
  }, [onFechar])
}

function FolhaProduto({ p, aceita, temWhatsapp, onFechar, onComprar, onPerguntar }: {
  p: ProdutoVitrine; aceita: boolean; temWhatsapp: boolean; onFechar: () => void; onComprar: () => void; onPerguntar: () => void
}) {
  useFecharComEsc(onFechar)
  const q = Number(p.quantity ?? 1)
  const esgotado = q <= 0
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center sm:p-4" onClick={onFechar}>
      <div role="dialog" aria-modal="true" aria-label={nomeDoProduto(p)} onClick={e => e.stopPropagation()}
        className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[92vh] overflow-y-auto">
        <div className="relative aspect-square sm:aspect-[4/3] bg-gray-100">
          <Foto p={p} />
          <button onClick={onFechar} aria-label="Fechar" className="absolute top-3 right-3 w-10 h-10 rounded-full bg-white/90 shadow flex items-center justify-center"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5">
          {p.category && <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">{p.category}</p>}
          <h2 className="mt-1 text-xl font-bold leading-tight" style={{ fontFamily: 'Poppins, Inter, sans-serif' }}>{nomeDoProduto(p)}</h2>
          <div className="mt-3"><Preco p={p} grande /></div>
          <p className={`mt-2 text-sm ${esgotado ? 'text-red-600' : q <= 3 ? 'text-amber-600' : 'text-emerald-600'}`}>
            {esgotado ? 'Esgotado no momento' : q <= 3 ? `Só ${q} em estoque` : 'Em estoque'}
          </p>
          {p.site_description && <p className="mt-4 text-sm text-gray-700 leading-relaxed whitespace-pre-line">{p.site_description}</p>}
          <div className="mt-6 grid gap-2">
            {aceita && (
              <button onClick={onComprar} disabled={esgotado}
                className="h-12 rounded-full font-bold inline-flex items-center justify-center gap-2 bg-[var(--loja)] text-[var(--loja-txt)] disabled:bg-gray-200 disabled:text-gray-500">
                <ShoppingBag className="w-5 h-5" /> {esgotado ? 'Esgotado' : 'Adicionar ao carrinho'}
              </button>
            )}
            <button onClick={onPerguntar}
              className={`h-12 rounded-full font-semibold inline-flex items-center justify-center gap-2 ${aceita ? 'border border-gray-300' : 'bg-emerald-500 text-white'}`}>
              <MessageCircle className="w-5 h-5" /> {temWhatsapp ? (aceita ? 'Tirar dúvida no WhatsApp' : 'Pedir pelo WhatsApp') : 'Enviar uma pergunta'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// Pergunta por e-mail (quando a loja não tem WhatsApp): vai para Contatos do lojista
function ContactModal({ product, onClose }: { product: ProdutoVitrine; onClose: () => void }) {
  useFecharComEsc(onClose)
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

  const campo = 'w-full h-12 rounded-xl border border-gray-300 px-3 bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[var(--loja)]'
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <form role="dialog" aria-modal="true" aria-label="Enviar uma pergunta" onSubmit={enviar} onClick={e => e.stopPropagation()}
        className="bg-white text-gray-900 w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 max-h-[92vh] overflow-y-auto space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Enviar uma pergunta</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="w-10 h-10 -mr-2 flex items-center justify-center"><X className="w-5 h-5" /></button>
        </div>
        <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Seu nome" autoComplete="name" className={campo} />
        <input required type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="Seu e-mail" autoComplete="email" inputMode="email" className={campo} />
        <input type="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="Telefone (opcional)" autoComplete="tel" inputMode="tel" className={campo} />
        <textarea required rows={4} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} className={`${campo} h-auto py-2`} />
        <button type="submit" disabled={enviando} className="w-full h-12 rounded-full font-bold bg-[var(--loja)] text-[var(--loja-txt)] disabled:opacity-60">
          {enviando ? 'Enviando…' : 'Enviar pergunta'}
        </button>
      </form>
    </div>
  )
}

// Carrinho: nome e e-mail do comprador e pagamento no Mercado Pago do lojista
function Carrinho({ seller, itens, total, onQtd, onClose }: {
  seller: string
  itens: { p: ProdutoVitrine; qtd: number }[]
  total: number
  onQtd: (id: string, qtd: number) => void
  onClose: () => void
}) {
  useFecharComEsc(onClose)
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function pagar(e: React.FormEvent) {
    e.preventDefault()
    if (!itens.length) return
    setEnviando(true)
    const r = await finalizarCompra(seller, itens.map(i => ({ id: i.p.id, qtd: i.qtd })), nome.trim(), email.trim())
    if (r.url) { window.location.href = r.url; return }
    setEnviando(false)
    if (r.erro === 'estoque') toast.error(`${r.produto}: só ${r.disponivel} em estoque.`)
    else if (r.erro === 'comprador') toast.error('Confira o seu nome e e-mail.')
    else if (r.erro === 'indisponivel') toast.error('Um produto saiu da loja. Atualize a página.')
    else if (r.erro === 'sem_pagamento') toast.error('Esta loja não está recebendo pagamentos agora. Fale com ela pelo WhatsApp.')
    else toast.error('Não deu para abrir o pagamento. Tente de novo.')
  }

  const campo = 'w-full h-12 rounded-xl border border-gray-300 px-3 bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[var(--loja)]'
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <form role="dialog" aria-modal="true" aria-label="Carrinho" onSubmit={pagar} onClick={e => e.stopPropagation()}
        className="bg-white text-gray-900 w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-lg font-bold">Seu carrinho</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="w-10 h-10 -mr-2 flex items-center justify-center"><X className="w-5 h-5" /></button>
        </div>
        {itens.length === 0 ? (
          <p className="py-6 text-center text-sm text-gray-500">Seu carrinho está vazio.</p>
        ) : (
          <ul className="divide-y">
            {itens.map(({ p, qtd }) => (
              <li key={p.id} className="py-3 flex items-center gap-3">
                <div className="w-14 h-14 rounded-xl overflow-hidden bg-gray-100 shrink-0"><Foto p={p} /></div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm truncate">{nomeDoProduto(p)}</p>
                  <p className="text-sm text-gray-600">{brl(precoDe(p))}</p>
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" aria-label="Menos um" onClick={() => onQtd(p.id, qtd - 1)} className="w-10 h-10 rounded-full border border-gray-300 flex items-center justify-center"><Minus className="w-4 h-4" /></button>
                  <span className="w-7 text-center font-semibold">{qtd}</span>
                  <button type="button" aria-label="Mais um" onClick={() => onQtd(p.id, Math.min(qtd + 1, Number(p.quantity ?? 99)))} className="w-10 h-10 rounded-full border border-gray-300 flex items-center justify-center"><Plus className="w-4 h-4" /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center justify-between py-3 border-t font-bold text-lg">
          <span>Total</span><span>{brl(total)}</span>
        </div>
        <div className="space-y-3">
          <input required value={nome} onChange={e => setNome(e.target.value)} placeholder="Seu nome" autoComplete="name" maxLength={120} className={campo} />
          <input required type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Seu e-mail (recibo do pagamento)" autoComplete="email" inputMode="email" className={campo} />
        </div>
        <button type="submit" disabled={enviando || !itens.length}
          className="w-full mt-4 h-12 rounded-full font-bold inline-flex items-center justify-center gap-2 bg-[var(--loja)] text-[var(--loja-txt)] disabled:opacity-60">
          {enviando ? <><Loader2 className="w-4 h-4 animate-spin" /> Abrindo o pagamento…</> : <>Pagar {brl(total)}</>}
        </button>
        <p className="text-xs text-gray-500 text-center mt-3 flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5" /> Pix ou cartão, no Mercado Pago, direto para a loja.
        </p>
      </form>
    </div>
  )
}
