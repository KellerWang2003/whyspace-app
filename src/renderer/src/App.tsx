import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ShellHost } from '@/components/app/app-shell'
import { GlobalDialogs } from '@/components/app/global-dialogs'
import { DecisionSheetHost } from '@/components/decisions/decision-sheet'
import { ProjectPage } from '@/app/project'
import { CouldNotLoad, NoAccess, NotOnATeam, NotSetUp, Opening, WentWrong } from '@/app/rare-states'
import { Today } from '@/app/today'
import { errorText, signOut } from '@/lib/data'
import { useRoute } from '@/lib/router'
import { StoreProvider } from '@/lib/store'
import { configProblem, supabase } from '@/lib/supabase'
import { ME, loadWorkspace } from '@/lib/workspace'
import { Join, ResetPassword, SignIn } from '@/screens/auth'
import { Projects } from '@/screens/projects'
import { SettingsPage } from '@/screens/settings-page'

// Only in `npm run dev`: the Components screen and the testing page. A build leaves both out.
const Components = import.meta.env.DEV ? lazy(() => import('@/screens/components')) : null
const Testing = import.meta.env.DEV ? lazy(() => import('@/screens/testing')) : null

// Every page has a link you can paste (lib/router.ts). Today is the page after signing in.
function Screen(): React.JSX.Element {
  const [first, second] = useRoute()
  if (first === 'dev' && Components)
    return (
      <Suspense fallback={null}>
        <Components />
      </Suspense>
    )
  if (first === 'test' && Testing)
    return (
      <Suspense fallback={null}>
        <Testing />
      </Suspense>
    )
  if (first === 'projects') return <Projects />
  if (first === 'p') return <ProjectPage />
  if (first === 'settings') return <SettingsPage tab={second} />
  if (first === 'no-access') return <NoAccess />
  if (first === 'went-wrong') return <WentWrong />
  return <Today />
}

export default function App(): React.JSX.Element {
  if (configProblem) return <NotSetUp problem={configProblem} />
  return (
    <TooltipProvider>
      <SessionGate />
      <Toaster position="bottom-right" />
    </TooltipProvider>
  )
}

// Sign in, join or reset your password, or the app, depending on whether someone is signed in.
function SessionGate(): React.JSX.Element {
  // undefined until the saved session has loaded, so sign-in never flashes.
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  // The way in that shows when no one is signed in, and the email typed so far, which carries
  // between signing in and resetting your password.
  const [door, setDoor] = useState<'sign-in' | 'join' | 'reset'>('sign-in')
  const [email, setEmail] = useState('')

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      // After joining or a reset, signing out later lands on sign in.
      if (next) setDoor('sign-in')
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const go = (to: typeof door) => (typed?: string) => {
    if (typed !== undefined) setEmail(typed)
    setDoor(to)
  }

  if (session === undefined) return <div className="h-svh bg-background" aria-busy="true" />
  if (session) return <Workspace key={session.user.id} />
  if (door === 'join') return <Join onSignIn={go('sign-in')} />
  if (door === 'reset') return <ResetPassword email={email} onSignIn={go('sign-in')} />
  return <SignIn email={email} onJoin={go('join')} onForgot={go('reset')} />
}

// How long the app trusts what it loaded before coming back to the window reloads it.
const STALE_MS = 30_000

// Loads everything the signed-in person can see, then shows the app.
function Workspace(): React.JSX.Element {
  const [state, setState] = useState<'loading' | 'ready' | { error: string }>('loading')

  const load = useCallback(() => {
    setState('loading')
    loadWorkspace().then(
      () => setState('ready'),
      (e) => setState({ error: errorText(e) })
    )
  }, [])

  // The first load starts as 'loading' already, so it only sets the result.
  useEffect(() => {
    let live = true
    loadWorkspace().then(
      () => live && setState('ready'),
      (e) => live && setState({ error: errorText(e) })
    )
    return () => {
      live = false
    }
  }, [])

  // Teammates change things too. Coming back to Whyspace after a while picks up their changes.
  useEffect(() => {
    let last = Date.now()
    const refresh = (): void => {
      if (document.visibilityState !== 'visible' || Date.now() - last < STALE_MS) return
      last = Date.now()
      loadWorkspace().catch(() => undefined)
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  if (state === 'loading') return <Opening />
  if (state !== 'ready') return <CouldNotLoad reason={state.error} onRetry={load} />
  if (!ME.id) return <NotOnATeam onSignOut={() => void signOut()} />
  return (
    <StoreProvider>
      <div className="flex h-svh w-full overflow-hidden">
        <div className="min-w-0 flex-1">
          <ShellHost>
            <Screen />
          </ShellHost>
        </div>
      </div>
      <DecisionSheetHost />
      <GlobalDialogs />
    </StoreProvider>
  )
}
