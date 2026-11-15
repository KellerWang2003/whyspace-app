import { useId, useState } from 'react'
import { supabase } from '../lib/supabase'
import Button from '../components/Button'
import Field, { FieldError, FieldLabel } from '../components/Field'
import Input from '../components/Input'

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
  const id = useId()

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
          <Field>
            <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
            <Input
              id={`${id}-email`}
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-password`}>Password</FieldLabel>
            <Input
              id={`${id}-password`}
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <FieldError>{error}</FieldError>
          <Button type="submit" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>

        <p className="muted">
          Got an invite code?{' '}
          <Button variant="link" className="inline-link" onClick={onJoin}>
            Join your team
          </Button>
        </p>
        {/* Only while developing: the Components screen, with every component in every state. */}
        {import.meta.env.DEV && (
          <a className="dev-link" href="#/dev">
            Components
          </a>
        )}
      </section>
    </main>
  )
}
