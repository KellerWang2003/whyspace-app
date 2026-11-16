import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Illo } from '@/components/brand/illo/pieces'
import { INK } from '@/components/brand/illo/kit'
import { WhyspaceLockup } from '@/components/brand/logo'
import { errorText, joinWithInvite, previewInvite, signIn, type InvitePreview } from '@/lib/data'
import { cn } from '@/lib/utils'

// Signing in and joining with an invite (Keller's pick, Nov 11: "Bunting on a wash" from the
// wireframe's #/playground/system/login). Art on the left in a leaf wash panel, the form on the right
// under the wordmark. The pilot has one workspace and people join it by invite, so there is no sign up.

/** The two halves: art on the left (hidden on narrow screens), the wordmark and the form on the right. */
export function AuthSplit({ art, children }: { art?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid h-svh min-h-0 gap-3 bg-background p-3 md:grid-cols-2">
      <aside
        className="relative hidden overflow-hidden rounded-[20px] md:block"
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

export function SignIn({ onJoin }: { onJoin: () => void }) {
  const id = useId()
  const [email, setEmail] = useState('')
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
            <FieldLabel htmlFor={`${id}-pw`}>Password</FieldLabel>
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
