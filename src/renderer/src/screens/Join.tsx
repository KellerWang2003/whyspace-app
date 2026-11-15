import { useId, useState } from 'react'
import { errorText, joinWithInvite, previewInvite, type InvitePreview } from '../lib/data'
import Button from '../components/Button'
import Field, { FieldDescription, FieldError, FieldLabel } from '../components/Field'
import Input from '../components/Input'

type Props = { onSignIn: () => void }

// Joining is invite-only: the code says which workspace, project and email it is for.
export default function Join({ onSignIn }: Props): React.JSX.Element {
  const [code, setCode] = useState('')
  const [invite, setInvite] = useState<InvitePreview | null>(null)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const id = useId()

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
              <Field>
                <FieldLabel htmlFor={`${id}-name`}>Your name</FieldLabel>
                <Input
                  id={`${id}-name`}
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor={`${id}-password`}>
                {invite.has_account ? 'Password' : 'Choose a password'}
              </FieldLabel>
              <Input
                id={`${id}-password`}
                type="password"
                autoComplete={invite.has_account ? 'current-password' : 'new-password'}
                aria-describedby={invite.has_account ? undefined : `${id}-password-note`}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {!invite.has_account && (
                <FieldDescription id={`${id}-password-note`}>
                  At least 8 characters.
                </FieldDescription>
              )}
            </Field>
            <FieldError>{error}</FieldError>
            <Button type="submit" disabled={busy}>
              {busy ? 'Joining…' : `Join ${invite.project_name}`}
            </Button>
            <Button variant="link" className="inline-link" onClick={tryAnotherCode}>
              Use a different code
            </Button>
          </form>
        ) : (
          <form noValidate onSubmit={checkCode}>
            <Field>
              <FieldLabel htmlFor={`${id}-code`}>Invite code</FieldLabel>
              <Input
                id={`${id}-code`}
                placeholder="ABCD-2345"
                autoComplete="off"
                spellCheck={false}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
              />
            </Field>
            <FieldError>{error}</FieldError>
            <Button type="submit" disabled={busy}>
              {busy ? 'Checking…' : 'Continue'}
            </Button>
          </form>
        )}

        <p className="muted">
          Already have an account?{' '}
          <Button variant="link" className="inline-link" onClick={onSignIn}>
            Sign in
          </Button>
        </p>
      </section>
    </main>
  )
}
