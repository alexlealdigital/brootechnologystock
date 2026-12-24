import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { CheckCircle2, Loader2, Unplug } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import {
  ENTREGA_VAZIA, conectarMelhorEnvio, desconectarMelhorEnvio, formatarCep, minhaEntrega, salvarEntrega, soDigitos, statusMelhorEnvio,
  type EntregaConfig as Config,
} from '@/lib/entrega'

const campo = 'w-full h-11 px-3 rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary'

function Chave({ ligado, onChange, titulo, texto }: { ligado: boolean; onChange: (v: boolean) => void; titulo: string; texto: string }) {
  return (
    <label className="flex items-start gap-3 cursor-pointer">
      <input type="checkbox" checked={ligado} onChange={e => onChange(e.target.checked)} className="mt-1 w-5 h-5 accent-[hsl(var(--primary))] shrink-0" />
      <span>
        <span className="block text-sm font-medium">{titulo}</span>
        <span className="block text-xs text-muted-foreground">{texto}</span>
      </span>
    </label>
  )
}

/** Como o cliente da loja recebe: retirar, combinar no WhatsApp ou envio pelo Melhor Envio do lojista. */
export function EntregaConfig() {
  const [c, setC] = useState<Config | null>(null)
  const [disponivel, setDisponivel] = useState(true)
  const [me, setMe] = useState<{ conectado: boolean; desde: string | null }>({ conectado: false, desde: null })
  const [salvando, setSalvando] = useState(false)
  const [abrindo, setAbrindo] = useState(false)
  const [aviso, setAviso] = useState<'pro' | 'configuracao' | null>(null)

  async function carregar() {
    const e = await minhaEntrega()
    setDisponivel(e !== null)
    setC(e ?? { ...ENTREGA_VAZIA })
    setMe(await statusMelhorEnvio())
  }
  useEffect(() => { carregar() }, [])

  if (!c) return <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Carregando…</p>
  if (!disponivel) return <p className="text-sm text-amber-300">As opções de entrega ainda estão sendo ativadas na sua conta. Tente de novo mais tarde.</p>

  const mudar = (p: Partial<Config>) => setC(x => ({ ...(x as Config), ...p }))

  async function salvar() {
    if (!c) return
    if (c.envio && soDigitos(c.cep_origem).length !== 8) { toast.error('Informe o CEP de onde os pacotes saem.'); return }
    if (c.envio && !me.conectado) { toast.error('Conecte o Melhor Envio para ligar o envio.'); return }
    if (!c.retirada && !c.combinar && !c.envio) { toast.error('Ligue pelo menos uma forma de entrega.'); return }
    setSalvando(true)
    const ok = await salvarEntrega(c)
    setSalvando(false)
    if (ok) toast.success('Formas de entrega salvas.')
    else toast.error('Não deu para salvar. Confira os campos e tente de novo.')
  }

  async function conectar() {
    setAbrindo(true)
    const r = await conectarMelhorEnvio()
    if (r !== 'ok') {
      setAbrindo(false)
      if (r === 'pro' || r === 'configuracao') setAviso(r)
      else toast.error('Não deu para abrir o Melhor Envio. Tente de novo.')
    }
  }

  async function desconectar() {
    if (!confirm('Desconectar o Melhor Envio? A loja para de oferecer envio até você conectar de novo.')) return
    if (await desconectarMelhorEnvio()) { toast.success('Melhor Envio desconectado.'); mudar({ envio: false }); carregar() }
    else toast.error('Não deu para desconectar agora.')
  }

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Chave ligado={c.retirada} onChange={v => mudar({ retirada: v })} titulo="Retirar na loja" texto="O cliente paga pelo site e busca com você, sem frete." />
        {c.retirada && (
          <div className="pl-8">
            <input value={c.retirada_endereco} onChange={e => mudar({ retirada_endereco: e.target.value })} maxLength={160}
              placeholder="Onde e quando retirar. Ex: Rua das Flores, 120. Seg a sex, 9h às 18h" className={campo} />
          </div>
        )}
      </div>

      <Chave ligado={c.combinar} onChange={v => mudar({ combinar: v })} titulo="Combinar a entrega pelo WhatsApp"
        texto="Para motoboy ou entrega na cidade. O cliente informa o celular e você combina depois do pagamento." />

      <div className="rounded-xl border border-border/60 p-4 space-y-3">
        <Chave ligado={c.envio} onChange={v => mudar({ envio: v })} titulo="Enviar pelos Correios e transportadoras"
          texto="O cliente vê o frete e o prazo na hora e paga junto com o produto. Usa a sua conta do Melhor Envio." />
        <div className="ml-8 space-y-3">
          {me.conectado ? (
            <div>
              <p className="text-sm text-emerald-400 flex items-start gap-1.5">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
                <span>Melhor Envio conectado{me.desde ? ` desde ${new Date(me.desde).toLocaleDateString('pt-BR')}` : ''}.</span>
              </p>
              <button onClick={desconectar} className="mt-1 text-xs text-muted-foreground hover:text-red-400 inline-flex items-center gap-1"><Unplug size={14} /> Desconectar</button>
            </div>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">Não tem conta? Crie grátis em melhorenvio.com.br. Depois toque em Conectar e autorize o BrooStock. As etiquetas são pagas com o saldo da sua conta de lá.</p>
              <Button variant="outline" onClick={conectar} disabled={abrindo}>
                {abrindo ? <><Loader2 size={16} className="animate-spin" /> Abrindo…</> : 'Conectar Melhor Envio'}
              </Button>
              {aviso === 'pro' && <p className="text-sm text-amber-300">O envio faz parte do plano Pro, que chega em breve.</p>}
              {aviso === 'configuracao' && <p className="text-sm text-amber-300">A conexão com o Melhor Envio está em manutenção. Tente de novo mais tarde.</p>}
            </>
          )}
          <label className="block text-sm space-y-1">
            <span className="font-medium">CEP de onde os pacotes saem</span>
            <input value={formatarCep(c.cep_origem)} onChange={e => mudar({ cep_origem: soDigitos(e.target.value) })} inputMode="numeric" placeholder="00000-000" className={`${campo} max-w-[10rem]`} />
          </label>
          <p className="text-xs text-muted-foreground">Para cotar o frete, cada produto precisa de peso e medidas da embalagem. Preencha em Produtos → Publicar → Peso e medidas.</p>
        </div>
      </div>

      <Button onClick={salvar} disabled={salvando} className="bg-primary text-primary-foreground">
        {salvando ? <><Loader2 size={16} className="animate-spin" /> Salvando…</> : 'Salvar formas de entrega'}
      </Button>
    </div>
  )
}
