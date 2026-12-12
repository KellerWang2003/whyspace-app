// Everything the connector asks of Whyspace. Each call goes to one of the database's
// connector_... functions with the member's own token, so the database's access rules decide what
// comes back (supabase/migrations: connector_for_ai_tools). The connector never filters by who may
// see what, and it has no other way in. The clash check and the "connected" email go to an Edge
// Function, with the same token.
import { createClient, type JWK } from '@supabase/supabase-js'
import { AUTH_SERVER, SUPABASE_KEY, SUPABASE_URL, configProblem } from './env.js'

const supabase = createClient(
  configProblem ? 'http://localhost' : SUPABASE_URL,
  configProblem ? 'not-configured' : SUPABASE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
)

/**
 * refused: Whyspace understood and said no, with the reason. disconnected: the member took this
 * tool's access away. signin: the token ran out. down: Whyspace can't be reached right now.
 * failed: something else went wrong.
 */
type RefusalKind = 'refused' | 'disconnected' | 'signin' | 'down' | 'failed'

/** Why Whyspace said no, in words an AI tool can pass on. */
export class Refusal extends Error {
  readonly kind: RefusalKind

  constructor(kind: RefusalKind, message: string) {
    super(message)
    this.kind = kind
  }
}

const down = (): Refusal =>
  new Refusal('down', "Whyspace can't be reached right now. Try again in a moment.")

// The database's own refusals, as it words them. Ours are written for people; these aren't.
const databaseWording = /^(permission denied|new row violates|insufficient privilege)/i

function refusalOf(
  fn: string,
  status: number,
  error: { code?: string; message?: string }
): Refusal {
  const code = error.code ?? ''
  const message = error.message ?? ''
  if (code === '28000') return new Refusal('disconnected', message)
  if (status === 401 || /^PGRST30[123]$/.test(code))
    return new Refusal('signin', 'This sign-in to Whyspace ran out. Connect Whyspace again.')
  if (status === 0 || status >= 500 || code === '57014' || code.startsWith('08')) return down()
  if (code === '22P02')
    return new Refusal(
      'refused',
      "That id isn't one Whyspace knows. Use the ids from list_projects, find_decisions, find_tasks and find_artifacts."
    )
  if (['42501', '22023', 'P0001'].includes(code) && message && !databaseWording.test(message))
    return new Refusal('refused', message)
  console.error(`whyspace: ${fn} failed`, status, code, message)
  return new Refusal('failed', "Whyspace couldn't do that. Try again in a moment.")
}

/** Calls one of the connector's database functions as the member the token belongs to. */
export async function call<T>(
  token: string,
  fn: string,
  args: Record<string, unknown> = {},
  ms = 12_000
): Promise<T> {
  const { data, error, status } = await supabase
    .rpc(fn, args)
    .setHeader('Authorization', `Bearer ${token}`)
    .abortSignal(AbortSignal.timeout(ms))
  if (error) throw refusalOf(fn, status, error)
  return data as T
}

// Working in a project ---------------------------------------------------------------------------

/** Where in a project a tool worked, for Who's on what. */
export type WorkedOn = {
  thread?: unknown
  artifact?: unknown
  /** What it wrote, like a decision's title or a doc's name: the line Who's on what shows when nothing was showing. */
  doing?: unknown
  /** It saved something there, not only read. */
  wrote?: boolean
}

const idOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null

/**
 * Notes that the member worked in a project through this tool, so it shows as active for them in
 * Whyspace for 2 hours (Keller, Dec 5), and what the tool is on keeps showing in Who's on what
 * (Keller, Dec 7): a save starts it there when nothing was showing. It never holds up or changes
 * the tool's answer: when it can't be noted, only the mark is lost. A database from before Dec 7
 * only knows connector_touch_project, so that's the way back.
 */
export async function workedIn(
  token: string,
  projectId: unknown,
  on: WorkedOn = {}
): Promise<void> {
  if (typeof projectId !== 'string' || !projectId) return
  try {
    await call(
      token,
      'connector_note_work',
      {
        p_project_id: projectId,
        p_thread_id: idOrNull(on.thread),
        p_artifact_id: idOrNull(on.artifact),
        p_doing: typeof on.doing === 'string' && on.doing.trim() ? on.doing.slice(0, 120) : null,
        p_wrote: on.wrote === true
      },
      3_000
    )
  } catch {
    try {
      await call(token, 'connector_touch_project', { p_project_id: projectId }, 3_000)
    } catch {
      // Only the mark is lost.
    }
  }
}

// The clash check -------------------------------------------------------------------------------

/** The confirmed decision a new one goes against. */
export type ClashWith = {
  id: string
  title: string
  why?: string
  thread?: string
  /** Who decided it, and the day it was confirmed. */
  by?: string
  on?: string
}

