import { Link } from 'wouter'
import { Gauge } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { brl, Termometro } from '@/lib/mei'

const COR: Record<Termometro['nivel'], string> = {
  ok: 'bg-green-500', atencao: 'bg-amber-400', alerta: 'bg-orange-500', estourou: 'bg-red-500',
}
const TEXTO: Record<Termometro['nivel'], string> = {
  ok: 'Tudo tranquilo no ritmo atual.',
  atencao: 'Já passou de 60% do limite. Acompanhe.',
  alerta: 'No ritmo atual, você passa do limite este ano.',
  estourou: 'Você passou do limite do MEI. Fale com um contador.',
}

/** Barra do limite anual do MEI. "compacto" = versão do painel, com link para a página. */
export function TermometroMei({ t, compacto = false }: { t: Termometro; compacto?: boolean }) {
  const largura = Math.min(100, t.pct)
  const corpo = (
    <>
      <div className="flex items-center justify-between gap-3 mb-2">
        <h3 className="text-md font-bold flex items-center gap-2"><Gauge size={18} className="text-primary" /> Limite do MEI {t.ano}</h3>
        <span className="text-sm font-bold">{t.faturado > 0 && t.pct < 1 ? 'menos de 1%' : `${Math.floor(t.pct)}%`}</span>
      </div>
      <div className="h-3 rounded-full bg-secondary/60 overflow-hidden" role="meter" aria-valuemin={0} aria-valuemax={100}
           aria-valuenow={Math.round(t.pct)} aria-label="Quanto do limite anual do MEI já foi usado">
        <div className={`h-full rounded-full transition-all ${COR[t.nivel]}`} style={{ width: `${largura}%` }} />
      </div>
      <p className="text-xs text-muted-foreground mt-2">
        {brl(t.faturado)} de {brl(t.limite)} · faltam <span className="text-foreground font-medium">{brl(t.restante)}</span>
      </p>
      <p className={`text-xs mt-1 ${t.nivel === 'ok' ? 'text-muted-foreground' : 'text-amber-300'}`}>
        {TEXTO[t.nivel]}
        {t.estouraEm && t.nivel === 'alerta' && <> Previsão: <b>{t.estouraEm.toLocaleDateString('pt-BR', { month: 'long' })}</b>.</>}
      </p>
    </>
  )
  if (!compacto) return <Card className="p-5">{corpo}</Card>
  return (
    <Link href="/meu-mei" className="block rounded-lg border border-border bg-card p-5 hover:border-primary/50 transition-colors">
      {corpo}
    </Link>
  )
}
