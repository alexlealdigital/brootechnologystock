// O Mercado Pago volta para cá depois que o lojista autoriza. Guarda o token e volta para o app.
import { env, verificar, conectarComCodigo } from '../lib/conecta.mjs'

export default async (req) => {
  const q = new URL(req.url).searchParams
  const site = env('SITE_URL').replace(/\/$/, '')
  const volta = s => Response.redirect(`${site}/integracoes?mp=${s}`, 302)
  const d = verificar(q.get('state'))
  if (!d) return volta('expirou')
  const code = q.get('code')
  if (!code) return volta('cancelado')
  try {
    await conectarComCodigo(d.uid, code)
    return volta('ok')
  } catch (e) {
    console.error('[conecta] retorno', e.message)
    return volta('erro')
  }
}