/** A clash Whyspace found. */
export type ClashFound = {
  /** How the two clash, in one sentence. */
  why: string
  /** True while Whyspace waits for the member's answer, and only they see it. */
  held: boolean
  with: ClashWith
  /** Both decisions are the member's own. */
  same_person: boolean
}

/**
 * What Whyspace made of a decision a tool logged, when it wasn't clear (Keller, Dec 8). A changed
 * decision isn't a clash: the same question with a new answer becomes the earlier decision's next
 * version at once when that one is the member's own or an open question, and asks the member
 * first when it's a teammate's ("Update Ana's decision?"). An exception to a rule of the member's
 * own asks whether to write it into the rule. Only a different question that goes against a
 * decision is a clash.
 */
export type Checked =
  | ({ found: 'clash' } & ClashFound)
  /** Whyspace asks whether it takes a teammate's decision's place. */
  | ({ found: 'update' } & ClashFound)
  /**
   * It makes an exception to a rule of the member's own (Keller, Dec 12): Whyspace asks whether to
   * write it into the rule, which would then read `together`.
   */
  | ({ found: 'exception'; together?: string } & ClashFound)
  /** It's now `into`'s next version, and the decision logged is archived into it. */
  | { found: 'version'; why: string; into: { id: string; title: string; version: number } }

// A check reads every confirmed decision in the project, so it takes a few seconds. It gets what
// is left of the tool's turn (Vercel stops a request at 30 seconds), and at least this much.
const TURN_MS = 26_000
const LEAST_MS = 3_000

const clashIn = (clash: Partial<ClashFound> | null | undefined): ClashFound | null => {
  if (!clash || typeof clash.why !== 'string' || !clash.why) return null
  const other = clash.with
  if (!other || typeof other.id !== 'string' || typeof other.title !== 'string') return null
  return {
    why: clash.why,
    held: clash.held === true,
    with: other,
    same_person: !!clash.same_person
  }
}

/**
 * Asks Whyspace what a decision this tool just logged means for the ones already made. Whyspace
 * is the one judge: the check runs in its own duet function, with the tool's token, so the
 * database's access rules decide what it reads.
 *
 * Null when it goes against nothing, and also when the check couldn't run (the workspace's owner
 * switched AI off, or the function didn't answer in time). The decision is logged either way, and
 * Whyspace checks it again when the member confirms it there.
 */
