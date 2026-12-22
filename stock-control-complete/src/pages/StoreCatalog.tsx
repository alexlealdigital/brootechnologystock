import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { MessageCircle, Mail, Search, ArrowLeft, Store, ShoppingBag, Minus, Plus, X, Loader2 } from 'lucide-react'
import { finalizarCompra, lojaAceitaPagamento } from '@/lib/conecta'
import { useLocation, useParams } from 'wouter'
import { toast } from 'sonner'

const COLUNAS_VITRINE =
  'id, user_id, name, sku, category, quantity, unit_price, sale_price, image_url, site_title, site_description, site_slug, site_order, is_published, is_visible_on_site'

interface Product {
  id: string
  name: string
  site_title?: string
  site_description?: string
  image_url?: string
  sale_price?: number
  unit_price: number
  sku: string
  category?: string
  quantity?: number
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const precoDe = (p: Product) => Number(p.sale_price || p.unit_price)
const RETORNO: Record<string, [string, string]> = {
  ok: ['Pagamento aprovado!', 'Obrigado pela compra. O vendedor já recebeu o seu pedido.'],
  pendente: ['Pagamento em análise', 'Assim que o Mercado Pago confirmar, o vendedor recebe o seu pedido.'],
  falhou: ['O pagamento não foi concluído', 'Nada foi cobrado. Você pode tentar de novo.'],
}

export default function StoreCatalog() {
  const [, navigate] = useLocation()
  // A loja é por vendedor: /loja/:sellerId. Sem esse id, cada usuário do
  // BrooStock veria os produtos publicados de TODOS os outros usuários
  // misturados na mesma vitrine — por isso a query abaixo sempre filtra
  // por sellerId, nunca busca a tabela products inteira.
  const { sellerId } = useParams<{ sellerId?: string }>()
  const [products, setProducts] = useState<Product[]>([])
  const [filteredProducts, setFilteredProducts] = useState<Product[]>([])
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('all')
  const [categories, setCategories] = useState<string[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [showContactModal, setShowContactModal] = useState(false)
  // Loja virtual (Pro): carrinho e pagamento no Mercado Pago do vendedor
  const [aceitaPagamento, setAceitaPagamento] = useState(false)
  const [carrinho, setCarrinho] = useState<Record<string, number>>({})
  const [carrinhoAberto, setCarrinhoAberto] = useState(false)
  const [retorno] = useState(() => new URLSearchParams(window.location.search).get('status'))

  useEffect(() => {
    if (sellerId) lojaAceitaPagamento(sellerId).then(setAceitaPagamento)
  }, [sellerId])

  const adicionar = (p: Product) => {
    setCarrinho(c => {
      const atual = c[p.id] || 0
      const max = Math.max(0, Number(p.quantity ?? 99))
      if (atual >= max) { toast.error('Não há mais unidades em estoque.'); return c }
      return { ...c, [p.id]: atual + 1 }
    })
    toast.success('Adicionado ao carrinho.')
  }
  const itensCarrinho = products.filter(p => carrinho[p.id]).map(p => ({ p, qtd: carrinho[p.id] }))
  const totalCarrinho = itensCarrinho.reduce((s, i) => s + precoDe(i.p) * i.qtd, 0)
  const qtdCarrinho = itensCarrinho.reduce((s, i) => s + i.qtd, 0)

  // Carregar produtos publicados — só os do vendedor (sellerId) desta loja
  useEffect(() => {
    if (!sellerId) {
      setIsLoading(false)
      return
    }

    const fetchProducts = async () => {
      try {
        setIsLoading(true)
        const { data, error } = await supabase
          .from('products')
          // Só as colunas da vitrine: o visitante sem login não pode ler custo nem outros dados
          // internos (o banco só libera estas colunas para o público; ver supabase/007).
          .select(COLUNAS_VITRINE)
          .eq('user_id', sellerId)
          .eq('is_published', true)
          .eq('is_visible_on_site', true)
          .order('site_order', { ascending: true })

        if (error) throw error

        setProducts(data || [])

        // Extrair categorias únicas
        const uniqueCategories = Array.from(
          new Set((data || []).map(p => p.category).filter(Boolean))
        ) as string[]
        setCategories(uniqueCategories)
      } catch (err) {
        console.error('Erro ao carregar produtos:', err)
        toast.error('Erro ao carregar produtos')
      } finally {
        setIsLoading(false)
      }
    }

    fetchProducts()
  }, [sellerId])

  // Filtrar produtos
  useEffect(() => {
    let filtered = products

    // Filtrar por categoria
    if (selectedCategory !== 'all') {
      filtered = filtered.filter(p => p.category === selectedCategory)
    }

    // Filtrar por busca
    if (searchTerm) {
      filtered = filtered.filter(
        p =>
          p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          p.site_description?.toLowerCase().includes(searchTerm.toLowerCase())
      )
    }

    setFilteredProducts(filtered)
  }, [products, selectedCategory, searchTerm])

  const handleWhatsApp = (product: Product) => {
    const message = `Olá! Tenho interesse no produto: ${product.name} (SKU: ${product.sku})`
    const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(message)}`
    window.open(whatsappUrl, '_blank')
  }

  const handleEmail = (product: Product) => {
    setSelectedProduct(product)
    setShowContactModal(true)
  }

  if (!sellerId) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="text-center max-w-sm">
          <Store className="w-10 h-10 mx-auto text-gray-400 mb-3" />
          <p className="text-gray-700 font-medium">Link de loja inválido</p>
          <p className="text-sm text-gray-500 mt-1">
            Peça ao vendedor o link completo da loja dele (algo como /loja/xxxxxxxx).
          </p>
          <button onClick={() => navigate('/')} className="mt-4 text-sm text-blue-600 hover:underline">
            Voltar ao início
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      {/* Header */}
      <div className="bg-white border-b">
        <div className="max-w-7xl mx-auto px-4 py-6">
          <div className="flex items-center gap-4 mb-6">
            <button
              onClick={() => navigate('/')}
              className="p-2 hover:bg-gray-100 rounded-lg transition"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-3xl font-light">Nossa Loja</h1>
          </div>

          {/* Barra de Busca */}
          <div className="relative">
            <Search className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
            <Input
              type="text"
              placeholder="Buscar produtos..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="pl-10 w-full"
            />
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-8">
        <div className="flex flex-col md:flex-row gap-4 md:gap-8">
          {/* Filtros: chips roláveis no celular, coluna no computador */}
          <div className="md:w-48 md:flex-shrink-0 min-w-0">
            <div className="md:bg-white md:rounded-lg md:p-6 md:sticky md:top-4">
              <h3 className="font-semibold mb-4 hidden md:block">Categorias</h3>
              <div className="flex md:block gap-2 md:space-y-2 overflow-x-auto pb-1 md:pb-0">
                <button
                  onClick={() => setSelectedCategory('all')}
                  className={`shrink-0 whitespace-nowrap md:block md:w-full text-left px-3 py-2 rounded transition ${
                    selectedCategory === 'all'
                      ? 'bg-black text-white'
                      : 'bg-white md:bg-transparent hover:bg-gray-100'
                  }`}
                >
                  Todos os Produtos
                </button>
                {categories.map(cat => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`shrink-0 whitespace-nowrap md:block md:w-full text-left px-3 py-2 rounded transition ${
                      selectedCategory === cat
                        ? 'bg-black text-white'
                        : 'bg-white md:bg-transparent hover:bg-gray-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Grid de Produtos */}
          <div className="flex-1 min-w-0">
            {isLoading ? (
              <div className="flex items-center justify-center h-96">
                <p className="text-gray-500">Carregando produtos...</p>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="flex items-center justify-center h-96">
                <p className="text-gray-500">Nenhum produto encontrado</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6 pb-24">
                {filteredProducts.map(product => (
                  <div
                    key={product.id}
                    className="bg-white rounded-lg overflow-hidden shadow hover:shadow-lg transition"
                  >
                    {/* Imagem */}
                    <div className="aspect-square bg-gray-200 overflow-hidden">
                      {product.image_url ? (
                        <img
                          src={product.image_url}
                          alt={product.name}
                          className="w-full h-full object-cover hover:scale-105 transition"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gray-300">
                          <span className="text-gray-500">Sem imagem</span>
                        </div>
                      )}
                    </div>

                    {/* Informações */}
                    <div className="p-4">
                      <h3 className="font-semibold text-lg mb-2">
                        {product.site_title || product.name}
                      </h3>

                      {product.site_description && (
                        <p className="text-sm text-gray-600 mb-3 line-clamp-2">
                          {product.site_description}
                        </p>
                      )}

                      <div className="mb-4">
                        <p className="text-xs text-gray-500">SKU: {product.sku}</p>
                        {product.category && (
                          <p className="text-xs text-gray-500">
                            Categoria: {product.category}
                          </p>
                        )}
                      </div>

                      {/* Preço */}
                      <div className="mb-4 pb-4 border-b">
                        {product.sale_price ? (
                          <div>
                            <p className="text-2xl font-bold text-black">
                              R$ {product.sale_price.toFixed(2).replace('.', ',')}
                            </p>
                            <p className="text-xs text-gray-500 line-through">
                              R$ {product.unit_price.toFixed(2).replace('.', ',')}
                            </p>
                          </div>
                        ) : (
                          <p className="text-2xl font-bold text-black">
                            R$ {product.unit_price.toFixed(2).replace('.', ',')}
                          </p>
                        )}
                      </div>

                      {/* Botões de Ação */}
                      <div className="space-y-2">
                        {aceitaPagamento && (
                          Number(product.quantity ?? 1) > 0 ? (
                            <button
                              onClick={() => adicionar(product)}
                              className="w-full flex items-center justify-center gap-2 bg-black hover:bg-gray-800 text-white py-2.5 rounded font-medium transition"
                            >
                              <ShoppingBag className="w-4 h-4" />
                              Comprar
                            </button>
                          ) : (
                            <p className="w-full text-center text-sm text-gray-500 py-2 border rounded">Esgotado</p>
                          )
                        )}
                        <button
                          onClick={() => handleWhatsApp(product)}
                          className="w-full flex items-center justify-center gap-2 bg-green-500 hover:bg-green-600 text-white py-2 rounded transition"
                        >
                          <MessageCircle className="w-4 h-4" />
                          WhatsApp
                        </button>
                        <button
                          onClick={() => handleEmail(product)}
                          className="w-full flex items-center justify-center gap-2 bg-blue-500 hover:bg-blue-600 text-white py-2 rounded transition"
                        >
                          <Mail className="w-4 h-4" />
                          Email
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {retorno && RETORNO[retorno] && (
        <div className="fixed top-4 inset-x-4 z-50 mx-auto max-w-md rounded-xl bg-white shadow-xl border p-4">
          <p className="font-semibold">{RETORNO[retorno][0]}</p>
          <p className="text-sm text-gray-600 mt-1">{RETORNO[retorno][1]}</p>
          <button onClick={() => { history.replaceState(null, '', window.location.pathname); location.reload() }} className="mt-3 text-sm text-blue-600">Continuar comprando</button>
        </div>
      )}

      {aceitaPagamento && qtdCarrinho > 0 && !carrinhoAberto && (
        <button
          onClick={() => setCarrinhoAberto(true)}
          className="fixed bottom-4 inset-x-4 z-40 mx-auto max-w-md flex items-center justify-between gap-3 rounded-xl bg-black text-white px-5 py-4 shadow-2xl"
        >
          <span className="flex items-center gap-2 font-medium"><ShoppingBag className="w-5 h-5" /> Ver carrinho ({qtdCarrinho})</span>
          <span className="font-semibold">{brl(totalCarrinho)}</span>
        </button>
      )}

      {carrinhoAberto && sellerId && (
        <Carrinho
          seller={sellerId}
          itens={itensCarrinho}
          total={totalCarrinho}
          onQtd={(id, qtd) => setCarrinho(c => { const n = { ...c }; if (qtd <= 0) delete n[id]; else n[id] = qtd; return n })}
          onClose={() => setCarrinhoAberto(false)}
        />
      )}

      {/* Modal de Contato */}
      {showContactModal && selectedProduct && (
        <ContactModal
          product={selectedProduct}
          onClose={() => setShowContactModal(false)}
        />
      )}
    </div>
  )
}

// Componente Modal de Contato
function ContactModal({
  product,
  onClose,
}: {
  product: Product
  onClose: () => void
}) {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    subject: `Interesse no produto: ${product.name}`,
    message: `Olá, tenho interesse no produto ${product.name} (SKU: ${product.sku}). Gostaria de mais informações.`,
  })
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      setIsSubmitting(true)

      // Importante: NÃO enviamos user_id aqui. Antes, este código usava a
      // sessão de quem estava visitando a loja (ou um UUID zerado) — ou
      // seja, o lead nunca chegava na conta do vendedor dono do produto.
      // Um trigger no banco (fn_set_contact_owner) preenche user_id
      // automaticamente com o dono do product_id informado, então o
      // formulário funciona igual para visitante anônimo ou logado.
      const { error } = await supabase.from('contacts').insert([
        {
          name: formData.name,
          email: formData.email,
          phone: formData.phone,
          subject: formData.subject,
          message: formData.message,
          product_id: product.id,
        },
      ])

      if (error) throw error

      toast.success('Mensagem enviada com sucesso!')
      onClose()
    } catch (err) {
      console.error('Erro ao enviar contato:', err)
      toast.error('Erro ao enviar mensagem')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-start sm:items-center justify-center z-50 p-4 overflow-y-auto">
      <div className="bg-white rounded-lg max-w-md w-full p-6">
        <h2 className="text-2xl font-semibold mb-4">Solicitar Informações</h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Nome</label>
            <Input
              type="text"
              value={formData.name}
              onChange={e => setFormData({ ...formData, name: e.target.value })}
              required
              placeholder="Seu nome"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Email</label>
            <Input
              type="email"
              value={formData.email}
              onChange={e => setFormData({ ...formData, email: e.target.value })}
              required
              placeholder="seu@email.com"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Telefone</label>
            <Input
              type="tel"
              value={formData.phone}
              onChange={e => setFormData({ ...formData, phone: e.target.value })}
              placeholder="(11) 99999-9999"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Mensagem</label>
            <textarea
              value={formData.message}
              onChange={e => setFormData({ ...formData, message: e.target.value })}
              required
              rows={4}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Sua mensagem..."
            />
          </div>

          <div className="flex gap-3">
            <Button
              type="button"
              onClick={onClose}
              variant="outline"
              className="flex-1"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 bg-blue-500 hover:bg-blue-600 text-white"
            >
              {isSubmitting ? 'Enviando...' : 'Enviar'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

// Carrinho da loja virtual: nome e e-mail do comprador e pagamento no Mercado Pago do vendedor
function Carrinho({ seller, itens, total, onQtd, onClose }: {
  seller: string
  itens: { p: Product; qtd: number }[]
  total: number
  onQtd: (id: string, qtd: number) => void
  onClose: () => void
}) {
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
    else if (r.erro === 'sem_pagamento') toast.error('Esta loja não está recebendo pagamentos agora. Fale com o vendedor pelo WhatsApp.')
    else toast.error('Não deu para abrir o pagamento. Tente de novo.')
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Carrinho">
      <form onSubmit={pagar} className="bg-white text-gray-900 w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-semibold">Seu carrinho</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-2 -mr-2"><X className="w-5 h-5" /></button>
        </div>
        <ul className="divide-y">
          {itens.map(({ p, qtd }) => (
            <li key={p.id} className="py-3 flex items-center gap-3">
              {p.image_url ? <img src={p.image_url} alt="" className="w-14 h-14 rounded object-cover" /> : <div className="w-14 h-14 rounded bg-gray-200" />}
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{p.site_title || p.name}</p>
                <p className="text-sm text-gray-600">{brl(precoDe(p))}</p>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" aria-label="Menos um" onClick={() => onQtd(p.id, qtd - 1)} className="w-10 h-10 rounded border border-gray-300 flex items-center justify-center"><Minus className="w-4 h-4" /></button>
                <span className="w-7 text-center font-medium">{qtd}</span>
                <button type="button" aria-label="Mais um" onClick={() => onQtd(p.id, Math.min(qtd + 1, Number(p.quantity ?? 99)))} className="w-10 h-10 rounded border border-gray-300 flex items-center justify-center"><Plus className="w-4 h-4" /></button>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between py-3 border-t font-semibold">
          <span>Total</span><span>{brl(total)}</span>
        </div>
        <div className="space-y-3">
          <input required value={nome} onChange={e => setNome(e.target.value)} placeholder="Seu nome" autoComplete="name" maxLength={120} className="w-full h-12 rounded-lg border border-gray-300 px-3 bg-white text-gray-900 placeholder:text-gray-400" />
          <input required type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Seu e-mail" autoComplete="email" inputMode="email" className="w-full h-12 rounded-lg border border-gray-300 px-3 bg-white text-gray-900 placeholder:text-gray-400" />
        </div>
        <Button type="submit" disabled={enviando || !itens.length} className="w-full mt-4 h-12 bg-black hover:bg-gray-800 text-white">
          {enviando ? <><Loader2 className="w-4 h-4 animate-spin" /> Abrindo o pagamento…</> : 'Pagar com Mercado Pago'}
        </Button>
        <p className="text-xs text-gray-500 text-center mt-3">Pix, cartão ou boleto. O pagamento é feito no Mercado Pago, direto para o vendedor.</p>
      </form>
    </div>
  )
}
