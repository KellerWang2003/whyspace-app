// GitHub in Whyspace: signing in to GitHub, adding Whyspace's GitHub App, linking a public repo to
// a project, and what GitHub sends about linked repos. Whyspace only reads: nothing here writes to
// GitHub or keeps code.
//
//   POST { action: 'start', kind: 'connect' | 'install', workspace_id?, back?, target_id? }
//     -> { url }  GitHub's page to sign in, or to install the App (on the account target_id when
//        given). GitHub sends people back to app.whyspace.app/github, which finishes.
//   POST { action: 'finish', code, state, installation_id?, setup_action? }
//     -> { result: 'connected' | 'installed' | 'requested' | 'taken' | 'wrong' | 'expired',
//          login?, back?, next? }
//        Only the person who started can finish. Their GitHub sign-in says who they are and which
//        installs they reach, then it's revoked: no GitHub token is kept. A sign-in for a workspace
//        whose GitHub account doesn't have the App yet comes with next: GitHub's page to add it
//        there, where the same trip goes on (Keller, Dec 5).
//   POST { action: 'repos', project_id }
//     -> { repos: [...] } the public repos of the workspace's installs on organizations and the
//        asker's own public repos, each saying whether Whyspace reads it yet (installed)
//   POST { action: 'link', project_id, repo }
//     -> { link, brought }  Links one of those repos to the project, for anyone in it, and brings
//        in its recent pull requests. Only a repo the asker could pick from that list: their own,
//        or an organization's the workspace has Whyspace on (Keller, Dec 5).
//   POST /github/webhook  GitHub's deliveries, signed with GITHUB_WEBHOOK_SECRET.
//
// Unlinking a repo and disconnecting GitHub need no GitHub: the app deletes the row, and the
// access rules decide who may. Deployed with verify_jwt off: GitHub's deliveries carry no sign-in,
// and the function checks people's sign-ins itself.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'
import {
  SOMETHING_WRONG,
  claimsOf,
  corsHeaders,
  isUuid,
  noSession,
  readBody,
  refusal,
  reply,
  secretKey
} from '../_shared/http.ts'
import {
  type Pull,
  type Repo,
  appToken,
  env,
  gh,
  ghMaybe,
  installOn,
  installToken,
  repoOf,
  revoke,
  signedByGitHub,
  trade
} from './app.ts'
import { handleEvent, pullFromList } from './events.ts'
import { readState, signState } from './state.ts'

type Call = {
  admin: SupabaseClient
  /** The signed-in person's profile. */
  profile: string
  body: Record<string, unknown>
}

const WEB_APP = 'https://app.whyspace.app'

// A page in Whyspace to go back to: an address inside the app, or the desktop app.
function backOf(value: unknown): string {
  if (value === 'desktop') return 'desktop'
  if (typeof value === 'string' && /^\/[A-Za-z0-9/_-]{0,200}$/.test(value)) return value
  return '/settings/connectors'
}

async function inProject(
  admin: SupabaseClient,
  project: string,
  profile: string
): Promise<{ workspace: string; name: string } | null> {
  const { data } = await admin
    .from('project_members')
    .select('project_id, projects!inner(workspace_id, name)')
    .eq('project_id', project)
    .eq('profile_id', profile)
    .maybeSingle<{ project_id: string; projects: { workspace_id: string; name: string } }>()
  return data ? { workspace: data.projects.workspace_id, name: data.projects.name } : null
}

type Found =
  | { status: 'ok'; repo: Repo; installation: number }
  | { status: 'private'; owner: string; name: string }
  | { status: 'missing'; owner: string; name: string }
  | { status: 'not_installed'; owner: string; name: string; owner_id: number; owner_type: string }

