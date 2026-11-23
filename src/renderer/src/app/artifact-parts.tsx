import { useState } from 'react'
import { toast } from 'sonner'
import {
  ArrowUpRight,
  Check,
  Code,
  Copy,
  Film,
  HardDrive,
  Link2,
  MoreHorizontal,
  PenTool,
  Sparkles,
  Upload,
  FileText
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { PersonAvatar } from '@/components/app/person'
import { ArtifactPicture } from '@/components/app/artifact-picture'
import { addArtifact, addArtifactFile, errorText, fileLink, updateArtifact } from '@/lib/data'
import {
  ACTIVITY,
  DECISIONS,
  KIND_ROW,
  PEOPLE,
  change,
  reachOf,
  type Artifact,
  type ArtifactKind,
  type ArtifactSource,
  type Task
} from '@/lib/workspace'
import { platform } from '@/lib/platform'
import { useStore } from '@/lib/store'
import { useTasks } from '@/lib/work'
import { cn } from '@/lib/utils'
import { DecisionCard, MarksRow } from './card'
import { decisionsOf } from './card-model'
import { ThreadTag } from './thread-ui'
import { pigmentOf } from './hifi-model'
import { threadOf, type Thread } from './threads'
import type { Item } from './work'

// Artifacts are a quiet shelf of links: the work lives in its own tool. Only uploads and pasted text
// are stored in Whyspace.

export const SOURCE_ICON: Record<ArtifactSource, typeof FileText> = {
  Figma: PenTool,
  'Google Drive': HardDrive,
  GitHub: Code,
  Runway: Film,
  Claude: Sparkles,
  Notion: FileText,
  Link: Link2,
  Whyspace: Upload
}

// Guess where a pasted link lives.
export function sourceOf(url: string): { source: ArtifactSource; kind: ArtifactKind } {
  const u = url.toLowerCase()
  if (u.includes('figma.com')) return { source: 'Figma', kind: 'Figma' }
  if (u.includes('github.com')) return { source: 'GitHub', kind: 'Repo' }
  if (u.includes('drive.google') || u.includes('docs.google'))
    return { source: 'Google Drive', kind: 'Doc' }
  if (u.includes('runway')) return { source: 'Runway', kind: 'Video' }
  if (u.includes('claude.ai')) return { source: 'Claude', kind: 'AI output' }
  if (u.includes('notion.')) return { source: 'Notion', kind: 'Doc' }
  return { source: 'Link', kind: 'Prototype' }
}

const hostOf = (url: string) => url.replace(/^https?:\/\//, '').split('/')[0]
const withScheme = (url: string) => (/^https?:\/\//.test(url) ? url : `https://${url}`)

// The decisions an artifact follows, the knots that still need to update it, and who is in it now.
export function stateOf(a: Artifact, tasks: Task[]) {
  const follows = DECISIONS.filter(
    (d) =>
      reachOf(d.id, tasks).some((r) => r.artifact.id === a.id) ||
      d.evidence?.some((e) => e.artifact === a.id)
  )
  const tasksDue = [
    ...new Set(
      DECISIONS.flatMap((d) =>
        reachOf(d.id, tasks)
          .filter((r) => r.artifact.id === a.id && r.needsUpdate)
          .map((r) => r.task!)
      )
    )
  ]
  const pending = tasksDue.map((task) => ({
    task,
    decision: DECISIONS.find((d) => d.id === task.decision) ?? follows[0]
  }))
  const working = ACTIVITY.find((x) => x.artifact === a.id && x.state === 'active')
  return { follows, pending, working }
}

const firstName = (id: string) => PEOPLE[id]?.name.split(' ')[0] ?? ''

// Saving a new artifact: a link, an upload or pasted text, into a thread.
export type NewItem =
  | { type: 'link'; url: string; name?: string; threadId: string }
  | { type: 'file'; file: File; name?: string; threadId: string }
  | { type: 'text'; title: string; text: string; threadId: string }

export function saveNewArtifact(projectId: string, a: NewItem) {
  const threadId = a.threadId || null
  // A project with no threads keeps its artifacts on the project itself (Keller, Nov 23).
  const said = threadId ? `Added to ${threadOf(projectId, a.threadId).name}` : 'Artifact added'

  if (a.type === 'link') {
    const url = withScheme(a.url.trim())
    const { source, kind } = sourceOf(url)
    return change(
      () =>
        addArtifact({
          projectId,
          threadId,
          name: (a.name?.trim() || hostOf(url)).slice(0, 120),
          kind: KIND_ROW[kind],
          source,
          location: hostOf(url).slice(0, 120),
          url
        }),
      said
    )
  }
  if (a.type === 'file')
    return change(
      () =>
        addArtifactFile({ projectId, threadId, name: a.name?.trim() || a.file.name, file: a.file }),
      said
    )
  return change(
    () =>
      addArtifact({
        projectId,
        threadId,
        name: (a.title.trim() || 'Untitled note').slice(0, 120),
        kind: 'ai_output',
        source: 'Whyspace',
        location: 'Saved as text',
        body: a.text.trim()
      }),
    said
  )
}

// The color an artifact's picture is drawn in: its thread's, or the theme's gray when it has no thread.
export const accentOf = (a: Pick<Item, 'project' | 'part'>) =>
  a.part ? pigmentOf(threadOf(a.project, a.part)) : undefined

export function Tile({
  artifact: a,
  needsUpdate,
  onOpen
}: {
  artifact: Item
  needsUpdate: boolean
  onOpen: () => void
}) {
  const Icon = SOURCE_ICON[a.source]
  return (
    <button
      draggable
      onDragStart={(e) => e.dataTransfer.setData('whyspace/artifact', a.id)}
      onClick={onOpen}
      className="flex w-52 shrink-0 flex-col overflow-hidden rounded-xl bg-muted text-left transition-colors hover:bg-muted/70"
    >
      <div className="pointer-events-none h-24 overflow-hidden p-3">
        <ArtifactPicture artifact={a} accent={accentOf(a)} />
      </div>
      <div className="space-y-1 px-3 py-2">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium">{a.name}</span>
          {needsUpdate && (
            <span title="Needs update" className="size-1.5 shrink-0 rounded-full bg-foreground" />
          )}
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Icon className="size-3 shrink-0" />
          <span className="truncate">{a.source === 'Whyspace' ? 'Stored here' : a.source}</span>
        </div>
        <div className="truncate text-[11px] text-muted-foreground">
          {[firstName(a.owner), a.updated].filter(Boolean).join(' · ')}
        </div>
        <TileMarks artifact={a} />
      </div>
    </button>
  )
}

// The card's marks on the tile, so a shelf reads what is confirmed before anything opens.
function TileMarks({ artifact }: { artifact: Item }) {
  const tasks = useTasks()
  return <MarksRow decisions={decisionsOf(artifact, tasks)} className="pt-0.5" />
}

export function ArtifactSheet({
  artifact: a,
  tasks,
  threads,
  onMove,
  onRemove
}: {
  artifact: Item
  tasks: Task[]
  threads: Thread[]
  onMove: (threadId: string) => void
  onRemove: () => void
}) {
  const { patchTask } = useStore()
  const s = stateOf(a, tasks)
  const Icon = SOURCE_ICON[a.source]
  const stored = a.source === 'Whyspace'
  const [editing, setEditing] = useState(false)
  const openSource = () => {
    if (a.file) platform.openExternalSoon(fileLink(a.file)).catch((e) => toast.error(errorText(e)))
    else if (a.url) platform.openExternal(a.url)
    else toast('No link yet')
  }
  const copy = (text: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast('Prompt copied'),
      () => toast.error('Copying didn’t work. Select the text and copy it yourself.')
    )
  }

  return (
    <>
      <SheetHeader className="gap-1 border-b pr-24">
        <SheetTitle>{a.name}</SheetTitle>
        <SheetDescription className="flex items-center gap-1.5 text-xs">
          <Icon className="size-3.5" />
          {stored ? 'Stored in Whyspace' : a.source}
          {a.where ? ` · ${a.where}` : ''}
        </SheetDescription>
      </SheetHeader>
      <div className="space-y-6 p-4">
        <div className="h-48 overflow-hidden rounded-xl bg-muted p-3">
          <ArtifactPicture artifact={a} accent={accentOf(a)} />
        </div>
        <div className="flex items-center gap-2">
          {(a.url || a.file) && (
            <Button size="sm" className="flex-1" onClick={openSource}>
              {a.file ? 'Open file' : `Open in ${a.source === 'Link' ? 'browser' : a.source}`}
              <ArrowUpRight />
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="outline"
                  aria-label="More"
                  className={cn(!(a.url || a.file) && 'ml-auto')}
                >
                  <MoreHorizontal />
                </Button>
              }
            />
            <DropdownMenuContent align="end">
              {threads.length > 0 && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>Move to thread</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {threads.map((t) => (
                      <DropdownMenuItem
                        key={t.id}
                        disabled={t.part === a.part}
                        onClick={() => onMove(t.part)}
                      >
                        {t.name}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
              {a.url && (
                <DropdownMenuItem onClick={() => setEditing(true)}>Edit link</DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={onRemove}>
                Remove from Whyspace
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
          <ThreadTag projectId={a.project} part={a.part} /> · added by{' '}
          {firstName(a.owner) || 'someone'} · {a.updated}
        </p>
        {s.working && (
          <div className="flex items-center gap-2 text-sm">
            <PersonAvatar id={s.working.who} />
            <span>{firstName(s.working.who)} is in it now</span>
            <span className="truncate text-muted-foreground">· {s.working.tool ?? 'here'}</span>
          </div>
        )}
        {s.pending.map(({ decision, task }) => (
          <div key={task.id} className="space-y-2 rounded-lg border border-dashed p-3">
            <p className="text-xs font-medium">Needs update</p>
            {decision && <p className="text-sm">{decision.title}</p>}
            <div className="flex gap-2">
              {task.prompt && (
                <Button size="sm" variant="outline" onClick={() => copy(task.prompt!)}>
                  <Copy />
                  Copy prompt
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  patchTask(task.id, { status: 'done' })
                  toast('Marked updated', {
                    action: {
                      label: 'Undo',
                      onClick: () => patchTask(task.id, { status: task.status })
                    }
                  })
                }}
              >
                <Check />
                Mark updated
              </Button>
            </div>
          </div>
        ))}
        <DecisionCard artifact={a} decisions={s.follows} />
      </div>
      <EditLinkDialog artifact={a} open={editing} onOpenChange={setEditing} />
    </>
  )
}

function EditLinkDialog({
  artifact: a,
  open,
  onOpenChange
}: {
  artifact: Item
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [url, setUrl] = useState(a.url ?? '')
  const save = () => {
    const next = withScheme(url.trim())
    void change(
      () =>
        updateArtifact(a.id, {
          url: next,
          location: hostOf(next).slice(0, 120),
          source: sourceOf(next).source
        }),
      'Link changed'
    )
    onOpenChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit link</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (hostOf(url.trim())) save()
          }}
          className="space-y-4"
        >
          <Input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Link" />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!hostOf(url.trim())}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// Add an artifact: paste a link, upload a small file, or paste text, into one of the project's threads, or onto the
// project itself while it has none.
export function AddArtifactDialog({
  projectId,
  open,
  thread,
  threads,
  onClose
}: {
  projectId: string
  open: boolean
  thread?: string
  threads: Thread[]
  onClose: () => void
}) {
  const [tab, setTab] = useState('link')
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [to, setTo] = useState('')
  const target = to || thread || threads[0]?.part || ''
  const reset = () => {
    setUrl('')
    setTitle('')
    setText('')
    setFile(null)
    setTo('')
    setTab('link')
  }
  const done = () => {
    reset()
    onClose()
  }
  const host = hostOf(url.trim())
  const ready = ({ link: !!host, upload: !!file, text: !!text.trim() } as Record<string, boolean>)[
    tab
  ]

  const submit = () => {
    if (tab === 'link')
      void saveNewArtifact(projectId, { type: 'link', url, name: title, threadId: target })
    if (tab === 'upload' && file)
      void saveNewArtifact(projectId, { type: 'file', file, name: title, threadId: target })
    if (tab === 'text')
      void saveNewArtifact(projectId, { type: 'text', title, text, threadId: target })
    done()
  }
  const SourceIcon = SOURCE_ICON[sourceOf(url).source]

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) done()
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add artifact</DialogTitle>
        </DialogHeader>
        <Tabs value={tab} onValueChange={setTab} className="gap-4">
          <TabsList className="w-full">
            <TabsTrigger value="link">Link</TabsTrigger>
            <TabsTrigger value="upload">Upload</TabsTrigger>
            <TabsTrigger value="text">Text</TabsTrigger>
          </TabsList>
          <TabsContent value="link" className="space-y-3">
            <Input
              autoFocus
              placeholder="Paste a link"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              aria-label="Link"
            />
            {host && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <SourceIcon className="size-3.5" />
                {sourceOf(url).source} · {host}
              </p>
            )}
            <Input
              placeholder="Name (optional)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Name"
            />
          </TabsContent>
          <TabsContent value="upload" className="space-y-3">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-4 py-8 text-sm text-muted-foreground hover:border-foreground/40">
              <Upload className="size-4" />
              {file ? file.name : 'Choose a file'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain,text/markdown,text/csv"
                className="sr-only"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <p className="text-xs text-muted-foreground">
              Images, PDFs and text files up to 10 MB, stored in Whyspace.
            </p>
          </TabsContent>
          <TabsContent value="text" className="space-y-3">
            <Input
              placeholder="Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Title"
            />
            <Textarea
              placeholder="Paste an AI answer or notes"
              rows={6}
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label="Text"
            />
          </TabsContent>
        </Tabs>
        {threads.length > 0 && (
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Thread</Label>
            <Select
              items={threads.map((t) => ({ value: t.part, label: t.name }))}
              value={target}
              onValueChange={(v) => v !== null && setTo(v)}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Pick a thread" />
              </SelectTrigger>
              <SelectContent>
                {threads.map((t) => (
                  <SelectItem key={t.id} value={t.part}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={done}>
            Cancel
          </Button>
          <Button disabled={!ready} onClick={submit}>
            Add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
