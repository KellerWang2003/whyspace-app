// What GitHub tells Whyspace, turned into pull requests and branches for the projects a repo is
// linked to. Every event about a repo first says whether it's still public (github_repo_seen): a
// repo that went private is unlinked there and then, and nothing more from it is kept.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'
import type { Pull } from './app.ts'

type Account = { id: number; login: string }
type RepoInEvent = {
  id: number
  name: string
  private: boolean
  html_url: string
  default_branch?: string
  owner: { login: string }
}
type Payload = {
  action?: string
  installation?: { id: number; account?: { login: string } }
  repository?: RepoInEvent
  repositories?: { id: number }[]
  repositories_added?: { id: number }[]
  repositories_removed?: { id: number }[]
  sender?: Account
  // push
  ref?: string
  deleted?: boolean
  // pull_request, pull_request_review
  pull_request?: Pull
  review?: { state: string; submitted_at: string | null }
}

/** One pull request or branch, as github_save takes it. */
export type Item = {
  key: string
  kind: 'pull' | 'branch'
  number?: number
  branch: string | null
  title: string
  state: 'open' | 'draft' | 'merged' | 'closed' | 'active'
  url: string
  author_id?: number | null
  author_login?: string | null
  actor_id: number | null
  actor_login: string | null
  action: string
  at: string
  links?: { project: string; thread: string }[]
  decisions?: { project: string; decision: string }[]
  replaces?: string
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const THREAD_LINK = new RegExp(`#/p/(${UUID})/t/(${UUID})`, 'gi')
const DECISION_LINK = new RegExp(`#/p/(${UUID})(?:/t/${UUID})?/decisions/(${UUID})`, 'gi')

/** The Whyspace threads and decisions a description links to. The database keeps only the ones in the project. */
export function linksIn(text: string | null): Pick<Item, 'links' | 'decisions'> {
  const body = (text ?? '').slice(0, 65536)
  const once = <T>(list: T[]): T[] => [...new Map(list.map((x) => [JSON.stringify(x), x])).values()]
  const links = once(
    [...body.matchAll(THREAD_LINK)].map((m) => ({
      project: m[1].toLowerCase(),
      thread: m[2].toLowerCase()
    }))
  ).slice(0, 20)
  const decisions = once(
    [...body.matchAll(DECISION_LINK)].map((m) => ({
      project: m[1].toLowerCase(),
      decision: m[2].toLowerCase()
    }))
  ).slice(0, 50)
  return { links, decisions }
}

function pullState(pr: Pull): Item['state'] {
  if (pr.merged || pr.merged_at) return 'merged'
  if (pr.state === 'closed') return 'closed'
  return pr.draft ? 'draft' : 'open'
}

/** A pull request as GitHub describes it, with what just happened to it and who did it. */
export function pullItem(
  pr: Pull,
  repoId: number,
  happened: { action: string; at: string; by: Account | null | undefined }
): Item {
  const ownBranch = pr.head.repo?.id === repoId ? pr.head.ref : null
  return {
    key: `pull:${pr.number}`,
    kind: 'pull',
    number: pr.number,
    branch: ownBranch,
    title: pr.title.slice(0, 300) || `#${pr.number}`,
    state: pullState(pr),
    url: pr.html_url,
    author_id: pr.user?.id ?? null,
    author_login: pr.user?.login ?? null,
    actor_id: happened.by?.id ?? null,
    actor_login: happened.by?.login ?? null,
    action: happened.action,
    at: happened.at,
    ...linksIn(pr.body)
  }
}

/** A pull request read back when a repo is linked, with what last happened to it as far as the list says. */
export function pullFromList(pr: Pull, repoId: number): Item {
  if (pr.merged_at)
    return pullItem(pr, repoId, { action: 'merged', at: pr.merged_at, by: pr.merged_by ?? null })
  if (pr.state === 'closed')
    return pullItem(pr, repoId, { action: 'closed', at: pr.closed_at ?? pr.updated_at, by: null })
  return pullItem(pr, repoId, { action: 'opened', at: pr.created_at, by: pr.user })
}

const PULL_ACTIONS: Record<string, (pr: Pull) => { action: string; at: (pr: Pull) => string }> = {
  opened: () => ({ action: 'opened', at: (pr) => pr.created_at }),
  reopened: () => ({ action: 'reopened', at: (pr) => pr.updated_at }),
  closed: (pr) => ({
    action: pr.merged || pr.merged_at ? 'merged' : 'closed',
    at: (p) => p.merged_at ?? p.closed_at ?? p.updated_at
  }),
  ready_for_review: () => ({ action: 'ready', at: (pr) => pr.updated_at }),
  converted_to_draft: () => ({ action: 'draft', at: (pr) => pr.updated_at }),
  synchronize: () => ({ action: 'pushed', at: (pr) => pr.updated_at })
}

const REVIEW_ACTIONS: Record<string, string> = {
  approved: 'approved',
  changes_requested: 'changes',
  commented: 'reviewed'
}

function idsOf(list: { id: number }[] | undefined): number[] | null {
  return list ? list.map((r) => r.id) : null
}

async function rpc(
  admin: SupabaseClient,
  name: string,
  args: Record<string, unknown>
): Promise<number> {
  const { data, error } = await admin.rpc(name, args)
  if (error) throw new Error(`${name} failed: ${error.message}`)
  return typeof data === 'number' ? data : 0
}

/** Handles one delivery. Returns what it did, for the log. */
export async function handleEvent(
  admin: SupabaseClient,
  event: string,
  p: Payload
): Promise<string> {
  const installation = p.installation?.id ?? null

  // The install itself -------------------------------------------------------------------------
  if (event === 'installation' && installation) {
    switch (p.action) {
      case 'created':
      case 'unsuspend':
        return `resumed ${await rpc(admin, 'github_resumed', { p_installation: installation, p_repo_ids: p.action === 'created' ? idsOf(p.repositories) : null })}`
      case 'deleted':
        return `paused ${await rpc(admin, 'github_paused', { p_installation: installation, p_repo_ids: null, p_forget: true })}`
      case 'suspend':
        return `paused ${await rpc(admin, 'github_paused', { p_installation: installation, p_repo_ids: null, p_forget: false })}`
      default:
        return 'nothing to do'
    }
  }
  if (event === 'installation_repositories' && installation) {
    const added = idsOf(p.repositories_added) ?? []
    const removed = idsOf(p.repositories_removed) ?? []
    const back = added.length
      ? await rpc(admin, 'github_resumed', { p_installation: installation, p_repo_ids: added })
      : 0
    const gone = removed.length
      ? await rpc(admin, 'github_paused', {
          p_installation: installation,
          p_repo_ids: removed,
          p_forget: false
        })
      : 0
    return `resumed ${back}, paused ${gone}`
  }

  const repo = p.repository
  if (!repo) return 'nothing to do'

  if (event === 'repository' && p.action === 'deleted') {
    return `unlinked ${await rpc(admin, 'github_repo_gone', { p_repo_id: repo.id })}`
  }

  // Still public, still linked somewhere? Nothing is kept from a repo that isn't.
  const linked = await rpc(admin, 'github_repo_seen', {
    p_repo_id: repo.id,
    p_owner: repo.owner.login,
    p_name: repo.name,
    p_private: repo.private,
    p_installation: installation
  })
  if (repo.private) return 'went private: unlinked'
  if (!linked) return 'not linked'

  const save = async (items: Item[]): Promise<string> =>
    `saved ${await rpc(admin, 'github_save', { p_repo_id: repo.id, p_items: items })}`

  if (event === 'push' && p.ref?.startsWith('refs/heads/')) {
    const branch = p.ref.slice('refs/heads/'.length)
    // Merges land on the main branch; the pull requests already say so.
    if (branch === repo.default_branch) return 'main branch'
    if (p.deleted)
      return `dropped ${await rpc(admin, 'github_drop', { p_repo_id: repo.id, p_key: `branch:${branch}` })}`
    return save([
      {
        key: `branch:${branch}`,
        kind: 'branch',
        branch,
        title: branch.slice(0, 300),
        state: 'active',
        url: `${repo.html_url}/tree/${branch.split('/').map(encodeURIComponent).join('/')}`,
        actor_id: p.sender?.id ?? null,
        actor_login: p.sender?.login ?? null,
        action: 'pushed',
        at: new Date().toISOString()
      }
    ])
  }

  if (event === 'pull_request' && p.pull_request) {
    const pr = p.pull_request
    const known = PULL_ACTIONS[p.action ?? '']
    if (known) {
      const { action, at } = known(pr)
      const item = pullItem(pr, repo.id, { action, at: at(pr), by: p.sender })
      if (p.action === 'opened' && item.branch) item.replaces = `branch:${item.branch}`
      return save([item])
    }
    // A new title or description: it changes those, and the threads and decisions it links to,
    // never what last happened.
    if (p.action === 'edited') {
      return save([pullItem(pr, repo.id, { action: 'opened', at: pr.created_at, by: pr.user })])
    }
    return 'nothing to do'
  }

  if (event === 'pull_request_review' && p.pull_request && p.review && p.action === 'submitted') {
    const action = REVIEW_ACTIONS[p.review.state.toLowerCase()]
    if (!action) return 'nothing to do'
    return save([
      pullItem(p.pull_request, repo.id, {
        action,
        at: p.review.submitted_at ?? new Date().toISOString(),
        by: p.sender
      })
    ])
  }

  // repository renamed, transferred, publicized or edited: github_repo_seen took care of it.
  return 'seen'
}
