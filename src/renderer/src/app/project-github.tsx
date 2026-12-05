import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Check, ExternalLink, Loader2, Lock, MoreHorizontal, Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { GitHubMark } from '@/components/app/github'
import { PersonAvatar } from '@/components/app/person'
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
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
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
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { errorText, findRepos, lookUpRepo, type FoundRepo, type PickableRepo } from '@/lib/data'
import { agoLabel, formatDate } from '@/lib/format'
import { platform } from '@/lib/platform'
import { cn } from '@/lib/utils'
import { ME, type Project } from '@/lib/workspace'
import { goToGitHub } from './app-links'
import {
  accountOf,
  lastBy,
  linkAfterGitHub,
  linkToProject,
  nameOf,
  reposOf,
  unlink,
  useGitHub,
  useLinkAfterGitHub,
  workOf,
  type Repo,
  type Work
} from './github-model'

// Project settings › GitHub: the public repos linked to the project. Anyone in the project links
// one or unlinks one, limited access included, and everyone in it sees their pull requests and
// branches (Keller, Dec 4). Only public repos: the github Edge Function checks on GitHub before it
// links one, and a linked repo that goes private is unlinked at once, leaving a note here.

const DONE: Record<string, string> = {
  opened: 'opened',
  reopened: 'reopened',
  ready: 'marked ready',
  draft: 'made a draft of',
  pushed: 'pushed to',
  reviewed: 'reviewed',
  approved: 'approved',
  changes: 'asked for changes on',
  merged: 'merged',
  closed: 'closed'
}

// "Kelly pushed to moving-dot 20 min ago": the newest thing in a repo.
function latestIn(work: Work[], repo: Repo): string | null {
  const w = work.find((x) => x.project_repo_id === repo.id)
  if (!w) return null
  const what = w.number ? `#${w.number}` : w.branch
  return `${nameOf(lastBy(w))} ${DONE[w.last_action] ?? w.last_action} ${what} ${agoLabel(w.last_at)}`
}

// GitHub's page to add Whyspace's App, on one account when it's known. It signs you in to GitHub on
// the way, so someone who never pressed Connect is connected after it too. GitHub sends you back to
// the page you started from.
async function addWhyspaceOnGitHub(back: string, targetId?: number): Promise<void> {
  try {
    if (await goToGitHub('install', back, targetId)) toast('Finish in your browser.')
  } catch (e) {
    toast.error(errorText(e))
  }
}

