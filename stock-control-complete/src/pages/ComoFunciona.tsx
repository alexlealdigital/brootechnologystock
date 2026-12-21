import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'wouter'
import { ArrowRight, Clock } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { VIDEOS, videoDoEndereco, type VideoComoFunciona } from '@/lib/videos'

/**
 * "Como funciona": o vídeo em abas (mesmo desenho da BrooStore). Tocar numa aba troca o
 * vídeo no mesmo lugar e já toca; o tema vai para o endereço (#visao-geral), então dá para
 * mandar o link direto. O vídeo só carrega quando a pessoa toca no play.
 */
export default function ComoFunciona() {
  const [, navigate] = useLocation()
  const [atual, setAtual] = useState<VideoComoFunciona>(() => videoDoEndereco(window.location.hash))
  const tocarAoTrocar = useRef(false)
  const video = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    document.title = 'Como funciona · BrooStock'
    const aoMudar = () => setAtual(videoDoEndereco(window.location.hash))
    window.addEventListener('hashchange', aoMudar)
    return () => window.removeEventListener('hashchange', aoMudar)
  }, [])

  useEffect(() => {
    if (!tocarAoTrocar.current) return
    tocarAoTrocar.current = false
    video.current?.play().catch(() => {})
  }, [atual])

  function escolher(v: VideoComoFunciona) {
    if (v.slug === atual.slug) return
    tocarAoTrocar.current = true
    history.replaceState(null, '', `#${v.slug}`)
    setAtual(v)
  }

  const id = `video-${atual.slug}`
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 backdrop-blur bg-background/80 border-b border-border/50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="text-xl font-bold tracking-tight" style={{ fontFamily: 'Poppins' }}>
            Broo <span className="text-primary">Stock</span>
          </Link>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => navigate('/login')}>Entrar</Button>
            <Button size="sm" className="bg-primary text-primary-foreground" onClick={() => navigate('/login?signup=1')}>Começar grátis</Button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight" style={{ fontFamily: 'Poppins' }}>
          Veja como funciona, tela por tela.
        </h1>
        <p className="mt-3 text-muted-foreground max-w-xl">
          Vídeos curtos, gravados no celular, com legenda. Dá para assistir sem som.
        </p>

        {VIDEOS.length > 1 && (
          <div role="group" aria-label="Escolha o tema" className="mt-7 flex flex-wrap gap-2.5">
            {VIDEOS.map(v => {
              const ativo = v.slug === atual.slug
              return (
                <button
                  key={v.slug}
                  type="button"
                  aria-pressed={ativo}
                  aria-controls="player"
                  onClick={() => escolher(v)}
                  className={`min-h-11 rounded-full border px-5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${ativo ? 'border-primary bg-primary text-primary-foreground' : 'border-border/60 bg-card/40 text-muted-foreground hover:text-foreground'}`}
                >
                  {v.rotulo}
                </button>
              )
            })}
          </div>
        )}

        <article id="player" aria-labelledby={id} aria-live="polite" className="mt-8 grid items-start gap-6 md:grid-cols-[320px_1fr] md:items-center md:gap-12">
          <div className="w-full max-w-[320px] justify-self-center md:justify-self-start overflow-hidden rounded-[26px] border-[5px] border-card bg-black/40 shadow-2xl shadow-black/40">
            <video
              key={atual.slug}
              ref={video}
              controls
              playsInline
              preload="none"
              poster={`/videos/${atual.slug}.webp`}
              width={720}
              height={1280}
              aria-describedby={`${id}-desc`}
              className="block aspect-[9/16] h-auto w-full"
            >
              <source src={`/videos/${atual.slug}.mp4`} type="video/mp4" />
              Seu navegador não toca este vídeo. <a href={`/videos/${atual.slug}.mp4`}>Baixe o vídeo</a>.
            </video>
          </div>
          <div className="grid justify-items-start gap-3">
            <h2 id={id} className="text-2xl sm:text-3xl font-bold tracking-tight" style={{ fontFamily: 'Poppins' }}>
              {atual.titulo}
            </h2>
            <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
              <Clock aria-hidden="true" size={16} /> {atual.duracao}
            </p>
            <p id={`${id}-desc`} className="max-w-[46ch] text-[15px] leading-7 text-muted-foreground">
              {atual.descricao}
            </p>
            <Button size="lg" className="mt-2 h-12 px-6 bg-primary text-primary-foreground font-semibold" onClick={() => navigate(atual.acao.href)}>
              {atual.acao.texto} <ArrowRight size={18} aria-hidden="true" />
            </Button>
          </div>
        </article>
      </main>
    </div>
  )
}
