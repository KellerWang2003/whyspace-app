import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import { LogIn as JoinIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Field, FieldError, FieldGroup, FieldLabel, FieldSeparator } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle
} from '@/components/ui/item'
import { Opening, Rare } from '@/app/rare-states'
import { Illo } from '@/components/brand/illo/pieces'
import {
  acceptMyInvite,
  createWorkspace,
  errorCode,
  errorText,
  myInvites,
  signOut,
  type MyInvite
} from '@/lib/data'
import { navigate, showInstead } from '@/lib/router'
import { useStore } from '@/lib/store'
import {
  ACCOUNT_EMAIL,
  WORKSPACE,
  change,
  chooseWorkspace,
  loadWorkspace,
  useDataVersion
} from '@/lib/workspace'
import { AuthSplit, FORM, LINK, WorkspaceArt } from '@/screens/auth'

// Getting into a workspace once you have an account: naming your own, or taking an invite sent
// to your email. The step after signing up shows when you're in no workspace yet. The dialog
// does the same from the account menu, for one more.

// Opens a workspace a link just got you into, on Today. The link has done its job, so Today takes
// its place: going back doesn't open the link again.
async function open(workspaceId: string): Promise<void> {
  chooseWorkspace(workspaceId)
  await loadWorkspace()
  showInstead('/today')
}

// Signing out leaves the page behind too, as Log out does: whoever signs in next starts on Today.
const signOutToToday = (): void =>
  void signOut().then(
    () => navigate('/today'),
    (e) => toast.error(errorText(e))
  )