export function ProjectGitHub({ project }: { project: Project }) {
  const github = useGitHub()
  const [linking, setLinking] = useState(false)
  const [bringing, setBringing] = useState<string | null>(null)
  const [unlinking, setUnlinking] = useState<Repo | null>(null)
  const [shownUnlink, setShownUnlink] = useState<Repo | null>(null)
  if (unlinking && unlinking !== shownUnlink) setShownUnlink(unlinking)

  const repos = reposOf(project.id)
  const work = workOf(project.id)
  const wentPrivate = repos.filter((r) => r.state === 'private')
  const rows = repos.filter((r) => r.state !== 'private')
  const canLink = !project.archived

  const back = `/p/${project.id}/settings/github`
  const link = async (repo: string, quiet = false): Promise<void> => {
    setLinking(false)
    setBringing(repo)
    await linkToProject(project.id, repo, quiet)
    setBringing(null)
  }
  useLinkAfterGitHub(project.id, (repo) => void link(repo, true))

  if (!github.loaded)
    return (
      <section className="space-y-2" role="status" aria-label="Loading repos">
        <div className="flex min-h-8 items-center">
          <h2 className="type-section">Repos</h2>
        </div>
        {['w-32', 'w-40'].map((w) => (
          <Item key={w}>
            <ItemMedia variant="icon">
              <Skeleton className="size-4 rounded-sm" />
            </ItemMedia>
            <ItemContent>
              <Skeleton className={cn('h-2.5 rounded-full', w)} />
            </ItemContent>
          </Item>
        ))}
      </section>
    )

  return (
    <div className="max-w-2xl space-y-8">
      {wentPrivate.map((r) => (
        <div key={r.id} className="flex items-center gap-3 rounded-xl border px-4 py-3 text-sm">
          <Lock className="size-4 shrink-0 text-muted-foreground" />
          <span className="flex-1">{r.name} went private on GitHub, so it was unlinked.</span>
          <Button variant="ghost" size="sm" onClick={() => void unlink(r)}>
            OK
          </Button>
        </div>
      ))}
      <section className="space-y-2">
        <div className="flex min-h-8 items-center justify-between">
          <h2 className="type-section">Repos</h2>
          {canLink && (rows.length > 0 || bringing) && (
            <Button size="sm" variant="outline" onClick={() => setLinking(true)}>
              <Plus />
              Link a repo
            </Button>
          )}
        </div>
        {rows.length === 0 && !bringing ? (
          <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed px-5 py-6">
            <span className="flex items-center gap-2 text-sm">
              <GitHubMark />
              No repos yet
            </span>
            {canLink && (
              <Button size="sm" onClick={() => setLinking(true)}>
                <Plus />
                Link a repo
              </Button>
            )}
          </div>
        ) : (
          <ItemGroup>
            {bringing && (
              <Item>
                <ItemMedia variant="icon">
                  <GitHubMark />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>{bringing}</ItemTitle>
                  <ItemDescription className="flex items-center gap-1.5">
                    <Loader2 className="size-3.5 animate-spin" />
                    Bringing in pull requests
                  </ItemDescription>
                </ItemContent>
              </Item>
            )}
            {rows.map((r, i) => (
              <div key={r.id}>
                {(i > 0 || bringing) && <Separator />}
                <RepoRow
                  repo={r}
                  latest={latestIn(work, r)}
                  onUnlink={() => setUnlinking(r)}
                  onAddBack={() => void addWhyspaceOnGitHub(back)}
                />
              </div>
            ))}
          </ItemGroup>
        )}
      </section>
      <LinkRepoDialog
        project={project}
        back={back}
        open={linking}
        onOpenChange={setLinking}
        onLink={(repo) => void link(repo)}
      />
      <AlertDialog open={!!unlinking} onOpenChange={(o) => !o && setUnlinking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unlink {shownUnlink?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its pull requests and branches leave {project.name}. Nothing changes on GitHub.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const r = unlinking
                setUnlinking(null)
                if (r) void unlink(r).then((ok) => ok && toast(`${r.name} unlinked`))
              }}
            >
              Unlink
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function RepoRow({
  repo,
  latest,
  onUnlink,
  onAddBack
}: {
  repo: Repo
  latest: string | null
  onUnlink: () => void
  onAddBack: () => void
}) {
  const paused = repo.state === 'paused'
  const url = `https://github.com/${repo.owner}/${repo.name}`
  return (
    <Item>
      <ItemMedia variant="icon">
        <GitHubMark />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>
          {repo.owner}/{repo.name}
        </ItemTitle>
        {paused ? (
          <ItemDescription>Whyspace can’t see this repo on GitHub.</ItemDescription>
        ) : (
          latest && <ItemDescription>{latest}</ItemDescription>
        )}
      </ItemContent>
      <ItemActions>
        {paused ? (
          <Button size="sm" variant="outline" onClick={onAddBack}>
            Add back on GitHub
          </Button>
        ) : (
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            {repo.linked_by && <PersonAvatar id={repo.linked_by} className="size-5" />}
            {formatDate(repo.linked_at)}
          </span>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                size="icon-sm"
                variant="ghost"
                className="text-muted-foreground"
                aria-label={`More for ${repo.name}`}
              />
            }
          >
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => platform.openExternal(url)}>
              <ExternalLink />
              Open on GitHub
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onUnlink}>
              Unlink
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </ItemActions>
    </Item>
  )
}

// "owner/name" or a link to a repo on GitHub: looked up on GitHub as it's typed.
const looksLikeRepo = (text: string): boolean => /^\S+\/\S+$/.test(text.trim())

// Link a repo: the public repos Whyspace is on for the workspace, or a name or link typed or
// pasted in. The heads-up that everyone in the project sees its activity sits by the button.
export function LinkRepoDialog({
  project,
  back,
  open,
  onOpenChange,
  onLink
}: {
  project: Project
  // The page GitHub sends you back to, if you go there to add Whyspace.
  back: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onLink: (repo: string) => void
}) {
  const [repos, setRepos] = useState<PickableRepo[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [value, setValue] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [found, setFound] = useState<{ q: string; found: FoundRepo | null } | null>(null)
  // Each time it opens, it starts empty.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setValue('')
      setPicked(null)
      setFound(null)
      setProblem(null)
    }
  }

  // The workspace's repos, each time it opens and when the window comes back (from GitHub's page).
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

  // A name or link, looked up a moment after typing stops.
  const q = value.trim()
  const typedRepo = looksLikeRepo(q)
  useEffect(() => {
    if (!open || !typedRepo) return
    let live = true
    const wait = window.setTimeout(() => {
      lookUpRepo(project.id, q).then(
        (r) => live && setFound({ q, found: r.found }),
        (e) => {
          if (!live) return
          setFound({ q, found: null })
          setProblem(errorText(e))
        }
      )
    }, 400)
    return () => {
      live = false
      window.clearTimeout(wait)
    }
  }, [open, q, typedRepo, project.id])

  const answer = typedRepo && found?.q === q ? found.found : undefined
  const looking = typedRepo && found?.q !== q
  const shown = useMemo(
    () =>
      (repos ?? []).filter((r) =>
        !q || typedRepo ? true : `${r.owner}/${r.name}`.toLowerCase().includes(q.toLowerCase())
      ),
    [repos, q, typedRepo]
  )

  let error: ReactNode = null
  if (answer === null) error = 'There’s no public repo at that link.'
  else if (answer?.status === 'missing') error = 'There’s no public repo at that link.'
  else if (answer?.status === 'private')
    error = (
      <>
        <Lock className="size-3.5" />
        {answer.name} is private. Only public repos can be linked.
      </>
    )
  else if (answer?.status === 'ok' && answer.linked)
    error = `${answer.name} is already in ${project.name}.`

  const choice =
    answer?.status === 'ok' && !answer.linked
      ? `${answer.owner}/${answer.name}`
      : !typedRepo
        ? picked
        : null
  // One of your own repos that Whyspace doesn't read yet: Link adds Whyspace on GitHub first, and
  // the repo links when you're back.
  const notYet = !typedRepo
    ? repos?.find((r) => `${r.owner}/${r.name}` === picked && r.installed === false)
    : undefined
  const noRepos = repos !== null && repos.length === 0 && !q
  // A repo on a teammate's own account that Whyspace isn't on: only they can add it there.
  const myLogin = accountOf(ME.id)?.login.toLowerCase()
  const theirsToAdd =
    answer?.status === 'not_installed' &&
    answer.owner_type === 'User' &&
    !!myLogin &&
    answer.owner.toLowerCase() !== myLogin
  const addThenLink = (repo: string, ownerId?: number): void => {
    linkAfterGitHub(project.id, repo)
    void addWhyspaceOnGitHub(back, ownerId)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Link a repo</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                autoFocus
                className="pl-9"
                placeholder="Find a repo or paste a link"
                value={value}
                onChange={(e) => {
                  setValue(e.target.value)
                  setPicked(null)
                }}
                aria-invalid={!!error || undefined}
              />
              {looking && (
                <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
              )}
            </div>
            {error && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">{error}</p>
            )}
            {problem && !error && <p className="text-xs text-muted-foreground">{problem}</p>}
          </div>
          {theirsToAdd ? (
            <p className="rounded-xl bg-tray p-4 text-sm">
              Only @{answer.owner} can add Whyspace to their repos. Ask them to connect GitHub in
              Whyspace.
            </p>
          ) : answer?.status === 'not_installed' ? (
            <AddWhyspace
              text={`Whyspace isn’t on GitHub for ${answer.owner} yet.`}
              onAdd={() =>
                // Not connected yet: GitHub asks which account, and signs you in on the way.
                addThenLink(`${answer.owner}/${answer.name}`, myLogin ? answer.owner_id : undefined)
              }
            />
          ) : noRepos ? (
            <AddWhyspace
              text={
                accountOf(ME.id)
                  ? 'Pick the repos Whyspace can read on GitHub.'
                  : 'Connect GitHub to see your repos.'
              }
              action={accountOf(ME.id) ? 'Pick repos' : 'Connect GitHub'}
              onAdd={() => void addWhyspaceOnGitHub(back)}
            />
          ) : answer?.status === 'ok' && !answer.linked ? (
            <RepoChoice repo={answer} picked onPick={() => undefined} />
          ) : (
            !typedRepo && (
              <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
                {repos === null
                  ? ['w-40', 'w-32', 'w-48'].map((w) => (
                      <span key={w} className="flex items-center gap-3 px-2 py-2">
                        <Skeleton className="size-4 rounded-sm" />
                        <Skeleton className={cn('h-2.5 rounded-full', w)} />
                      </span>
                    ))
                  : shown.map((r) => (
                      <RepoChoice
                        key={r.id}
                        repo={r}
                        picked={picked === `${r.owner}/${r.name}`}
                        onPick={() => setPicked(`${r.owner}/${r.name}`)}
                      />
                    ))}
                {repos !== null && (
                  <button
                    type="button"
                    onClick={() => void addWhyspaceOnGitHub(back)}
                    className="flex items-center gap-3 rounded-lg px-2 py-2 text-left text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <Plus className="size-4" />
                    Add Whyspace to another GitHub account
                  </button>
                )}
              </div>
            )
          )}
        </div>
        <DialogFooter className="items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            Everyone in {project.name} will see its activity.
          </p>
          {notYet ? (
            <Button onClick={() => addThenLink(`${notYet.owner}/${notYet.name}`, notYet.owner_id)}>
              <GitHubMark />
              Continue on GitHub
            </Button>
          ) : (
            <Button disabled={!choice} onClick={() => choice && onLink(choice)}>
              Link
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function RepoChoice({
  repo,
  picked,
  onPick
}: {
  repo: PickableRepo
  picked: boolean
  onPick: () => void
}) {
  return (
    <button
      type="button"
      disabled={repo.linked}
      onClick={onPick}
      className={cn(
        'flex items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-muted disabled:opacity-60 disabled:hover:bg-transparent',
        picked && 'bg-muted'
      )}
    >
      <GitHubMark className="size-4" />
      <span className="min-w-0 flex-1 truncate text-sm">
        <span className="text-muted-foreground">{repo.owner}/</span>
        {repo.name}
      </span>
      {repo.linked ? (
        <span className="text-xs text-muted-foreground">Linked</span>
      ) : picked ? (
        <Check className="size-4" />
      ) : (
        repo.pushed_at && (
          <span className="text-xs text-muted-foreground">Updated {agoLabel(repo.pushed_at)}</span>
        )
      )}
    </button>
  )
}

function AddWhyspace({
  text,
  action = 'Add Whyspace on GitHub',
  onAdd
}: {
  text: string
  action?: string
  onAdd: () => void
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl bg-tray p-4">
      <p className="text-sm">{text}</p>
      <Button size="sm" onClick={onAdd}>
        <GitHubMark className="size-3.5 invert" />
        {action}
      </Button>
    </div>
  )
}
