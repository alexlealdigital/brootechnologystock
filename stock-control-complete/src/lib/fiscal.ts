import { supabase } from '@/lib/supabase'

/** Ponte de nota fiscal (Focus NFe): cadastro fiscal da loja, emissão e acompanhamento das notas. */

export type EmpresaFiscal = {
  cnpj: string
  razao_social: string
  nome_fantasia: string
  regime: number
  inscricao_estadual: string
  inscricao_municipal: string
  cep: string
  logradouro: string
  numero: string
  complemento: string
  bairro: string
  municipio: string
  uf: string
  codigo_municipio: string
  telefone: string
  email: string
  nfe: boolean
  nfse: boolean
  codigo_servico: string
  descricao_servico: string
}

export type EmpresaSalva = EmpresaFiscal & { focus_id: number | null; certificado_validade: string | null; ambiente: 'homologacao' | 'producao' }

export const EMPRESA_VAZIA: EmpresaFiscal = {
  cnpj: '', razao_social: '', nome_fantasia: '', regime: 4, inscricao_estadual: '', inscricao_municipal: '', cep: '', logradouro: '', numero: '',
  complemento: '', bairro: '', municipio: '', uf: '', codigo_municipio: '', telefone: '', email: '', nfe: true, nfse: false, codigo_servico: '', descricao_servico: '',
}

export type Nota = {
  id: string
  pedido_id: string | null
  tipo: 'nfe' | 'nfse'
  ambiente: 'homologacao' | 'producao'
  status: 'processando' | 'autorizada' | 'erro' | 'cancelada'
  numero: string | null
  mensagem: string | null
  danfe_url: string | null
  valor: number
  destinatario: string | null
  criado_em: string
}

export const soDigitos = (s: string) => String(s ?? '').replace(/\D/g, '')

export function formatarDoc(s: string) {
  const d = soDigitos(s).slice(0, 14)
  if (d.length <= 11) return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2')
  return d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d{1,2})$/, '$1-$2')
}

export function cpfValido(v: string) {
  const d = soDigitos(v)
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r }
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10])
}

export function cnpjValido(v: string) {
  const d = soDigitos(v)
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false
  const dv = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const r = pesos.reduce((a, p, i) => a + Number(d[i]) * p, 0) % 11
    return r < 2 ? 0 : 11 - r
  }
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13])
}

export const docValido = (v: string) => (soDigitos(v).length === 14 ? cnpjValido(v) : cpfValido(v))

// ---- Preenchimento automático (dados públicos) ----

/** Dados do CNPJ na Receita (BrasilAPI): razão social, endereço, município e se é MEI. */
export async function dadosDoCnpj(cnpj: string): Promise<Partial<EmpresaFiscal> | null> {
  const d = soDigitos(cnpj)
  if (!cnpjValido(d)) return null
  try {
    const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${d}`)
    if (!r.ok) return null
    const j = await r.json()
    const tel = soDigitos(j.ddd_telefone_1 || '')
    return {
      razao_social: String(j.razao_social || '').slice(0, 120),
      nome_fantasia: String(j.nome_fantasia || '').slice(0, 60),
      regime: j.opcao_pelo_mei ? 4 : j.opcao_pelo_simples ? 1 : 3,
      cep: soDigitos(j.cep || ''),
      logradouro: [j.descricao_tipo_de_logradouro, j.logradouro].filter(Boolean).join(' ').slice(0, 120),
      numero: String(j.numero || ''),
      complemento: String(j.complemento || '').slice(0, 60),
      bairro: String(j.bairro || '').slice(0, 60),
      municipio: String(j.municipio || '').slice(0, 60),
      uf: String(j.uf || ''),
      codigo_municipio: j.codigo_municipio_ibge ? String(j.codigo_municipio_ibge) : '',
      telefone: tel.length >= 10 ? tel : '',
      email: String(j.email || '').toLowerCase(),
    }
  } catch {
    return null
  }
}

export type EnderecoCep = { rua: string; bairro: string; cidade: string; uf: string; ibge: string }

export async function enderecoDoCepFiscal(cep: string): Promise<EnderecoCep | null> {
  const d = soDigitos(cep)
  if (d.length !== 8) return null
  try {
    const r = await fetch(`https://viacep.com.br/ws/${d}/json/`)
    const j = await r.json()
    if (!r.ok || j.erro) return null
    return { rua: j.logradouro || '', bairro: j.bairro || '', cidade: j.localidade || '', uf: j.uf || '', ibge: j.ibge || '' }
  } catch {
    return null
  }
}

