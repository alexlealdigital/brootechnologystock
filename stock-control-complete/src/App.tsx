import { useEffect, useState, useCallback } from 'react'
import { Redirect, Route, Switch, useLocation } from 'wouter'
import { supabase } from '@/lib/supabase'
import { InventoryProvider } from '@/contexts/InventoryContext'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { Toaster } from 'sonner'
import { fetchLicenseStatus, startTrial, buildCheckoutUrl, BROOSTOCK_PLANO_MENSAL_ID, BROOSTOCK_PLANO_ANUAL_ID } from '@/lib/broostore'

import Login from '@/pages/Login'
import Landing from '@/pages/Landing'
import ResetPassword from '@/pages/ResetPassword'
import Home from '@/pages/Home'
import ComoFunciona from '@/pages/ComoFunciona'
import LojaVirtual from '@/pages/LojaVirtual'
import Products from '@/pages/Products'
import Movements from '@/pages/Movements'
import Reports from '@/pages/Reports'
import StoreCatalog from '@/pages/StoreCatalog'
import LicenseRequired from '@/pages/LicenseRequired'
import MeuMei from '@/pages/MeuMei'
import Despesas from '@/pages/Despesas'
import { NegocioProvider } from '@/contexts/NegocioContext'
import ContactsPanel from '@/components/ContactsPanel'

// Rotas públicas — acessíveis sem autenticação e sem checagem de licença.
// "/loja" cobre tanto a rota sem id quanto "/loja/:sellerId" (vitrine de
// cada vendedor), por isso usamos startsWith em vez de igualdade exata.
const PUBLIC_ROUTES = ['/', '/login', '/reset-password', '/como-funciona']
const isPublicPath = (path: string) => PUBLIC_ROUTES.includes(path) || path.startsWith('/loja')

type LicenseState = 'idle' | 'checking' | 'activating' | 'active' | 'inactive' | 'error'