/** What GitHub says about a repo someone named: public with Whyspace on it, or why not. */
async function findRepo(owner: string, name: string): Promise<Found> {
  const installation = await installOn(owner, name)
  const path = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`
  if (installation) {
    const repo = await gh<Repo>(path, await installToken(installation))
    if (repo.private) return { status: 'private', owner: repo.owner.login, name: repo.name }
    return { status: 'ok', repo, installation }
  }
  // Without the App on it, GitHub only answers about a public repo, and says nothing at all
  // about a private one: it looks missing until the App is added.
  const repo = await ghMaybe<Repo>(path, null)
  if (!repo) return { status: 'missing', owner, name }
  if (repo.private) return { status: 'private', owner: repo.owner.login, name: repo.name }
  return {
    status: 'not_installed',
    owner: repo.owner.login,
    name: repo.name,
    owner_id: repo.owner.id,
    owner_type: repo.owner.type
  }
}

type Shown = {
  id: number
  owner: string
  owner_id: number
  name: string
  url: string
  description: string | null
  pushed_at: string | null
  /** Whyspace's GitHub App reads it already, so it links at once. */
  installed: boolean
}

function shown(repo: Repo, installed = true): Shown {
  return {
    id: repo.id,
    owner: repo.owner.login,
    owner_id: repo.owner.id,
    name: repo.name,
    url: repo.html_url,
    description: repo.description,
    pushed_at: repo.pushed_at,
    installed
  }
}

// start ----------------------------------------------------------------------------------------

async function start({ admin, profile, body }: Call): Promise<Response> {
  const kind = body.kind === 'install' ? 'install' : body.kind === 'connect' ? 'connect' : null
  if (!kind) return reply(400, { error: 'Say whether to sign in or install.' })
  let workspace: string | null = null
  if (body.workspace_id !== undefined && body.workspace_id !== null) {
    if (!isUuid(body.workspace_id)) return reply(400, { error: 'Pick a workspace.' })
    const { data } = await admin
      .from('workspace_members')
      .select('workspace_id')
      .eq('workspace_id', body.workspace_id)
      .eq('profile_id', profile)
      .is('left_at', null)
      .maybeSingle()
    if (!data) return reply(403, { error: 'Only people in this workspace can add GitHub to it.' })
    workspace = body.workspace_id
  }
  const state = await signState({ p: profile, k: kind, w: workspace, b: backOf(body.back) })
  if (kind === 'connect') {
    const url = new URL('https://github.com/login/oauth/authorize')
    url.searchParams.set('client_id', env('GITHUB_CLIENT_ID'))
    url.searchParams.set('redirect_uri', `${WEB_APP}/github`)
    url.searchParams.set('state', state)
    return reply(200, { url: url.toString() })
  }
  const target =
    typeof body.target_id === 'number' && Number.isSafeInteger(body.target_id)
      ? body.target_id
      : null
  return reply(200, { url: installPage(target, state) })
}

/** GitHub's page to add Whyspace's App, on the account target when given, else where they pick. */
function installPage(target: number | null, state: string): string {
  const url = new URL(
    `https://github.com/apps/${encodeURIComponent(env('GITHUB_APP_SLUG'))}/installations/new${target ? '/permissions' : ''}`
  )
  if (target) url.searchParams.set('target_id', String(target))
  url.searchParams.set('state', state)
  return url.toString()
}

// finish ---------------------------------------------------------------------------------------

async function finish({ admin, profile, body }: Call): Promise<Response> {
  if (typeof body.state !== 'string' || typeof body.code !== 'string' || !body.code) {
    return reply(400, { error: 'This link is missing what GitHub sent back.' })
  }
  const state = await readState(body.state)
  if (state === 'expired') return reply(200, { result: 'expired' })
  if (!state) return reply(400, { error: "This link didn't come from Whyspace." })
  // Someone else's link, opened while signed in to Whyspace as you: it isn't yours to finish.
  if (state.p !== profile) return reply(200, { result: 'wrong', back: state.b })

  const userToken = await trade(body.code)
  if (!userToken) return reply(200, { result: 'expired', back: state.b })
  try {
    const me = await gh<{ id: number; login: string }>('/user', userToken)
    const { data: connected, error } = await admin.rpc('github_connect', {
      p_profile: profile,
      p_github_id: me.id,
      p_login: me.login
    })
    if (error) return refusal(error, 'github_connect')
    if (connected === 'taken')
      return reply(200, { result: 'taken', login: me.login, back: state.b })

    // The installs this person reaches on GitHub become ones the workspace can pick repos from.
    let account: string | null = null
    let ownHasIt = false
    if (state.w) {
      const reach = await gh<{
        installations: { id: number; account: { id: number; login: string } | null }[]
      }>('/user/installations?per_page=100', userToken)
      for (const install of reach.installations) {
        if (!install.account) continue
        if (install.account.id === me.id) ownHasIt = true
        const { error: added } = await admin.rpc('github_add_install', {
          p_workspace: state.w,
          p_profile: profile,
          p_installation: install.id,
          p_login: install.account.login
        })
        if (added) return refusal(added, 'github_add_install')
        if (String(install.id) === String(body.installation_id)) account = install.account.login
      }
    }
    if (state.k === 'install') {
      if (body.setup_action === 'request')
        return reply(200, { result: 'requested', login: me.login, back: state.b })
      return reply(200, { result: 'installed', login: me.login, account, back: state.b })
    }
    // Signed in, but the App isn't on their own account yet: go on to add it there, so their repos
    // link in one tap afterwards. Repos of an organization they're in still ask on their own.
    if (state.w && !ownHasIt) {
      const next = installPage(
        me.id,
        await signState({ p: profile, k: 'install', w: state.w, b: state.b })
      )
      return reply(200, { result: 'connected', login: me.login, back: state.b, next })
    }
    return reply(200, { result: 'connected', login: me.login, back: state.b })
  } finally {
    await revoke(userToken)
  }
}

