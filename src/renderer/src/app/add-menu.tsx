import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Link as LinkIcon, Plus, Search, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { GitHubMark } from '@/components/app/github'
import { withScheme } from '@/lib/artifact-sources'
import { errorText, findRepos, type PickableRepo } from '@/lib/data'
import { agoLabel } from '@/lib/format'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'
import { ME, type Project } from '@/lib/workspace'
import { saveNewArtifact } from './artifact-parts'
import { accountOf, linkAfterGitHub, linkToProject, useLinkAfterGitHub } from './github-model'
import { pigmentOf } from './hifi-model'
import { addWhyspaceOnGitHub } from './project-github'
import { addFromDrive, driveReady, useDrive } from './drive-model'
import { DriveRow } from './drive-ui'
import { ThreadIcon } from './thread-ui'
import { threadOf, useThreads, type Thread } from './threads'

// Add artifact (Keller, Dec 6, its own pop-up since Dec 8): drop a file or browse for one, pick a GitHub repo, add files
// from Google Drive (Keller, Dec 11: Google's own picker, app/drive-model.ts), or paste a link in its own section at the
// bottom. A repo needs a code host connected first (GitHub for now), and opens an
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
  // Google Drive, once you've connected it (Settings › Connectors, app/drive-connector.tsx).
  useDrive()
  const [open, setOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  const [to, setTo] = useState<string | null>(null)
  // A shelf's + or a thread page adds to that thread. On Home the first thread, until you pick another; a project
  // with no threads keeps its artifacts on itself (Keller, Nov 23).
  const part = fixed ?? thread?.part ?? to ?? threads[0]?.part ?? ''
  const target = threadOf(project.id, part)
  const back = thread ? `/p/${project.id}/t/${thread.id}` : `/p/${project.id}/home`
  const hosts = CODE_HOSTS.filter((h) => h.connected())
  const add = (item: { file: File } | { url: string }): void => {
    setOpen(false)
    void saveNewArtifact(
      project.id,
      'file' in item
        ? { type: 'file', file: item.file, threadId: part }
        : { type: 'link', url: item.url, threadId: part }
    )
  }

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger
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
        </DialogTrigger>
        <DialogContent className="gap-5 sm:max-w-lg">
          <DialogHeader className="gap-3">
            <DialogTitle className="type-heading">Add artifact</DialogTitle>
            <DialogDescription className="sr-only">
              Upload a file, pick a repo, add files from Google Drive or paste a link.
            </DialogDescription>
            {fixed === undefined && !thread && threads.length > 0 && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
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
                      <DropdownMenuItem
                        key={t.id}
                        onClick={() => setTo(t.part)}
                        className="gap-2.5"
                      >
                        <ThreadIcon thread={t} className="size-4" style={{ color: pigmentOf(t) }} />
                        {t.name}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}
          </DialogHeader>
          <DropFile onFile={(file) => add({ file })} />
          <RepoRow
            connected={hosts.length > 0}
            onPick={() => {
              setOpen(false)
              setPicking(true)
            }}
            onConnect={() => {
              setOpen(false)
              navigate('/settings/connectors')
            }}
          />
          <DriveRow
            connected={driveReady()}
            onPick={() => {
              setOpen(false)
              void addFromDrive(project.id, part)
            }}
            onConnect={() => {
              setOpen(false)
              navigate('/settings/connectors')
            }}
          />
          <div className="-mx-6 border-t" />
          <PasteLink onAdd={(url) => add({ url })} />
        </DialogContent>
      </Dialog>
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

// What the artifact-files store takes (its bucket in supabase/migrations): pictures, PDFs, plain text, Markdown and
// CSV, up to 10 MB. A .md or .csv can come without a type, so its ending counts too.
const TAKES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv'
]
const MAX_BYTES = 10 * 1024 * 1024
const takes = (file: File): boolean =>
  TAKES.includes(file.type) || (!file.type && /\.(md|markdown|txt|csv)$/i.test(file.name))

// Drop a file here, or browse: the box takes a dropped file or opens the computer's picker. A file the store can't
// keep says so in a toast instead of failing on its way up.
export function DropFile({ onFile }: { onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const take = (file?: File): void => {
    if (!file) return
    if (!takes(file))
      return void toast.error(
        'Whyspace keeps PDFs, pictures, text and CSV files. Paste a link to the rest.'
      )
    if (file.size > MAX_BYTES) return void toast.error('That file is over 10 MB.')
    onFile(file)
  }
  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          take(e.dataTransfer.files[0])
        }}
        className={cn(
          'flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center outline-none transition-colors hover:bg-muted/50 focus-ring',
          over && 'border-foreground/30 bg-muted'
        )}
      >
        <Upload className="size-5 text-muted-foreground" />
        <span className="text-sm font-medium">Drop a file here, or browse</span>
        <span className="text-xs text-muted-foreground">
          PDFs, pictures, text and CSV, up to 10 MB
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain,text/markdown,.md,text/csv"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          take(file)
        }}
      />
    </>
  )
}

// A GitHub repo: picks one of your repos once GitHub is connected, and until then says to connect it first, which
// opens Settings › Connectors.
export function RepoRow({
  connected,
  onPick,
  onConnect
}: {
  connected: boolean
  onPick: () => void
  onConnect: () => void
}) {
  const mark = (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-sm border bg-muted [&_svg]:size-4">
      <GitHubMark />
    </span>
  )
  if (connected)
    return (
      <button
        type="button"
        onClick={onPick}
        className="flex items-center gap-3 rounded-md border px-3 py-2.5 text-left outline-none transition-colors hover:bg-muted/50 focus-ring"
      >
        {mark}
        <span className="min-w-0 flex-1 text-sm font-medium">A GitHub repo</span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </button>
    )
  return (
    <div className="flex items-center gap-3 rounded-md border px-3 py-2.5">
      {mark}
      <span className="min-w-0 flex-1 text-sm font-medium">A GitHub repo</span>
      <Button size="xs" variant="secondary" onClick={onConnect}>
        Connect GitHub first
      </Button>
    </div>
  )
}

// Paste a link: a Figma file, a Google Doc or any page, kept as a link to where the work lives.
export function PasteLink({ onAdd }: { onAdd: (url: string) => void }) {
  const id = useId()
  const [url, setUrl] = useState('')
  const [wrong, setWrong] = useState(false)
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        const said = url.trim()
        if (!said) return
        if (!isLink(said)) return setWrong(true)
        onAdd(said)
        setUrl('')
      }}
    >
      <label htmlFor={id} className="text-sm font-medium">
        Paste a link
      </label>
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <LinkIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id={id}
            value={url}
            onChange={(e) => {
              setUrl(e.target.value)
              setWrong(false)
            }}
            placeholder="A Figma file, Google Doc or any page"
            aria-invalid={wrong || undefined}
            className="pl-9"
          />
        </div>
        <Button type="submit" disabled={!url.trim()}>
          Add
        </Button>
      </div>
      {wrong && <FieldError>That doesn’t look like a link.</FieldError>}
    </form>
  )
}

// A web address, with or without its https://: one word, with a dot in its site's name.
function isLink(said: string): boolean {
  if (/\s/.test(said)) return false
  try {
    const u = new URL(withScheme(said))
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.')
  } catch {
    return false
  }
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