function Router() {
  const [location, navigate] = useLocation()
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null)
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [license, setLicense] = useState<LicenseState>('idle')
  const [licenseInfo, setLicenseInfo] = useState<{ expira_em: string | null; plano: string | null; is_trial: boolean; dias_restantes: number; pode_testar: boolean }>({
    expira_em: null,
    plano: null,
    is_trial: false,
    dias_restantes: 0,
    pode_testar: false,
  })

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      const hasUser = !!session?.user
      setIsAuthenticated(hasUser)
      setUserEmail(session?.user?.email ?? null)

      const isPublicRoute = isPublicPath(location)

      if (!hasUser && !isPublicRoute) {
        navigate('/login')
      } else if (hasUser && (location === '/login' || location === '/')) {
        navigate('/painel')
      }
    }

    checkAuth()

    // Ouvir mudanças de estado (Login/Logout/Recovery)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const hasUser = !!session?.user
      setIsAuthenticated(hasUser)
      setUserEmail(session?.user?.email ?? null)

      if (event === 'PASSWORD_RECOVERY') {
        navigate('/reset-password')
        return
      }

      if (event === 'SIGNED_IN') {
        setLicense('idle') // força nova checagem de licença
        if (location === '/login' || location === '/') navigate('/painel')
      } else if (event === 'SIGNED_OUT') {
        setLicense('idle')
        navigate('/login')
      } else if (!hasUser && !isPublicPath(location)) {
        navigate('/login')
      }
    })

    return () => {
      subscription?.unsubscribe()
    }
  }, [location, navigate])

  // ===== Checagem de licença =====
  const verificarLicenca = useCallback(async () => {
    if (!userEmail) return
    setLicense('checking')
    try {
      let s = await fetchLicenseStatus(userEmail)
      // Primeiro acesso, nunca teve licença -> ativa os 7 dias grátis automaticamente
      if (!s.ativa && s.pode_testar) {
        setLicense('activating')
        const tr = await startTrial(userEmail)
        if (tr.ok || tr.ativa) {
          s = await fetchLicenseStatus(userEmail)
        }
      }
      setLicenseInfo({
        expira_em: s.expira_em,
        plano: s.plano,
        is_trial: !!s.is_trial,
        dias_restantes: s.dias_restantes ?? 0,
        pode_testar: !!s.pode_testar,
      })
      setLicense(s.ativa ? 'active' : 'inactive')
    } catch {
      setLicense('error')
    }
  }, [userEmail])

  useEffect(() => {
    const isPublic = isPublicPath(location)
    if (isAuthenticated && !isPublic && userEmail && license === 'idle') {
      verificarLicenca()
    }
  }, [isAuthenticated, userEmail, location, license, verificarLicenca])

  // Tela de transição enquanto verifica a sessão inicial
  if (isAuthenticated === null && !isPublicPath(location)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-2">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-muted-foreground animate-pulse">Verificando acesso...</p>
        </div>
      </div>
    )
  }

  // ===== Gate de licença (apenas em rotas protegidas com usuário logado) =====
  const isPublic = isPublicPath(location)
  if (isAuthenticated && !isPublic) {
    if (license === 'idle' || license === 'checking' || license === 'activating') {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background">
          <div className="flex flex-col items-center gap-2">
            <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
            <p className="text-muted-foreground animate-pulse">
              {license === 'activating' ? 'Ativando seu teste grátis de 7 dias...' : 'Verificando licença...'}
            </p>
          </div>
        </div>
      )
    }

    if (license === 'error') {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background p-4">
          <div className="flex flex-col items-center gap-3 text-center max-w-sm">
            <p className="text-foreground font-medium">Não foi possível verificar sua licença.</p>
            <p className="text-sm text-muted-foreground">
              Verifique sua conexão e tente novamente.
            </p>
            <button
              onClick={verificarLicenca}
              className="mt-1 px-4 py-2 rounded-lg bg-primary text-primary-foreground font-semibold"
            >
              Tentar novamente
            </button>
            <button
              onClick={() => supabase.auth.signOut()}
              className="text-sm text-muted-foreground hover:text-foreground"
            >
              Sair
            </button>
          </div>
        </div>
      )
    }

    if (license === 'inactive') {
      return (
        <LicenseRequired
          email={userEmail || ''}
          expiraEm={licenseInfo.expira_em}
          plano={licenseInfo.plano}
          podeTestar={licenseInfo.pode_testar}
          onRecheck={verificarLicenca}
        />
      )
    }
    // license === 'active' → segue para as rotas normalmente
  }

  return (
    <>
      {isAuthenticated && license === 'active' && licenseInfo.is_trial && (
        <TrialBanner dias={licenseInfo.dias_restantes} email={userEmail || ''} />
      )}
      {isAuthenticated && license === 'active' && !licenseInfo.is_trial && licenseInfo.dias_restantes <= AVISO_VENCIMENTO_DIAS && (
        <RenewalBanner dias={licenseInfo.dias_restantes} expiraEm={licenseInfo.expira_em} email={userEmail || ''} />
      )}
    <Switch>
      {/* Rotas públicas */}
      <Route path="/" component={Landing} />
      <Route path="/login" component={Login} />
      <Route path="/como-funciona" component={ComoFunciona} />
      <Route path="/reset-password" component={ResetPassword} />
      <Route path="/loja/:sellerId" component={StoreCatalog} />
      <Route path="/loja" component={StoreCatalog} />

      {/* Rotas protegidas */}
      {isAuthenticated ? (
        <>
          <Route path="/painel" component={Home} />
          <Route path="/products" component={Products} />
          <Route path="/movements" component={Movements} />
          <Route path="/reports" component={Reports} />
          <Route path="/contacts" component={ContactsPanel} />
          <Route path="/como-usar">{() => <Redirect to="/como-funciona" />}</Route>
          <Route path="/meu-mei" component={MeuMei} />
          <Route path="/despesas" component={Despesas} />
          <Route path="/integracoes" component={LojaVirtual} />
        </>
      ) : (
        <Route path="*" component={RedirectToLogin} />
      )}

      {/* Rota 404 para rotas não encontradas e não públicas */}
      <Route path="*" component={() => <div className="p-6">Página não encontrada</div>} />
    </Switch>
    </>
  )
}

