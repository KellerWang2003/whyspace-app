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
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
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
  previewInvite,
  signOut,
  type MyInvite
} from '@/lib/data'
import { INVITE_ONLY } from '@/lib/invite-only'
import { navigate, showInstead, useRoute } from '@/lib/router'
import { askAgainAboutInvite, putOffInvite, putOffInvites } from '@/lib/invite-later'
import { useStore } from '@/lib/store'
import {
  ACCOUNT_EMAIL,
  ACCOUNT_NAME,
  MY_INVITES,
  WORKSPACES,
  change,
  chooseWorkspace,
  joinWorkspace,
  loadWorkspace,
  useDataVersion
} from '@/lib/workspace'
import { AuthSplit, FORM, LINK, WorkspaceArt } from '@/screens/auth'
import { WorkspaceMark } from '@/components/app/account-menu'

// Getting into a workspace once you have an account: naming your own, then taking an invite sent
// to your email. "Create your workspace" shows when you're in no workspace, and an invite waits until
// you have one of your own, then opens over Today as "You're invited" (Keller, Dec 10). The account
// menu lists your invites too, and its dialog creates one more workspace.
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

// A new workspace's name to start from, "Keller’s workspace", so most people can just press Create.
// Empty when the account has no name yet.
function suggestedName(): string {
  const first = ACCOUNT_NAME.trim().split(/\s+/)[0]
  return first ? `${first}’s workspace` : ''
}

// "Create your workspace", whenever you're in none. Same layout as signing in, with the tied cards
// in the panel. Invites sent to your email wait until you've made yours, then open over Today
// (InvitedDialog, below). While creating a workspace is closed, the invites are the way in, so
// they list here, with a row that says "Coming soon" where the form goes.
export function CreateWorkspaceStep({ closed = INVITE_ONLY }: { closed?: boolean }) {
  const id = useId()
  useDataVersion()
  const invites = MY_INVITES
  // null until they type, so the suggested name fills in once the account has loaded.
  const [typed, setName] = useState<string | null>(null)
  const name = typed ?? suggestedName()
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
          <h1 className="type-display">Create your workspace</h1>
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
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setName(e.target.value)}
                />
                {error && <FieldError>{error}</FieldError>}
              </Field>
              <Button type="submit" className="h-10" disabled={!!busy}>
                {busy === 'create' ? 'Creating…' : 'Create workspace'}
              </Button>
            </form>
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

// The link in an invite email, opened signed in (#/invite/<code>), as it is right after Create your
// account. It never joins at once (Keller, Dec 10): when the invite is for your email, it opens Today,
// or Create your workspace while you have none, and the invite opens over Today as "You're invited".
// Otherwise it says whose it is. The link to an invite you already used opens its workspace again
// while you're still in it: the email is how people find their way back.
export function AcceptInvite({ code }: { code: string }) {
  const [problem, setProblem] = useState<{ text: string; other: boolean } | null>(null)

  useEffect(() => {
    let live = true
    const fail = (e: unknown) =>
      live && setProblem({ text: errorText(e), other: errorCode(e) === '42501' })
    previewInvite(code)
      .then(async (invite) => {
        if (!live) return
        if (!invite) {
          // Used already: this opens its workspace if it was you, and says it's gone if not.
          const workspaceId = await acceptMyInvite({ code })
          if (live) await open(workspaceId).catch(() => showInstead('/today'))
          return
        }
        if (invite.email.toLowerCase() !== ACCOUNT_EMAIL.toLowerCase())
          return setProblem({
            text: `This invite is for ${invite.email}. Sign in with that email to use it.`,
            other: true
          })
        if (WORKSPACES.some((w) => w.id === invite.workspace_id))
          return void (await open(invite.workspace_id))
        // You opened it, so it asks again even after an earlier Not now.
        askAgainAboutInvite(invite.workspace_id)
        showInstead('/today')
      }, fail)
      .catch(fail)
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

// "You're invited": an invite sent to your email, over Today once you have a workspace of your own
// (Keller, Dec 10, picked B: a pop-up over their Today). Only on Today, so it never lands on work in
// progress: one that comes while you're elsewhere is a toast with Join (lib/use-workspace-news.ts),
// and this waits on Today. Join opens their workspace; Not now puts it off, and it stays in the
// account menu. One at a time, in the order my_invites lists them.
export function InvitedDialog() {
  useDataVersion()
  const route = useRoute()
  const [, redraw] = useState(0)
  const [busy, setBusy] = useState(false)
  const off = putOffInvites()
  const invite =
    route[0] === 'today' ? MY_INVITES.find((i) => !off.includes(i.workspace_id)) : undefined

  function notNow() {
    if (!invite || busy) return
    putOffInvite(invite.workspace_id)
    redraw((n) => n + 1)
    toast('Your invite is in the menu under your name.')
  }

  async function join() {
    if (!invite) return
    setBusy(true)
    const ok = await joinWorkspace(invite)
    setBusy(false)
    if (ok) navigate('/today')
  }

  return (
    <Dialog open={!!invite} onOpenChange={(o) => !o && notNow()}>
      {invite && (
        <InvitedContent invite={invite} busy={busy} onNotNow={notNow} onJoin={() => void join()} />
      )}
    </Dialog>
  )
}

/** What "You're invited" says, inside its Dialog. The design page shows it too. */
export function InvitedContent({
  invite,
  busy,
  onNotNow,
  onJoin
}: {
  invite: MyInvite
  busy: boolean
  onNotNow: () => void
  onJoin: () => void
}) {
  const by = invite.invited_by_name?.split(' ')[0]
  const where = invite.project_name
    ? `${invite.project_name}, in their workspace ${invite.workspace_name}`
    : `their workspace, ${invite.workspace_name}`
  return (
    <DialogContent className="sm:max-w-md" showCloseButton={false}>
      <DialogHeader>
        <DialogTitle className="type-title">You’re invited</DialogTitle>
        <DialogDescription>
          {by ? `${by} invited you to join ${where}.` : `You’re invited to join ${where}.`} Your own
          workspace stays yours.
        </DialogDescription>
      </DialogHeader>
      <Item variant="outline">
        <ItemMedia>
          <WorkspaceMark name={invite.workspace_name} className="size-10 text-base" />
        </ItemMedia>
        <ItemContent>
          <ItemTitle>{invite.workspace_name}</ItemTitle>
          <ItemDescription>
            {[
              by ? `Invited by ${by}` : 'You’re invited',
              invite.project_name && `${invite.project_name} only`
            ]
              .filter(Boolean)
              .join(' · ')}
          </ItemDescription>
        </ItemContent>
      </Item>
      <DialogFooter>
        <Button variant="secondary" onClick={onNotNow} disabled={busy}>
          Not now
        </Button>
        <Button onClick={onJoin} disabled={busy}>
          {busy
            ? 'Joining…'
            : invite.workspace_name.length <= 24
              ? `Join ${invite.workspace_name}`
              : 'Join the workspace'}
        </Button>
      </DialogFooter>
    </DialogContent>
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
  const [name, setName] = useState(suggestedName)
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
        <DialogTitle>Create your workspace</DialogTitle>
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
              onFocus={(e) => e.currentTarget.select()}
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
