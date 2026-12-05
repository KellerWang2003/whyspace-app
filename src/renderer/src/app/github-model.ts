import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import {
  LinkRefused,
  disconnectGitHub,
  errorText,
  linkRepo,
  loadGitHubRows,
  putWorkOnThread,
  unlinkRepo,
  type GitHubRows
} from '@/lib/data'
import { PEOPLE } from '@/lib/workspace'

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

const bump = (): void => {
  version += 1
  listeners.forEach((l) => l())
}

export function reloadGitHub(): Promise<void> {
  loading ??= loadGitHubRows()
    .then((next) => {
      rows = next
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

// Link a repo to a project, then bring in its pull requests. Says whether it linked.
export async function linkToProject(projectId: string, repo: string): Promise<boolean> {
  try {
    await linkRepo(projectId, repo)
    await reloadGitHub()
    toast(`${repo.split('/')[1]} linked`)
    return true
  } catch (e) {
    toast.error(e instanceof LinkRefused ? e.message : errorText(e))
    return false
  }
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
