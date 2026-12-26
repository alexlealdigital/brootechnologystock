import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, FileKey2, Loader2, Pencil, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { BlocoGovBr } from '@/components/NotaGovBr'
import { PasswordInput } from '@/components/ui/PasswordInput'
import { formatarCep } from '@/lib/entrega'
import {
  EMPRESA_VAZIA, cnpjValido, dadosDoCnpj, enderecoDoCepFiscal, formatarDoc, minhaEmpresaFiscal, resumoFiscal, salvarEmpresaFiscal, soDigitos, trocarAmbiente,
  type EmpresaFiscal, type EmpresaSalva,
} from '@/lib/fiscal'

const campo = 'w-full h-11 px-3 rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary'
const rotulo = 'block text-sm space-y-1'
const dica = 'block text-xs text-muted-foreground'

function Escolha({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={ativo} onClick={onClick}
      className={`h-11 px-4 rounded-lg border text-sm font-medium transition-colors ${ativo ? 'border-primary bg-primary/15 text-foreground' : 'border-border text-muted-foreground hover:text-foreground'}`}>
      {children}
    </button>
  )
}

const dataBr = (s: string | null) => (s ? new Date(s).toLocaleDateString('pt-BR') : '')
const diasAte = (s: string | null) => (s ? Math.floor((new Date(s).getTime() - Date.now()) / 86400000) : null)

