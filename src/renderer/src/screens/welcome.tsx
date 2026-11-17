import { useEffect, useId, useState, type FormEvent } from 'react'
import { LogIn as JoinIcon, Plus } from 'lucide-react'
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
import {
  acceptMyInvite,
  createWorkspace,
  errorCode,
  errorText,
  signOut,
  type MyInvite
} from '@/lib/data'
import { INVITE_ONLY } from '@/lib/invite-only'
import { navigate, showInstead } from '@/lib/router'
import { useStore } from '@/lib/store'
import {
  ACCOUNT_EMAIL,
  MY_INVITES,
  WORKSPACE,
  change,
  chooseWorkspace,
  joinWorkspace,
  loadWorkspace,
  useDataVersion
} from '@/lib/workspace'
import { AuthSplit, FORM, LINK, WorkspaceArt } from '@/screens/auth'

// Getting into a workspace once you have an account: taking an invite sent to your email, or
// naming your own. "Your workspace" shows when you're in no workspace. The account menu lists
// your invites too, and its dialog creates one more workspace.
//
// Creating a workspace is closed for now (lib/invite-only.ts): the page and the menu say
// "Coming soon" where the form goes.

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

/** An invite sent to your email, with the button that takes it. */
export function InviteItem({
  invite,
  busy,
  disabled,
  primary,
  onJoin
}: {
  invite: MyInvite
  busy: boolean
  disabled: boolean
  // The main thing to do on the page, when there's no form above it.
  primary: boolean
  onJoin: () => void
}) {
  return (
    <Item variant="outline" size="sm">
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
          variant={primary ? 'default' : 'outline'}
          disabled={disabled}
          onClick={onJoin}
        >
          {busy ? 'Joining…' : 'Join'}
        </Button>
      </ItemActions>
    </Item>
  )
}

/** Creating a workspace while it's closed: its row, grayed out, with "Coming soon" where the
 *  button goes, like a connector that's on the way. */
export function CreateWorkspaceSoon() {
  return (
    <Item variant="outline" size="sm">
      <ItemMedia variant="icon" className="opacity-60">
        <Plus />
      </ItemMedia>
      <ItemContent>
        <ItemTitle className="text-muted-foreground">Create a workspace</ItemTitle>
      </ItemContent>
      <ItemActions>
        <span className="text-sm text-muted-foreground">Coming soon</span>
      </ItemActions>
    </Item>
  )
}

// "Your workspace", whenever you're in none: the invites sent to your email, and creating your
// own. Same layout as signing in, with the tied cards in the panel. The invites come with
// everything else the app loads, so one that just arrived shows when you come back to the window.
// While creating a workspace is closed, its row says "Coming soon" where the form goes.
export function CreateWorkspaceStep({ closed = INVITE_ONLY }: { closed?: boolean }) {
  const id = useId()
  useDataVersion()
  const invites = MY_INVITES
  const [name, setName] = useState('')
  // What's being saved: 'create', or the id of the invite being taken.
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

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
    if (await joinWorkspace(invite)) return navigate('/today')
    setBusy(null)
  }

  const waiting = invites.map((invite) => (
    <InviteItem
      key={invite.id}
      invite={invite}
      busy={busy === invite.id}
      disabled={!!busy}
      primary={closed}
      onJoin={() => void join(invite)}
    />
  ))

  return (
    <AuthSplit art={<WorkspaceArt />}>
      <div className={FORM}>
        <div className="space-y-2">
          <h1 className="type-display">Your workspace</h1>
          {closed && !invites.length && (
            <p className="text-sm text-muted-foreground">
              You’re not in a workspace. Ask a teammate to invite {ACCOUNT_EMAIL}.
            </p>
          )}
        </div>
        {closed ? (
          <div className="flex flex-col gap-3">
            {waiting}
            <CreateWorkspaceSoon />
          </div>
        ) : (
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
            {invites.length > 0 && (
              <FieldSeparator className="my-0 *:data-[slot=field-separator-content]:bg-transparent">
                or join your team
              </FieldSeparator>
            )}
            {waiting}
          </FieldGroup>
        )}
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

// The link in an invite email, opened signed in. One try per link, however many times the page
// draws (it draws twice in `npm run dev`): a second try at the same moment would find the invite
// already used. The try opens the workspace and says so itself, so that happens once too. Once
// it has answered it's forgotten, so opening the link later, or signing in with the invite's
// email after someone else opened it, tries again.
const taking = new Map<string, Promise<void>>()

function take(code: string): Promise<void> {
  let attempt = taking.get(code)
  if (!attempt) {
    attempt = acceptMyInvite({ code })
      .then(async (workspaceId) => {
        // The invite is used now. If loading again doesn't work, Today opens on what was loaded
        // before, and the next load brings the workspace.
        await open(workspaceId).catch(() => showInstead('/today'))
        if (WORKSPACE.id === workspaceId) toast(`You’re in ${WORKSPACE.name}`)
      })
      .finally(() => taking.delete(code))
    taking.set(code, attempt)
  }
  return attempt
}

// The link in an invite email, opened signed in (#/invite/<code>). When the invite is for the
// email you're signed in with, it lets you straight in. Otherwise it says whose it is.
export function AcceptInvite({ code }: { code: string }) {
  const [problem, setProblem] = useState<{ text: string; other: boolean } | null>(null)

  useEffect(() => {
    let live = true
    take(code).catch(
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

// One more workspace, opened from "New workspace" in the account menu.
export function WorkspaceDialog() {
  const { workspaceOpen, setWorkspaceOpen } = useStore()
  const close = () => setWorkspaceOpen(false)
  return (
    <Dialog open={workspaceOpen} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-md">
        <CreateWorkspace onClose={close} />
      </DialogContent>
    </Dialog>
  )
}

function CreateWorkspace({ onClose }: { onClose: () => void }) {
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
