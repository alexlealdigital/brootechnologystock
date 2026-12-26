// Sugere o NCM de um produto pelo nome. O lojista confirma com um toque.
// Com OPENROUTER_API_KEY no Netlify, um modelo barato propõe os códigos e a BrasilAPI confere cada um.
// Sem ela, busca as palavras do nome na tabela oficial (BrasilAPI) e mostra os mais prováveis.
import { json, usuarioDaSessao, temPro } from '../lib/conecta.mjs'
import { palavrasDaBusca, rankearNcm, soDigitos } from '../lib/fiscal.mjs'

const BRASILAPI = 'https://brasilapi.com.br/api/ncm/v1'

// Limite simples por conta (40 buscas por hora). Fica na memória da função: zera quando ela reinicia,
// o que basta para impedir uso em massa da IA.
const usos = new Map()
function dentroDoLimite(uid) {
  const agora = Date.now()
  const lista = (usos.get(uid) || []).filter(t => agora - t < 3600000)
  if (lista.length >= 40) return false
  lista.push(agora); usos.set(uid, lista)
  return true
}

async function getJson(url, ms = 4000) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { accept: 'application/json' } })
    return r.ok ? await r.json() : null
  } catch { return null }
}

async function sugestaoDaIa(nome) {
  const chave = process.env.OPENROUTER_API_KEY
  if (!chave) return []
  try {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(6000),
      headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: process.env.OPENROUTER_MODELO || 'google/gemini-2.5-flash-lite',
        temperature: 0,
        max_tokens: 60,
        messages: [
          { role: 'system', content: 'Você classifica produtos na NCM brasileira. Responda só com até 3 códigos NCM de 8 dígitos, separados por vírgula, do mais provável ao menos provável.' },
          { role: 'user', content: nome },
        ],
      }),
    })
    const d = await r.json()
    const txt = String(d?.choices?.[0]?.message?.content || '')
    return [...new Set((txt.match(/\d{4}\.?\d{2}\.?\d{2}/g) || []).map(soDigitos))].slice(0, 3)
  } catch { return [] }
}

export default async (req) => {
  if (req.method !== 'POST') return json(405, { erro: 'metodo' })
  const u = await usuarioDaSessao(req)
  if (!u) return json(401, { erro: 'sessao' })
  if (!(await temPro(u.email))) return json(403, { erro: 'pro' })
  if (!dentroDoLimite(u.id)) return json(429, { erro: 'limite' })
  let b
  try { b = await req.json() } catch { return json(400, { erro: 'corpo' }) }
  const nome = String(b.texto || '').trim().slice(0, 120)
  if (nome.length < 3) return json(200, { sugestoes: [] })

  // Código digitado: só confere
  const digitado = soDigitos(nome)
  if (digitado.length === 8) {
    const n = await getJson(`${BRASILAPI}/${digitado}`)
    return json(200, { sugestoes: n?.codigo ? rankearNcm([[n]]) : [] })
  }

  const daIa = await sugestaoDaIa(nome)
  const conferidos = (await Promise.all(daIa.map(c => getJson(`${BRASILAPI}/${c}`)))).filter(n => n?.codigo)
  const buscas = await Promise.all(palavrasDaBusca(nome).map(p => getJson(`${BRASILAPI}?search=${encodeURIComponent(p)}`)))
  return json(200, { sugestoes: rankearNcm([conferidos, ...buscas]), ia: conferidos.length > 0 })
}