export async function checkClash(
  token: string,
  decisionId: string,
  startedAt: number
): Promise<Checked | null> {
  const left = TURN_MS - (Date.now() - startedAt)
  if (left < LEAST_MS) return null
  try {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/duet`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: SUPABASE_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ job: 'clash', decision_id: decisionId }),
      signal: AbortSignal.timeout(left)
    })
    if (!response.ok) {
      console.error('whyspace: the clash check answered', response.status)
      return null
    }
    const said = (await response.json()) as {
      check?: unknown
      clash?: Partial<ClashFound> | null
      ask?: (Partial<ClashFound> & { together?: unknown }) | null
      why?: unknown
      into?: { id?: unknown; title?: unknown; version?: unknown } | null
    }
    if (said.check === 'clash') {
      const clash = clashIn(said.clash)
      return clash && { found: 'clash', ...clash }
    }
    if (said.check === 'update') {
      const ask = clashIn(said.ask)
      return ask && { found: 'update', ...ask }
    }
    if (said.check === 'exception') {
      const ask = clashIn(said.ask)
      const together = said.ask?.together
      return (
        ask && {
          found: 'exception',
          ...ask,
          ...(typeof together === 'string' && together && { together })
        }
      )
    }
    if (said.check === 'folded') {
      const into = said.into
      if (
        typeof said.why !== 'string' ||
        !into ||
        typeof into.id !== 'string' ||
        typeof into.title !== 'string' ||
        typeof into.version !== 'number'
      )
        return null
      return {
        found: 'version',
        why: said.why,
        into: { id: into.id, title: into.title, version: into.version }
      }
    }
    return null
  } catch (e) {
    console.error('whyspace: the clash check could not be asked', e)
    return null
  }
}

// Who is asking ---------------------------------------------------------------------------------

/** A connected AI tool and the member it works for. */
export type Who = {
  token: string
  userId: string
  clientId: string
  /** Claude, ChatGPT, or the name another tool registered with. */
  tool: string
  /** The member's name, for the tool to address them. */
  name?: string
  scopes: string[]
  expiresAt?: number
}

function headerOf(token: string): { alg?: unknown; kid?: unknown } | null {
  try {
    const header: unknown = JSON.parse(
      Buffer.from(token.split('.')[0] ?? '', 'base64url').toString()
    )
    return typeof header === 'object' && header !== null ? header : null
  } catch {
    return null
  }
}

// The public keys Supabase signs tokens with, kept ten minutes. A token signed with a key that
// isn't among them makes the connector look again, at most once a minute, so a made-up token
// can't send it to Supabase every time.
const KEYS_MS = 10 * 60_000
const LOOK_AGAIN_MS = 60_000
let signing: { keys: JWK[]; at: number } | null = null
let loading: Promise<JWK[]> | null = null

async function loadKeys(): Promise<JWK[]> {
  const response = await fetch(`${AUTH_SERVER}/.well-known/jwks.json`, {
    headers: { apikey: SUPABASE_KEY },
    signal: AbortSignal.timeout(5_000)
  })
  if (!response.ok) throw new Error(`The signing keys answered ${response.status}.`)
  const body = (await response.json()) as { keys?: unknown }
  return Array.isArray(body.keys) ? (body.keys as JWK[]) : []
}

/** The key a token names, or null when it isn't one of Supabase's. Throws when they can't be read. */
async function signingKey(kid: string): Promise<JWK | null> {
  const age = signing ? Date.now() - signing.at : Infinity
  const known = signing?.keys.find((key) => key.kid === kid)
  if (known && age < KEYS_MS) return known
  if (!known && age < LOOK_AGAIN_MS) return null
  loading ??= loadKeys().finally(() => {
    loading = null
  })
  const keys = await loading
  signing = { keys, at: Date.now() }
  return keys.find((key) => key.kid === kid) ?? null
}

type Hello = { tool: string; name?: string; email_owed?: boolean }

// One hello per member and tool for each running copy of the connector, kept a few minutes. The
// database still checks the connection on every call, so this only saves a round trip.
const HELLO_MS = 5 * 60_000
const hellos = new Map<string, Hello & { until: number }>()

async function hello(token: string, key: string): Promise<Hello> {
  const known = hellos.get(key)
  if (known && known.until > Date.now()) return known
  const fresh = await call<Hello>(token, 'connector_hello')
  if (hellos.size > 500) hellos.clear()
  hellos.set(key, { ...fresh, until: Date.now() + HELLO_MS })
  if (fresh.email_owed) await sayConnected(token)
  return fresh
}

// The "[Tool] can now use your Whyspace" email. An Edge Function sends it, because the email key
// lives there. It goes out once for each connection; a failure here never blocks the tool.
async function sayConnected(token: string): Promise<void> {
  try {
    await fetch(`${SUPABASE_URL}/functions/v1/tool-connected`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_KEY },
      signal: AbortSignal.timeout(4_000)
    })
  } catch (e) {
    console.error('whyspace: the connected email could not be asked for', e)
  }
}

/** Forget a hello, so the next request checks the connection again. */
export function forget(who: Pick<Who, 'userId' | 'clientId'>): void {
  hellos.delete(`${who.userId}:${who.clientId}`)
}

/**
 * Reads the token an AI tool sent. Answers null when it isn't a working token from a connected
 * tool (the tool then has to connect again), and throws a Refusal when Whyspace can't be reached.
 */
export async function identify(token: string | undefined): Promise<Who | null> {
  if (!token) return null
  // Supabase signs tokens with a key pair. Anything else isn't one of its tokens.
  const header = headerOf(token)
  if (!header || typeof header.kid !== 'string') return null
  if (header.alg !== 'ES256' && header.alg !== 'RS256') return null

  let key: JWK | null
  try {
    key = await signingKey(header.kid)
  } catch (e) {
    console.error('whyspace: the signing keys could not be read', e)
    throw down()
  }
  if (!key) return null

  let claims: Record<string, unknown>
  try {
    // With the key handed over, this checks the signature and the expiry without asking Supabase.
    const { data, error } = await supabase.auth.getClaims(token, { jwks: { keys: [key] } })
    if (error || !data) return null
    claims = data.claims as Record<string, unknown>
  } catch {
    // The token doesn't fit the key it names.
    return null
  }

  // A person's own session has no client_id. Only an AI tool's token comes in here.
  const userId = claims.sub
  const clientId = claims.client_id
  if (typeof userId !== 'string' || typeof clientId !== 'string' || !userId || !clientId)
    return null

  let greeting: Hello
  try {
    greeting = await hello(token, `${userId}:${clientId}`)
  } catch (e) {
    if (e instanceof Refusal && (e.kind === 'disconnected' || e.kind === 'signin')) return null
    if (e instanceof Refusal && e.kind === 'refused')
      console.error('whyspace: the hello was refused:', e.message)
    throw down()
  }

  return {
    token,
    userId,
    clientId,
    tool: greeting.tool,
    name: greeting.name,
    scopes: typeof claims.scope === 'string' ? claims.scope.split(' ').filter(Boolean) : [],
    expiresAt: typeof claims.exp === 'number' ? claims.exp : undefined
  }
}
