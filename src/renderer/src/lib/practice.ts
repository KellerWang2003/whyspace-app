import type { SupabaseClient } from '@supabase/supabase-js'

// The practice account (Keller, Dec 9): the Debug tab's Reset onboarding opens Whyspace as a brand-new account, with no
// projects and no data, to go through onboarding from the start. Nothing there is saved. While it's on, the Supabase
// client in this window never reaches the database: it reads and writes tables kept in this window (sessionStorage),
// which start with only you and a workspace of your own, and anything else (Bobbin, emails, uploads, live chat) is
// told it isn't saved. Exit, or closing the window, brings back your real app as it was. It's this window's alone, so
// the overlay and other windows stay real.

const FLAG = 'whyspace.practice'
const TABLES = 'whyspace.practice.tables'

type Row = Record<string, unknown>
/** Who you are and where, read from your real account as practice starts. */
export type PracticeSeed = {
  userId: string
  email: string
  profile: Row
  workspace: Row
  settings: Row | null
  credits: Row | null
  photo?: string
}

const NOT_SAVED = 'This isn’t saved in the practice account.'
const notSaved = { message: NOT_SAVED, code: 'practice', details: '', hint: '' }

function stored<T>(key: string): T | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}
function store(key: string, value: unknown): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Full or blocked: practice goes on in memory until the window reloads.
  }
}

/** Whether this window is in the practice account. */
export const practicing = (): boolean => !!stored<PracticeSeed>(FLAG)

// What the last practice left in this window: its tables and what onboarding it saw (app/onboarding.ts keeps that
// under `whyspace.onboarding.practice.*`), so every practice starts onboarding from the beginning.
function forget(): void {
  try {
    sessionStorage.removeItem(TABLES)
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i)
      if (key?.startsWith('whyspace.onboarding.practice')) sessionStorage.removeItem(key)
    }
  } catch {
    // Storage blocked: nothing was kept.
  }
}

const home = (): void => {
  window.location.hash = '#/today'
  window.location.reload()
}

/** Opens the practice account, fresh, in this window. */
export function startPractice(seed: PracticeSeed): void {
  const workspace = String(crypto.randomUUID())
  store(FLAG, {
    ...seed,
    workspace: { ...seed.workspace, id: workspace, owner_id: seed.profile.id },
    credits: seed.credits && { ...seed.credits, workspace_id: workspace }
  })
  forget()
  home()
}

/** Back to your real app. What was done in practice is gone. */
export function endPractice(): void {
  sessionStorage.removeItem(FLAG)
  forget()
  home()
}

// ---- The tables -------------------------------------------------------------------------------------------------

let seed: PracticeSeed
let tables: Record<string, Row[]> = {}
const me = (): string => String(seed.profile.id)
const now = (): string => new Date().toISOString()
const save = (): void => store(TABLES, tables)
const rowsOf = (table: string): Row[] => (tables[table] ??= [])

function fresh(): Record<string, Row[]> {
  return {
    workspaces: [seed.workspace],
    workspace_members: [
      {
        workspace_id: seed.workspace.id,
        profile_id: me(),
        joined_at: now(),
        left_at: null,
        limited: false
      }
    ],
    profiles: [seed.profile],
    member_settings: seed.settings ? [seed.settings] : []
  }
}

// What the database fills in itself when a row is added, for the tables practice adds to.
const FILLED: Record<string, () => Row> = {
  projects: () => ({
    brief: null,
    icon: 'star',
    color: 'apricot',
    cover_path: null,
    archived_at: null,
    archived_by: null,
    archived_tool: null,
    created_by: me()
  }),
  project_members: () => ({
    profile_id: me(),
    joined_at: now(),
    pinned: true,
    pin_position: null,
    last_seen_at: null
  }),
  threads: () => ({ position: 0, icon: null, intent: null, archived_at: null }),
  knots: () => ({
    thread_id: null,
    decision_id: null,
    description: null,
    state: 'open',
    priority: 'none',
    assignee_id: null,
    created_by: me(),
    due_on: null,
    tied_at: null,
    prompt: null,
    tool: null,
    is_update: false,
    updated_at: now()
  }),
  knot_comments: () => ({ author_id: me() }),
  hidden_threads: () => ({ profile_id: me() }),
  invites: () => ({
    invited_by: me(),
    accepted_at: null,
    expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString()
  }),
  artifacts: () => ({
    archived_at: null,
    archived_by: null,
    version: 1,
    owner_id: me(),
    added_by: me(),
    updated_at: now()
  })
}
const fill = (table: string, row: Row): Row => ({
  id: crypto.randomUUID(),
  created_at: now(),
  ...FILLED[table]?.(),
  ...row
})

