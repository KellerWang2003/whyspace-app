import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Illo } from '@/components/brand/illo/pieces'
import { INK } from '@/components/brand/illo/kit'
import { WhyspaceLockup } from '@/components/brand/logo'
import {
  errorText,
  joinWithInvite,
  previewInvite,
  sendResetLink,
  setNewPassword,
  signIn,
  type InvitePreview
} from '@/lib/data'
import { platform } from '@/lib/platform'
import { cn } from '@/lib/utils'

// Signing in, joining with an invite and resetting your password (Keller's pick, Nov 11: "Bunting on
// a wash" from the wireframe's #/playground/system/login). Art on the left in a leaf wash panel, the
// form on the right under the wordmark. The pilot has one workspace and people join it by invite, so
// there is no sign up.

/** The two halves: art on the left (hidden on narrow screens), the wordmark and the form on the right. The art
 *  panel sits the sheet's gap in from the window, so its corners are concentric with the window's, like the sheet. */
export function AuthSplit({ art, children }: { art?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid h-svh min-h-0 gap-3 bg-background p-(--sheet-gap) md:grid-cols-2">
      <aside
        className="relative hidden overflow-hidden rounded-sheet md:block"
        style={{ background: INK.wash.leaf }}
      >
        {art}
      </aside>
      <main className="relative flex min-w-0 flex-col items-center justify-center px-8 py-24">
        <Wordmark className="absolute top-9 left-1/2 -translate-x-1/2" />
        {children}
      </main>
    </div>
  )
}

/** The Welcome bunting, strung across the top of the panel. */
export const WelcomeArt = () => (
  <Illo name="welcome" className="absolute inset-x-0 top-[9%] h-auto w-full" />
)

/** The Whyspace lockup: stacked over the form (the main one), or beside the name in a corner. */
export function Wordmark({
  variant = 'stacked',
  className
}: {
  variant?: 'stacked' | 'beside'
  className?: string
}) {
  return (
    <WhyspaceLockup
      variant={variant}
      className={cn(variant === 'stacked' ? 'w-24' : 'w-32', className)}
    />
  )
}

const FORM = 'flex w-full max-w-[340px] flex-col gap-8'
const LINK = 'text-foreground underline underline-offset-4'

// "Invalid login credentials" is Supabase's word for a wrong email or password.
const signInText = (e: unknown) =>
  e instanceof Error && /invalid login credentials/i.test(e.message)
    ? 'That email and password don’t match.'
    : errorText(e)

export function SignIn({
  email: typed = '',
  onJoin,
  onForgot
}: {
  email?: string
  onJoin: () => void
  onForgot: (email: string) => void
}) {
  const id = useId()
  const [email, setEmail] = useState(typed)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!email.trim() || !password) return setError('Enter your email and password.')
    setBusy(true)
    setError(null)
    try {
      // Signing in switches the app to Today, so there's nothing else to do here.
      await signIn(email, password)
    } catch (err) {
      setError(signInText(err))
      setBusy(false)
    }
  }

  return (
    <AuthSplit art={<WelcomeArt />}>
      <form noValidate onSubmit={submit} className={FORM}>
        <h1 className="type-display">Welcome back</h1>
        <FieldGroup className="gap-5">
          <Field data-invalid={!!error || undefined}>
            <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
            <Input
              id={`${id}-email`}
              type="email"
              autoComplete="email"
              className="h-10"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field data-invalid={!!error || undefined}>
            <div className="flex items-baseline">
              <FieldLabel htmlFor={`${id}-pw`}>Password</FieldLabel>
              <button
                type="button"
                onClick={() => onForgot(email)}
                className="ml-auto text-sm text-muted-foreground hover:text-foreground"
              >
                Forgot?
              </button>
            </div>
            <Input
              id={`${id}-pw`}
              type="password"
              autoComplete="current-password"
              className="h-10"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <FieldError>{error}</FieldError>
          <Button type="submit" className="h-10" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
        </FieldGroup>
        <p className="text-sm text-muted-foreground">
          Got an invite code?{' '}
          <button type="button" onClick={onJoin} className={LINK}>
            Join your team
          </button>
        </p>
      </form>
    </AuthSplit>
  )
}

