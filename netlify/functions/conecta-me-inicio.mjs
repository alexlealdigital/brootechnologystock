// Começa a conexão do Melhor Envio do lojista (OAuth). O app chama com a sessão do usuário.
import { json, faltando, usuarioDaSessao, temPro, assinar } from '../lib/conecta.mjs'
import { urlAutorizacao } from '../lib/envio.mjs'

export default async (req) => {
  if (req.method !== 'POST') return json(405, { erro: 'metodo' })
  const falta = faltando(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'ME_CLIENT_ID', 'ME_CLIENT_SECRET', 'SITE_URL', 'CONECTA_SEGREDO'])
  if (falta.length) { console.error('[envio] variáveis ausentes:', falta.join(', ')); return json(503, { erro: 'configuracao' }) }
  const u = await usuarioDaSessao(req)
  if (!u) return json(401, { erro: 'sessao' })
  if (!(await temPro(u.email))) return json(403, { erro: 'pro' })
  return json(200, { url: urlAutorizacao(assinar({ uid: u.id, me: 1 })) })
}
