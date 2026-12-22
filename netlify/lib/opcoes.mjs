// Opções do produto (tamanho, cor...) escolhidas pelo cliente na loja virtual.
// Formato no banco (products.opcoes): [{ "nome": "Tamanho", "valores": ["P","M","G"] }, ...]

/** Confere a escolha do cliente contra as opções do produto. Devolve o rótulo ("M · Preto") ou null se inválida. */
export function validarEscolha(opcoes, escolha) {
  const grupos = Array.isArray(opcoes) ? opcoes.filter(g => g && g.nome && Array.isArray(g.valores) && g.valores.length) : []
  const e = escolha && typeof escolha === 'object' && !Array.isArray(escolha) ? escolha : {}
  const chaves = Object.keys(e)
  if (chaves.length !== grupos.length) return null
  const partes = []
  for (const g of grupos) {
    const v = e[g.nome]
    if (typeof v !== 'string' || !g.valores.includes(v)) return null
    partes.push(v)
  }
  return partes.join(' · ')
}
