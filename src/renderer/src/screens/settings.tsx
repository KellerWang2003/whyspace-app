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
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table'
import { SortableHead } from '@/components/app/sortable-table'
import { PersonAvatar } from '@/components/app/person'
import {
  cancelInvite,
  deleteWorkspace,
  errorText,
  handOverWorkspace,
  leaveWorkspace,
  limitMember,
  makeMember,
  removeMember,
  renameWorkspace,
  sendInvites,
  setWorkspaceAi
} from '@/lib/data'
import { formatDate } from '@/lib/format'
import { navigate } from '@/lib/router'
import {
  INVITES,
  ME,
  MEMBERS,
  MY_PROJECTS,
  PEOPLE,
  PROJECTS,
  WORKSPACE,
  change,
  firstName,
  leavingOnPurpose,
  loadWorkspace,
  previewRows,
  projectName,
  useDataVersion,
  type Invite,
  type Person
} from '@/lib/workspace'
import { useSort } from '@/lib/use-sort'
import { useStore } from '@/lib/store'

// Workspace settings: its name, its AI switch, and everyone in it. It works like a Figma team.
// Members are in every project and invite people by email. Someone invited to one project has
// limited access: they see only the projects they were added to and the people in them. One
// member owns the workspace: the owner renames it, deletes it, removes people from it, changes
// who is a member, turns its AI on or off and can hand it to someone else.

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
  const [asking, setAsking] = useState<'leave' | 'delete' | null>(null)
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
      <WorkspaceAi />
      {owner ? (
        <HandOverAndLeave open={asking === 'leave'} onClose={done} />
      ) : (
        <Leave open={asking === 'leave'} onClose={done} />
      )}
      <DeleteWorkspace open={asking === 'delete'} onClose={done} />
    </FieldSet>
  )
}

// Whyspace's AI for the whole workspace: one switch, the owner's. It says what the AI does (answers
// questions, checks new decisions for clashes), who does it (Claude, made by Anthropic) and what
// from, so nobody has to guess what AI means here. It's on by default. Flipping it shows at once
// and saves; if saving fails it flips back with a toast.
// Everyone else reads whether it's on, and who can change it.
export function WorkspaceAi() {
  useDataVersion()
  const owner = isOwner()
  const { id, aiOn } = WORKSPACE
  const theirs = firstName(WORKSPACE.ownerId)
  const flip = (on: boolean) =>
    void change(() => setWorkspaceAi(id, on), undefined, {
      preview: previewRows('workspaces', (all) =>
        all.map((w) => (w.id === id ? { ...w, ai_on: on } : w))
      ),
      failed: `Couldn’t turn AI ${on ? 'on' : 'off'}. Try again.`
    })
  return (
    <FieldGroup className="gap-0 border-y border-(--hifi-hairline)">
      <Field orientation="horizontal" className="items-start py-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <FieldLabel htmlFor="wg-ai" className="type-body">
            AI in this workspace
          </FieldLabel>
          {/* Two descriptions stack evenly here: shadcn pulls one up when another follows it. */}
          <FieldDescription className="nth-last-2:mt-0">
            Your Duet answers questions from this workspace’s decisions and docs, and checks new
            decisions against the ones your team confirmed. Claude, made by Anthropic, does both.
            Each person’s answers come only from what they can see, and Anthropic doesn’t train its
            models on any of it.
          </FieldDescription>
          {!owner && (
            <FieldDescription>
              Only the owner{theirs && `, ${theirs},`} can turn it {aiOn ? 'off' : 'on'}.
            </FieldDescription>
          )}
        </div>
        <Switch
          id="wg-ai"
          className="mt-0.5"
          checked={aiOn}
          disabled={!owner}
          onCheckedChange={flip}
        />
      </Field>
    </FieldGroup>
  )
}

type Asked = { open: boolean; onClose: () => void }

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
const LIMITED = { value: 'limited', label: 'Limited access' }
const OWNER = { value: 'owner', label: 'Owner' }
const REMOVE = { value: 'remove', label: 'Remove from workspace' }

