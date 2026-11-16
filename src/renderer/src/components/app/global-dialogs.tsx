import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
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
import { createInvite, createProject, errorText } from '@/lib/data'
import { MY_PROJECTS, change, projectName } from '@/lib/workspace'
import { navigate, useRoute } from '@/lib/router'
import { useStore } from '@/lib/store'
import { ReplyDialog } from '@/app/reply-dialog'
import { SearchPanel } from '@/app/search'
import { SpotArt } from '@/components/brand/spot-art'
import { NewProjectIconButton } from '@/components/app/project-icon-picker'
import { defaultIcon, type ProjectIcon } from '@/components/app/project-icon'

// Everything the nav opens on top of the current screen lives here, so Search, New project, Invite
// and replying to a teammate work from any page.
export function GlobalDialogs() {
  return (
    <>
      <SearchPanel />
      <ReplyDialog />
      <NewProjectDialog />
      <InviteDialog />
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

// Any member can invite someone to their project. Each code works once, for 14 days, and only with
// the email it was made for, so it's shown here once to send yourself.
function InviteDialog() {
  const { inviteOpen, setInviteOpen } = useStore()
  const [first, second] = useRoute()
  const here = first === 'p' && MY_PROJECTS.some((p) => p.id === second) ? second : undefined
  const [picked, setPicked] = useState<string | null>(null)
  const projectId = picked ?? here ?? MY_PROJECTS[0]?.id ?? ''
  const [emails, setEmails] = useState('')
  const [codes, setCodes] = useState<{ email: string; code: string }[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const close = () => {
    setEmails('')
    setCodes(null)
    setError(null)
    setPicked(null)
    setInviteOpen(false)
  }

  const send = async () => {
    const list = [
      ...new Set(
        emails
          .split(/[\s,;]+/)
          .map((e) => e.trim())
          .filter(Boolean)
      )
    ]
    if (!list.length) {
      setError('Enter at least one email.')
      return
    }
    setBusy(true)
    setError(null)
    const made: { email: string; code: string }[] = []
    try {
      for (const email of list) made.push({ email, code: await createInvite(projectId, email) })
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(false)
    if (made.length) setCodes(made)
  }

  return (
    <Dialog open={inviteOpen} onOpenChange={(o) => (o ? setInviteOpen(true) : close())}>
      <DialogContent className="sm:max-w-lg" aria-describedby={undefined}>
        <DialogHeader className="gap-3">
          <SpotArt name="invite" className="-ml-1 h-28 self-start" />
          <DialogTitle>Invite people to {projectName(projectId) || 'a project'}</DialogTitle>
        </DialogHeader>
        {codes ? (
          <div className="flex flex-col gap-4">
            <p className="text-sm">
              Send each code to its person. It works once, for 14 days, and only with that email.
            </p>
            <ul className="flex flex-col divide-y rounded-lg border">
              {codes.map((c) => (
                <CodeRow key={c.code} {...c} />
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              You won’t see these codes again after you close this.
            </p>
            {error && <FieldError>{error}</FieldError>}
            <DialogFooter>
              <Button
                variant="ghost"
                className="sm:mr-auto sm:-ml-3"
                onClick={() => {
                  setCodes(null)
                  setEmails('')
                  setError(null)
                }}
              >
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
              {MY_PROJECTS.length > 1 && (
                <Field>
                  <FieldLabel>Project</FieldLabel>
                  <Select
                    items={MY_PROJECTS.map((p) => ({ value: p.id, label: p.name }))}
                    value={projectId}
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
              <Button type="submit" disabled={busy || !projectId}>
                {busy ? 'Creating…' : 'Create invite codes'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

function CodeRow({ email, code }: { email: string; code: string }) {
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      setFailed(true)
    }
  }
  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{email}</span>
        <span className="block font-mono text-sm tracking-wide select-all">{code}</span>
        {failed && (
          <span className="block text-xs text-muted-foreground">
            Copying didn’t work. Select the code and copy it yourself.
          </span>
        )}
      </span>
      <Button size="sm" variant="outline" onClick={() => void copy()}>
        {copied ? <Check /> : <Copy />}
        {copied ? 'Copied' : 'Copy code'}
      </Button>
    </li>
  )
}