/** Cadastro fiscal da loja: dados do CNPJ, o que vende e o certificado A1. Liga a emissão de notas pela Focus NFe. */
export function FiscalConfig({ onMudou }: { onMudou?: () => void }) {
  const [salva, setSalva] = useState<EmpresaSalva | null | 'indisponivel' | undefined>(undefined)
  const [f, setF] = useState<EmpresaFiscal>({ ...EMPRESA_VAZIA })
  const [editando, setEditando] = useState(false)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [senha, setSenha] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [buscandoCnpj, setBuscandoCnpj] = useState(false)
  const [veioDaReceita, setVeioDaReceita] = useState(false)
  const [resumo, setResumo] = useState<{ notas: number; limite: number } | null>(null)
  const ultimoCnpj = useRef('')
  const [caminho, setCaminho] = useState<'a1' | 'govbr' | null>(null)

  async function carregar() {
    const e = await minhaEmpresaFiscal()
    setSalva(e)
    if (e && e !== 'indisponivel') { setF(e); setResumo(await resumoFiscal()) }
    setEditando(e === null)
  }
  useEffect(() => { carregar() }, [])

  const mudar = (p: Partial<EmpresaFiscal>) => setF(x => ({ ...x, ...p }))

  async function aoDigitarCnpj(v: string) {
    const d = soDigitos(v).slice(0, 14)
    mudar({ cnpj: d })
    if (d.length !== 14 || !cnpjValido(d) || d === ultimoCnpj.current) return
    ultimoCnpj.current = d
    setBuscandoCnpj(true)
    const r = await dadosDoCnpj(d)
    setBuscandoCnpj(false)
    if (r) {
      setF(x => ({ ...x, ...Object.fromEntries(Object.entries(r).filter(([, v]) => v !== '' && v != null)) }))
      setVeioDaReceita(true)
    }
  }

  async function aoDigitarCep(v: string) {
    const d = soDigitos(v).slice(0, 8)
    mudar({ cep: d })
    if (d.length !== 8) return
    const e = await enderecoDoCepFiscal(d)
    if (e) setF(x => ({ ...x, logradouro: x.logradouro || e.rua, bairro: x.bairro || e.bairro, municipio: e.cidade || x.municipio, uf: e.uf || x.uf, codigo_municipio: e.ibge || x.codigo_municipio }))
  }

  async function salvar() {
    if (!cnpjValido(f.cnpj)) { toast.error('Confira o CNPJ.'); return }
    if (f.regime !== 1 && f.regime !== 4) { toast.error('Por enquanto, a nota do BrooStock é para MEI e Simples Nacional.'); return }
    if (!f.nfe && !f.nfse) { toast.error('Marque se vende produtos, serviços ou os dois.'); return }
    const temCert = salva && salva !== 'indisponivel' && salva.focus_id && salva.cnpj === soDigitos(f.cnpj)
    if (!temCert && !arquivo) { toast.error('Envie o certificado digital A1 (.pfx).'); return }
    if (arquivo && !senha) { toast.error('Digite a senha do certificado.'); return }
    setSalvando(true)
    const r = await salvarEmpresaFiscal(f, arquivo, senha)
    setSalvando(false)
    if (!r.ok) { toast.error(r.mensagem); return }
    toast.success('Nota fiscal ligada! Faça uma nota de teste num pedido pago.')
    setArquivo(null); setSenha('')
    await carregar()
    onMudou?.()
  }

  async function mudarAmbiente(amb: 'homologacao' | 'producao') {
    if (amb === 'producao' && !confirm('A partir de agora as notas valem de verdade e vão para a Receita. Continuar?')) return
    const r = await trocarAmbiente(amb)
    if (!r.ok) { toast.error(r.mensagem); return }
    toast.success(amb === 'producao' ? 'Pronto: as próximas notas valem de verdade.' : 'Voltou para o modo teste.')
    carregar(); onMudou?.()
  }

  if (salva === undefined) return <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Carregando…</p>
  if (salva === 'indisponivel') return <p className="text-sm text-amber-300">A nota fiscal ainda está sendo ativada na sua conta. Tente de novo mais tarde.</p>

  // Resumo do cadastro salvo
  if (salva && !editando) {
    const dias = diasAte(salva.certificado_validade)
    return (
      <div className="space-y-4">
        <div>
          <p className="text-sm text-emerald-400 flex items-center gap-1.5"><CheckCircle2 size={16} /> Nota fiscal ligada</p>
          <p className="mt-1 text-sm font-medium">{salva.razao_social}</p>
          <p className="text-xs text-muted-foreground">CNPJ {formatarDoc(salva.cnpj)} · {salva.regime === 4 ? 'MEI' : 'Simples Nacional'} · {[salva.nfe && 'Produto (NF-e)', salva.nfse && 'Serviço (NFS-e)'].filter(Boolean).join(' e ')}</p>
          {salva.certificado_validade && (
            <p className={`mt-1 text-xs flex items-center gap-1 ${dias !== null && dias < 30 ? 'text-amber-300' : 'text-muted-foreground'}`}>
              <ShieldCheck size={13} /> Certificado válido até {dataBr(salva.certificado_validade)}{dias !== null && dias < 30 ? ' · renove logo' : ''}
            </p>
          )}
        </div>

        {salva.ambiente === 'homologacao' ? (
          <div className="rounded-lg border border-amber-400/40 bg-amber-400/10 p-3 text-sm">
            <p className="font-medium text-amber-200">Modo teste</p>
            <p className="mt-0.5 text-muted-foreground">As notas saem sem valor fiscal. Emita uma num pedido pago, abra o PDF e confira. Quando estiver tudo certo, comece a valer.</p>
            <Button size="sm" variant="outline" className="mt-2" onClick={() => mudarAmbiente('producao')}>Começar a emitir de verdade</Button>
          </div>
        ) : (
          <div className="rounded-lg border border-emerald-400/40 bg-emerald-400/10 p-3 text-sm">
            <p className="font-medium text-emerald-300">Valendo</p>
            {resumo && <p className="mt-0.5 text-muted-foreground">{resumo.notas} de {resumo.limite} notas usadas este mês.</p>}
            <button onClick={() => mudarAmbiente('homologacao')} className="mt-1 text-xs text-muted-foreground underline">Voltar para o modo teste</button>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setEditando(true)}><Pencil size={14} /> Editar dados</Button>
          <Button size="sm" variant="outline" onClick={() => { setEditando(true); setTimeout(() => document.getElementById('cert-a1')?.focus(), 100) }}><FileKey2 size={14} /> Trocar certificado</Button>
        </div>
      </div>
    )
  }

  const temCert = !!(salva && salva.focus_id && salva.cnpj === soDigitos(f.cnpj))

  // Primeira vez: com certificado (nota com um toque) ou grátis no gov.br (só serviço)
  if (!salva && caminho !== 'a1') {
    return (
      <div className="space-y-3">
        <div className="grid gap-2">
          <button type="button" onClick={() => setCaminho('a1')}
            className="text-left rounded-xl border border-border hover:border-primary p-3">
            <span className="block text-sm font-medium">Tenho certificado digital A1</span>
            <span className="block text-xs text-muted-foreground">Nota de produto e de serviço com um toque, PDF pronto para o WhatsApp.</span>
          </button>
          <button type="button" aria-expanded={caminho === 'govbr'} onClick={() => setCaminho('govbr')}
            className={`text-left rounded-xl border p-3 ${caminho === 'govbr' ? 'border-primary bg-primary/10' : 'border-border hover:border-primary'}`}>
            <span className="block text-sm font-medium">Só presto serviço e não tenho certificado</span>
            <span className="block text-xs text-muted-foreground">Emita grátis no site do governo, com a conta gov.br.</span>
          </button>
        </div>
        {caminho === 'govbr' && <div className="rounded-lg border border-border/60 p-3"><BlocoGovBr /></div>}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <label className={rotulo}>
        <span className="font-medium">CNPJ</span>
        <input value={formatarDoc(f.cnpj)} onChange={e => aoDigitarCnpj(e.target.value)} inputMode="numeric" placeholder="00.000.000/0000-00" className={campo} />
        {buscandoCnpj && <span className={`${dica} flex items-center gap-1`}><Loader2 size={12} className="animate-spin" /> Buscando os dados na Receita…</span>}
        {!buscandoCnpj && veioDaReceita && <span className="block text-xs text-emerald-400">Preenchemos com os dados da Receita. Confira abaixo.</span>}
      </label>

      <label className={rotulo}>
        <span className="font-medium">Razão social</span>
        <input value={f.razao_social} onChange={e => mudar({ razao_social: e.target.value })} className={campo} />
      </label>

      <div className="space-y-1">
        <span className="text-sm font-medium">Tipo de empresa</span>
        <div role="radiogroup" className="flex flex-wrap gap-2">
          <Escolha ativo={f.regime === 4} onClick={() => mudar({ regime: 4 })}>MEI</Escolha>
          <Escolha ativo={f.regime === 1} onClick={() => mudar({ regime: 1 })}>Simples Nacional (ME/EPP)</Escolha>
        </div>
        {f.regime !== 1 && f.regime !== 4 && (
          <p className="text-xs text-amber-300 flex items-start gap-1"><AlertTriangle size={13} className="mt-0.5 shrink-0" /> Pela Receita, esta empresa não está no Simples. Por enquanto, a nota do BrooStock é para MEI e Simples Nacional.</p>
        )}
      </div>

      <div className="space-y-2">
        <span className="text-sm font-medium">O que você vende</span>
        <label className="flex items-start gap-3 cursor-pointer">
          <input type="checkbox" checked={f.nfe} onChange={e => mudar({ nfe: e.target.checked })} className="mt-1 w-5 h-5 accent-[hsl(var(--primary))] shrink-0" />
          <span><span className="block text-sm">Produtos</span><span className={dica}>Nota de produto (NF-e).</span></span>
        </label>
        <label className="flex items-start gap-3 cursor-pointer">
          <input type="checkbox" checked={f.nfse} onChange={e => mudar({ nfse: e.target.checked })} className="mt-1 w-5 h-5 accent-[hsl(var(--primary))] shrink-0" />
          <span><span className="block text-sm">Serviços</span><span className={dica}>Nota de serviço (NFS-e Nacional).</span></span>
        </label>
      </div>

      {f.nfe && (
        <label className={rotulo}>
          <span className="font-medium">Inscrição estadual</span>
          <input value={f.inscricao_estadual} onChange={e => mudar({ inscricao_estadual: soDigitos(e.target.value).slice(0, 14) })} inputMode="numeric" className={campo} />
          <span className={dica}>Está no cadastro da Secretaria da Fazenda do seu estado. Quem vende produto precisa ter.</span>
        </label>
      )}

      {f.nfse && (
        <div className="space-y-4 rounded-lg border border-border/60 p-3">
          <label className={rotulo}>
            <span className="font-medium">Código do serviço</span>
            <input value={f.codigo_servico} onChange={e => mudar({ codigo_servico: soDigitos(e.target.value).slice(0, 6) })} inputMode="numeric" placeholder="Ex: 010101" className={campo} />
            <span className={dica}>Código de tributação nacional, com 6 números. Seu contador informa, ou veja no Emissor Nacional da NFS-e.</span>
          </label>
          <label className={rotulo}>
            <span className="font-medium">Descrição do serviço</span>
            <input value={f.descricao_servico} onChange={e => mudar({ descricao_servico: e.target.value })} placeholder="Ex: Criação de artes para redes sociais" className={campo} />
            <span className={dica}>Vem pronta em cada nota. Dá para mudar na hora de emitir.</span>
          </label>
          <label className={rotulo}>
            <span className="font-medium">Inscrição municipal <span className="text-muted-foreground font-normal">(se tiver)</span></span>
            <input value={f.inscricao_municipal} onChange={e => mudar({ inscricao_municipal: e.target.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 20) })} className={campo} />
          </label>
        </div>
      )}

      <div className="space-y-3">
        <span className="text-sm font-medium">Endereço da empresa</span>
        <div className="grid grid-cols-[1fr_6rem] gap-2">
          <input value={formatarCep(f.cep)} onChange={e => aoDigitarCep(e.target.value)} inputMode="numeric" placeholder="CEP" aria-label="CEP" className={campo} />
          <input value={f.uf} onChange={e => mudar({ uf: e.target.value.toUpperCase().slice(0, 2) })} placeholder="UF" aria-label="UF" className={campo} />
        </div>
        <input value={f.logradouro} onChange={e => mudar({ logradouro: e.target.value })} placeholder="Rua" aria-label="Rua" className={campo} />
        <div className="grid grid-cols-[6rem_1fr] gap-2">
          <input value={f.numero} onChange={e => mudar({ numero: e.target.value })} placeholder="Nº" aria-label="Número" className={campo} />
          <input value={f.complemento} onChange={e => mudar({ complemento: e.target.value })} placeholder="Complemento" aria-label="Complemento" className={campo} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input value={f.bairro} onChange={e => mudar({ bairro: e.target.value })} placeholder="Bairro" aria-label="Bairro" className={campo} />
          <input value={f.municipio} onChange={e => mudar({ municipio: e.target.value })} placeholder="Cidade" aria-label="Cidade" className={campo} />
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-2">
        <label className={rotulo}>
          <span className="font-medium">E-mail da empresa</span>
          <input value={f.email} onChange={e => mudar({ email: e.target.value })} type="email" inputMode="email" autoComplete="email" className={campo} />
        </label>
        <label className={rotulo}>
          <span className="font-medium">Telefone</span>
          <input value={f.telefone} onChange={e => mudar({ telefone: soDigitos(e.target.value).slice(0, 11) })} inputMode="tel" placeholder="DDD + número" className={campo} />
        </label>
      </div>

      <div className="space-y-3 rounded-lg border border-border/60 p-3">
        <div>
          <p className="text-sm font-medium flex items-center gap-1.5"><FileKey2 size={16} className="text-primary" /> Certificado digital A1</p>
          <p className={dica}>
            {temCert ? 'Já enviado. Só envie de novo se renovou o certificado.' : 'É o arquivo .pfx que a certificadora entrega. Ele vai direto para a Focus NFe, que assina as notas.'}
            {' '}O BrooStock não guarda o arquivo nem a senha.
          </p>
        </div>
        <label className="flex items-center gap-3 cursor-pointer">
          <input id="cert-a1" type="file" accept=".pfx,.p12,application/x-pkcs12" onChange={e => setArquivo(e.target.files?.[0] ?? null)} className="sr-only peer" />
          <span className="h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-medium inline-flex items-center shrink-0 peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2">
            {arquivo ? 'Trocar arquivo' : 'Escolher o arquivo .pfx'}
          </span>
          {arquivo && <span className="text-sm text-muted-foreground truncate min-w-0">{arquivo.name}</span>}
        </label>
        {arquivo && (
          <label className={rotulo}>
            <span className="font-medium">Senha do certificado</span>
            <PasswordInput value={senha} onChange={e => setSenha(e.target.value)} autoComplete="off" />
          </label>
        )}
      </div>

      {!f.nfe && !f.nfse && <p className="text-xs text-amber-300 flex items-center gap-1"><AlertTriangle size={13} /> Marque produtos, serviços ou os dois.</p>}

      <div className="flex flex-wrap gap-2">
        <Button onClick={salvar} disabled={salvando} className="bg-primary text-primary-foreground">
          {salvando ? <><Loader2 size={16} className="animate-spin" /> Ligando na Focus…</> : salva ? 'Salvar' : 'Salvar e ligar a nota'}
        </Button>
        {salva && <Button variant="outline" onClick={() => { setF(salva); setEditando(false); setArquivo(null); setSenha('') }}>Cancelar</Button>}
      </div>
    </div>
  )
}
