import { useState } from 'react'
import { Plus } from 'lucide-react'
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
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table'
import { SortableHead } from '@/components/app/sortable-table'
import { PersonAvatar } from '@/components/app/person'
import { copyLink } from '@/lib/copy-link'
import {
  cancelInvite,
  deleteWorkspace,
  dropJoinRequest,
  handOverWorkspace,
  leaveWorkspace,
  letIn,
  renameWorkspace,
  resetJoinLink
} from '@/lib/data'
import { formatDate } from '@/lib/format'
import { linkTo, navigate } from '@/lib/router'
import {
  ASKS,
  INVITES,
  ME,
  MEMBERS,
  PEOPLE,
  WORKSPACE,
  change,
  firstName,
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
    const ok = await change(() => leaveWorkspace(id), `You left ${name}`)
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
    const ok = await change(async () => {
      await handOverWorkspace(id, next.id)
      await leaveWorkspace(id)
    }, `You left ${name}`)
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
    const ok = await change(() => deleteWorkspace(id), `${name} was deleted`)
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

const ROLES = [
  { value: 'member', label: 'Member' },
  { value: 'owner', label: 'Owner' }
]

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

// An emailed invite nobody has used yet. Its sender and the owner can cancel it.
export function InviteRow({
  invite,
  disabled,
  onCancel
}: {
  invite: Invite
  disabled?: boolean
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
      {onCancel && (
        <ItemActions>
          <Button
            size="sm"
            variant="ghost"
            className="text-muted-foreground"
            disabled={disabled}
            onClick={onCancel}
          >
            Cancel invite
          </Button>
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
  // The member the owner is about to hand the workspace to.
  const [heir, setHeir] = useState<Person | null>(null)
  // The ask or invite being answered.
  const [busy, setBusy] = useState<string | null>(null)
  const answer = async (id: string, work: () => Promise<unknown>, done: string) => {
    setBusy(id)
    await change(work, done)
    setBusy(null)
  }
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
                  {owner && p.id !== ME.id && p.signedIn ? (
                    <Select
                      items={ROLES}
                      value="member"
                      onValueChange={(v) => v === 'owner' && setHeir(p)}
                    >
                      <SelectTrigger size="sm" className="w-32" aria-label={`${p.name}’s role`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ROLES.map((r) => (
                          <SelectItem key={r.value} value={r.value}>
                            {r.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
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
                  busy={busy === a.id}
                  disabled={!!busy}
                  onDecline={() => void answer(a.id, () => dropJoinRequest(a.id), 'Declined')}
                  onLetIn={() => void answer(a.id, () => letIn(a.id), `${first(a.name)} is in`)}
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
                  disabled={!!busy}
                  onCancel={
                    owner || invite.by === ME.id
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
            <AlertDialogTitle>Make {heir?.name} the owner?</AlertDialogTitle>
            <AlertDialogDescription>
              {heir && first(heir.name)} can rename and delete {WORKSPACE.name} and let people in.
              You become a member.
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
    </div>
  )
}
