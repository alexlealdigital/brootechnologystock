import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Check, ImagePlus, Loader2, Star, Palette, Trash2, Sparkles } from 'lucide-react'
import { coresDaLogo } from '@/lib/cores-logo'
import { Button } from '@/components/ui/Button'
import { supabase } from '@/lib/supabase'
import {
  CORES_SUGERIDAS, COR_PADRAO, MAX_DESTAQUES, TROCAS_PADRAO, brl, carregarMinhaLoja, corValida, enviarLogo, marcarDestaque,
  formatarWhatsapp, normalizarInstagram, normalizarWhatsapp, precoDe, salvarMinhaLoja, textoSobre, type LojaConfig, type ProdutoVitrine,
} from '@/lib/vitrine'

const VAZIA: LojaConfig = {
  nome: '', slogan: '', logo_url: null, cor: COR_PADRAO, whatsapp: '', instagram: '', cidade: '',
  endereco: '', horario: '', documento: '', sobre: '', entrega: '', trocas: '',
}

const campo = 'w-full h-11 rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary'

/** Passo "Monte a sua vitrine": dados da empresa, logo e cor. */
export function VitrineConfig({ onSalvo }: { onSalvo?: () => void }) {
  const [c, setC] = useState<LojaConfig>(VAZIA)
  const [disponivel, setDisponivel] = useState(true)
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [enviandoLogo, setEnviandoLogo] = useState(false)
  const arquivo = useRef<HTMLInputElement>(null)
  const [coresLogo, setCoresLogo] = useState<string[]>([])

  // Cores tiradas da logo (mesmo padrão do Vire Jogo): sugestão, o lojista decide
  useEffect(() => {
    if (!c.logo_url) { setCoresLogo([]); return }
    let vivo = true
    coresDaLogo(c.logo_url).then(cs => { if (vivo) setCoresLogo(cs) })
    return () => { vivo = false }
  }, [c.logo_url])

  useEffect(() => {
    carregarMinhaLoja().then(({ config, disponivel }) => {
      setDisponivel(disponivel)
      if (config) {
        const base = { ...VAZIA, ...Object.fromEntries(Object.entries(config).map(([k, v]) => [k, v ?? (k === 'logo_url' ? null : '')])) } as LojaConfig
        setC({ ...base, whatsapp: formatarWhatsapp(base.whatsapp) })
      }
      setCarregando(false)
    })
  }, [])

  const mudar = (k: keyof LojaConfig) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setC(v => ({ ...v, [k]: e.target.value }))

  async function trocarLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setEnviandoLogo(true)
    try {
      const url = await enviarLogo(f)
      const sugeridas = await coresDaLogo(url)
      setC(v => ({ ...v, logo_url: url, cor: sugeridas[0] && v.cor === COR_PADRAO ? sugeridas[0] : v.cor }))
      toast.success(sugeridas[0] ? 'Logo enviada. Já sugerimos a cor da sua marca. Toque em Salvar vitrine.' : 'Logo enviada. Toque em Salvar vitrine.')
    } catch (err) {
      const m = (err as Error).message
      toast.error(m === 'formato' ? 'Use uma imagem PNG, JPG ou WebP.' : m === 'tamanho' ? 'A imagem pode ter até 2 MB.' : 'Não deu para enviar a logo.')
    } finally {
      setEnviandoLogo(false)
    }
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    const whatsapp = c.whatsapp ? normalizarWhatsapp(c.whatsapp) : null
    if (c.whatsapp && !whatsapp) { toast.error('Confira o WhatsApp: DDD + número, como (61) 99999-8888.'); return }
    const instagram = c.instagram ? normalizarInstagram(c.instagram) : null
    if (c.instagram && !instagram) { toast.error('Confira o Instagram: só o nome do perfil, como minhaloja.'); return }
    const limpo = (s: string | null) => (s ?? '').trim() || null
    setSalvando(true)
    const erro = await salvarMinhaLoja({
      nome: limpo(c.nome), slogan: limpo(c.slogan), logo_url: c.logo_url, cor: corValida(c.cor),
      whatsapp, instagram, cidade: limpo(c.cidade), endereco: limpo(c.endereco), horario: limpo(c.horario),
      documento: limpo(c.documento), sobre: limpo(c.sobre), entrega: limpo(c.entrega ?? ''), trocas: limpo(c.trocas ?? ''),
    })
    setSalvando(false)
    if (erro) { toast.error('Não deu para salvar a vitrine. Confira os campos e tente de novo.'); return }
    setC(v => ({ ...v, whatsapp: formatarWhatsapp(whatsapp), instagram: instagram ?? '' }))
    toast.success('Vitrine salva! Abra a sua loja para ver.')
    onSalvo?.()
  }

  if (carregando) return <p className="text-sm text-muted-foreground">Carregando…</p>
  if (!disponivel) return <p className="text-sm text-amber-300">A vitrine personalizada está sendo ativada. Tente de novo mais tarde.</p>

  const cor = corValida(c.cor)
  const iniciais = (c.nome || 'Loja').split(/\s+/).filter(Boolean).slice(0, 2).map(s => s[0]?.toUpperCase()).join('')

  return (
    <form onSubmit={salvar} className="space-y-4">
      {/* Prévia do topo da loja */}
      <div className="rounded-xl bg-white text-gray-900 p-3 flex items-center gap-3 border border-border/60" aria-label="Prévia do topo da loja">
        {c.logo_url
          ? <img src={c.logo_url} alt="" className="w-11 h-11 rounded-xl object-contain border border-gray-200 bg-white" />
          : <span className="w-11 h-11 rounded-xl flex items-center justify-center font-bold" style={{ background: cor, color: textoSobre(cor) }}>{iniciais}</span>}
        <div className="min-w-0 flex-1">
          <p className="font-bold truncate">{c.nome || 'Nome da sua loja'}</p>
          <p className="text-xs text-gray-500 truncate">{c.slogan || 'Uma frase curta sobre a loja'}</p>
        </div>
        <span className="h-8 px-3 rounded-full text-xs font-bold flex items-center" style={{ background: cor, color: textoSobre(cor) }}>Comprar</span>
      </div>

      {/* Logo */}
      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" onClick={() => arquivo.current?.click()} disabled={enviandoLogo}>
          {enviandoLogo ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />} {c.logo_url ? 'Trocar logo' : 'Enviar logo'}
        </Button>
        {c.logo_url && (
          <button type="button" onClick={() => setC(v => ({ ...v, logo_url: null }))} className="text-xs text-muted-foreground hover:text-red-400 inline-flex items-center gap-1">
            <Trash2 size={14} /> Tirar logo
          </button>
        )}
        <input ref={arquivo} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={trocarLogo} />
      </div>
      <p className="text-xs text-muted-foreground -mt-2">PNG, JPG ou WebP, até 2 MB. Quadrada fica melhor. Sem logo, a loja usa as iniciais na sua cor.</p>

      <div className="grid sm:grid-cols-2 gap-3">
        <label className="text-sm space-y-1"><span className="font-medium">Nome da loja</span>
          <input value={c.nome ?? ''} onChange={mudar('nome')} maxLength={60} placeholder="Ex: Leve Fit Moda Academia" className={campo} /></label>
        <label className="text-sm space-y-1"><span className="font-medium">Frase curta</span>
          <input value={c.slogan ?? ''} onChange={mudar('slogan')} maxLength={90} placeholder="Ex: Moda fitness com entrega em Brasília" className={campo} /></label>
      </div>

      {/* Cor */}
      <fieldset>
        <legend className="text-sm font-medium flex items-center gap-1.5"><Palette size={15} /> Cor da marca</legend>
        {coresLogo.length > 0 && (
          <div className="mt-2">
            <p className="text-xs text-muted-foreground flex items-center gap-1"><Sparkles size={13} /> Cores da sua logo</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {coresLogo.map(k => (
                <button key={k} type="button" onClick={() => setC(v => ({ ...v, cor: k }))} aria-label={`Cor da logo ${k}`} aria-pressed={cor.toLowerCase() === k.toLowerCase()}
                  className="h-9 pl-1 pr-3 rounded-full border border-white/15 inline-flex items-center gap-2 text-xs font-mono">
                  <span className="w-7 h-7 rounded-full flex items-center justify-center" style={{ background: k }}>
                    {cor.toLowerCase() === k.toLowerCase() && <Check size={14} color={textoSobre(k)} />}
                  </span>{k}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Ou escolha outra:</p>
          </div>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {CORES_SUGERIDAS.map(k => (
            <button key={k} type="button" onClick={() => setC(v => ({ ...v, cor: k }))} aria-label={`Cor ${k}`} aria-pressed={cor.toLowerCase() === k.toLowerCase()}
              className="w-9 h-9 rounded-full border-2 border-white/20 flex items-center justify-center" style={{ background: k }}>
              {cor.toLowerCase() === k.toLowerCase() && <Check size={16} color={textoSobre(k)} />}
            </button>
          ))}
          <label className="inline-flex items-center gap-2 text-xs text-muted-foreground ml-1">
            Outra: <input type="color" value={cor} onChange={mudar('cor')} className="w-9 h-9 rounded-full bg-transparent border-0 p-0 cursor-pointer" aria-label="Escolher outra cor" />
          </label>
        </div>
      </fieldset>

      <div className="grid sm:grid-cols-2 gap-3">
        <label className="text-sm space-y-1"><span className="font-medium">WhatsApp da loja</span>
          <input value={c.whatsapp ?? ''} onChange={mudar('whatsapp')} inputMode="tel" autoComplete="tel" placeholder="(61) 99999-8888" className={campo} /></label>
        <label className="text-sm space-y-1"><span className="font-medium">Instagram</span>
          <input value={c.instagram ?? ''} onChange={mudar('instagram')} placeholder="minhaloja" autoCapitalize="none" className={campo} /></label>
        <label className="text-sm space-y-1"><span className="font-medium">Cidade</span>
          <input value={c.cidade ?? ''} onChange={mudar('cidade')} maxLength={60} placeholder="Brasília - DF" className={campo} /></label>
        <label className="text-sm space-y-1"><span className="font-medium">Endereço (opcional)</span>
          <input value={c.endereco ?? ''} onChange={mudar('endereco')} maxLength={140} placeholder="Rua, número, bairro" className={campo} /></label>
        <label className="text-sm space-y-1"><span className="font-medium">Horário de atendimento</span>
          <input value={c.horario ?? ''} onChange={mudar('horario')} maxLength={90} placeholder="Seg a sáb, 9h às 18h" className={campo} /></label>
        <label className="text-sm space-y-1"><span className="font-medium">CNPJ (opcional)</span>
          <input value={c.documento ?? ''} onChange={mudar('documento')} maxLength={20} inputMode="numeric" placeholder="00.000.000/0001-00" className={campo} /></label>
      </div>
      <label className="text-sm space-y-1 block"><span className="font-medium">Sobre a loja</span>
        <textarea value={c.sobre ?? ''} onChange={mudar('sobre')} maxLength={400} rows={3}
          placeholder="Conte em poucas linhas o que você vende, como entrega e por que comprar com você."
          className={`${campo} h-auto py-2`} />
        <span className="text-xs text-muted-foreground">{(c.sobre ?? '').length}/400</span>
      </label>

      <label className="text-sm space-y-1 block"><span className="font-medium">Entrega</span>
        <textarea value={c.entrega ?? ''} onChange={mudar('entrega')} maxLength={400} rows={3}
          placeholder="Ex: Entregamos em todo o DF em até 2 dias úteis. Frete grátis acima de R$ 200. Retirada na loja sem custo."
          className={`${campo} h-auto py-2`} />
        <span className="text-xs text-muted-foreground">Aparece no botão Entrega da loja. Em branco, o botão não aparece.</span>
      </label>
      <label className="text-sm space-y-1 block"><span className="font-medium">Trocas e devoluções</span>
        <textarea value={c.trocas ?? ''} onChange={mudar('trocas')} maxLength={400} rows={3}
          placeholder={TROCAS_PADRAO}
          className={`${campo} h-auto py-2`} />
        <span className="text-xs text-muted-foreground">Em branco, a loja mostra o texto acima, com o prazo de 7 dias do Código de Defesa do Consumidor.</span>
      </label>

      <Button type="submit" disabled={salvando} className="bg-primary text-primary-foreground">
        {salvando ? <><Loader2 size={16} className="animate-spin" /> Salvando…</> : 'Salvar vitrine'}
      </Button>
    </form>
  )
}

/** Escolha dos produtos em destaque (até 6), entre os publicados. */
export function DestaquesConfig() {
  const [lista, setLista] = useState<ProdutoVitrine[] | null>(null)
  const [disponivel, setDisponivel] = useState(true)

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser()
      if (!u.user) return setLista([])
      const { data, error } = await supabase.from('products')
        .select('id,name,sku,unit_price,sale_price,image_url,site_title,quantity,destaque')
        .eq('user_id', u.user.id).eq('is_published', true).order('site_order', { ascending: true })
      if (error) { setDisponivel(false); setLista([]); return }
      setLista((data as ProdutoVitrine[]) ?? [])
    })()
  }, [])

  const total = (lista ?? []).filter(p => p.destaque).length

  async function alternar(p: ProdutoVitrine) {
    const novo = !p.destaque
    if (novo && total >= MAX_DESTAQUES) { toast.error(`No máximo ${MAX_DESTAQUES} destaques. Tire um para colocar outro.`); return }
    setLista(l => (l ?? []).map(x => (x.id === p.id ? { ...x, destaque: novo } : x)))
    if (!(await marcarDestaque(p.id, novo))) {
      setLista(l => (l ?? []).map(x => (x.id === p.id ? { ...x, destaque: !novo } : x)))
      toast.error('Não deu para salvar o destaque.')
    }
  }

  if (!lista) return <p className="text-sm text-muted-foreground">Carregando…</p>
  if (!disponivel) return <p className="text-sm text-amber-300">Os destaques estão sendo ativados. Tente de novo mais tarde.</p>
  if (!lista.length) return <p className="text-sm text-muted-foreground">Publique produtos em Produtos para escolher os destaques.</p>

  return (
    <div>
      <p className="text-xs text-muted-foreground">{total} de {MAX_DESTAQUES} destaques. Eles aparecem grandes, no topo da loja.</p>
      <ul className="mt-3 divide-y divide-border/50">
        {lista.map(p => (
          <li key={p.id} className="py-2 flex items-center gap-3">
            {p.image_url ? <img src={p.image_url} alt="" className="w-11 h-11 rounded-lg object-cover" /> : <span className="w-11 h-11 rounded-lg bg-secondary/50" />}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{p.site_title || p.name}</p>
              <p className="text-xs text-muted-foreground truncate">{brl(precoDe(p))} · estoque {Number(p.quantity ?? 0)}</p>
            </div>
            <button type="button" onClick={() => alternar(p)} aria-pressed={!!p.destaque} aria-label={p.destaque ? `Tirar ${p.name} dos destaques` : `Destacar ${p.name}`}
              className={`h-10 px-3 shrink-0 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border transition ${p.destaque ? 'bg-amber-400 text-gray-900 border-transparent' : 'border-border text-muted-foreground hover:text-foreground'}`}>
              <Star size={14} fill={p.destaque ? 'currentColor' : 'none'} /> Destaque
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
