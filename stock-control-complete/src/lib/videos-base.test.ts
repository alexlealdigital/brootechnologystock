import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { aplicarCartaoVideo, linkDoVideo, slugDoEndereco, VIDEOS_BASE } from './videos-base'

const PASTA = resolve(__dirname, '../..')
const html = readFileSync(resolve(PASTA, 'index.html'), 'utf8')
const SITE = 'https://broostock.com.br'

describe('compartilhar vídeo do Como funciona', () => {
  it('link de um vídeo: título, duração e imagem do vídeo no cartão', () => {
    const v = VIDEOS_BASE.find(x => x.slug === 'registrar-venda')!
    const s = aplicarCartaoVideo(html, v, SITE)
    expect(s).toContain('<title>Registrando uma venda · passo a passo em vídeo</title>')
    expect(s).toContain(`<meta property="og:image" content="${SITE}/og/videos/registrar-venda.jpg" />`)
    expect(s).toContain(`<meta property="og:url" content="${SITE}/como-funciona?v=registrar-venda" />`)
    expect(s).toContain('49 segundos, tela por tela')
    expect(s).toContain('<meta name="twitter:card" content="summary_large_image" />')
    expect(s.match(/property="og:image"/g)).toHaveLength(1)
    expect(s.match(/name="description"/g)).toHaveLength(1)
    expect(s.match(/property="og:title"/g)).toHaveLength(1)
  })
  it('lê ?v= e os links antigos com #', () => {
    expect(slugDoEndereco('?v=lancar-despesa', '')).toBe('lancar-despesa')
    expect(slugDoEndereco('', '#cadastrar-produto')).toBe('cadastrar-produto')
    expect(linkDoVideo(`${SITE}/`, 'visao-geral')).toBe(`${SITE}/como-funciona?v=visao-geral`)
  })
  it('todo vídeo tem o mp4, a capa e a imagem da prévia', () => {
    for (const v of VIDEOS_BASE) {
      expect(v.slug).toMatch(/^[a-z0-9-]+$/)
      for (const arq of [`videos/${v.slug}.mp4`, `videos/${v.slug}.webp`, `og/videos/${v.slug}.jpg`]) {
        expect(existsSync(resolve(PASTA, 'public', arq)), arq).toBe(true)
      }
    }
  })
})
