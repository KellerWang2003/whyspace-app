import { useState } from 'react'
import { supabase } from '../lib/supabase'

type Props = { onJoin: () => void }

function signInMessage(message: string): string {
  if (/invalid login credentials/i.test(message)) return "That email and password don't match."
  if (/fetch/i.test(message)) return "Can't reach Whyspace. Check your internet connection."
  return message
}

export default function SignIn({ onJoin }: Props): React.JSX.Element {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: React.SubmitEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!email.trim() || !password) {
      setError('Enter your email and password.')
      return
    }
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    // On success the app switches to Home, so there is nothing else to do here.
    if (error) {
      setError(signInMessage(error.message))
      setBusy(false)
    }
  }

  return (
    <main className="auth">
      <section className="auth-card">
        <header className="stack">
          <h1 className="t-title">Sign in to Whyspace</h1>
          <p className="muted">Whyspace remembers what your team decided and why.</p>
        </header>

        <form noValidate onSubmit={submit}>
          <label className="field">
            <span className="t-label">Email</span>
            <input
              className="input"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="field">
            <span className="t-label">Password</span>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="button button-primary" type="submit" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p className="muted">
          Got an invite code?{' '}
          <button className="link-button" type="button" onClick={onJoin}>
            Join your team
          </button>
        </p>
      </section>
    </main>
  )
}
