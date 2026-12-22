import { useState, useRef } from 'react'
import { useInventoryContext } from '@/contexts/InventoryContext'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Card } from '@/components/ui/Card'
import { Plus, X, Pen, Trash2, Tag, Image as ImageIcon, Barcode, Box, Upload, Loader2, ChevronUp, ChevronDown, Store } from 'lucide-react'
import { Footer } from '@/components/ui/Footer'
import { AppShell } from '@/components/AppShell'
import PublishButton from '@/components/PublishButton'
import { toast } from 'sonner'
import { useNegocio } from '@/contexts/NegocioContext'
import { useAbandono } from '@/lib/eventos'

export default function Products() {
  const { products, categories, addProduct, updateProduct, deleteProduct, uploadImage, addCategory, deleteCategory, moveCategory, isLoaded, refetch } = useInventoryContext()

  const [showModal, setShowModal] = useState(false)
  const { disponivel: negocioOk, mei } = useNegocio()
  const pedeServico = negocioOk && mei.atividade === 'ambos'
  const [ehServico, setEhServico] = useState(false)
  const [showCatModal, setShowCatModal] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  // Atalho do Editar Produto para o editor da loja (fotos extras, opções, ficha técnica)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [lojaDe, setLojaDe] = useState<any | null>(null)
  const [isUploading, setIsUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const salvouForm = useAbandono('produto', showModal)
  
  const [formData, setFormData] = useState({
    name: '', sku: '', category: '', quantity: 0, min_quantity: 0, max_quantity: 0,
    cost_price: 0, unit_price: 0, barcode: '', unit: 'un', image_url: '', tags: [] as string[]
  })
  const [newCatName, setNewCatName] = useState('')
  const [tagInput, setTagInput] = useState('')

  const handleOpenModal = (product?: any) => {
    if (product) {
      setEditingId(product.id)
      setFormData({
        name: product.name || '', sku: product.sku || '', category: product.category || '',
        quantity: product.quantity || 0, min_quantity: product.min_quantity || 0, max_quantity: product.max_quantity || 0,
        cost_price: product.cost_price || 0, unit_price: product.unit_price || 0,
        barcode: product.barcode || '', unit: product.unit || 'un', image_url: product.image_url || '', tags: product.tags || []
      })
      setEhServico(!!product.is_service)
    } else {
      setEhServico(false)
      setEditingId(null)
      setFormData({
        name: '', sku: '', category: '', quantity: 0, min_quantity: 0, max_quantity: 0,
        cost_price: 0, unit_price: 0, barcode: '', unit: 'un', image_url: '', tags: []
      })
    }
    setShowModal(true)
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      setIsUploading(true)
      const publicUrl = await uploadImage(file)
      setFormData(prev => ({ ...prev, image_url: publicUrl }))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao carregar imagem.')
    } finally {
      setIsUploading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    // is_service só vai para o banco quando o MEI vende produtos e serviços (coluna da migração 004)
    const dados = pedeServico ? { ...formData, is_service: ehServico } : formData
    if (editingId) await updateProduct(editingId, dados)
    else await addProduct(dados)
    salvouForm()
    setShowModal(false)
  }

  const handleAddCategory = async () => {
    if (!newCatName) return
    await addCategory(newCatName)
    setNewCatName('')
  }

  const addTag = () => {
    if (tagInput && !formData.tags.includes(tagInput)) {
      setFormData({ ...formData, tags: [...formData.tags, tagInput] })
      setTagInput('')
    }
  }

  if (!isLoaded) return null

  return (
    <AppShell
      title="Produtos"
      actions={(
        <>
          <Button onClick={() => setShowCatModal(true)} variant="outline" size="sm" aria-label="Categorias" className="border-primary text-primary hover:bg-primary/10">
            <Tag size={16} className="sm:mr-1" /> <span className="hidden sm:inline">Categorias</span>
          </Button>
          <Button onClick={() => handleOpenModal()} size="sm" className="bg-primary text-white">
            <Plus size={16} className="sm:mr-1" /> <span className="hidden sm:inline">Novo Produto</span>
          </Button>
        </>
      )}
    >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {products.map((p) => (
            <Card key={p.id} className="p-4 flex flex-col relative overflow-hidden">
              <div className="flex gap-4">
                <div className="w-20 h-20 bg-secondary rounded flex items-center justify-center overflow-hidden shrink-0 border border-border/50">
                  {p.image_url ? <img src={p.image_url} alt={p.name} className="w-full h-full object-cover" /> : <ImageIcon className="text-muted-foreground" size={24} />}
                </div>
                <div className="flex-grow min-w-0">
                  <h3 className="font-bold text-lg truncate">{p.name}</h3>
                  <p className="text-xs text-muted-foreground font-mono">SKU: {p.sku}</p>
                  <div className="flex gap-1 mt-1 overflow-x-auto pb-1 no-scrollbar">
                    {p.category && <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded whitespace-nowrap">{p.category}</span>}
                    {p.tags?.map((t: string) => <span key={t} className="text-[10px] bg-secondary text-secondary-foreground px-1.5 py-0.5 rounded whitespace-nowrap">{t}</span>)}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 mt-4 border-t border-border/50 pt-4">
                <div>
                  <p className="text-[10px] uppercase text-muted-foreground font-bold">Estoque</p>
                  <p className={`text-xl font-bold ${p.quantity <= p.min_quantity ? 'text-red-500' : 'text-primary'}`}>
                    {p.quantity} <span className="text-xs font-normal text-muted-foreground">{p.unit}</span>
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-muted-foreground font-bold">Preço Venda</p>
                  <p className="text-xl font-bold">R$ {p.unit_price.toFixed(2)}</p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 mt-4">
                <PublishButton product={p} onSuccess={refetch} />
                <div className="flex gap-2">
                  <button onClick={() => handleOpenModal(p)} className="p-1.5 text-primary hover:bg-primary/10 rounded transition-colors"><Pen size={16} /></button>
                  <button onClick={() => deleteProduct(p.id)} className="p-1.5 text-destructive hover:bg-destructive/10 rounded transition-colors"><Trash2 size={16} /></button>
                </div>
              </div>
            </Card>
          ))}
        </div>

      {/* Modal de Categoria */}
      {showCatModal && (
        <div className="fixed inset-0 bg-black/50 flex items-start sm:items-center justify-center z-[110] p-4 overflow-y-auto">
          <Card className="w-full max-w-md p-6 relative">
            <button onClick={() => setShowCatModal(false)} className="absolute top-4 right-4"><X size={20} /></button>
            <h3 className="text-xl font-bold mb-4">Gerenciar Categorias</h3>
            <div className="flex gap-2 mb-4">
              <Input value={newCatName} onChange={e => setNewCatName(e.target.value)} placeholder="Nome da categoria..." />
              <Button onClick={handleAddCategory}>Adicionar</Button>
            </div>
            <p className="text-xs text-muted-foreground mb-2">A ordem desta lista é a ordem das abas na sua loja virtual. Use as setas para mudar.</p>
            <div className="max-h-72 overflow-y-auto space-y-2">
              {categories.map((cat, i) => (
                <div key={cat.id} className="flex items-center gap-1 p-1.5 pl-3 bg-secondary/30 rounded">
                  <span className="flex-1 min-w-0 truncate">{cat.name}</span>
                  <button onClick={() => moveCategory(cat.id, -1).catch(() => toast.error('Não deu para mudar a ordem.'))} disabled={i === 0}
                    aria-label={`Subir ${cat.name}`} className="w-9 h-9 rounded flex items-center justify-center hover:bg-secondary disabled:opacity-30"><ChevronUp size={16} /></button>
                  <button onClick={() => moveCategory(cat.id, 1).catch(() => toast.error('Não deu para mudar a ordem.'))} disabled={i === categories.length - 1}
                    aria-label={`Descer ${cat.name}`} className="w-9 h-9 rounded flex items-center justify-center hover:bg-secondary disabled:opacity-30"><ChevronDown size={16} /></button>
                  <button onClick={() => deleteCategory(cat.id)} aria-label={`Apagar ${cat.name}`} className="w-9 h-9 rounded flex items-center justify-center text-destructive hover:bg-destructive/10"><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {lojaDe && <PublishButton key={lojaDe.id} product={lojaDe} abertoDireto onFechar={() => setLojaDe(null)} onSuccess={refetch} />}

      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-start sm:items-center justify-center z-[100] p-4 overflow-y-auto">
          <Card className="w-full max-w-2xl bg-card p-6 relative my-8">
            <button onClick={() => setShowModal(false)} className="absolute top-4 right-4 hover:bg-secondary p-1 rounded"><X size={20} /></button>
            <h3 className="text-xl font-bold mb-6">{editingId ? 'Editar' : 'Novo'} Produto</h3>
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium mb-1">Nome do Produto *</label>
                    <Input value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} required placeholder="Ex: Camisa" />
                    {pedeServico && (
                      <label className="flex items-center gap-2 text-sm mt-2 text-muted-foreground">
                        <input type="checkbox" checked={ehServico} onChange={e => setEhServico(e.target.checked)} className="w-4 h-4" />
                        É um serviço (conta separado na declaração do MEI)
                      </label>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium mb-1">SKU *</label>
                      <Input value={formData.sku} onChange={e => setFormData({...formData, sku: e.target.value})} required placeholder="Ex: LEG-PRETA-M" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1">Categoria</label>
                      <select value={formData.category} onChange={e => setFormData({...formData, category: e.target.value})} className="w-full p-2 border border-input rounded bg-background text-sm">
                        <option value="">Selecione...</option>
                        {categories.map(cat => <option key={cat.id} value={cat.name}>{cat.name}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium mb-1 flex items-center gap-1"><Barcode size={14}/> Cód. Barras</label>
                      <Input value={formData.barcode} onChange={e => setFormData({...formData, barcode: e.target.value})} />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1 flex items-center gap-1"><Box size={14}/> Unidade</label>
                      <select value={formData.unit} onChange={e => setFormData({...formData, unit: e.target.value})} className="w-full p-2 border border-input rounded bg-background text-sm">
                        <option value="un">Unidade (un)</option>
                        <option value="kg">Quilo (kg)</option>
                        <option value="mt">Metro (mt)</option>
                        <option value="cx">Caixa (cx)</option>
                        <option value="pct">Pacote (pct)</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1 flex items-center gap-1"><ImageIcon size={14}/> URL da Imagem</label>
                    <Input value={formData.image_url} onChange={e => setFormData({...formData, image_url: e.target.value})} placeholder="https://..." />
                  </div>
                </div>
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium mb-1">Preço Custo</label>
                      <Input type="number" step="0.01" value={formData.cost_price} onChange={e => setFormData({...formData, cost_price: parseFloat(e.target.value) || 0})} />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1">Preço Venda</label>
                      <Input type="number" step="0.01" value={formData.unit_price} onChange={e => setFormData({...formData, unit_price: parseFloat(e.target.value) || 0})} />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold uppercase mb-1">Atual</label>
                      <Input type="number" value={formData.quantity} onChange={e => setFormData({...formData, quantity: parseInt(e.target.value) || 0})} />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase mb-1">Mínimo</label>
                      <Input type="number" value={formData.min_quantity} onChange={e => setFormData({...formData, min_quantity: parseInt(e.target.value) || 0})} />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase mb-1">Máximo</label>
                      <Input type="number" value={formData.max_quantity} onChange={e => setFormData({...formData, max_quantity: parseInt(e.target.value) || 0})} />
                    </div>
                  </div>
                  <div className="border-2 border-dashed border-border rounded-lg p-4 flex flex-col items-center justify-center gap-3 bg-secondary/20">
                    {formData.image_url ? (
                      <div className="relative w-24 h-24 rounded overflow-hidden border border-border">
                        <img src={formData.image_url} className="w-full h-full object-cover" />
                        <button type="button" onClick={() => setFormData({...formData, image_url: ''})} className="absolute top-0 right-0 bg-red-500 text-white p-1"><X size={12}/></button>
                      </div>
                    ) : (
                      <ImageIcon size={32} className="text-muted-foreground" />
                    )}
                    <input type="file" accept="image/*" className="hidden" ref={fileInputRef} onChange={handleFileChange} />
                    <Button type="button" variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()} disabled={isUploading}>
                      {isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload size={16} className="mr-2" />}
                      Carregar Imagem (Local)
                    </Button>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1 flex items-center gap-1"><Tag size={14}/> Tags</label>
                    <div className="flex gap-2">
                      <Input value={tagInput} onChange={e => setTagInput(e.target.value)} onKeyPress={e => e.key === 'Enter' && (e.preventDefault(), addTag())} placeholder="Add tag..." />
                      <Button type="button" onClick={addTag} variant="secondary">Add</Button>
                    </div>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {formData.tags.map(t => (
                        <span key={t} className="bg-secondary text-secondary-foreground text-xs px-2 py-1 rounded flex items-center gap-1">
                          {t} <button type="button" onClick={() => setFormData({...formData, tags: formData.tags.filter(x => x !== t)})}><X size={12}/></button>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              {editingId && (
                <button type="button" onClick={() => { const p = products.find(x => x.id === editingId); setShowModal(false); if (p) setLojaDe(p) }}
                  className="w-full h-12 rounded-xl border border-primary/50 text-primary font-semibold inline-flex items-center justify-center gap-2 hover:bg-primary/10 transition">
                  <Store size={18} /> Fotos, opções e ficha da loja
                </button>
              )}
              <Button type="submit" className="w-full bg-primary text-white py-6 text-lg font-bold">{editingId ? 'Atualizar Produto' : 'Criar Produto'}</Button>
            </form>
          </Card>
        </div>
      )}
      <Footer />
    </AppShell>
  )
}
