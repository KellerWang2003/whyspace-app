import { useState } from 'react'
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
import { Textarea } from '@/components/ui/textarea'
import { createProject, errorText, sendInvites, type InviteResult } from '@/lib/data'
import {
  ME,
  MY_PROJECTS,
  PROJECTS,
  change,
  loadWorkspace,
  madeProject,
  projectName
} from '@/lib/workspace'
import { navigate } from '@/lib/router'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { ReplyDialog } from '@/app/reply-dialog'
import { SearchPanel } from '@/app/search'
import { SpotArt } from '@/components/brand/spot-art'
import { AccessField } from '@/components/app/access-field'
import { NewProjectIconButton } from '@/components/app/project-icon-picker'
import { defaultIcon, type ProjectIcon } from '@/components/app/project-icon'
import { InvitedDialog, WorkspaceDialog } from '@/screens/welcome'
import { hasSeen, markSeen, startTour, tourDue } from '@/app/onboarding'
import { ConnectToolsDialog, openConnectTools } from './connect-tools-dialog'
import { DriveWaitingDialog } from '@/app/drive-ui'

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
      <InvitedDialog />
      <ConnectToolsDialog />
      <DriveWaitingDialog />
    </>
  )
}

// A new project in your workspace. Every member of the workspace is in it from the start. It speaks to the one person
// making it, with examples any team would know (Keller, Dec 8).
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
    const first = !PROJECTS.some((p) => p.createdBy === ME.id)
    setBusy(true)
    let id = ''
    const ok = await change(async () => {
      id = await createProject(current.id, name, brief, icon.icon ?? 'star', icon.color)
      madeProject(id)
    }, 'Project created')
    setBusy(false)
    if (!ok) return
    close()
    navigate(`/p/${id}/home`)
    // Your first project starts its walkthrough right away (Keller, Dec 9, app/project-tour.tsx), which opens Connect
    // your AI tools as it ends. Someone who saw it already gets Connect at once, as before.
    if (tourDue(first)) startTour(id)
    else if (first && !hasSeen('connect')) {
      markSeen('connect')
      openConnectTools()
    }
  }

  return (
    <Dialog open={newProjectOpen} onOpenChange={(o) => (o ? setNewProjectOpen(true) : close())}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>Your AI tools read the brief.</DialogDescription>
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
                  name={name || 'Website redesign'}
                  value={icon}
                  onChange={setIcon}
                  className="size-9"
                />
                <Input
                  id="np-name"
                  placeholder="Website redesign"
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
                placeholder="What it’s for, in a sentence."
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

// Any member invites people by email. Each address gets an email with a link that lets them
// straight in: into the whole workspace, as a member, or into the one project picked here, with
// limited access. The wireframe has a Role field in that place. Opened from a project, the dialog
// starts on that project. The email is the only way in: there is no link to copy.
function InviteDialog() {
  const { inviteOpen, setInviteOpen, inviteProject, current } = useStore()
  // What the invite gives: a project, or empty for the whole workspace.
  const [picked, setPicked] = useState<string | null>(null)
  const from = MY_PROJECTS.some((p) => p.id === inviteProject) ? inviteProject : null
  const projectId = picked ?? from ?? ''
  const [emails, setEmails] = useState('')
  const [results, setResults] = useState<InviteResult[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const again = () => {
    setEmails('')
    setResults(null)
    setError(null)
  }
  const close = () => {
    again()
    setPicked(null)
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
      const sent = await sendInvites(current.id, list, projectId || null)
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
                  placeholder="alex@example.com, sam@example.com"
                  autoFocus
                />
              </Field>
              <AccessField value={projectId} onChange={setPicked} />
              {error && <FieldError>{error}</FieldError>}
            </FieldGroup>
            <DialogFooter className="mt-6">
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
