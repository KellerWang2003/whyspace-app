import { useId, useState } from 'react'
import { X } from 'lucide-react'
import { createInvite, errorText, type Project } from '../lib/data'
import Button from './Button'
import Field, { FieldError, FieldLabel } from './Field'
import Input from './Input'

type Props = { project: Project; onClose: () => void }

// Any member can invite someone. The code is shown once and only works for that email.
export default function InviteSomeone({ project, onClose }: Props): React.JSX.Element {
  const [email, setEmail] = useState('')
  const [invite, setInvite] = useState<{ code: string; email: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const id = useId()

  async function submit(event: React.SubmitEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!email.trim()) {
      setError('Enter their email.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const to = email.trim()
      setInvite({ code: await createInvite(project.id, to), email: to })
      setEmail('')
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  async function copy(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      setError('Copying didn’t work. Select the code and copy it yourself.')
    }
  }

  function inviteAnother(): void {
    setInvite(null)
    setCopied(false)
    setError(null)
  }

  return (
    <section className="card" aria-labelledby={`${id}-heading`}>
      <div className="row row-between">
        <h2 id={`${id}-heading`} className="t-heading">
          Invite someone to {project.name}
        </h2>
        <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
          <X />
        </Button>
      </div>

      {invite ? (
        <div className="stack">
          <p>
            Send this code to {invite.email}. It works once, for 14 days, and only with that email.
          </p>
          <div className="row">
            <span className="invite-code">{invite.code}</span>
            <Button variant="outline" onClick={() => copy(invite.code)}>
              {copied ? 'Copied' : 'Copy code'}
            </Button>
          </div>
          <p className="t-caption muted">
            You won&rsquo;t see this code again after you close this.
          </p>
          <div>
            <Button variant="link" className="inline-link" onClick={inviteAnother}>
              Invite someone else
            </Button>
          </div>
        </div>
      ) : (
        <form className="invite-form" noValidate onSubmit={submit}>
          <Field>
            <FieldLabel htmlFor={`${id}-email`}>Their email</FieldLabel>
            <Input
              id={`${id}-email`}
              type="email"
              autoComplete="off"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Button type="submit" disabled={busy}>
            {busy ? 'Creating…' : 'Create invite code'}
          </Button>
        </form>
      )}

      <FieldError>{error}</FieldError>
    </section>
  )
}
