// Medição de experiência (DEX) do BrooStock.
// Grava em app_events SÓ o que ajuda a melhorar o app: erros, lentidão, formulários
// abandonados, marcos da jornada e a opinião de um toque. Nada de dado do negócio
// do cliente (nomes de produto, valores, clientes) vai para cá.
import { useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'

type Evento = 'erro' | 'lento' | 'abandono' | 'marco' | 'opiniao' | 'tela'
type Linha = { evento: Evento; tela: string | null; detalhe: Record<string, unknown> | null; user_id: string }

let userId: string | null = null
const fila: Linha[] = []
let timer: ReturnType<typeof setTimeout> | null = null
let desligado = false               // tabela ainda não existe: para de tentar
const telasVistas = new Set<string>()
let errosNaSessao = 0

const corta = (s: unknown, n = 160) => String(s ?? '').replace(/\s+/g, ' ').slice(0, n)
const telaAtual = () => (typeof location !== 'undefined' ? location.pathname.replace(/[0-9a-f-]{36}/g, ':id').slice(0, 60) : null)

async function enviar() {
  timer = null
  if (desligado || !fila.length) return
  const lote = fila.splice(0, 20)
  try {
    const { error } = await supabase.from('app_events').insert(lote)
    if (error && /relation|does not exist|schema cache/i.test(error.message)) desligado = true
  } catch { /* sem rede: perde o lote, não incomoda o usuário */ }
  if (fila.length) agendar()
}
function agendar() { if (!timer) timer = setTimeout(enviar, 4000) }

export function registrar(evento: Evento, detalhe?: Record<string, unknown>, tela?: string) {
  if (!userId || desligado) return
  if (fila.length > 100) return
  fila.push({ evento, tela: tela ?? telaAtual(), detalhe: detalhe ?? null, user_id: userId })
  agendar()
}

/** Página aberta (uma vez por tela por sessão). */
export function registrarTela(tela: string) {
  if (telasVistas.has(tela)) return
  telasVistas.add(tela)
  registrar('tela', undefined, tela)
}

/** Marco da jornada, uma vez por aparelho. */
export function registrarMarco(marco: 'primeiro_produto' | 'primeira_venda' | 'primeira_despesa' | 'mei_configurado') {
  if (!userId) return
  const k = `broo_marco_${marco}_${userId}`
  try { if (localStorage.getItem(k)) return; localStorage.setItem(k, '1') } catch { /* modo privado */ }
  registrar('marco', { marco })
}

let instalado = false
/** Liga a medição para o usuário logado (chame quando a sessão mudar). */
export function iniciarMedicao(uid: string | null) {
  userId = uid
  if (!uid || instalado || typeof window === 'undefined') return
  instalado = true
  window.addEventListener('error', (e) => {
    if (errosNaSessao++ > 10) return
    registrar('erro', { msg: corta(e.message), onde: corta(`${(e.filename || '').split('/').pop()}:${e.lineno}`, 60) })
  })
  window.addEventListener('unhandledrejection', (e) => {
    if (errosNaSessao++ > 10) return
    const r = (e as PromiseRejectionEvent).reason
    registrar('erro', { msg: corta(r?.message || r) })
  })
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    if (nav && nav.domContentLoadedEventEnd > 4000) registrar('lento', { ms: Math.round(nav.domContentLoadedEventEnd) })
  } catch { /* navegador antigo */ }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void enviar() })
  window.addEventListener('pagehide', () => { void enviar() })
}

/**
 * Formulário aberto e fechado sem salvar = abandono (com o tempo que a pessoa ficou nele).
 * Uso: const salvou = useAbandono('produto', showModal); ... salvou(); setShowModal(false)
 */
export function useAbandono(tela: string, aberto: boolean) {
  const inicio = useRef<number | null>(null)
  const salvo = useRef(false)
  useEffect(() => {
    if (aberto) { inicio.current = Date.now(); salvo.current = false; return }
    if (inicio.current && !salvo.current) {
      const s = Math.round((Date.now() - inicio.current) / 1000)
      if (s >= 3) registrar('abandono', { form: tela, segundos: Math.min(s, 3600) })
    }
    inicio.current = null
  }, [aberto, tela])
  return () => { salvo.current = true }
}
