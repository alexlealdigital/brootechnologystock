import { VIDEOS_BASE, slugDoEndereco, type VideoBase } from './videos-base'

/**
 * Vídeos do "Como funciona" (arquivos em public/videos/<slug>.mp4 e <slug>.webp).
 * Os textos ficam em videos-base.ts (a Edge Function do WhatsApp usa os mesmos); aqui só a ação.
 * Link direto de um vídeo: /como-funciona?v=<slug> (os links antigos #<slug> continuam valendo).
 */
export interface VideoComoFunciona extends VideoBase {
  acao: { texto: string; href: string }
}

const ACAO_PADRAO = { texto: 'Comece grátis · 7 dias', href: '/login?signup=1' }

const LOJA_NO_MENU = import.meta.env.VITE_LOJA_NO_MENU === '1'

export const VIDEOS: VideoComoFunciona[] = VIDEOS_BASE.filter(v => !v.loja || LOJA_NO_MENU).map(v => ({
  ...v,
  acao: ACAO_PADRAO,
}))

export function videoDoEndereco(search: string, hash: string): VideoComoFunciona {
  const slug = slugDoEndereco(search, hash)
  return VIDEOS.find(v => v.slug === slug) ?? VIDEOS[0]!
}
