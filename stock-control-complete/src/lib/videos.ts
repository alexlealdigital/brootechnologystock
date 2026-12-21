/**
 * Vídeos do "Como funciona" (arquivos em public/videos/<slug>.mp4 e <slug>.webp).
 * Mesmo padrão da BrooStore e do Vire Jogo: uma aba por vídeo, link direto em /como-funciona#<slug>.
 * Vídeo novo = uma linha aqui (e, se for tutorial de uso, o card em ComoUsar.tsx).
 */
export interface VideoComoFunciona {
  slug: string
  rotulo: string
  titulo: string
  duracao: string
  descricao: string
  acao: { texto: string; href: string }
}

export const VIDEOS: VideoComoFunciona[] = [
  {
    slug: 'visao-geral',
    rotulo: 'Visão geral',
    titulo: 'O que o BrooStock faz por você',
    duracao: '66 segundos',
    descricao:
      'Cadastre os produtos com custo e preço, registre as vendas e lance as despesas: o Painel mostra o lucro real, já sem as taxas do cartão e do Pix. O BrooStock avisa o estoque baixo e, no Meu MEI, acompanha o limite do ano, lembra o DAS e soma o faturamento para a declaração.',
    acao: { texto: 'Comece grátis · 7 dias', href: '/login?signup=1' },
  },
  {
    slug: 'cadastrar-produto',
    rotulo: 'Cadastrar produto',
    titulo: 'Cadastrando seu primeiro produto',
    duracao: '81 segundos',
    descricao:
      'Campo a campo: nome, SKU, categoria, preço de custo e de venda, estoque atual e mínimo, foto e tags. Diz o que é cada um, o que é opcional e o que escrever. No fim, o produto aparece na lista, pronto para vender.',
    acao: { texto: 'Comece grátis · 7 dias', href: '/login?signup=1' },
  },
  {
    slug: 'registrar-venda',
    rotulo: 'Registrar venda',
    titulo: 'Registrando uma venda',
    duracao: '49 segundos',
    descricao:
      'Do menu ao Salvar: escolha o produto, deixe Saída e Venda, informe a quantidade, o preço (com desconto, se deu) e a forma de pagamento. O estoque baixa na hora e o lucro, já sem a taxa, aparece no Painel.',
    acao: { texto: 'Comece grátis · 7 dias', href: '/login?signup=1' },
  },
  {
    slug: 'lancar-despesa',
    rotulo: 'Lançar despesa',
    titulo: 'Lançando uma despesa',
    duracao: '56 segundos',
    descricao:
      'Descrição, valor, data e tipo do gasto. Marque "Repete todo mês" nas contas fixas, como aluguel e internet, e o BrooStock lança sozinho. O lucro do Painel já sai com a despesa descontada, e a conta que acabou você encerra com um toque.',
    acao: { texto: 'Comece grátis · 7 dias', href: '/login?signup=1' },
  },
]

export function videoDoEndereco(hash: string): VideoComoFunciona {
  const slug = decodeURIComponent(hash.replace(/^#/, ''))
  return VIDEOS.find(v => v.slug === slug) ?? VIDEOS[0]!
}
