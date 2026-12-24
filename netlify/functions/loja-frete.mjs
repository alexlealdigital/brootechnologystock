// Opções de entrega da sacola: retirar, combinar e, com CEP, as cotações do Melhor Envio do lojista.
// Preço e medidas saem do banco; o navegador só manda ids, quantidades e o CEP.
import { json, faltando, UUID } from '../lib/conecta.mjs'
import { cotarSacola, entregaDaLoja, itensDoBanco } from '../lib/envio.mjs'

export default async (req) => {
  if (req.method !== 'POST') return json(405, { erro: 'metodo' })
  if (faltando(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']).length) return json(503, { erro: 'configuracao' })
  let b
  try { b = await req.json() } catch { return json(400, { erro: 'corpo' }) }
  const seller = String(b.seller || '')
  if (!UUID.test(seller) || !Array.isArray(b.itens)) return json(400, { erro: 'pedido' })
  try {
    const entrega = await entregaDaLoja(seller)
    if (!entrega) return json(200, { configurada: false })
    const base = { configurada: true, retirada: entrega.retirada, retiradaEndereco: entrega.retiradaEndereco, combinar: entrega.combinar, envio: entrega.envio }
    if (!b.cep) return json(200, base)
    const itens = await itensDoBanco(seller, b.itens)
    if (!itens) return json(409, { erro: 'indisponivel' })
    const { opcoes, motivo } = await cotarSacola(seller, entrega, itens, b.cep)
    return json(200, { ...base, opcoes, motivo })
  } catch (e) {
    console.error('[envio] frete', e.message)
    return json(500, { erro: 'interno' })
  }
}
