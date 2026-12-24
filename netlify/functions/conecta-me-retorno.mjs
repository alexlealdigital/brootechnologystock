// O Melhor Envio volta para cá depois que o lojista autoriza. Guarda o token e volta para o app.
import { env, verificar } from '../lib/conecta.mjs'
import { conectarMEComCodigo } from '../lib/envio.mjs'

export default async (req) => {
  const q = new URL(req.url).searchParams
  const site = env('SITE_URL').replace(/\/$/, '')
  const volta = s => Response.redirect(`${site}/integracoes?me=${s}`, 302)
  const d = verificar(q.get('state'))
  if (!d || !d.me) return volta('expirou')
  const code = q.get('code')
  if (!code) return volta('cancelado')
  try {
    await conectarMEComCodigo(d.uid, code)
    return volta('ok')
  } catch (e) {
    console.error('[envio] retorno', e.message)
    return volta('erro')
  }
}
