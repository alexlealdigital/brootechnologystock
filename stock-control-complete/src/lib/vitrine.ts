import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

/**
 * Cliente SEM login, só para a vitrine pública. Assim a loja mostra a mesma coisa para todo mundo,
 * inclusive para o próprio lojista logado no BrooStock (a sessão dele não interfere na leitura).
 */
let publico: SupabaseClient | null = null
export function supabasePublico() {
  if (!publico) {
    publico = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'broo-vitrine-publica' },
    })
  }
  return publico
}

/**
 * Vitrine da loja virtual: dados da empresa, logo, cor e produtos em destaque (SQL 009).
 * As funções puras (preço, selo, contraste) ficam aqui para serem testadas.
 */

export type LojaPublica = {
  nome: string | null
  slogan: string | null
  logo_url: string | null
  cor: string
  whatsapp: string | null
  instagram: string | null
  cidade: string | null
  endereco: string | null
  horario: string | null
  documento: string | null
  sobre: string | null
  entrega?: string | null
  trocas?: string | null
}

/** Grupo de opções do produto: { nome: 'Tamanho', valores: ['P', 'M', 'G'] } (até 2 grupos). */
export type Opcao = { nome: string; valores: string[] }
export type Escolha = Record<string, string>
/** Linha da ficha técnica: { nome: 'Altura', valor: '30 cm' } (até 12). */
export type LinhaFicha = { nome: string; valor: string }

export type ProdutoVitrine = {
  id: string
  name: string
  sku: string
  category?: string | null
  quantity?: number | null
  unit_price: number
  sale_price?: number | null
  image_url?: string | null
  site_title?: string | null
  site_description?: string | null
  site_order?: number | null
  destaque?: boolean | null
  site_fotos?: string[] | null
  opcoes?: Opcao[] | null
  ficha?: LinhaFicha[] | null
  created_at?: string | null
}

export const COR_PADRAO = '#17B0CF'

/** Texto de trocas quando o lojista não escreveu o dele (direito de arrependimento, CDC art. 49). */
export const TROCAS_PADRAO =
  'Comprou pela internet e mudou de ideia? Você pode devolver em até 7 dias depois de receber, como garante o Código de Defesa do Consumidor. Fale com a loja para combinar a troca ou a devolução.'
export const MAX_DESTAQUES = 6
export const CORES_SUGERIDAS = ['#17B0CF', '#E0452B', '#111827', '#7C3AED', '#DB2777', '#059669', '#D97706', '#2563EB']

/** Colunas que o público pode ler (o banco só libera estas; ver SQL 007 e 009). */
export const COLUNAS_VITRINE =
  'id, user_id, name, sku, category, quantity, unit_price, sale_price, image_url, site_title, site_description, site_slug, site_order, is_published, is_visible_on_site, destaque, site_fotos, opcoes, ficha'

export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export const nomeDoProduto = (p: ProdutoVitrine) => p.site_title || p.name

/** Preço cobrado na loja (o mesmo que o servidor cobra no checkout). */
export const precoDe = (p: ProdutoVitrine) => Number(p.sale_price || p.unit_price)

/** Preço "de" riscado: só quando o preço normal é MAIOR que o da loja (promoção de verdade). */
export function precoAntigo(p: ProdutoVitrine): number | null {
  const normal = Number(p.unit_price)
  const loja = precoDe(p)
  return normal > loja + 0.009 ? normal : null
}

export function descontoPct(p: ProdutoVitrine): number | null {
  const de = precoAntigo(p)
  if (!de) return null
  const pct = Math.round((1 - precoDe(p) / de) * 100)
  return pct >= 1 ? pct : null
}

/** Selo do cartão, sempre com base em dado real (nada de "mais vendido" inventado). */
export function seloDe(p: ProdutoVitrine): { texto: string; tom: 'oferta' | 'acabando' | 'esgotado' } | null {
  const q = Number(p.quantity ?? 1)
  if (q <= 0) return { texto: 'Esgotado', tom: 'esgotado' }
  const pct = descontoPct(p)
  if (pct) return { texto: `-${pct}%`, tom: 'oferta' }
  if (q <= 3) return { texto: q === 1 ? 'Última unidade' : `Últimas ${q}`, tom: 'acabando' }
  return null
}

