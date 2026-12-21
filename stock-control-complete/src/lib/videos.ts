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
]

export function videoDoEndereco(hash: string): VideoComoFunciona {
  const slug = decodeURIComponent(hash.replace(/^#/, ''))
  return VIDEOS.find(v => v.slug === slug) ?? VIDEOS[0]!
}