// repos ----------------------------------------------------------------------------------------

// Whose account an install is on. It never changes, so it's kept while the function runs.
const installAccounts = new Map<number, { id: number; type: string }>()
async function accountOfInstall(installation: number): Promise<{ id: number; type: string }> {
  const kept = installAccounts.get(installation)
  if (kept) return kept
  const { account } = await gh<{ account: { id: number; type: string } | null }>(
    `/app/installations/${installation}`,
    await appToken()
  )
  const found = { id: account?.id ?? 0, type: account?.type ?? 'User' }
  installAccounts.set(installation, found)
  return found
}

async function repos({ admin, profile, body }: Call): Promise<Response> {
  if (!isUuid(body.project_id)) return reply(400, { error: 'Pick a project.' })
  const project = await inProject(admin, body.project_id, profile)
  if (!project) return reply(403, { error: 'Only people in this project can link a repo to it.' })

  const { data: linkedRows } = await admin
    .from('project_repos')
    .select('repo_id')
    .eq('project_id', body.project_id)
    .eq('state', 'linked')
  const linked = new Set((linkedRows ?? []).map((r: { repo_id: number }) => Number(r.repo_id)))

  const { data: me } = await admin
    .from('github_accounts')
    .select('github_id, login')
    .eq('profile_id', profile)
    .maybeSingle()
  const { data: installs } = await admin
    .from('github_installs')
    .select('installation_id, account_login')
    .eq('workspace_id', project.workspace)
    .order('added_at')
    .limit(10)
  const all: Shown[] = []
  let reader: string | null = null
  const readInstall = async (installation: number): Promise<void> => {
    const token = await installToken(installation)
    reader ??= token
    const page = await gh<{ repositories: Repo[] }>(
      '/installation/repositories?per_page=100',
      token
    )
    for (const repo of page.repositories)
      if (!repo.private && !all.some((r) => r.id === repo.id)) all.push(shown(repo))
  }
  for (const install of installs ?? []) {
    try {
      // Organizations' repos, and your own: a teammate's personal repos aren't yours to pick
      // (Keller, Dec 5). Linked to a project, they still show there for everyone in it.
      const owner = await accountOfInstall(Number(install.installation_id))
      if (owner.type !== 'Organization' && Number(owner.id) !== Number(me?.github_id)) continue
      await readInstall(Number(install.installation_id))
    } catch (e) {
      // An install that was removed on GitHub: the webhook forgets it.
      console.error("Listing an install's repos failed", install.installation_id, e)
    }
  }

  // The asker's own public repos, by who they are on GitHub, so the list shows them before
  // Whyspace is on their account (Keller, Dec 5). One that it can't read yet says so, and linking
  // it sends them to GitHub to add Whyspace there first.
  if (me?.login) {
    const login = encodeURIComponent(me.login)
    try {
      const mine = await ghMaybe<{ id: number }>(`/users/${login}/installation`, await appToken())
      if (mine && !(installs ?? []).some((i) => Number(i.installation_id) === mine.id))
        await readInstall(mine.id)
    } catch (e) {
      console.error("Reading the asker's own install failed", e)
    }
    try {
      const own = await gh<Repo[]>(
        `/users/${login}/repos?type=owner&sort=pushed&per_page=100`,
        reader
      )
      for (const repo of own)
        if (!repo.private && !all.some((r) => r.id === repo.id)) all.push(shown(repo, false))
    } catch (e) {
      console.error("Listing the asker's own repos failed", e)
    }
  }
  all.sort((a, b) => (b.pushed_at ?? '').localeCompare(a.pushed_at ?? ''))
  return reply(200, { repos: all.slice(0, 100).map((r) => ({ ...r, linked: linked.has(r.id) })) })
}

// link -----------------------------------------------------------------------------------------

