import { useState } from 'react'
import { errorText, joinWithInvite, previewInvite, type InvitePreview } from '../lib/data'

type Props = { onSignIn: () => void }

// Joining is invite-only: the code says which workspace, project and email it is for.
export default function Join({ onSignIn }: Props): React.JSX.Element {
  const [code, setCode] = useState('')
  const [invite, setInvite] = useState<InvitePreview | null>(null)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function checkCode(event: React.SubmitEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!code.trim()) {
      setError('Enter your invite code.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const found = await previewInvite(code)
      setInvite(found)
      setName(found.name ?? '')
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  async function join(event: React.SubmitEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!invite?.has_account && !name.trim()) {
      setError('Add your name.')
      return
    }
    if (password.length < 8) {
      setError('Use at least 8 characters for your password.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      // Signing in at the end switches the app to Home.
      await joinWithInvite(code, name, password)
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  function tryAnotherCode(): void {
    setInvite(null)
    setPassword('')
    setError(null)
  }

  return (
    <main className="auth">
      <section className="auth-card">
        <header className="stack">
          <h1 className="t-title">Join your team</h1>
          <p className="muted">
            {invite
              ? invite.has_account
                ? 'You already have a Whyspace account. Enter its password to join.'
                : 'Set a password and you are in.'
              : 'Enter the invite code a teammate sent you.'}
          </p>
        </header>

        {invite ? (
          <form noValidate onSubmit={join}>
            <div className="invite-summary">
              <p className="t-section">
                {invite.project_name} at {invite.workspace_name}
              </p>
              <p className="muted">
                {invite.invited_by_name
                  ? `${invite.invited_by_name} invited ${invite.email}.`
                  : `This invite is for ${invite.email}.`}
              </p>
            </div>
            {!invite.has_account && (
              <label className="field">
                <span className="t-label">Your name</span>
                <input
                  className="input"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
            )}
            <label className="field">
              <span className="t-label">
                {invite.has_account ? 'Password' : 'Choose a password'}
              </span>
              <input
                className="input"
                type="password"
                autoComplete={invite.has_account ? 'current-password' : 'new-password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {!invite.has_account && (
                <span className="t-caption muted">At least 8 characters.</span>
              )}
            </label>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button className="button button-primary" type="submit" disabled={busy}>
              {busy ? 'Joining…' : `Join ${invite.project_name}`}
            </button>
            <button className="link-button" type="button" onClick={tryAnotherCode}>
              Use a different code
            </button>
          </form>
        ) : (
          <form noValidate onSubmit={checkCode}>
            <label className="field">
              <span className="t-label">Invite code</span>
              <input
                className="input"
                placeholder="ABCD-2345"
                autoComplete="off"
                spellCheck={false}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
              />
            </label>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button className="button button-primary" type="submit" disabled={busy}>
              {busy ? 'Checking…' : 'Continue'}
            </button>
          </form>
        )}

        <p className="muted">
          Already have an account?{' '}
          <button className="link-button" type="button" onClick={onSignIn}>
            Sign in
          </button>
        </p>
      </section>
    </main>
  )
}
