import { useState } from 'react'
import { Check, Link2 } from 'lucide-react'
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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { copyLink } from '@/lib/copy-link'
import { createProject, errorText, sendInvites, type InviteResult } from '@/lib/data'
import { MY_PROJECTS, change, loadWorkspace, projectName } from '@/lib/workspace'
import { linkTo, navigate, useRoute } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { ReplyDialog } from '@/app/reply-dialog'
import { SearchPanel } from '@/app/search'
import { SpotArt } from '@/components/brand/spot-art'
import { NewProjectIconButton } from '@/components/app/project-icon-picker'
import { defaultIcon, type ProjectIcon } from '@/components/app/project-icon'
import { WorkspaceDialog } from '@/screens/welcome'

// Everything the nav opens on top of the current screen lives here, so Search, New project, Invite,
// a new workspace and replying to a teammate work from any page.
export function GlobalDialogs() {
  return (
    <>
      <SearchPanel />
      <ReplyDialog />
      <NewProjectDialog />
      <InviteDialog />
      <WorkspaceDialog />
    </>
  )
}

// A new project in your workspace, with you as its first member.
function NewProjectDialog() {
  const { newProjectOpen, setNewProjectOpen, current } = useStore()
  const [name, setName] = useState('')
  const [brief, setBrief] = useState('')
  const [icon, setIcon] = useState<ProjectIcon>(() => defaultIcon(String(Date.now())))
  const [busy, setBusy] = useState(false)
  const close = () => {
    setName('')
    setBrief('')
    setIcon(defaultIcon(String(Date.now())))
    setNewProjectOpen(false)
  }

  const create = async () => {
    if (!current || !name.trim()) return
    setBusy(true)
    let id = ''
    const ok = await change(async () => {
      id = await createProject(current.id, name, brief, icon.icon ?? 'star', icon.color)
    }, 'Project created')
    setBusy(false)
    if (!ok) return
    close()
    navigate(`/p/${id}/home`)
  }

  return (
    <Dialog open={newProjectOpen} onOpenChange={(o) => (o ? setNewProjectOpen(true) : close())}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>Your team’s AI tools read the brief.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void create()
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="np-name">Project name</FieldLabel>
              <div className="flex items-center gap-2">
                <NewProjectIconButton
                  name={name || 'Whiskr'}
                  value={icon}
                  onChange={setIcon}
                  className="size-9"
                />
                <Input
                  id="np-name"
                  placeholder="Whiskr"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoFocus
                />
              </div>
            </Field>
            <Field>
              <FieldLabel htmlFor="np-brief">Brief</FieldLabel>
              <Textarea
                id="np-brief"
                rows={3}
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
                placeholder="A swipe app where cats find playdate matches."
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
              {busy ? 'Creating…' : 'Create project'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// What an invite can also do: let them into one of your projects. NONE is the workspace only.
const NONE = 'none'

// Any member invites people by email. Each address gets an email with a link that lets them
// straight into the workspace, and into the project picked here. The wireframe has a Role field in
// that place, but everyone is a member, and people only see the projects they're in. Copy link
// copies the workspace's join link instead, for anyone to ask to join.
function InviteDialog() {
  const { inviteOpen, setInviteOpen, current } = useStore()
  const [first, second] = useRoute()
  const here = first === 'p' && MY_PROJECTS.some((p) => p.id === second) ? second : undefined
  const [picked, setPicked] = useState<string | null>(null)
  const projectId = picked ?? here ?? MY_PROJECTS[0]?.id ?? NONE
  const [emails, setEmails] = useState('')
  const [results, setResults] = useState<InviteResult[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const again = () => {
    setEmails('')
    setResults(null)
    setError(null)
  }
  const close = () => {
    again()
    setPicked(null)
    setCopied(false)
    setInviteOpen(false)
  }

  const send = async () => {
    if (!current) return
    const list = [
      ...new Set(
        emails
          .split(/[\s,;]+/)
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean)
      )
    ]
    if (!list.length) return setError('Enter at least one email.')
    if (list.length > 20) return setError('Invite up to 20 people at a time.')
    setBusy(true)
    setError(null)
    try {
      const sent = await sendInvites(current.id, list, projectId === NONE ? null : projectId)
      // The invites that went out are on the Members page, and anyone added is in the project.
      await loadWorkspace().catch(() => undefined)
      if (sent.every((r) => r.status === 'sent')) {
        close()
        toast(sent.length === 1 ? 'Invite sent' : 'Invites sent')
      } else setResults(sent)
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(false)
  }

  const projects = [
    { value: NONE, label: 'No project' },
    ...MY_PROJECTS.map((p) => ({ value: p.id, label: p.name }))
  ]

  return (
    <Dialog open={inviteOpen} onOpenChange={(o) => (o ? setInviteOpen(true) : close())}>
      <DialogContent className="sm:max-w-lg" aria-describedby={undefined}>
        <DialogHeader className="gap-3">
          <SpotArt name="invite" className="-ml-1 h-28 self-start" />
          <DialogTitle>Invite people to {current?.name}</DialogTitle>
        </DialogHeader>
        {results ? (
          <div className="flex flex-col gap-4">
            <ul className="flex flex-col divide-y rounded-lg border">
              {results.map((r) => (
                <li key={r.email} className="px-3 py-2">
                  <span className="block truncate text-sm">{r.email}</span>
                  <span
                    className={cn(
                      'block text-sm',
                      r.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'
                    )}
                  >
                    {r.status === 'sent'
                      ? 'Invite sent.'
                      : r.status === 'added'
                        ? `Added to ${projectName(projectId)}.`
                        : (r.error ?? 'The email couldn’t be sent.')}
                  </span>
                </li>
              ))}
            </ul>
            <DialogFooter>
              <Button variant="ghost" className="sm:mr-auto sm:-ml-3" onClick={again}>
                Invite someone else
              </Button>
              <Button onClick={close}>Done</Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void send()
            }}
          >
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="inv-emails">Emails</FieldLabel>
                <Textarea
                  id="inv-emails"
                  rows={3}
                  value={emails}
                  onChange={(e) => setEmails(e.target.value)}
                  placeholder="trevor@whiskr.example, kelly@whiskr.example"
                  autoFocus
                />
                <FieldDescription>Everyone you invite joins as a member.</FieldDescription>
              </Field>
              {MY_PROJECTS.length > 0 && (
                <Field>
                  <FieldLabel>Project</FieldLabel>
                  <Select
                    items={projects}
                    value={projectId}
                    onValueChange={(v) => v !== null && setPicked(v)}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {projects.map((p) => (
                        <SelectItem key={p.value} value={p.value}>
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    {projectId === NONE
                      ? 'They join the workspace only.'
                      : 'They join this project too.'}
                  </FieldDescription>
                </Field>
              )}
              {error && <FieldError>{error}</FieldError>}
            </FieldGroup>
            <DialogFooter className="mt-6">
              <Button
                type="button"
                variant="ghost"
                className="sm:mr-auto sm:-ml-3"
                onClick={() =>
                  current && void copyLink(linkTo(`/join/${current.joinCode}`)).then(setCopied)
                }
              >
                {copied ? <Check /> : <Link2 />}
                {copied ? 'Copied' : 'Copy link'}
              </Button>
              <DialogClose
                render={
                  <Button type="button" variant="outline">
                    Cancel
                  </Button>
                }
              />
              <Button type="submit" disabled={busy}>
                {busy ? 'Sending…' : 'Send invites'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
