import { useState } from 'react'
import { ThumbsDown, ThumbsUp, X } from 'lucide-react'
import { registrar } from '@/lib/eventos'

/** Pergunta de um toque (pilar "escutar" do DEX). Aparece uma vez por aparelho. */
export function PerguntaRapida({ chave, pergunta, mostrar }: { chave: string; pergunta: string; mostrar: boolean }) {
  const k = `broo_pergunta_${chave}`
  const [visivel, setVisivel] = useState(() => { try { return !localStorage.getItem(k) } catch { return false } })
  const [respondido, setRespondido] = useState(false)
  if (!mostrar || !visivel) return null
  const fechar = (nota?: 'boa' | 'ruim') => {
    try { localStorage.setItem(k, nota || 'fechou') } catch { /* modo privado */ }
    if (nota) { registrar('opiniao', { pergunta: chave, nota }); setRespondido(true); setTimeout(() => setVisivel(false), 1800) }
    else setVisivel(false)
  }
  return (
    <div className="mb-5 rounded-lg border border-primary/40 bg-primary/5 p-4 flex items-center gap-3" role="region" aria-label="Pergunta rápida">
      {respondido ? <p className="text-sm flex-1">Obrigado! Isso ajuda a melhorar o BrooStock.</p> : (
        <>
          <p className="text-sm flex-1">{pergunta}</p>
          <button onClick={() => fechar('boa')} className="p-2 rounded-md border border-border hover:border-green-500 hover:text-green-500" aria-label="Sim"><ThumbsUp size={18} /></button>
          <button onClick={() => fechar('ruim')} className="p-2 rounded-md border border-border hover:border-red-400 hover:text-red-400" aria-label="Não"><ThumbsDown size={18} /></button>
          <button onClick={() => fechar()} className="p-1 text-muted-foreground" aria-label="Fechar"><X size={16} /></button>
        </>
      )}
    </div>
  )
}
