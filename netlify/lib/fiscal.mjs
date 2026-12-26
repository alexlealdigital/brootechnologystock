// Ponte de nota fiscal: Focus NFe (focusnfe.com.br).
// Variável no Netlify (nunca no código): FOCUS_TOKEN = token principal da conta Broo na Focus.
//   Ele cadastra as empresas dos lojistas (API de empresas, só existe em produção).
//   Cada empresa recebe tokens próprios (homologação e produção), guardados em fiscal_tokens.
// FOCUS_PRODUCAO=1 (opcional): libera notas valendo. Sem ela, toda nota sai em homologação (teste, sem valor fiscal).
import { env, sb } from './conecta.mjs'

export const BASE_FOCUS = { producao: 'https://api.focusnfe.com.br', homologacao: 'https://homologacao.focusnfe.com.br' }
export const NOME_HOMOLOGACAO = 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL'

export const soDigitos = s => String(s ?? '').replace(/\D/g, '')
const dinheiro = n => Math.round(Number(n) * 100) / 100
const corta = (s, n) => String(s ?? '').trim().slice(0, n)

/** Chamada à Focus com o token como usuário do Basic Auth (senha em branco). `ms`: desiste depois desse tempo (lança erro). */
export async function focus(caminho, { token, ambiente = 'producao', method = 'GET', body, ms } = {}) {
  const r = await fetch(`${BASE_FOCUS[ambiente]}${caminho}`, {
    method,
    headers: {
      authorization: `Basic ${Buffer.from(`${token}:`).toString('base64')}`,
      accept: 'application/json',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    ...(ms ? { signal: AbortSignal.timeout(ms) } : {}),
  })
  const txt = await r.text()
  let dados = null
  try { dados = txt ? JSON.parse(txt) : null } catch { dados = { mensagem: txt.slice(0, 300) } }
  return { status: r.status, ok: r.ok, dados }
}

/** Primeira mensagem legível de uma resposta de erro da Focus. */
export function mensagemFocus(d) {
  if (!d || typeof d !== 'object') return ''
  const erros = Array.isArray(d.erros) ? d.erros : []
  const e = erros.find(x => x && x.mensagem)
  return corta(e?.mensagem || d.mensagem_sefaz || d.mensagem || d.codigo || '', 500)
}

// ---- Validação de documentos ----

export function cpfValido(v) {
  const d = soDigitos(v)
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false
  const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r }
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10])
}

export function cnpjValido(v) {
  const d = soDigitos(v)
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false
  const dv = n => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const s = pesos.reduce((a, p, i) => a + Number(d[i]) * p, 0)
    const r = s % 11
    return r < 2 ? 0 : 11 - r
  }
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13])
}

// ---- Empresa (cadastro na Focus) ----

const UFS = new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '))

/** Confere e limpa os dados fiscais. Devolve { dados } ou { erro } com o campo do problema. */
export function limparEmpresa(b) {
  const d = {
    cnpj: soDigitos(b.cnpj),
    razao_social: corta(b.razao_social, 120),
    nome_fantasia: corta(b.nome_fantasia, 60) || null,
    regime: [1, 2, 3, 4].includes(Number(b.regime)) ? Number(b.regime) : 4,
    inscricao_estadual: soDigitos(b.inscricao_estadual) || null,
    inscricao_municipal: corta(String(b.inscricao_municipal ?? '').replace(/[^0-9A-Za-z]/g, ''), 20) || null,
    cep: soDigitos(b.cep),
    logradouro: corta(b.logradouro, 120),
    numero: corta(b.numero, 20) || 'SN',
    complemento: corta(b.complemento, 60) || null,
    bairro: corta(b.bairro, 60),
    municipio: corta(b.municipio, 60),
    uf: corta(b.uf, 2).toUpperCase(),
    codigo_municipio: soDigitos(b.codigo_municipio) || null,
    telefone: soDigitos(b.telefone) || null,
    email: corta(b.email, 254).toLowerCase() || null,
    nfe: !!b.nfe,
    nfse: !!b.nfse,
    codigo_servico: soDigitos(b.codigo_servico) || null,
    descricao_servico: corta(b.descricao_servico, 400) || null,
  }
  if (!cnpjValido(d.cnpj)) return { erro: 'cnpj' }
  // A nota sai com os códigos do Simples (CSOSN 102): empresa no regime normal teria a nota recusada
  if (d.regime === 3) return { erro: 'regime' }
  if (d.razao_social.length < 2) return { erro: 'razao_social' }
  if (d.cep.length !== 8 || d.logradouro.length < 2 || !d.bairro || d.municipio.length < 2 || !UFS.has(d.uf)) return { erro: 'endereco' }
  if (d.codigo_municipio && d.codigo_municipio.length !== 7) return { erro: 'endereco' }
  if (d.inscricao_estadual && (d.inscricao_estadual.length < 2 || d.inscricao_estadual.length > 14)) return { erro: 'inscricao_estadual' }
  if (d.telefone && (d.telefone.length < 10 || d.telefone.length > 11)) d.telefone = null
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return { erro: 'email' }
  if (!d.nfe && !d.nfse) return { erro: 'tipos' }
  if (d.nfe && !d.inscricao_estadual) return { erro: 'inscricao_estadual' }
  if (d.nfse && (!d.codigo_municipio || !d.codigo_servico || d.codigo_servico.length !== 6)) return { erro: 'servico' }
  return { dados: d }
}

