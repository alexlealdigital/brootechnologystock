// Consulta na Focus uma nota que ainda está em processamento e devolve como ficou.
import { json, faltando, usuarioDaSessao, sb, UUID } from '../lib/conecta.mjs'
import { atualizarNota, tokenDaEmpresa } from '../lib/fiscal.mjs'

export default async (req) => {
  if (req.method !== 'POST') return json(405, { erro: 'metodo' })
  const falta = faltando(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'])
  if (falta.length) return json(503, { erro: 'configuracao' })
  const u = await usuarioDaSessao(req)
  if (!u) return json(401, { erro: 'sessao' })
  let b
  try { b = await req.json() } catch { return json(400, { erro: 'corpo' }) }
  const id = String(b.nota_id || '')
  if (!UUID.test(id)) return json(400, { erro: 'nota' })
  const nota = (await sb(`notas_fiscais?select=*&id=eq.${id}&user_id=eq.${u.id}`))?.[0]
  if (!nota) return json(404, { erro: 'nota' })
  if (nota.status !== 'processando') return json(200, { nota })
  const token = await tokenDaEmpresa(u.id, nota.ambiente)
  if (!token) return json(200, { nota })
  return json(200, { nota: await atualizarNota(nota, token) })
}