async function link({ admin, profile, body }: Call): Promise<Response> {
  if (!isUuid(body.project_id)) return reply(400, { error: 'Pick a project.' })
  const named = typeof body.repo === 'string' ? repoOf(body.repo) : null
  if (!named) return reply(400, { error: 'Find a repo or paste its link.' })
  const project = await inProject(admin, body.project_id, profile)
  if (!project) return reply(403, { error: 'Only people in this project can link a repo to it.' })

  // Checked on GitHub now, whatever the app showed a moment ago.
  const found = await findRepo(named.owner, named.name)
  if (found.status === 'private') {
    return reply(403, {
      error: `${found.name} is private. Only public repos can be linked.`,
      found
    })
  }
  if (found.status === 'missing')
    return reply(404, { error: "There's no public repo at that link.", found })

  // Only from the list: your own repo, or an organization's that Whyspace is on for the workspace.
  const { data: me } = await admin
    .from('github_accounts')
    .select('github_id')
    .eq('profile_id', profile)
    .maybeSingle()
  const ownerId = found.status === 'ok' ? found.repo.owner.id : found.owner_id
  const yours = me !== null && Number(me.github_id) === Number(ownerId)
  let theirs = false
  if (!yours && found.status === 'ok' && found.repo.owner.type === 'Organization') {
    const { data: install } = await admin
      .from('github_installs')
      .select('installation_id')
      .eq('workspace_id', project.workspace)
      .eq('installation_id', found.installation)
      .maybeSingle()
    theirs = install !== null
  }
  if (!yours && !theirs) {
    return reply(403, { error: "Pick one of your own repos or your organizations'.", found })
  }
  if (found.status === 'not_installed') {
    return reply(409, { error: `Whyspace isn't on GitHub for ${found.owner} yet.`, found })
  }

  const { repo, installation } = found
  const { data: row, error } = await admin.rpc('github_link', {
    p_profile: profile,
    p_project: body.project_id,
    p_repo_id: repo.id,
    p_owner: repo.owner.login,
    p_name: repo.name,
    p_installation: installation
  })
  if (error) return refusal(error, 'github_link')
  await admin.rpc('github_add_install', {
    p_workspace: project.workspace,
    p_profile: profile,
    p_installation: installation,
    p_login: repo.owner.login
  })

  // Its recent pull requests, so the project doesn't start empty.
  let brought = 0
  try {
    const pulls = await gh<Pull[]>(
      `/repos/${encodeURIComponent(repo.owner.login)}/${encodeURIComponent(repo.name)}/pulls?state=all&sort=updated&direction=desc&per_page=30`,
      await installToken(installation)
    )
    if (pulls.length) {
      const { data } = await admin.rpc('github_save', {
        p_repo_id: repo.id,
        p_items: pulls.map((pr) => pullFromList(pr, repo.id))
      })
      brought = typeof data === 'number' ? data : 0
    }
  } catch (e) {
    console.error('Bringing in pull requests failed', repo.full_name, e)
  }
  return reply(200, { link: row, brought })
}

// The webhook ------------------------------------------------------------------------------------

async function webhook(req: Request, admin: SupabaseClient): Promise<Response> {
  const raw = await req.arrayBuffer()
  if (!(await signedByGitHub(raw, req.headers.get('X-Hub-Signature-256')))) {
    return new Response('Not signed by GitHub.', { status: 401 })
  }
  const event = req.headers.get('X-GitHub-Event') ?? ''
  const delivery = req.headers.get('X-GitHub-Delivery') ?? ''
  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(new TextDecoder().decode(raw))
  } catch {
    return new Response('Send JSON.', { status: 400 })
  }
  if (event === 'ping') return new Response('pong')
  try {
    const did = await handleEvent(admin, event, payload)
    console.log(`github ${event} ${String(payload.action ?? '')} ${delivery}: ${did}`)
    return new Response(did)
  } catch (e) {
    // GitHub shows the failure under the App's Advanced settings, where it can be sent again.
    console.error(`github ${event} ${delivery} failed`, e)
    return new Response(SOMETHING_WRONG, { status: 500 })
  }
}

const ACTIONS = new Map<unknown, (call: Call) => Promise<Response>>([
  ['start', start],
  ['finish', finish],
  ['repos', repos],
  ['link', link]
])

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' })

  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, secretKey(), noSession)
  if (new URL(req.url).pathname.endsWith('/webhook')) return webhook(req, admin)

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  const { data: who } = token ? await admin.auth.getUser(token) : { data: { user: null } }
  if (!who.user) return reply(401, { error: 'Sign in first.' })
  // An AI tool's token names the tool. GitHub is connected by people, from the app.
  if (claimsOf(token).client_id) return reply(403, { error: 'Open Whyspace to do this.' })

  const { data: me } = await admin
    .from('profiles')
    .select('id')
    .eq('user_id', who.user.id)
    .maybeSingle()
  if (!me) return reply(403, { error: 'Join a workspace first.' })

  const body = await readBody(req)
  if (!body) return reply(400, { error: 'Send JSON.' })
  const action = ACTIONS.get(body.action)
  if (!action) return reply(400, { error: 'Unknown action.' })

  try {
    return await action({ admin, profile: me.id, body })
  } catch (e) {
    console.error(`${body.action} failed`, e)
    return reply(500, { error: SOMETHING_WRONG })
  }
})
