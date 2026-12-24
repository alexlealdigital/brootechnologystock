import { supabase } from '@/lib/supabase'

/** Ponte de entrega: como o cliente da loja virtual recebe (retirar, combinar ou envio pelo Melhor Envio). */
export type EntregaConfig = {
  retirada: boolean
  retirada_endereco: string
  combinar: boolean
  envio: boolean
  cep_origem: string
}

export const ENTREGA_VAZIA: EntregaConfig = { retirada: false, retirada_endereco: '', combinar: false, envio: false, cep_origem: '' }

export const soDigitos = (s: string) => s.replace(/\D/g, '')
export const formatarCep = (s: string) => {
  const d = soDigitos(s).slice(0, 8)
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d
}

/** null = o SQL 014 ainda não rodou (a seção fica avisando, sem quebrar a página). */
export async function minhaEntrega(): Promise<EntregaConfig | null> {
  const { data, error } = await supabase.from('loja_entrega').select('retirada,retirada_endereco,combinar,envio,cep_origem').maybeSingle()
  if (error) return null
  return data ? { ...ENTREGA_VAZIA, ...data, retirada_endereco: data.retirada_endereco ?? '', cep_origem: data.cep_origem ?? '' } : { ...ENTREGA_VAZIA }
}

export async function salvarEntrega(c: EntregaConfig): Promise<boolean> {
  const { data: u } = await supabase.auth.getUser()
  if (!u.user) return false
  const cep = soDigitos(c.cep_origem)
  const { error } = await supabase.from('loja_entrega').upsert({
    user_id: u.user.id,
    retirada: c.retirada,
    retirada_endereco: c.retirada_endereco.trim().slice(0, 160) || null,
    combinar: c.combinar,
    envio: c.envio,
    cep_origem: cep.length === 8 ? cep : null,
    atualizado_em: new Date().toISOString(),
  })
  return !error
}

export async function statusMelhorEnvio(): Promise<{ conectado: boolean; desde: string | null }> {
  const { data, error } = await supabase.rpc('conecta_me_status')
  const linha = !error && Array.isArray(data) ? data[0] : null
  return { conectado: !!linha?.conectado, desde: linha?.conectado_em ?? null }
}

/** Abre a autorização do Melhor Envio. Devolve o motivo quando não dá. */
export async function conectarMelhorEnvio(): Promise<'ok' | 'pro' | 'configuracao' | 'erro'> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) return 'erro'
  try {
    const r = await fetch('/.netlify/functions/conecta-me-inicio', { method: 'POST', headers: { authorization: `Bearer ${token}` } })
    const d = await r.json().catch(() => ({}))
    if (r.status === 403) return 'pro'
    if (r.status === 503) return 'configuracao'
    if (!r.ok || !d.url) return 'erro'
    window.location.href = d.url
    return 'ok'
  } catch {
    return 'erro'
  }
}

export async function desconectarMelhorEnvio(): Promise<boolean> {
  const { error } = await supabase.rpc('conecta_me_desconectar')
  return !error
}

// ---- Loja aberta (comprador) ----

export type OpcaoFrete = { id: number; nome: string; empresa: string; preco: number; prazo: number | null; destaque: string }
export type EntregaDaLoja = {
  configurada: boolean
  retirada?: boolean
  retiradaEndereco?: string
  combinar?: boolean
  envio?: boolean
  opcoes?: OpcaoFrete[]
  /** por que não veio cotação: 'medidas', 'cotacao', 'cep', 'conexao' */
  motivo?: string | null
}

export async function entregaDaLoja(seller: string, itens: { id: string; qtd: number }[], cep?: string): Promise<EntregaDaLoja | null> {
  try {
    const r = await fetch('/.netlify/functions/loja-frete', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seller, itens, ...(cep ? { cep: soDigitos(cep) } : {}) }),
    })
    if (!r.ok) return null
    return (await r.json()) as EntregaDaLoja
  } catch {
    return null
  }
}