/** Corpo do cadastro/atualização da empresa na Focus. */
export function empresaParaFocus(d, { certificado, senha, producao } = {}) {
  return {
    nome: d.razao_social,
    nome_fantasia: d.nome_fantasia || d.razao_social,
    cnpj: d.cnpj,
    regime_tributario: d.regime,
    ...(d.inscricao_estadual ? { inscricao_estadual: d.inscricao_estadual } : {}),
    ...(d.inscricao_municipal ? { inscricao_municipal: d.inscricao_municipal } : {}),
    logradouro: d.logradouro,
    numero: d.numero,
    ...(d.complemento ? { complemento: d.complemento } : {}),
    bairro: d.bairro,
    cep: d.cep,
    municipio: d.municipio,
    uf: d.uf,
    ...(d.telefone ? { telefone: d.telefone } : {}),
    ...(d.email ? { email: d.email } : {}),
    habilita_nfe: d.nfe,
    habilita_nfsen_homologacao: d.nfse,
    habilita_nfsen_producao: d.nfse && !!producao,
    enviar_email_destinatario: true,
    discrimina_impostos: true,
    ...(certificado ? { arquivo_certificado_base64: certificado, senha_certificado: senha, certificado_especifico: true } : {}),
  }
}

/** Lê id, tokens e validade do certificado de uma resposta de empresa da Focus (com nomes alternativos por segurança). */
export function lerEmpresaFocus(e) {
  if (!e || typeof e !== 'object') return {}
  return {
    id: e.id ?? null,
    token_homologacao: e.token_homologacao ?? null,
    token_producao: e.token_producao ?? null,
    certificado_validade: e.certificado_valido_ate ?? e.certificado_validade ?? null,
  }
}

// ---- Nota de produto (NF-e) ----

const FORMA_PAGAMENTO = { dinheiro: '01', credito: '03', debito: '04', boleto: '15', pix: '17' }

/** Pagamento: cartão e Pix pedem o tipo de integração (2 = o pagamento não passou por um sistema integrado à nota). */
export function pagamento(forma, valor) {
  const codigo = FORMA_PAGAMENTO[forma] || '99'
  return { indicador_pagamento: 0, forma_pagamento: codigo, valor_pagamento: valor, ...(['03', '04', '17'].includes(codigo) ? { tipo_integracao: 2 } : {}) }
}

/** CFOP de venda: dentro do estado 5102; fora, 6102 para empresa e 6108 para consumidor (CPF). */
export function cfopVenda(ufEmitente, ufDestino, ehEmpresa) {
  if (!ufDestino || ufDestino === ufEmitente) return '5102'
  return ehEmpresa ? '6102' : '6108'
}

/** Reparte o frete entre os itens pelo valor de cada um; o último leva o resto dos centavos. */
export function repartirFrete(valores, frete) {
  const f = dinheiro(frete)
  if (!(f > 0) || !valores.length) return valores.map(() => 0)
  const total = valores.reduce((a, v) => a + v, 0)
  let usado = 0
  return valores.map((v, i) => {
    if (i === valores.length - 1) return dinheiro(f - usado)
    const parte = total > 0 ? dinheiro(f * v / total) : 0
    usado = dinheiro(usado + parte)
    return parte
  })
}

/** Data e hora em Brasília, no formato que a Focus aceita (ex.: 2026-12-26T15:40:00-03:00). */
export function agoraBrasilia(d = new Date()) {
  const b = new Date(d.getTime() - 3 * 3600000)
  return `${b.toISOString().slice(0, 19)}-03:00`
}

/**
 * Corpo da NF-e de uma venda da loja.
 * empresa: linha de fiscal_empresa · pedido: linha de pedidos_loja
 * produtos: { [id]: { ncm, origem } } · dest: { nome, doc, email, cep, rua, numero, complemento, bairro, cidade, uf }
 */
