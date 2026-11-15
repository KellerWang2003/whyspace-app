import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react'
import type { Session } from '@supabase/supabase-js'
import { configProblem, supabase } from './lib/supabase'
import SignIn from './screens/SignIn'
import Join from './screens/Join'
import Home from './screens/Home'

// The Components screen exists only in `npm run dev`. A build leaves it out entirely.
const Components = import.meta.env.DEV ? lazy(() => import('./screens/Dev')) : null

// The part of the address after #, so #/dev can open the Components screen.
function useHash(): string {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener('hashchange', onChange)
      return () => window.removeEventListener('hashchange', onChange)
    },
    () => window.location.hash
  )
}

function App(): React.JSX.Element {
  const hash = useHash()
  if (Components && hash === '#/dev') {
    return (
      <Suspense fallback={null}>
        <Components />
      </Suspense>
    )
  }
  if (configProblem) {
    return (
      <main className="auth">
        <section className="auth-card">
          <h1 className="t-title">Whyspace can&rsquo;t connect yet</h1>
          <p className="muted">{configProblem}</p>
        </section>
      </main>
    )
  }
  return <SessionGate />
}

// Shows sign-in or the app, depending on whether someone is signed in.
function SessionGate(): React.JSX.Element {
  // undefined until the saved session has loaded, so sign-in doesn't flash.
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [joining, setJoining] = useState(false)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      // After joining, signing out later should land on sign-in, not the join screen.
      if (next) setJoining(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  if (session === undefined) return <main className="auth" aria-busy="true" />
  if (session) return <Home key={session.user.id} userId={session.user.id} />
  if (joining) return <Join onSignIn={() => setJoining(false)} />
  return <SignIn onJoin={() => setJoining(true)} />
}

export default App