/** Cor de texto legível sobre a cor da marca (preto ou branco). */
export function textoSobre(hex: string): '#FFFFFF' | '#111827' {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return '#FFFFFF'
  const n = parseInt(m[1], 16)
  const canal = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
  const lum = 0.2126 * canal((n >> 16) & 255) + 0.7152 * canal((n >> 8) & 255) + 0.0722 * canal(n & 255)
  return lum > 0.45 ? '#111827' : '#FFFFFF'
}

export const corValida = (c: string | null | undefined) => (c && /^#[0-9A-Fa-f]{6}$/.test(c) ? c : COR_PADRAO)

/** Só dígitos; aceita "(61) 99999-8888" e põe o 55 do Brasil quando faltar. */
export function normalizarWhatsapp(v: string): string | null {
  const d = (v || '').replace(/\D/g, '')
  if (!d) return null
  const comPais = d.length <= 11 ? `55${d}` : d
  return /^[0-9]{12,13}$/.test(comPais) ? comPais : null
}

/** "5561999998888" → "(61) 99999-8888", para mostrar no formulário. */
export function formatarWhatsapp(v: string | null): string {
  const d = (v || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return v || ''
}

/** Mostra "CNPJ 00.000.000/0001-00" quando o lojista digitou só o número. */
export const rotuloDocumento = (v: string) => (/[a-z]/i.test(v) ? v : `${v.replace(/\D/g, '').length === 11 ? 'CPF' : 'CNPJ'} ${v}`)

export function normalizarInstagram(v: string): string | null {
  const s = (v || '').trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/\/.*$/, '')
  return /^[A-Za-z0-9._]{1,30}$/.test(s) ? s : null
}

export function linkWhatsapp(numero: string | null, texto: string): string {
  const base = numero ? `https://wa.me/${numero}` : 'https://wa.me/'
  return `${base}?text=${encodeURIComponent(texto)}`
}

/**
 * Topo da loja: os destaques do lojista (até 6). Sem destaques, entram até 3 produtos com foto
 * e estoque como "Novidades", para a loja nunca abrir com um topo vazio.
 */
export function escolherDestaques(produtos: ProdutoVitrine[]): { itens: ProdutoVitrine[]; rotulo: 'Destaque' | 'Novidade' } {
  const marcados = produtos.filter(p => p.destaque)
  if (marcados.length) return { itens: marcados.slice(0, MAX_DESTAQUES), rotulo: 'Destaque' }
  return { itens: produtos.filter(p => p.image_url && Number(p.quantity ?? 1) > 0).slice(0, 3), rotulo: 'Novidade' }
}

/** Mistura a cor com branco (0 a 1): fundos suaves na cor da marca. */
export function clarear(hex: string, quanto: number): string {
  const n = parseInt(corValida(hex).slice(1), 16)
  const m = (c: number) => Math.round(c + (255 - c) * quanto).toString(16).padStart(2, '0')
  return `#${m((n >> 16) & 255)}${m((n >> 8) & 255)}${m(n & 255)}`.toUpperCase()
}

/**
 * Abas da loja: a lista de Categorias do lojista, na ordem dele, só com as que têm produto publicado.
 * Categoria escrita no produto que não está na lista (cadastro antigo) entra no fim.
 */
export function abasDaLoja(lista: string[] | null, produtos: ProdutoVitrine[]): string[] {
  const chave = (s: string) => s.trim().toLocaleLowerCase('pt-BR')
  const usadas = new Map<string, string>()
  for (const p of produtos) { const c = p.category?.trim(); if (c && !usadas.has(chave(c))) usadas.set(chave(c), c) }
  const abas: string[] = []
  for (const nome of lista ?? []) {
    const k = chave(nome)
    if (usadas.has(k)) { abas.push(usadas.get(k)!); usadas.delete(k) }
  }
  return [...abas, ...usadas.values()]
}

/** Foto principal + extras, sem repetir, até 4. */
export function fotosDo(p: ProdutoVitrine): string[] {
  return [...new Set([p.image_url, ...(p.site_fotos ?? [])].filter((u): u is string => !!u))].slice(0, 4)
}

/** Grupos válidos (com nome e ao menos um valor). */
export const gruposDe = (p: ProdutoVitrine): Opcao[] =>
  (Array.isArray(p.opcoes) ? p.opcoes : []).filter(g => g && g.nome && Array.isArray(g.valores) && g.valores.length > 0)

export const temOpcoes = (p: ProdutoVitrine) => gruposDe(p).length > 0

/** "M · Preto", na ordem dos grupos do produto. */
export function rotuloEscolha(p: ProdutoVitrine, e: Escolha): string {
  return gruposDe(p).map(g => e[g.nome]).filter(Boolean).join(' · ')
}

export const escolhaCompleta = (p: ProdutoVitrine, e: Escolha) => gruposDe(p).every(g => g.valores.includes(e[g.nome]))

/** Chave da linha da sacola: o mesmo produto em M e em G são duas linhas. */
export const chaveItem = (id: string, e: Escolha) => `${id}|${JSON.stringify(Object.entries(e).sort())}`

/** Linhas válidas da ficha técnica. */
export const fichaDe = (p: ProdutoVitrine): LinhaFicha[] =>
  (Array.isArray(p.ficha) ? p.ficha : []).filter(l => l && l.nome && l.valor)

/** Texto "Altura: 30 cm" (uma por linha) vira a ficha; linha sem ":" é ignorada. Até 12 linhas. */
export function fichaDoTexto(t: string): LinhaFicha[] {
  return t.split('\n').map(l => {
    const i = l.indexOf(':')
    return i > 0 ? { nome: l.slice(0, i).trim().slice(0, 30), valor: l.slice(i + 1).trim().slice(0, 80) } : null
  }).filter((l): l is LinhaFicha => !!l && !!l.nome && !!l.valor).slice(0, 12)
}

export const fichaParaTexto = (f: LinhaFicha[] | null | undefined) => (f ?? []).map(l => `${l.nome}: ${l.valor}`).join('\n')

/** "P, M, G" digitado pelo lojista vira ["P", "M", "G"] (sem repetir, até 12). */
export function valoresDoTexto(t: string): string[] {
  return [...new Set(t.split(/[,;\n]/).map(v => v.trim()).filter(Boolean))].slice(0, 12).map(v => v.slice(0, 24))
}

// ---------- banco ----------

export async function carregarCategoriasDaLoja(seller: string): Promise<string[] | null> {
  const { data, error } = await supabasePublico().rpc('loja_categorias', { p_seller: seller })
  return error || !Array.isArray(data) ? null : (data as string[])
}

export async function carregarLojaPublica(seller: string): Promise<LojaPublica | null> {
  const { data, error } = await supabasePublico().rpc('loja_publica', { p_seller: seller })
  if (error || !data) return null
  return data as LojaPublica
}

export type LojaConfig = Omit<LojaPublica, 'cor'> & { cor: string }

export async function carregarMinhaLoja(): Promise<{ config: LojaConfig | null; disponivel: boolean }> {
  const { data: u } = await supabase.auth.getUser()
  if (!u.user) return { config: null, disponivel: false }
  const { data, error } = await supabase.from('loja_config').select('*').eq('user_id', u.user.id).maybeSingle()
  if (error) return { config: null, disponivel: false } // SQL 009 ainda não rodou
  return { config: (data as LojaConfig) ?? null, disponivel: true }
}

export async function salvarMinhaLoja(c: Partial<LojaConfig>): Promise<string | null> {
  const { data: u } = await supabase.auth.getUser()
  if (!u.user) return 'sessao'
  const salvar = (dados: Partial<LojaConfig>) => supabase.from('loja_config')
    .upsert({ ...dados, user_id: u.user!.id, atualizado_em: new Date().toISOString() }, { onConflict: 'user_id' })
  let { error } = await salvar(c)
  // Antes do SQL 011 não há colunas de entrega e trocas: salva o resto
  if (error && /entrega|trocas/.test(error.message)) {
    const { entrega: _e, trocas: _t, ...resto } = c
    ;({ error } = await salvar(resto))
  }
  return error ? error.message : null
}

export async function enviarLogo(file: File): Promise<string> {
  const { data: u } = await supabase.auth.getUser()
  if (!u.user) throw new Error('sessao')
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) throw new Error('formato')
  if (file.size > 2 * 1024 * 1024) throw new Error('tamanho')
  const ext = file.type.split('/')[1].replace('jpeg', 'jpg')
  const caminho = `${u.user.id}/logo-${Date.now()}.${ext}`
  const { error } = await supabase.storage.from('product-images').upload(caminho, file, { cacheControl: '31536000', contentType: file.type })
  if (error) throw error
  return supabase.storage.from('product-images').getPublicUrl(caminho).data.publicUrl
}

export async function marcarDestaque(id: string, destaque: boolean): Promise<boolean> {
  const { error } = await supabase.from('products').update({ destaque }).eq('id', id)
  return !error
}
