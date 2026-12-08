import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { ChevronDown, FileText, FolderGit2, Plus, Search, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Textarea } from '@/components/ui/textarea'
import { GitHubMark } from '@/components/app/github'
import { errorText, findRepos, type PickableRepo } from '@/lib/data'
import { agoLabel } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ME, type Project } from '@/lib/workspace'
import { saveNewArtifact } from './artifact-parts'
import { accountOf, linkAfterGitHub, linkToProject, useLinkAfterGitHub } from './github-model'
import { pigmentOf } from './hifi-model'
import { addWhyspaceOnGitHub } from './project-github'
import { ThreadIcon } from './thread-ui'
import { threadOf, useThreads, type Thread } from './threads'

// Add artifact (Keller, Dec 6): a small menu of three ways in, side by side: Upload a file, Write or paste text and
// Connect a repo. Connect a repo is grayed out until you've connected a code host (GitHub for now), and opens an
// overlay of your repos to pick from, never a pasted link (Keller, Dec 5): your own public repos and your
// organizations'. One of yours Whyspace doesn't read yet adds Whyspace on GitHub first and links when you're back.
// In the panel each thread's shelf has a + beside its name and an empty thread a + tile; at full size it's an
// Add artifact button on the right. On a thread, or from a shelf, it adds there; otherwise "Add to" picks the thread.

const ROW =
  'flex h-8 w-full items-center gap-2.5 rounded-sm px-2 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0'

export type Bringing = { name: string; part: string } | null

// The + and what it opens. `bringing` is a repo still linking, for its thread's row to show as a tile.
export function useAddMenu(project: Project, thread: Thread | undefined) {
  const [bringing, setBringing] = useState<Bringing>(null)
  const link = (repo: string, part: string, quiet = false): void => {
    setBringing({ name: repo.split('/')[1] ?? repo, part })
    void linkToProject(project.id, repo, quiet, part || null).then(() => setBringing(null))
  }
  useLinkAfterGitHub(project.id, (after) => link(after.repo, after.thread ?? '', true))
  const open = !project.archived && !thread?.archived
  return {
    bringing,
    // `part` adds straight to that thread, like a shelf's +.
    button: (trigger?: ReactNode, part?: string) =>
      open ? (
        <AddMenu project={project} thread={thread} part={part} onLink={link} trigger={trigger} />
      ) : null
  }
}

// The + beside a thread's name on its shelf.
export function ShelfAdd({ name, ...props }: { name: string } & ComponentProps<typeof Button>) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      className="text-muted-foreground"
      aria-label={`Add to ${name}`}
      {...props}
    >
      <Plus />
    </Button>
  )
}

// A thread with nothing in it yet: a tile that's only a +, the size of the others.
export function AddTile(props: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      aria-label="Add artifact"
      data-press
      className="relative flex w-54 shrink-0 flex-col rounded-card border border-dashed p-(--artifact-card-pad) text-muted-foreground outline-none transition-colors hover:border-foreground/15 hover:bg-muted hover:text-foreground focus-ring data-popup-open:bg-muted"
      {...props}
    >
      {/* Spacers the height of a tile's picture and name line, with the + in the middle. */}
      <span className="h-(--artifact-preview-h-small)" />
      <span className="h-8" />
      <Plus className="absolute inset-0 m-auto size-5" />
    </button>
  )
}

// Where a repo can come from. GitHub for now; another code host is one more line here, with its own list, and the
// overlay gives each connected one a tab.
type CodeHost = { id: string; name: string; connected: () => boolean; mark: ReactNode }
const CODE_HOSTS: CodeHost[] = [
  { id: 'github', name: 'GitHub', connected: () => !!accountOf(ME.id), mark: <GitHubMark /> }
]

