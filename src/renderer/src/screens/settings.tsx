import { useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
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
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle
} from '@/components/ui/item'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table'
import { SortableHead } from '@/components/app/sortable-table'
import { PersonAvatar } from '@/components/app/person'
import { ProjectField } from '@/components/app/project-field'
import { copyLink } from '@/lib/copy-link'
import {
  cancelInvite,
  deleteWorkspace,
  dropJoinRequest,
  errorText,
  handOverWorkspace,
  leaveWorkspace,
  letIn,
  removeMember,
  renameWorkspace,
  resetJoinLink,
  sendInvites
} from '@/lib/data'
import { formatDate } from '@/lib/format'
import { linkTo, navigate } from '@/lib/router'
import {
  ASKS,
  INVITES,
  ME,
  MEMBERS,
  MY_PROJECTS,
  PEOPLE,
  WORKSPACE,
  change,
  firstName,
  leavingOnPurpose,
  loadWorkspace,
  projectName,
  useDataVersion,
  type Ask,
  type Invite,
  type Person
} from '@/lib/workspace'
import { useSort } from '@/lib/use-sort'
import { useStore } from '@/lib/store'

// Workspace settings: its name and join link, and everyone in it. A workspace has one owner, who
// renames it, deletes it, makes a new join link, lets people in and can hand it to someone else.
// Everyone else is a member: there are no other roles.

const isOwner = () => !!ME.id && WORKSPACE.ownerId === ME.id
const first = (name: string) => name.split(' ')[0]
// Who the owner could hand the workspace to: members who have signed in.
const heirs = () =>
  MEMBERS.flatMap((id) => (id !== ME.id && PEOPLE[id]?.signedIn ? [PEOPLE[id]] : []))

// What a dialog is about, kept while it closes so its words don't blank on the way out.
function useLast<T>(value: T | null): T | null {
  const [last, setLast] = useState(value)
  if (value && value !== last) setLast(value)
  return value ?? last
}

// Leaving or deleting a workspace yourself, so the app doesn't also tell you it's gone.
async function goFrom(id: string, work: () => Promise<unknown>, done: string): Promise<boolean> {
  leavingOnPurpose(id)
  const ok = await change(work, done)
  if (!ok) leavingOnPurpose('')
  return ok
}

export function General() {
  useDataVersion()
  const owner = isOwner()
  const [name, setName] = useState(WORKSPACE.name)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState<'link' | 'leave' | 'delete' | null>(null)
  const link = linkTo(`/join/${WORKSPACE.joinCode}`)
  const save = async () => {
    setBusy(true)
    await change(() => renameWorkspace(WORKSPACE.id, name), 'Saved')
    setBusy(false)
  }
  const done = () => setAsking(null)
  return (
    <FieldSet className="max-w-xl">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="wg-name">Workspace name</FieldLabel>
          <Input
            id="wg-name"
            value={name}
            readOnly={!owner}
            onChange={(e) => setName(e.target.value)}
          />
          <FieldDescription>
            {owner
              ? 'Everyone in the workspace sees this name.'
              : 'Only the owner can rename the workspace.'}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="wg-url">Join link</FieldLabel>
          <div className="flex gap-2">
            <Input id="wg-url" readOnly value={link} className="font-mono text-xs" />
            <Button variant="outline" onClick={() => void copyLink(link)}>
              Copy link
            </Button>
            {owner && (
              <Button variant="outline" onClick={() => setAsking('link')}>
                New link
              </Button>
            )}
          </div>
          <FieldDescription>
            Anyone with this link can ask to join.{' '}
            {owner ? 'You let them in from Members.' : 'The owner lets them in.'}
          </FieldDescription>
        </Field>
        <Field orientation="horizontal">
          {owner && (
            <Button
              onClick={() => void save()}
              disabled={busy || !name.trim() || name.trim() === WORKSPACE.name}
            >
              {busy ? 'Saving…' : 'Save changes'}
            </Button>
          )}
          <Button variant="outline" onClick={() => setAsking('leave')}>
            Leave workspace
          </Button>
          {owner && (
            <Button
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => setAsking('delete')}
            >
              Delete workspace
            </Button>
          )}
        </Field>
      </FieldGroup>
      <NewLink open={asking === 'link'} onClose={done} />
      {owner ? (
        <HandOverAndLeave open={asking === 'leave'} onClose={done} />
      ) : (
        <Leave open={asking === 'leave'} onClose={done} />
      )}
      <DeleteWorkspace open={asking === 'delete'} onClose={done} />
    </FieldSet>
  )
}

