// Emite a nota de um pedido pago da loja (NF-e de produto ou NFS-e Nacional de serviço).
// O app manda o destinatário e o NCM confirmado de cada produto; o resto sai do pedido e do cadastro fiscal.
import { json, faltando, usuarioDaSessao, temPro, sb, UUID } from '../lib/conecta.mjs'
import {
  focus, montarNfe, montarNfse, lerNota, mensagemFocus, atualizarNota, tokenDaEmpresa, producaoLiberada,
  cpfValido, cnpjValido, soDigitos,
} from '../lib/fiscal.mjs'

// A função do Netlify tem tempo contado: desiste da Focus antes, para sempre responder ao app.
// A nota fica "processando" e o app confere depois pela mesma referência.
const LIMITE_ENVIO = 5000
const LIMITE_CONSULTA = 2000
const espera = ms => new Promise(r => setTimeout(r, ms))

export default async (req) => {
  const inicio = Date.now()
  if (req.method !== 'POST') return json(405, { erro: 'metodo' })
  const falta = faltando(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'FOCUS_TOKEN'])
  if (falta.length) { console.error('[fiscal] variáveis ausentes:', falta.join(', ')); return json(503, { erro: 'configuracao' }) }
  const u = await usuarioDaSessao(req)
  if (!u) return json(401, { erro: 'sessao' })
  if (!(await temPro(u.email))) return json(403, { erro: 'pro' })

  let b
  try { b = await req.json() } catch { return json(400, { erro: 'corpo' }) }
  const pedidoId = String(b.pedido_id || '')
  const tipo = b.tipo === 'nfse' ? 'nfse' : 'nfe'
  if (!UUID.test(pedidoId)) return json(400, { erro: 'pedido' })

  const empresa = (await sb(`fiscal_empresa?select=*&user_id=eq.${u.id}`))?.[0]
  if (!empresa) return json(409, { erro: 'empresa' })
  if ((tipo === 'nfe' && !empresa.nfe) || (tipo === 'nfse' && !empresa.nfse)) return json(409, { erro: 'tipo' })

  const pedido = (await sb(`pedidos_loja?select=id,status,itens,total,frete,forma_pagamento&id=eq.${pedidoId}&user_id=eq.${u.id}`))?.[0]
  if (!pedido) return json(404, { erro: 'pedido' })
  if (pedido.status !== 'pago') return json(409, { erro: 'nao_pago' })

  const ambiente = empresa.ambiente === 'producao' && producaoLiberada() ? 'producao' : 'homologacao'

  // Já existe nota viva neste ambiente: devolve a mesma (dois toques não geram duas notas).
  // Uma nota de teste não impede a nota valendo do mesmo pedido.
  const vivaQ = `notas_fiscais?select=*&pedido_id=eq.${pedidoId}&ambiente=eq.${ambiente}&status=in.(processando,autorizada)`
  const viva = (await sb(vivaQ))?.[0]
  if (viva) return json(200, { nota: viva })
  if (ambiente === 'producao') {
    const usadas = await sb('rpc/fiscal_notas_mes', { method: 'POST', body: { p_user: u.id } })
    if (Number(usadas) >= empresa.limite_mes) return json(402, { erro: 'limite', limite: empresa.limite_mes })
  }

  // Destinatário
  const d = b.dest || {}
  const doc = soDigitos(d.doc)
  const dest = {
    nome: String(d.nome || '').trim().slice(0, 120), doc, email: String(d.email || '').trim().slice(0, 80),
    cep: soDigitos(d.cep), rua: String(d.rua || '').trim(), numero: String(d.numero || '').trim(), complemento: String(d.complemento || '').trim(),
    bairro: String(d.bairro || '').trim(), cidade: String(d.cidade || '').trim(), uf: String(d.uf || '').trim().toUpperCase(),
  }
  if (dest.nome.length < 2) return json(400, { erro: 'dest_nome' })
  if (!(doc.length === 11 ? cpfValido(doc) : cnpjValido(doc))) return json(400, { erro: 'dest_doc' })
  if (dest.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dest.email)) dest.email = ''
  if (tipo === 'nfe' && (dest.cep.length !== 8 || !dest.rua || !dest.bairro || !dest.cidade || !/^[A-Z]{2}$/.test(dest.uf))) return json(400, { erro: 'dest_endereco' })

  const token = await tokenDaEmpresa(u.id, ambiente)
  if (!token) return json(409, { erro: 'empresa' })

  let corpo
  if (tipo === 'nfe') {
    const itens = Array.isArray(pedido.itens) ? pedido.itens : []
    const ids = [...new Set(itens.map(i => String(i.id)).filter(id => UUID.test(id)))]
    if (!ids.length) return json(400, { erro: 'itens' })
    // NCM confirmado agora fica salvo no produto: na próxima nota já vem preenchido
    const ncms = b.ncms && typeof b.ncms === 'object' ? b.ncms : {}
    for (const id of ids) {
      const ncm = soDigitos(ncms[id])
      if (ncm.length === 8) await sb(`products?id=eq.${id}&user_id=eq.${u.id}`, { method: 'PATCH', body: { ncm } })
    }
    const rows = await sb(`products?select=id,ncm,origem&user_id=eq.${u.id}&id=in.(${ids.join(',')})`)
    const produtos = Object.fromEntries((rows || []).map(p => [p.id, p]))
    const semNcm = itens.find(i => !produtos[i.id]?.ncm)
    if (semNcm) return json(400, { erro: 'ncm', produto: semNcm.nome })
    corpo = montarNfe({ empresa, pedido, produtos, dest, ambiente })
  } else {
    corpo = montarNfse({ empresa, pedido, dest, descricao: String(b.descricao || '').slice(0, 1000), ambiente })
  }

  const ref = `bs-${pedidoId.slice(0, 8)}-${Date.now().toString(36)}`
  let nota
  try {
    nota = (await sb('notas_fiscais', {
      method: 'POST', prefer: 'return=representation',
      body: [{ user_id: u.id, pedido_id: pedidoId, tipo, ambiente, ref, status: 'processando', valor: pedido.total, destinatario: dest.nome }],
    }))?.[0]
  } catch (e) {
    // Outro toque criou a nota ao mesmo tempo
    const outra = (await sb(vivaQ))?.[0]
    if (outra) return json(200, { nota: outra })
    throw e
  }

  let r
  try {
    r = await focus(`/v2/${tipo === 'nfse' ? 'nfsen' : 'nfe'}?ref=${ref}`, { token, ambiente, method: 'POST', body: corpo, ms: LIMITE_ENVIO })
  } catch (e) {
    console.error('[fiscal] sem resposta no envio', e.message)
    r = { status: 0, ok: false, dados: null }
  }
  // Rede caiu, demorou demais ou a Focus respondeu 5xx: a nota pode ter entrado mesmo assim. Pergunta pela mesma referência
  // em vez de marcar erro, para um novo toque não gerar nota duplicada.
  if (r.status === 0 || r.status >= 500) {
    await espera(1500)
    nota = await atualizarNota(nota, token, LIMITE_CONSULTA)
    return json(200, { nota })
  }
  if (!r.ok) {
    const mensagem = mensagemFocus(r.dados) || 'A nota foi recusada.'
    console.error('[fiscal] emissão recusada', r.status, mensagem)
    const rows = await sb(`notas_fiscais?id=eq.${nota.id}`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'erro', mensagem, atualizado_em: new Date().toISOString() } })
    return json(200, { nota: rows?.[0] || { ...nota, status: 'erro', mensagem } })
  }

  // Resposta já autorizada (emissão síncrona) ou na fila: confere até duas vezes antes de devolver, se ainda houver tempo
  if (r.status === 201 && r.dados?.status) {
    const n = lerNota(r.dados, ambiente)
    const rows = await sb(`notas_fiscais?id=eq.${nota.id}`, { method: 'PATCH', prefer: 'return=representation', body: { ...n, atualizado_em: new Date().toISOString() } })
    nota = rows?.[0] || nota
  }
  for (let i = 0; i < 2 && nota.status === 'processando' && Date.now() - inicio < 5000; i++) {
    await espera(1500)
    nota = await atualizarNota(nota, token, LIMITE_CONSULTA)
  }
  return json(200, { nota })
}