// What's waiting for you: invites sent to your email. They load again whenever the app does
// (coming back to the window after a while), so an invite that just arrived shows up.
function useWaiting() {
  const version = useDataVersion()
  const [invites, setInvites] = useState<MyInvite[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const reload = useCallback(
    () =>
      myInvites().then(
        (next) => {
          setInvites(next)
          setProblem(null)
        },
        (e) => setProblem(errorText(e))
      ),
    []
  )
  useEffect(() => {
    void reload()
  }, [reload, version])
  return { invites, problem, reload }
}

/** An invite sent to your email, with the button that takes it. */
function InviteItem({
  invite,
  action,
  busy,
  disabled,
  onJoin,
  size
}: {
  invite: MyInvite
  action: string
  busy: boolean
  disabled: boolean
  onJoin: () => void
  size?: 'sm'
}) {
  return (
    <Item variant="outline" size={size}>
      <ItemMedia variant="icon">
        <JoinIcon />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{invite.workspace_name}</ItemTitle>
        <ItemDescription>
          {invite.invited_by_name ? `Invited by ${invite.invited_by_name}` : 'You’re invited'}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button
          type="button"
          size="sm"
          variant={size ? 'outline' : 'default'}
          disabled={disabled}
          onClick={onJoin}
        >
          {busy ? 'Joining…' : action}
        </Button>
      </ItemActions>
    </Item>
  )
}

// The step after signing up, and whenever you're in no workspace: name your own before you see the
// app, or join one instead. Same layout as signing in, with the tied cards in the panel.
export function CreateWorkspaceStep() {
  const id = useId()
  const [name, setName] = useState('')
  // What's being saved: 'create', or the id of the invite being taken.
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { invites, problem, reload } = useWaiting()

  async function create(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Name your workspace.')
    setBusy('create')
    setError(null)
    const ok = await change(
      async () => chooseWorkspace(await createWorkspace(name)),
      'Workspace created'
    )
    if (ok) navigate('/today')
    else setBusy(null)
  }

  async function join(invite: MyInvite) {
    setBusy(invite.id)
    const ok = await change(
      async () => chooseWorkspace(await acceptMyInvite({ id: invite.id })),
      `You’re in ${invite.workspace_name}`
    )
    if (ok) return navigate('/today')
    setBusy(null)
    void reload()
  }

  return (
    <AuthSplit art={<WorkspaceArt />}>
      <div className={FORM}>
        <h1 className="type-display">Your workspace</h1>
        <FieldGroup className="gap-5">
          <form noValidate onSubmit={create} className="contents">
            <Field data-invalid={!!error || undefined}>
              <FieldLabel htmlFor={`${id}-name`}>Workspace name</FieldLabel>
              <Input
                id={`${id}-name`}
                autoFocus
                autoComplete="organization"
                className="h-10"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              {error && <FieldError>{error}</FieldError>}
            </Field>
            <Button type="submit" className="h-10" disabled={!!busy}>
              {busy === 'create' ? 'Creating…' : 'Create workspace'}
            </Button>
          </form>
          {(invites.length > 0 || problem) && (
            <FieldSeparator className="my-0 *:data-[slot=field-separator-content]:bg-transparent">
              or join your team
            </FieldSeparator>
          )}
          {problem && <FieldError>Your invites didn’t load. {problem}</FieldError>}
          {invites.map((invite) => (
            <InviteItem
              key={invite.id}
              invite={invite}
              action="Join"
              size="sm"
              busy={busy === invite.id}
              disabled={!!busy}
              onJoin={() => void join(invite)}
            />
          ))}
        </FieldGroup>
        <p className="text-sm text-muted-foreground">
          Signed in as {ACCOUNT_EMAIL}.{' '}
          <button type="button" onClick={signOutToToday} className={LINK}>
            Sign out
          </button>
        </p>
      </div>
    </AuthSplit>
  )
}

/** One of these moments on a page of its own, with one or two things to do. */
function Moment({
  title,
  description,
  children
}: {
  title: string
  description?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex h-svh bg-background">
      <Rare
        art="join"
        title={title}
        description={description}
        action={<div className="flex flex-wrap justify-center gap-2">{children}</div>}
      />
    </div>
  )
}

const Back = () => (
  <Button variant="outline" onClick={() => navigate('/today')}>
    Back to Whyspace
  </Button>
)

// One try per invite link, however many times the page draws (it draws twice in `npm run dev`):
// a second try would find the invite already used.
const accepting = new Map<string, Promise<string>>()

// The link in an invite email, opened signed in (#/invite/<code>). When the invite is for the
// email you're signed in with, it lets you straight in. Otherwise it says whose it is.
export function AcceptInvite({ code }: { code: string }) {
  const [problem, setProblem] = useState<{ text: string; other: boolean } | null>(null)

  useEffect(() => {
    let live = true
    if (!accepting.has(code)) accepting.set(code, acceptMyInvite({ code }))
    accepting.get(code)!.then(
      async (workspaceId) => {
        await open(workspaceId)
        if (live) toast(`You’re in ${WORKSPACE.name}`)
      },
      (e) => live && setProblem({ text: errorText(e), other: errorCode(e) === '42501' })
    )
    return () => {
      live = false
    }
  }, [code])

  if (!problem) return <Opening />
  if (problem.other)
    return (
      <Moment title="This invite is for another email" description={problem.text}>
        {/* The address stays on the invite, so signing in with its email takes it. */}
        <Button onClick={() => void signOut().catch((e) => toast.error(errorText(e)))}>
          Sign out
        </Button>
        <Back />
      </Moment>
    )
  return (
    <Moment
      title="This invite doesn’t work anymore"
      description="It may be used or expired. Ask whoever invited you to send a new one."
    >
      <Back />
    </Moment>
  )
}

// Create or join, opened from the account menu.
export function WorkspaceDialog() {
  const { workspaceOpen, setWorkspaceOpen } = useStore()
  const close = () => setWorkspaceOpen(null)
  return (
    <Dialog open={workspaceOpen !== null} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-md">
        {workspaceOpen === 'join' ? (
          <JoinWorkspace onCreate={() => setWorkspaceOpen('create')} onClose={close} />
        ) : (
          <CreateWorkspace onJoin={() => setWorkspaceOpen('join')} onClose={close} />
        )}
      </DialogContent>
    </Dialog>
  )
}

function CreateWorkspace({ onJoin, onClose }: { onJoin: () => void; onClose: () => void }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  async function create(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    const ok = await change(
      async () => chooseWorkspace(await createWorkspace(name)),
      'Workspace created'
    )
    setBusy(false)
    if (!ok) return
    onClose()
    navigate('/today')
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Create a workspace</DialogTitle>
        <DialogDescription>You’ll be its owner.</DialogDescription>
      </DialogHeader>
      <form noValidate onSubmit={create}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="ws-name">Workspace name</FieldLabel>
            <Input
              id="ws-name"
              autoFocus
              autoComplete="organization"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your team or company"
            />
          </Field>
        </FieldGroup>
        <DialogFooter className="mt-6">
          <Button type="button" variant="link" className="px-0 sm:mr-auto" onClick={onJoin}>
            Join one instead
          </Button>
          <DialogClose
            render={
              <Button type="button" variant="outline">
                Cancel
              </Button>
            }
          />
          <Button type="submit" disabled={!name.trim() || busy}>
            {busy ? 'Creating…' : 'Create workspace'}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}

function JoinWorkspace({ onCreate, onClose }: { onCreate: () => void; onClose: () => void }) {
  const [busy, setBusy] = useState<string | null>(null)
  const { invites, problem, reload } = useWaiting()

  async function accept(invite: MyInvite) {
    setBusy(invite.id)
    const ok = await change(
      async () => chooseWorkspace(await acceptMyInvite({ id: invite.id })),
      `You’re in ${invite.workspace_name}`
    )
    setBusy(null)
    if (!ok) return void reload()
    onClose()
    navigate('/today')
  }

  return (
    <>
      <DialogHeader>
        <Illo name="join" className="mb-1 -ml-1 h-28 self-start" />
        <DialogTitle>Join a workspace</DialogTitle>
        {!invites.length && !problem && (
          <DialogDescription>No invites are waiting for {ACCOUNT_EMAIL}.</DialogDescription>
        )}
      </DialogHeader>
      <FieldGroup>
        {problem && <FieldError>Your invites didn’t load. {problem}</FieldError>}
        {invites.map((invite) => (
          <InviteItem
            key={invite.id}
            invite={invite}
            action="Accept"
            busy={busy === invite.id}
            disabled={!!busy}
            onJoin={() => void accept(invite)}
          />
        ))}
      </FieldGroup>
      <DialogFooter className="mt-6">
        <Button type="button" variant="link" className="px-0 sm:mr-auto" onClick={onCreate}>
          Create one instead
        </Button>
        <DialogClose
          render={
            <Button type="button" variant="outline">
              Close
            </Button>
          }
        />
      </DialogFooter>
    </>
  )
}