const same = (a: unknown, b: unknown): boolean => a === b || String(a) === String(b)
const copy = <T>(v: T): T => (v == null ? v : (JSON.parse(JSON.stringify(v)) as T))
const result = (data: unknown, count: number | null = null) => ({
  data,
  error: null,
  count,
  status: 200,
  statusText: 'OK'
})
const refused = () => ({
  data: null,
  error: notSaved,
  count: null,
  status: 400,
  statusText: 'Practice'
})

// A stand-in for Supabase's query builder on one table: the same chain (select, insert, update, upsert, delete,
// filters, order, range, single), run against the practice tables when it's awaited. A filter it doesn't know lets
// every row through.
function query(table: string): unknown {
  let op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select'
  let values: Row[] = []
  let patch: Row = {}
  let conflict = ['id']
  const tests: ((r: Row) => boolean)[] = []
  const sorts: [string, boolean][] = []
  let one: 'single' | 'maybe' | null = null
  let counted = false
  let head = false
  let first = 0
  let last = Number.POSITIVE_INFINITY
  let most = Number.POSITIVE_INFINITY
  const list = (v: unknown): Row[] => (Array.isArray(v) ? v : [v]) as Row[]
  const compare =
    (pass: (a: string, b: string) => boolean) =>
    (c: string, v: unknown): unknown => {
      tests.push((r) => r[c] != null && pass(String(r[c]), String(v)))
      return self
    }

  const run = () => {
    const rows = rowsOf(table)
    const hit = (): Row[] => rows.filter((r) => tests.every((t) => t(r)))
    let out: Row[]
    if (op === 'select') out = hit()
    else if (op === 'insert') {
      out = values.map((v) => fill(table, v))
      rows.push(...out)
    } else if (op === 'upsert') {
      out = values.map((v) => {
        const there = rows.find((r) => conflict.every((c) => same(r[c], v[c])))
        if (there) return Object.assign(there, v)
        const added = fill(table, v)
        rows.push(added)
        return added
      })
    } else if (op === 'update') {
      out = hit()
      for (const r of out) Object.assign(r, patch, 'updated_at' in r ? { updated_at: now() } : {})
    } else {
      out = hit()
      tables[table] = rows.filter((r) => !out.includes(r))
    }
    if (op !== 'select') save()
    for (const [c, up] of [...sorts].reverse())
      out = [...out].sort((a, b) => {
        const x = a[c] == null ? '' : String(a[c])
        const y = b[c] == null ? '' : String(b[c])
        return (x < y ? -1 : x > y ? 1 : 0) * (up ? 1 : -1)
      })
    const total = out.length
    out = out.slice(first, Math.min(last + 1, first + most))
    if (head) return result(null, total)
    if (one === 'single' && out.length !== 1)
      return {
        data: null,
        error: { message: 'No rows found', code: 'PGRST116', details: '', hint: '' },
        count: null,
        status: 406,
        statusText: 'Not Acceptable'
      }
    if (one) return result(copy(out[0] ?? null))
    return result(copy(out), counted ? total : null)
  }

  const chain: Record<string, (...a: never[]) => unknown> = {
    select: (_c?: string, o?: { count?: string; head?: boolean }) => {
      if (o?.count) counted = true
      if (o?.head) head = true
      return self
    },
    insert: (v: unknown) => {
      op = 'insert'
      values = list(v)
      return self
    },
    upsert: (v: unknown, o?: { onConflict?: string }) => {
      op = 'upsert'
      values = list(v)
      if (o?.onConflict) conflict = o.onConflict.split(',').map((c) => c.trim())
      return self
    },
    update: (p: Row) => {
      op = 'update'
      patch = p
      return self
    },
    delete: () => {
      op = 'delete'
      return self
    },
    eq: (c: string, v: unknown) => {
      tests.push((r) => same(r[c], v))
      return self
    },
    neq: (c: string, v: unknown) => {
      tests.push((r) => !same(r[c], v))
      return self
    },
    in: (c: string, vs: unknown[]) => {
      tests.push((r) => vs.some((v) => same(r[c], v)))
      return self
    },
    is: (c: string, v: unknown) => {
      tests.push((r) => (v === null ? r[c] == null : r[c] === v))
      return self
    },
    not: (c: string, how: string, v: unknown) => {
      if (how === 'is' && v === null) tests.push((r) => r[c] != null)
      return self
    },
    match: (m: Row) => {
      for (const [c, v] of Object.entries(m)) tests.push((r) => same(r[c], v))
      return self
    },
    gt: compare((a, b) => a > b),
    gte: compare((a, b) => a >= b),
    lt: compare((a, b) => a < b),
    lte: compare((a, b) => a <= b),
    order: (c: string, o?: { ascending?: boolean }) => {
      sorts.push([c, o?.ascending !== false])
      return self
    },
    range: (a: number, b: number) => {
      first = a
      last = b
      return self
    },
    limit: (n: number) => {
      most = n
      return self
    },
    single: () => {
      one = 'single'
      return self
    },
    maybeSingle: () => {
      one = 'maybe'
      return self
    },
    then: ((ok: (v: unknown) => unknown, no: (e: unknown) => unknown) =>
      Promise.resolve().then(run).then(ok, no)) as never
  }
  const self: unknown = new Proxy(chain, {
    get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : () => self)
  })
  return self
}

