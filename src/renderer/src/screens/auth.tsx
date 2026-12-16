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
  createInvitedAccount,
  errorText,
  confirmSignUp,
  isTheirAnswer,
  previewInvite,
  redeemResetKey,
  resendConfirmation,
  sendResetLink,
  setNewPassword,
  signIn,
  signOut,
  signUp,
  type InvitePreview
} from '@/lib/data'
import { INVITE_ONLY } from '@/lib/invite-only'
import { platform } from '@/lib/platform'
import { cn } from '@/lib/utils'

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
    name={((typeof localStorage !== 'undefined' && localStorage.getItem('mock-illo')) || 'create-workspace') as 'create-workspace'}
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

// 400px keeps every form's title on one line ("Choose a new password" is the longest, at 387px);
// at 340 "Create your workspace" broke in two (Keller, Dec 12).
export const FORM = 'flex w-full max-w-100 flex-col gap-8'
export const LINK = 'text-foreground underline underline-offset-4'

// "Invalid login credentials" is Supabase's word for a wrong email or password. An email that
// isn't confirmed yet gets the offer of a code to confirm it.
function signInProblem(e: unknown): Problem {
  const code = e && typeof e === 'object' && 'code' in e ? e.code : undefined
  if (
    code === 'invalid_credentials' ||
    (e instanceof Error && /invalid login credentials/i.test(e.message))
  )
    return { text: 'That email and password don’t match.' }
  return accountProblem(e)
}

// How many numbers the sign-up email's code has. Supabase sets it (Authentication › Sign In /
// Providers › Email › Email OTP Length), so the two change together.
const CODE_LENGTH = 6

/** The code from the email, one box per number. The boxes are drawn over one plain field, so
 *  pasting, deleting and the phone's or Mac's offer to fill in a code from the email all work. */
