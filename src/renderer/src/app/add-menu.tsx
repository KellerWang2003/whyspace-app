import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, FileText, Link2, Plus, Upload } from 'lucide-react'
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
import { Textarea } from '@/components/ui/textarea'
import { GitHubMark } from '@/components/app/github'
import { SourceLogo } from '@/components/app/source-logo'
import { errorText, findRepos, type PickableRepo } from '@/lib/data'
import { agoLabel } from '@/lib/format'
import { placeOfLink, withScheme } from '@/lib/artifact-sources'
import { cn } from '@/lib/utils'
import { ME, type Project } from '@/lib/workspace'
import { saveNewArtifact, sourceOf } from './artifact-parts'
import { accountOf, linkAfterGitHub, linkToProject, useLinkAfterGitHub } from './github-model'
import { pigmentOf } from './hifi-model'
import { addWhyspaceOnGitHub, offToGitHub } from './project-github'
import { ThreadIcon } from './thread-ui'
import { threadOf, useThreads, type Thread } from './threads'

// One way to add to the artifacts (Keller, Dec 6, picked B): one + opens a small menu that does it all where you are.
// Paste a link, or type to find one of your repos; upload a file; write or paste text; or pick from your repos. On a
// thread it adds to that thread; on Home "Add to" picks the thread first. A repo is a list to pick from, never a
// pasted link (Keller, Dec 5): your own public repos and your organizations'. One of yours Whyspace doesn't read yet
// adds Whyspace on GitHub first and links when you're back, on the same thread.

const looksLikeLink = (s: string) => /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/i.test(s)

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
    button: (trigger?: ReactNode) =>
      open ? <AddMenu project={project} thread={thread} onLink={link} trigger={trigger} /> : null
  }
}

function AddMenu({
  project,
  thread,
  onLink,
  trigger
}: {
  project: Project
  thread?: Thread
  onLink: (repo: string, part: string) => void
  // Something other than the plain +, like the empty state's button.
  trigger?: ReactNode
}) {
  const threads = useThreads(project.id)
  const [open, setOpen] = useState(false)
  const [writing, setWriting] = useState(false)
  const [to, setTo] = useState<string | null>(null)
  const [value, setValue] = useState('')
  const [repos, setRepos] = useState<PickableRepo[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  // On a thread it's that thread. On Home the first thread, until you pick another; a project with no threads keeps
  // its artifacts on itself (Keller, Nov 23).
  const part = thread?.part ?? to ?? threads[0]?.part ?? ''
  const target = threadOf(project.id, part)
  const back = thread ? `/p/${project.id}/t/${thread.id}` : `/p/${project.id}/home`

  // Your repos, each time it opens and when the window comes back (from GitHub's page).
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

  const q = value.trim()
  const isLink = looksLikeLink(q)
  const place = isLink ? placeOfLink(withScheme(q)) : ''
  const shown = (repos ?? []).filter(
    (r) => !r.linked && (isLink || `${r.owner}/${r.name}`.toLowerCase().includes(q.toLowerCase()))
  )
  const connected = !!accountOf(ME.id)
  const close = (): void => {
    setOpen(false)
    setValue('')
  }
  const addLink = (): void => {
    void saveNewArtifact(project.id, { type: 'link', url: q, threadId: part })
    close()
  }
  const pick = (r: PickableRepo): void => {
    const repo = `${r.owner}/${r.name}`
    close()
    if (r.installed === false) {
      linkAfterGitHub(project.id, repo, part || null)
      void addWhyspaceOnGitHub(back, r.owner_id)
    } else onLink(repo, part)
  }
  const connectOrAdd = (): void => {
    close()
    if (connected) void addWhyspaceOnGitHub(back)
    else void offToGitHub('connect', back)
  }

  return (
    <>
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o)
          if (!o) setValue('')
        }}
      >
        <PopoverTrigger
          render={
            (trigger as React.ReactElement | undefined) ?? (
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground"
                aria-label="Add to artifacts"
              />
            )
          }
        >
          {trigger ? undefined : <Plus />}
        </PopoverTrigger>
        <PopoverContent align="end" className="flex w-80 flex-col overflow-hidden p-0">
          {!thread && threads.length > 0 && (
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
          <div className="flex h-10 items-center gap-2 border-b px-3">
            <Link2 className="size-4 shrink-0 text-muted-foreground" />
            {/* The row is the field: no box of its own. */}
            <input
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && isLink) addLink()
              }}
              placeholder="Paste a link or find a repo"
              aria-label="Paste a link or find a repo"
              className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div className="flex flex-col p-1">
            {isLink ? (
              <button type="button" className={ROW} onClick={addLink}>
                <SourceLogo source={sourceOf(withScheme(q)).source} />
                <span className="min-w-0 flex-1 truncate">Add {place}</span>
              </button>
            ) : (
              <>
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
              </>
            )}
          </div>
          {!isLink && (
            <>
              <div className="h-px bg-border" />
              <div className="flex max-h-64 flex-col overflow-y-auto p-1">
                <div className="px-2 pt-1.5 pb-1 text-xs text-muted-foreground">Your repos</div>
                {repos === null && !problem
                  ? ['w-40', 'w-32', 'w-44'].map((w) => (
                      <span key={w} className="flex h-8 items-center gap-2.5 px-2">
                        <Skeleton className="size-4 rounded-sm" />
                        <Skeleton className={cn('h-2.5 rounded-full', w)} />
                      </span>
                    ))
                  : shown.map((r) => (
                      <button key={r.id} type="button" className={ROW} onClick={() => pick(r)}>
                        <GitHubMark />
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
                  className={cn(ROW, 'text-muted-foreground hover:text-foreground')}
                  onClick={connectOrAdd}
                >
                  <Plus />
                  {connected
                    ? 'Add Whyspace to an organization'
                    : 'Connect GitHub to see your repos'}
                </button>
                <p className="px-2 pt-1 pb-1.5 text-xs text-muted-foreground">
                  Everyone in {project.name} sees a linked repo’s activity.
                </p>
              </div>
            </>
          )}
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
          close()
        }}
      />
      <WriteDialog
        open={writing}
        onClose={() => setWriting(false)}
        onAdd={(title, text) =>
          void saveNewArtifact(project.id, { type: 'text', title, text, threadId: part })
        }
      />
    </>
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
