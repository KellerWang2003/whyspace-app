import { useEffect, useEffectEvent, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import {
  LinkRefused,
  disconnectGitHub,
  errorText,
  linkRepo,
  loadGitHubRows,
  putRepoOnThread,
  putWorkOnThread,
  unlinkRepo,
  type GitHubRows
} from '@/lib/data'
import { PEOPLE } from '@/lib/workspace'
import { toastUndo } from './undo'
import { UNDO_MS } from './work'

// GitHub in Whyspace: public repos linked to projects, their pull requests and branches, and who
// people are on GitHub. Whyspace only reads GitHub; the github Edge Function writes these rows from
// what GitHub sends. They load beside the workspace (loadGitHubRows), again when the window comes
// back (from GitHub's own pages, say) and every minute while something shows them.

export type Repo = GitHubRows['repos'][number]
export type Work = GitHubRows['work'][number]
export type WorkState = 'open' | 'draft' | 'merged' | 'closed' | 'active'

let rows: GitHubRows = { accounts: [], installs: [], repos: [], work: [] }
let loaded = false
let version = 0
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()
// Repos unlinked a moment ago, while their toast can still undo it: hidden, not yet unlinked.
const leaving = new Set<string>()
const withoutLeaving = (r: GitHubRows): GitHubRows =>
  leaving.size
    ? {
        ...r,
        repos: r.repos.filter((x) => !leaving.has(x.id)),
        work: r.work.filter((w) => !leaving.has(w.project_repo_id))
      }
    : r

const bump = (): void => {
  version += 1
  listeners.forEach((l) => l())
}

export function reloadGitHub(): Promise<void> {
  loading ??= loadGitHubRows()
    .then((next) => {
      rows = withoutLeaving(next)
      loaded = true
      bump()
    })
    .finally(() => {
      loading = null
    })
  return loading
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  if (!loaded) void reloadGitHub()
  return () => listeners.delete(l)
}

if (typeof window !== 'undefined') {
  const back = (): void => {
    if (listeners.size && document.visibilityState === 'visible') void reloadGitHub()
  }
  window.addEventListener('focus', back)
  window.setInterval(back, 60_000)
}

/** Everything from GitHub you can see. Redraws when it changes. */
export function useGitHub(): GitHubRows & { loaded: boolean } {
  useSyncExternalStore(subscribe, () => version)
  return { ...rows, loaded }
}

// Shown at once, saved after, and put back if saving didn't work.
async function optimistic(next: GitHubRows, save: () => Promise<void>): Promise<boolean> {
  const before = rows
  rows = next
  bump()
  try {
    await save()
    return true
  } catch (e) {
    rows = before
    bump()
    toast.error(errorText(e))
    return false
  } finally {
    void reloadGitHub()
  }
}

// Who --------------------------------------------------------------------------------------------

/** Your GitHub account, when you connected one. */
export const accountOf = (profileId: string): GitHubRows['accounts'][number] | null =>
  rows.accounts.find((a) => a.profile_id === profileId) ?? null

/** The person in Whyspace behind a GitHub account, when they connected it and you can see them. */
export function personOnGitHub(githubId: number | null): string | null {
  if (githubId === null) return null
  const id = rows.accounts.find((a) => Number(a.github_id) === Number(githubId))?.profile_id
  return id && PEOPLE[id] ? id : null
}

/** Who did the newest thing to a pull request or branch: a person in Whyspace, or a GitHub login. */
export function lastBy(w: Work): { person: string | null; login: string | null } {
  const githubId = w.last_github_id ?? w.author_github_id
  return {
    person: personOnGitHub(githubId),
    login: w.last_login ?? w.author_login
  }
}

/** A name for someone on GitHub: their first name in Whyspace, else their GitHub login. */
export function nameOf(by: { person: string | null; login: string | null }): string {
  if (by.person) return PEOPLE[by.person]?.name.split(' ')[0] ?? ''
  return by.login ? `@${by.login}` : 'Someone'
}

// What --------------------------------------------------------------------------------------------

export const reposOf = (projectId: string): Repo[] =>
  rows.repos.filter((r) => r.project_id === projectId)

export const workOf = (projectId: string, threadId?: string | null): Work[] =>
  rows.work.filter(
    (w) => w.project_id === projectId && (threadId === undefined || w.thread_id === threadId)
  )

/** A thread's repos, or the project's own (part ''), newest activity first. One that went private was unlinked. */
export const reposIn = (projectId: string, part: string): Repo[] =>
  rows.repos
    .filter(
      (r) => r.project_id === projectId && (r.thread_id ?? '') === part && r.state !== 'private'
    )
    .sort((a, b) =>
      (b.last_activity_at ?? b.linked_at).localeCompare(a.last_activity_at ?? a.linked_at)
    )

/** A repo's pull requests and branches, whatever thread they're on, newest first. */
export const workOfRepo = (repo: Repo): Work[] =>
  rows.work.filter((w) => w.project_repo_id === repo.id)

export const repoOfWork = (w: Work): Repo | undefined =>
  rows.repos.find((r) => r.id === w.project_repo_id)

export const installsOf = (workspaceId: string): GitHubRows['installs'] =>
  rows.installs.filter((i) => i.workspace_id === workspaceId)

/** Whether a pull request or branch matches a search: its title, branch or number. */
export const workMatches = (w: Work, query: string): boolean =>
  !query ||
  w.title.toLowerCase().includes(query) ||
  (w.branch ?? '').toLowerCase().includes(query) ||
  (w.number !== null && `#${w.number}`.includes(query))

/** Still going: open, a draft, or a branch without a pull request yet. */
export const isActive = (w: Work): boolean => ['open', 'draft', 'active'].includes(w.state)

/** Pull requests a decision was built in: their descriptions link to it. */
export const builtIn = (decisionId: string): Work[] =>
  rows.work.filter((w) => w.decision_ids.includes(decisionId))

// Changes -------------------------------------------------------------------------------------------

// Link a repo to a project, then bring in its pull requests, and put it on the thread it was added
// from (Keller, Dec 6: a repo lives in a thread, among its artifacts). Says whether it linked.
// `quiet` says nothing when Whyspace still isn't on the repo's account, as when someone stopped on
// GitHub.
export async function linkToProject(
  projectId: string,
  repo: string,
  quiet = false,
  threadId: string | null = null
): Promise<boolean> {
  try {
    await linkRepo(projectId, repo)
    await reloadGitHub()
    const [owner, name] = repo.split('/')
    const linked = rows.repos.find(
      (r) =>
        r.project_id === projectId &&
        r.owner.toLowerCase() === owner?.toLowerCase() &&
        r.name.toLowerCase() === name?.toLowerCase()
    )
    if (linked && threadId) await moveRepo(linked, threadId)
    toast(`${name} linked`)
    return true
  } catch (e) {
    if (quiet && e instanceof LinkRefused && e.found?.status === 'not_installed') return false
    toast.error(e instanceof LinkRefused ? e.message : errorText(e))
    return false
  }
}

// A repo someone picked before Whyspace was on its account: kept while they add Whyspace on GitHub,
// then linked when they're back on the page they started from (Keller, Dec 5). The desktop app
// says when GitHub finished there (GITHUB_FINISHED); the web app comes back as a new page.
const LINK_AFTER = 'whyspace.github.link-after'
export const GITHUB_FINISHED = 'whyspace:github-finished'

export function linkAfterGitHub(
  projectId: string,
  repo: string,
  threadId: string | null = null
): void {
  try {
    localStorage.setItem(
      LINK_AFTER,
      JSON.stringify({ project: projectId, repo, thread: threadId, at: Date.now() })
    )
  } catch {
    /* storage blocked */
  }
}

export function forgetLinkAfterGitHub(): void {
  try {
    localStorage.removeItem(LINK_AFTER)
  } catch {
    /* storage blocked */
  }
}

type LinkAfter = { repo: string; thread: string | null }

function takeLinkAfterGitHub(projectId: string): LinkAfter | null {
  try {
    const saved = JSON.parse(localStorage.getItem(LINK_AFTER) ?? 'null') as {
      project: string
      repo: string
      thread?: string | null
      at: number
    } | null
    if (!saved || saved.project !== projectId) return null
    localStorage.removeItem(LINK_AFTER)
    return Date.now() - saved.at < 30 * 60_000
      ? { repo: saved.repo, thread: saved.thread ?? null }
      : null
  } catch {
    return null
  }
}

// Links the repo picked before going to GitHub, once, on the page that shows the project's repos.
export function useLinkAfterGitHub(projectId: string, link: (after: LinkAfter) => void): void {
  const look = useEffectEvent(() => {
    const after = takeLinkAfterGitHub(projectId)
    if (after) link(after)
  })
  useEffect(() => {
    const finished = (): void => look()
    finished()
    window.addEventListener(GITHUB_FINISHED, finished)
    return () => window.removeEventListener(GITHUB_FINISHED, finished)
  }, [projectId])
}

export function unlink(repo: Repo): Promise<boolean> {
  return optimistic(
    {
      ...rows,
      repos: rows.repos.filter((r) => r.id !== repo.id),
      work: rows.work.filter((w) => w.project_repo_id !== repo.id)
    },
    () => unlinkRepo(repo.id)
  )
}

// Unlinks it the way people do (Keller, Dec 6): it leaves at once, with Undo on the toast, and is unlinked only
// once that's gone, since unlinking drops its pull requests and branches.
export function unlinkLater(repo: Repo): void {
  const work = rows.work.filter((w) => w.project_repo_id === repo.id)
  leaving.add(repo.id)
  rows = withoutLeaving(rows)
  bump()
  const later = window.setTimeout(() => {
    leaving.delete(repo.id)
    void unlink(repo)
  }, UNDO_MS)
  toastUndo(`${repo.name} unlinked`, () => {
    window.clearTimeout(later)
    leaving.delete(repo.id)
    rows = {
      ...rows,
      repos: [...rows.repos.filter((r) => r.id !== repo.id), repo],
      work: [...rows.work.filter((w) => w.project_repo_id !== repo.id), ...work]
    }
    bump()
  })
}

export function disconnect(meId: string): Promise<boolean> {
  return optimistic({ ...rows, accounts: rows.accounts.filter((a) => a.profile_id !== meId) }, () =>
    disconnectGitHub(meId)
  )
}

export function moveWork(w: Work, threadId: string | null): Promise<boolean> {
  return optimistic(
    {
      ...rows,
      work: rows.work.map((x) =>
        x.id === w.id ? { ...x, thread_id: threadId, thread_from: 'person' } : x
      )
    },
    () => putWorkOnThread(w.id, threadId)
  )
}

// Puts a repo on a thread, among its artifacts, or onto the project itself (null).
export function moveRepo(repo: Repo, threadId: string | null): Promise<boolean> {
  return optimistic(
    {
      ...rows,
      repos: rows.repos.map((r) => (r.id === repo.id ? { ...r, thread_id: threadId } : r))
    },
    () => putRepoOnThread(repo.id, threadId)
  )
}
