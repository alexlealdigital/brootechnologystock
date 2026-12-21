// Começa a conexão do Mercado Pago do lojista (OAuth). O app chama com a sessão do usuário.
import { env, json, faltando, usuarioDaSessao, temPro, assinar, redirectUri } from '../lib/conecta.mjs'

export default async (req) => {
  if (req.method !== 'POST') return json(405, { erro: 'metodo' })
  const falta = faltando(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'MP_CLIENT_ID', 'MP_CLIENT_SECRET', 'SITE_URL', 'CONECTA_SEGREDO'])
  if (falta.length) { console.error('[conecta] variáveis ausentes:', falta.join(', ')); return json(503, { erro: 'configuracao' }) }
  const u = await usuarioDaSessao(req)
  if (!u) return json(401, { erro: 'sessao' })
  if (!(await temPro(u.email))) return json(403, { erro: 'pro' })
  const url = new URL('https://auth.mercadopago.com.br/authorization')
  url.searchParams.set('client_id', env('MP_CLIENT_ID'))
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('platform_id', 'mp')
  url.searchParams.set('state', assinar({ uid: u.id }))
  url.searchParams.set('redirect_uri', redirectUri())
  return json(200, { url: url.toString() })
}