// ---- Chamadas ao servidor ----

async function chamar(funcao: string, corpo: unknown): Promise<{ status: number; d: Record<string, any> }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) return { status: 401, d: { erro: 'sessao' } }
  try {
    const r = await fetch(`/.netlify/functions/${funcao}`, {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(corpo),
    })
    return { status: r.status, d: await r.json().catch(() => ({})) }
  } catch {
    return { status: 0, d: { erro: 'rede' } }
  }
}

/** null = o SQL 016 ainda não rodou. */
export async function minhaEmpresaFiscal(): Promise<EmpresaSalva | null | 'indisponivel'> {
  const { data, error } = await supabase.from('fiscal_empresa').select('*').maybeSingle()
  if (error) return 'indisponivel'
  if (!data) return null
  const vazio = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v ?? ''])) as unknown as EmpresaSalva
  return { ...EMPRESA_VAZIA, ...vazio, focus_id: data.focus_id ?? null, certificado_validade: data.certificado_validade ?? null }
}

export async function resumoFiscal(): Promise<{ notas: number; limite: number } | null> {
  const { data, error } = await supabase.rpc('fiscal_resumo')
  const l = !error && Array.isArray(data) ? data[0] : null
  return l ? { notas: Number(l.notas_mes) || 0, limite: Number(l.limite_mes) || 0 } : null
}

const MSG_EMPRESA: Record<string, string> = {
  cnpj: 'Confira o CNPJ.',
  regime: 'Por enquanto, a nota do BrooStock é para MEI e Simples Nacional.',
  cnpj_outra_conta: 'Esse CNPJ já está ligado em outra conta do BrooStock. Fale com o suporte se a empresa é sua.',
  razao_social: 'Informe a razão social.',
  endereco: 'Confira o endereço da empresa (CEP, rua, bairro, cidade e UF).',
  inscricao_estadual: 'Para nota de produto, informe a inscrição estadual da empresa.',
  email: 'Confira o e-mail.',
  tipos: 'Escolha produto, serviço ou os dois.',
  servico: 'Para nota de serviço, informe o código do serviço (6 números) e confira o CEP da empresa.',
  certificado: 'Envie o certificado digital A1 (arquivo .pfx ou .p12).',
  senha: 'Digite a senha do certificado.',
  pro: 'A nota fiscal faz parte do plano Pro.',
  configuracao: 'A nota fiscal está em manutenção. Tente de novo mais tarde.',
  rede: 'Sem conexão. Tente de novo.',
}

export async function salvarEmpresaFiscal(dados: EmpresaFiscal, arquivo: File | null, senha: string): Promise<{ ok: boolean; mensagem?: string }> {
  let certificado: string | undefined
  if (arquivo) {
    if (arquivo.size > 60000) return { ok: false, mensagem: 'Esse arquivo é grande demais para um certificado A1. Confira se é o .pfx certo.' }
    const buf = new Uint8Array(await arquivo.arrayBuffer())
    let bin = ''
    buf.forEach(b => { bin += String.fromCharCode(b) })
    certificado = btoa(bin)
  }
  const { status, d } = await chamar('fiscal-empresa', { dados, ...(certificado ? { certificado, senha } : {}) })
  if (status === 200 && d.ok) return { ok: true }
  if (d.erro === 'focus') return { ok: false, mensagem: traduzirFocus(d.mensagem) }
  return { ok: false, mensagem: MSG_EMPRESA[d.erro] || 'Não deu para salvar agora. Tente de novo.' }
}

export async function trocarAmbiente(ambiente: 'homologacao' | 'producao'): Promise<{ ok: boolean; mensagem?: string }> {
  const { status, d } = await chamar('fiscal-empresa', { acao: 'ambiente', ambiente })
  if (status === 200) return { ok: true }
  if (d.erro === 'producao') return { ok: false, mensagem: 'As notas valendo ainda estão sendo liberadas. Continue testando por enquanto.' }
  return { ok: false, mensagem: d.mensagem || 'Não deu para trocar agora.' }
}

/** Mensagens da Focus/Receita mais comuns, em português simples. */
export function traduzirFocus(m?: string): string {
  const t = String(m || '')
  if (/senha/i.test(t) && /certificad/i.test(t)) return 'A senha do certificado não confere. Digite de novo.'
  if (/certificad/i.test(t) && /(venc|expir)/i.test(t)) return 'Esse certificado está vencido. Renove o A1 e envie o novo.'
  if (/certificad/i.test(t) && /cnpj/i.test(t)) return 'O certificado é de outro CNPJ. Envie o certificado desta empresa.'
  return t || 'A Focus recusou. Confira os dados e tente de novo.'
}

