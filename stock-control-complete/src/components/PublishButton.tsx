import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/Button'
import { Upload, Loader2, X, ImagePlus, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { CAIXAS_SUGERIDAS, medidasCaixa, minhasCaixas, salvarCaixas, type Caixa } from '@/lib/entrega'
import { fichaDoTexto, fichaParaTexto, valoresDoTexto, type Opcao } from '@/lib/vitrine'

interface PublishButtonProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  product: any
  onSuccess?: () => void
  /** Abre o editor da loja direto, sem o botão (atalho da tela Editar Produto). */
  abertoDireto?: boolean
  onFechar?: () => void
}

type GrupoEditavel = { nome: string; texto: string }

const MAX_FOTOS_EXTRAS = 3
const SUGESTOES: GrupoEditavel[] = [
  { nome: 'Tamanho', texto: 'P, M, G, GG' },
  { nome: 'Cor', texto: '' },
]

const campo = 'w-full h-11 px-3 border border-gray-300 rounded-xl bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-cyan-500'

/** Publicar o produto na loja virtual e editar como ele aparece: texto, preço, fotos extras e opções. */
export default function PublishButton({ product, onSuccess, abertoDireto = false, onFechar }: PublishButtonProps) {
  const [aberto, setAberto] = useState(abertoDireto)
  const isOpen = aberto
  const setIsOpen = (v: boolean) => { setAberto(v); if (!v) onFechar?.() }
  const [isLoading, setIsLoading] = useState(false)
  const [enviandoFoto, setEnviandoFoto] = useState(false)
  const arquivo = useRef<HTMLInputElement>(null)
  const inicial = () => ({
    site_title: product.site_title || product.name,
    site_description: product.site_description || '',
    sale_price: product.sale_price || product.unit_price,
    site_order: product.site_order || 0,
    fotos: (Array.isArray(product.site_fotos) ? product.site_fotos : []) as string[],
    ficha: fichaParaTexto(Array.isArray(product.ficha) ? product.ficha : []),
    caixa_id: (product.caixa_id as string | null) || '',
    peso_g: product.peso_g ? String(product.peso_g) : '',
    altura_cm: product.altura_cm ? String(product.altura_cm) : '',
    largura_cm: product.largura_cm ? String(product.largura_cm) : '',
    comprimento_cm: product.comprimento_cm ? String(product.comprimento_cm) : '',
    grupos: (Array.isArray(product.opcoes) ? (product.opcoes as Opcao[]) : []).map(g => ({ nome: g.nome, texto: g.valores.join(', ') })) as GrupoEditavel[],
  })
  const [formData, setFormData] = useState(inicial)

  const abrir = () => { setFormData(inicial()); setIsOpen(true) }

  // Caixas da loja: no produto, só tocar na caixa (P, M, G...). Sem caixas, medidas próprias.
  // Loja que ainda não salvou caixas vê P, M e G sugeridas; ao escolher uma, elas são criadas sozinhas.
  const [caixas, setCaixas] = useState<Caixa[]>([])
  const [sugeridas, setSugeridas] = useState(false)
  useEffect(() => {
    if (!isOpen) return
    minhasCaixas().then(c => {
      if (c && c.length === 0) { setCaixas(CAIXAS_SUGERIDAS.map(x => ({ ...x, id: `sug-${x.nome}` }))); setSugeridas(true) }
      else { setCaixas(c ?? []); setSugeridas(false) }
    })
  }, [isOpen])

  /** Troca a caixa sugerida escolhida pela de verdade, criando P, M e G na conta. */
  async function caixaDeVerdade(id: string): Promise<string | null> {
    if (!id.startsWith('sug-')) return id
    if (!(await salvarCaixas(CAIXAS_SUGERIDAS.map(x => ({ ...x }))))) return null
    const novas = (await minhasCaixas()) ?? []
    setCaixas(novas); setSugeridas(false)
    return (novas.find(x => x.nome === id.slice(4))?.id as string | undefined) ?? null
  }
  const sobMedida = !formData.caixa_id

  const generateSlug = (text: string) =>
    text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').trim()

  async function enviarFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) { toast.error('Use uma foto PNG, JPG ou WebP.'); return }
    if (f.size > 4 * 1024 * 1024) { toast.error('A foto pode ter até 4 MB.'); return }
    setEnviandoFoto(true)
    try {
      const ext = f.type.split('/')[1].replace('jpeg', 'jpg')
      const caminho = `${product.user_id}/loja-${product.id}-${Date.now()}.${ext}`
      const { error } = await supabase.storage.from('product-images').upload(caminho, f, { cacheControl: '31536000', contentType: f.type })
      if (error) throw error
      const url = supabase.storage.from('product-images').getPublicUrl(caminho).data.publicUrl
      setFormData(d => ({ ...d, fotos: [...d.fotos, url].slice(0, MAX_FOTOS_EXTRAS) }))
    } catch {
      toast.error('Não deu para enviar a foto.')
    } finally {
      setEnviandoFoto(false)
    }
  }

  function opcoesParaSalvar(): Opcao[] | null {
    const grupos = formData.grupos
      .map(g => ({ nome: g.nome.trim().slice(0, 20), valores: valoresDoTexto(g.texto) }))
      .filter(g => g.nome || g.valores.length)
    for (const g of grupos) {
      if (!g.nome) { toast.error('Dê um nome para cada opção, como Tamanho ou Cor.'); return null }
      if (!g.valores.length) { toast.error(`Escreva as escolhas de ${g.nome}, separadas por vírgula.`); return null }
    }
    if (new Set(grupos.map(g => g.nome.toLowerCase())).size !== grupos.length) { toast.error('Duas opções estão com o mesmo nome.'); return null }
    return grupos
  }

  /** Envio: caixa da loja + peso, ou peso e medidas próprias (sob medida). Tudo vazio também vale. */
  function medidasParaSalvar(): Record<string, number | string | null> | null {
    const num = (v: string) => { const n = Number(String(v).replace(',', '.')); return v.trim() === '' ? null : n }
    if (formData.caixa_id) {
      const peso = num(formData.peso_g)
      if (peso === null || !(peso > 0)) { toast.error('Informe o peso do produto em gramas.'); return null }
      if (peso > 30000) { toast.error('O peso vai até 30.000 g (30 kg).'); return null }
      return { caixa_id: formData.caixa_id, peso_g: Math.round(peso), altura_cm: null, largura_cm: null, comprimento_cm: null }
    }
    const m = { peso_g: num(formData.peso_g), altura_cm: num(formData.altura_cm), largura_cm: num(formData.largura_cm), comprimento_cm: num(formData.comprimento_cm) }
    const vals = Object.values(m)
    if (vals.every(v => v === null)) return m
    if (vals.some(v => v === null || !(v > 0))) { toast.error('Preencha o peso e as três medidas da embalagem, ou deixe todos em branco.'); return null }
    if (m.peso_g! > 30000) { toast.error('O peso vai até 30.000 g (30 kg).'); return null }
    if ([m.altura_cm, m.largura_cm, m.comprimento_cm].some(v => v! > 200)) { toast.error('Cada medida vai até 200 cm.'); return null }
    return { ...m, peso_g: Math.round(m.peso_g!), ...(caixas.length ? { caixa_id: null } : {}) }
  }

  async function salvar(publicar: boolean) {
    const opcoes = opcoesParaSalvar()
    if (!opcoes) return
    const medidas = medidasParaSalvar()
    if (!medidas) return
    if (typeof medidas.caixa_id === 'string' && medidas.caixa_id.startsWith('sug-')) {
      const id = await caixaDeVerdade(medidas.caixa_id)
      if (!id) { toast.error('Não deu para criar as caixas agora. Tente de novo.'); return }
      medidas.caixa_id = id
      setFormData(f => ({ ...f, caixa_id: id }))
    }
    if (!(Number(formData.sale_price) > 0)) { toast.error('Informe o preço de venda na loja.'); return }
    setIsLoading(true)
    const base = {
      site_title: formData.site_title,
      site_description: formData.site_description,
      site_slug: generateSlug(formData.site_title),
      sale_price: formData.sale_price,
      site_order: formData.site_order,
      ...(publicar ? { is_published: true, is_visible_on_site: true, published_at: new Date().toISOString() } : {}),
    }
    let { error } = await supabase.from('products').update({ ...base, site_fotos: formData.fotos, opcoes, ficha: fichaDoTexto(formData.ficha), ...medidas }).eq('id', product.id)
    // Antes do SQL 014 não há peso e medidas: tenta sem eles
    if (error && /caixa_id/.test(error.message)) {
      const semCaixa = { ...medidas }; delete semCaixa.caixa_id
      ;({ error } = await supabase.from('products').update({ ...base, site_fotos: formData.fotos, opcoes, ficha: fichaDoTexto(formData.ficha), ...semCaixa }).eq('id', product.id))
    }
    if (error && /peso_g|altura_cm|largura_cm|comprimento_cm/.test(error.message)) ({ error } = await supabase.from('products').update({ ...base, site_fotos: formData.fotos, opcoes, ficha: fichaDoTexto(formData.ficha) }).eq('id', product.id))
    // Antes do SQL 013 não há ficha técnica: tenta sem ela
    if (error && /ficha/.test(error.message)) ({ error } = await supabase.from('products').update({ ...base, site_fotos: formData.fotos, opcoes }).eq('id', product.id))
    // Antes do SQL 012 não há fotos extras nem opções: salva o resto e avisa
    if (error && /site_fotos|opcoes/.test(error.message)) {
      ;({ error } = await supabase.from('products').update(base).eq('id', product.id))
      if (!error && (formData.fotos.length || opcoes.length)) toast.message('Fotos extras e opções ainda estão sendo ativadas na sua conta.')
    }
    setIsLoading(false)
    if (error) { toast.error(publicar ? 'Erro ao publicar o produto.' : 'Erro ao salvar.'); return }
    toast.success(publicar ? 'Produto publicado na loja!' : 'Alterações salvas na loja.')
    setIsOpen(false)
    onSuccess?.()
  }

  async function handleUnpublish() {
    if (!confirm('Tirar este produto da loja virtual? Ele continua no seu estoque.')) return
    setIsLoading(true)
    const { error } = await supabase.from('products').update({ is_published: false, is_visible_on_site: false }).eq('id', product.id)
    setIsLoading(false)
    if (error) { toast.error('Erro ao remover da loja.'); return }
    toast.success('Produto removido da loja.')
    setIsOpen(false)
    onSuccess?.()
  }

  const grupos = formData.grupos
  const mudarGrupo = (i: number, g: Partial<GrupoEditavel>) =>
    setFormData(d => ({ ...d, grupos: d.grupos.map((x, k) => (k === i ? { ...x, ...g } : x)) }))

  return (
    <>
      {!abertoDireto && <Button
        onClick={abrir}
        className={`flex items-center gap-2 ${product.is_published ? 'bg-green-500 hover:bg-green-600' : 'bg-gray-400 hover:bg-gray-500'} text-white`}
      >
        <Upload className="w-4 h-4" />
        {product.is_published ? 'Publicado' : 'Publicar'}
      </Button>}

      {isOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50 sm:p-4" onClick={() => setIsOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Produto na loja" onClick={e => e.stopPropagation()}
            className="bg-white text-gray-900 w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[94vh] overflow-y-auto">
            <div className="sticky top-0 bg-white z-10 px-6 pt-5 pb-3 border-b flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold">{product.is_published ? 'Produto na loja' : 'Publicar na loja'}</h2>
                <p className="text-xs text-gray-500 mt-0.5">{product.is_published ? 'Edite como ele aparece para o cliente.' : 'Como o produto vai aparecer na sua loja virtual.'}</p>
              </div>
              <button onClick={() => setIsOpen(false)} aria-label="Fechar" className="w-10 h-10 -mr-2 flex items-center justify-center"><X className="w-5 h-5" /></button>
            </div>

            <div className="px-6 py-5 space-y-5">
              <label className="block text-sm space-y-1">
                <span className="font-medium">Nome na loja</span>
                <input value={formData.site_title} onChange={e => setFormData({ ...formData, site_title: e.target.value })} className={campo} />
              </label>

              <label className="block text-sm space-y-1">
                <span className="font-medium">Descrição</span>
                <textarea value={formData.site_description} onChange={e => setFormData({ ...formData, site_description: e.target.value })} rows={4}
                  placeholder="Tecido, caimento, medidas, cuidados. O que o cliente perguntaria na loja física."
                  className={`${campo} h-auto py-2`} />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm space-y-1">
                  <span className="font-medium">Preço na loja (R$)</span>
                  <input type="number" step="0.01" min="0" inputMode="decimal" value={formData.sale_price}
                    onChange={e => setFormData({ ...formData, sale_price: parseFloat(e.target.value) })} className={campo} />
                </label>
                <label className="block text-sm space-y-1">
                  <span className="font-medium">Ordem</span>
                  <input type="number" inputMode="numeric" value={formData.site_order}
                    onChange={e => setFormData({ ...formData, site_order: parseInt(e.target.value) || 0 })} className={campo} />
                </label>
              </div>
              {Number(product.unit_price) > Number(formData.sale_price) && (
                <p className="text-xs text-emerald-700 -mt-3">A loja mostra o preço normal (R$ {Number(product.unit_price).toFixed(2).replace('.', ',')}) riscado, como promoção.</p>
              )}

              {/* Fotos */}
              <div>
                <p className="text-sm font-medium">Fotos</p>
                <p className="text-xs text-gray-500">A primeira é a foto do cadastro. Acrescente até {MAX_FOTOS_EXTRAS}: costas, detalhe, no corpo.</p>
                <div className="mt-2 flex gap-2 flex-wrap">
                  {product.image_url && <img src={product.image_url} alt="Foto principal" className="w-16 h-20 rounded-xl object-cover ring-2 ring-gray-900" />}
                  {formData.fotos.map((u, i) => (
                    <div key={u} className="relative">
                      <img src={u} alt={`Foto extra ${i + 1}`} className="w-16 h-20 rounded-xl object-cover" />
                      <button onClick={() => setFormData(d => ({ ...d, fotos: d.fotos.filter(x => x !== u) }))} aria-label={`Tirar foto ${i + 1}`}
                        className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-white shadow flex items-center justify-center"><X className="w-4 h-4" /></button>
                    </div>
                  ))}
                  {formData.fotos.length < MAX_FOTOS_EXTRAS && (
                    <button onClick={() => arquivo.current?.click()} disabled={enviandoFoto} aria-label="Acrescentar foto"
                      className="w-16 h-20 rounded-xl border-2 border-dashed border-gray-300 flex items-center justify-center text-gray-500 hover:border-gray-500">
                      {enviandoFoto ? <Loader2 className="w-5 h-5 animate-spin" /> : <ImagePlus className="w-5 h-5" />}
                    </button>
                  )}
                  <input ref={arquivo} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={enviarFoto} />
                </div>
              </div>

              {/* Opções */}
              <div>
                <p className="text-sm font-medium">Opções para o cliente escolher</p>
                <p className="text-xs text-gray-500">Ex: Tamanho com P, M, G. O cliente escolhe antes de comprar e a escolha aparece no pedido e em Movimentações. O estoque continua sendo o total do produto.</p>
                <div className="mt-3 space-y-3">
                  {grupos.map((g, i) => (
                    <div key={i} className="rounded-2xl border border-gray-200 p-3 space-y-2">
                      <div className="flex gap-2">
                        <input value={g.nome} onChange={e => mudarGrupo(i, { nome: e.target.value })} placeholder="Nome (Tamanho, Cor…)" maxLength={20} className={`${campo} flex-1`} />
                        <button onClick={() => setFormData(d => ({ ...d, grupos: d.grupos.filter((_, k) => k !== i) }))} aria-label={`Tirar a opção ${g.nome || i + 1}`}
                          className="w-11 h-11 rounded-xl border border-gray-200 flex items-center justify-center text-red-500"><Trash2 className="w-4 h-4" /></button>
                      </div>
                      <input value={g.texto} onChange={e => mudarGrupo(i, { texto: e.target.value })} placeholder="Escolhas separadas por vírgula: P, M, G" className={campo} />
                      {valoresDoTexto(g.texto).length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {valoresDoTexto(g.texto).map(v => <span key={v} className="h-7 px-3 rounded-full bg-gray-100 text-xs font-medium flex items-center">{v}</span>)}
                        </div>
                      )}
                    </div>
                  ))}
                  {grupos.length < 2 && (
                    <button onClick={() => setFormData(d => ({ ...d, grupos: [...d.grupos, SUGESTOES[d.grupos.length] ?? { nome: '', texto: '' }] }))}
                      className="h-11 px-4 rounded-xl border border-dashed border-gray-300 text-sm font-medium inline-flex items-center gap-2 hover:border-gray-500">
                      <Plus className="w-4 h-4" /> {grupos.length ? 'Acrescentar outra opção' : 'Acrescentar opção (tamanho, cor…)'}
                    </button>
                  )}
                </div>
              </div>

              {/* Ficha técnica */}
              <label className="block text-sm space-y-1">
                <span className="font-medium">Ficha técnica (opcional)</span>
                <textarea value={formData.ficha} onChange={e => setFormData({ ...formData, ficha: e.target.value })} rows={4}
                  placeholder={'Uma informação por linha, com dois-pontos:\nAltura: 30 cm\nPeso: 450 g\nMaterial: PVC'}
                  className={`${campo} h-auto py-2 font-mono text-[13px]`} />
                <span className="text-xs text-gray-500">Medidas, peso, material, composição. Aparece como tabela na ficha do produto.</span>
              </label>
              {fichaDoTexto(formData.ficha).length > 0 && (
                <dl className="-mt-2 rounded-xl bg-gray-50 divide-y divide-gray-200 text-sm">
                  {fichaDoTexto(formData.ficha).map(l => (
                    <div key={l.nome} className="flex justify-between gap-4 px-3 py-2"><dt className="text-gray-500">{l.nome}</dt><dd className="font-medium text-right">{l.valor}</dd></div>
                  ))}
                </dl>
              )}

              {/* Envio: caixa e peso (frete) */}
              <div>
                <p className="text-sm font-medium">Envio</p>
                <p className="text-xs text-gray-500">Para calcular o frete na sacola. Se você não envia pelos Correios, pode deixar em branco.</p>
                {caixas.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Caixa de envio">
                    {caixas.map(cx => {
                      const ativo = formData.caixa_id === cx.id
                      return (
                        <button key={cx.id} type="button" role="radio" aria-checked={ativo} onClick={() => setFormData({ ...formData, caixa_id: cx.id as string })}
                          className={`px-3 py-2 rounded-xl border text-left ${ativo ? 'border-cyan-600 bg-cyan-50 ring-1 ring-cyan-600' : 'border-gray-300 bg-white'}`}>
                          <span className="block text-sm font-semibold text-gray-900">Caixa {cx.nome}</span>
                          <span className="block text-[11px] text-gray-500">{medidasCaixa(cx)}</span>
                        </button>
                      )
                    })}
                    <button type="button" role="radio" aria-checked={sobMedida} onClick={() => setFormData({ ...formData, caixa_id: '' })}
                      className={`px-3 py-2 rounded-xl border text-left ${sobMedida ? 'border-cyan-600 bg-cyan-50 ring-1 ring-cyan-600' : 'border-gray-300 bg-white'}`}>
                      <span className="block text-sm font-semibold text-gray-900">Sob medida</span>
                      <span className="block text-[11px] text-gray-500">outra embalagem</span>
                    </button>
                  </div>
                )}
                <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <label className="block text-xs space-y-1">
                    <span className="text-gray-600">Peso do produto (g)</span>
                    <input value={formData.peso_g} onChange={e => setFormData({ ...formData, peso_g: e.target.value })} inputMode="decimal" placeholder="Ex: 300" className={campo} />
                  </label>
                  {sobMedida && ([['altura_cm', 'Altura (cm)', '4'], ['largura_cm', 'Largura (cm)', '20'], ['comprimento_cm', 'Compr. (cm)', '30']] as const).map(([k, rot, ex]) => (
                    <label key={k} className="block text-xs space-y-1">
                      <span className="text-gray-600">{rot}</span>
                      <input value={formData[k]} onChange={e => setFormData({ ...formData, [k]: e.target.value })} inputMode="decimal" placeholder={`Ex: ${ex}`} className={campo} />
                    </label>
                  ))}
                </div>
                {sugeridas && (
                  <p className="mt-1.5 text-[11px] text-gray-500">Tamanhos comuns. Se as suas caixas forem diferentes, ajuste em Loja virtual → Entrega.</p>
                )}
              </div>

              {product.is_published && (
                <p className="text-xs text-gray-500 break-all">Link da sua loja: <code className="bg-gray-100 px-1.5 py-0.5 rounded">{window.location.origin}/loja/{product.user_id}</code></p>
              )}
            </div>

            <div className="sticky bottom-0 bg-white border-t px-6 py-4 flex gap-3">
              {product.is_published ? (
                <>
                  <button onClick={handleUnpublish} disabled={isLoading}
                    className="h-12 px-4 rounded-xl border border-red-200 text-red-600 text-sm font-medium disabled:opacity-50">Tirar da loja</button>
                  <button onClick={() => salvar(false)} disabled={isLoading || enviandoFoto}
                    className="flex-1 h-12 rounded-xl bg-gray-900 text-white font-semibold disabled:opacity-50 flex items-center justify-center gap-2">
                    {isLoading && <Loader2 className="w-4 h-4 animate-spin" />} Salvar alterações
                  </button>
                </>
              ) : (
                <>
                  <button onClick={() => setIsOpen(false)} className="h-12 px-4 rounded-xl border border-gray-300 text-sm font-medium">Cancelar</button>
                  <button onClick={() => salvar(true)} disabled={isLoading || enviandoFoto}
                    className="flex-1 h-12 rounded-xl bg-green-600 hover:bg-green-700 text-white font-semibold disabled:opacity-50 flex items-center justify-center gap-2">
                    {isLoading && <Loader2 className="w-4 h-4 animate-spin" />} Publicar na loja
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