function AddMenu({
  project,
  thread,
  part: fixed,
  onLink,
  trigger
}: {
  project: Project
  thread?: Thread
  part?: string
  onLink: (repo: string, part: string) => void
  // Something other than the Add artifact button, like a shelf's + or the empty tile.
  trigger?: ReactNode
}) {
  const threads = useThreads(project.id)
  const [open, setOpen] = useState(false)
  const [writing, setWriting] = useState(false)
  const [picking, setPicking] = useState(false)
  const [to, setTo] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  // A shelf's + or a thread page adds to that thread. On Home the first thread, until you pick another; a project
  // with no threads keeps its artifacts on itself (Keller, Nov 23).
  const part = fixed ?? thread?.part ?? to ?? threads[0]?.part ?? ''
  const target = threadOf(project.id, part)
  const back = thread ? `/p/${project.id}/t/${thread.id}` : `/p/${project.id}/home`
  const hosts = CODE_HOSTS.filter((h) => h.connected())

  const connectRow = (
    <button
      type="button"
      className={ROW}
      disabled={!hosts.length}
      onClick={() => {
        setOpen(false)
        setPicking(true)
      }}
    >
      <FolderGit2 className="text-muted-foreground" />
      Connect a repo
    </button>
  )

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            (trigger as React.ReactElement | undefined) ?? (
              <Button variant="outline" size="sm" className="gap-1.5" />
            )
          }
        >
          {trigger ? undefined : (
            <>
              <Plus />
              Add artifact
            </>
          )}
        </PopoverTrigger>
        <PopoverContent align="end" className="flex w-64 flex-col overflow-hidden p-0">
          {fixed === undefined && !thread && threads.length > 0 && (
            <div className="flex items-center gap-2 border-b px-3 py-2 text-sm text-muted-foreground">
              Add to
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <button
                      type="button"
                      className="inline-flex h-7 min-w-0 items-center gap-1.5 rounded-lg border px-2.5 text-foreground outline-none hover:bg-muted focus-ring"
                    />
                  }
                >
                  <ThreadIcon
                    thread={target}
                    className="size-3.5 shrink-0"
                    style={{ color: pigmentOf(target) }}
                  />
                  <span className="truncate">{target.name}</span>
                  <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-52">
                  {threads.map((t) => (
                    <DropdownMenuItem key={t.id} onClick={() => setTo(t.part)} className="gap-2.5">
                      <ThreadIcon thread={t} className="size-4" style={{ color: pigmentOf(t) }} />
                      {t.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
          <div className="flex flex-col p-1">
            <button type="button" className={ROW} onClick={() => file.current?.click()}>
              <Upload className="text-muted-foreground" />
              Upload a file
            </button>
            <button
              type="button"
              className={ROW}
              onClick={() => {
                setOpen(false)
                setWriting(true)
              }}
            >
              <FileText className="text-muted-foreground" />
              Write or paste text
            </button>
            {hosts.length ? (
              connectRow
            ) : (
              // Grayed out until a code host is connected; the tip says where.
              <Tooltip>
                <TooltipTrigger render={<span className="block" />}>{connectRow}</TooltipTrigger>
                <TooltipContent side="left">
                  Connect GitHub in Settings › Connectors first
                </TooltipContent>
              </Tooltip>
            )}
          </div>
        </PopoverContent>
      </Popover>
      <input
        ref={file}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain,text/markdown,.md,text/csv"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void saveNewArtifact(project.id, { type: 'file', file: f, threadId: part })
          setOpen(false)
        }}
      />
      <WriteDialog
        open={writing}
        onClose={() => setWriting(false)}
        onAdd={(title, text) =>
          void saveNewArtifact(project.id, { type: 'text', title, text, threadId: part })
        }
      />
      <ConnectRepoDialog
        open={picking}
        onClose={() => setPicking(false)}
        project={project}
        target={thread ? undefined : target.part ? target : undefined}
        hosts={hosts}
        onPick={(r) => {
          const repo = `${r.owner}/${r.name}`
          setPicking(false)
          if (r.installed === false) {
            linkAfterGitHub(project.id, repo, part || null)
            void addWhyspaceOnGitHub(back, r.owner_id)
          } else onLink(repo, part)
        }}
        onAddOrg={() => {
          setPicking(false)
          void addWhyspaceOnGitHub(back)
        }}
      />
    </>
  )
}

// Connect a repo: your repos on a connected code host, to pick one. With more than one host, a tab each.
function ConnectRepoDialog({
  open,
  onClose,
  project,
  target,
  hosts,
  onPick,
  onAddOrg
}: {
  open: boolean
  onClose: () => void
  project: Project
  // The thread it goes to, named when you didn't start from it.
  target?: Thread
  hosts: CodeHost[]
  onPick: (r: PickableRepo) => void
  onAddOrg: () => void
}) {
  const [repos, setRepos] = useState<PickableRepo[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [host, setHost] = useState(hosts[0]?.id ?? 'github')
  const current = hosts.find((h) => h.id === host) ?? hosts[0]

  // Your repos each time it opens and when the window comes back (from GitHub's page).
  useEffect(() => {
    if (!open) return
    let live = true
    const read = (): void => {
      findRepos(project.id).then(
        (r) => {
          if (!live) return
          setRepos(r.repos)
          setProblem(null)
        },
        (e) => live && setProblem(errorText(e))
      )
    }
    read()
    window.addEventListener('focus', read)
    return () => {
      live = false
      window.removeEventListener('focus', read)
    }
  }, [open, project.id])

  const shown = (repos ?? []).filter(
    (r) => !r.linked && `${r.owner}/${r.name}`.toLowerCase().includes(q.trim().toLowerCase())
  )

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setQ('')
          onClose()
        }
      }}
    >
      <DialogContent className="gap-3 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Connect a repo
            {target && (
              <span className="inline-flex items-center gap-1.5 type-body text-muted-foreground">
                to
                <ThreadIcon
                  thread={target}
                  className="size-4"
                  style={{ color: pigmentOf(target) }}
                />
                {target.name}
              </span>
            )}
          </DialogTitle>
        </DialogHeader>
        {hosts.length > 1 && (
          <Tabs value={current?.id} onValueChange={(v) => setHost(String(v))}>
            <TabsList>
              {hosts.map((h) => (
                <TabsTrigger key={h.id} value={h.id} className="gap-1.5">
                  {h.mark}
                  {h.name}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a repo"
            aria-label="Find a repo"
            className="pl-8"
          />
        </div>
        <div className="-mx-2 flex max-h-80 min-h-40 flex-col overflow-y-auto">
          {repos === null && !problem
            ? ['w-40', 'w-32', 'w-44'].map((w) => (
                <span key={w} className="flex h-9 items-center gap-2.5 px-2">
                  <Skeleton className="size-4 rounded-sm" />
                  <Skeleton className={cn('h-2.5 rounded-full', w)} />
                </span>
              ))
            : shown.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={cn(ROW, 'h-9')}
                  onClick={() => onPick(r)}
                >
                  {current?.mark ?? <GitHubMark />}
                  <span className="min-w-0 flex-1 truncate">
                    <span className="text-muted-foreground">{r.owner}/</span>
                    {r.name}
                  </span>
                  {r.pushed_at && (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {agoLabel(r.pushed_at)}
                    </span>
                  )}
                </button>
              ))}
          {problem && <p className="px-2 py-1.5 text-xs text-muted-foreground">{problem}</p>}
          {repos !== null && q && shown.length === 0 && (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">No matches.</p>
          )}
          <button
            type="button"
            className={cn(ROW, 'h-9 text-muted-foreground hover:text-foreground')}
            onClick={onAddOrg}
          >
            <Plus />
            Add Whyspace to an organization
          </button>
        </div>
        <p className="text-xs text-muted-foreground">
          Everyone in {project.name} sees a linked repo’s activity.
        </p>
      </DialogContent>
    </Dialog>
  )
}

// Write or paste text: a title and the text, stored in Whyspace.
function WriteDialog({
  open,
  onClose,
  onAdd
}: {
  open: boolean
  onClose: () => void
  onAdd: (title: string, text: string) => void
}) {
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const done = (): void => {
    setTitle('')
    setText('')
    onClose()
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && done()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Write or paste text</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Input
            autoFocus
            placeholder="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-label="Title"
          />
          <Textarea
            placeholder="Paste an AI answer or notes"
            rows={8}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Text"
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={done}>
            Cancel
          </Button>
          <Button
            disabled={!text.trim()}
            onClick={() => {
              onAdd(title, text)
              done()
            }}
          >
            Add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