function CodeField({
  id,
  value,
  onChange,
  invalid,
  disabled
}: {
  id: string
  value: string
  onChange: (code: string) => void
  invalid?: boolean
  disabled?: boolean
}) {
  const [focused, setFocused] = useState(false)
  const at = Math.min(value.length, CODE_LENGTH - 1)
  return (
    <div className="relative">
      <input
        id={id}
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        maxLength={CODE_LENGTH}
        value={value}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))}
        className="absolute inset-0 w-full cursor-text opacity-0 disabled:cursor-not-allowed"
      />
      <div aria-hidden className="flex gap-2">
        {Array.from({ length: CODE_LENGTH }, (_, i) => (
          <div
            key={i}
            className={cn(
              'flex h-12 flex-1 items-center justify-center rounded-md border border-input bg-paper text-lg font-medium tabular-nums transition-[color,box-shadow]',
              focused && i === at && 'border-ring ring-[3px] ring-ring/50',
              invalid && 'border-destructive',
              disabled && 'opacity-50'
            )}
          >
            {value[i]}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Confirming your email with the code it was sent (Keller, Dec 12): type it here and you're
 *  signed in, on the desktop app or the web, with no trip through the browser. Signing in moves
 *  the app on to naming your workspace, so there's nothing else to do here. */
function ConfirmCode({
  email,
  other,
  className = FORM
}: {
  email: string
  // The way out: a different email after creating an account, back to sign in from there.
  other: { label: string; onClick: () => void }
  className?: string
}) {
  const id = useId()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<'check' | 'again' | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  // Back in the boxes after a wrong code or a new one, so the next code can be typed at once.
  const refocus = () => document.getElementById(`${id}-code`)?.focus()

  async function check(typed = code) {
    if (typed.length < CODE_LENGTH)
      return setProblem({ text: `Enter the ${CODE_LENGTH} numbers from the email.`, field: 'code' })
    setBusy('check')
    setProblem(null)
    try {
      await confirmSignUp(email, typed)
    } catch (err) {
      setProblem(accountProblem(err))
      setBusy(null)
      refocus()
    }
  }

  // The last number checks the code, so a pasted or filled-in code needs no press.
  function type(typed: string) {
    if (busy === 'check') return
    setCode(typed)
    if (problem) setProblem(null)
    if (typed.length === CODE_LENGTH && typed !== code) void check(typed)
  }

  async function sendAgain() {
    setBusy('again')
    setProblem(null)
    try {
      await resendConfirmation(email)
      setCode('')
      toast('New code sent')
      refocus()
    } catch (err) {
      setProblem(accountProblem(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void check()
      }}
      className={className}
    >
      <div className="space-y-2">
        <h1 className="type-display">Check your email</h1>
        <p className="text-sm text-muted-foreground">
          We sent a code to {email.trim()}. Type it here.
        </p>
      </div>
      <FieldGroup className="gap-5">
        <Field data-invalid={!!problem || undefined}>
          <FieldLabel htmlFor={`${id}-code`} className="sr-only">
            Code
          </FieldLabel>
          <CodeField id={`${id}-code`} value={code} onChange={type} invalid={!!problem} />
        </Field>
        <FieldError>{problem?.text}</FieldError>
        <Button type="submit" className="h-10" disabled={!!busy}>
          {busy === 'check' ? 'Checking…' : 'Continue'}
        </Button>
      </FieldGroup>
      <p className="text-sm text-muted-foreground">
        Didn’t get it? Look in spam or junk,{' '}
        <button type="button" onClick={sendAgain} disabled={!!busy} className={LINK}>
          {busy === 'again' ? 'Sending…' : 'send a new code'}
        </button>
        , or{' '}
        <button type="button" onClick={other.onClick} disabled={!!busy} className={LINK}>
          {other.label}
        </button>
        .
      </p>
    </form>
  )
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
  // An account whose email isn't confirmed yet confirms it here, with a code.
  const [confirming, setConfirming] = useState(false)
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
      setProblem(signInProblem(err))
      setBusy(null)
    }
  }

  async function sendCode() {
    setBusy('again')
    try {
      await resendConfirmation(email)
      setProblem(null)
      setConfirming(true)
    } catch (err) {
      setProblem(accountProblem(err))
    } finally {
      setBusy(null)
    }
  }

  if (confirming)
    return (
      <ConfirmCode
        email={email}
        className={className}
        other={{ label: 'go back to sign in', onClick: () => setConfirming(false) }}
      />
    )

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
                  <button type="button" onClick={sendCode} disabled={!!busy} className={LINK}>
                    {busy === 'again' ? 'Sending…' : 'Send a code'}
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

// Creating an account: your name, your email and a password. Supabase emails a code to confirm the
// address (Keller, Dec 12), typed on "Check your email" right after, which signs you in there and
// moves on to naming your workspace (screens/welcome.tsx). The address has to be proven because
// invites go to whoever signs in with it.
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
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)

  async function create(e: FormEvent) {
    e.preventDefault()
    if (closed) return
    if (!name.trim()) return setProblem({ text: 'Add your name.', field: 'name' })
    if (!email.trim()) return setProblem({ text: 'Enter your email.', field: 'email' })
    if (password.length < 8)
      return setProblem({ text: 'Use at least 8 characters for your password.', field: 'password' })
    setBusy(true)
    setProblem(null)
    try {
      await signUp({ name, email, password })
      setSent(true)
    } catch (err) {
      setProblem(accountProblem(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthSplit art={<WelcomeBadge name={name} />}>
      {sent ? (
        <ConfirmCode
          email={email}
          other={{ label: 'use a different email', onClick: () => setSent(false) }}
        />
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
            <Button type="submit" className="h-10" disabled={closed || busy}>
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
        {/* These titles are whole sentences, too long for one line: balanced, they break evenly. */}
        <h1 className="type-display text-balance">{title}</h1>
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

// The link in an invite email opens here, and the first thing it asks is to create your account
// (Keller, Dec 10): the account is yours, so nothing on it names the workspace that invited you.
// Whoever holds the link reads that inbox, so there's nothing to confirm: your name and a password,
// and you're signed in. Creating your own workspace comes next, and the invite after that, as a
// pop-up over your Today (InvitedDialog in screens/welcome.tsx). An email that already has an account
// signs in with its password instead, and the invite waits there the same way.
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

  async function create(e: FormEvent) {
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
    if (!invite.has_account) {
      try {
        await createInvitedAccount(code, name.trim(), password)
      } catch (err) {
        setProblem({ text: errorText(err), field: isTheirAnswer(err) ? 'password' : undefined })
        return setBusy(false)
      }
    }
    try {
      // Signing in opens the app on the link, which hands over to Create your workspace, or to
      // Today with the invite over it.
      await signIn(invite.email, password)
    } catch (err) {
      if (invite.has_account) {
        setProblem({ ...signInProblem(err), field: 'password' })
        return setBusy(false)
      }
      toast('Your account is ready. Sign in to open Whyspace.')
      onSignIn(invite.email)
    }
  }

  if (unchecked)
    return (
      <AuthSplit art={<WelcomeBadge name={name} />}>
        <Notice
          title="Whyspace couldn’t check your link"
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
        <Checking>Checking your link…</Checking>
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

  const theirs = invite.has_account
  return (
    <AuthSplit art={theirs ? <WelcomeLine /> : <WelcomeBadge name={name} />}>
      <form noValidate onSubmit={create} className={FORM}>
        <div className="space-y-2">
          <h1 className="type-display">{theirs ? 'Sign in' : 'Create your account'}</h1>
          {theirs && (
            <p className="text-sm text-muted-foreground">
              You already have an account with {invite.email}.
            </p>
          )}
        </div>
        <FieldGroup className="gap-5">
          {!theirs && (
            <Field data-invalid={problem?.field === 'name' || undefined}>
              <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
              <Input
                id={`${id}-name`}
                autoFocus={!invite.name}
                autoComplete="name"
                className="h-10"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
          )}
          {/* The link only proves this inbox, so the email is the invite's. */}
          <Field>
            <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
            <Input
              id={`${id}-email`}
              type="email"
              autoComplete="email"
              className="h-10"
              value={invite.email}
              readOnly
            />
          </Field>
          {/* Forgot? comes after the button in the page, so Tab goes password, the button, then
              Forgot?; it's drawn in the password label's row, over a hidden copy that keeps its room. */}
          <div className="relative flex flex-col gap-5">
            <Field data-invalid={problem?.field === 'password' || undefined}>
              <div className="flex items-baseline">
                <FieldLabel htmlFor={`${id}-pw`}>Password</FieldLabel>
                {theirs && (
                  <span aria-hidden className="invisible ml-auto text-sm">
                    Forgot?
                  </span>
                )}
              </div>
              <Input
                id={`${id}-pw`}
                type="password"
                autoFocus={theirs || !!name}
                autoComplete={theirs ? 'current-password' : 'new-password'}
                className="h-10"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {!theirs && <FieldDescription>At least 8 characters.</FieldDescription>}
            </Field>
            <FieldError>{problem?.text}</FieldError>
            <Button type="submit" className="h-10" disabled={busy}>
              {theirs
                ? busy
                  ? 'Signing in…'
                  : 'Sign in'
                : busy
                  ? 'Creating your account…'
                  : 'Create account'}
            </Button>
            {theirs && (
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
          {theirs ? `Not ${invite.email}? ` : 'Have an account? '}
          <button type="button" onClick={() => onSignIn()} className={LINK}>
            {theirs ? 'Sign in with another email' : 'Sign in'}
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
            Didn’t get it? Look in spam or junk,{' '}
            <button type="button" onClick={sendAgain} disabled={!!busy} className={LINK}>
              {busy === 'again' ? 'Sending…' : 'send it again'}
            </button>
            , or{' '}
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

// The reset link opens the web app on this screen: the new password, twice. Saving spends the
// link's one-time key (resetKey), saves the password and signs out, so you sign in again with it
// (Keller, Dec 9). Opening the link spends nothing, since mail scanners open links too. Without a
// key (a reset link from before, already signed in) it only saves and signs out. A key that was
// used or has expired goes back to sending a new link (onExpired).
export function NewPassword({
  email,
  resetKey,
  onDone,
  onExpired
}: {
  email?: string
  resetKey?: string
  /** Saved and signed out: the email to sign in with, when Supabase said it. */
  onDone: (email?: string) => void
  onExpired: () => void
}) {
  const id = useId()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  // The key works once: a second try (the password was refused) uses the sign-in it gave.
  const [redeemed, setRedeemed] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (password.length < 8)
      return setProblem({ text: 'Use at least 8 characters for your password.', field: 'password' })
    if (confirm !== password)
      return setProblem({ text: 'Those passwords don’t match.', field: 'confirm' })
    setBusy(true)
    setProblem(null)
    if (resetKey && !redeemed) {
      try {
        await redeemResetKey(resetKey)
        setRedeemed(true)
      } catch (err) {
        if (linkSpent(err)) return onExpired()
        setProblem(accountProblem(err))
        return setBusy(false)
      }
    }
    let saved: string | undefined
    try {
      saved = await setNewPassword(password)
    } catch (err) {
      setProblem(accountProblem(err))
      return setBusy(false)
    }
    // Signing out only ends this browser's or app's sign-in, and never fails the change.
    await signOut().catch(() => undefined)
    onDone(saved)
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

// Supabase's answer when a link's key was used or is too old.
function linkSpent(e: unknown): boolean {
  const code = e && typeof e === 'object' && 'code' in e ? e.code : undefined
  const status = e && typeof e === 'object' && 'status' in e ? e.status : undefined
  return code === 'otp_expired' || status === 403
}

// A new password chosen in the browser for the desktop app: signing in happens there, with it.
export function PasswordChanged({ onWeb }: { onWeb: () => void }) {
  return (
    <AuthSplit art={<WelcomeLine />}>
      <div className={FORM}>
        <div className="space-y-2">
          <h1 className="type-display">Password changed</h1>
          <p className="text-sm text-muted-foreground">
            Open the Whyspace app and sign in with your new password.
          </p>
        </div>
        <FieldGroup className="gap-5">
          <Button
            type="button"
            className="h-10"
            onClick={() => (window.location.href = 'whyspace://open')}
          >
            Open Whyspace
          </Button>
        </FieldGroup>
        <p className="text-sm text-muted-foreground">
          Or{' '}
          <button type="button" onClick={onWeb} className={LINK}>
            sign in on the web
          </button>
          .
        </p>
      </div>
    </AuthSplit>
  )
}
