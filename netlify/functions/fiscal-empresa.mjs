// Cadastra ou atualiza a empresa do lojista na Focus NFe e guarda os dados fiscais e os tokens.
// Também troca o ambiente (teste ↔ valendo), quando FOCUS_PRODUCAO=1 estiver no Netlify.
// O certificado e a senha passam direto para a Focus: o BrooStock não guarda nenhum dos dois.
import { json, faltando, usuarioDaSessao, temPro, sb } from '../lib/conecta.mjs'
import { focus, limparEmpresa, empresaParaFocus, lerEmpresaFocus, mensagemFocus, producaoLiberada } from '../lib/fiscal.mjs'

async function buscarPorCnpj(token, cnpj) {
  const r = await focus(`/v2/empresas?cnpj=${cnpj}`, { token })
  const lista = Array.isArray(r.dados) ? r.dados : []
  return lista.find(e => String(e.cnpj || '').replace(/\D/g, '') === cnpj) || null
}

export default async (req) => {
  if (req.method !== 'POST') return json(405, { erro: 'metodo' })
  const falta = faltando(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'FOCUS_TOKEN'])
  if (falta.length) { console.error('[fiscal] variáveis ausentes:', falta.join(', ')); return json(503, { erro: 'configuracao' }) }
  const u = await usuarioDaSessao(req)
  if (!u) return json(401, { erro: 'sessao' })
  if (!(await temPro(u.email))) return json(403, { erro: 'pro' })

  let b
  try { b = await req.json() } catch { return json(400, { erro: 'corpo' }) }
  const principal = process.env.FOCUS_TOKEN
  const atual = (await sb(`fiscal_empresa?select=*&user_id=eq.${u.id}`))?.[0] || null

  // Troca de ambiente
  if (b.acao === 'ambiente') {
    if (!atual) return json(409, { erro: 'empresa' })
    const amb = b.ambiente === 'producao' ? 'producao' : 'homologacao'
    if (amb === 'producao' && !producaoLiberada()) return json(409, { erro: 'producao' })
    if (atual.nfse && atual.focus_id) {
      const r = await focus(`/v2/empresas/${atual.focus_id}`, { token: principal, method: 'PUT', body: { habilita_nfsen_producao: amb === 'producao' } })
      if (!r.ok) return json(422, { erro: 'focus', mensagem: mensagemFocus(r.dados) })
    }
    await sb(`fiscal_empresa?user_id=eq.${u.id}`, { method: 'PATCH', body: { ambiente: amb, atualizado_em: new Date().toISOString() } })
    return json(200, { ok: true, ambiente: amb })
  }

  const limpo = limparEmpresa(b.dados || {})
  if (limpo.erro) return json(400, { erro: limpo.erro })
  const d = limpo.dados
  const certificado = typeof b.certificado === 'string' ? b.certificado.replace(/^data:[^,]*,/, '').trim() : ''
  const senha = typeof b.senha === 'string' ? b.senha : ''
  if (certificado && (certificado.length > 80000 || !/^[A-Za-z0-9+/=\s]+$/.test(certificado))) return json(400, { erro: 'certificado' })
  if (certificado && (!senha || senha.length > 100)) return json(400, { erro: 'senha' })
  if (atual && atual.cnpj !== d.cnpj && !certificado) return json(400, { erro: 'certificado' })

  // Um CNPJ pertence a uma conta só: ninguém assume a empresa (e os tokens) de outro lojista
  const deOutro = await sb(`fiscal_empresa?select=user_id&cnpj=eq.${d.cnpj}&user_id=neq.${u.id}`)
  if (deOutro?.length) return json(409, { erro: 'cnpj_outra_conta' })

  let focusId = atual && atual.cnpj === d.cnpj ? atual.focus_id : null
  if (!focusId && !certificado) return json(400, { erro: 'certificado' })
  const corpo = empresaParaFocus(d, { certificado, senha, producao: atual?.ambiente === 'producao' })

  let r = focusId
    ? await focus(`/v2/empresas/${focusId}`, { token: principal, method: 'PUT', body: corpo })
    : await focus('/v2/empresas', { token: principal, method: 'POST', body: corpo })

  // CNPJ que já estava na conta da Broo (ex.: lojista refez o cadastro): atualiza o existente.
  if (!r.ok && !focusId && /j[áa].{0,20}(cadastr|exist)/i.test(mensagemFocus(r.dados))) {
    const existente = await buscarPorCnpj(principal, d.cnpj)
    if (existente?.id) {
      focusId = existente.id
      r = await focus(`/v2/empresas/${focusId}`, { token: principal, method: 'PUT', body: corpo })
    }
  }
  if (!r.ok) {
    console.error('[fiscal] empresa recusada', r.status, mensagemFocus(r.dados))
    return json(422, { erro: 'focus', mensagem: mensagemFocus(r.dados) || 'A Focus recusou o cadastro.' })
  }

  let emp = lerEmpresaFocus(r.dados)
  if (!emp.id) emp.id = focusId
  if (emp.id && (!emp.token_homologacao || !emp.token_producao)) {
    const c = await focus(`/v2/empresas/${emp.id}`, { token: principal })
    if (c.ok) emp = { ...emp, ...Object.fromEntries(Object.entries(lerEmpresaFocus(c.dados)).filter(([, v]) => v)) }
  }
  if (!emp.id) return json(502, { erro: 'focus', mensagem: 'A Focus não devolveu o cadastro. Tente de novo.' })

  const agora = new Date().toISOString()
  await sb('fiscal_empresa?on_conflict=user_id', {
    method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
    body: [{
      user_id: u.id, ...d, focus_id: emp.id,
      certificado_validade: emp.certificado_validade || atual?.certificado_validade || null,
      atualizado_em: agora,
    }],
  })
  if (emp.token_homologacao || emp.token_producao) {
    await sb('fiscal_tokens?on_conflict=user_id', {
      method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
      body: [{ user_id: u.id, token_homologacao: emp.token_homologacao, token_producao: emp.token_producao, atualizado_em: agora }],
    })
  }
  return json(200, { ok: true, certificado_validade: emp.certificado_validade || null, tokens: !!emp.token_homologacao })
}