// Componente próprio (em vez de uma arrow function inline dentro do JSX)
// para que o useEffect respeite as regras de Hooks do React/ESLint.
function RedirectToLogin() {
  const [location, navigate] = useLocation()
  useEffect(() => {
    if (!isPublicPath(location)) {
      navigate('/login')
    }
  }, [location, navigate])
  return null
}

function App() {
  return (
    <ThemeProvider>
      <InventoryProvider>
        <NegocioProvider>
        <Router />
        {/* O Toaster deve ficar aqui, fora do Router, para funcionar em todas as telas */}
        <Toaster position="top-right" richColors closeButton />
        </NegocioProvider>
      </InventoryProvider>
    </ThemeProvider>
  )
}

export default App

function TrialBanner({ dias, email }: { dias: number; email: string }) {
  const txt = dias <= 0 ? 'termina hoje' : `${dias} dia${dias > 1 ? 's' : ''} restante${dias > 1 ? 's' : ''}`
  return (
    <div className="w-full bg-primary/15 border-b border-primary/30 text-sm px-4 py-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
      <span className="text-foreground">🎁 Teste grátis — <strong>{txt}</strong>. Assine para não perder o acesso:</span>
      <span className="flex items-center gap-2">
        <a href={buildCheckoutUrl(BROOSTOCK_PLANO_MENSAL_ID, { email })} className="text-primary font-semibold hover:underline">Mensal</a>
        <span className="text-muted-foreground">·</span>
        <a href={buildCheckoutUrl(BROOSTOCK_PLANO_ANUAL_ID, { email })} className="text-primary font-semibold hover:underline">Anual</a>
      </span>
    </div>
  )
}

// Assinatura paga perto de vencer: avisa dentro do app (não depende de e-mail).
// Quando vence de fato, o gate de licença mostra a tela "Sua licença expirou".
const AVISO_VENCIMENTO_DIAS = 7

function RenewalBanner({ dias, expiraEm, email }: { dias: number; expiraEm: string | null; email: string }) {
  const chave = `renovacao_aviso_${expiraEm || ''}`
  const [oculto, setOculto] = useState(() => {
    try { return sessionStorage.getItem(chave) === '1' } catch { return false }
  })
  if (oculto) return null
  const txt = dias <= 0 ? 'vence hoje' : `vence em ${dias} dia${dias > 1 ? 's' : ''}`
  const data = expiraEm ? new Date(expiraEm).toLocaleDateString('pt-BR') : null
  const fechar = () => {
    setOculto(true)
    try { sessionStorage.setItem(chave, '1') } catch { /* sem storage: só some até recarregar */ }
  }
  return (
    <div className="w-full bg-amber-500/15 border-b border-amber-500/30 text-sm px-4 py-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
      <span className="text-foreground">
        ⏳ Sua assinatura <strong>{txt}</strong>{data ? ` (${data})` : ''}. Renove para não perder o acesso:
      </span>
      <span className="flex items-center gap-2">
        <a href={buildCheckoutUrl(BROOSTOCK_PLANO_MENSAL_ID, { email })} className="text-primary font-semibold hover:underline">Mensal</a>
        <span className="text-muted-foreground">·</span>
        <a href={buildCheckoutUrl(BROOSTOCK_PLANO_ANUAL_ID, { email })} className="text-primary font-semibold hover:underline">Anual</a>
        <button type="button" onClick={fechar} aria-label="Fechar aviso" className="ml-2 text-muted-foreground hover:text-foreground">✕</button>
      </span>
    </div>
  )
}
