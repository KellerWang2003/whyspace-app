import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ShellHost } from '@/components/app/app-shell'
import { TitleBar } from '@/components/app/title-bar'
import { GlobalDialogs } from '@/components/app/global-dialogs'
import { DecisionSheetHost } from '@/components/decisions/decision-sheet'
import { ChatsPage } from '@/app/chats'
import { loadChats, resetChats } from '@/app/chats-model'
import { DuetListener, DuetPage } from '@/app/duet-page'
import { loadDuetChats, resetDuetChats } from '@/app/duet-state'
import { ProjectPage } from '@/app/project'
import { CouldNotLoad, NoAccess, NotOnATeam, NotSetUp, Opening, WentWrong } from '@/app/rare-states'
import { Today } from '@/app/today'
import { errorText, signOut } from '@/lib/data'
import { useRoute } from '@/lib/router'
import { StoreProvider } from '@/lib/store'
import { configProblem, resetLink, supabase } from '@/lib/supabase'
import { allowRequest } from '@/lib/tools'
import { ME, loadWorkspace, subscribeData } from '@/lib/workspace'
import { AllowTool } from '@/screens/allow-tool'
import { Join, NewPassword, ResetPassword, SignIn } from '@/screens/auth'
import { OverlayPage } from '@/screens/desktop-overlay'
import { resetOverlay } from '@/screens/overlay-model'
import { Projects } from '@/screens/projects'
import { SettingsPage } from '@/screens/settings-page'

// Only in `npm run dev`: the Components screen, the testing page and the debug tab that opens them.
// A build leaves all three out.
const Components = import.meta.env.DEV ? lazy(() => import('@/screens/components')) : null
const Testing = import.meta.env.DEV ? lazy(() => import('@/screens/testing')) : null
const DebugTab = import.meta.env.DEV ? lazy(() => import('@/components/app/debug-tab')) : null

// An AI tool sent this browser to the allow page (screens/allow-tool.tsx). Read once: the address
// doesn't change while the page is open.
const allowing = allowRequest()

// Every page has a link you can paste (lib/router.ts). Today is the page after signing in.
function Screen(): React.JSX.Element {
  const [first, second, third] = useRoute()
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
  if (first === 'duet') return <DuetPage view={second} />
  if (first === 'chats') return <ChatsPage id={second} item={third} />
  if (first === 'overlay') return <OverlayPage project={second} part={third} />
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
      <TitleBar />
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
  // between signing in and resetting your password. A reset link that was used or has expired
  // opens on resetting your password, to send a new one.
  const [door, setDoor] = useState<'sign-in' | 'join' | 'reset'>(
    resetLink === 'expired' ? 'reset' : 'sign-in'
  )
  const [email, setEmail] = useState('')
  const [linkExpired, setLinkExpired] = useState(resetLink === 'expired')
  // A reset link that works signs you in on the web app, to choose a new password before the app
  // opens. Supabase also says so with PASSWORD_RECOVERY, and it tells the app's other tabs too.
  const [choosing, setChoosing] = useState(resetLink === 'open')

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next)
      // After joining or a reset, signing out later lands on sign in.
      if (next) setDoor('sign-in')
      if (event === 'PASSWORD_RECOVERY') setChoosing(true)
      // Saving the new password, here or in another tab, or signing out ends choosing one.
      if (event === 'USER_UPDATED' || !next) setChoosing(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const go = (to: typeof door) => (typed?: string) => {
    if (typed !== undefined) setEmail(typed)
    setLinkExpired(false)
    setDoor(to)
  }

  if (session === undefined) return <div className="h-svh bg-background" aria-busy="true" />
  if (session && choosing)
    return <NewPassword email={session.user.email} onDone={() => setChoosing(false)} />
  // Someone adding Whyspace to an AI tool signs in like anyone else, then gets the allow page
  // instead of the app.
  if (session && allowing)
    return (
      <AllowTool
        key={session.user.id}
        id={allowing.id}
        userId={session.user.id}
        email={session.user.email ?? ''}
      />
    )
  if (session) return <Workspace key={session.user.id} />
  if (door === 'join') return <Join onSignIn={go('sign-in')} />
  if (door === 'reset')
    return <ResetPassword email={email} expired={linkExpired} onSignIn={go('sign-in')} />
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

  // Chats load beside the workspace, each time it loads: a decision you confirm or save can put a
  // message in a chat. Your chats with your Duet change only when you write in them, so they load
  // once. Both are dropped when someone else signs in, with what the overlay saved.
  useEffect(() => {
    const stop = subscribeData(() => void loadChats())
    void loadDuetChats()
    return () => {
      stop()
      resetChats()
      resetDuetChats()
      resetOverlay()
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
      <DuetListener />
      {DebugTab && (
        <Suspense fallback={null}>
          <DebugTab />
        </Suspense>
      )}
    </StoreProvider>
  )
}
