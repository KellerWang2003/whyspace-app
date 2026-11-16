import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import { Clock, LogIn as JoinIcon } from 'lucide-react'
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
  askToJoin,
  createWorkspace,
  dropJoinRequest,
  errorCode,
  errorText,
  joinLinkPreview,
  myInvites,
  myJoinRequests,
  signOut,
  type JoinLink,
  type MyInvite,
  type MyJoinRequest
} from '@/lib/data'
import { pathOfLink } from '@/lib/links'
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

// Getting into a workspace once you have an account: naming your own, taking an invite, or
// asking to join with a join link. The step after signing up shows when you're in no workspace
// yet. The dialog does the same from the account menu, for one more.

const NOT_A_LINK = 'That isn’t a join link. Paste the whole link.'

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

// What's waiting for you: invites sent to your email, and the workspaces you asked to join. It
// loads again whenever the app does (coming back to the window after a while), so an invite that
// just arrived shows up and an ask the owner declined goes.
function useWaiting() {
  const version = useDataVersion()
  const [invites, setInvites] = useState<MyInvite[]>([])
  const [asks, setAsks] = useState<MyJoinRequest[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const reload = useCallback(
    () =>
      Promise.all([myInvites(), myJoinRequests()]).then(
        ([nextInvites, nextAsks]) => {
          setInvites(nextInvites)
          setAsks(nextAsks)
          setProblem(null)
        },
        (e) => setProblem(errorText(e))
      ),
    []
  )
  useEffect(() => {
    void reload()
  }, [reload, version])
  return { invites, asks, problem, reload }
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
  const [link, setLink] = useState('')
  // What's being saved: 'create', or the id of the invite or ask being answered.
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<{ text: string; at: 'name' | 'link' } | null>(null)
  const { invites, asks, problem, reload } = useWaiting()

  async function create(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError({ text: 'Name your workspace.', at: 'name' })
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

  async function takeBack(ask: MyJoinRequest) {
    setBusy(ask.id)
    try {
      await dropJoinRequest(ask.id)
    } catch (e) {
      toast.error(errorText(e))
    }
    await reload()
    setBusy(null)
  }

  function follow(e: FormEvent) {
    e.preventDefault()
    const path = pathOfLink(link)
    if (!path) return setError({ text: NOT_A_LINK, at: 'link' })
    navigate(path)
  }

  return (
    <AuthSplit art={<WorkspaceArt />}>
      <div className={FORM}>
        <h1 className="type-display">Your workspace</h1>
        <FieldGroup className="gap-5">
          <form noValidate onSubmit={create} className="contents">
            <Field data-invalid={error?.at === 'name' || undefined}>
              <FieldLabel htmlFor={`${id}-name`}>Workspace name</FieldLabel>
              <Input
                id={`${id}-name`}
                autoFocus
                autoComplete="organization"
                className="h-10"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              {error?.at === 'name' && <FieldError>{error.text}</FieldError>}
            </Field>
            <Button type="submit" className="h-10" disabled={!!busy}>
              {busy === 'create' ? 'Creating…' : 'Create workspace'}
            </Button>
          </form>
          <FieldSeparator className="my-0 *:data-[slot=field-separator-content]:bg-transparent">
            or join your team
          </FieldSeparator>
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
          {asks.map((ask) => (
            <Item key={ask.id} variant="outline" size="sm">
              <ItemMedia variant="icon">
                <Clock />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>{ask.workspace_name}</ItemTitle>
                <ItemDescription>Waiting for the owner.</ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={!!busy}
                  onClick={() => void takeBack(ask)}
                >
                  Take it back
                </Button>
              </ItemActions>
            </Item>
          ))}
          <form noValidate onSubmit={follow} className="contents">
            <Field data-invalid={error?.at === 'link' || undefined}>
              <div className="flex gap-2">
                <Input
                  aria-label="Join link"
                  placeholder="Paste a join link"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-10"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                />
                <Button type="submit" variant="outline" className="h-10" disabled={!link.trim()}>
                  Continue
                </Button>
              </div>
              {error?.at === 'link' && <FieldError>{error.text}</FieldError>}
            </Field>
          </form>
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

// A join link, opened signed in (#/join/<code>): ask to join its workspace. The owner gets an email
// and lets you in. If you're in it already, it just opens.
export function AskToJoin({ code }: { code: string }) {
  // undefined while the link is checked, null when it doesn't work anymore.
  const [link, setLink] = useState<JoinLink | null>()
  const [unchecked, setUnchecked] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    joinLinkPreview(code).then(
      (found) => {
        if (!live) return
        if (!found?.joined) return setLink(found)
        toast(`You’re already in ${found.workspace_name}`)
        void open(found.workspace_id)
      },
      (e) => live && setUnchecked(errorText(e))
    )
    return () => {
      live = false
    }
  }, [code, tries])

  async function ask() {
    if (!link) return
    setBusy(true)
    try {
      await askToJoin(code)
      setLink({ ...link, asked: true })
    } catch (e) {
      toast.error(errorText(e))
      // What it's for may have changed: the link was replaced, or you were let in meanwhile.
      setTries((n) => n + 1)
    }
    setBusy(false)
  }

  async function takeBack() {
    if (!link) return
    setBusy(true)
    try {
      const mine = (await myJoinRequests()).find((r) => r.workspace_id === link.workspace_id)
      if (mine) await dropJoinRequest(mine.id)
      setLink({ ...link, asked: false })
    } catch (e) {
      toast.error(errorText(e))
    }
    setBusy(false)
  }

  if (unchecked)
    return (
      <Moment title="Whyspace couldn’t check the link" description={unchecked}>
        <Button
          onClick={() => {
            setUnchecked(null)
            setTries((n) => n + 1)
          }}
        >
          Try again
        </Button>
        <Back />
      </Moment>
    )
  if (link === undefined) return <Opening />
  if (!link)
    return (
      <Moment title="This join link doesn’t work anymore" description="Ask for a new one.">
        <Back />
      </Moment>
    )
  if (link.asked)
    return (
      <Moment
        title={`You asked to join ${link.workspace_name}`}
        description="You’ll get an email when the owner lets you in."
      >
        <Button onClick={() => navigate('/today')}>Done</Button>
        <Button variant="outline" disabled={busy} onClick={() => void takeBack()}>
          Take it back
        </Button>
      </Moment>
    )
  return (
    <Moment title={`Ask to join ${link.workspace_name}`} description="The owner lets you in.">
      <Button disabled={busy} onClick={() => void ask()}>
        {busy ? 'Asking…' : 'Ask to join'}
      </Button>
      <Button variant="outline" onClick={() => navigate('/today')}>
        Not now
      </Button>
    </Moment>
  )
}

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
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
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

  function follow(e: FormEvent) {
    e.preventDefault()
    const path = pathOfLink(link)
    if (!path) return setError(NOT_A_LINK)
    onClose()
    navigate(path)
  }

  return (
    <>
      <DialogHeader>
        <Illo name="join" className="mb-1 -ml-1 h-28 self-start" />
        <DialogTitle>Join a workspace</DialogTitle>
        <DialogDescription>Accept an invite or paste a link.</DialogDescription>
      </DialogHeader>
      <form noValidate onSubmit={follow}>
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
          <Field data-invalid={!!error || undefined}>
            <FieldLabel htmlFor="join-link">Join link</FieldLabel>
            <Input
              id="join-link"
              autoComplete="off"
              spellCheck={false}
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="app.whyspace.app/#/join/…"
            />
            {error && <FieldError>{error}</FieldError>}
          </Field>
        </FieldGroup>
        <DialogFooter className="mt-6">
          <Button type="button" variant="link" className="px-0 sm:mr-auto" onClick={onCreate}>
            Create one instead
          </Button>
          <DialogClose
            render={
              <Button type="button" variant="outline">
                Cancel
              </Button>
            }
          />
          <Button type="submit" disabled={!link.trim()}>
            Join with link
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}