// The owner's Role select on someone else's row. It reads what they have, Member or Limited
// access. Picking the other one changes it, picking Owner hands the workspace to them, and
// picking Remove takes them out of it, each after asking. Someone who hasn't signed in can't own
// the workspace, so they have no Owner to pick, and in a workspace with no project there is
// nothing to limit a member to (no `onLimit`).
export function RoleSelect({
  person,
  onMember,
  onLimit,
  onOwner,
  onRemove
}: {
  person: Person
  onMember: () => void
  onLimit?: () => void
  onOwner: () => void
  onRemove: () => void
}) {
  const now = person.limited ? LIMITED : MEMBER
  const canLimit = !!person.limited || !!onLimit
  return (
    <Select
      items={[MEMBER, ...(canLimit ? [LIMITED] : []), ...(person.signedIn ? [OWNER] : []), REMOVE]}
      value={now.value}
      onValueChange={(v) => {
        if (v === now.value) return
        if (v === MEMBER.value) onMember()
        if (v === LIMITED.value) onLimit?.()
        if (v === OWNER.value) onOwner()
        if (v === REMOVE.value) onRemove()
      }}
    >
      <SelectTrigger size="sm" className="w-36" aria-label={`${person.name}’s role`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end" alignItemWithTrigger={false}>
        <SelectItem value={MEMBER.value}>{MEMBER.label}</SelectItem>
        {canLimit && <SelectItem value={LIMITED.value}>{LIMITED.label}</SelectItem>}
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

// The owner limits a member to one project, picked here. They leave the others.
export function LimitDialog({
  person,
  busy,
  onLimit,
  onClose
}: {
  person: Person | null
  busy?: boolean
  onLimit: (projectId: string) => void
  onClose: () => void
}) {
  const shown = useLast(person)
  const [picked, setPicked] = useState<string | null>(null)
  const keeps = MY_PROJECTS.find((p) => p.id === picked) ?? MY_PROJECTS[0]
  const close = () => {
    setPicked(null)
    onClose()
  }
  return (
    <Dialog open={!!person} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Limit {shown?.name}’s access?</DialogTitle>
          <DialogDescription>
            {shown && first(shown.name)} keeps one project and leaves the others. What they decided
            stays.
          </DialogDescription>
        </DialogHeader>
        {keeps && (
          <Field>
            <FieldLabel>Project</FieldLabel>
            <Select
              items={MY_PROJECTS.map((p) => ({ value: p.id, label: p.name }))}
              value={keeps.id}
              onValueChange={(v) => v !== null && setPicked(v)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MY_PROJECTS.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        <DialogFooter>
          <DialogClose render={<Button variant="outline">Cancel</Button>} />
          <Button disabled={busy || !keeps} onClick={() => keeps && onLimit(keeps.id)}>
            {busy ? 'Limiting…' : 'Limit access'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// An emailed invite nobody has used yet. One to a single project says so: it gives limited
// access. Its sender and the owner can send it again, with a new link that works for another 14
// days, or cancel it.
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
            invite.project && `${projectName(invite.project) || 'One project'} only`,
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

// Everyone in the workspace, then the invites that haven't been used yet. Someone with limited
// access has the projects they're in under their name. The owner changes who is a member here.
// With limited access yourself you don't get this section (screens/settings-dialog.tsx): you only see
// some of the people, and can't invite anyone.
export function Members() {
  useDataVersion()
  const { setInviteOpen } = useStore()
  const owner = isOwner()
  // The owner, then the members, then the people with limited access, each by name. It's the
  // order the table starts in, and what Role sorts by.
  const ROLES = [OWNER.label, MEMBER.label, LIMITED.label]
  const rank = (p: Person) => (p.id === WORKSPACE.ownerId ? 0 : p.limited ? 2 : 1)
  const people = MEMBERS.flatMap((id) => (PEOPLE[id] ? [PEOPLE[id]] : [])).sort(
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)
  )
  const limited = people.filter((p) => p.limited).length
  const members = people.length - limited
  const { sorted, sort, toggle } = useSort(people, {
    name: (p) => p.name,
    email: (p) => p.email,
    role: rank
  })
  const projectsOf = (id: string) =>
    PROJECTS.filter((p) => p.members.includes(id))
      .map((p) => p.name)
      .join(', ')
  // Who the owner is about to hand the workspace to, take out of it, make a member or limit.
  const [heir, setHeir] = useState<Person | null>(null)
  const [leaver, setLeaver] = useState<Person | null>(null)
  const [joiner, setJoiner] = useState<Person | null>(null)
  const [limiting, setLimiting] = useState<Person | null>(null)
  const heirShown = useLast(heir)
  const leaverShown = useLast(leaver)
  const joinerShown = useLast(joiner)
  // The invite or member being answered.
  const [busy, setBusy] = useState<string | null>(null)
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
  // Whoever sent an invite, and the owner, can send it again or cancel it.
  const mine = (invite: Invite) => owner || invite.by === ME.id
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <div className="flex items-center">
          <span className="text-sm text-muted-foreground">
            {members} {members === 1 ? 'member' : 'members'}
            {limited > 0 && ` · ${limited} with limited access`}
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
              <SortableHead id="role" sort={sort} onSort={toggle} className="w-44">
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
                    <div className="min-w-0">
                      <div>{p.name}</div>
                      {p.limited && (
                        <div className="text-xs whitespace-normal text-muted-foreground">
                          {projectsOf(p.id)}
                        </div>
                      )}
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">{p.email}</TableCell>
                <TableCell>
                  {owner && p.id !== ME.id ? (
                    <RoleSelect
                      person={p}
                      onMember={() => setJoiner(p)}
                      onLimit={MY_PROJECTS.length > 0 ? () => setLimiting(p) : undefined}
                      onOwner={() => setHeir(p)}
                      onRemove={() => setLeaver(p)}
                    />
                  ) : (
                    <span className="flex h-8 items-center text-muted-foreground">
                      {ROLES[rank(p)]}
                    </span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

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
                  onSendAgain={mine(invite) ? () => void sendAgain(invite) : undefined}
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

      <AlertDialog open={!!joiner} onOpenChange={(o) => !o && setJoiner(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Make {joinerShown?.name} a member?</AlertDialogTitle>
            <AlertDialogDescription>
              {joinerShown && first(joinerShown.name)} joins every project in {WORKSPACE.name} and
              can invite people.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={!!busy}
              onClick={() => {
                if (!joiner) return
                const next = joiner
                void answer(
                  next.id,
                  () => makeMember(WORKSPACE.id, next.id),
                  `${first(next.name)} is now a member`
                ).then(() => setJoiner(null))
              }}
            >
              {busy && busy === joiner?.id ? 'Saving…' : 'Make member'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <LimitDialog
        person={limiting}
        busy={!!busy && busy === limiting?.id}
        onClose={() => setLimiting(null)}
        onLimit={(projectId) => {
          if (!limiting) return
          const next = limiting
          void answer(
            next.id,
            () => limitMember(WORKSPACE.id, next.id, projectId),
            `${first(next.name)} now has limited access`
          ).then(() => setLimiting(null))
        }}
      />

      <AlertDialog open={!!heir} onOpenChange={(o) => !o && setHeir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Make {heirShown?.name} the owner?</AlertDialogTitle>
            <AlertDialogDescription>
              {heirShown && first(heirShown.name)} can rename and delete {WORKSPACE.name} and remove
              people. You become a member.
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
    </div>
  )
}
