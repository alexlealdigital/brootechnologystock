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
  /** Vídeo da loja virtual (plano Pro): só aparece na página quando a loja está no menu. */
  loja?: boolean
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
  {
    slug: 'taxas',
    rotulo: 'Taxas',
    titulo: 'Configurando as taxas de pagamento',
    duracao: '49 segundos',
    descricao:
      'No Painel, toque em Taxas e informe a porcentagem de cada forma de pagamento: crédito, débito, Pix e boleto. A partir daí, cada venda já sai com a taxa descontada e o Painel mostra o lucro real.',
  },
  {
    slug: 'canais',
    rotulo: 'Canais',
    titulo: 'Saiba por onde cada venda chega',
    duracao: '39 segundos',
    descricao:
      'Cadastre seus canais de venda, como loja física, Instagram e WhatsApp. Na hora de registrar a venda, escolha o canal: assim você descobre onde vende mais.',
  },
  {
    slug: 'entidades',
    rotulo: 'Clientes e fornecedores',
    titulo: 'Clientes e fornecedores no seu controle',
    duracao: '47 segundos',
    descricao:
      'Cadastre clientes, fornecedores e representantes com o tipo de cada um. Na movimentação, escolha a entidade: cada registro mostra com quem foi a venda ou a compra.',
  },
  {
    slug: 'meu-mei',
    rotulo: 'Meu MEI',
    titulo: 'Seu MEI em dia, sem susto',
    duracao: '49 segundos',
    descricao:
      'Informe o que você vende e a data de abertura do MEI: o termômetro mostra quanto do limite do ano já foi usado (proporcional para quem abriu no meio do ano), a agenda lembra o DAS e a declaração, e o faturamento vem somado, separado em comércio e serviços.',
  },
  {
    slug: 'categorias',
    rotulo: 'Categorias',
    titulo: 'Organizando os produtos por categoria',
    duracao: '35 segundos',
    descricao:
      'Em Produtos, toque na etiqueta para criar categorias, mudar a ordem com as setas ou apagar. No cadastro, escolha a categoria de cada produto, e a lista passa a mostrá-la.',
  },
  {
    slug: 'ligar-loja',
    rotulo: 'Ligar a loja',
    titulo: 'Ligando a sua loja virtual',
    duracao: '46 segundos',
    loja: true,
    descricao:
      'No plano Pro, toque em Loja virtual e conecte a sua conta do Mercado Pago. O dinheiro das vendas cai direto na sua conta e o estoque baixa sozinho. Depois é só copiar o link e divulgar.',
  },
  {
    slug: 'montar-vitrine',
    rotulo: 'Montar a vitrine',
    titulo: 'Montando a vitrine da sua loja',
    duracao: '66 segundos',
    loja: true,
    descricao:
      'Logo, cor da marca (sugerida a partir da logo), nome, frase, WhatsApp, Instagram, entrega e trocas. Depois escolha até 6 produtos em destaque para o topo da loja.',
  },
  {
    slug: 'publicar-produto',
    rotulo: 'Publicar produto',
    titulo: 'Publicando um produto na loja',
    duracao: '65 segundos',
    loja: true,
    descricao:
      'Em Produtos, toque em Publicar: nome, descrição, preço na loja (menor que o normal vira promoção), até 3 fotos extras, opções como tamanho e cor, e a ficha técnica. Na loja, o cliente escolhe o tamanho e compra.',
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
