import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Illo } from '@/components/brand/illo/pieces'
import { INK } from '@/components/brand/illo/kit'
import { WhyspaceLockup } from '@/components/brand/logo'
import { WelcomeBadge, WelcomeLine } from '@/components/brand/welcome-art'
import { accountProblem, type Problem } from '@/lib/account-problems'
import {
  acceptInvite,
  errorText,
  isTheirAnswer,
  previewInvite,
  resendConfirmation,
  sendResetLink,
  setNewPassword,
  signIn,
  signUp,
  type InvitePreview
} from '@/lib/data'
import { INVITE_ONLY } from '@/lib/invite-only'
import { platform } from '@/lib/platform'
import { replaceRoute } from '@/lib/router'
import { cn } from '@/lib/utils'
import { chooseWorkspace } from '@/lib/workspace'

// The ways in: signing in, creating an account, joining with the link from an invite email, and
// resetting your password (from the wireframe's #/playground/system/login). Art on the left in a
// leaf wash panel (Keller, Dec 6): the Line when you come back, the Badge with your name on it
// when you're new (components/brand/welcome-art.tsx). The form on the right under
// the wordmark. Naming a workspace, or joining one, comes after (screens/welcome.tsx).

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

/** The tied cards, in the middle of the panel. */
export const WorkspaceArt = () => (
  <Illo
    name="create-workspace"
    className="absolute top-1/2 left-1/2 h-[46%] -translate-x-1/2 -translate-y-1/2"
  />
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

export const FORM = 'flex w-full max-w-[340px] flex-col gap-8'
export const LINK = 'text-foreground underline underline-offset-4'

// "Invalid login credentials" is Supabase's word for a wrong email or password. An email that
// isn't confirmed yet gets the offer to send its link again.
function signInProblem(e: unknown, email: string): Problem {
  const code = e && typeof e === 'object' && 'code' in e ? e.code : undefined
  if (
    code === 'invalid_credentials' ||
    (e instanceof Error && /invalid login credentials/i.test(e.message))
  )
    return { text: 'That email and password don’t match.' }
  const problem = accountProblem(e)
  return problem.unconfirmed
    ? { ...problem, text: `Confirm your email first. We sent a link to ${email.trim()}.` }
    : problem
}

export function SignIn({
  email,
  note,
  onSignUp,
  onForgot
}: {
  email?: string
  // Why you landed here, when a link from an email didn't work.
  note?: string
  onSignUp: (email: string) => void
  onForgot: (email: string) => void
}) {
  return (
    <AuthSplit art={<WelcomeLine />}>
      <SignInForm
        className={FORM}
        email={email}
        onForgot={onForgot}
        onSignUp={onSignUp}
        heading={
          <div className="space-y-2">
            <h1 className="type-display">Welcome back</h1>
            {note && <p className="text-sm text-muted-foreground">{note}</p>}
          </div>
        }
      />
    </AuthSplit>
  )
}

/** Signing in: the heading it's given, the email and password, what went wrong, and the button.
 *  Sign-in's own page puts it beside the art (SignIn); the allow page puts it in its column, when
 *  an AI tool sends someone who isn't signed in (screens/allow-tool.tsx). Without `onSignUp`
 *  there's no "Create an account" under it. */
export function SignInForm({
  email: typed = '',
  heading,
  onForgot,
  onSignUp,
  className
}: {
  email?: string
  heading: ReactNode
  onForgot: (email: string) => void
  onSignUp?: (email: string) => void
  className?: string
}) {
  const id = useId()
  const [email, setEmail] = useState(typed)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<'in' | 'again' | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const invalid = (!!problem && !problem.unconfirmed) || undefined

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!email.trim() || !password) return setProblem({ text: 'Enter your email and password.' })
    setBusy('in')
    setProblem(null)
    try {
      // Signing in switches the app to Today, or the allow page to the request, so there's
      // nothing else to do here.
      await signIn(email, password)
    } catch (err) {
      setProblem(signInProblem(err, email))
      setBusy(null)
    }
  }

  async function sendAgain() {
    setBusy('again')
    try {
      await resendConfirmation(email)
      toast('New link sent')
    } catch (err) {
      setProblem(accountProblem(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <form noValidate onSubmit={submit} className={className}>
      {heading}
      <FieldGroup className="gap-5">
        <Field data-invalid={invalid}>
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
        {/* Forgot? comes after Sign in in the page, so Tab goes email, password, Sign in, then
            Forgot?; it's drawn in the password label's row, over a hidden copy that keeps its room. */}
        <div className="relative flex flex-col gap-5">
          <Field data-invalid={invalid}>
            <div className="flex items-baseline">
              <FieldLabel htmlFor={`${id}-pw`}>Password</FieldLabel>
              <span aria-hidden className="invisible ml-auto text-sm">
                Forgot?
              </span>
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
          {problem && (
            <FieldError>
              {problem.text}
              {problem.unconfirmed && (
                <>
                  {' '}
                  <button type="button" onClick={sendAgain} disabled={!!busy} className={LINK}>
                    {busy === 'again' ? 'Sending…' : 'Send it again'}
                  </button>
                </>
              )}
            </FieldError>
          )}
          <Button type="submit" className="h-10" disabled={busy === 'in'}>
            {busy === 'in' ? 'Signing in…' : 'Sign in'}
          </Button>
          <button
            type="button"
            onClick={() => onForgot(email)}
            className="absolute top-0 right-0 text-sm text-muted-foreground hover:text-foreground"
          >
            Forgot?
          </button>
        </div>
      </FieldGroup>
      {onSignUp && (
        <p className="text-sm text-muted-foreground">
          New to Whyspace?{' '}
          <button type="button" onClick={() => onSignUp(email)} className={LINK}>
            Create an account
          </button>
        </p>
      )}
    </form>
  )
}

// Creating an account: your name, your email and a password. Supabase emails a link to confirm the
// address, and "Check your email" shows until it's opened. The link opens the web app signed in,
// on naming your workspace (screens/welcome.tsx).
//
// Closed for now (lib/invite-only.ts): the page is here and its form is disabled, with a line
// that says creating an account is coming soon. Someone with an invite creates theirs on Join.
export function SignUp({
  email: typed = '',
  closed = INVITE_ONLY,
  onSignIn
}: {
  email?: string
  closed?: boolean
  onSignIn: (email: string) => void
}) {
  const id = useId()
  const [name, setName] = useState('')
  const [email, setEmail] = useState(typed)
  const [password, setPassword] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState<'create' | 'again' | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)

  async function create(e: FormEvent) {
    e.preventDefault()
    if (closed) return
    if (!name.trim()) return setProblem({ text: 'Add your name.', field: 'name' })
    if (!email.trim()) return setProblem({ text: 'Enter your email.', field: 'email' })
    if (password.length < 8)
      return setProblem({ text: 'Use at least 8 characters for your password.', field: 'password' })
    setBusy('create')
    setProblem(null)
    try {
      await signUp({ name, email, password })
      setSent(true)
    } catch (err) {
      setProblem(accountProblem(err))
    } finally {
      setBusy(null)
    }
  }

  async function sendAgain() {
    setBusy('again')
    setProblem(null)
    try {
      await resendConfirmation(email)
      toast('New link sent')
    } catch (err) {
      setProblem(accountProblem(err))
    } finally {
      setBusy(null)
    }
  }

  function otherEmail() {
    setSent(false)
    setProblem(null)
  }

  return (
    <AuthSplit art={<WelcomeBadge name={name} />}>
      {sent ? (
        <div className={FORM}>
          <div className="space-y-2">
            <h1 className="type-display">Check your email</h1>
            <p className="text-sm text-muted-foreground">
              We sent a link to {email.trim()}. Open it to confirm your email.
              {platform.kind === 'desktop' &&
                ' It opens in your browser. Then come back and sign in here.'}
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
        <form noValidate onSubmit={create} className={FORM}>
          <div className="space-y-2">
            <h1 className="type-display">Create your account</h1>
            {closed && (
              <p className="text-sm text-muted-foreground">
                Creating an account is coming soon. For now, ask a teammate to invite you.
              </p>
            )}
          </div>
          <FieldGroup className="gap-5">
            <Field
              data-disabled={closed || undefined}
              data-invalid={problem?.field === 'name' || undefined}
            >
              <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
              <Input
                id={`${id}-name`}
                autoComplete="name"
                className="h-10"
                disabled={closed}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field
              data-disabled={closed || undefined}
              data-invalid={problem?.field === 'email' || undefined}
            >
              <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
              <Input
                id={`${id}-email`}
                type="email"
                autoComplete="email"
                className="h-10"
                disabled={closed}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field
              data-disabled={closed || undefined}
              data-invalid={problem?.field === 'password' || undefined}
            >
              <FieldLabel htmlFor={`${id}-pw`}>Password</FieldLabel>
              <Input
                id={`${id}-pw`}
                type="password"
                autoComplete="new-password"
                className="h-10"
                disabled={closed}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {!closed && <FieldDescription>At least 8 characters.</FieldDescription>}
            </Field>
            <FieldError>{problem?.text}</FieldError>
            <Button type="submit" className="h-10" disabled={closed || !!busy}>
              {busy ? 'Creating…' : 'Create account'}
            </Button>
          </FieldGroup>
          <p className="text-sm text-muted-foreground">
            Have an account?{' '}
            <button type="button" onClick={() => onSignIn(email)} className={LINK}>
              Sign in
            </button>
          </p>
        </form>
      )}
    </AuthSplit>
  )
}

/** A way in that has nothing to fill in: what happened, in a line or two, and what to do next. */
function Notice({
  title,
  children,
  actions
}: {
  title: string
  children?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className={FORM}>
      <div className="space-y-2">
        <h1 className="type-display">{title}</h1>
        {children && <p className="text-sm text-muted-foreground">{children}</p>}
      </div>
      {actions && <div className="flex flex-col gap-3">{actions}</div>}
    </div>
  )
}

const Checking = ({ children }: { children: ReactNode }) => (
  <p role="status" className="text-sm text-muted-foreground">
    {children}
  </p>
)

// A workspace's name can be long. The button names it only when it fits.
const joinLabel = (workspace: string) =>
  workspace.length <= 24 ? `Join ${workspace}` : 'Join the workspace'

// The link in an invite email opens here. It says which workspace (and project) and which email
// it's for, and whoever holds it reads that inbox, so there's nothing to confirm: your name and a
// password, and you're in. An email that already has an account joins with its password.
export function Join({
  code,
  onSignIn,
  onForgot
}: {
  code: string
  onSignIn: (email?: string) => void
  onForgot: (email: string) => void
}) {
  const id = useId()
  // undefined while the link is checked, null when it doesn't work anymore.
  const [invite, setInvite] = useState<InvitePreview | null>()
  const [unchecked, setUnchecked] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)

  useEffect(() => {
    let live = true
    previewInvite(code).then(
      (found) => {
        if (!live) return
        setInvite(found)
        setName(found?.name ?? '')
      },
      (e) => live && setUnchecked(errorText(e))
    )
    return () => {
      live = false
    }
  }, [code, tries])

  async function join(e: FormEvent) {
    e.preventDefault()
    if (!invite) return
    if (!invite.has_account && !name.trim())
      return setProblem({ text: 'Add your name.', field: 'name' })
    // An account's password is whatever it is. A new one has to be long enough.
    if (invite.has_account && !password)
      return setProblem({ text: 'Enter your password.', field: 'password' })
    if (!invite.has_account && password.length < 8)
      return setProblem({ text: 'Use at least 8 characters for your password.', field: 'password' })
    setBusy(true)
    setProblem(null)
    let email: string
    try {
      const joined = await acceptInvite(code, name.trim(), password)
      email = joined.email
      // The invite is used, so its link has nothing left to do: the app opens on Today, in the
      // workspace it was for.
      chooseWorkspace(joined.workspace_id)
      replaceRoute('/today')
    } catch (err) {
      setProblem({ text: errorText(err), field: isTheirAnswer(err) ? 'password' : undefined })
      return setBusy(false)
    }
    try {
      // Signing in switches the app to Today.
      await signIn(email, password)
    } catch {
      toast('You’re in. Sign in to open Whyspace.')
      onSignIn(email)
    }
  }

  if (unchecked)
    return (
      <AuthSplit art={<WelcomeBadge name={name} />}>
        <Notice
          title="Whyspace couldn’t check your invite"
          actions={
            <Button
              className="h-10"
              onClick={() => {
                setUnchecked(null)
                setTries((n) => n + 1)
              }}
            >
              Try again
            </Button>
          }
        >
          {unchecked}
        </Notice>
      </AuthSplit>
    )
  if (invite === undefined)
    return (
      <AuthSplit art={<WelcomeBadge name={name} />}>
        <Checking>Checking your invite…</Checking>
      </AuthSplit>
    )
  if (!invite)
    return (
      <AuthSplit art={<WelcomeBadge name={name} />}>
        <Notice
          title="This invite doesn’t work anymore"
          actions={
            <Button className="h-10" onClick={() => onSignIn()}>
              Go to sign in
            </Button>
          }
        >
          If you already joined, sign in. If not, ask whoever invited you to send a new one.
        </Notice>
      </AuthSplit>
    )

  const where = invite.project_name
    ? `${invite.project_name} in ${invite.workspace_name}`
    : invite.workspace_name
  return (
    <AuthSplit art={<WelcomeBadge name={name} />}>
      <form noValidate onSubmit={join} className={FORM}>
        <div className="space-y-2">
          <h1 className="type-display">Join {invite.workspace_name}</h1>
          <p className="text-sm text-muted-foreground">
            {invite.invited_by_name
              ? `${invite.invited_by_name} invited ${invite.email} to ${where}.`
              : `This invite is for ${invite.email}, to ${where}.`}
            {invite.has_account ? ' You already have an account. Enter its password to join.' : ''}
          </p>
        </div>
        <FieldGroup className="gap-5">
          {!invite.has_account && (
            <Field data-invalid={problem?.field === 'name' || undefined}>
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
          {/* Forgot? comes after Join in the page, so Tab goes password, Join, then Forgot?; it's
              drawn in the password label's row, over a hidden copy that keeps its room. */}
          <div className="relative flex flex-col gap-5">
            <Field data-invalid={problem?.field === 'password' || undefined}>
              <div className="flex items-baseline">
                <FieldLabel htmlFor={`${id}-pw`}>
                  {invite.has_account ? 'Password' : 'Choose a password'}
                </FieldLabel>
                {invite.has_account && (
                  <span aria-hidden className="invisible ml-auto text-sm">
                    Forgot?
                  </span>
                )}
              </div>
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
            <FieldError>{problem?.text}</FieldError>
            <Button type="submit" className="h-10" disabled={busy}>
              {busy ? 'Joining…' : joinLabel(invite.workspace_name)}
            </Button>
            {invite.has_account && (
              <button
                type="button"
                onClick={() => onForgot(invite.email)}
                className="absolute top-0 right-0 text-sm text-muted-foreground hover:text-foreground"
              >
                Forgot?
              </button>
            )}
          </div>
        </FieldGroup>
        <p className="text-sm text-muted-foreground">
          Not {invite.email}?{' '}
          <button type="button" onClick={() => onSignIn()} className={LINK}>
            Sign in with another email
          </button>
        </p>
      </form>
    </AuthSplit>
  )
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
  signedIn = false,
  onSignIn
}: {
  email: string
  expired?: boolean
  /** Opened from a security email while signed in: the way back opens the app instead of sign in. */
  signedIn?: boolean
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
      setProblem(accountProblem(err))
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
      setProblem(accountProblem(err))
    } finally {
      setBusy(null)
    }
  }

  function otherEmail() {
    setSent(false)
    setProblem(null)
  }

  return (
    <AuthSplit art={<WelcomeLine />}>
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
              {signedIn ? 'Back to Whyspace' : 'Back to sign in'}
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
              {signedIn ? 'Open Whyspace' : 'Sign in'}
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
      setProblem(accountProblem(err))
      setBusy(false)
    }
  }

  return (
    <AuthSplit art={<WelcomeLine />}>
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
