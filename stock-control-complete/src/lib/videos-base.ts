/**
 * Dados dos vídeos do "Como funciona" e o cartão de cada um no WhatsApp.
 * Este arquivo não importa nada: a Edge Function (netlify/edge-functions/como-funciona.ts)
 * usa as mesmas funções. Vídeo novo = uma linha em VIDEOS_BASE + a imagem em
 * public/og/videos/<slug>.jpg (1200x630). Mesmo padrão da BrooStore e do Vire Jogo.
 */
export interface VideoBase {
  slug: string
  rotulo: string
  titulo: string
  duracao: string
  descricao: string
}

export const VIDEOS_BASE: VideoBase[] = [
  {
    slug: 'visao-geral',
    rotulo: 'Visão geral',
    titulo: 'O que o BrooStock faz por você',
    duracao: '66 segundos',
    descricao:
      'Cadastre os produtos com custo e preço, registre as vendas e lance as despesas: o Painel mostra o lucro real, já sem as taxas do cartão e do Pix. O BrooStock avisa o estoque baixo e, no Meu MEI, acompanha o limite do ano, lembra o DAS e soma o faturamento para a declaração.',
  },
  {
    slug: 'cadastrar-produto',
    rotulo: 'Cadastrar produto',
    titulo: 'Cadastrando seu primeiro produto',
    duracao: '81 segundos',
    descricao:
      'Campo a campo: nome, SKU, categoria, preço de custo e de venda, estoque atual e mínimo, foto e tags. Diz o que é cada um, o que é opcional e o que escrever. No fim, o produto aparece na lista, pronto para vender.',
  },
  {
    slug: 'registrar-venda',
    rotulo: 'Registrar venda',
    titulo: 'Registrando uma venda',
    duracao: '49 segundos',
    descricao:
      'Do menu ao Salvar: escolha o produto, deixe Saída e Venda, informe a quantidade, o preço (com desconto, se deu) e a forma de pagamento. O estoque baixa na hora e o lucro, já sem a taxa, aparece no Painel.',
  },
  {
    slug: 'lancar-despesa',
    rotulo: 'Lançar despesa',
    titulo: 'Lançando uma despesa',
    duracao: '56 segundos',
    descricao:
      'Descrição, valor, data e tipo do gasto. Marque "Repete todo mês" nas contas fixas, como aluguel e internet, e o BrooStock lança sozinho. O lucro do Painel já sai com a despesa descontada, e a conta que acabou você encerra com um toque.',
  },
]

export const CAMINHO_VIDEOS = '/como-funciona'

/** Robôs que montam o cartão de um link (WhatsApp, Instagram, Facebook, Telegram...). */
export const ROBO_DE_CARTAO =
  /whatsapp|facebookexternalhit|facebot|meta-externalagent|instagram|twitterbot|telegrambot|slackbot|linkedinbot|discordbot|skypeuripreview|pinterest|googlebot|bingbot|applebot|embedly|vkshare|redditbot|iframely/i

export const FORMATO_SLUG_VIDEO = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/

export function escaparHtml(v: string): string {
  return v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}

/** Slug pedido no endereço: ?v=slug (novo) ou #slug (links antigos). */
export function slugDoEndereco(search: string, hash: string): string {
  const v = new URLSearchParams(search).get('v')
  return decodeURIComponent((v || hash.replace(/^#/, '')).toLowerCase())
}

export function linkDoVideo(origem: string, slug: string): string {
  return `${origem.replace(/\/$/, '')}${CAMINHO_VIDEOS}?v=${encodeURIComponent(slug)}`
}

export function textoParaCompartilhar(v: VideoBase, url: string): string {
  return `${v.titulo}: veja em ${v.duracao}, tela por tela. ${url}`
}

/** Troca título, descrição, Open Graph e canonical da página pelos do vídeo. */
export function aplicarCartaoVideo(html: string, v: VideoBase, origem: string): string {
  const url = escaparHtml(linkDoVideo(origem, v.slug))
  const titulo = escaparHtml(`${v.titulo} · passo a passo em vídeo`)
  const descricao = escaparHtml(`${v.duracao}, tela por tela, com legenda. ${v.descricao}`)
  const imagem = escaparHtml(`${origem.replace(/\/$/, '')}/og/videos/${v.slug}.jpg`)
  const meta = (s: string, attr: 'name' | 'property', chave: string, valor: string) => {
    const re = new RegExp(`<meta\\s+${attr}="${chave}"\\s+content="[^"]*"\\s*/?>`)
    const tag = `<meta ${attr}="${chave}" content="${valor}" />`
    return re.test(s) ? s.replace(re, tag) : s.replace('</head>', `  ${tag}\n  </head>`)
  }
  let s = html.replace(/<title>[^<]*<\/title>/, `<title>${titulo}</title>`)
  s = s.replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/s, `<meta name="description" content="${descricao}" />`)
  s = s.replace(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/s, `<meta property="og:description" content="${descricao}" />`)
  s = meta(s, 'property', 'og:title', titulo)
  s = meta(s, 'property', 'og:url', url)
  s = meta(s, 'property', 'og:image', imagem)
  s = meta(s, 'property', 'og:image:width', '1200')
  s = meta(s, 'property', 'og:image:height', '630')
  s = meta(s, 'name', 'twitter:card', 'summary_large_image')
  s = meta(s, 'name', 'twitter:title', titulo)
  s = meta(s, 'name', 'twitter:description', descricao)
  s = meta(s, 'name', 'twitter:image', imagem)
  s = s.replace(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`)
  return s
}