// The database's own functions practice answers. Anything else isn't saved.
function call(fn: string, args: Row = {}): unknown {
  const answer = (): ReturnType<typeof result> | ReturnType<typeof refused> => {
    if (fn === 'create_project') {
      const project = fill('projects', {
        workspace_id: args.p_workspace_id,
        name: String(args.p_name ?? '').trim(),
        brief: String(args.p_brief ?? '').trim() || null,
        icon: args.p_icon ?? 'star',
        color: args.p_color ?? 'apricot'
      })
      rowsOf('projects').push(project)
      rowsOf('project_members').push(fill('project_members', { project_id: project.id }))
      save()
      return result(project.id)
    }
    if (fn === 'touch_project') {
      const work = rowsOf('project_work')
      const there = work.find((w) => w.project_id === args.p_project_id)
      if (there) there.last_at = now()
      else
        work.push({ project_id: args.p_project_id, profile_id: me(), last_at: now(), tool: null })
      save()
      return result(null)
    }
    if (fn === 'my_ai_credits') return result(seed.credits ? [copy(seed.credits)] : [])
    // Your lists (invites to you, your AI tools and the like): a new account has none.
    if (fn.startsWith('my_')) return result([])
    return refused()
  }
  return new Proxy(
    {},
    {
      get: (_t, k) =>
        k === 'then'
          ? (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) =>
              Promise.resolve().then(answer).then(ok, no)
          : typeof k === 'symbol'
            ? undefined
            : () => call(fn, args)
    }
  )
}

// Live chat: a channel that never hears anything.
function quietChannel(): unknown {
  const ch: unknown = new Proxy(
    {},
    {
      get: (_t, k) =>
        k === 'unsubscribe'
          ? () => Promise.resolve('ok')
          : typeof k === 'symbol' || k === 'then'
            ? undefined
            : () => ch
    }
  )
  return ch
}

/** Turns the client into the practice account's while this window is in it. Called once, as the client is made. */
export function practiceClient(client: SupabaseClient<never>): void {
  const s = stored<PracticeSeed>(FLAG)
  if (!s) return
  seed = s
  tables = stored<Record<string, Row[]>>(TABLES) ?? fresh()
  save()
  const user = {
    id: seed.userId,
    email: seed.email,
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: {},
    user_metadata: {},
    created_at: now()
  }
  const session = {
    access_token: 'practice',
    refresh_token: 'practice',
    token_type: 'bearer',
    expires_in: 86_400,
    expires_at: Math.floor(Date.now() / 1000) + 86_400,
    user
  }
  const c = client as unknown as Record<string, unknown>
  c.from = (table: string) => query(table)
  c.rpc = (fn: string, args?: Row) => call(fn, args)
  c.channel = () => quietChannel()
  c.removeChannel = () => Promise.resolve('ok')
  c.removeAllChannels = () => Promise.resolve([])
  Object.defineProperty(client, 'functions', {
    configurable: true,
    value: { invoke: () => Promise.resolve({ data: null, error: notSaved }) }
  })
  Object.defineProperty(client, 'storage', {
    configurable: true,
    value: {
      from: (bucket: string) => ({
        // Your own photo keeps showing; nothing else is there.
        createSignedUrls: (paths: string[]) =>
          Promise.resolve({
            data:
              bucket === 'avatars' && seed.photo
                ? paths.map((path) => ({ path, signedUrl: seed.photo, error: null }))
                : [],
            error: null
          }),
        createSignedUrl: () => Promise.resolve({ data: null, error: notSaved }),
        upload: () => Promise.resolve({ data: null, error: notSaved }),
        createSignedUploadUrl: () => Promise.resolve({ data: null, error: notSaved }),
        remove: () => Promise.resolve({ data: null, error: null }),
        download: () => Promise.resolve({ data: null, error: notSaved })
      })
    }
  })
  const auth = client.auth as unknown as Record<string, unknown>
  auth.getUser = () => Promise.resolve({ data: { user }, error: null })
  auth.getSession = () => Promise.resolve({ data: { session }, error: null })
  auth.onAuthStateChange = (tell: (event: string, s: unknown) => void) => {
    setTimeout(() => tell('INITIAL_SESSION', session), 0)
    return { data: { subscription: { unsubscribe: () => undefined } } }
  }
  auth.updateUser = () => Promise.resolve({ data: { user: null }, error: notSaved })
  // Signing out of practice is leaving it: your real account stays signed in.
  auth.signOut = () => {
    endPractice()
    return Promise.resolve({ error: null })
  }
}