// Joining is invite only: the code says which workspace, project and email it's for.
export function Join({ onSignIn }: { onSignIn: () => void }) {
  const id = useId()
  const [code, setCode] = useState('')
  const [invite, setInvite] = useState<InvitePreview | null>(null)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function check(e: FormEvent) {
    e.preventDefault()
    if (!code.trim()) return setError('Enter your invite code.')
    setBusy(true)
    setError(null)
    try {
      const found = await previewInvite(code.trim())
      setInvite(found)
      setName(found.name ?? '')
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  async function join(e: FormEvent) {
    e.preventDefault()
    if (!invite?.has_account && !name.trim()) return setError('Add your name.')
    if (password.length < 8) return setError('Use at least 8 characters for your password.')
    setBusy(true)
    setError(null)
    try {
      // Joining signs you in at the end, which switches the app to Today.
      await joinWithInvite(code.trim(), name.trim(), password)
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  function another() {
    setInvite(null)
    setPassword('')
    setError(null)
  }

  return (
    <AuthSplit art={<WelcomeArt />}>
      {invite ? (
        <form noValidate onSubmit={join} className={FORM}>
          <div className="space-y-2">
            <h1 className="type-display">Join {invite.project_name}</h1>
            <p className="text-sm text-muted-foreground">
              {invite.invited_by_name
                ? `${invite.invited_by_name} invited ${invite.email} to ${invite.workspace_name}.`
                : `This invite is for ${invite.email}, at ${invite.workspace_name}.`}
              {invite.has_account
                ? ' You already have an account. Enter its password to join.'
                : ''}
            </p>
          </div>
          <FieldGroup className="gap-5">
            {!invite.has_account && (
              <Field>
                <FieldLabel htmlFor={`${id}-name`}>Your name</FieldLabel>
                <Input
                  id={`${id}-name`}
                  autoComplete="name"
                  className="h-10"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>
            )}
            <Field data-invalid={!!error || undefined}>
              <FieldLabel htmlFor={`${id}-pw`}>
                {invite.has_account ? 'Password' : 'Choose a password'}
              </FieldLabel>
              <Input
                id={`${id}-pw`}
                type="password"
                autoComplete={invite.has_account ? 'current-password' : 'new-password'}
                className="h-10"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {!invite.has_account && <FieldDescription>At least 8 characters.</FieldDescription>}
            </Field>
            <FieldError>{error}</FieldError>
            <Button type="submit" className="h-10" disabled={busy}>
              {busy ? 'Joining…' : `Join ${invite.project_name}`}
            </Button>
          </FieldGroup>
          <p className="text-sm text-muted-foreground">
            <button type="button" onClick={another} className={LINK}>
              Use a different code
            </button>
          </p>
        </form>
      ) : (
        <form noValidate onSubmit={check} className={FORM}>
          <div className="space-y-2">
            <h1 className="type-display">Join your team</h1>
            <p className="text-sm text-muted-foreground">
              Enter the invite code a teammate sent you.
            </p>
          </div>
          <FieldGroup className="gap-5">
            <Field data-invalid={!!error || undefined}>
              <FieldLabel htmlFor={`${id}-code`}>Invite code</FieldLabel>
              <Input
                id={`${id}-code`}
                placeholder="ABCD-2345"
                autoComplete="off"
                spellCheck={false}
                className="h-10"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
              />
            </Field>
            <FieldError>{error}</FieldError>
            <Button type="submit" className="h-10" disabled={busy}>
              {busy ? 'Checking…' : 'Continue'}
            </Button>
          </FieldGroup>
          <p className="text-sm text-muted-foreground">
            Already have an account?{' '}
            <button type="button" onClick={onSignIn} className={LINK}>
              Sign in
            </button>
          </p>
        </form>
      )}
    </AuthSplit>
  )
}

// What went wrong with a reset, and which field it's about. Supabase's error codes first, with its
// English messages as a fallback.
type Problem = { text: string; field?: 'email' | 'password' | 'confirm' }

function resetProblem(e: unknown): Problem {
  const code = e && typeof e === 'object' && 'code' in e ? e.code : undefined
  const message = e instanceof Error ? e.message : ''
  if (code === 'same_password' || /different from the old password/i.test(message))
    return { text: 'Use a different password from your old one.', field: 'password' }
  if (code === 'weak_password') return { text: errorText(e), field: 'password' }
  if (/invalid format|validate email/i.test(message))
    return { text: 'That email address doesn’t look right.', field: 'email' }
  const wait = message.match(/after (\d+) seconds?/i)
  if (wait) return { text: `Wait ${wait[1]} seconds, then try again.` }
  if (/rate limit/i.test(message) || (typeof code === 'string' && code.includes('rate_limit')))
    return { text: 'Too many tries. Wait a few minutes, then try again.' }
  return { text: errorText(e) }
}

const LINK_EXPIRED: Problem = {
  text: 'That link doesn’t work anymore. It may be used or expired. Send yourself a new one.'
}

// Forgot your password: your email, then Supabase emails a link. The link opens the web app, where
// you choose the new password (NewPassword, below). From the desktop app it opens in the browser,
// and then you come back and sign in with the new password. A link that was used or has expired
// opens here, to send a new one.
export function ResetPassword({
  email: typed,
  expired = false,
  onSignIn
}: {
  email: string
  expired?: boolean
  onSignIn: (email: string) => void
}) {
  const id = useId()
  const [email, setEmail] = useState(typed)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState<'send' | 'again' | null>(null)
  const [problem, setProblem] = useState<Problem | null>(expired ? LINK_EXPIRED : null)

  async function send(e: FormEvent) {
    e.preventDefault()
    if (!email.trim()) return setProblem({ text: 'Enter your email.', field: 'email' })
    setBusy('send')
    setProblem(null)
    try {
      await sendResetLink(email)
      setSent(true)
    } catch (err) {
      setProblem(resetProblem(err))
    } finally {
      setBusy(null)
    }
  }

  async function sendAgain() {
    setBusy('again')
    setProblem(null)
    try {
      await sendResetLink(email)
      toast('New link sent')
    } catch (err) {
      setProblem(resetProblem(err))
    } finally {
      setBusy(null)
    }
  }

  function otherEmail() {
    setSent(false)
    setProblem(null)
  }

  return (
    <AuthSplit art={<WelcomeArt />}>
      {sent ? (
        <div className={FORM}>
          <div className="space-y-2">
            <h1 className="type-display">Check your email</h1>
            <p className="text-sm text-muted-foreground">
              If {email.trim()} has a Whyspace account, we sent it a link to choose a new password.
              {platform.kind === 'desktop' &&
                ' It opens in your browser. Then come back and sign in here with the new password.'}
            </p>
          </div>
          <FieldGroup className="gap-5">
            <FieldError>{problem?.text}</FieldError>
            <Button type="button" className="h-10" onClick={() => onSignIn(email)}>
              Back to sign in
            </Button>
          </FieldGroup>
          <p className="text-sm text-muted-foreground">
            Didn’t get it?{' '}
            <button type="button" onClick={sendAgain} disabled={!!busy} className={LINK}>
              {busy === 'again' ? 'Sending…' : 'Send it again'}
            </button>{' '}
            or{' '}
            <button type="button" onClick={otherEmail} disabled={!!busy} className={LINK}>
              use a different email
            </button>
            .
          </p>
        </div>
      ) : (
        <form noValidate onSubmit={send} className={FORM}>
          <div className="space-y-2">
            <h1 className="type-display">Reset your password</h1>
            <p className="text-sm text-muted-foreground">
              Enter your email, and we’ll send you a link to choose a new password.
            </p>
          </div>
          <FieldGroup className="gap-5">
            <Field data-invalid={problem?.field === 'email' || undefined}>
              <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
              <Input
                id={`${id}-email`}
                type="email"
                autoComplete="email"
                className="h-10"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <FieldError>{problem?.text}</FieldError>
            <Button type="submit" className="h-10" disabled={!!busy}>
              {busy ? 'Sending…' : 'Send link'}
            </Button>
          </FieldGroup>
          <p className="text-sm text-muted-foreground">
            Remembered it?{' '}
            <button type="button" onClick={() => onSignIn(email)} className={LINK}>
              Sign in
            </button>
          </p>
        </form>
      )}
    </AuthSplit>
  )
}

// The reset link opens the web app signed in, on this screen: the new password, twice. Saving opens
// the app.
export function NewPassword({ email, onDone }: { email?: string; onDone: () => void }) {
  const id = useId()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (password.length < 8)
      return setProblem({ text: 'Use at least 8 characters for your password.', field: 'password' })
    if (confirm !== password)
      return setProblem({ text: 'Those passwords don’t match.', field: 'confirm' })
    setBusy(true)
    setProblem(null)
    try {
      await setNewPassword(password)
      toast('Password changed')
      onDone()
    } catch (err) {
      setProblem(resetProblem(err))
      setBusy(false)
    }
  }

  return (
    <AuthSplit art={<WelcomeArt />}>
      <form noValidate onSubmit={save} className={FORM}>
        <div className="space-y-2">
          <h1 className="type-display">Choose a new password</h1>
          {email && <p className="text-sm text-muted-foreground">For {email}.</p>}
        </div>
        <FieldGroup className="gap-5">
          <Field data-invalid={problem?.field === 'password' || undefined}>
            <FieldLabel htmlFor={`${id}-pw`}>New password</FieldLabel>
            <Input
              id={`${id}-pw`}
              type="password"
              autoComplete="new-password"
              className="h-10"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <FieldDescription>At least 8 characters.</FieldDescription>
          </Field>
          <Field data-invalid={problem?.field === 'confirm' || undefined}>
            <FieldLabel htmlFor={`${id}-confirm`}>Confirm new password</FieldLabel>
            <Input
              id={`${id}-confirm`}
              type="password"
              autoComplete="new-password"
              className="h-10"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </Field>
          <FieldError>{problem?.text}</FieldError>
          <Button type="submit" className="h-10" disabled={busy}>
            {busy ? 'Saving…' : 'Save password'}
          </Button>
        </FieldGroup>
      </form>
    </AuthSplit>
  )
}