export function montarNfe({ empresa, pedido, produtos, dest, ambiente, agora = new Date() }) {
  const doc = soDigitos(dest.doc)
  const ehEmpresa = doc.length === 14
  const uf = corta(dest.uf, 2).toUpperCase()
  const cfop = cfopVenda(empresa.uf, uf, ehEmpresa)
  const linhas = (pedido.itens || []).map(it => ({ ...it, bruto: dinheiro(Number(it.preco) * Number(it.qtd)) }))
  const fretes = repartirFrete(linhas.map(l => l.bruto), pedido.frete || 0)
  const items = linhas.map((l, i) => {
    const p = produtos[l.id] || {}
    return {
      numero_item: i + 1,
      codigo_produto: String(l.id).replace(/-/g, '').slice(0, 20),
      descricao: corta(l.nome, 120), // o nome do pedido já traz a opção escolhida (ex.: "Caneca · Azul")
      cfop,
      codigo_ncm: p.ncm,
      unidade_comercial: 'UN',
      quantidade_comercial: Number(l.qtd),
      valor_unitario_comercial: dinheiro(l.preco),
      unidade_tributavel: 'UN',
      quantidade_tributavel: Number(l.qtd),
      valor_unitario_tributavel: dinheiro(l.preco),
      valor_bruto: l.bruto,
      ...(fretes[i] > 0 ? { valor_frete: fretes[i] } : {}),
      icms_origem: Number(p.origem ?? 0),
      icms_situacao_tributaria: '102',
      pis_situacao_tributaria: '49',
      cofins_situacao_tributaria: '49',
    }
  })
  const produtosTotal = dinheiro(linhas.reduce((a, l) => a + l.bruto, 0))
  const frete = dinheiro(fretes.reduce((a, f) => a + f, 0))
  return {
    natureza_operacao: 'Venda de mercadoria',
    data_emissao: agoraBrasilia(agora),
    tipo_documento: 1,
    finalidade_emissao: 1,
    local_destino: cfop.startsWith('6') ? 2 : 1,
    consumidor_final: 1,
    presenca_comprador: 2,
    cnpj_emitente: empresa.cnpj,
    nome_destinatario: ambiente === 'homologacao' ? NOME_HOMOLOGACAO : corta(dest.nome, 60),
    ...(ehEmpresa ? { cnpj_destinatario: doc } : { cpf_destinatario: doc }),
    indicador_inscricao_estadual_destinatario: 9,
    logradouro_destinatario: corta(dest.rua, 60),
    numero_destinatario: corta(dest.numero, 60) || 'SN',
    ...(dest.complemento ? { complemento_destinatario: corta(dest.complemento, 60) } : {}),
    bairro_destinatario: corta(dest.bairro, 60),
    municipio_destinatario: corta(dest.cidade, 60),
    uf_destinatario: uf,
    cep_destinatario: soDigitos(dest.cep),
    pais_destinatario: 'Brasil',
    ...(dest.email ? { email_destinatario: corta(dest.email, 60) } : {}),
    modalidade_frete: frete > 0 ? 0 : 9,
    ...(frete > 0 ? { valor_frete: frete } : {}),
    valor_produtos: produtosTotal,
    valor_total: dinheiro(produtosTotal + frete),
    items,
    formas_pagamento: [pagamento(pedido.forma_pagamento, dinheiro(produtosTotal + frete))],
  }
}

// ---- Nota de serviço (NFS-e Nacional) ----

export function montarNfse({ empresa, pedido, dest, descricao, ambiente, agora = new Date() }) {
  const doc = soDigitos(dest.doc)
  const data = agoraBrasilia(agora)
  return {
    data_emissao: data,
    data_competencia: data.slice(0, 10),
    codigo_municipio_emissora: Number(empresa.codigo_municipio),
    cnpj_prestador: empresa.cnpj,
    codigo_opcao_simples_nacional: empresa.regime === 4 ? '2' : empresa.regime === 3 ? '1' : '3',
    regime_especial_tributacao: '0',
    ...(doc.length === 14 ? { cnpj_tomador: doc } : { cpf_tomador: doc }),
    razao_social_tomador: ambiente === 'homologacao' ? NOME_HOMOLOGACAO : corta(dest.nome, 150),
    ...(dest.email ? { email_tomador: corta(dest.email, 80) } : {}),
    codigo_municipio_prestacao: String(empresa.codigo_municipio),
    codigo_tributacao_nacional_iss: empresa.codigo_servico,
    descricao_servico: corta(descricao || empresa.descricao_servico || 'Prestação de serviço', 1000),
    valor_servico: dinheiro(pedido.total),
    tributacao_iss: 1,
    tipo_retencao_iss: 1,
  }
}

