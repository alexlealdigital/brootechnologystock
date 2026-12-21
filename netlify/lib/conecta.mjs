// Funções do Conecta (loja virtual): utilitários comuns.
// Variáveis no Netlify (nunca no código):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  → Supabase do BrooStock (só no servidor)
//   MP_CLIENT_ID, MP_CLIENT_SECRET           → aplicação Mercado Pago da Broo (OAuth)
//   SITE_URL                                 → ex.: https://brootechstock.netlify.app
//   CONECTA_SEGREDO                          → texto aleatório longo, assina o "state" do OAuth
//   CONECTA_LIBERADOS (opcional)             → e-mails liberados para testar antes do Pro existir
//   CONECTA_COMISSAO_PCT (opcional, padrão 0)→ comissão da plataforma por venda, em %
import crypto from 'node:crypto'

export const env = k => process.env[k] || ''
const SB = () => env('SUPABASE_URL').replace(/\/$/, '')
const KEY = () => env('SUPABASE_SERVICE_ROLE_KEY')

export function json(status, body, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } })
}

export function faltando(nomes) {
  return nomes.filter(n => !env(n))
}

export async function sb(path, { method = 'GET', body, prefer } = {}) {
  const r = await fetch(`${SB()}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: KEY(), authorization: `Bearer ${KEY()}`, 'content-type': 'application/json',
      ...(prefer ? { prefer } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const txt = await r.text()
  const data = txt ? JSON.parse(txt) : null
  if (!r.ok) throw new Error(`supabase ${r.status}: ${txt.slice(0, 300)}`)
  return data
}

/** Usuário dono do token de sessão do app (Authorization: Bearer <jwt>). */
export async function usuarioDaSessao(req) {
  const h = req.headers.get('authorization') || ''
  if (!h.toLowerCase().startsWith('bearer ')) return null
  const r = await fetch(`${SB()}/auth/v1/user`, { headers: { apikey: KEY(), authorization: h } })
  if (!r.ok) return null
  const u = await r.json()
  return u && u.id ? { id: u.id, email: String(u.email || '').toLowerCase() } : null
}

/** Pro ativo (plano com "pro" e não vencido) ou e-mail liberado para teste. */
export async function temPro(email) {
  const liberados = env('CONECTA_LIBERADOS').toLowerCase().split(/[,;\s]+/).filter(Boolean)
  if (liberados.includes(email)) return true
  const rows = await sb(`licenses?select=plano,ativa,expira_em&email=eq.${encodeURIComponent(email)}`)
  const l = rows && rows[0]
  if (!l || !l.ativa || !/pro/i.test(String(l.plano || ''))) return false
  return !l.expira_em || new Date(l.expira_em) > new Date()
}

// "state" do OAuth assinado: impede que alguém conecte a conta MP de outra pessoa.
export function assinar(dados, minutos = 15) {
  const corpo = Buffer.from(JSON.stringify({ ...dados, exp: Date.now() + minutos * 60000 })).toString('base64url')
  const sig = crypto.createHmac('sha256', env('CONECTA_SEGREDO')).update(corpo).digest('base64url')
  return `${corpo}.${sig}`
}
export function verificar(state) {
  const [corpo, sig] = String(state || '').split('.')
  if (!corpo || !sig) return null
  const esperado = crypto.createHmac('sha256', env('CONECTA_SEGREDO')).update(corpo).digest('base64url')
  const a = Buffer.from(sig), b = Buffer.from(esperado)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  const d = JSON.parse(Buffer.from(corpo, 'base64url').toString())
  return d.exp > Date.now() ? d : null
}

export const redirectUri = () => `${env('SITE_URL').replace(/\/$/, '')}/.netlify/functions/conecta-mp-retorno`

async function trocarToken(params) {
  const r = await fetch('https://api.mercadopago.com/oauth/token', {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ client_id: env('MP_CLIENT_ID'), client_secret: env('MP_CLIENT_SECRET'), ...params }),
  })
  const d = await r.json().catch(() => ({}))
  if (!r.ok || !d.access_token) throw new Error(`oauth ${r.status}: ${d.message || d.error || 'sem token'}`)
  return d
}

export async function salvarToken(userId, d) {
  await sb('conecta_mp?on_conflict=user_id', {
    method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
    body: [{
      user_id: userId, mp_user_id: d.user_id ?? null, access_token: d.access_token,
      refresh_token: d.refresh_token ?? null, public_key: d.public_key ?? null,
      expira_em: d.expires_in ? new Date(Date.now() + d.expires_in * 1000).toISOString() : null,
      atualizado_em: new Date().toISOString(),
    }],
  })
}

export async function conectarComCodigo(userId, code) {
  const d = await trocarToken({ grant_type: 'authorization_code', code, redirect_uri: redirectUri() })
  await salvarToken(userId, d)
}

/** Token do Mercado Pago do lojista, renovado se estiver perto de vencer. */
export async function tokenDoLojista(userId) {
  const rows = await sb(`conecta_mp?select=access_token,refresh_token,expira_em&user_id=eq.${userId}`)
  const t = rows && rows[0]
  if (!t) return null
  const venceLogo = t.expira_em && new Date(t.expira_em).getTime() - Date.now() < 7 * 86400000
  if (venceLogo && t.refresh_token) {
    try {
      const d = await trocarToken({ grant_type: 'refresh_token', refresh_token: t.refresh_token })
      await salvarToken(userId, d)
      return d.access_token
    } catch (e) {
      console.error('[conecta] falha ao renovar token', e.message)
    }
  }
  return t.access_token
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