export type Endereco = { cep: string; rua: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string }
export const ENDERECO_VAZIO: Endereco = { cep: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' }

/** Preenche rua, bairro, cidade e UF pelo CEP (ViaCEP, chamado do navegador do comprador). */
export async function enderecoDoCep(cep: string): Promise<Partial<Endereco> | null> {
  const d = soDigitos(cep)
  if (d.length !== 8) return null
  try {
    const r = await fetch(`https://viacep.com.br/ws/${d}/json/`)
    const j = await r.json()
    if (!r.ok || j.erro) return null
    return { rua: j.logradouro || '', bairro: j.bairro || '', cidade: j.localidade || '', uf: j.uf || '' }
  } catch {
    return null
  }
}

export type EscolhaEntrega =
  | { tipo: 'retirada' }
  | { tipo: 'combinar'; telefone: string }
  | { tipo: 'envio'; servico: number; endereco: Endereco; telefone: string }

export const prazoTexto = (dias: number | null) => (dias ? `${dias} ${dias === 1 ? 'dia útil' : 'dias úteis'}` : 'prazo a confirmar')

/** Resumo de uma entrega salva no pedido, para a lista de pedidos do lojista. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function resumoEntrega(e: any): string {
  if (!e || typeof e !== 'object') return ''
  if (e.tipo === 'retirada') return 'Retira na loja'
  if (e.tipo === 'combinar') return `Combinar no WhatsApp${e.telefone ? ` · ${e.telefone}` : ''}`
  if (e.tipo === 'envio') {
    const s = e.servico ? `${e.servico.empresa} ${e.servico.nome}`.trim() : 'Envio'
    const a = e.endereco
    return a ? `${s} · ${a.rua}, ${a.numero}${a.complemento ? ` ${a.complemento}` : ''} · ${a.bairro} · ${a.cidade}/${a.uf} · CEP ${formatarCep(a.cep)}` : s
  }
  return ''
}

// ---- Caixas da loja (P, M, G e sob medida) ----

export type Caixa = {
  id?: string
  nome: string
  altura_cm: number | string
  largura_cm: number | string
  comprimento_cm: number | string
  peso_caixa_g: number | string
}

/** Ponto de partida para quem ainda não cadastrou caixas: tamanhos comuns no mercado, que o lojista ajusta. */
export const CAIXAS_SUGERIDAS: Caixa[] = [
  { nome: 'P', altura_cm: 8, largura_cm: 11, comprimento_cm: 16, peso_caixa_g: 60 },
  { nome: 'M', altura_cm: 12, largura_cm: 20, comprimento_cm: 30, peso_caixa_g: 200 },
  { nome: 'G', altura_cm: 25, largura_cm: 30, comprimento_cm: 40, peso_caixa_g: 400 },
]

export const medidasCaixa = (c: Caixa) => `${c.comprimento_cm} × ${c.largura_cm} × ${c.altura_cm} cm`

/** null = o SQL 015 ainda não rodou. */
export async function minhasCaixas(): Promise<Caixa[] | null> {
  const { data, error } = await supabase.from('loja_caixas').select('id,nome,altura_cm,largura_cm,comprimento_cm,peso_caixa_g').order('ordem')
  if (error) return null
  return (data ?? []) as Caixa[]
}

const num = (v: number | string) => Number(String(v).replace(',', '.'))

/** Confere uma caixa; devolve a mensagem do problema ou null se está tudo certo. */
export function problemaCaixa(c: Caixa): string | null {
  if (!c.nome.trim()) return 'Dê um nome a cada caixa (ex: P, M, G).'
  const d = [num(c.altura_cm), num(c.largura_cm), num(c.comprimento_cm)]
  if (d.some(v => !(v > 0) || v > 100)) return `Caixa ${c.nome}: cada medida vai de 1 a 100 cm.`
  const p = num(c.peso_caixa_g)
  if (!(p >= 0) || p > 5000) return `Caixa ${c.nome}: o peso da caixa vazia vai de 0 a 5.000 g.`
  return null
}

/** Grava a lista inteira: atualiza as que já existem, cria as novas e apaga as que saíram. */
export async function salvarCaixas(lista: Caixa[]): Promise<boolean> {
  const { data: u } = await supabase.auth.getUser()
  if (!u.user) return false
  const atuais = await minhasCaixas()
  if (atuais === null) return false
  const ficam = new Set(lista.filter(c => c.id).map(c => c.id))
  const sair = atuais.filter(c => c.id && !ficam.has(c.id)).map(c => c.id as string)
  if (sair.length) {
    const { error } = await supabase.from('loja_caixas').delete().in('id', sair)
    if (error) return false
  }
  const linhas = lista.map((c, i) => ({
    ...(c.id ? { id: c.id } : {}),
    user_id: u.user!.id,
    nome: c.nome.trim().slice(0, 20),
    altura_cm: num(c.altura_cm), largura_cm: num(c.largura_cm), comprimento_cm: num(c.comprimento_cm),
    peso_caixa_g: Math.round(num(c.peso_caixa_g) || 0),
    ordem: i,
  }))
  const novas = linhas.filter(l => !('id' in l))
  const velhas = linhas.filter(l => 'id' in l)
  if (velhas.length) { const { error } = await supabase.from('loja_caixas').upsert(velhas); if (error) return false }
  if (novas.length) { const { error } = await supabase.from('loja_caixas').insert(novas); if (error) return false }
  return true
}