// ---- Status ----

/** Converte a resposta de consulta da Focus no que o BrooStock guarda. */
export function lerNota(d, ambiente) {
  const s = String(d?.status || '')
  const status = s === 'autorizado' ? 'autorizada'
    : s === 'cancelado' ? 'cancelada'
    : /^erro|denegado|rejeitado/.test(s) ? 'erro'
    : 'processando'
  const url = c => (!c ? null : /^https?:\/\//.test(c) ? c : `${BASE_FOCUS[ambiente]}${c.startsWith('/') ? '' : '/'}${c}`)
  return {
    status,
    numero: d?.numero ? String(d.numero) : null,
    serie: d?.serie ? String(d.serie) : null,
    chave: d?.chave_nfe || d?.codigo_verificacao || null,
    mensagem: status === 'erro' ? mensagemFocus(d) || 'A Receita recusou a nota.' : status === 'autorizada' ? null : corta(d?.mensagem_sefaz || '', 500) || null,
    danfe_url: url(d?.caminho_danfe || d?.url_danfse || d?.caminho_pdf_nota_fiscal),
    xml_url: url(d?.caminho_xml_nota_fiscal),
  }
}

export const caminhoNota = (tipo, ref) => `/v2/${tipo === 'nfse' ? 'nfsen' : 'nfe'}/${encodeURIComponent(ref)}`

/** Consulta uma nota na Focus e grava o resultado. Devolve a linha atualizada (ou a mesma, se a Focus não responder a tempo). */
export async function atualizarNota(nota, token, ms = 6000) {
  let r
  try { r = await focus(`${caminhoNota(nota.tipo, nota.ref)}?completa=0`, { token, ambiente: nota.ambiente, ms }) } catch { return nota }
  // A Focus não conhece a nota: o envio não chegou. Depois de 3 minutos, libera o pedido para tentar de novo.
  if (r.status === 404) {
    if (Date.now() - new Date(nota.criado_em).getTime() < 3 * 60000) return nota
    const rows = await sb(`notas_fiscais?id=eq.${nota.id}&status=eq.processando`, {
      method: 'PATCH', prefer: 'return=representation',
      body: { status: 'erro', mensagem: 'A nota não chegou à Focus. Tente emitir de novo.', atualizado_em: new Date().toISOString() },
    })
    return rows?.[0] || nota
  }
  if (!r.ok) return nota
  const n = lerNota(r.dados, nota.ambiente)
  const rows = await sb(`notas_fiscais?id=eq.${nota.id}`, {
    method: 'PATCH', prefer: 'return=representation',
    body: { ...n, atualizado_em: new Date().toISOString() },
  })
  return rows?.[0] || { ...nota, ...n }
}

export async function tokenDaEmpresa(userId, ambiente) {
  const rows = await sb(`fiscal_tokens?select=token_homologacao,token_producao&user_id=eq.${userId}`)
  const t = rows?.[0]
  return t ? (ambiente === 'producao' ? t.token_producao : t.token_homologacao) : null
}

export const producaoLiberada = () => env('FOCUS_PRODUCAO') === '1'

// ---- Sugestão de NCM ----

const PARADAS = new Set('para com sem de da do das dos em kit tipo cor tam tamanho unidade un pct pacote personalizado personalizada novo nova'.split(' '))
const semAcento = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Palavras do nome do produto que valem a busca (ex.: "Caneca personalizada 300ml" → ["caneca"]). */
export function palavrasDaBusca(nome) {
  return [...new Set(semAcento(nome).split(/[^a-z]+/).filter(p => p.length >= 4 && !PARADAS.has(p)))].slice(0, 3)
}

/** Junta as listas da BrasilAPI, fica só com códigos completos (8 dígitos) e põe na frente os que aparecem em mais buscas. */
export function rankearNcm(listas, max = 4) {
  const placar = new Map()
  listas.forEach((lista, ordem) => (Array.isArray(lista) ? lista : []).forEach((n, pos) => {
    const codigo = soDigitos(n?.codigo)
    if (codigo.length !== 8) return
    const a = placar.get(codigo) || { codigo, descricao: String(n.descricao || '').replace(/^[-\s]+/, '').slice(0, 140), pontos: 0 }
    a.pontos += 100 - ordem * 10 - Math.min(pos, 50)
    placar.set(codigo, a)
  }))
  return [...placar.values()].sort((x, y) => y.pontos - x.pontos).slice(0, max).map(({ codigo, descricao }) => ({ codigo, descricao }))
}