export type Destinatario = { nome: string; doc: string; email: string; cep: string; rua: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string }

const MSG_EMITIR: Record<string, string> = {
  empresa: 'Cadastre os dados fiscais da loja antes de emitir.',
  tipo: 'Esse tipo de nota não está ligado no seu cadastro fiscal.',
  nao_pago: 'Só dá para emitir nota de pedido pago.',
  dest_nome: 'Informe o nome do cliente.',
  dest_doc: 'Confira o CPF ou CNPJ do cliente.',
  dest_endereco: 'Para nota de produto, informe o endereço do cliente (CEP, rua, bairro, cidade e UF).',
  ncm: 'Falta o NCM de um produto.',
  limite: 'Você chegou ao limite de notas do mês no seu plano.',
  pro: 'A nota fiscal faz parte do plano Pro.',
  configuracao: 'A nota fiscal está em manutenção. Tente de novo mais tarde.',
  rede: 'Sem conexão. Tente de novo.',
}

export async function emitirNota(p: { pedido_id: string; tipo: 'nfe' | 'nfse'; dest: Destinatario; ncms: Record<string, string>; descricao?: string }):
  Promise<{ nota?: Nota; mensagem?: string }> {
  const { status, d } = await chamar('fiscal-emitir', p)
  if (status === 200 && d.nota) return { nota: d.nota as Nota }
  if (d.erro === 'ncm' && d.produto) return { mensagem: `Falta o NCM de "${d.produto}".` }
  return { mensagem: MSG_EMITIR[d.erro] || 'Não deu para emitir agora. Tente de novo.' }
}

export async function consultarNota(id: string): Promise<Nota | null> {
  const { status, d } = await chamar('fiscal-consultar', { nota_id: id })
  return status === 200 && d.nota ? (d.nota as Nota) : null
}

/** 'limite' = passou das buscas por hora; lista vazia = nada encontrado pelo nome. */
export async function sugerirNcm(texto: string): Promise<{ codigo: string; descricao: string }[] | 'limite'> {
  const { status, d } = await chamar('fiscal-ncm', { texto })
  if (status === 429) return 'limite'
  return status === 200 && Array.isArray(d.sugestoes) ? d.sugestoes : []
}

/**
 * Nota que representa o pedido (lista da mais antiga para a mais nova).
 * Valendo: só notas valendo. Teste: a nota valendo viva vem antes, para um teste nunca escondê-la.
 */
export function notaDoPedido(notas: Nota[], ambiente: Nota['ambiente']): Nota | undefined {
  const ultima = (a: Nota['ambiente']) => notas.filter(n => n.ambiente === a).pop()
  const valendo = ultima('producao')
  if (ambiente === 'producao') return valendo
  return valendo?.status === 'autorizada' || valendo?.status === 'processando' ? valendo : ultima('homologacao')
}

export async function notasDosPedidos(ids: string[], ambiente: Nota['ambiente']): Promise<Record<string, Nota>> {
  if (!ids.length) return {}
  const { data, error } = await supabase.from('notas_fiscais')
    .select('id,pedido_id,tipo,ambiente,status,numero,mensagem,danfe_url,valor,destinatario,criado_em')
    .in('pedido_id', ids).order('criado_em', { ascending: true })
  if (error || !data) return {}
  const mapa: Record<string, Nota> = {}
  for (const id of ids) {
    const n = notaDoPedido((data as Nota[]).filter(x => x.pedido_id === id), ambiente)
    if (n) mapa[id] = n
  }
  return mapa
}

export const formatarNcm = (s: string) => {
  const d = soDigitos(s).slice(0, 8)
  return d.length > 6 ? `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6)}` : d.length > 4 ? `${d.slice(0, 4)}.${d.slice(4)}` : d
}

export function textoWhatsappNota(n: Nota, loja: string): string {
  const tipo = n.tipo === 'nfse' ? 'nota fiscal de serviço' : 'nota fiscal'
  return `Olá! Segue a ${tipo}${n.numero ? ` nº ${n.numero}` : ''} da sua compra${loja ? ` na ${loja}` : ''}: ${n.danfe_url ?? ''}`
}