type Asked = { open: boolean; onClose: () => void }

// The owner makes a new join link. The one already shared stops working.
function NewLink({ open, onClose }: Asked) {
  const [busy, setBusy] = useState(false)
  const make = async () => {
    setBusy(true)
    await change(() => resetJoinLink(WORKSPACE.id), 'New join link made')
    setBusy(false)
    onClose()
  }
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Make a new join link?</AlertDialogTitle>
          <AlertDialogDescription>The link you shared before stops working.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={busy} onClick={() => void make()}>
            {busy ? 'Making…' : 'Make a new link'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

// A member leaves the workspace and all its projects. What they decided stays.
function Leave({ open, onClose }: Asked) {
  const [busy, setBusy] = useState(false)
  const leave = async () => {
    const { id, name } = WORKSPACE
    setBusy(true)
    const ok = await goFrom(id, () => leaveWorkspace(id), `You left ${name}`)
    setBusy(false)
    if (!ok) return
    onClose()
    navigate('/today')
  }
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Leave {WORKSPACE.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            You leave all its projects. What you decided stays.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={busy} onClick={() => void leave()}>
            {busy ? 'Leaving…' : 'Leave workspace'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

// A workspace needs an owner, so the owner picks who takes over before leaving. With nobody else
// signed in yet there is no one to pick, and the workspace can only be kept or deleted.
function HandOverAndLeave({ open, onClose }: Asked) {
  const people = heirs()
  const [picked, setPicked] = useState<string | null>(null)
  const next = people.find((p) => p.id === picked) ?? people[0]
  const [busy, setBusy] = useState(false)
  const leave = async () => {
    if (!next) return
    const { id, name } = WORKSPACE
    setBusy(true)
    const ok = await goFrom(
      id,
      async () => {
        await handOverWorkspace(id, next.id)
        await leaveWorkspace(id)
      },
      `You left ${name}`
    )
    setBusy(false)
    if (!ok) return
    onClose()
    navigate('/today')
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Hand over {WORKSPACE.name} first</DialogTitle>
          <DialogDescription>
            {next
              ? 'A workspace needs an owner. Pick who takes over, then you leave.'
              : 'Nobody else here has signed in yet. Invite someone, or delete the workspace.'}
          </DialogDescription>
        </DialogHeader>
        {next && (
          <Field>
            <FieldLabel>New owner</FieldLabel>
            <Select
              items={people.map((p) => ({ value: p.id, label: p.name }))}
              value={next.id}
              onValueChange={(v) => v !== null && setPicked(v)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {people.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        <DialogFooter>
          <DialogClose render={<Button variant="outline">{next ? 'Cancel' : 'Close'}</Button>} />
          {next && (
            <Button disabled={busy} onClick={() => void leave()}>
              {busy ? 'Leaving…' : 'Hand over and leave'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// The owner deletes the workspace, for everyone. Typing its name first makes sure it's the one.
function DeleteWorkspace({ open, onClose }: Asked) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const close = () => {
    setTyped('')
    onClose()
  }
  const remove = async () => {
    const { id, name } = WORKSPACE
    setBusy(true)
    const ok = await goFrom(id, () => deleteWorkspace(id), `${name} was deleted`)
    setBusy(false)
    if (!ok) return
    close()
    navigate('/today')
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete {WORKSPACE.name}?</DialogTitle>
          <DialogDescription>
            Its projects, decisions and files are deleted for everyone, and everyone in it gets an
            email. This can’t be undone.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (typed.trim() === WORKSPACE.name) void remove()
          }}
        >
          <Field>
            <FieldLabel htmlFor="wg-delete">Type the workspace’s name to delete it</FieldLabel>
            <Input
              id="wg-delete"
              autoComplete="off"
              placeholder={WORKSPACE.name}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          </Field>
          <DialogFooter className="mt-6">
            <DialogClose
              render={
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              }
            />
            <Button
              type="submit"
              variant="destructive"
              disabled={busy || typed.trim() !== WORKSPACE.name}
            >
              {busy ? 'Deleting…' : 'Delete workspace'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const MEMBER = { value: 'member', label: 'Member' }
const OWNER = { value: 'owner', label: 'Owner' }
const REMOVE = { value: 'remove', label: 'Remove from workspace' }

// The owner's Role select on someone else's row. It always reads Member: picking Owner hands the
// workspace to them, and picking Remove takes them out of it, each after asking. Someone who
// hasn't signed in can't own the workspace, so they have no Owner to pick.
export function RoleSelect({
  person,
  onOwner,
  onRemove
}: {
  person: Person
  onOwner: () => void
  onRemove: () => void
}) {
  return (
    <Select
      items={person.signedIn ? [MEMBER, OWNER, REMOVE] : [MEMBER, REMOVE]}
      value={MEMBER.value}
      onValueChange={(v) => {
        if (v === OWNER.value) onOwner()
        if (v === REMOVE.value) onRemove()
      }}
    >
      <SelectTrigger size="sm" className="w-32" aria-label={`${person.name}’s role`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end" alignItemWithTrigger={false}>
        <SelectItem value={MEMBER.value}>{MEMBER.label}</SelectItem>
        {person.signedIn && <SelectItem value={OWNER.value}>{OWNER.label}</SelectItem>}
        <SelectSeparator />
        <SelectItem
          value={REMOVE.value}
          className="text-destructive data-highlighted:bg-destructive/10 data-highlighted:text-destructive"
        >
          {REMOVE.label}
        </SelectItem>
      </SelectContent>
    </Select>
  )
}

// Someone who asked to join through the join link, with the owner's two answers.
export function AskRow({
  ask,
  busy,
  disabled,
  onDecline,
  onLetIn
}: {
  ask: Ask
  busy?: boolean
  disabled?: boolean
  onDecline: () => void
  onLetIn: () => void
}) {
  return (
    <Item size="sm">
      <ItemMedia>
        <PersonAvatar id={ask.person} name={ask.name} className="size-8" />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{ask.name}</ItemTitle>
        <ItemDescription>{ask.email}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button
          size="sm"
          variant="ghost"
          className="text-muted-foreground"
          disabled={disabled}
          onClick={onDecline}
        >
          Decline
        </Button>
        <Button size="sm" disabled={disabled} onClick={onLetIn}>
          {busy ? 'Letting in…' : 'Let in'}
        </Button>
      </ItemActions>
    </Item>
  )
}

// An emailed invite nobody has used yet. Its sender and the owner can send it again, with a new
// link that works for another 14 days, or cancel it.
export function InviteRow({
  invite,
  sending,
  disabled,
  onSendAgain,
  onCancel
}: {
  invite: Invite
  sending?: boolean
  disabled?: boolean
  onSendAgain?: () => void
  onCancel?: () => void
}) {
  return (
    <Item size="sm">
      <ItemContent>
        <ItemTitle>{invite.email}</ItemTitle>
        <ItemDescription>
          {[
            firstName(invite.by) && `Invited by ${firstName(invite.by)}`,
            invite.project && projectName(invite.project),
            `Works until ${formatDate(invite.expires)}`
          ]
            .filter(Boolean)
            .join(' · ')}
        </ItemDescription>
      </ItemContent>
      {(onSendAgain || onCancel) && (
        <ItemActions>
          {onSendAgain && (
            <Button size="sm" variant="ghost" disabled={disabled} onClick={onSendAgain}>
              {sending ? 'Sending…' : 'Send again'}
            </Button>
          )}
          {onCancel && (
            <Button
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              disabled={disabled}
              onClick={onCancel}
            >
              Cancel invite
            </Button>
          )}
        </ItemActions>
      )}
    </Item>
  )
}

// Everyone in the workspace, then who's waiting to get in: people who asked with the join link
// (the owner lets them in) and invites that haven't been used yet.
export function Members() {
  useDataVersion()
  const { setInviteOpen } = useStore()
  const owner = isOwner()
  const people = MEMBERS.flatMap((id) => (PEOPLE[id] ? [PEOPLE[id]] : []))
  const roleOf = (id: string) => (id === WORKSPACE.ownerId ? 'Owner' : 'Member')
  const { sorted, sort, toggle } = useSort(people, {
    name: (p) => p.name,
    email: (p) => p.email,
    role: (p) => roleOf(p.id)
  })
  // The member the owner is about to hand the workspace to, or take out of it.
  const [heir, setHeir] = useState<Person | null>(null)
  const [leaver, setLeaver] = useState<Person | null>(null)
  const heirShown = useLast(heir)
  const leaverShown = useLast(leaver)
  // The person who asked that the owner is letting in.
  const [letting, setLetting] = useState<Ask | null>(null)
  // The ask, invite or member being answered. Declining is the one answer with no words of its
  // own on the button, so it's told apart from letting in.
  const [busy, setBusy] = useState<string | null>(null)
  const [declining, setDeclining] = useState(false)
  const answer = async (id: string, work: () => Promise<unknown>, done: string) => {
    setBusy(id)
    const ok = await change(work, done)
    setBusy(null)
    return ok
  }
  // The same invite again: a new email with a new link, and the old link stops working.
  const [sending, setSending] = useState<string | null>(null)
  const sendAgain = async (invite: Invite) => {
    setSending(invite.id)
    try {
      const [sent] = await sendInvites(WORKSPACE.id, [invite.email], invite.project ?? null)
      await loadWorkspace().catch(() => undefined)
      if (sent?.status === 'failed') toast.error(sent.error ?? 'The email couldn’t be sent.')
      else toast(sent?.status === 'added' ? 'They’re already in' : 'Invite sent again')
    } catch (e) {
      toast.error(errorText(e))
    }
    setSending(null)
  }
  // Whoever sent an invite, and the owner, can send it again or cancel it. Sending it again to a
  // project takes being in that project.
  const mine = (invite: Invite) => owner || invite.by === ME.id
  const canResend = (invite: Invite) =>
    mine(invite) && (!invite.project || MY_PROJECTS.some((p) => p.id === invite.project))
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <div className="flex items-center">
          <span className="text-sm text-muted-foreground">
            {people.length} {people.length === 1 ? 'member' : 'members'}
          </span>
          <Button size="sm" className="ml-auto" onClick={() => setInviteOpen(true)}>
            <Plus />
            Invite people
          </Button>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <SortableHead id="name" sort={sort} onSort={toggle}>
                Name
              </SortableHead>
              <SortableHead id="email" sort={sort} onSort={toggle}>
                Email
              </SortableHead>
              <SortableHead id="role" sort={sort} onSort={toggle} className="w-40">
                Role
              </SortableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((p) => (
              <TableRow key={p.id}>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <PersonAvatar id={p.id} />
                    {p.name}
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">{p.email}</TableCell>
                <TableCell>
                  {owner && p.id !== ME.id ? (
                    <RoleSelect
                      person={p}
                      onOwner={() => setHeir(p)}
                      onRemove={() => setLeaver(p)}
                    />
                  ) : (
                    <span className="flex h-8 items-center text-muted-foreground">
                      {roleOf(p.id)}
                    </span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {ASKS.length > 0 && (
        <section className="space-y-2">
          <h2 className="type-section">Asked to join</h2>
          <ItemGroup>
            {ASKS.map((a, i) => (
              <div key={a.id}>
                {i > 0 && <Separator />}
                <AskRow
                  ask={a}
                  busy={busy === a.id && !declining}
                  disabled={!!busy}
                  onDecline={() => {
                    setDeclining(true)
                    void answer(a.id, () => dropJoinRequest(a.id), 'Declined').then(() =>
                      setDeclining(false)
                    )
                  }}
                  onLetIn={() =>
                    // With a project to offer, the owner picks one first.
                    MY_PROJECTS.length
                      ? setLetting(a)
                      : void answer(a.id, () => letIn(a.id), `${first(a.name)} is in`)
                  }
                />
              </div>
            ))}
          </ItemGroup>
        </section>
      )}

      {INVITES.length > 0 && (
        <section className="space-y-2">
          <h2 className="type-section">Invited</h2>
          <ItemGroup>
            {INVITES.map((invite, i) => (
              <div key={invite.id}>
                {i > 0 && <Separator />}
                <InviteRow
                  invite={invite}
                  sending={sending === invite.id}
                  disabled={!!busy || !!sending}
                  onSendAgain={canResend(invite) ? () => void sendAgain(invite) : undefined}
                  onCancel={
                    mine(invite)
                      ? () =>
                          void answer(invite.id, () => cancelInvite(invite.id), 'Invite cancelled')
                      : undefined
                  }
                />
              </div>
            ))}
          </ItemGroup>
        </section>
      )}

      <AlertDialog open={!!heir} onOpenChange={(o) => !o && setHeir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Make {heirShown?.name} the owner?</AlertDialogTitle>
            <AlertDialogDescription>
              {heirShown && first(heirShown.name)} can rename and delete {WORKSPACE.name} and let
              people in. You become a member.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={!!busy}
              onClick={() => {
                if (!heir) return
                const next = heir
                void answer(
                  next.id,
                  () => handOverWorkspace(WORKSPACE.id, next.id),
                  `${first(next.name)} now owns ${WORKSPACE.name}`
                ).then(() => setHeir(null))
              }}
            >
              {busy && busy === heir?.id ? 'Handing over…' : 'Make owner'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!leaver} onOpenChange={(o) => !o && setLeaver(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove {leaverShown?.name} from {WORKSPACE.name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {leaverShown && first(leaverShown.name)} leaves all its projects. What they decided
              stays.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={!!busy}
              onClick={() => {
                if (!leaver) return
                const gone = leaver
                void answer(
                  gone.id,
                  () => removeMember(WORKSPACE.id, gone.id),
                  `${first(gone.name)} removed`
                ).then(() => setLeaver(null))
              }}
            >
              {busy && busy === leaver?.id ? 'Removing…' : 'Remove'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <LetIn
        ask={letting}
        busy={!!letting && busy === letting.id}
        onClose={() => setLetting(null)}
        onLetIn={(projectId) => {
          if (!letting) return
          const asked = letting
          // Done or not, the list behind is fresh: someone already answered is gone from it.
          void answer(
            asked.id,
            () => letIn(asked.id, projectId),
            `${first(asked.name)} is in`
          ).then(() => setLetting(null))
        }}
      />
    </div>
  )
}

// The owner lets someone in and picks which of their own projects the person joins too, so the
// workspace isn't empty when they open it. With no projects to offer, Let in doesn't ask.
export function LetIn({
  ask,
  busy,
  onClose,
  onLetIn
}: {
  ask: Ask | null
  busy?: boolean
  onClose: () => void
  onLetIn: (projectId: string | null) => void
}) {
  const shown = useLast(ask)
  // The project they join too, picked for this person. Empty is the workspace only.
  const [picked, setPicked] = useState<{ ask: string; project: string } | null>(null)
  const projectId = picked && picked.ask === shown?.id ? picked.project : (MY_PROJECTS[0]?.id ?? '')
  return (
    <Dialog open={!!ask} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Let {shown && first(shown.name)} in</DialogTitle>
          <DialogDescription>{shown?.email}</DialogDescription>
        </DialogHeader>
        <ProjectField
          value={projectId}
          onChange={(project) => shown && setPicked({ ask: shown.id, project })}
        />
        <DialogFooter>
          <DialogClose render={<Button variant="outline">Cancel</Button>} />
          <Button disabled={busy} onClick={() => onLetIn(projectId || null)}>
            {busy ? 'Letting in…' : 'Let in'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
